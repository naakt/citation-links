import time
import re
from playwright.sync_api import expect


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

    with page.context.browser.new_context(ignore_https_errors=True) as context:
        context.route("**/online/explore", pace_explorer_request)
        check_paper_neighbor_return(context.new_page(), url)


def check_paper_neighbor_return(page, url):
    # A paper reached directly has no search results when a neighbor is opened.
    page.goto(url+"explore.html#hubs")
    page.locator("#explore-list button").first.click()
    expect(page.locator("#result-detail")).to_contain_text("outgoing")
    expect(page.locator("#search-results button")).to_have_count(0)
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
