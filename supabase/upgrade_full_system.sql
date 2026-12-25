-- Run after schema.sql (new or existing project). Safe to run more than once.
-- Stock, order numbers and payment proofs are now handled by the database.

-- one place that changes stock: locks the row, logs it, raises a low-stock alert
create or replace function public.apply_stock(p_inv text, p_delta int, p_type text, p_note text, p_user text)
returns void language plpgsql security definer set search_path = public as $$
declare inv public.inventory%rowtype; pname text;
begin
  select * into inv from public.inventory where id = p_inv for update;
  if not found then raise exception 'That stock item no longer exists.'; end if;
  select name into pname from public.products where id = inv.product_id;
  if inv.quantity + p_delta < 0 then
    raise exception 'Not enough stock for % (%, %). Only % left.', pname, inv.size, inv.color, inv.quantity;
  end if;
  update public.inventory set quantity = quantity + p_delta where id = p_inv;
  insert into public.inventory_transactions (id, inventory_id, type, quantity, user_name, note)
    values ('txn_' || gen_random_uuid(), p_inv, p_type, abs(p_delta), coalesce(p_user, ''), coalesce(p_note, ''));
  if p_delta < 0 and inv.quantity + p_delta <= inv.reorder_level
     and not exists (select 1 from public.alerts where inventory_id = p_inv and not is_read) then
    insert into public.alerts (id, inventory_id, message)
      values ('alert_' || gen_random_uuid(), p_inv,
        format('%s (%s, %s) is %s stock', pname, inv.size, inv.color,
          case when inv.quantity + p_delta = 0 then 'out of' else 'low on' end));
  end if;
end $$;
revoke all on function public.apply_stock(text,int,text,text,text) from public, anon, authenticated;

create or replace function public.my_name() returns text
language sql stable security definer set search_path = public as $$
  select name from public.profiles where id = auth.uid() $$;

-- manual Stock In / Stock Out
create or replace function public.adjust_stock(p_inv text, p_delta int, p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role('Inventory Staff','Sales / Cashier') then
    raise exception 'Your role is not allowed to make that change.';
  end if;
  if p_delta is null or p_delta = 0 then raise exception 'Enter a quantity.'; end if;
  perform public.apply_stock(p_inv, p_delta, case when p_delta > 0 then 'Stock In' else 'Stock Out' end,
                             p_note, public.my_name());
end $$;
revoke all on function public.adjust_stock(text,int,text) from public, anon;
grant execute on function public.adjust_stock(text,int,text) to authenticated;

-- unique order / PO numbers (counting rows in the browser produced duplicates)
create sequence if not exists public.so_seq;
create sequence if not exists public.po_seq;
select setval('public.so_seq', greatest((select coalesce(max(substring(order_number from '^SO-\d{4}-(\d+)$')::bigint),0) from public.sales_orders), (select last_value from public.so_seq), 1));
select setval('public.po_seq', greatest((select coalesce(max(substring(po_number from '^PO-\d{4}-(\d+)$')::bigint),0) from public.purchase_orders), (select last_value from public.po_seq), 1));

create or replace function public.number_po() returns trigger
language plpgsql security definer set search_path = public as $$
declare existing text;
begin
  select po_number into existing from public.purchase_orders where id = new.id;
  if existing is not null then new.po_number := existing;   -- a number never changes
  elsif auth.uid() is not null then
    new.po_number := 'PO-' || to_char(now(),'YYYY') || '-' || lpad(nextval('public.po_seq')::text, 3, '0');
  end if;
  return new;
end $$;
drop trigger if exists number_po on public.purchase_orders;
create trigger number_po before insert on public.purchase_orders for each row execute function public.number_po();

-- order defaults: only for NEW orders. Before, saving an existing order (a payment
-- proof upload) passed through here and the proof was wiped.
create or replace function public.orders_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text; e text;
begin
  if exists (select 1 from public.sales_orders where id = new.id) then return new; end if;
  select role, email into r, e from public.profiles where id = auth.uid();
  if r = 'customer' then
    new.customer_id := auth.uid(); new.email := e;
    new.source := 'Storefront'; new.status := 'Pending';
    new.delivery_status := 'Order placed'; new.payment_status := 'Unpaid';
    new.payment_proof := null; new.payment_ref := null; new.payment_channel := null;
    new.rider_name := null; new.rider_phone := null; new.rider_lat := null; new.rider_lng := null;
    new.total := 0; new.shipping_fee := 0; new.created_at := now(); new.order_date := now();
  elsif r is not null and new.source = 'POS' then
    new.order_number := 'SO-' || to_char(now(),'YYYY') || '-' || lpad(nextval('public.so_seq')::text, 4, '0');
    new.total := 0;
  end if;
  return new;
end $$;

-- every new order line: database price, stock deducted, total recalculated
create or replace function public.items_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare p numeric;
begin
  if auth.uid() is null then return new; end if;   -- seed scripts
  select pr.price into p from public.inventory i join public.products pr on pr.id = i.product_id where i.id = new.inventory_id;
  if p is null then raise exception 'An item in your order no longer exists.'; end if;
  new.price := p;
  return new;
end $$;

create or replace function public.items_after_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare o public.sales_orders%rowtype; sub numeric; ship numeric;
begin
  if auth.uid() is null then return new; end if;
  select * into o from public.sales_orders where id = new.order_id;
  perform public.apply_stock(new.inventory_id, -new.quantity, 'Sale', o.order_number,
    case when o.source = 'Storefront' then 'Online Store' else public.my_name() end);
  select coalesce(sum(price * quantity), 0) into sub from public.sales_order_items where order_id = new.order_id;
  ship := case when o.source = 'POS' or o.fulfillment = 'Pickup' then 0 else public.shipping_for(o.region_code, sub) end;
  update public.sales_orders set total = sub, shipping_fee = ship where id = new.order_id;
  return new;
end $$;

-- order + lines in ONE transaction (no more half-saved orders when stock runs out).
-- Runs with the caller's own rights, so the security rules still apply.
create or replace function public.create_order(p_order jsonb, p_items jsonb)
returns text language plpgsql set search_path = public as $$
declare o public.sales_orders%rowtype; num text;
begin
  if coalesce(jsonb_array_length(p_items), 0) = 0 then raise exception 'The order has no items.'; end if;
  o := jsonb_populate_record(null::public.sales_orders, p_order);
  o.created_at := now(); o.order_date := now(); o.shipping_fee := 0; o.total := 0;
  insert into public.sales_orders select o.* returning order_number into num;
  insert into public.sales_order_items (order_id, inventory_id, product_id, name, size, color, quantity, price)
    select o.id, x.inventory_id, x.product_id, x.name, x.size, x.color, x.quantity, 0
    from jsonb_to_recordset(p_items) as x(inventory_id text, product_id text, name text, size text, color text, quantity int);
  return num;
end $$;
revoke all on function public.create_order(jsonb,jsonb) from public, anon;
grant execute on function public.create_order(jsonb,jsonb) to authenticated;

-- cancelling returns stock exactly once; a cancelled order stays cancelled
create or replace function public.order_cancel() returns trigger
language plpgsql security definer set search_path = public as $$
declare it record;
begin
  if old.status = 'Cancelled' and new.status <> 'Cancelled' then
    raise exception 'A cancelled order cannot be reopened.';
  end if;
  if old.status <> 'Cancelled' and new.status = 'Cancelled' then
    for it in select s.* from public.sales_order_items s join public.inventory i on i.id = s.inventory_id
              where s.order_id = new.id order by s.inventory_id loop
      perform public.apply_stock(it.inventory_id, it.quantity, 'Stock In', new.order_number || ' cancelled', public.my_name());
    end loop;
  end if;
  return new;
end $$;
drop trigger if exists order_cancel on public.sales_orders;
create trigger order_cancel after update of status on public.sales_orders for each row execute function public.order_cancel();

-- purchase orders: only the Manager approves/rejects; receiving adds stock exactly once
create or replace function public.po_rules() returns trigger
language plpgsql security definer set search_path = public as $$
declare it record;
begin
  if auth.uid() is null then return new; end if;
  if new.status in ('Approved','Rejected') and (tg_op = 'INSERT' or old.status <> new.status)
     and not public.has_role('Manager') then
    raise exception 'Only the Manager can approve or reject a purchase order.';
  end if;
  if tg_op = 'UPDATE' then
    if old.status = 'Received' and new.status <> 'Received' then
      raise exception 'A received purchase order cannot be changed.';
    end if;
    if old.status <> 'Received' and new.status = 'Received' then
      if old.status <> 'Sent' then raise exception 'Only a sent purchase order can be received.'; end if;
      for it in select p.* from public.purchase_order_items p join public.inventory i on i.id = p.inventory_id
                where p.po_id = new.id order by p.inventory_id loop
        perform public.apply_stock(it.inventory_id, it.quantity, 'Stock In', new.po_number || ' received', public.my_name());
      end loop;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists po_rules on public.purchase_orders;
create trigger po_rules before insert or update on public.purchase_orders for each row execute function public.po_rules();
