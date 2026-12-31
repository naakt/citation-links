"""Disposable loopback online UI smoke. Browser profiles cannot share cookies."""
import sys
from playwright.sync_api import sync_playwright, expect

def main(url):
    assert url.startswith("https://localhost:") and url.endswith("/online/")
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        errors = []
        failed_http = []
        try:
            a = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, ignore_https_errors=True).new_page()
            b = browser.new_context(viewport={"width": 1280, "height": 900}, ignore_https_errors=True).new_page()
            for page in (a, b):
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.on("response", lambda r: failed_http.append((r.status, r.url.split("?")[0])) if r.status >= 400 else None)
                page.on("dialog", lambda dialog: dialog.accept())
                page.goto(url)
                try:
                    expect(page.locator("#welcome")).to_contain_text("Playing as", timeout=15000)
                except AssertionError:
                    print("Online boot status:", page.locator("#message").inner_text(), "page errors:", errors, "HTTP failures:", failed_http)
                    raise
                expect(page.locator("input[type=password]")).to_have_count(0)
            a.locator("#settings summary").click()
            a.locator("#theme").select_option("dark")
            a.locator("#layout").select_option("mobile")
            expect(a.locator("html")).to_have_attribute("data-theme","dark")
            expect(a.locator("html")).to_have_attribute("data-layout","mobile")
            a.reload()
            expect(a.locator("#welcome")).to_contain_text("Playing as")
            expect(a.locator("html")).to_have_attribute("data-theme","dark")
            assert a.evaluate("document.documentElement.scrollWidth <= innerWidth")
            title = a.locator("#welcome").inner_text()
            assert title != b.locator("#welcome").inner_text()
            a.locator("#enqueue").click()
            expect(a.locator("#queue-status")).to_be_visible()
            a.locator("#dequeue").click()
            expect(a.locator("#queue-status")).to_be_hidden()
            a.locator("#enqueue").click()
            b.locator("#enqueue").click()
            for page in (a, b):
                expect(page.locator("#phase")).to_contain_text("Anonymous duel", timeout=15000)
                expect(page.locator(".choice").first).to_be_visible(timeout=15000)
                expect(page.locator("#players li")).to_have_count(2)
                expect(page.locator("#launch")).to_be_hidden()
            a.locator(".choice").first.click()
            expect(a.locator("#race")).to_contain_text("1 hop")
            expect(b.locator("#race")).to_contain_text("0 hops")
            a.locator("#route-toggle summary").click()
            expect(a.locator("#route-graph svg")).to_be_visible()
            expect(a.locator("#route-graph")).to_have_attribute("data-fitted","true")
            a.locator("#zoom-in").click()
            expect(a.locator("#route-graph")).to_have_attribute("data-fitted","false")
            a.locator("#zoom-fit").click()
            expect(a.locator("#route-graph")).to_have_attribute("data-fitted","true")
            a.reload()
            expect(a.locator("#welcome")).to_have_text(title)
            expect(a.locator("#race")).to_contain_text("1 hop")
            for page in (a, b):
                page.get_by_role("button", name="Quit race").click()
            for page in (a, b):
                expect(page.locator("#phase")).to_have_text("Final scores", timeout=15000)
                page.locator("#leave").click()
                expect(page.locator("#enqueue")).to_be_visible()
            a.locator("#rankings summary").click()
            expect(a.locator("#leaderboard li").first).to_be_visible()
            a.locator("#custom summary").click()
            expect(a.locator("#custom-start")).to_be_enabled()
            a.locator("#duration").select_option("180")
            a.locator("#target-hint").uncheck()
            a.locator("#custom-start").click()
            expect(a.locator("#race")).to_contain_text("custom")
            expect(a.locator("#race")).to_contain_text("seconds left")
            for mode,selector in (("metro",".citation-subway"),("dungeon",".citation-dungeon"),("graph",".citation-knowledge-graph"),("list",".online-choices")):
                a.locator("#race-view").select_option(mode)
                expect(a.locator(selector)).to_be_visible()
                assert a.evaluate("document.documentElement.scrollWidth <= innerWidth")
            a.get_by_role("button", name="Quit race").click()
            a.locator("#citation-view").select_option("fog")
            expect(a.locator("#target-hint")).not_to_be_checked()
            a.locator("#custom-start").click()
            expect(a.locator(".citation-atlas")).to_be_visible()
            expect(a.locator("#race-view")).to_be_disabled()
            expect(a.locator(".citation-atlas").locator("[data-atlas-center]")).to_have_count(1)
            a.locator(".citation-atlas-link").first.click()
            expect(a.locator("#race")).to_contain_text("1 hop")
            a.reload()
            expect(a.locator("#race-view")).to_be_disabled()
            expect(a.locator(".citation-atlas")).to_be_visible()
            a.get_by_role("button", name="Quit race").click()
            # Reload resets native details state; reopen custom settings after the Fog race.
            a.locator("#custom summary").click()
            expect(a.locator("#citation-view")).to_be_visible()
            a.locator("#citation-view").select_option("tree")
            a.locator("#modifier").select_option("standard")
            expect(a.locator("#custom-start")).to_be_enabled()
            a.locator("#custom-start").click()
            expect(a.locator(".citation-inspect").first).to_be_visible()
            a.locator(".citation-inspect").first.click()
            expect(a.locator(".citation-tree-next")).to_contain_text("Potential next choices")
            expect(a.locator("#race")).to_contain_text("0 hops")
            a.locator("[data-preview-commit=true]").click()
            expect(a.locator("#race")).to_contain_text("1 hop")
            a.get_by_role("button", name="Quit race").click()
            c = browser.new_context(ignore_https_errors=True).new_page()
            urls = []
            c.on("request", lambda r: urls.append(r.url))
            c.goto(url.replace("/online/", "/play/"))
            expect(c.locator("#menu-play")).to_be_visible()
            assert not any("/online/" in request for request in urls)
            assert not errors, errors
            print("Online mobile/desktop queue, isolation, resume, scores and Lite smoke passed")
        finally:
            browser.close()

if __name__ == "__main__":
    main(sys.argv[1])
