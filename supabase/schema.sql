-- =====================================================================
-- Threadline: Supply Chain Management for an online clothing store
-- Supabase (Postgres) schema, security rules (RLS), triggers and storage.
-- Paste this whole file into: Supabase Dashboard > SQL Editor > New query > Run.
-- Safe to run once on a new project.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- people ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  name text not null default '',
  role text not null default 'customer'
    check (role in ('Administrator','Manager','Inventory Staff','Sales / Cashier','Procurement Officer','customer')),
  phone text not null default '',
  address text not null default '',
  avatar text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- every new sign-up gets a customer profile automatically
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, name)
  values (new.id, new.email,
    coalesce(nullif(new.raw_user_meta_data->>'name',''), nullif(new.raw_user_meta_data->>'full_name',''), split_part(new.email,'@',1)));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- role helpers used by the security rules
create or replace function public.has_role(variadic roles text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and active and role = any(roles));
$$;
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and active and role <> 'customer');
$$;

-- nobody but the Administrator can change a role, an email or the active flag
create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.has_role('Administrator') then
    new.id := old.id; new.role := old.role; new.active := old.active; new.email := old.email;
  end if;
  return new;
end $$;
create trigger guard_profile before update on public.profiles
  for each row execute function public.guard_profile();

-- ---------- catalog and stock ----------
create table public.categories (name text primary key);

create table public.products (
  id text primary key,
  sku text not null unique,
  name text not null,
  category text not null references public.categories(name),
  price numeric(10,2) not null check (price >= 0),
  audience text not null default 'Unisex' check (audience in ('Women','Men','Boys','Girls','Unisex')),
  season text check (season in ('Summer','Rainy','School Opening','Christmas')),  -- null = sold all year
  sizes text[] not null default '{}',
  colors text[] not null default '{}',
  image text
);

create table public.inventory (
  id text primary key,
  product_id text not null references public.products(id) on delete cascade,
  size text not null,
  color text not null,
  quantity integer not null default 0 check (quantity >= 0),
  reorder_level integer not null default 10
);

create table public.inventory_transactions (
  id text primary key,
  inventory_id text not null references public.inventory(id) on delete cascade,
  type text not null check (type in ('Stock In','Stock Out','Sale')),
  quantity integer not null,
  created_at timestamptz not null default now(),
  user_name text not null default '',
  note text not null default ''
);

create table public.alerts (
  id text primary key,
  inventory_id text not null,
  message text not null,
  alert_date timestamptz not null default now(),
  is_read boolean not null default false
);

create table public.suppliers (
  id text primary key,
  name text not null,
  contact text not null default '',
  email text not null default '',
  lead_time integer not null default 7
);

create table public.sales_history (
  id bigint generated always as identity primary key,
  product_id text not null references public.products(id) on delete cascade,
  month_label text not null,
  quantity integer not null
);

create table public.forecasts (
  id text primary key,
  product_id text not null,
  inventory_id text not null,
  period text not null,
  predicted integer not null,
  current_stock integer not null,
  created_at timestamptz not null default now()
);

-- ---------- orders ----------
create table public.sales_orders (
  id text primary key,
  order_number text not null unique,
  order_date timestamptz not null default now(),
  created_at timestamptz not null default now(),
  customer_id uuid references public.profiles(id) on delete set null,
  customer_name text not null,
  email text,
  address text,
  source text not null check (source in ('POS','Storefront')),
  status text not null check (status in ('Completed','Pending','Cancelled')),
  total numeric(10,2) not null default 0,
  fulfillment text check (fulfillment in ('Delivery','Pickup')),
  delivery_status text check (delivery_status in ('Order placed','Confirmed','Packed','Out for delivery','Delivered')),
  dest_lat double precision, dest_lng double precision,
  rider_name text, rider_phone text, rider_lat double precision, rider_lng double precision,
  payment_method text check (payment_method in ('Cash on delivery','GCash','Maya','Bank transfer')),
  payment_status text check (payment_status in ('Unpaid','Pending verification','Paid')),
  payment_proof text, payment_channel text, payment_ref text,
  region_code text, region text, province text, city text, barangay text, street text, postal_code text,
  shipping_fee numeric(10,2) not null default 0,
  return_status text check (return_status in ('Requested','Refunded','Rejected')),
  return_reason text
);
create index on public.sales_orders (customer_id);

create table public.sales_order_items (
  id bigint generated always as identity primary key,
  order_id text not null references public.sales_orders(id) on delete cascade,
  inventory_id text not null,
  product_id text not null,
  name text not null,
  size text not null,
  color text not null,
  quantity integer not null check (quantity > 0),
  price numeric(10,2) not null
);
create index on public.sales_order_items (order_id);

-- ---------- purchasing ----------
create table public.purchase_orders (
  id text primary key,
  po_number text not null unique,
  supplier_id text not null references public.suppliers(id),
  status text not null check (status in ('Draft','Pending Approval','Approved','Sent','Received','Rejected')),
  created_at timestamptz not null default now(),
  approved_at timestamptz, sent_at timestamptz, received_at timestamptz,
  rejection_reason text
);
create table public.purchase_order_items (
  id bigint generated always as identity primary key,
  po_id text not null references public.purchase_orders(id) on delete cascade,
  inventory_id text not null,
  name text not null, size text not null, color text not null,
  quantity integer not null, unit_cost numeric(10,2) not null
);

-- ---------- store settings (shipping, payment details) ----------
create table public.settings (key text primary key, value jsonb not null);
insert into public.settings (key, value) values
  ('shipping_rates', '{"Metro Manila":99,"Luzon":149,"Visayas":179,"Mindanao":199}'),
  ('free_shipping_over', '2500'),
  ('gcash_number', '""'), ('gcash_name', '""'), ('bank_details', '""'),
  ('maya_number', '""'), ('maya_name', '""')
on conflict (key) do nothing;

create or replace function public.island_group(code text) returns text language sql immutable as $$
  select case
    when left(coalesce(code,''),2) = '13' then 'Metro Manila'
    when left(coalesce(code,''),2) in ('01','02','03','04','05','14','17') then 'Luzon'
    when left(coalesce(code,''),2) in ('06','07','08','18') then 'Visayas'
    else 'Mindanao' end $$;

create or replace function public.shipping_for(code text, subtotal numeric) returns numeric
language plpgsql stable security definer set search_path = public as $$
declare rates jsonb; free_over numeric;
begin
  if code is null or code = '' then return 0; end if;
  select value into rates from public.settings where key = 'shipping_rates';
  select (value #>> '{}')::numeric into free_over from public.settings where key = 'free_shipping_over';
  if coalesce(free_over, 0) > 0 and subtotal >= free_over then return 0; end if;
  return coalesce((rates ->> public.island_group(code))::numeric, 0);
end $$;

-- =====================================================================
-- Server-side protection for online (customer) orders:
-- prices, totals, shipping, stock and statuses are decided here, not by the browser.
-- =====================================================================
create or replace function public.orders_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text; e text;
begin
  select role, email into r, e from public.profiles where id = auth.uid();
  if r = 'customer' then
    new.customer_id := auth.uid(); new.email := e;
    new.source := 'Storefront'; new.status := 'Pending';
    new.delivery_status := 'Order placed'; new.payment_status := 'Unpaid';
    new.payment_proof := null; new.payment_ref := null; new.payment_channel := null;
    new.rider_name := null; new.rider_phone := null; new.rider_lat := null; new.rider_lng := null;
    new.total := 0; new.shipping_fee := 0; new.created_at := now(); new.order_date := now();
  end if;
  return new;
end $$;
create trigger orders_before_insert before insert on public.sales_orders
  for each row execute function public.orders_before_insert();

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
create trigger orders_before_update before update on public.sales_orders
  for each row execute function public.orders_before_update();

create or replace function public.items_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text; p numeric;
begin
  select role into r from public.profiles where id = auth.uid();
  if r = 'customer' then
    select pr.price into p from public.inventory i join public.products pr on pr.id = i.product_id where i.id = new.inventory_id;
    if p is null then raise exception 'An item in your order no longer exists.'; end if;
    new.price := p;
  end if;
  return new;
end $$;
create trigger items_before_insert before insert on public.sales_order_items
  for each row execute function public.items_before_insert();

create or replace function public.items_after_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text; o public.sales_orders%rowtype; inv public.inventory%rowtype; sub numeric; ship numeric;
begin
  select role into r from public.profiles where id = auth.uid();
  if r is distinct from 'customer' then return new; end if;
  select * into o from public.sales_orders where id = new.order_id;
  select * into inv from public.inventory where id = new.inventory_id for update;
  if inv.quantity < new.quantity then raise exception 'Not enough stock for %', new.name; end if;
  update public.inventory set quantity = quantity - new.quantity where id = new.inventory_id;
  insert into public.inventory_transactions (id, inventory_id, type, quantity, created_at, user_name, note)
    values ('txn_' || gen_random_uuid(), new.inventory_id, 'Sale', new.quantity, now(), 'Online Store', o.order_number);
  if inv.quantity - new.quantity <= inv.reorder_level
     and not exists (select 1 from public.alerts where inventory_id = new.inventory_id and not is_read) then
    insert into public.alerts (id, inventory_id, message, alert_date, is_read)
      values ('alert_' || gen_random_uuid(), new.inventory_id,
              new.name || ' (' || new.size || ', ' || new.color || ') is low on stock', now(), false);
  end if;
  select coalesce(sum(price * quantity), 0) into sub from public.sales_order_items where order_id = new.order_id;
  ship := case when o.fulfillment = 'Pickup' then 0 else public.shipping_for(o.region_code, sub) end;
  update public.sales_orders set total = sub, shipping_fee = ship where id = new.order_id;
  return new;
end $$;
create trigger items_after_insert after insert on public.sales_order_items
  for each row execute function public.items_after_insert();

-- =====================================================================
-- Row Level Security: who can read and change what (proposal Section 6)
-- =====================================================================
alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.inventory enable row level security;
alter table public.inventory_transactions enable row level security;
alter table public.alerts enable row level security;
alter table public.suppliers enable row level security;
alter table public.sales_history enable row level security;
alter table public.forecasts enable row level security;
alter table public.sales_orders enable row level security;
alter table public.sales_order_items enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.purchase_order_items enable row level security;
alter table public.settings enable row level security;

-- profiles
create policy "profiles read" on public.profiles for select to authenticated
  using (id = auth.uid() or public.has_role('Administrator') or (role = 'customer' and public.is_staff()));
create policy "profiles update" on public.profiles for update to authenticated
  using (id = auth.uid() or public.has_role('Administrator'))
  with check (id = auth.uid() or public.has_role('Administrator'));

-- catalog: everyone signed in can read; only the right roles can change
create policy "categories read" on public.categories for select to authenticated using (true);
create policy "categories write" on public.categories for all to authenticated
  using (public.has_role('Administrator')) with check (public.has_role('Administrator'));
create policy "products read" on public.products for select to authenticated using (true);
create policy "products write" on public.products for all to authenticated
  using (public.has_role('Administrator')) with check (public.has_role('Administrator'));
create policy "inventory read" on public.inventory for select to authenticated using (true);
create policy "inventory write" on public.inventory for all to authenticated
  using (public.has_role('Administrator','Inventory Staff','Sales / Cashier'))
  with check (public.has_role('Administrator','Inventory Staff','Sales / Cashier'));

-- staff-only tables
create policy "transactions read" on public.inventory_transactions for select to authenticated using (public.is_staff());
create policy "transactions write" on public.inventory_transactions for all to authenticated
  using (public.has_role('Inventory Staff','Sales / Cashier')) with check (public.has_role('Inventory Staff','Sales / Cashier'));
create policy "alerts read" on public.alerts for select to authenticated using (public.is_staff());
create policy "alerts write" on public.alerts for all to authenticated
  using (public.has_role('Manager','Inventory Staff','Sales / Cashier'))
  with check (public.has_role('Manager','Inventory Staff','Sales / Cashier'));
create policy "suppliers read" on public.suppliers for select to authenticated using (public.is_staff());
create policy "suppliers write" on public.suppliers for all to authenticated
  using (public.has_role('Procurement Officer')) with check (public.has_role('Procurement Officer'));
create policy "sales_history read" on public.sales_history for select to authenticated using (public.is_staff());
create policy "forecasts read" on public.forecasts for select to authenticated using (public.is_staff());
create policy "forecasts write" on public.forecasts for all to authenticated
  using (public.has_role('Manager','Procurement Officer')) with check (public.has_role('Manager','Procurement Officer'));

-- orders: staff see all, a customer sees only their own
create policy "orders read" on public.sales_orders for select to authenticated
  using (public.is_staff() or customer_id = auth.uid());
create policy "orders insert" on public.sales_orders for insert to authenticated
  with check (public.has_role('Sales / Cashier') or public.has_role('customer'));
create policy "orders update" on public.sales_orders for update to authenticated
  using (public.has_role('Sales / Cashier') or customer_id = auth.uid())
  with check (public.has_role('Sales / Cashier') or customer_id = auth.uid());
create policy "orders delete" on public.sales_orders for delete to authenticated
  using (public.has_role('Sales / Cashier'));

create policy "order items read" on public.sales_order_items for select to authenticated
  using (public.is_staff() or exists (select 1 from public.sales_orders o where o.id = order_id and o.customer_id = auth.uid()));
create policy "order items insert" on public.sales_order_items for insert to authenticated
  with check (
    public.has_role('Sales / Cashier')
    or (public.has_role('customer') and exists (
          select 1 from public.sales_orders o
          where o.id = order_id and o.customer_id = auth.uid() and o.status = 'Pending'
            and o.created_at > now() - interval '2 minutes')));
create policy "order items change" on public.sales_order_items for update to authenticated
  using (public.has_role('Sales / Cashier')) with check (public.has_role('Sales / Cashier'));
create policy "order items delete" on public.sales_order_items for delete to authenticated
  using (public.has_role('Sales / Cashier'));

-- purchasing
create policy "po read" on public.purchase_orders for select to authenticated using (public.is_staff());
create policy "po write" on public.purchase_orders for all to authenticated
  using (public.has_role('Manager','Inventory Staff','Procurement Officer'))
  with check (public.has_role('Manager','Inventory Staff','Procurement Officer'));
create policy "po items read" on public.purchase_order_items for select to authenticated using (public.is_staff());
create policy "po items write" on public.purchase_order_items for all to authenticated
  using (public.has_role('Manager','Inventory Staff','Procurement Officer'))
  with check (public.has_role('Manager','Inventory Staff','Procurement Officer'));

-- settings: everyone signed in can read (shipping rates, payment details); only the Administrator edits
create policy "settings read" on public.settings for select to authenticated using (true);
create policy "settings write" on public.settings for all to authenticated
  using (public.has_role('Administrator')) with check (public.has_role('Administrator'));

-- =====================================================================
-- Photo storage
-- =====================================================================
insert into storage.buckets (id, name, public) values
  ('products', 'products', true), ('avatars', 'avatars', true), ('proofs', 'proofs', false)
on conflict (id) do nothing;

create policy "product photos public read" on storage.objects for select using (bucket_id = 'products');
create policy "product photos admin write" on storage.objects for insert to authenticated
  with check (bucket_id = 'products' and public.has_role('Administrator'));
create policy "product photos admin change" on storage.objects for update to authenticated
  using (bucket_id = 'products' and public.has_role('Administrator'));
create policy "product photos admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'products' and public.has_role('Administrator'));

create policy "avatars public read" on storage.objects for select using (bucket_id = 'avatars');
create policy "avatars own write" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars own change" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "proofs customer upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'proofs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "proofs read own or staff" on storage.objects for select to authenticated
  using (bucket_id = 'proofs' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_staff()));

-- =====================================================================
-- Audit logs: who signed in and who created / changed / deleted records.
-- Only the Administrator can read them; nobody can edit or delete them.
-- =====================================================================
create table public.audit_logs (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  actor_id uuid,
  actor_name text not null default 'System',
  actor_role text not null default '',
  action text not null,
  entity text not null default '',
  entity_id text not null default '',
  detail text not null default '',
  changes jsonb
);
create index on public.audit_logs (created_at desc);
alter table public.audit_logs enable row level security;
create policy "audit read" on public.audit_logs for select to authenticated using (public.has_role('Administrator'));
revoke insert, update, delete on public.audit_logs from anon, authenticated;

create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  a_name text; a_role text; o jsonb; n jsonb; src jsonb; diff jsonb; act text; detail text; rid text; chg jsonb;
begin
  if pg_trigger_depth() > 1 or auth.uid() is null then return null; end if;
  if tg_op = 'INSERT' then
    n := to_jsonb(new); src := n; act := 'Created'; chg := n;
  elsif tg_op = 'UPDATE' then
    o := to_jsonb(old); n := to_jsonb(new); src := n; act := 'Updated';
    select jsonb_object_agg(k, jsonb_build_object('from', o->k, 'to', n->k)) into diff
      from jsonb_object_keys(n) as k where (o->k) is distinct from (n->k);
    if diff is null then return null; end if;
    chg := diff;
  else
    o := to_jsonb(old); src := o; act := 'Deleted'; chg := o;
  end if;
  rid := coalesce(src->>'id', src->>'name', src->>'key', '');
  detail := coalesce(src->>'order_number', src->>'po_number', src->>'name', src->>'key', src->>'sku', src->>'email', '');
  if tg_table_name = 'inventory' then
    select concat(p.name, ' (', src->>'size', ', ', src->>'color', ')') into detail
      from public.products p where p.id = src->>'product_id';
    detail := coalesce(detail, concat(src->>'size', ', ', src->>'color'));
  elsif tg_table_name = 'profiles' then
    detail := concat(src->>'name', ' (', src->>'email', ')');
  end if;
  select name, role into a_name, a_role from public.profiles where id = auth.uid();
  insert into public.audit_logs (actor_id, actor_name, actor_role, action, entity, entity_id, detail, changes)
  values (auth.uid(), coalesce(a_name, ''), coalesce(a_role, ''), act, tg_table_name, rid, left(coalesce(detail, ''), 300), chg);
  return null;
end $$;

create trigger audit_profiles after insert or update or delete on public.profiles for each row execute function public.audit_row();
create trigger audit_categories after insert or update or delete on public.categories for each row execute function public.audit_row();
create trigger audit_products after insert or update or delete on public.products for each row execute function public.audit_row();
create trigger audit_inventory after insert or update or delete on public.inventory for each row execute function public.audit_row();
create trigger audit_suppliers after insert or update or delete on public.suppliers for each row execute function public.audit_row();
create trigger audit_purchase_orders after insert or update or delete on public.purchase_orders for each row execute function public.audit_row();
create trigger audit_sales_orders after insert or update or delete on public.sales_orders for each row execute function public.audit_row();
create trigger audit_settings after insert or update or delete on public.settings for each row execute function public.audit_row();

create or replace function public.log_event(p_action text, p_detail text default '') returns void
language plpgsql security definer set search_path = public as $$
declare a_name text; a_role text;
begin
  if auth.uid() is null then return; end if;
  if p_action not in ('Signed in', 'Signed out', 'Changed password') then return; end if;
  select name, role into a_name, a_role from public.profiles where id = auth.uid();
  insert into public.audit_logs (actor_id, actor_name, actor_role, action, entity, entity_id, detail)
  values (auth.uid(), coalesce(a_name, ''), coalesce(a_role, ''), p_action, 'session', auth.uid()::text, left(coalesce(p_detail, ''), 300));
end $$;
revoke all on function public.log_event(text, text) from public, anon;
grant execute on function public.log_event(text, text) to authenticated;
