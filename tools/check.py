"""End-to-end dev check: rooms, style, drag in 3D, rotate, share link, download, upload, mobile."""
import sys, subprocess, time
from playwright.sync_api import sync_playwright
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8777", "-d", "public"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
GL = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
# screen box of item i: projected bottom-centre and top-centre, in page px
BOX = """i => { const {state, camera} = roomPreview, it = state.items[i], r = document.querySelector('canvas.gl').getBoundingClientRect();
  const pr = (y) => { const v = it.group.localToWorld(new camera.position.constructor(0, y, 0)).project(camera); return [r.left + (v.x+1)/2*r.width, r.top + (1-v.y)/2*r.height]; };
  const b = pr(0), t = pr(it.size.y); return {bx: b[0], by: b[1], tx: t[0], ty: t[1], h: b[1]-t[1], z: it.z, yaw: it.yaw}; }"""
try:
    with sync_playwright() as p:
        b = p.chromium.launch(args=GL)
        ctx = b.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True, permissions=["clipboard-read", "clipboard-write"])
        pg = ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: m.type == "error" and errs.append(m.text))
        pg.goto("http://localhost:8777/"); pg.wait_for_timeout(3500)
        for rid in ["warm-living", "fireplace", "bright-corner"]:
            pg.click(f'.room-thumb[data-id="{rid}"]'); pg.wait_for_timeout(3000)
            print(rid, "|", pg.inner_text("#mood"), "| picks:", pg.eval_on_selector_all(".product .name", "els => els.slice(0,4).map(e=>e.textContent)"))
        pg.click('.room-thumb[data-id="warm-living"]'); pg.wait_for_timeout(3000)
        pg.click("#styleBtn"); pg.wait_for_timeout(4500)
        n = pg.evaluate("roomPreview.state.items.length"); print("styled items:", n)
        i = pg.evaluate("roomPreview.state.items.findIndex(i => i.p.category === 'Sofa')")
        a = pg.evaluate(BOX, i)
        sx, sy = a["bx"], a["by"] - a["h"] * 0.4
        pg.mouse.move(sx, sy); pg.mouse.down(); pg.mouse.move(sx + 60, sy + 90, steps=10); pg.mouse.up()
        a2 = pg.evaluate(BOX, i)
        print(f"drag sofa closer: z {a['z']:.2f} -> {a2['z']:.2f}, screen height {a['h']:.0f} -> {a2['h']:.0f}px")
        print("toolbar visible:", pg.is_visible("#toolbar"))
        pg.click('#toolbar [data-act="left"]'); pg.click('#toolbar [data-act="left"]')
        print("yaw after 2x rotate:", pg.evaluate(BOX, i)["yaw"])
        a3 = pg.evaluate(BOX, i); pg.mouse.move(a3["bx"], a3["by"] - a3["h"] * 0.4); pg.mouse.wheel(0, 100); pg.wait_for_timeout(200)
        print("yaw after wheel:", pg.evaluate(BOX, i)["yaw"])
        pg.wait_for_timeout(300)
        pg.screenshot(path="/tmp/ha/c-desktop.png")
        pg.click("#shareBtn"); pg.wait_for_timeout(300)
        link = pg.evaluate("navigator.clipboard.readText()"); print("share:", link[:160])
        with pg.expect_download() as d: pg.click("#downloadBtn")
        d.value.save_as("/tmp/ha/c-export.jpg"); print("export saved")
        pg2 = ctx.new_page(); pg2.on("pageerror", lambda e: errs.append(str(e))); pg2.goto(link); pg2.wait_for_timeout(4000)
        print("restored items:", pg2.evaluate("roomPreview.state.items.length"))
        pg.set_input_files(".room-thumb.upload input", sys.argv[1] if len(sys.argv) > 1 else "public/rooms/fireplace.jpg"); pg.wait_for_timeout(3500)
        pg.click('.product >> nth=0'); pg.wait_for_timeout(1200)
        print("upload items:", pg.evaluate("roomPreview.state.items.length"), "| mood:", pg.inner_text("#mood"))
        pg.locator("#stage").screenshot(path="/tmp/ha/c-upload.png")
        m = b.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        m.on("pageerror", lambda e: errs.append(str(e)))
        m.goto("http://localhost:8777/#" + link.split("#")[1]); m.wait_for_timeout(4000)
        m.evaluate("document.getElementById('studio').scrollIntoView()"); m.wait_for_timeout(300)
        m.screenshot(path="/tmp/ha/c-mobile.png")
        print("mobile scrollWidth:", m.evaluate("document.documentElement.scrollWidth"))
        print("errors:", errs)
        b.close()
finally:
    srv.terminate()
