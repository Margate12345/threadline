-- Demo data (Jan 2025 to today) for presenting the system. Paste into Supabase > SQL Editor > Run.
-- Run add_audience.sql first. Safe to run again: it replaces the earlier demo records.

begin;

-- remove demo records from an earlier run (your own real orders are not touched)
delete from public.inventory_transactions where id like 'demo_%';
delete from public.sales_orders where id like 'demo_so%';
delete from public.purchase_orders where id like 'demo_po%';
delete from public.alerts where id like 'demo_alert_%';
delete from public.forecasts where id like 'demo_fc_%';

-- 1) Kids items
insert into public.products (id,sku,name,category,price,audience,season,sizes,colors) values
('demo_p1','KID-601','Boys Graphic Tee','Shirts',180,'Boys',null,array['4-5Y','6-7Y','8-9Y'],array['Navy','White']),
('demo_p2','KID-602','Boys Jogger Pants','Pants',250,'Boys',null,array['4-5Y','6-7Y','8-9Y'],array['Black','Navy']),
('demo_p3','KID-603','Girls Floral Dress','Dresses',320,'Girls','Summer',array['4-5Y','6-7Y','8-9Y'],array['Red','White']),
('demo_p4','KID-604','Girls Hooded Jacket','Jackets',390,'Girls','Rainy',array['4-5Y','6-7Y','8-9Y'],array['Beige','Green'])
on conflict do nothing;

insert into public.inventory (id,product_id,size,color,quantity,reorder_level)
select 'demo_inv_' || p.sku || '_' || s || '_' || c, p.id, s, c, 15, 5
from public.products p, unnest(p.sizes) s, unnest(p.colors) c
where p.id like 'demo_p%'
on conflict do nothing;

-- 2) 30 suppliers
insert into public.suppliers (id,name,contact,email,lead_time)
select 'demo_sup' || n, name,
  (array['Maria Santos','Joel Reyes','Ana Cruz','Ramon Garcia','Liza Mendoza','Carlo Bautista','Grace Lim','Dennis Tan','Joy Aquino','Mark Flores'])[1 + (n - 1) % 10],
  'sales' || n || '@supplier.example', 3 + n % 12
from unnest(array['Bacolod Textile Trading','Negros Garments Supply','Visayas Accessories Hub','Talisay Fabric House','Silay Stitchworks',
  'Iloilo Cotton Mills','Cebu Denim Source','Manila Apparel Wholesale','Panay Button and Zipper Co','Bago City Uniform Makers',
  'Kabankalan Weaving Center','Victorias Thread Supply','Cadiz Leather Goods','Sagay Cap Factory','Murcia Knit Studio',
  'La Carlota Packaging','Himamaylan Dye Works','Dumaguete Linen Depot','Roxas Canvas and Tote','Tacloban Kids Wear Supply',
  'Davao Activewear Partners','Pampanga Footwear and Belts','Baguio Wool Traders','Zamboanga Silk Imports','Cagayan Label Printing',
  'Quezon Jacket Manufacturing','Laguna Dress Atelier','Cavite Shirt Factory','Bulacan Hanger Supply','Pasig Fashion Distributors'])
  with ordinality as t(name, n)
on conflict (id) do nothing;

-- 3) 60 customers (display records for the demo; they cannot sign in)
create temporary table demo_people on commit drop as
select n::int as n,
  (array['00000000-0000-4000-8000-'])[1] || lpad(n::text, 12, '0') as uid,
  f || ' ' || l as name,
  lower(f || '.' || replace(l, ' ', '')) || n || '@example.com' as email,
  timestamptz '2025-01-01 08:00+08' + make_interval(days => ((n - 1) * 8)::int) as joined
from (select n,
  (array['Liza','Mark','Carla','Paolo','Nina','Ken','Andrea','Joshua','Bea','Carlo','Trisha','Daniel','Ella','Miguel','Sofia','Adrian','Kyla','Renz','Patricia','Gabriel'])[1 + (n - 1) % 20] as f,
  (array['Gomez','Villanueva','Dizon','Ramos','Flores','Bautista','Santos','Reyes','Cruz','Garcia','Mendoza','Aquino','Torres','Castillo','Navarro','Salazar','Lacson','Montelibano','Yulo','Gonzaga','Ledesma','Alvarez','Javellana'])[1 + (n * 7) % 23] as l
  from generate_series(1, 60) n) x;

insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change, email_change_token_new)
select uid::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email,
  '{"provider":"email","providers":["email"]}', jsonb_build_object('name', name), joined, joined, '', '', '', ''
from demo_people
on conflict (id) do nothing;

update public.profiles p set name = d.name, created_at = d.joined, address = 'Talisay City, Negros Occidental',
  phone = '0917 000 ' || lpad(d.n::text, 4, '0')
from demo_people d where p.id = d.uid::uuid;

-- 4) Orders: about one a day in 2025 and more in 2026, up to today
create temporary table demo_orders on commit drop as
select row_number() over (order by d)::int as n, d
from (select day + make_interval(hours => 9 + k * 3, mins => (extract(doy from day)::int * 7 + k * 13) % 60) as d
      from generate_series(timestamptz '2025-01-01 00:00+08', now(), interval '1 day') day,
           generate_series(0, 3) k
      where k < case when extract(month from day) = 12 then 3 when day >= timestamptz '2026-01-01 00:00+08' then 2 else 1 end) x
where d <= now();

insert into public.sales_orders (id,order_number,order_date,created_at,customer_id,customer_name,email,address,
  source,status,total,fulfillment,delivery_status,payment_method,payment_status)
select 'demo_so' || o.n, 'DEMO-' || lpad(o.n::text, 4, '0'), o.d, o.d, c.uid::uuid, c.name, c.email,
  case when web then 'Talisay City, Negros Occidental' end,
  case when web then 'Storefront' else 'POS' end,
  st, 0,
  case when web then 'Delivery' else 'Pickup' end,
  case when not web then null when st = 'Pending' then (array['Order placed','Confirmed','Packed','Out for delivery'])[1 + o.n % 4]
       when st = 'Completed' then 'Delivered' else 'Order placed' end,
  case when o.n % 3 = 0 then 'Maya' when o.n % 3 = 1 then 'GCash' else 'Cash on delivery' end,
  case when st = 'Completed' then 'Paid' else 'Unpaid' end
from (select n, d, n % 2 = 0 as web,
        case when d > now() - interval '3 days' and n % 2 = 0 then 'Pending' when n % 29 = 0 then 'Cancelled' else 'Completed' end as st
      from demo_orders) o
join demo_people c on c.n = 1 + abs(hashtext('c' || o.n)) %
  (select greatest(count(*), 1) from demo_people p where p.joined <= o.d)::int;

with stock as (
  select i.id, i.product_id, p.name, i.size, i.color, p.price,
         row_number() over (order by md5(i.id)) as rn, count(*) over () as total
  from public.inventory i join public.products p on p.id = i.product_id
)
insert into public.sales_order_items (order_id,inventory_id,product_id,name,size,color,quantity,price)
select 'demo_so' || o.n, s.id, s.product_id, s.name, s.size, s.color, 1 + (o.n + k) % 3, s.price
from demo_orders o
cross join generate_series(1, 2) k
join stock s on s.rn = 1 + abs(hashtext(o.n || '-' || k)) % s.total
where k = 1 or o.n % 3 = 0;

update public.sales_orders o set total = t.total
from (select order_id, sum(price * quantity) as total from public.sales_order_items group by order_id) t
where o.id = t.order_id and o.id like 'demo_so%';

-- some returns / refunds
update public.sales_orders set return_status = 'Refunded',
  return_reason = (array['Wrong size','Damaged item','Wrong color','Not as described'])[1 + abs(hashtext(id)) % 4]
where id like 'demo_so%' and status = 'Completed' and abs(hashtext(id)) % 40 = 0;
update public.sales_orders set return_status = 'Requested', return_reason = 'Wrong size'
where id in (select id from public.sales_orders where id like 'demo_so%' and status = 'Completed'
  and source = 'Storefront' and return_status is null order by order_date desc limit 3);

-- 5) Monthly units sold, Jan 2025 to Dec 2026
delete from public.sales_history;
insert into public.sales_history (product_id,month_label,quantity)
select p.id, to_char(m, 'Mon YY'),
  12 + abs(hashtext(p.sku || m::text)) % 30 + case when extract(month from m) = 12 then 18 else 0 end
from generate_series(date '2025-01-01', date '2026-12-01', interval '1 month') m
cross join public.products p
order by m, p.sku;

-- 6) Stock: fill empty variations, then leave a few low so alerts show
update public.inventory set quantity = 12 + abs(hashtext(id)) % 25 where quantity = 0;
update public.inventory set quantity = 3
where id in (select id from public.inventory order by md5(id || 'low') limit 8);

insert into public.alerts (id,inventory_id,message,alert_date,is_read)
select 'demo_alert_' || i.id, i.id, p.name || ' (' || i.size || ', ' || i.color || ') is low on stock', now(), false
from public.inventory i join public.products p on p.id = i.product_id
where i.quantity <= i.reorder_level
  and not exists (select 1 from public.alerts a where a.inventory_id = i.id and not a.is_read);

insert into public.inventory_transactions (id,inventory_id,type,quantity,created_at,user_name,note)
select 'demo_txn_' || i.id, i.inventory_id, 'Sale', i.quantity, o.order_date,
  case when o.source = 'POS' then 'Demo Cashier' else 'Online Store' end, o.order_number
from public.sales_order_items i join public.sales_orders o on o.id = i.order_id
where o.id like 'demo_so%' and o.status <> 'Cancelled';

insert into public.forecasts (id,product_id,inventory_id,period,predicted,current_stock)
select 'demo_fc_' || id, product_id, id, 'Next 30 days', 20 + abs(hashtext(id)) % 25, quantity
from public.inventory where quantity <= reorder_level order by id limit 10
on conflict do nothing;

-- 7) Purchase orders from Jan 2025 to today (one every 6 days)
create temporary table demo_pos on commit drop as
select n, d, case
    when d > now() - interval '6 days' then 'Draft'
    when d > now() - interval '12 days' then 'Pending Approval'
    when d > now() - interval '18 days' then 'Approved'
    when d > now() - interval '24 days' then 'Sent'
    when n % 17 = 0 then 'Rejected' else 'Received' end as st
from (select row_number() over (order by d)::int as n, d
      from generate_series(timestamptz '2025-01-03 09:00+08', now(), interval '6 days') d) x;

insert into public.purchase_orders (id,po_number,supplier_id,status,created_at,approved_at,sent_at,received_at,rejection_reason)
select 'demo_po' || n, 'PO-DEMO-' || lpad(n::text, 3, '0'), 'demo_sup' || (1 + (n - 1) % 30), st, d,
  case when st in ('Approved','Sent','Received') then least(d + interval '1 day', now()) end,
  case when st in ('Sent','Received') then least(d + interval '2 days', now()) end,
  case when st = 'Received' then least(d + make_interval(days => 6 + n % 9), now()) end,
  case when st = 'Rejected' then 'Over the monthly budget' end
from demo_pos;

with stock as (
  select i.id, p.name, i.size, i.color, p.price,
         row_number() over (order by md5(i.id)) as rn, count(*) over () as total
  from public.inventory i join public.products p on p.id = i.product_id
)
insert into public.purchase_order_items (po_id,inventory_id,name,size,color,quantity,unit_cost)
select 'demo_po' || o.n, s.id, s.name, s.size, s.color, 20 + (o.n * k) % 40, round(s.price * 0.6, 2)
from demo_pos o
cross join generate_series(1, 3) k
join stock s on s.rn = 1 + abs(hashtext('po' || o.n || '-' || k)) % s.total;

commit;
