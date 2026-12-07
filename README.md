# Boss Air — Star-Aire catalog

A web catalog and price list built from `แฟ้มราคาปี 2569.pdf` (Star-Aire 2026 price book).

- `data/raw/pNNN.json`: prices transcribed from each scanned price page of the PDF
- `data/build.py`: builds `web/src/data/catalog.json` (`python3 data/build.py "<pdf path>"`, needs PyMuPDF)
- `web/`: Vite + React + Tailwind app (`cd web && npm install && npm run dev`)
- `web/public/pages`, `web/public/crops`: page images and product photos rendered from the PDF
