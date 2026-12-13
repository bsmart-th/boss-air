"""Build data/catalog.json from the transcribed price pages in data/raw/ (then run data/seed_sql.py).

Usage: python3 data/build.py "<path to แฟ้มราคาปี 2569.pdf>"
The PDF is used only to read the "MODEL: ..." header of each spec page.
"""
import json, re, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
OUT = ROOT / "data" / "catalog.json"

# price page -> category. Spec pages are the pages after a price page,
# up to the next price page.
PRICE_PAGES = [3, 6, 8, 10, 12, 14, 19, 23, 25, 28, 31, 34, 37, 40, 43, 46, 49, 52,
               55, 60, 63, 66, 69, 71, 73, 76, 79, 84, 87, 90, 93, 96]
CATEGORY = {
    **{p: "wall" for p in [3, 6, 8, 10, 12]},
    **{p: "floor-ceiling" for p in [14, 19, 23, 25]},
    **{p: "cassette" for p in [28, 31, 34]},
    **{p: "one-way" for p in [37, 40, 43]},
    **{p: "concealed" for p in [46, 49, 52]},
    55: "floor-standing", 69: "floor-standing",
    **{p: "duct" for p in [60, 63, 66]},
    71: "package", 73: "package",
    76: "others",
    79: "others",
    84: "others",
    **{p: "solar" for p in [87, 90, 93, 96]},
}
CATEGORIES = [
    {"id": "wall", "th": "ติดผนัง", "en": "Wall Type"},
    {"id": "floor-ceiling", "th": "ตั้งพื้น / แขวนเพดาน", "en": "Floor & Ceiling"},
    {"id": "cassette", "th": "ฝังฝ้า 4 ทิศทาง", "en": "Cassette"},
    {"id": "one-way", "th": "ฝังฝ้า 1 ทิศทาง", "en": "One Way Cassette"},
    {"id": "concealed", "th": "ซ่อนฝ้า", "en": "Concealed"},
    {"id": "floor-standing", "th": "ตู้ตั้งพื้น", "en": "Floor Standing"},
    {"id": "duct", "th": "ระบบท่อลม", "en": "Duct Type"},
    {"id": "package", "th": "แพ็คเกจ/ชิลเลอร์", "en": "Package & Chiller"},
    {"id": "solar", "th": "โซลาร์ไฮบริด", "en": "Solar Hybrid"},
    {"id": "others", "th": "อื่นๆ", "en": "Air Curtain · Control Box · Purifier"},
]
HERO = {"wall": 4, "floor-ceiling": 15, "cassette": 29, "floor-standing": 56,
        "others": 77, "solar": 88, "package": 74,
        "one-way": 38, "concealed": 47, "duct": 64}


COVER_PAGES = {4, 15, 29, 56, 58, 77, 80, 82, 85, 86, 88}


FEATURES = [
    (r"4\s*WAYS?\s*AUTO\s*SWING", "สวิงอัตโนมัติ 4 ทิศทาง"),
    (r"2\s*WAYS?\s*AUTO\s*SWING", "สวิงอัตโนมัติ 2 ทิศทาง"),
    (r"1\s*WAY\s*AUTO\s*SWING", "สวิงอัตโนมัติ 1 ทิศทาง"),
    (r"TURBO\s*FAN", "Turbo Fan เร่งความเย็น"),
    (r"SLEEP\s*MODE", "Sleep Mode"),
    (r"TIMER", "ตั้งเวลาเปิด-ปิด"),
    (r"FILTER", "แผ่นกรองฝุ่น"),
    (r"AUTO\s*FAN\s*SPEED", "ปรับความเร็วลมอัตโนมัติ"),
    (r"FAN\s*3\s*LEVELS", "พัดลม 3 ระดับ"),
    (r"4\s*-?\s*SPEED\s*FAN", "พัดลม 4 ระดับ"),
    (r"REMOTE\s*CONTROL", "รีโมทคอนโทรล"),
    (r"DIGITAL\s*DISPLAY|\bLCD\b", "หน้าจอแสดงผล"),
    (r"GOLD\s*FIN", "คอยล์ Gold Fin"),
    (r"BLUE\s*FIN", "คอยล์ Blue Fin"),
    (r"POWDER\s*COATING", "เคลือบสี Powder Coating"),
    (r"SERVICE\s*VALVE", "Service Valve"),
    (r"EXPANSION\s*VALVE", "Expansion Valve"),
    (r"PHASE\s*PROTECTION", "ป้องกันไฟกลับเฟส"),
    (r"COMPRESSOR\s*TIME\s*DELAY", "หน่วงเวลาคอมเพรสเซอร์"),
    (r"MAGNETIC", "แมกเนติกคอนแทคเตอร์"),
    (r"HIGH-?\s*POWER\s*AIRFLOW", "ลมแรง High-Power Airflow"),
    (r"ELECTRONIC\s*THERMOSTAT", "เทอร์โมสตัทอิเล็กทรอนิกส์"),
    (r"SOLAR\s*PANEL", "ใช้ร่วมกับแผงโซลาร์"),
    (r"ท่อสำเร็จ\s*4\s*เมตร", "แถมท่อสำเร็จ 4 เมตร"),
]
# spec pages that are a single scanned image (no text layer): read by eye
MANUAL_FEATURES = {7: ["แผ่นกรองฝุ่น", "Turbo Fan เร่งความเย็น", "สวิงอัตโนมัติ 4 ทิศทาง", "Sleep Mode",
                       "ตั้งเวลาเปิด-ปิด", "แถมท่อสำเร็จ 4 เมตร"]}


def page_features(doc, n):
    if n in MANUAL_FEATURES:
        return MANUAL_FEATURES[n]
    t = " ".join(doc[n - 1].get_text(clip=fitz_rect(0, 90, 595, 330)).split())
    return [label for pat, label in FEATURES if re.search(pat, t)]


def fitz_rect(*a):
    import pymupdf
    return pymupdf.Rect(*a)


def spec_headers(pdf):
    import pymupdf as fitz
    doc = fitz.open(pdf)
    heads = {}
    for i, page in enumerate(doc):
        text = page.get_text()
        m = re.search(r"M\s*O\s*D\s*E\s*L\s*:\s*([^\n]+)", text)
        if m:
            heads[i + 1] = re.sub(r"\s+", "", m.group(1)).replace(",", ", ").replace("/", " / ")
    return heads, doc.page_count, doc


def main():
    heads, npages, doc = spec_headers(sys.argv[1])
    toc = json.loads((RAW / "p002.json").read_text())["entries"]
    series = []
    for idx, p in enumerate(PRICE_PAGES):
        entry = toc[idx]
        raw = json.loads((RAW / f"p{p:03d}.json").read_text())
        nxt = PRICE_PAGES[idx + 1] if idx + 1 < len(PRICE_PAGES) else 99
        spec = list(range(p + 1, nxt))
        models = []
        for s in spec:
            h = heads.get(s)
            if h and h not in models:
                models.append(h)
        rows = []
        for t in raw.get("tables", []):
            for r in t.get("rows", []):
                rows.append({**r, "table": t.get("heading")})
        prices = [r["price"] for r in rows if isinstance(r.get("price"), (int, float))]
        btus = [r["btu"] for r in rows if isinstance(r.get("btu"), (int, float))]
        img_page = next((s for s in spec if s in heads and s not in COVER_PAGES), next((s for s in spec if s in heads), spec[0] if spec else p))
        series.append({
            "id": f"p{p:03d}",
            "category": CATEGORY[p],
            "pricePage": p,
            "priceListPage": raw.get("priceListPage"),
            "specPages": spec,
            "image": f"crops/p{img_page:03d}.jpg",
            "name": entry["model"],
            "descTh": entry["descTh"],
            "models": models,
            "features": list(dict.fromkeys(f for sp in spec for f in page_features(doc, sp))),
            "titleTh": raw.get("titleTh"),
            "energyLabel": raw.get("energyLabel"),
            "refrigerant": raw.get("refrigerant"),
            "inverter": bool(raw.get("inverter")),
            "warranty": raw.get("warranty") or [],
            "notes": raw.get("notes") or [],
            "tables": raw.get("tables", []),
            "rowCount": len(rows),
            "priceMin": min(prices) if prices else None,
            "priceMax": max(prices) if prices else None,
            "btuMin": min(btus) if btus else None,
            "btuMax": max(btus) if btus else None,
        })
    import solar_kit  # panel kits come from a separate price sheet
    series.append(solar_kit.series())
    extras = {}
    for p, key in [(1, "coverLetter"), (2, "toc"), (99, "accessories"), (100, "terms")]:
        f = RAW / f"p{p:03d}.json"
        if f.exists():
            extras[key] = json.loads(f.read_text())
    cats = [{**c, "hero": f"pages/p{HERO[c['id']]:03d}.jpg" if c["id"] in HERO else None}
            for c in CATEGORIES]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({
        "meta": {"brand": "STAR-AIRE", "year": 2569, "effective": "2 กุมภาพันธ์ 2569",
                 "source": "แฟ้มราคาปี 2569.pdf", "pageCount": npages},
        "categories": cats, "series": series, **extras,
    }, ensure_ascii=False, indent=1))
    print(f"{len(series)} series, {sum(s['rowCount'] for s in series)} rows -> {OUT}")


if __name__ == "__main__":
    main()
