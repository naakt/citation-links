import time
import re
from playwright.sync_api import expect


def check_rotated_hub_history(page, url):
    page.goto(url + "explore.html#hubs")
    source = page.locator("#explore-graph .hub-node").first
    expect(source).to_be_visible()
    for _ in range(3):
        page.locator("#explore-zoom-in").click()
    source.focus()
    source.evaluate("node => node.scrollIntoView({block:'center', inline:'center'})")
    expect(source).to_be_in_viewport(ratio=0.5)
    title = page.locator("#node-title").inner_text()
    source.press("Enter")
    expect(page.locator("#result-title")).to_have_text(title)
    page.set_viewport_size({"width": 844, "height": 390})
    page.go_back()
    expect(source).to_be_focused()
    expect(page.locator("#explore-zoom-level")).to_have_text("300%")
    expect(source).to_be_in_viewport(ratio=0.5)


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

def check_hub_page_retry(page, url):
    page.goto(url+"explore.html#hubs")
    next_page = page.locator("#result-next")
    previous = page.locator("#result-prev")
    counter = page.locator("#result-page")
    expect(counter).to_contain_text("1 /")
    expect(next_page).to_be_enabled()
    first_page = page.locator("#explore-list li").all_text_contents()
    requests = []
    page.on("request", lambda r: requests.append(r.post_data_json["page"]) if r.url == url+"explore" else None)

    for button, current, target in [(next_page, 1, 2), (previous, 2, 1)]:
        page.route("**/online/explore", lambda route: route.fulfill(status=429, json={}), times=1)
        button.click()
        expect(page.locator("#explore-status")).to_contain_text("Wait before requesting another page")
        expect(counter).to_contain_text(f"{current} /")
        button.click()
        expect(counter).to_contain_text(f"{target} /")
        assert requests[-2:] == [target-1, target-1], requests
    assert page.locator("#explore-list li").all_text_contents() == first_page


def check_path_segment_retry(page,url):
    page.goto(url+"explore.html#path")
    page.get_by_role("button",name="Use as start").first.click()
    page.get_by_role("button",name="Use as destination").nth(1).click()
    attempted=[]
    def segments(route):
        request=route.request.post_data_json
        if request.get("action")!="path":return route.continue_()
        segment=request["segment"]
        attempted.append(segment)
        if attempted==[0,1]:return route.fulfill(status=429,json={})
        papers=[{"id":str(i),"paper":{"id":str(i),"title":"Segment paper "+str(i)},
                 "step":i,"route":True} for i in range(segment*4,segment*4+5)]
        route.fulfill(json={"version":"test-edition","reachable":True,"hops":8,"neighborCount":0,
            "segments":2,"segment":segment,"index":0,"count":1,"path":papers,"items":[],
            "routeEdges":[{"from":a["id"],"to":b["id"]} for a,b in zip(papers,papers[1:])],"neighborEdges":[]})
    page.route(url+"explore",segments)
    page.locator("#path-go").click()
    expect(page.locator("#segment-page")).to_have_text("1 / 2")
    before=page.locator("#explore-list li").all_text_contents()
    page.locator("#segment-next").click()
    expect(page.locator("#explore-status")).to_contain_text("Wait before requesting another page")
    expect(page.locator("#segment-page")).to_have_text("1 / 2")
    assert page.locator("#explore-list li").all_text_contents()==before
    page.locator("#segment-next").click()
    expect(page.locator("#segment-page")).to_have_text("2 / 2")
    assert attempted==[0,1,1]
    assert page.locator("#explore-list li").all_text_contents()!=before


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
    page.locator("#explore-zoom-in").click()
    page.locator("#explore-zoom-in").click()
    node.focus()
    viewport = page.locator("#explore-graph").locator("..")
    # A short viewport guarantees real travel in both axes; it persists when
    # the result is repainted in this document during paper navigation.
    viewport.evaluate("el => {el.style.height='100px';el.style.maxHeight='100px';el.style.overflow='auto';el.scrollTo(82,91)}")
    offsets = viewport.evaluate("el => [el.scrollLeft, el.scrollTop]")
    assert min(offsets) > 0, offsets
    node.press("Enter")
    expect(page).to_have_url(re.compile(r"#paper\?"))
    expect(page.locator("#result-title")).to_be_focused()
    expect(page.locator("#explore-zoom-level")).to_have_text("Fit")
    expect(switch).to_have_attribute("href", "/play/paper.html")
    page.go_back()
    expect(node).to_be_focused()
    expect(page.locator("#explore-zoom-level")).to_have_text("200%")
    assert viewport.evaluate("el => [el.scrollLeft, el.scrollTop]") == offsets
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
