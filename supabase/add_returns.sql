-- Order cancel by customers, and return / refund.
alter table public.sales_orders add column if not exists customer_received_at timestamptz;
alter table public.sales_orders add column if not exists return_status text
  check (return_status in ('Requested','Refunded','Rejected'));
alter table public.sales_orders add column if not exists return_reason text;

create or replace function public.orders_before_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text;
begin
  if pg_trigger_depth() > 1 then return new; end if;   -- changes made by our own triggers
  select role into r from public.profiles where id = auth.uid();
  if old.payment_ref is not null and old.payment_status = 'Paid' then new.payment_status := 'Paid'; end if;
  -- a return request is never wiped by a stale screen, and a refund is final
  if old.return_status is not null and (new.return_status is null or old.return_status = 'Refunded') then
    new.return_status := old.return_status; new.return_reason := old.return_reason;
  end if;
  if r = 'customer' then
    -- a customer can only attach a payment proof to their own order
    new.order_number := old.order_number; new.order_date := old.order_date; new.created_at := old.created_at;
    new.customer_id := old.customer_id; new.customer_name := old.customer_name; new.email := old.email; new.address := old.address;
    new.source := old.source;
    -- a customer may only cancel an order that is still unpaid and not yet processed
    if not (new.status = 'Cancelled' and old.status = 'Pending' and coalesce(old.delivery_status,'Order placed') = 'Order placed'
            and coalesce(old.payment_status,'Unpaid') = 'Unpaid') then
      new.status := old.status;
    end if;
    new.total := old.total; new.fulfillment := old.fulfillment;
    new.delivery_status := old.delivery_status; new.dest_lat := old.dest_lat; new.dest_lng := old.dest_lng;
    new.rider_name := old.rider_name; new.rider_phone := old.rider_phone; new.rider_lat := old.rider_lat; new.rider_lng := old.rider_lng;
    new.payment_method := old.payment_method; new.payment_channel := old.payment_channel; new.payment_ref := old.payment_ref;
    new.region_code := old.region_code; new.region := old.region; new.province := old.province; new.city := old.city;
    new.barangay := old.barangay; new.street := old.street; new.postal_code := old.postal_code; new.shipping_fee := old.shipping_fee;
    new.payment_status := old.payment_status;
    -- a customer can only ask for a return of a completed order; staff decide
    if not (old.return_status is null and new.return_status = 'Requested' and old.status = 'Completed') then
      new.return_status := old.return_status; new.return_reason := old.return_reason;
    end if;
    if new.payment_proof is not null and new.payment_proof is distinct from old.payment_proof
       and old.payment_status <> 'Paid' and new.payment_proof like auth.uid()::text || '/%' then
      new.payment_status := 'Pending verification';
    else
      new.payment_proof := old.payment_proof;
    end if;
  end if;
  return new;
end $$;

-- an approved refund puts the items back in stock, once
create or replace function public.order_refund() returns trigger
language plpgsql security definer set search_path = public as $$
declare it record;
begin
  if auth.uid() is not null and old.return_status is distinct from 'Refunded' and new.return_status = 'Refunded' then
    for it in select s.* from public.sales_order_items s join public.inventory i on i.id = s.inventory_id
              where s.order_id = new.id order by s.inventory_id loop
      perform public.apply_stock(it.inventory_id, it.quantity, 'Stock In', new.order_number || ' refunded', public.my_name());
    end loop;
  end if;
  return new;
end $$;
drop trigger if exists order_refund on public.sales_orders;
create trigger order_refund after update of return_status on public.sales_orders for each row execute function public.order_refund();
