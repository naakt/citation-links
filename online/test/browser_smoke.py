"""Disposable loopback online UI smoke. Browser profiles cannot share cookies."""
import re
import sys
from browser_entry import check_blocked_explorer_return, check_main_menu, check_quick_start_recovery
from browser_rooms import (
    check_duplicate_move, check_unavailable_invitation, check_full_room_feedback, check_busy_invitation, check_shared_challenge_recovery
)
from browser_explorer import check_rotated_hub_history
from browser_explorer import (
    check_path_segment_retry,
    check_hub_page_retry, check_search_page_retry, pace_explorer_request, check_first_route_history, check_path_edits_after_back, check_paper_history
)
from playwright.sync_api import sync_playwright, expect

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
    # Exercise accessible naming with absent and partial bibliographic data.
    for year,authors,expected in [(None,None,""),(2001,None," 2001"),(None,"A. Ray"," A. Ray")]:
        handle=page.evaluate_handle("""async ([year,authors])=>{
          const {citationCard,citationDirection,citationMetadata}=await import('/play/citation-views.mjs');
          const paper={id:'review-fixture',title:'Reciprocal study',year,authors};
          const card=citationCard(paper,citationMetadata(paper),citationDirection('Both directions'),false);
          document.body.append(card);return card;
        }""",[year,authors])
        fixture=page.locator('[data-paper-id="review-fixture"]')
        expect(fixture).to_have_accessible_name("Reciprocal study Mutual citation"+expected)
        expect(fixture.locator(".citation-metadata")).to_have_count(int(bool(expected)))
        handle.evaluate("node=>node.remove()")
    card=field.locator(".choice").first
    paper=race["choices"][0]
    relation={"Reference":"Cited by your current paper","Citing paper":"Cites your current paper",
              "Both directions":"Mutual citation"}[paper["relation"]]
    expect(card.locator("strong + .relation")).to_have_text(relation+(" · TARGET" if paper["goal"] else ""))
    metadata=" · ".join(str(value) for value in (paper["year"],paper["authors"]) if value)
    if metadata:
        expect(card.locator(".relation + .citation-metadata")).to_have_text(metadata)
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
    # The saved Mobile preference also applies to a wide, already-open race.
    race_requests = []
    choice=field.locator(".choice").first
    paper_id=choice.get_attribute("data-paper-id")
    choice.focus()
    def observe(request):
        if request.url==url+"race": race_requests.append(request.method)
    page.on("request",observe)
    settings=page.context.new_page()
    try:
        settings.goto(url+"account.html")
        settings.locator("#settings summary").click()
        layout = settings.get_by_label("Game layout")
        layout.select_option("mobile")
        expect(page.locator("html")).to_have_attribute("data-layout", "mobile")
        assert len(field.evaluate("el=>getComputedStyle(el).gridTemplateColumns.split(' ')")) == 1
        layout.select_option("auto")
        expect(page.locator("html")).not_to_have_attribute("data-layout", "mobile")
        assert len(field.evaluate("el=>getComputedStyle(el).gridTemplateColumns.split(' ')")) == 2
    finally:
        page.remove_listener("request",observe)
        settings.close()
    page.bring_to_front()
    expect(field.locator('[data-paper-id="'+paper_id+'"]')).to_be_focused()
    assert not race_requests, race_requests
    expect(page.locator(".current-panel h2")).to_have_text(race["current"])
    expect(page.locator(".race-destination h2")).to_have_text(race["destination"])
    page.set_viewport_size({"width":320,"height":700})
    heading=page.locator(".current-panel h2")
    heading.evaluate("el=>el.textContent+=' '+el.textContent.repeat(4)")
    controls.locator("#race-view").focus()
    requests=[]
    def record_hint(request):
        if request.url==url+"race" and request.post_data_json.get("action")=="hint":
            requests.append(request)
    page.on("request",record_hint)
    try:
        for _ in range(12):
            page.keyboard.press("Tab")
            if field.locator(".choice:focus").count():break
        expect(field.locator(".choice:focus")).to_be_in_viewport()
        assert not requests
    finally:
        page.remove_listener("request",record_hint)
    controls.locator("#race-view").select_option("metro")
    expect(page.locator(".citation-subway")).to_be_visible()
    controls.locator("#race-view").select_option("list")
    choice=field.locator(".choice:not(.is-target)").first
    title=choice.locator("strong").inner_text()
    choice.focus()
    with page.expect_response(lambda r:r.url==url+"race" and r.request.post_data_json.get("action")=="move") as moved:
        page.keyboard.press("Enter")
    assert moved.value.json()["race"]["id"]==race["id"]
    expect(page.locator(".current-panel h2")).to_have_text(title)
    expect(page.locator(".race-destination h2")).to_have_text(race["destination"])
    expect(page.locator(".previous-paper")).to_have_text("From "+race["current"])
    search=page.get_by_role("searchbox")
    if search.is_visible():
        search.fill(race["current"])
    field.locator(f'button[data-paper-id="{race["currentId"]}"]').click()
    expect(page.locator(".previous-paper")).to_have_text("From "+title)
    page.reload()
    expect(page.locator(".previous-paper")).to_have_text("From "+title)
    expect(page.get_by_text("View route",exact=True)).to_have_count(0)
    page.once("dialog",lambda dialog:dialog.accept())
    page.get_by_role("button",name="Quit race").click()
    page.get_by_role("link",name="Review my route").click()
    expect(page.locator("#timeline li")).to_have_count(2)
    expect(page.locator("#timeline li").nth(0)).to_contain_text(race["current"]+" → "+title)
    expect(page.locator("#timeline li").nth(1)).to_contain_text(title+" → "+race["current"])



def check_first_mobile_choice(page, url):
    # Keep wrapping reproducible across catalogues. Only display strings in
    # the disposable start response change. IDs, actions and timing stay real.
    def titles(route):
        if route.request.post_data_json.get("action")!="start":
            route.continue_()
            return
        response=route.fetch()
        state=response.json()
        race=state["race"]
        race.update(destination="Canny edge detection enhancement by scale multiplication",
                    current="Transformer-based models for human activity recognition",
                    currentMeta="Sannara Ek, François Portet, Philippe Lalanda · 2023")
        race["choices"][0].update(title="A survey on deep learning for human activity recognition",
                                  authors="F. Gu, M. Chung, M. Hall",year=2021)
        route.fulfill(response=response,json=state)
    page.route(url+"race",titles)
    for width,height in [(320,700),(390,844)]:
        page.set_viewport_size({"width":width,"height":height})
        page.goto(url+"solo.html")
        page.locator("#start").click()
        first=page.locator(".choice").first
        expect(first).to_be_visible()
        for item in (page.locator(".race-destination h2"),page.locator(".current-panel h2"),first):
            box=item.bounding_box()
            assert box["y"]>=-1 and box["y"]+box["height"]<=height+1,(width,box)
        details=page.get_by_text("Paper details",exact=True)
        details.click()
        expect(page.locator(".paper-actions details").get_by_text("Sannara Ek, François Portet, Philippe Lalanda · 2023",exact=True)).to_be_visible()
        details.click()
        page.evaluate("""()=>{document.documentElement.style.fontSize='150%';
            const title=document.querySelector('.current-panel h2');title.textContent+=' '+title.textContent.repeat(4)}""")
        page.locator(".choices-shortcut").focus()
        page.keyboard.press("Enter")
        expect(first).to_be_focused()
        expect(first).to_be_in_viewport()
        expect(first).to_be_enabled()
        page.get_by_role("button",name="Quit race").click()
        expect(page.locator("#setup")).to_be_visible()


def check_duplicate_return_titles(page,url):
    page.goto(url+"solo.html")
    page.locator("#start").click()
    choice=page.locator(".choice:not(.is-target)").first
    previous=choice.get_attribute("data-paper-id")
    with page.expect_response(lambda r:r.url==url+"race" and r.request.post_data_json.get("action")=="move") as moved:
        choice.click()
    race=moved.value.json()["race"]
    start=race["route"]["trail"][0]
    search=page.get_by_role("searchbox")
    if search.is_visible():
        search.fill(next(p["title"] for p in race["choices"] if p["id"]==start))
    page.locator(f'[data-paper-id="{start}"]').click()
    expect(page.locator(".metric-strip")).to_contain_text("2 hops")
    def identical_titles(route):
        if route.request.post_data_json.get("action")!="state":
            return route.continue_()
        response=route.fetch()
        state=response.json()
        choices=state["race"]["choices"]
        if len(choices)==1:
            # Give a sparse catalogue a display-only namesake. The actual
            # returned ID must still be accepted by the unmodified race API.
            choices.insert(0,{**choices[0],"id":"fixture-namesake"})
        assert len({paper["id"] for paper in choices}) >= 2
        for paper in choices:
            paper["title"]="Same paper title"
        route.fulfill(response=response,json=state)
    page.route(url+"race",identical_titles)
    page.reload()
    tools=page.locator("#citation-tools")
    if tools.evaluate("el=>el.tagName==='DETAILS' && !el.open"): tools.locator("summary").click()
    page.locator("#race-view").select_option("metro")
    card=page.locator(f'.choice[data-paper-id="{previous}"]')
    while not card.count():
        page.get_by_role("button",name="Next →").click()
    expect(card).to_contain_text("Return to the paper you just left")
    expect(card.locator("strong")).to_have_text("Same paper title")
    with page.expect_response(lambda r:r.url==url+"race" and r.request.post_data_json.get("action")=="move") as returned:
        card.click()
    result=returned.value.json()["race"]
    assert result["currentId"]==previous and result["hops"]==3
    page.locator("#race-view").select_option("list")
    page.locator("#race-view").select_option("metro")
    expect(page.get_by_text("Return to the paper you just left",exact=False)).to_have_count(0)


def check_paper_neighbor_return(page, url, searched=False):
    # A paper reached directly has no search results when a neighbor is opened.
    page.goto(url+"explore.html#hubs")
    page.locator("#explore-list button").first.click()
    expect(page.locator("#result-detail")).to_contain_text("outgoing")
    expect(page.locator("#search-results button")).to_have_count(0)
    if searched:
        page.locator("#query").fill("nonexistent-citation-review-0000")
        page.locator("#search-form button").click()
        expect(page.locator("#search-results")).to_have_text("No matching papers.")
        page.get_by_role("link", name="Citation hubs").click()
        expect(page.locator("#explore-list button").first).to_be_visible()
        reads = []
        def record_search(request):
            if request.method == "POST" and request.url == url+"explore":
                reads.append(request.post_data_json["action"])
        page.on("request", record_search)
        page.go_back()
        expect(page.locator("#search-results")).to_have_text("No matching papers.")
        expect(page.locator("#search-page")).to_contain_text("0 papers")
        expect(page.locator("#query")).to_have_value("nonexistent-citation-review-0000")
        assert reads == ["search"], reads
        page.remove_listener("request", record_search)
        return
    page.locator("#query").fill("unfinished draft")
    neighbor = page.locator("#explore-list button").first
    paper_id = neighbor.get_attribute("data-paper-id")
    neighbor_title = neighbor.inner_text()
    neighbor.click()
    expect(page.locator("#result-title")).to_have_text(neighbor_title)
    reads = []
    def record_read(request):
        if request.method == "POST" and request.url == url+"explore":
            reads.append(request.post_data_json["action"])
    page.on("request", record_read)
    page.go_back()
    expect(page.locator(f'#explore-list [data-paper-id="{paper_id}"]')).to_be_focused()
    page.remove_listener("request", record_read)
    expect(page.locator("#query")).to_have_value("unfinished draft")
    expect(page.locator("#search-results button")).to_have_count(0)
    expect(page.locator("#search-page")).to_be_empty()
    assert reads == ["paper"], reads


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
            with browser.new_context(ignore_https_errors=True, is_mobile=True, has_touch=True) as phone:
                page=phone.new_page()
                page.on("dialog",lambda dialog:dialog.accept())
                check_first_mobile_choice(page,url)
            with browser.new_context(ignore_https_errors=True) as return_context:
                check_duplicate_return_titles(return_context.new_page(),url)
            with browser.new_context(ignore_https_errors=True) as segments:
                check_path_segment_retry(segments.new_page(),url)
            with browser.new_context(ignore_https_errors=True) as neighbor_context:
                neighbor_context.route("**/online/explore", pace_explorer_request)
                check_paper_neighbor_return(neighbor_context.new_page(), url)
                check_paper_neighbor_return(neighbor_context.new_page(), url, searched=True)
            check_book_loader(browser, url)
            with browser.new_context(ignore_https_errors=True, viewport={"width": 390, "height": 844}) as phone:
                check_rotated_hub_history(phone.new_page(), url)
            # Run this navigation sequence apart from the other explorer scenarios.
            with browser.new_context(ignore_https_errors=True) as path_context:
                path_context.route("**/online/explore", pace_explorer_request)
                check_first_route_history(path_context.new_page(), url)
                path_context.route("**/online/explore", pace_explorer_request)
                check_path_edits_after_back(path_context.new_page(), url)
                check_hub_page_retry(path_context.new_page(), url)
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
            # Hold the heartbeat while the player switches to solo and the tab regains visibility.
            held_pulses = []
            def hold_pulse(route):
                assert route.request.post_data_json["action"] == "queue-pulse"
                held_pulses.append(route)
            a.route("**/online/race", hold_pulse, times=1)
            with a.expect_request(lambda r:r.url==url+"race" and r.post_data_json["action"]=="queue-pulse"):
                a.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
            a.get_by_role("button", name="Leave and play solo").click()
            a.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
            held_pulses.pop().continue_()
            expect(a).to_have_url(url+"solo.html")
            expect(a.locator("#race")).to_contain_text("Choose a paper to move one hop")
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
            # Force a known high-degree center using an edition-backed neighbor as the
            # first paper of page two. Only intercept the center's fixture reads.
            from urllib.parse import parse_qs,urlsplit
            center_id=parse_qs(urlsplit(a.url).fragment.split("?",1)[1])["id"][0]
            def high_degree(route):
                request=route.request.post_data_json
                if request.get("action")!="paper" or request.get("id")!=center_id:
                    route.continue_()
                    return
                response=route.fetch(post_data={**request,"page":0})
                data=response.json()
                neighbor=data["items"][0]
                data.update(index=request["page"],count=2,total=13,offset=request["page"]*12)
                if request["page"]:
                    data["items"]=[{**neighbor,"number":13}]
                    data["edges"]=[edge for edge in data["edges"] if neighbor["id"] in (edge["from"],edge["to"])]
                else:
                    # Only canonical paper IDs can navigate out of a fixture.
                    # Generate the other first-page rows as synthetic neighbors.
                    items=[{**neighbor,"id":"fixture-"+str(i),
                        "paper":{**neighbor["paper"],"id":"fixture-"+str(i),"title":"Fixture "+str(i)},
                        "number":i+1} for i in range(12)]
                    data["items"]=items
                    data["edges"]=[{"from":center_id,"to":item["id"]} for item in items]
                route.fulfill(response=response,json=data)
            a.route("**/online/explore",high_degree)
            a.reload()
            expect(a.locator("#result-title")).to_have_text(title)
            expect(a.get_by_role("link", name="Paper connections")).to_have_attribute("aria-current", "page")
            # Center activation keeps the current graph. A neighbor still opens once.
            a.locator("#result-next").click()
            expect(a.locator("#result-page")).to_contain_text("2 /")
            current_page = a.locator("#result-page").inner_text()
            a.locator("#explore-zoom-in").click()
            center = a.locator("#explore-graph .hub-node").filter(has=a.locator("circle.focus"))
            center.focus()
            reads = []
            def record_paper_read(request):
                if request.url == url+"explore" and request.method == "POST":
                    reads.append(request.post_data_json)
            a.on("request", record_paper_read)
            for key in ("Enter", "Space"):
                center.press(key)
                expect(center).to_be_focused()
                expect(a.locator("#node-title")).to_have_text(title)
                expect(a.locator("#result-page")).to_have_text(current_page)
                expect(a.locator("#explore-zoom-level")).to_have_text("150%")
            assert reads==[],reads
            a.unroute("**/online/explore",high_degree)
            center.press("ArrowRight")
            neighbor = a.locator("#explore-graph .hub-node:focus")
            neighbor_id = neighbor.get_attribute("data-paper-id")
            neighbor_title = a.locator("#node-title").inner_text()
            neighbor.press("Enter")
            expect(a.locator("#result-title")).to_have_text(neighbor_title)
            a.remove_listener("request", record_paper_read)
            assert [(r["action"], r["id"]) for r in reads] == [("paper", neighbor_id)], reads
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
            check_quick_start_recovery(browser, url)
            check_main_menu(browser, url)
            check_blocked_explorer_return(browser, url)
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
