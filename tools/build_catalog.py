"""Build the demo catalog: real HedgeApple products, cut out and measured.

Reads /tmp/ha/selected.json (picked from collection pages), then for each product:
fetches its page for the assembled dimensions, removes the photo background,
trims it, and writes public/products/<id>.webp plus public/catalog.json.
"""
import html
import io
import json
import re
import sys
import urllib.request
from pathlib import Path

from PIL import Image
from rembg import new_session, remove

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "products"
RAW = Path("/tmp/ha/raw")
SKIP = {"ezri-4-door-sideboard"}

CATEGORY = {
    "sofas": "Sofa",
    "accent-chairs": "Accent chair",
    "coffee-tables": "Coffee table",
    "floor-lamps": "Floor lamp",
    "console-tables": "Console",
    "sideboards-buffets": "Sideboard",
    "side-tables": "Side table",
    "ottomans-stools": "Ottoman",
}


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    return urllib.request.urlopen(req, timeout=30).read().decode("utf-8", "replace")


def product_details(url):
    page = html.unescape(fetch(url)).replace('\\"', '"').replace("\\\\", "")
    dims = re.search(
        r'"assembled_dimensions".*?"value":\{"width":([\d.]+),"height":([\d.]+),"length":([\d.]+)',
        page,
    )
    text = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", page))
    color = re.search(r"Color ([A-Z][^\"]{2,60}?) (?:Finish|Hospitality|Material|Product)", text)
    material = re.search(r"Material ([A-Z][^\"]{2,80}?) (?:Seat|Product|Arm|Overall|Brand|Assembly)", text)
    return {
        "dims": {"w": float(dims.group(1)), "h": float(dims.group(2)), "d": float(dims.group(3))} if dims else None,
        "color": color.group(1).strip() if color else "",
        "material": material.group(1).strip() if material else "",
    }


def dominant_tone(img):
    """Average colour of the opaque pixels, as hex."""
    small = img.resize((64, 64))
    px = [p for p in small.getdata() if p[3] > 200]
    r, g, b = (sum(c[i] for c in px) // len(px) for i in range(3))
    return f"#{r:02x}{g:02x}{b:02x}"


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    session = new_session("isnet-general-use")
    catalog = []
    for item in json.load(open("/tmp/ha/selected.json")):
        if item["id"] in SKIP or any(c["id"] == item["id"] for c in catalog):
            continue
        details = product_details(item["url"])
        if not details["dims"]:
            print("no dims, skipping", item["id"], file=sys.stderr)
            continue
        src = Image.open(RAW / f"{item['id']}.jpg").convert("RGB")
        cut = remove(src, session=session, post_process_mask=True)
        cut = cut.crop(cut.getbbox())
        cut.thumbnail((700, 700))
        cut.save(OUT / f"{item['id']}.webp", "WEBP", quality=88)
        catalog.append(
            {
                "id": item["id"],
                "name": item["name"],
                "vendor": item["vendor"],
                "price": float(item["price"].replace(",", "")),
                "category": CATEGORY[item["cat"]],
                "url": item["url"],
                "image": f"products/{item['id']}.webp",
                "aspect": round(cut.width / cut.height, 4),
                "tone": dominant_tone(cut),
                **details,
            }
        )
        print("ok", item["id"], details["dims"], details["color"][:30])
    json.dump(catalog, open(ROOT / "public" / "catalog.json", "w"), indent=1)
    print(len(catalog), "products")


if __name__ == "__main__":
    main()
