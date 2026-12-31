"""Isolated localhost WebGL browser regression; no real user session."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

def ready(page):
    expect(page.locator("#load-state")).to_be_hidden(timeout=30000)
    expect(page.locator("#level")).to_be_enabled()
    assert page.locator("#scene").evaluate("(el) => el.width > 0 && el.height > 0")
    assert page.locator("#scene").evaluate("(el) => {const gl=el.getContext('webgl');return !!gl && gl.getError() === gl.NO_ERROR;}")

def retrieve(page, hops):
    if page.locator("#walk").is_enabled():
        page.locator("#walk").click()
    expect(page.locator("#route-distance")).to_contain_text("At the shelf", timeout=90000)
    page.locator("#scene").focus()
    page.keyboard.press("e")
    expect(page.locator("#retrieve")).to_be_enabled(timeout=5000)
    page.keyboard.press("e")
    expect(page.locator("#hop-count")).to_have_text(str(hops))
    expect(page.locator("#trail li")).to_have_count(hops + 1)

def run():
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=str(ROOT)))
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(args=[
                "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
                "--no-sandbox",
            ])
            url = f"http://127.0.0.1:{server.server_port}/"
            page = browser.new_page(viewport={"width": 1180, "height": 800})
            errors = []
            page.on("pageerror", lambda err: errors.append(str(err)))
            page.add_init_script("Math.random = () => 0.271828;")
            page.goto(url)
            ready(page)
            expect(page.locator("#level option")).to_have_count(7)
            assert page.locator("#camera option").evaluate_all("(els) => els.map(el => el.value)") == ["first", "third"]
            page.locator("#camera").select_option("third")
            expect(page.locator("#crosshair")).to_be_hidden()
            page.locator("#camera").select_option("first")
            expect(page.locator("#crosshair")).to_be_visible()
            # WASD changes the map's player-marker position; mouse drag changes view.
            marker = """() => {let c=document.querySelector('#map'), d=c.getContext('2d').getImageData(0,0,c.width,c.height).data, x=0,y=0,n=0; for(let i=0;i<d.length;i+=4) if(d[i]===255&&d[i+1]===255&&d[i+2]===255&&d[i+3]===255){x+=(i/4)%c.width;y+=Math.floor(i/4/c.width);n++;} return [Math.round(x/Math.max(1,n)),Math.round(y/Math.max(1,n))];}"""
            page.wait_for_timeout(350)
            start = page.evaluate(marker)
            page.locator("#scene").focus()
            page.keyboard.down("w")
            page.wait_for_timeout(1300)
            page.keyboard.up("w")
            page.wait_for_timeout(450)
            assert page.evaluate(marker) != start, "WASD should move the player marker"
            page.locator("#route-toggle").click()
            expect(page.locator("#route-toggle")).to_have_attribute("aria-pressed", "false")
            page.locator("#route-toggle").click()
            page.locator("#lantern-toggle").click()
            expect(page.locator("#lantern-toggle")).to_have_attribute("aria-pressed", "false")
            page.locator("#effects-toggle").click()
            expect(page.locator("#effects-toggle")).to_have_attribute("aria-pressed", "false")
            retrieve(page, 0)
            expect(page.locator("#choices .choice").first).to_be_visible()
            page.locator("#choices .choice").first.click()
            retrieve(page, 1)
            assert not errors, errors
            # Verify all seven can be selected and rendered; no download or navigation.
            labels = page.locator("#level option").all_text_contents()
            for index in range(7):
                page.locator("#level").select_option(str(index))
                ready(page)
                expect(page.locator("#level-name")).to_contain_text(labels[index].split(" · ")[0])
            assert not errors, errors
            # Touch-friendly responsive layout and reduced-motion default.
            mobile = browser.new_page(viewport={"width": 360, "height": 780},
                                      is_mobile=True, has_touch=True, reduced_motion="reduce")
            mobile.on("pageerror", lambda err: errors.append(str(err)))
            mobile.goto(url)
            ready(mobile)
            expect(mobile.locator("#effects-toggle")).to_have_attribute("aria-pressed", "false")
            assert mobile.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth")
            mobile.locator("#camera").select_option("third")
            expect(mobile.locator("#crosshair")).to_be_hidden()
            expect(mobile.locator('[data-move="w"]')).to_be_visible()
            assert not errors, errors
            browser.close()
        print("Library Mode desktop and touch browser smoke test passed")
    finally:
        server.shutdown()
        server.server_close()
        thread.join()

if __name__ == "__main__":
    run()
