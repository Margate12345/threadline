-- Existing projects only: run once in Supabase SQL Editor BEFORE publishing the new website.
alter table public.products add column if not exists audience text not null default 'Unisex'
  check (audience in ('Women','Men','Boys','Girls','Unisex'));
alter table public.products alter column season drop not null;

-- Tidy the demo catalog (matched by SKU). Delete this part if you already set these by hand.
update public.products set audience = 'Women' where sku in ('DRS-301','DRS-302','DRS-303','DRS-304');
update public.products set audience = 'Men' where sku in ('SHR-101','SHR-104','PNT-201','JKT-402');
-- everyday items have no season
update public.products set season = null where sku in ('SHR-101','SHR-103','SHR-104','PNT-201','PNT-202','PNT-203','DRS-303','DRS-304','JKT-402','JKT-403','JKT-404','ACC-501','ACC-502','ACC-504');
