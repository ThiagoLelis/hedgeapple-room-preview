"""Print floor-world coords for image points: calib.py room x,y x,y ..."""
import sys, subprocess, time, json
from playwright.sync_api import sync_playwright
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8777", "-d", "public"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
try:
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
        pg = b.new_page(viewport={"width": 1440, "height": 900})
        pg.goto(f"http://localhost:8777/#room={sys.argv[1]}"); pg.wait_for_timeout(3500)
        pts = [list(map(float, a.split(","))) for a in sys.argv[2:]]
        print(json.dumps(pg.evaluate("pts => pts.map(([x,y]) => { const p = roomPreview.floorAt(x,y); return p ? [+(p.x.toFixed(2)), +(p.z.toFixed(2))] : null })", pts)))
finally: srv.terminate()
