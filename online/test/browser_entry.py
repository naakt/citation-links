import json
from pathlib import Path
from playwright.sync_api import expect


def check_quick_start_recovery(browser, url):
    with browser.new_context(ignore_https_errors=True) as context:
        page = context.new_page()
        actions = []
        started_id = None

        def intercept(route):
            nonlocal started_id
            action = route.request.post_data_json["action"]
            actions.append(action)
            if action == "start":
                response = route.fetch()
                started_id = response.json()["race"]["id"]
                route.fulfill(response=response)
            elif action == "state" and actions.count("state") == 1:
                route.fulfill(status=503, json={})
            else:
                route.continue_()

        def race_response(action):
            return lambda response: response.url == url+"race" and response.request.post_data_json["action"] == action

        page.route("**/online/race", intercept)
        page.goto(url.replace("/online/", "/play/"))
        page.get_by_role("button", name="Play a 5-minute race").click()
        expect(page.locator("#message")).to_contain_text("Server capacity reached")
        with page.expect_response(race_response("state")) as resumed:
            page.get_by_role("button", name="Refresh", exact=True).click(timeout=5000)
        expect(page.get_by_role("timer")).to_be_visible()
        assert resumed.value.json()["race"]["id"] == started_id
        assert actions == ["start", "state", "state"], actions


def check_main_menu(browser, url):
    # The online-enabled main menu can start or resume without visiting a mode page.
    start_guest = browser.new_context(ignore_https_errors=True)
    landing = start_guest.new_page()
    first_requests = []
    landing.on("request", lambda r: first_requests.append(r.url) if r.resource_type in ("xhr", "fetch") else None)
    landing.goto(url.replace("/online/", "/play/"))
    expect(landing.locator("#brand-menu small")).to_have_text("ONLINE")
    landing.get_by_role("button", name="Play a 5-minute race").click()
    expect(landing.get_by_role("timer")).to_be_visible()
    assert not any("/play/datasets/" in u for u in first_requests), first_requests
    assert [u[len(url):] for u in first_requests if u.startswith(url)] == ["identity", "race", "race"], first_requests
    race_id = landing.evaluate("""async()=> (await (await fetch('./race',{
        method:'POST',headers:{'Content-Type':'application/json'},referrerPolicy:'same-origin',
        body:JSON.stringify({action:'state'})})).json()).race.id""")
    menu_reads = []
    def record_menu_read(request):
        if request.url in (url+"race", url+"activity") and "/play/" in request.frame.url:
            menu_reads.append((request.method, request.url))
    landing.on("request", record_menu_read)
    landing.get_by_role("link", name="Research Race Online — return to main menu").click()
    expect(landing).to_have_url(url.replace("/online/", "/play/"))
    expect(landing.locator("#brand-menu small")).to_have_text("ONLINE")
    expect(landing).to_have_title("Main menu · Research Race Online")
    landing.get_by_role("button", name="Resume race").click()
    expect(landing.get_by_role("timer")).to_be_visible()
    assert landing.evaluate("""async()=> (await (await fetch('./race',{
        method:'POST',headers:{'Content-Type':'application/json'},referrerPolicy:'same-origin',
        body:JSON.stringify({action:'state'})})).json()).race.id""") == race_id
    assert len(menu_reads) >= 2, menu_reads  # Returning to the menu and confirming Resume.
    assert all(read == ("GET", url+"activity") for read in menu_reads), menu_reads
    landing.get_by_role("link", name="Research Race Online — return to main menu").click()
    landing.get_by_role("link", name="Explore Online papers").click()
    with landing.expect_response(lambda response: response.url == url+"race" and
            response.request.post_data_json["action"] == "state") as resumed:
        landing.get_by_role("link", name="Resume your race").click()
    expect(landing.get_by_role("timer")).to_be_visible()
    assert resumed.value.json()["race"]["id"] == race_id
    start_guest.close()
    c = browser.new_context(ignore_https_errors=True).new_page()
    urls = []
    c.on("request", lambda r: urls.append(r.url))
    c.goto(url.replace("/online/", "/play/"))
    for visit in ("fresh", "returning"):
        explorer = c.get_by_role("link", name="Explore Online papers")
        expect(explorer).to_have_attribute("href", "/online/explore.html")
        if visit == "fresh":
            assert not any(u.startswith(url) for u in urls), urls
        explorer.focus()
        explorer.press("Enter")
        expect(c).to_have_url(url+"explore.html")
        expect(c.locator("#explore-result")).to_be_visible()
        expect(c.get_by_role("link", name="Explore in Lite")).to_have_attribute("href", "/play/explore.html")
        assert not any("/play/datasets/" in u for u in urls), urls
        c.get_by_role("link", name="Research Race Online — return to main menu").click()
    c.locator("#menu-play").click()
    expect(c.locator("#quick-play")).to_be_enabled()
    expect(c.locator("#brand-menu small")).to_have_text("LITE")
    expect(c).to_have_title("Research Race Lite — Citation Racing")
    assert any("/play/datasets/" in u for u in urls)
    c.locator("#setup-menu").click()
    expect(c.locator("#brand-menu small")).to_have_text("ONLINE")
    expect(c).to_have_title("Main menu · Research Race Online")

    c.go_back()
    expect(c.locator("#brand-menu small")).to_have_text("LITE")
    expect(c).to_have_title("Research Race Lite — Citation Racing")
    c.go_forward()
    expect(c.locator("#brand-menu small")).to_have_text("ONLINE")
    expect(c).to_have_title("Main menu · Research Race Online")

    # Open a pin in a cold menu with both the default and an alternate snapshot.
    public = Path(__file__).resolve().parents[2] / "shared" / "play"
    manifest = json.loads((public / "manifest.json").read_text())
    for corpus in ("arxiv", "demo"):
        entry = next(item for item in manifest["datasets"] if item["corpus"] == corpus and item["active"])
        challenge = json.loads((public / entry["file"]).read_text())["challenges"][0]["id"]
        with browser.new_context(ignore_https_errors=True) as pinned_context:
            page = pinned_context.new_page()
            snapshots = []
            page.on("request", lambda request: snapshots.append(request.url) if "/play/datasets/" in request.url else None)
            page.goto(url.replace("/online/", "/play/"))
            expect(page.get_by_role("button", name="Play a 5-minute race")).to_be_visible()
            assert not snapshots, snapshots
            fragment = f"#dataset={entry['id']}&challenge={challenge}&seconds=180"
            page.evaluate("(hash)=>location.hash=hash", fragment)
            expect(page.locator("#challenge-step")).to_be_visible()
            expect(page.locator("#challenge-select")).to_have_value(challenge)
            expect(page.locator("#bib-status")).to_contain_text("saved paper(s)")
            pinned_url = url.replace("/online/", "/play/") + entry["file"]
            assert snapshots.count(pinned_url) == 1, snapshots


def check_blocked_explorer_return(browser, url):
    for mode, control, action in [("solo", "#start", "start"), ("multiplayer", "#create", "create")]:
        with browser.new_context(ignore_https_errors=True) as context:
            page = context.new_page()
            page.goto(url+mode+".html")
            def race_action(name):
                return lambda r: r.url == url+"race" and r.request.post_data_json["action"] == name
            with page.expect_response(race_action(action)) as started:
                page.locator(control).click()
            original = started.value.json()
            reads = []
            def record(request):
                if request.resource_type in ("xhr", "fetch") and request.frame.url.startswith(url+"explore.html"):
                    reads.append(request.url)
            page.on("request", record)
            page.goto(url+"explore.html#paper")
            link = page.locator("#explore-status").get_by_role("link")
            expect(link).to_have_attribute("href", "./"+mode+".html")
            expect(page.locator("#explore-result")).to_be_hidden()
            assert reads == [url+"identity", url+"me", url+"explore"], reads
            with page.expect_response(race_action("state")) as resumed:
                link.focus()
                link.press("Enter")
            expect(page).to_have_url(url+mode+".html")
            restored = resumed.value.json()
            if mode == "solo":
                assert restored["race"]["id"] == original["race"]["id"]
                expect(page.get_by_role("timer")).to_be_visible()
            else:
                assert restored["room"]["code"] == original["room"]["code"]
                expect(page.locator("#invite-link")).to_be_visible()
