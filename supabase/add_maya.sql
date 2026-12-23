-- Run once in the SQL Editor of an existing Threadline project.
alter table public.sales_orders drop constraint if exists sales_orders_payment_method_check;
alter table public.sales_orders add constraint sales_orders_payment_method_check
  check (payment_method in ('Cash on delivery','GCash','Maya','Bank transfer','Online payment'));
insert into public.settings (key, value) values ('maya_number','""'), ('maya_name','""') on conflict (key) do nothing;
update public.settings set value = 'false' where key = 'online_payments';
