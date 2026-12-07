# Boss Air — Star-Aire catalog

A web catalog and price list built from `แฟ้มราคาปี 2569.pdf` (Star-Aire 2026 price book).

- `data/raw/pNNN.json`: prices transcribed from each scanned price page of the PDF
- `data/build.py`: builds `web/src/data/catalog.json` (`python3 data/build.py "<pdf path>"`, needs PyMuPDF)
- `web/`: Vite + React + Tailwind app (`cd web && npm install && npm run dev`)
- `web/public/pages`, `web/public/crops`: page images and product photos rendered from the PDF

## Supabase (login + saved quotations)

1. Create a free project at supabase.com.
2. SQL Editor → paste `supabase/schema.sql` → Run (creates `profiles` and `quotes` with row-level security).
3. Authentication → Users → **Add user** for each salesperson (sign-up from the app is off unless `VITE_ALLOW_SIGNUP=true`).
4. Copy `web/.env.example` to `web/.env.local` and fill in Project URL and the anon/publishable key (Project Settings → API).
5. Restart `npm run dev`.
