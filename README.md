# Boss Air — Star-Aire catalog

A web catalog and price list built from `แฟ้มราคาปี 2569.pdf` (Star-Aire 2026 price book).

- `data/raw/pNNN.json`: prices transcribed from each scanned price page of the PDF
- `data/build.py`: builds `web/src/data/catalog.json` (`python3 data/build.py "<pdf path>"`, needs PyMuPDF)
- `web/`: Vite + React + Tailwind app (`cd web && npm install && npm run dev`)
- `web/public/pages`, `web/public/crops`: page images and product photos rendered from the PDF

## Supabase (login, member approval, catalog, saved quotations)

The catalog and prices live in Supabase and are readable only by approved members; they are not bundled into the web app.

1. Create a free project at supabase.com.
2. SQL Editor → run each file in `supabase/migrations/` once, in filename order:
   - `…_init.sql`: profiles + quotes
   - `…_members_catalog.sql`: members with admin approval, protected catalog table
   - `…_seed_catalog.sql`: the price list (regenerate with `python3 data/seed_sql.py` after `data/build.py`)
   All files are safe to re-run.
3. The first account that signs up becomes the admin. Later sign-ups wait in **สมาชิก** (admin page) until approved.
4. Copy `web/.env.example` to `web/.env.local` and fill in the Project URL and the publishable/anon key.
5. Restart `npm run dev`.

## Deploying on Vercel

`vercel.json` builds the `web/` folder. In the Vercel project add the environment variables
`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, then redeploy. In Supabase → Authentication → URL Configuration
set the Site URL to the Vercel domain.
