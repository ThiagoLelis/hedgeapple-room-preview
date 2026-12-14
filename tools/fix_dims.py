"""Vendors disagree on which field is height; pick it by category range."""
import json, re
from pathlib import Path
P = Path(__file__).resolve().parent.parent / "public" / "catalog.json"
RANGE = {"Sofa": (25, 40, 34), "Accent chair": (25, 40, 31), "Coffee table": (13, 21, 16),
         "Floor lamp": (45, 75, 62), "Console": (27, 37, 31), "Sideboard": (26, 40, 32),
         "Side table": (14, 30, 20), "Ottoman": (14, 22, 17)}
cat = json.load(open(P))
for p in cat:
    vals = [p["dims"]["w"], p["dims"]["h"], p["dims"]["d"]]
    lo, hi, typ = RANGE[p["category"]]
    inr = [v for v in vals if lo <= v <= hi] or vals
    h = p["dims"]["h"] if lo <= p["dims"]["h"] <= hi else min(inr, key=lambda v: abs(v - typ))
    rest = list(vals); rest.remove(h)
    p["heightIn"] = h; p["widthIn"] = max(rest)
    c = re.split(r" (?:Frame color|Leg color|Design ID)", p["color"])[0].replace("&Amp;", "&")
    p["color"] = c.strip(" ,")
json.dump(cat, open(P, "w"), indent=1)
for p in cat: print(f'{p["id"]:32} H{p["heightIn"]:>6} W{p["widthIn"]:>6}  {p["color"][:30]}')
