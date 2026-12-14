"""Screenshot each sample room after 'Style this room' (dev check)."""
import sys, subprocess, time
from playwright.sync_api import sync_playwright
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8765", "-d", "public"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={"width": 1440, "height": 900})
        errs = []
        pg.on("console", lambda m: m.type == "error" and errs.append(m.text))
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto("http://localhost:8765/")
        pg.wait_for_timeout(2500)
        pg.screenshot(path="/tmp/ha/shot-top.png")
        for i, rid in enumerate(["warm-living", "fireplace", "bright-corner"]):
            pg.click(f'.room-thumb[data-id="{rid}"]')
            pg.wait_for_timeout(2300)
            pg.click("#styleBtn")
            pg.wait_for_timeout(2200)
            pg.locator("#stage").screenshot(path=f"/tmp/ha/shot-{rid}.png")
        pg.evaluate("document.getElementById('studio').scrollIntoView()")
        pg.screenshot(path="/tmp/ha/shot-studio.png")
        print("errors:", errs)
        b.close()
finally:
    srv.terminate()
