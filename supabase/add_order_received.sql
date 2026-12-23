-- Lets customers confirm they received an order.
alter table public.sales_orders add column if not exists customer_received_at timestamptz;
