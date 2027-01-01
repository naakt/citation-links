"""Disposable loopback online UI smoke. Browser profiles cannot share cookies."""
import re
import sys
import time
from playwright.sync_api import sync_playwright, expect

def check_duplicate_move(page, url):
    # Hold the move request in transit. Both clicks
    # reach the real UI before it can render the next station.
    held = []
    requests = []
    def hold_move(route):
        if route.request.post_data_json.get("action") == "move":
            requests.append(route.request.post_data_json)
            if len(requests) == 1:
                held.append(route)
                return
        route.continue_()
    page.route(url+"race", hold_move)
    try:
        choice = page.locator(".choice:not(.is-target)").first
        choice.evaluate("b=>{b.click(); b.click();}")
        expect(page.locator("#race-action-status")).to_have_text("Confirming hop…")
        page.wait_for_function("document.querySelector('#race-action-status')?.textContent.length > 0")
        assert held
        held[0].fulfill(response=held[0].fetch())
        expect(page.locator(".metric-strip")).to_contain_text("1 hop")
        # A subsequent legitimate action must work. Its response is also a
        # synchronization point after the first request queue drains.
        page.get_by_role("button", name="Quit race").click()
        expect(page.locator("#setup")).to_be_visible()
        assert len(requests) == 1
        expect(page.locator("#message")).not_to_contain_text("Refresh")
    finally:
        page.unroute(url+"race", hold_move)


def check_unavailable_invitation(page, url):
    invite = url+"multiplayer.html#join=0000000000000000"
    page.goto(invite)
    page.route("**/online/activity", lambda route: route.fulfill(status=503), times=1)
    page.locator("#accept-invite").click()
    expect(page.locator("#message")).to_contain_text("Could not check your current game")
    expect(page).to_have_url(invite)
    page.locator("#accept-invite").click()
    expect(page.locator("#message")).to_contain_text("room may have started or closed")
    page.locator("#dismiss-invite").click()
    expect(page.locator("#join")).to_be_visible()


def check_full_room_feedback(pw, page, url, invite):
    options = url+"multiplayer.html"
    code = invite.split("#join=")[1]
    origin = url.removesuffix("/online/")
    guests = []
    try:
        # Fill the host's five guest seats in the disposable server without running five extra browsers.
        for _ in range(5):
            client = pw.request.new_context(ignore_https_errors=True, extra_http_headers={"Origin":origin})
            guests.append(client)
            assert client.post(url+"identity",data={}).ok
            assert client.post(url+"race",data={"action":"join","code":code}).ok
        for invited in (True, False):
            page.goto(invite if invited else options)
            if not invited:
                page.locator("#code").fill(code)
            join = page.locator("#accept-invite" if invited else "#join button")
            with page.expect_response(lambda r:r.url==url+"race" and r.request.post_data_json.get("action")=="join") as result:
                join.click()
            assert result.value.status == 429 and result.value.json()["code"] == "room_full"
            expect(page.locator("#message")).to_contain_text("This multiplayer room is full. All 6 seats are taken.")
            back = page.get_by_role("link", name="Back to multiplayer options")
            expect(back).to_have_attribute("href", "./multiplayer.html")
            back.click()
            expect(page).to_have_url(options)
            expect(page.locator("#enqueue")).to_be_focused()
            expect(page.locator("#message")).to_be_empty()
        page.goto(invite)
        page.locator("#accept-invite").click()
        expect(page.locator("#room-full-notice")).to_be_visible()
        other_code = "1111111111111111" if code != "1111111111111111" else "2222222222222222"
        page.goto(options+"#join="+other_code)
        expect(page.locator("#invite-detail")).to_contain_text(other_code)
        expect(page.locator("#message")).to_be_empty()
        page.locator("#dismiss-invite").click()
        page.locator("#code").fill(code)
        page.locator("#join button").click()
        expect(page.locator("#room-full-notice")).to_be_visible()
        page.locator("#code").fill(other_code)
        expect(page.locator("#message")).to_be_empty()
    finally:
        for client in guests:
            client.post(url+"race",data={"action":"leave","code":code})
            client.dispose()
    # Ordinary traffic throttling also returns 429 and has a different recovery path.
    page.locator("#code").fill(code)
    page.route("**/online/race",lambda route:route.fulfill(status=429,json={"error":429}),times=1)
    page.locator("#join button").click()
    expect(page.locator("#message")).to_contain_text("Please wait a minute")
    expect(page.get_by_role("link",name="Back to multiplayer options")).to_have_count(0)


def check_busy_invitation(page, url, invite):
    expect(page.locator("#accept-invite")).to_be_enabled()
    solo = page.context.new_page()
    solo.on("dialog", lambda dialog: dialog.accept())
    solo.goto(url+"solo.html")
    solo.locator("#start").click()
    expect(solo.get_by_role("timer")).to_be_visible()

    activity_reads = []
    page.on("request", lambda req: activity_reads.append(req.url) if req.url == url+"activity" else None)
    page.locator("#accept-invite").click()
    expect(page.locator("#message")).to_contain_text("Finish or leave your current activity")
    expect(page).to_have_url(invite)
    assert len(activity_reads) == 1
    solo.get_by_role("button", name="Quit race").click()
    expect(solo.locator("#setup")).to_be_visible()
    solo.close()
    page.locator("#accept-invite").click()
    expect(page.locator("#players li")).to_have_count(2)
    assert len(activity_reads) == 1


def check_shared_challenge_recovery(page, url, shared, challenge):
    page.goto(url+"custom.html#challenge=truncated")
    # Wait until choices arrive so the initial disabled HTML cannot pass the test.
    expect(page.locator("#challenge option").nth(1)).to_be_attached()
    expect(page.locator("#challenge")).to_have_value("")
    expect(page.locator("#challenge-info")).to_contain_text("Choose a challenge")
    expect(page.locator("#custom-start")).to_be_disabled()
    expect(page.locator("#share-challenge")).to_be_disabled()
    page.locator("#challenge").select_option(challenge)
    expect(page.locator("#custom-start")).to_be_enabled()
    expect(page.locator("#share-challenge")).to_be_enabled()
    page.locator("#modifier").select_option("blind")
    expect(page.locator("#custom-start")).to_be_enabled()
    # Open a valid Standard link in the same tab, then follow one for a retired edition.
    page.goto(shared)
    expect(page.locator("#challenge")).to_have_value(challenge)
    expect(page.locator("#modifier")).to_have_value("standard")
    expect(page.locator("#duration")).to_have_value("180")
    expect(page.locator("#citation-view")).to_have_value("metro")
    retired = re.sub(r"dataset=[^&]+", "dataset=arxiv-"+24*"0", shared)
    page.goto(retired)
    expect(page.locator("#challenge-info")).to_contain_text("unavailable")
    expect(page.locator("#challenge")).to_have_value("")
    expect(page.locator("#custom-start")).to_be_disabled()
    expect(page.locator("#share-challenge")).to_be_disabled()
    page.locator("#shuffle").click()
    expect(page.locator("#custom-start")).to_be_enabled()
    expect(page.get_by_role("timer")).to_have_count(0)

def check_solo_citation_layout(page, url):
    page.goto(url+"solo.html")
    with page.expect_response(lambda r:r.url==url+"race" and r.request.post_data_json.get("action")=="start") as started:
        page.locator("#start").click()
    race=started.value.json()["race"]
    expect(page.locator(".race-destination h2")).to_have_text(race["destination"])
    expect(page.locator(".current-panel h2")).to_have_text(race["current"])
    expect(page.locator(".citation-panel #next-citation")).to_be_visible()
    controls=page.get_by_role("group",name="Citation controls")
    expect(controls.locator("#race-view")).to_be_visible()
    expect(page.locator(".citation-panel #citation-tools")).to_have_count(0)
    if race["hint"]:
        expect(controls.get_by_role("button",name="Link hint",exact=False)).to_be_visible()
    field=page.locator('.online-choices[data-citation-view="list"]')
    for width,columns in [(1440,2),(320,1),(760,1),(1024,2)]:
        page.set_viewport_size({"width":width,"height":850})
        tracks=field.evaluate("el=>getComputedStyle(el).gridTemplateColumns.split(' ')")
        assert len(tracks)==columns,(width,tracks)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if width==1440:
            assert field.bounding_box()["width"]>900
        if field.locator(".choice").count()>=2:
            first,second=[field.locator(".choice").nth(i).bounding_box() for i in range(2)]
            assert (abs(first["y"]-second["y"])<1)==(columns==2)
    controls.locator("#race-view").select_option("metro")
    expect(page.locator(".citation-subway")).to_be_visible()
    controls.locator("#race-view").select_option("list")
    choice=field.locator(".choice:not(.is-target)").first
    title=choice.locator("strong").inner_text()
    choice.focus()
    page.keyboard.press("Enter")
    expect(page.locator(".current-panel h2")).to_have_text(title)
    expect(page.locator(".race-destination h2")).to_have_text(race["destination"])


def check_navigation_contrast(page, url):
    page.goto(url+"how-to-play.html")
    for theme in ("light", "dark"):
        page.emulate_media(color_scheme=theme)
        for link in page.locator(".online-back, .guide-steps a").all():
            link.focus()
            ratio = link.evaluate(r"""el => {
                const luminance = css => {
                    const rgb = css.match(/\d+/g).slice(0,3).map(n => Number(n)/255)
                        .map(n => n <= .04045 ? n/12.92 : ((n+.055)/1.055)**2.4);
                    return rgb[0]*.2126 + rgb[1]*.7152 + rgb[2]*.0722;
                };
                let bg = el;
                while (getComputedStyle(bg).backgroundColor === 'rgba(0, 0, 0, 0)') bg = bg.parentElement;
                const a=luminance(getComputedStyle(el).color), b=luminance(getComputedStyle(bg).backgroundColor);
                return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
            }""")
            assert ratio >= 4.5, (theme, link.inner_text(), ratio)
    page.emulate_media(color_scheme="light")

def check_search_page_retry(page, url):
    page.goto(url+"explore.html#paper")
    next_page = page.locator("#search-next")
    previous = page.locator("#search-prev")
    counter = page.locator("#search-page")
    next_page.click()
    expect(counter).to_contain_text("2 /")
    titles = page.locator("#search-results strong").all_text_contents()
    page.route("**/online/explore", lambda route: route.fulfill(status=429, body="{}"), times=1)
    next_page.click()
    expect(page.locator("#explore-status")).to_contain_text("Wait before requesting another page")
    expect(counter).to_contain_text("2 /")
    assert page.locator("#search-results strong").all_text_contents() == titles
    expect(previous).to_be_enabled()
    expect(next_page).to_be_enabled()
    next_page.click()
    expect(counter).to_contain_text("3 /")
    previous.click()
    expect(counter).to_contain_text("2 /")
    assert page.locator("#search-results strong").all_text_contents() == titles

def pace_explorer_request(route):
    # The two automated journeys share the production limit of 12 explorer reads per second.
    time.sleep(0.12)
    route.continue_()


def check_first_route_history(page, url):
    page.goto(url+"explore.html#path")
    page.get_by_role("button", name="Use as start").first.click()
    page.get_by_role("button", name="Use as destination").nth(1).click()
    start = page.locator("#start-paper").inner_text()
    end = page.locator("#end-paper").inner_text()
    page.locator("#path-go").click()
    expect(page.locator("#explore-result")).to_be_visible()
    title = page.locator("#result-title").inner_text()
    page.get_by_role("link", name="Explore in Lite", exact=True).click()
    expect(page).to_have_url(re.compile(r"/play/"))
    page.go_back()
    expect(page.locator("#start-paper")).to_have_text(start)
    expect(page.locator("#end-paper")).to_have_text(end)
    expect(page.locator("#explore-result")).to_be_visible()
    expect(page.locator("#result-title")).to_have_text(title)

    # A previous edition's endpoints cannot be replayed against a new graph.
    page.evaluate("history.replaceState({exploration:{...history.state.exploration,edition:'retired'}},'')")
    actions = []
    page.on("request", lambda r: actions.append(r.post_data_json["action"])
            if r.method == "POST" and r.url.endswith("/online/explore") else None)
    page.reload()
    expect(page.locator("#explore-status")).to_contain_text("catalogue edition has changed")
    expect(page.locator("#path-go")).to_be_disabled()
    expect(page.locator("#explore-result")).to_be_hidden()
    assert actions == ["search"], actions


def check_path_edits_after_back(page, url):
    page.goto(url+"explore.html#path")
    switch = page.get_by_role("link", name="Explore in Lite")
    expect(switch).to_have_attribute("href", "/play/between.html")
    starts = page.get_by_role("button", name="Use as start")
    starts.first.click()
    page.get_by_role("button", name="Use as destination").nth(1).click()
    page.locator("#path-go").click()
    node = page.locator("#explore-graph .hub-node").first
    node.press("Enter")
    expect(page).to_have_url(re.compile(r"#paper\?"))
    expect(switch).to_have_attribute("href", "/play/paper.html")
    page.go_back()
    expect(node).to_be_focused()
    expect(switch).to_have_attribute("href", "/play/between.html")

    query = page.locator("#query")
    # Use a real title from this edition so the test works with synthetic CI catalogues.
    title = page.locator("#search-results strong").nth(2).inner_text()
    query.fill(title[:80])
    page.locator("#search-form button").click()
    expect(page.locator("#search-results strong").first).to_contain_text(title[:80])
    starts.first.click()
    expected_start = page.locator("#start-paper").inner_text()
    expected_end = page.locator("#end-paper").inner_text()
    expect(page.locator("#explore-result")).to_be_hidden()

    actions = []
    page.on("request", lambda r: actions.append(r.post_data_json["action"])
            if r.method == "POST" and r.url.endswith("/online/explore") else None)
    page.reload()
    expect(starts.first).to_be_visible()
    expect(query).to_have_value(title[:80])
    expect(page.locator("#start-paper")).to_have_text(expected_start)
    expect(page.locator("#end-paper")).to_have_text(expected_end)
    expect(page.locator("#explore-result")).to_be_hidden()
    assert actions == ["search"], actions
    page.locator("#path-go").click()
    expect(page.locator("#explore-result")).to_be_visible()
    assert actions == ["search", "path"], actions
    actions.clear()
    page.reload()
    expect(page.locator("#explore-result")).to_be_visible()
    assert actions == ["search", "path"], actions
    actions.clear()
    page.route("**/online/explore", lambda route: route.fulfill(status=429, body="{}"), times=1)
    page.reload()
    expect(page.locator("#explore-status")).to_contain_text("Wait before requesting another page")
    expect(page.locator("#explore-result")).to_be_hidden()
    assert actions == ["search"], actions
    page.locator("#direction").select_option("references")
    actions.clear()
    page.reload()
    expect(starts.first).to_be_visible()
    expect(page.locator("#direction")).to_have_value("references")
    expect(page.locator("#explore-result")).to_be_hidden()
    assert actions == ["search"], actions

def check_paper_history(page, url):
    page.goto(url+"explore.html#paper")
    expect(page.get_by_role("button", name="Inspect paper").first).to_be_visible()
    # Returning to the results restores the submitted query and page.
    page.locator("#query").fill("a")
    page.locator("#search-form button").click()
    expect(page.locator("#search-next")).to_be_enabled()
    page.locator("#search-next").click()
    expect(page.locator("#search-page")).to_contain_text("2 /")
    before = page.locator("#search-results strong").all_text_contents()
    choice = page.get_by_role("button", name="Inspect paper").nth(2)
    choice.focus()
    prior_scroll = page.evaluate("scrollY")
    choice.press("Enter")
    expect(page.locator("#result-title")).to_have_text(before[2])
    bookmark = page.url
    page.go_back()
    expect(choice).to_be_focused()
    assert abs(page.evaluate("scrollY") - prior_scroll) < 3
    expect(page.locator("#query")).to_have_value("a")
    expect(page.locator("#search-page")).to_contain_text("2 /")
    assert page.locator("#search-results strong").all_text_contents() == before
    page.go_forward()
    expect(page.locator("#result-title")).to_have_text(before[2])
    retired = re.sub(r"edition=[^&]+", "edition=retired-edition", bookmark)
    page.goto(retired)
    expect(page.locator("#explore-status")).to_contain_text("edition has changed")
    page.goto(re.sub(r"id=[^&]+", "id=retired-paper", retired))
    expect(page.locator("#explore-status")).to_contain_text("Search the current edition")

def check_book_loader(browser, url):
    page = browser.new_page(ignore_https_errors=True)
    pending = []
    def hold(route):
        pending.append(route)
        page.evaluate("window.bookRequestPending = true")
    page.route("**/online/dossier", hold)
    page.goto(url+"dossier.html", wait_until="domcontentloaded")
    badge = page.locator("#page-loading")
    expect(badge).to_be_visible()
    page.wait_for_function("document.querySelector('#welcome').textContent.includes('Scores')")
    page.wait_for_function("window.bookRequestPending")
    pending.pop().continue_()
    expect(badge).to_be_hidden()
    page.close()


def main(url):
    assert url.startswith("https://localhost:") and url.endswith("/online/")
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        errors = []
        failed_http = []
        try:
            with browser.new_context(ignore_https_errors=True) as solo_context:
                check_solo_citation_layout(solo_context.new_page(), url)
            check_book_loader(browser, url)
            # Run this navigation sequence apart from the other explorer scenarios.
            with browser.new_context(ignore_https_errors=True) as path_context:
                path_context.route("**/online/explore", pace_explorer_request)
                check_first_route_history(path_context.new_page(), url)
                path_context.route("**/online/explore", pace_explorer_request)
                check_path_edits_after_back(path_context.new_page(), url)
            a = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, ignore_https_errors=True).new_page()
            b = browser.new_context(viewport={"width": 1280, "height": 900}, ignore_https_errors=True).new_page()
            for page in (a, b):
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.on("response", lambda r: failed_http.append((r.status, r.url.split("?")[0])) if r.status >= 400 else None)
                page.on("dialog", lambda dialog: dialog.accept())
                page.goto(url.removesuffix("/online/") + "/")
                expect(page).to_have_url(url.replace("/online/", "/play/"))
                expect(page.locator(".menu-options > *")).to_have_count(7)
                expect(page.locator(".menu-options .menu-primary")).to_have_count(1)
                page.get_by_role("link", name="Online Play", exact=True).click()
                expect(page).to_have_url(url)
                try:
                    expect(page.locator("#welcome")).to_contain_text("Scores & settings", timeout=15000)
                except AssertionError:
                    print("Online boot status:", page.locator("#message").inner_text(), "page errors:", errors, "HTTP failures:", failed_http)
                    raise
                expect(page.locator("input[type=password]")).to_have_count(0)
                expect(page.locator("main a")).to_have_count(4)
                expect(page.locator("#resume-activity")).to_have_count(0)
                page.locator("#welcome").click()
                page.get_by_role("link", name="Explore papers and citations").click()
                expect(page).to_have_url(url + "explore.html")
                for path in ("explore.html", "privacy.html", "solo.html"):
                    if not page.url.endswith(path):
                        page.goto(url + path)
                    page.get_by_role("link", name="Research Race Online — return to main menu", exact=True).click()
                    expect(page).to_have_url(url.replace("/online/", "/play/"))
                    expect(page.locator("#menu-play")).to_be_visible()
                page.get_by_role("link", name="Online Play", exact=True).click()
                expect(page).to_have_url(url)
                expect(page.locator("main button, main select, main input, main details")).to_have_count(0)
                choices = page.locator("#menu > a")
                expect(choices).to_have_count(3)
                for index, name in enumerate(("Solo Race", "Multiplayer Room", "Custom Races")):
                    expect(choices.nth(index)).to_have_accessible_name(name)
                welcome = page.locator("#welcome").bounding_box()
                assert welcome["x"] + welcome["width"] > page.viewport_size["width"] / 2 and welcome["y"] < 100
                assert welcome["x"] + welcome["width"] <= page.viewport_size["width"]
                expect(page.locator("details, #race, #explore-view, #route-review")).to_have_count(0)
                for name, path in (("Solo Race","solo"),("Multiplayer Room","multiplayer"),("Custom Races","custom")):
                    page.get_by_role("link",name=name,exact=True).click()
                    expect(page).to_have_url(url+path+".html")
                    expect(page.locator("h1")).to_have_text(name)
                    page.go_back()
                    expect(page).to_have_url(url)
                page.get_by_role("link",name="How to Play Online").click()
                expect(page).to_have_url(url+"how-to-play.html")
                page.locator("#guide-start").click()
                page.locator("#guide-next").click()
                page.locator("#practice-hop").click()
                expect(page.locator("#practice-result")).to_contain_text("one hop")
                page.locator("#guide-next").click()
                expect(page.get_by_role("heading",name="Play together")).to_be_visible()
                page.keyboard.press("Escape")
                expect(page.locator("#guide-start")).to_be_focused()
                page.get_by_role("link",name="← Online Play").click()
            # Until the optional guide module loads, the instructions and native links work.
            b.route("**/guide.mjs", lambda route: route.abort())
            b.goto(url+"how-to-play.html")
            expect(b.locator("#guide-start, #practice-hop").first).to_be_hidden()
            expect(b.locator("#practice-hop")).to_be_hidden()
            expect(b.get_by_role("link",name="Multiplayer Room")).to_be_visible()
            b.unroute("**/guide.mjs")
            pending_account = []
            b.route("**/account.mjs", lambda route: pending_account.append(route))
            b.goto(url+"account.html", wait_until="commit")
            b.locator("#settings summary").click()
            expect(b.locator("#theme")).to_be_disabled()
            expect(b.locator("#layout")).to_be_disabled()
            b.locator("#rankings summary").click()
            pending_account.pop().continue_()
            expect(b.locator("#leaderboard li").first).to_be_visible()
            expect(b.locator("#theme")).to_be_enabled()
            b.unroute("**/account.mjs")
            b.goto(url.replace("/online/", "/play/#how-to-play"))
            b.get_by_role("link", name="Start online walkthrough").click()
            expect(b).to_have_url(url+"how-to-play.html")
            b.get_by_role("link",name="← Online Play").click()
            a.locator("#welcome").click()
            a.locator("#settings summary").click()
            a.locator("#theme").select_option("dark")
            a.locator("#layout").select_option("mobile")
            expect(a.locator("html")).to_have_attribute("data-theme","dark")
            expect(a.locator("html")).to_have_attribute("data-layout","mobile")
            a.reload()
            expect(a.locator("#welcome")).to_contain_text("Scores & settings")
            expect(a.locator("html")).to_have_attribute("data-theme","dark")
            assert a.evaluate("document.documentElement.scrollWidth <= innerWidth")
            title = a.locator("#welcome").inner_text()
            assert title != b.locator("#welcome").inner_text()
            for page in (a, b):
                page.goto(url)
                page.get_by_role("link",name="Multiplayer Room",exact=True).click()
            expect(a.locator("#queue-count")).to_have_text("0 players waiting at last check.")
            a.locator("#enqueue").click()
            expect(a.locator("#queue-count")).to_have_text("1 player waiting at last check (including you).")
            b.reload()
            expect(b.locator("#queue-count")).to_have_text("1 player waiting at last check.")
            expect(a.locator("#queue-status")).to_be_visible()
            a.get_by_role("button", name="Leave and play solo").click()
            expect(a).to_have_url(url+"solo.html")
            expect(a.locator("#race")).to_contain_text("move one hop toward the destination")
            a.get_by_role("button", name="Quit race").click()
            expect(a.get_by_role("button", name="Start a five-minute race", exact=True)).to_be_visible()
            a.goto(url+"multiplayer.html")
            a.locator("#enqueue").click()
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
            expect(a.locator("#route-review,#route-graph,#route-list,#explore-view")).to_have_count(0)
            a.reload()
            expect(a.locator("#welcome")).to_have_text(title)
            expect(a.locator("#race")).to_contain_text("1 hop")
            for page in (a, b):
                page.get_by_role("button", name="Quit race").click()
            for page in (a, b):
                expect(page.locator("#phase")).to_have_text("Final scores", timeout=15000)
                page.locator("#leave").click()
                expect(page.locator("#setup")).to_be_visible()
            a.goto(url)
            a.get_by_role("link",name="Solo Race",exact=True).click()
            a.locator("#start").click()
            expect(a).to_have_url(url+"solo.html")
            expect(a.get_by_role("timer")).to_be_visible()
            check_duplicate_move(a, url)
            a.goto(url)
            a.get_by_role("link",name="Multiplayer Room",exact=True).click()
            a.locator("#create").click()
            expect(a.locator("#invite-link")).to_be_visible()
            link = a.locator("#invite-link").input_value()
            a.evaluate("Object.defineProperty(navigator,'share',{configurable:true,value:async data=>{window.sharePayload=data;}})")
            a.locator("#share-room").click()
            assert a.evaluate("window.sharePayload.url") == link
            a.evaluate("Object.defineProperty(navigator,'share',{configurable:true,value:undefined})")
            a.evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async s=>{window.clipboardText=s;}}})")
            a.locator("#share-room").click()
            expect(a.locator("#share-status")).to_have_text("Invite link copied.")
            assert a.evaluate("window.clipboardText") == link
            a.evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined})")
            a.locator("#share-room").click()
            expect(a.locator("#invite-link")).to_be_focused()
            assert a.locator("#invite-link").evaluate("el=>el.value.slice(el.selectionStart,el.selectionEnd)") == link
            assert link.startswith(url+"multiplayer.html#join=")
            check_full_room_feedback(pw, b, url, link)
            check_unavailable_invitation(b, url)
            b.goto(link)
            expect(b.locator("#invitation")).to_be_visible()
            expect(b.get_by_role("button", name="Join room", exact=True)).to_have_count(1)
            expect(b.locator("#room")).to_be_hidden()
            check_busy_invitation(b, url, link)
            expect(b).to_have_url(url+"multiplayer.html")
            expect(a.locator("#launch")).to_be_enabled(timeout=15000)
            a.locator("#launch").click()
            for page in (a, b):
                expect(page.locator(".choice").first).to_be_visible(timeout=15000)
            expect(a.locator(".race-destination h2")).to_have_text(b.locator(".race-destination h2").inner_text())
            for page in (a, b):
                page.get_by_role("button", name="Quit race").click()
            for page in (a,b):
                expect(page.locator("#rematch-panel")).to_be_visible(timeout=15000)
                page.locator("#ready").click()
            expect(a.locator("#ready-count")).to_have_text("2 of 2 ready", timeout=15000)
            a.locator("#rematch").click()
            for page in (a,b):
                expect(page.locator(".choice").first).to_be_visible(timeout=15000)
                page.get_by_role("button", name="Quit race").click()
            for page in (a, b):
                expect(page.locator("#phase")).to_have_text("Final scores",timeout=15000)
                page.locator("#leave").click()
            # Reports are separate from clean mode setup and survive navigation.
            a.goto(url+"dossier.html")
            expect(a.locator("#outcome")).to_contain_text("quit")
            a.get_by_text("Reading list", exact=True).click()
            expect(a.locator("#papers li").first).to_be_visible()
            expect(a.locator("#papers")).to_have_attribute("start", "1")
            a.get_by_text("Route graph", exact=True).click()
            expect(a.locator("#graph svg")).to_be_visible()
            with a.expect_download() as downloaded:
                a.locator("#download").click()
            assert downloaded.value.suggested_filename == "research-race-dossier.json"
            a.locator("#welcome").click()
            a.locator("#rankings summary").click()
            expect(a.locator("#leaderboard li").first).to_be_visible()
            a.goto(url+"custom.html")
            a.locator("#citation-view").select_option("metro")
            expect(a.locator("#citation-view")).to_have_value("metro")
            expect(a.locator("#custom-start")).to_be_enabled()
            a.locator("#challenge-search").fill("no matching challenge 900000")
            expect(a.locator("#custom-start")).to_be_disabled()
            a.locator("#challenge-search").fill("")
            expect(a.locator("#custom-start")).to_be_enabled()
            a.locator("#race-options summary").click()
            a.locator("#pace-enabled").check()
            a.locator("#duration").select_option("180")
            shared_id = a.locator("#challenge").input_value()
            # Exercise manual-copy fallback as well as a fresh browser opening the pinned link.
            a.evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined})")
            a.locator("#share-challenge").click()
            shared = a.locator("#challenge-url").input_value()
            b.goto(shared)
            expect(b.locator("#challenge")).to_have_value(shared_id)
            expect(b.locator("#citation-view")).to_have_value("metro")
            expect(b.locator("#duration")).to_have_value("180")
            expect(b.get_by_role("timer")).to_have_count(0)
            a.locator("#target-hint").uncheck()
            a.locator("#custom-start").click()
            expect(a.locator("#race")).to_contain_text("custom")
            expect(a.get_by_role("timer")).to_have_text(re.compile(r"^\d+:\d{2}$"))
            expect(a.locator("#race")).to_contain_text("record a pace")
            expect(a.locator(".current-panel h2")).to_be_focused()
            a.locator(".choices-shortcut").click()
            expect(a.locator(".choice").first).to_be_focused()
            box = a.locator(".choice").first.bounding_box()
            assert box["y"] >= 0 and box["y"] + box["height"] <= a.viewport_size["height"]
            a.reload()
            expect(a.locator("#race")).to_contain_text("record a pace")
            expect(a.locator("#race-view")).to_be_visible()
            for mode,selector in (("metro",".citation-subway"),("dungeon",".citation-dungeon"),("graph",".citation-knowledge-graph"),("list",".online-choices")):
                a.locator("#race-view").select_option(mode)
                expect(a.locator(selector)).to_be_visible()
                if mode=="metro":
                    history=a.locator(".citation-subway-history")
                    original=history.element_handle()
                    search=a.get_by_role("searchbox")
                    search.fill("no-such-departure-0000")
                    expect(a.get_by_role("button",name="Clear filter")).to_be_visible()
                    expect(search).to_be_focused()
                    a.get_by_role("button",name="Clear filter").click()
                    expect(search).to_be_focused()
                    assert original.evaluate("node=>node===document.querySelector('.citation-subway-history')")
                    expect(a.get_by_role("button",name="Clear filter")).to_have_count(0)
                if mode=="dungeon":
                    doors=a.locator(".citation-dungeon [data-door]")
                    assert 0<doors.count()<=6
                    a.get_by_role("checkbox", name="Scale to more doors").check()
                    assert 0<doors.count()<=24
                    a.get_by_role("checkbox", name="Scale to more doors").uncheck()
                    doors.first.focus()
                    a.keyboard.press("ArrowRight")
                    expect(a.locator("#race")).to_contain_text("0 hops")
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
            expect(a.locator("#citation-view")).to_be_visible()
            a.locator("#citation-view").select_option("tree")
            a.locator("#modifier").select_option("standard")
            expect(a.locator("#custom-start")).to_be_enabled()
            a.locator("#custom-start").click()
            expect(a.locator(".citation-inspect").first).to_be_visible()
            a.locator(".citation-inspect").first.click()
            expect(a.locator(".citation-tree-next")).to_contain_text("Potential next choices")
            expect(a.locator("#race")).to_contain_text("0 hops")
            expect(a.locator("#race")).to_contain_text("0 hops")
            expect(a.locator("#route-graph")).to_be_hidden()
            a.get_by_role("button", name="Confirm selection and follow citation").click()
            expect(a.locator("#race")).to_contain_text("1 hop")
            a.get_by_role("button", name="Quit race").click()
            a.locator("#welcome").click()
            a.locator("#progress summary").click()
            expect(a.locator("#career")).to_contain_text("XP")
            expect(a.locator("#badges li")).to_have_count(7)
            a.goto(url+"solo.html")
            a.locator("#daily").click()
            expect(a.locator("#race")).to_contain_text("Daily · unranked")
            help_tab = a.context.new_page()
            help_tab.goto(url+"how-to-play.html")
            help_tab.locator("#quick-start").click()
            expect(help_tab.get_by_role("link", name="Return to your current game")).to_have_attribute("href", "./solo.html")
            help_tab.close()
            a.get_by_role("button", name="Quit race").click()
            expect(a.locator("#setup")).to_be_visible()
            a.goto(url)
            expect(a.locator("#race, #route-review, #explore-view")).to_have_count(0)
            a.goto(url+"solo.html")
            expect(a.locator("#setup")).to_be_visible()
            expect(a.locator("#race")).to_be_empty()
            a.goto(url+"explore.html#hubs")
            expect(a.locator("#explorer")).to_be_visible()
            expect(a.get_by_role("link", name="Explore in Lite")).to_have_attribute("href", "/play/explore.html")
            # Hubs are populated immediately on entry.
            expect(a.locator("#explore-graph .hub-node").first).to_be_visible()
            expect(a.locator("#explore-list li").first).to_be_visible()
            expect(a.locator("html")).to_have_attribute("data-layout", "mobile")
            expect(a.locator("html")).to_have_attribute("data-theme", "dark")
            a.locator("#explore-zoom-in").click()
            expect(a.locator("#explore-zoom-level")).to_have_text("150%")
            a.locator("#explore-zoom-fit").click()
            assert a.evaluate("document.documentElement.scrollWidth <= innerWidth")
            node = a.locator("#explore-graph .hub-node").first
            node.focus()
            node.press("ArrowRight")
            second = a.locator("#explore-graph .hub-node").nth(1)
            expect(second).to_be_focused()
            second.press("Tab")
            expect(a.locator("#node-open")).to_be_focused()
            second.focus()
            title = a.locator("#node-title").inner_text()
            second.press("Enter")
            expect(a.locator("#result-title")).to_have_text(title)
            assert "#paper?edition=" in a.url
            a.reload()
            expect(a.locator("#result-title")).to_have_text(title)
            expect(a.get_by_role("link", name="Paper connections")).to_have_attribute("aria-current", "page")
            a.locator("#search-form button").click()
            a.get_by_role("button", name="Inspect paper").first.click()
            expect(a.locator("#result-detail")).to_contain_text("outgoing")
            expect(a.locator("#explore-graph .hub-node").first).to_be_visible()
            a.get_by_role("link", name="Between papers").click()
            a.get_by_role("button", name="Use as start").first.click()
            a.get_by_role("button", name="Use as destination").nth(1).click()
            a.locator("#path-go").click()
            expect(a.locator("#result-title")).to_contain_text("shortest path")
            expect(a.locator("#explore-graph .hub-node").first).to_be_visible()
            a.goto(url+"how-to-play.html")
            a.get_by_role("link", name="Try the four-hop guided race in Lite").click()
            expect(a.get_by_text("Start the practice race", exact=True)).to_be_visible()
            a.locator("#start-button").click()
            expect(a.get_by_text("Step 2 of 6", exact=True)).to_be_visible()
            a.goto(url+"account.html")
            a.locator("#settings summary").click()
            a.get_by_role("link", name="My Lite bibliography").click()
            expect(a.locator("#bibliography-details")).to_have_attribute("open", "")
            expect(a.locator("#bibliography-details > summary")).to_be_focused()
            # Start directly from help or exploration. Another tab cannot replace the race.
            guest = browser.new_context(ignore_https_errors=True)
            guide = guest.new_page()
            explorer = guest.new_page()
            guide.goto(url+"how-to-play.html")
            explorer.goto(url+"explore.html")
            expect(explorer.locator("#quick-start")).to_be_enabled()
            guide.locator("#quick-start").click()
            expect(guide.get_by_role("timer")).to_be_visible()
            account = guest.new_page()
            account_requests = []
            account.on("request", lambda req: account_requests.append(req.url))
            account.goto(url+"account.html")
            expect(account.locator("#resume-activity")).to_have_attribute("href", "./solo.html")
            expect(account.locator("#resume-activity")).to_contain_text("Resume race")
            expect(account.locator("#collection")).to_have_attribute("title", re.compile(".+"))
            assert url+"recent-scores" not in account_requests
            account.goto(url+"account.html#recent-scores")
            expect(account.locator("#recent li").first).to_be_visible()
            assert account_requests.count(url+"recent-scores") == 1
            assert url+"race" not in account_requests
            account.close()
            explorer.locator("#quick-start").click()
            expect(explorer.get_by_role("link", name="Return to your current game")).to_have_attribute("href", "./solo.html")
            guide.on("dialog", lambda dialog: dialog.accept())
            guide.get_by_role("button", name="Quit race").click()
            expect(guide.locator("#setup")).to_be_visible()
            explorer.locator("#quick-start").click()
            expect(explorer).to_have_url(url+"solo.html")
            expect(explorer.get_by_role("timer")).to_be_visible()
            guest.close()
            # A separate throwaway identity: verify visible privacy workflow and cookie deletion.
            d = browser.new_context(ignore_https_errors=True).new_page()
            d.goto(url)
            expect(d.locator("#welcome")).to_contain_text("Scores & settings")
            d.locator("#welcome").click()
            d.locator("#settings summary").click()
            d.get_by_role("link", name="Privacy and delete my online data").click()
            expect(d.locator("#privacy-status")).to_contain_text("current anonymous identity")
            expect(d.locator("#delete-data")).to_be_disabled()
            d.locator("#confirm-delete").check()
            d.locator("#delete-data").click()
            expect(d.locator("#privacy-status")).to_contain_text("Online data deleted")
            d.reload()
            expect(d.locator("#privacy-status")).to_contain_text("No active online identity")
            # The online-enabled main menu can start or resume without visiting a mode page.
            start_guest = browser.new_context(ignore_https_errors=True)
            landing = start_guest.new_page()
            first_requests = []
            landing.on("request", lambda r: first_requests.append(r.url) if r.resource_type in ("xhr", "fetch") else None)
            landing.goto(url.replace("/online/", "/play/"))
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
            landing.get_by_role("button", name="Resume race").click()
            expect(landing.get_by_role("timer")).to_be_visible()
            assert landing.evaluate("""async()=> (await (await fetch('./race',{
                method:'POST',headers:{'Content-Type':'application/json'},referrerPolicy:'same-origin',
                body:JSON.stringify({action:'state'})})).json()).race.id""") == race_id
            assert len(menu_reads) >= 2, menu_reads  # Returning to the menu and confirming Resume.
            assert all(read == ("GET", url+"activity") for read in menu_reads), menu_reads
            start_guest.close()
            c = browser.new_context(ignore_https_errors=True).new_page()
            urls = []
            c.on("request", lambda r: urls.append(r.url))
            c.goto(url.replace("/online/", "/play/"))
            expect(c.locator("#menu-play")).to_be_visible()
            assert not any("/online/" in request for request in urls)
            c.locator("#menu-play").click()
            expect(c.locator("#quick-play")).to_be_enabled()
            assert any("/play/datasets/" in u for u in urls)
            check_shared_challenge_recovery(b.context.new_page(), url, shared, shared_id)

            check_navigation_contrast(b, url)
            with browser.new_context(ignore_https_errors=True) as retry_context:
                check_search_page_retry(retry_context.new_page(), url)
            check_paper_history(a, url)
            assert not errors, errors
            print("Online mobile/desktop queue, isolation, resume, scores and Lite smoke passed")
        finally:
            browser.close()

if __name__ == "__main__":
    main(sys.argv[1])
