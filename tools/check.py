"""End-to-end dev check: rooms, upload, drag, share link, download, mobile."""
import sys, subprocess, time
from playwright.sync_api import sync_playwright
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8765", "-d", "public"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True, permissions=["clipboard-read", "clipboard-write"])
        pg = ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: m.type == "error" and errs.append(m.text))
        pg.goto("http://localhost:8765/"); pg.wait_for_timeout(2500)
        for rid in ["warm-living", "fireplace", "bright-corner"]:
            pg.click(f'.room-thumb[data-id="{rid}"]'); pg.wait_for_timeout(2200)
            print(rid, "|", pg.inner_text("#mood"), "|", pg.inner_text("#summary"))
            print("   top picks:", pg.eval_on_selector_all(".product .name", "els => els.slice(0,6).map(e=>e.textContent)"))
            print("   reasons:", pg.eval_on_selector_all(".product .why", "els => els.slice(0,6).map(e=>e.textContent)"))
        pg.click("#styleBtn"); pg.wait_for_timeout(2000)
        # drag first item towards the camera: should grow
        it = pg.locator(".item").first; bb = it.bounding_box()
        pg.mouse.move(bb["x"] + bb["width"]/2, bb["y"] + bb["height"]*0.7); pg.mouse.down()
        pg.mouse.move(bb["x"] + bb["width"]/2, bb["y"] + bb["height"]*0.7 + 120, steps=8); pg.mouse.up()
        bb2 = it.bounding_box(); print("drag closer: height", round(bb["height"]), "->", round(bb2["height"]))
        pg.screenshot(path="/tmp/ha/c-desktop.png")
        pg.click("#shareBtn"); pg.wait_for_timeout(300)
        link = pg.evaluate("navigator.clipboard.readText()"); print("share:", link[:120])
        with pg.expect_download() as d: pg.click("#downloadBtn")
        d.value.save_as("/tmp/ha/c-export.jpg"); print("export saved")
        pg2 = ctx.new_page(); pg2.goto(link); pg2.wait_for_timeout(2500)
        print("restored items:", pg2.locator(".item").count())
        # upload
        pg.set_input_files(".room-thumb.upload input", "/tmp/ha/rooms/c4.jpg"); pg.wait_for_timeout(2300)
        pg.click('.product >> nth=0'); pg.wait_for_timeout(300)
        print("upload items:", pg.locator(".item").count(), "| mood:", pg.inner_text("#mood"))
        pg.locator("#stage").screenshot(path="/tmp/ha/c-upload.png")
        m = b.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        m.goto("http://localhost:8765/#" + link.split("#")[1]); m.wait_for_timeout(2500)
        m.screenshot(path="/tmp/ha/c-mobile.png", full_page=False)
        m.evaluate("document.getElementById('studio').scrollIntoView()"); m.wait_for_timeout(300)
        m.screenshot(path="/tmp/ha/c-mobile2.png")
        print("errors:", errs)
        b.close()
finally:
    srv.terminate()
