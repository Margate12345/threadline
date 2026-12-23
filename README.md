# Threadline: Supply Chain Management for an Online Clothing Store
**React + Supabase** (no XAMPP, no PHP, no MySQL).
Case: Clothing Store · CHMSU-CCS-BSIS-TAL-1ST-SEM-2026-27

```
threadline-scm/
├── frontend/   React app (your Figma design)
└── supabase/
    ├── schema.sql       tables, security rules, triggers, photo storage
    ├── seed_demo.sql    optional sample catalog
    └── functions/       admin-users (Edge Function)
```

Supabase provides the database (Postgres), sign-in (email codes + Google), photo storage and
the role security. Nothing runs on your own computer except the website while you develop.

## Step 1. Create the project
1. Go to https://supabase.com, sign in, **New project**. Save the database password somewhere safe.
2. Wait until the project is ready.

## Step 2. Create the tables and security
1. Open **SQL Editor → New query**, paste all of `supabase/schema.sql`, click **Run**.
2. (Optional, to try the system) run `supabase/seed_demo.sql` the same way.

## Step 3. Connect the website
1. **Project Settings → API**: copy the **Project URL** and the **anon / publishable key**.
2. In `frontend/`, copy `.env.example` to `.env` and paste them:
   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJ...
   ```
   (Never put the `service_role` key or the database password in the frontend.)

## Step 4. Email verification through Gmail
Supabase's built-in email is limited to a few messages per hour, so use Gmail:
1. Use a Gmail account for the store, turn on **2-Step Verification**, and create an
   **App Password** at https://myaccount.google.com/apppasswords.
2. Supabase: **Authentication → Emails → SMTP Settings** (or Project Settings → Auth):
   enable custom SMTP: host `smtp.gmail.com`, port `465`, username = the Gmail address,
   password = the App Password, sender email = the Gmail address, sender name = Threadline.
3. **Authentication → Providers → Email**: keep **Confirm email** ON and keep **Secure password change** OFF (the Profile page asks for the current password instead of an emailed code).
4. **Authentication → Emails → Templates**: change the message bodies so they show the 6-digit code:
   * *Confirm signup*:  `Your Threadline verification code is <b>{{ .Token }}</b>. It expires in 1 hour.`
   * *Reset password*:  `Your Threadline password reset code is <b>{{ .Token }}</b>.`
   * *Reauthentication*: `Your Threadline code to confirm a password change is <b>{{ .Token }}</b>.`
5. **Authentication → URL Configuration**: set **Site URL** to your website address
   (`http://localhost:5173` while testing, your real address after you publish) and add the same
   address under **Redirect URLs**.

## Step 5. Create the first Administrator
1. Start the site (Step 7), click **Create account**, register with your email, enter the code.
2. In Supabase **SQL Editor** run (with your email):
   ```sql
   update public.profiles set role = 'Administrator' where email = 'you@gmail.com';
   ```
3. Sign out and sign in again. You now have the Administrator menu.
4. From then on, create the other staff (Manager, Inventory Staff, Sales / Cashier, Procurement
   Officer) on the **Users** page: enter their name, email, password and role. They sign in with that email.

## Step 6. Edge Functions (needed to create staff accounts)
Easiest with the Supabase CLI (https://supabase.com/docs/guides/cli):
```
supabase login
supabase link --project-ref YOUR-PROJECT-REF
supabase functions deploy admin-users
```
(`admin-users` is required.)

## Step 7. Run the website
Needs Node.js 22+.
```
cd frontend
npm install
npm run dev
```
Open http://localhost:5173.

### Put it online (no localhost)
1. In `frontend/` run `npm run build`. This creates the `dist` folder (it already contains your Supabase URL and key).
2. Go to https://app.netlify.com/drop and drag the `dist` folder in. You get a public address like `https://something.netlify.app`.
   (Vercel or Cloudflare Pages work too.)
3. Put that address in Supabase **Authentication → URL Configuration** (Site URL + Redirect URLs), and in Google (below) if you use it.

## Optional: Sign in with Google
1. Google Cloud Console → **APIs & Services → Credentials → Create credentials → OAuth client ID → Web application**.
2. **Authorized redirect URI**: `https://YOUR-PROJECT-REF.supabase.co/auth/v1/callback`.
3. Copy the Client ID and secret into Supabase **Authentication → Providers → Google** and enable it.
4. In `frontend/.env` set `VITE_GOOGLE_ENABLED=true` and rebuild.

## Updating an existing project
Run `supabase/add_audience.sql` once (adds Women / Men / Boys / Girls / Unisex and makes season optional), then publish the website.

## Maya and GCash transfers
No payment account or API key is needed. Set `maya_number`, `maya_name`, `gcash_number` and `gcash_name` in **Table Editor → settings**.
The customer uploads the receipt and the cashier confirms it. An existing project must first run `supabase/add_maya.sql`.

## Shipping and payment details
Supabase **Table Editor → settings**: `shipping_rates` (Metro Manila / Luzon / Visayas / Mindanao),
`free_shipping_over`, `gcash_number`, `gcash_name`, `bank_details`.

## Roles and what each can change (enforced by the database, not just the screen)
| Role | Can change |
|---|---|
| Administrator | users, products, categories, stock, settings |
| Manager | purchase-order approval, forecasts, alerts |
| Inventory Staff | stock, stock movements, alerts, receiving purchase orders |
| Sales / Cashier | in-store sales, online orders and delivery, payment confirmation, stock |
| Procurement Officer | suppliers, purchase orders, forecasts |
| Customer | their own orders and profile |

## Known limits (prototype)
* Stock, sales, cancellations, receiving and order numbers are handled by the database. Forecasts are calculated in the browser.
* The database rules were tested on a local Postgres with stand-ins for Supabase sign-in and storage. The screens were not clicked through against a live project.
* GCash, Maya and bank payments are checked by hand from the uploaded receipt. Over-the-counter payments and installments are not included.
* Delivery, shipping fees and payments go beyond Sections 7 and 15 of the approved proposal, so tell your adviser or update those sections.
