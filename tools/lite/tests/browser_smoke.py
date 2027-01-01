"""Optional local browser integration: pip install playwright; playwright install chromium.
Set CHROMIUM_EXECUTABLE for an existing Chromium installation. No internet used.
"""
import json
import base64
import hashlib
import os
import re
import shutil
import sys
import tempfile
import threading
import time
from collections import defaultdict, deque
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import Error, sync_playwright, expect

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from validate_pages import stage_pages
from record_walkthrough import retry_detached_capture, wait_for_citation_render

ROOT = Path(__file__).resolve().parents[3]
class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

def path_for(graph, challenge):
    adj = defaultdict(list)
    for a,b in graph["edges"]:
        adj[a].append(b)
        if challenge["direction"] == "both":
            adj[b].append(a)
    q = deque([(challenge["start"], [])])
    seen = {challenge["start"]}
    while q:
        node, path = q.popleft()
        if node == challenge["target"]:
            return path
        for other in adj[node]:
            if other not in seen:
                seen.add(other)
                q.append((other, path+[other]))
    raise AssertionError("Challenge impossible")

def check_menu_layout(page):
    items=page.locator("#menu .menu-options > *")
    labels=["Local Play","Online Play","How to Play","Scores and history","Settings","Explore papers in Lite"]
    expect(items).to_have_count(len(labels))
    for index,label in enumerate(labels):
        expect(items.nth(index)).to_have_accessible_name(label)
    expect(page.locator("#menu a:visible, #menu button:visible")).to_have_count(6)
    page_width=page.evaluate("document.documentElement.clientWidth")
    footer=page.locator("footer.footer")
    expect(footer).to_have_css("text-align","center")
    footer_text=footer.locator("span").bounding_box()
    menu=page.locator(".menu-options").bounding_box()
    assert abs(footer_text["x"]+footer_text["width"]/2-menu["x"]-menu["width"]/2)<2
    assert footer_text["y"]>=menu["y"]+menu["height"]
    stage=page.locator(".splash-stage").bounding_box()
    image=page.locator(".archive-illustration").bounding_box()
    assert image and image["width"]>0
    assert abs(image["x"]+image["width"]-stage["x"]-stage["width"])<2
    assert abs(image["y"]-stage["y"])<2
    for item in page.locator(".menu-choice").all():
        for element in (item,item.locator("strong")):
            box=element.bounding_box()
            assert abs(box["x"]+box["width"]/2-page_width/2)<2, (page_width,box)
        control=item.bounding_box()
        assert image["x"]>=control["x"]+control["width"] or image["y"]+image["height"]<=control["y"]

def back_from_log(page):
    if page.locator("#leaderboard").is_visible():
        page.locator("#leaderboard-back").click()

def catalogue_page(page):
    back_from_log(page)
    if page.locator("#challenge-step").is_visible():
        page.locator("#challenge-back").click()
    expect(page.locator("#catalogue-step")).to_be_visible()

def challenge_page(page):
    back_from_log(page)
    if page.locator("#catalogue-step").is_visible():
        page.locator("#setup-next").click()
    expect(page.locator("#challenge-step")).to_be_visible()

def expand(page, detail_id):
    detail=page.locator("#"+detail_id)
    if detail.get_attribute("open") is None:
        detail.locator(":scope > summary").click()
    expect(detail).to_have_attribute("open","")

def lending_log(page):
    if not page.locator("#leaderboard").is_visible():
        page.locator("#setup-log").click()
    expect(page.locator("#leaderboard")).to_be_visible()

def check_direct_guided_practice(browser, url, manifest, academic):
    demo = next(dataset for dataset in manifest["datasets"] if dataset["active"] and dataset["corpus"] == "demo")
    with browser.new_context() as context:
        page = context.new_page()
        downloads = []
        page.on("request", lambda request: downloads.append(request.url) if "/play/datasets/" in request.url else None)
        page.goto(url + "?practice=guided#how-to-play")
        expect(page.locator("#tour-title")).to_have_text("Start the practice race")
        assert downloads == [url + demo["file"]], downloads
        page.locator("#tour-exit").click()
        expect(page.locator("#help-title")).to_be_visible()
        expect(page.locator("#dataset-select")).to_have_value(academic["id"])
        assert downloads == [url + demo["file"], url + academic["file"]], downloads


    with browser.new_context() as context:
        page=context.new_page()
        page.route(url+academic["file"],lambda route:route.fulfill(status=503,body="unavailable"))
        page.goto(url+"?practice=guided#how-to-play")
        page.locator("#start-button").click()
        page.locator("#links button:enabled").first.click()
        expect(page.locator("#tour-title")).not_to_have_text("Start the practice race")
        expect(page.locator("#tour-progress")).to_contain_text("Step 3")
        page.locator("#tour-exit").click()
        expect(page.locator("#help-title")).to_be_visible()
        page.locator("#help-back").click()
        expect(page.locator("#menu-play")).to_be_visible()


def check_book_loader(browser, url):
    page = browser.new_page()
    pending = []
    def hold(route):
        pending.append(route)
        page.evaluate("window.bookRequestPending = true")
    page.route("**/play/manifest.json", hold)
    page.goto(url+"between.html", wait_until="domcontentloaded")
    status = page.locator("#between-status")
    expect(status).to_have_text("Loading catalogue…")
    expect(status).to_have_class("book-loading")
    assert "book-turn" in status.evaluate("el => getComputedStyle(el,'::after').animationName")
    page.emulate_media(reduced_motion="reduce")
    assert "book-turn" not in status.evaluate("el => getComputedStyle(el,'::after').animationName")
    page.wait_for_function("window.bookRequestPending")
    pending.pop().fulfill(status=503, body="Unavailable")
    expect(page.locator("#between-retry")).to_be_visible()
    expect(status).not_to_have_class("book-loading")
    page.unroute("**/play/manifest.json")
    page.locator("#between-retry").click()
    expect(page.locator("#between-dataset")).to_be_enabled()
    expect(status).not_to_have_class("book-loading")
    page.close()


def explore_hubs(browser, url, entry, graph, manifest):
    context=browser.new_context(viewport={"width":1280,"height":920})
    page=context.new_page()
    errors=[]
    page.on("pageerror",lambda e: errors.append(str(e)))
    landing=url.removesuffix("play/")
    page.goto(landing)
    expect(page).to_have_url(url)
    expect(page.locator("#menu")).to_be_visible()
    expect(page.get_by_text("Public VPS statistics")).to_have_count(0)
    for asset in ("dashboard.js","data/stats.json"):
        assert page.request.get(landing+asset).status==404
    cta=page.locator("#menu-explore")
    expect(cta).to_be_visible()
    assert cta.bounding_box()["height"]>=44
    assert cta.evaluate("(a)=>a.getBoundingClientRect().bottom<=innerHeight")
    cta.click()
    expect(page).to_have_url(url+"explore.html")
    expect(page.locator("#explore-direction")).to_be_enabled()
    page.locator(".explore-back").click()
    expect(page.locator("#menu-explore")).to_be_visible()
    expect(page.locator("#menu-leaderboard")).to_be_enabled()
    # Read-only explorer must not mutate otherwise unrelated local records.
    page.evaluate("""() => {
      localStorage.setItem('test-explorer-sentinel','unchanged');
      localStorage.setItem('research-race-lite-theme-v1','dark');
    }""")
    before=page.evaluate("JSON.stringify(Object.entries(localStorage).sort())")
    page.locator("#menu-explore").click()
    expect(page.locator("#explore-dataset")).to_have_value(entry["id"])
    expect(page.locator("#explore-minimum")).to_have_value("4")
    expect(page.locator("html")).to_have_attribute("data-theme","dark")
    incoming,outgoing=defaultdict(set),defaultdict(set)
    for a,b in graph["edges"]:
        outgoing[a].add(b);incoming[b].add(a)
    for direction,counts in [
        ("both",{p["id"]:len(incoming[p["id"]]|outgoing[p["id"]]) for p in graph["papers"]}),
        ("references",{p["id"]:len(outgoing[p["id"]]) for p in graph["papers"]}),
        ("citing",{p["id"]:len(incoming[p["id"]]) for p in graph["papers"]})]:
        page.locator("#explore-direction").select_option(direction)
        nodes=page.locator(".hub-node")
        expect(nodes).to_have_count(sum(v>=4 for v in counts.values()))
        actual=nodes.evaluate_all("(nodes)=>Object.fromEntries(nodes.map(n=>[n.dataset.hubId,Number(n.dataset.degree)]))")
        assert actual=={k:v for k,v in counts.items() if v>=4}
        assert page.locator(".hub-edge").count()==sum(a in actual and b in actual for a,b in graph["edges"])
        if actual:
            first=nodes.first;paper_id=first.get_attribute("data-hub-id")
            title=next(p["title"] for p in graph["papers"] if p["id"]==paper_id)
            first.hover()
            expect(page.locator("#explore-paper-title")).to_have_text(title)
            expect(page.locator("#explore-out")).to_have_text(str(len(outgoing[paper_id])))
            expect(page.locator("#explore-in")).to_have_text(str(len(incoming[paper_id])))
            first.focus();first.press("Enter")
            expect(first).to_have_attribute("aria-pressed","true")
    page.locator("#explore-direction").select_option("both")
    page.locator("#explore-minimum").fill("1")
    expect(page.locator(".hub-node")).to_have_count(24)
    page.locator("#explore-list-details summary").click()
    first_list=page.locator("#explore-list button").first
    first_list.focus()
    first_title=first_list.locator("span").inner_text()
    expect(page.locator("#explore-paper-title")).to_have_text(first_title)
    first_list.press("Enter")
    expect(first_list).to_be_focused()
    expect(first_list).to_have_attribute("aria-pressed","true")
    page.locator("#explore-list-details summary").click()
    page.locator("#explore-next").click()
    expect(page.locator("#explore-page")).to_contain_text("2 /")
    page.locator("#explore-minimum").fill("9999")
    expect(page.locator("#explore-empty")).to_be_visible()
    page.locator("#explore-minimum").fill("0")
    expect(page.locator("#explore-minimum")).to_have_attribute("aria-invalid","true")
    expect(page.locator("#explore-results")).to_be_hidden()
    page.locator("#explore-minimum").fill("4")
    demo=next(e for e in manifest["datasets"] if e["corpus"]=="demo")
    page.locator("#explore-dataset").select_option(demo["id"])
    expect(page.locator("#explore-status")).to_contain_text("Fictional practice")
    expect(page.locator("#explore-empty")).to_be_visible()
    archived=next(e for e in manifest["datasets"] if not e["active"])
    page.locator("#explore-dataset").select_option(archived["id"])
    expect(page.locator("#explore-status")).to_contain_text("Archived snapshot")
    expect(page.locator(".hub-node").first).to_be_visible()
    # Responsive, fitted graph and keyboard controls at narrow widths and enlarged text.
    for width,height in [(320,720),(360,800),(390,844),(844,390)]:
        page.set_viewport_size({"width":width,"height":height})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        assert page.locator(".explore-graph-scroll").evaluate("e => e.scrollWidth <= e.clientWidth + 1")
    page.set_viewport_size({"width":360,"height":800})
    page.evaluate("document.documentElement.style.fontSize='200%'")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
    page.evaluate("document.documentElement.style.fontSize=''")
    page.locator("#explore-zoom-in").click()
    expect(page.locator("#explore-zoom-level")).to_have_text("150%")
    assert page.locator(".explore-graph-scroll").evaluate("e => e.scrollWidth > e.clientWidth")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
    page.locator("#explore-zoom-fit").click()
    expect(page.locator("#explore-zoom-level")).to_have_text("Fit")
    assert page.locator(".explore-graph-scroll").evaluate("e => e.scrollWidth <= e.clientWidth + 1")
    page.locator(".hub-node").first.click()
    expect(page.locator("#explore-paper")).to_be_visible()
    assert page.evaluate("JSON.stringify(Object.entries(localStorage).sort())")==before

    # A same-length corrupted snapshot must fail closed; retry the immutable original.
    def corrupt(route):
        response=route.fetch()
        body=response.body()
        route.fulfill(response=response,body=(b" " if body[:1]!=b" " else b"x")+body[1:])
    active_pattern="**/"+entry["file"]
    page.route(active_pattern,corrupt)
    page.locator("#explore-dataset").select_option(entry["id"])
    expect(page.locator("#explore-status")).to_contain_text("checksum did not match")
    expect(page.locator("#explore-results")).to_be_hidden()
    page.unroute(active_pattern,corrupt)
    page.locator("#explore-retry").click()
    expect(page.locator(".hub-node").first).to_be_visible()
    assert page.evaluate("JSON.stringify(Object.entries(localStorage).sort())")==before
    page.locator(".explore-back").click()
    expect(page.locator("#menu")).to_be_visible()
    assert not errors,errors
    # The project root returns to the game menu on narrow screens too.
    page.goto(landing)
    expect(page.locator("#menu-explore")).to_be_visible()
    assert page.locator("#menu-explore").bounding_box()["height"]>=44
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.locator("#menu-explore").click()
    expect(page).to_have_url(url+"explore.html")
    expect(page.locator("#explore-direction")).to_be_enabled()
    assert not errors,errors
    context.close()

    touch=browser.new_context(viewport={"width":360,"height":800},is_mobile=True,has_touch=True)
    mobile=touch.new_page()
    mobile.goto(url)
    mobile.locator("#menu-explore").tap()
    expect(mobile.locator(".hub-node").first).to_be_visible()
    mobile.locator("#explore-zoom-in").tap()
    mobile.locator(".hub-node").first.tap()
    expect(mobile.locator("#explore-paper")).to_be_visible()
    expect(mobile.locator(".hub-node").first).to_have_attribute("aria-pressed","true")
    assert mobile.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
    touch.close()
    print("Citation explorer directions, pagination, integrity retry, keyboard, touch, fit/zoom and storage isolation passed.")

def explore_papers(browser,url,entry,graph,manifest):
    context=browser.new_context(viewport={"width":1280,"height":920},has_touch=True)
    page=context.new_page()
    errors=[]
    page.on("pageerror",lambda e: errors.append(str(e)))
    page.goto(url.removesuffix("play/"))
    page.locator("#menu-explore").click()
    choice=page.locator('.explore-switch a[href="./paper.html"]')
    expect(choice).to_be_visible()
    page.evaluate("localStorage.setItem('test-paper-sentinel','unchanged')")
    before=page.evaluate("JSON.stringify(Object.entries(localStorage).sort())")
    choice.click()
    expect(page.locator("#paper-dataset")).to_have_value(entry["id"])
    expect(page.locator("#paper-search")).to_be_enabled()
    incoming,outgoing=defaultdict(set),defaultdict(set)
    titles={p["id"]:p["title"] for p in graph["papers"]}
    for a,b in graph["edges"]:
        outgoing[a].add(b);incoming[b].add(a)
    selected=next(p["id"] for p in graph["papers"] if incoming[p["id"]] and outgoing[p["id"]])
    page.locator("#paper-search").fill(titles[selected])
    result=page.locator("#paper-matches button").filter(has_text=titles[selected])
    expect(result.first).to_be_visible()
    # Find exact paper if a title is contained in another title.
    page.locator("#paper-matches button").filter(has=page.get_by_text(titles[selected],exact=True)).first.click()
    expect(page.locator("#paper-center-title")).to_have_text(titles[selected])
    expect(page.locator("#paper-out-count")).to_have_text(str(len(outgoing[selected])))
    expect(page.locator("#paper-in-count")).to_have_text(str(len(incoming[selected])))
    expect(page.locator("#paper-distinct-count")).to_have_text(str(len(outgoing[selected]|incoming[selected])))
    actual_out=page.locator("#paper-out-list button").evaluate_all("(nodes)=>nodes.map(n=>n.dataset.paperId)")
    actual_in=page.locator("#paper-in-list button").evaluate_all("(nodes)=>nodes.map(n=>n.dataset.paperId)")
    neighbors=page.locator(".paper-connection-node").evaluate_all("(nodes)=>nodes.map(n=>n.dataset.paperId)")
    assert set(neighbors)==outgoing[selected]|incoming[selected]
    assert set(actual_out)==outgoing[selected] and set(actual_in)==incoming[selected]
    actual_edges=page.locator(".paper-network-edge").evaluate_all("(es)=>es.map(e=>[e.dataset.from,e.dataset.to])")
    assert set(map(tuple,actual_edges))=={(selected,b) for b in outgoing[selected]}|{(a,selected) for a in incoming[selected]}
    first=page.locator(".paper-connection-node").first
    next_paper=first.get_attribute("data-paper-id")
    first.hover()
    expect(page.locator("#paper-neighbor-title")).to_have_text(titles[next_paper])
    first.focus();first.press("Enter")
    expect(first).to_have_attribute("aria-pressed","true")
    page.locator("#paper-neighbor-open").click()
    expect(page.locator("#paper-center-title")).to_have_text(titles[next_paper])
    page.reload()
    expect(page.locator("#paper-center-title")).to_have_text(titles[next_paper])
    page.locator("#paper-search").fill("no matching paper xyz 123")
    expect(page.locator("#paper-no-matches")).to_be_visible()
    page.locator("#paper-search").fill("")
    expect(page.locator("#paper-matches button")).to_have_count(12)
    page.locator("#paper-search-next").click()
    expect(page.locator("#paper-search-page")).to_contain_text("2 /")
    page.set_viewport_size({"width":360,"height":800})
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
    page.locator("#paper-zoom-in").tap()
    expect(page.locator("#paper-zoom-level")).to_have_text("150%")
    assert page.locator("#paper-network").evaluate("e => e.parentElement.scrollWidth > e.parentElement.clientWidth")
    page.locator("#paper-zoom-fit").tap()
    expect(page.locator("#paper-zoom-level")).to_have_text("Fit")
    demo=next(e for e in manifest["datasets"] if e["corpus"]=="demo")
    page.locator("#paper-dataset").select_option(demo["id"])
    expect(page.locator("#paper-status")).to_contain_text("Fictional practice")
    expect(page.locator("#paper-results")).to_be_hidden()
    page.locator("#paper-search").fill("Bee Navigation")
    page.locator("#paper-matches button").first.click()
    expect(page.locator("#paper-center-title")).to_contain_text("Bee Navigation")
    assert page.evaluate("JSON.stringify(Object.entries(localStorage).sort())")==before
    page.goto(url+"explore.html")
    expect(page.locator(".hub-node").first).to_be_visible()
    hub=page.locator(".hub-node").first;hubid=hub.get_attribute("data-hub-id")
    hub.click()
    page.locator("#explore-inspect").click()
    expect(page.locator("#paper-center-title")).to_have_text(titles[hubid])
    assert not errors,errors
    context.close()
    print("Individual paper exploration search, arrows, lists, navigation, mobile zoom and storage isolation passed.")

def explore_between(browser,url,entry,graph,manifest):
    context=browser.new_context(viewport={"width":1280,"height":920},has_touch=True)
    page=context.new_page()
    errors=[]
    page.on("pageerror",lambda e: errors.append(str(e)))
    page.goto(url.removesuffix("play/"))
    page.locator("#menu-explore").click()
    choice=page.locator('.explore-switch a[href="./between.html"]')
    expect(choice).to_be_visible()
    page.evaluate("localStorage.setItem('test-route-sentinel','unchanged')")
    before=page.evaluate("JSON.stringify(Object.entries(localStorage).sort())")
    choice.click()
    expect(page.locator("#between-dataset")).to_have_value(entry["id"])
    expect(page.locator("#between-start-search")).to_be_enabled()
    expect(page.locator("#between-find")).to_be_disabled()
    titles={p["id"]:p["title"] for p in graph["papers"]}
    challenge=next(c for c in graph["challenges"] if c["direction"]=="both" and c["minHops"]==4)
    start,end=challenge["start"],challenge["target"]
    def choose(key,id):
        page.locator("#between-"+key+"-search").fill(titles[id])
        page.locator("#between-"+key+"-select").select_option(id)
    choose("start",start)
    choose("end",end)
    page.locator("#between-find").click()
    expect(page.locator("#between-hops")).to_have_text(str(challenge["minHops"]))
    expect(page.locator("#between-path-size")).to_have_text("5")
    path=page.locator(".between-node.route").evaluate_all("(nodes)=>nodes.map(n=>n.dataset.paperId)")
    assert path[0]==start and path[-1]==end and len(path)==5
    edges=set(map(tuple,graph["edges"]))
    assert all((a,b) in edges or (b,a) in edges for a,b in zip(path,path[1:]))
    actual_route=page.locator(".between-route-edge").evaluate_all("(es)=>es.map(e=>[e.dataset.from,e.dataset.to])")
    assert list(map(tuple,actual_route))==list(zip(path,path[1:]))
    pathset=set(path)
    expected_edges={(a,b) for a,b in edges if (a in pathset)!=(b in pathset)}
    expected_neighbors={a if a not in pathset else b for a,b in expected_edges}
    expect(page.locator("#between-neighbor-count")).to_have_text(str(len(expected_neighbors)))
    seen=set()
    seen_neighbors=set()
    while True:
        actual=page.locator(".between-neighbor-edge").evaluate_all("(es)=>es.map(e=>[e.dataset.from,e.dataset.to])")
        seen.update(map(tuple,actual))
        seen_neighbors.update(page.locator(".between-node:not(.route)").evaluate_all("(nodes)=>nodes.map(n=>n.dataset.paperId)"))
        assert page.locator(".between-node").count()<=17
        if page.locator("#between-neighbor-next").is_disabled():break
        page.locator("#between-neighbor-next").click()
    assert seen==expected_edges and seen_neighbors==expected_neighbors
    node=page.locator(".between-node.route").first
    node.hover()
    expect(page.locator("#between-detail-title")).to_have_text(titles[start])
    node.focus();node.press("Enter")
    expect(node).to_have_attribute("aria-pressed","true")
    page.set_viewport_size({"width":360,"height":800})
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
    page.locator("#between-zoom-in").tap()
    expect(page.locator("#between-zoom-level")).to_have_text("150%")
    assert page.locator("#between-network").evaluate("e => e.parentElement.scrollWidth > e.parentElement.clientWidth")
    page.locator("#between-zoom-fit").tap()
    expect(page.locator("#between-zoom-level")).to_have_text("Fit")
    choose("end",start);page.locator("#between-find").click()
    expect(page.locator("#between-hops")).to_have_text("0")
    # Pick a genuinely unreachable directed pair by computing reachability.
    adjacency=defaultdict(set)
    for a,b in graph["edges"]:adjacency[a].add(b)
    def reachable(a):
        seen={a};queue=deque([a])
        while queue:
            for b in adjacency[queue.popleft()]:
                if b not in seen:seen.add(b);queue.append(b)
        return seen
    reachable_sets={a:reachable(a) for a in titles}
    a,b=next((a,b) for a in titles for b in titles if b not in reachable_sets[a])
    choose("start",a);choose("end",b);page.locator("#between-direction").select_option("references")
    page.locator("#between-find").click()
    expect(page.locator("#between-result-status")).to_contain_text("No citation path")
    expect(page.locator("#between-content")).to_be_hidden()
    demo=next(e for e in manifest["datasets"] if e["corpus"]=="demo")
    page.locator("#between-dataset").select_option(demo["id"])
    expect(page.locator("#between-status")).to_contain_text("Fictional practice")
    expect(page.locator("#between-find")).to_be_disabled()
    expect(page.locator("#between-result")).to_be_hidden()
    assert page.evaluate("JSON.stringify(Object.entries(localStorage).sort())")==before
    assert not errors,errors
    context.close()
    print("Between-paper shortest path, one-hop edge fidelity, paging, keyboard, mobile zoom, unreachable and storage isolation passed.")

def check_layout_modes(browser, url):
    context=browser.new_context(viewport={"width":1280,"height":920},has_touch=True,is_mobile=True)
    try:
        page=context.new_page()
        page.goto(url+"#settings")
        select=page.locator("#layout-select")
        root=page.locator("html")
        expect(select).to_have_value("auto")
        expect(root).to_have_attribute("data-layout","desktop")
        select.select_option("mobile")
        expect(root).to_have_attribute("data-layout","mobile")
        page.wait_for_function("localStorage.getItem('research-race-lite-layout-v1')==='mobile'")
        page.reload()
        expect(select).to_have_value("mobile")
        other=context.new_page()
        other.goto(url+"#settings")
        expect(other.locator("#layout-select")).to_have_value("mobile")
        page.locator("#settings-done").tap()
        page.locator("#menu-play").tap()
        page.locator("#quick-play").tap()
        expect(page.locator("#mobile-target")).to_be_visible()
        expect(page.locator("#jump-choices")).to_be_visible()
        expect(page.locator("#race-target")).to_be_hidden()
        page.locator("#links [data-paper-id]").first.tap()
        expect(page.locator("#hop-count")).to_have_text("1")
        current=page.locator("#current-title").inner_text()
        page.locator("#race-graph-toggle").tap()
        expect(page.locator("#race-graph")).to_have_attribute("data-fitted","true")
        page.locator("#race-graph-toggle").tap()
        other.locator("#layout-select").select_option("auto")
        expect(root).to_have_attribute("data-layout","desktop")
        for width,height,mode in [(390,844,"mobile"),(932,430,"mobile"),(1280,920,"desktop"),(320,640,"mobile")]:
            page.set_viewport_size({"width":width,"height":height})
            expect(root).to_have_attribute("data-layout",mode)
            expect(page.locator("#current-title")).to_have_text(current)
            expect(page.locator("#hop-count")).to_have_text("1")
            expect(page.locator("#race")).to_be_visible()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        other.locator("#layout-select").select_option("desktop")
        expect(root).to_have_attribute("data-layout","desktop")
        expect(page.locator("#race-target")).to_be_visible()
        expect(page.locator("#mobile-target")).to_be_hidden()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.set_viewport_size({"width":844,"height":390})
        expect(root).to_have_attribute("data-layout","desktop")
        expect(page.locator("#hop-count")).to_have_text("1")
        print("Manual mobile, desktop, automatic rotation, reload and cross-tab race continuity passed.")
    finally:
        context.close()

def check_first_choice(browser, url, entry, graph):
    """Use a stable single-link opening that leads to a long choice list."""
    puzzle=next(c for c in graph["challenges"] if c["id"]=="c-c23b2abfa2e00777dc60")
    pin=url+f"#dataset={entry['id']}&challenge={puzzle['id']}&seconds=300"
    for width,height,touch in [(320,640,True),(1280,920,False)]:
        with browser.new_context(viewport={"width":width,"height":height},has_touch=touch,
                                 is_mobile=touch,reduced_motion="reduce") as context:
            page=context.new_page()
            page.goto(pin)
            play=page.locator("#start-button")
            play.tap() if touch else play.press("Enter")
            cards=page.locator("#links [data-paper-id]")
            expect(cards).to_have_count(1)
            expect(page.locator("#filter")).to_be_hidden()
            expect(page.locator("#race-goal")).to_contain_text("two-way")
            if touch:
                first=cards.first.bounding_box()
                assert first["y"]>=0 and first["y"]+first["height"]<=height,first
                cards.first.tap()
            else:
                expect(cards.first).to_be_focused()
                cards.first.press("Enter")
            expect(page.locator("#filter")).to_be_visible()
            expect(page.locator("#links .relation").filter(has_text="Previous paper")).to_have_count(1)
            if touch:
                cards.last.tap()
                expect(page.locator("#hop-count")).to_have_text("2")
                title=page.locator("#current-title").bounding_box()
                header=page.locator("#race-sticky").bounding_box()
                assert title["y"]>=header["y"]+header["height"]-1 and title["y"]<height,title
            else:
                expect(page.locator("#filter")).to_be_focused()


def measure_first_race(browser, url):
    """Report automation latency separately from the manual learning task."""
    for width,height,touch in [(1280,920,False),(320,640,True),(390,844,True),(667,375,True)]:
        for mode in ("custom","quick"):
            context=browser.new_context(viewport={"width":width,"height":height},
                                        has_touch=touch,is_mobile=touch)
            try:
                page=context.new_page()
                page.goto(url)
                expect(page.locator("#menu")).to_be_visible()
                check_menu_layout(page)
                actions=["menu-play","quick-play"] if mode=="quick" else ["menu-play","setup-next","start-button"]
                expect(page.locator("#"+actions[0])).to_be_enabled()
                page.evaluate("""() => {
                    window.firstRaceClicks=0;
                    document.addEventListener('click',()=>window.firstRaceClicks++,true);
                }""")
                started=time.perf_counter()
                for control in actions:
                    target=page.locator("#"+control)
                    expect(target).to_be_visible()
                    expect(target).to_be_enabled()
                    assert target.bounding_box()["height"]>=44, (width,control)
                    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"),(width,control)
                    if touch:
                        target.tap()
                    else:
                        target.click()
                expect(page.locator("#race")).to_be_visible()
                expect(page.locator("#links [data-paper-id]").first).to_be_visible()
                first=page.locator("#links [data-paper-id]").first.bounding_box()
                print(f"First choice {width}x{height} {mode}: top={first['y']:.0f} bottom={first['y']+first['height']:.0f}")
                elapsed=time.perf_counter()-started
                clicks=page.evaluate("window.firstRaceClicks")
                if touch:
                    if page.locator("#links [data-paper-id]").count()==1:
                        expect(page.locator("#filter")).to_be_hidden()
                        expect(page.locator("#next-move")).to_have_text("Follow the only link")
                    else:
                        expect(page.locator("#filter")).to_be_visible()
                        expect(page.locator("#filter")).to_have_accessible_name("Filter these choices")
                    jump=page.locator("#jump-choices")
                    expect(jump).to_be_in_viewport()
                    assert jump.bounding_box()["height"]>=44
                    first=page.locator("#links [data-paper-id]").first
                    initial=first.bounding_box()
                    header=page.locator("#race-sticky")
                    header_height=header.bounding_box()["height"]
                    jump.tap()
                    expect(first).to_be_focused()
                    expect(page.locator("#hop-count")).to_have_text("0")
                    box=first.bounding_box()
                    assert box["y"]>=header_height-1 and box["y"]<height,box
                    print(f"Touch choices {width}x{height} {mode}: before={initial['y']:.0f} after={box['y']:.0f}")
                assert clicks==len(actions),(width,mode,clicks)
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"),(width,mode)
                print(f"First race {width}x{height} {mode}: {clicks} activations, {elapsed:.3f}s automated")
            finally:
                context.close()

def check_mode_gallery(browser,url):
    modes={"fog":"Fog Atlas","metro":"Subway Transit","tree":"Branching Tree",
           "dungeon":"Retro TUI Dungeon","graph":"Knowledge Graph"}
    for width,touch,theme in ((1280,False,"light"),(360,True,"dark")):
        context=browser.new_context(viewport={"width":width,"height":920},is_mobile=touch,has_touch=touch,color_scheme=theme)
        try:
            page=context.new_page()
            page.goto(url)
            page.locator("#menu-play").click()
            expect(page.locator("#quick-play")).to_be_enabled()
            page.locator("#menu-modes").click()
            expect(page.locator("#modes")).to_be_visible()
            expect(page.locator("#game-mode-cards button")).to_have_count(5)
            assert page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth+2")
            assert page.url.endswith("#other-game-modes")
            page.reload()
            expect(page.locator("#modes-title")).to_be_visible()
            # Tab through the displayed cards in reading order on both layouts.
            cards=page.locator("#game-mode-cards > *")
            expect(cards).to_have_count(len(modes)+1)
            visible_order=cards.evaluate_all("""cards => cards
                .sort((a,b) => a.offsetTop-b.offsetTop || a.offsetLeft-b.offsetLeft)
                .map(card => card.dataset.mode || card.id)""")
            assert visible_order==[*modes,"open-library"],visible_order
            page.locator("#modes-back").focus()
            for key in visible_order:
                page.keyboard.press("Tab")
                focused=page.locator(":focus").evaluate("card => card.dataset.mode || card.id")
                assert focused==key,(width,key,focused)
            for key in reversed(visible_order[:-1]):
                page.keyboard.press("Shift+Tab")
                expect(page.locator(":focus")).to_have_attribute("data-mode", key)
            for _ in visible_order[1:]:
                page.keyboard.press("Tab")
            page.keyboard.press("Enter")
            expect(page.locator("#pause")).to_be_visible(timeout=30000)
            page.keyboard.press("Escape")
            expect(page.locator("#pause-menu")).to_be_visible()
            exit_link=page.get_by_role("link",name="Other game modes",exact=False)
            expect(exit_link).to_be_visible()
            for _ in range(60):
                if exit_link.evaluate("el => el === document.activeElement"):
                    break
                page.keyboard.press("Shift+Tab")
            expect(exit_link).to_be_focused()
            exit_link.press("Enter")
            expect(page.locator("#modes")).to_be_visible()
            expect(page.locator("#open-library")).to_be_focused()
            for key,label in modes.items():
                card=page.locator(f'#game-mode-cards [data-mode="{key}"]')
                expect(card).to_contain_text(label)
                card.click()
                expect(page.locator("#setup")).to_be_visible()
                expect(page.locator("#setup-next")).to_be_enabled()
                page.locator("#setup-next").click()
                expect(page.locator("#setup-citation-view")).to_have_value(key)
                if key=="fog":expect(page.locator("#hint-select")).to_have_value("off")
                expect(page.locator("#race")).to_be_hidden()
                page.goto(url+"#other-game-modes")
                expect(page.locator("#modes")).to_be_visible()
            # Selecting a mode followed by the normal home-menu path must not
            # change the default Classic list experience.
            page.locator('#game-mode-cards [data-mode="dungeon"]').click()
            page.locator("#setup-menu").click()
            page.locator("#menu-play").click()
            expect(page.locator("#setup-next")).to_be_enabled()
            page.locator("#setup-next").click()
            expect(page.locator("#setup-citation-view")).to_have_value("list")
            page.locator("#setup-citation-view").select_option("graph")
            page.locator("#challenge-back").click()
            page.locator("#setup-menu").click()
            page.locator("#menu-play").click()
            page.locator("#quick-play").click()
            expect(page.locator("#links")).to_have_attribute("data-citation-view","list")
            expect(page.locator("#hop-count")).to_have_text("0")
        finally:
            context.close()

def assert_fog_grid(page):
    grid=page.locator("#links .citation-atlas")
    expect(grid.locator(":scope > *")).to_have_count(9)
    expect(grid.locator(":scope > [data-atlas-center]")).to_have_count(1)
    assert grid.locator(":scope > *").nth(4).get_attribute("data-atlas-center")=="true"
    assert grid.evaluate("el=>getComputedStyle(el).gridTemplateColumns.split(' ').length") == 3
    assert grid.evaluate("el=>el.scrollWidth<=el.clientWidth+2")
    tiles=grid.locator("button[data-paper-id]")
    assert tiles.count()<=8
    for tile in tiles.all():
        bounds=tile.bounding_box()
        assert bounds["width"]>=44 and bounds["height"]>=44
    for cell in grid.locator("[data-atlas-empty]").all():
        assert cell.get_attribute("data-paper-id") is None
        assert cell.get_attribute("aria-hidden")=="true"
        assert cell.evaluate("el=>el.tagName!=='BUTTON'&&el.tabIndex===-1")
    return grid

def check_alternative_views(browser,url,entry,graph,challenge):
    route=path_for(graph,challenge)
    titles={p["id"]:p["title"] for p in graph["papers"]}
    for mode in ("graph","dungeon","tree","metro","fog"):
        for width,height,touch,theme in ((1280,920,False,"light"),(320,640,True,"dark"),(390,844,True,"light"),(667,375,True,"dark")):
            context=browser.new_context(viewport={"width":width,"height":height},is_mobile=touch,has_touch=touch,color_scheme=theme)
            try:
                page=context.new_page()
                page.goto(url+f"#dataset={entry['id']}&challenge={challenge['id']}&seconds=900")
                expect(page.locator("#start-button")).to_be_enabled()
                page.locator("#setup-citation-view").select_option(mode)
                if mode=="fog":
                    page.locator("#hint-select").select_option("off")
                    expect(page.locator("#visual-record")).to_be_disabled()
                    expect(page.locator("#visual-enabled")).to_be_disabled()
                page.locator("#start-button").click()
                expect(page.locator("#citation-view-select")).to_have_value(mode)
                expect(page.locator("#links")).to_have_attribute("data-citation-view",mode)
                expect(page.locator("#hop-count")).to_have_text("0")
                if mode=="fog":
                    expect(page.locator("#filter")).to_be_hidden()
                    expect(page.locator("#citation-view-select")).to_be_disabled()
                    assert_fog_grid(page)
                    unknown=page.locator("#links [data-atlas-frontier]")
                    assert unknown.count()>0
                    displayed=[b.get_attribute("data-paper-id") for b in unknown.all()]
                    for b in unknown.all():
                        expect(b).to_contain_text(titles[b.get_attribute("data-paper-id")])
                        assert b.get_attribute("title") is None
                    page.locator("#race-graph-toggle").click()
                    expect(page.locator("#race-graph-panel")).to_be_visible()
                    graph_titles=page.locator("#race-graph-panel svg title").all_text_contents()
                    for paper_id in displayed:
                        assert any(titles[paper_id] in title for title in graph_titles)
                    page.locator("#race-graph-toggle").click()
                else:
                    expect(page.locator('#citation-view-select option[value="fog"]')).to_be_disabled()
                    if page.locator("#filter").is_visible():
                        page.locator("#filter").fill("no matching paper zz-qa-48291")
                        expect(page.locator("#clear-filter")).to_be_visible()
                        context_selector={"graph":".citation-graph-center","dungeon":".citation-dungeon-center",
                                          "tree":".citation-tree-current","metro":".citation-subway-hub"}
                        expect(page.locator("#links "+context_selector[mode])).to_be_visible()
                        expect(page.locator("#hop-count")).to_have_text("0")
                        page.locator("#clear-filter").click()
                        expect(page.locator("#clear-filter")).to_be_hidden()
                for i,hop in enumerate(route):
                    card=page.locator(f'#links [data-paper-id="{hop}"]')
                    inspect=page.locator(f'#links [data-inspect-id="{hop}"]')
                    if not card.count() and not inspect.count():
                        if mode=="fog":
                            # Page through named local citation tiles.
                            for _ in range(len(titles)):
                                if card.count():break
                                nxt=page.locator('#links [data-citation-page="next"]')
                                expect(nxt).to_be_enabled();nxt.click()
                        else:
                            page.locator("#filter").fill(titles[hop])
                    if mode=="tree":
                        expect(inspect).to_be_visible()
                        inspect.click()
                        expect(card).to_have_accessible_name("Confirm selection and follow citation →")
                        expect(page.locator("#route-list li")).to_have_count(i+1)
                        expect(page.locator("#hop-count")).to_have_text(str(i))
                        if page.locator("#links").bounding_box()["width"]<=520 and page.locator(".citation-tree-siblings button").count():
                            preview=page.locator(".citation-tree-next").bounding_box()
                            sibling=page.locator(".citation-tree-siblings button").first.bounding_box()
                            assert preview["y"]<sibling["y"]
                    expect(card).to_be_visible()
                    assert page.locator("#links").evaluate("el=>el.scrollWidth<=el.clientWidth+2"), (mode,width,height)
                    assert page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth+2"), (mode,width,height)
                    assert card.bounding_box()["height"]>=44 and card.bounding_box()["width"]>=44, (mode,width,height)
                    if mode=="fog":
                        assert_fog_grid(page)
                        expect(card).to_have_attribute("data-atlas-frontier","true")
                        expect(card).to_contain_text(titles[hop])
                        old_frontier=set(page.locator("#links [data-atlas-frontier]").evaluate_all("els=>els.map(el=>el.dataset.paperId)"))
                    if touch:card.tap()
                    else:card.click()
                    if i+1<len(route):
                        expect(page.locator("#current-title")).to_have_text(titles[hop])
                        expect(page.locator("#hop-count")).to_have_text(str(i+1))
                        if mode=="fog":
                            assert_fog_grid(page)
                            legal_neighbors={b for a,b in graph["edges"] if a==hop and challenge["direction"]!="citing"}
                            legal_neighbors.update(a for a,b in graph["edges"] if b==hop and challenge["direction"]!="references")
                            for stale in old_frontier-legal_neighbors-{hop}:
                                expect(page.locator(f'#links [data-paper-id="{stale}"]')).to_have_count(0)
                expect(page.locator("#results")).to_be_visible()
                expect(page.locator("#result-hops")).to_have_text(str(len(route)))
            finally:
                context.close()

def check_fog_discovery(browser,url,entry,graph):
    challenge=next(c for c in graph["challenges"] if c["direction"]=="both" and c["minHops"]>=2)
    route=path_for(graph,challenge)
    titles={p["id"]:p["title"] for p in graph["papers"]}
    start=challenge["start"]
    context=browser.new_context(viewport={"width":390,"height":844},is_mobile=True,has_touch=True,color_scheme="dark")
    try:
        page=context.new_page()
        page.goto(url+f"#dataset={entry['id']}&challenge={challenge['id']}&seconds=900")
        expect(page.locator("#start-button")).to_be_enabled()
        page.locator("#setup-citation-view").select_option("fog")
        page.locator("#hint-select").select_option("on")
        page.locator("#start-button").click()
        def find_tile(paper_id):
            card=page.locator(f'#links [data-paper-id="{paper_id}"]')
            for _ in range(len(titles)):
                if card.count():return card
                page.locator('#links [data-citation-page="next"]').click()
            raise AssertionError("Missing legal atlas tile")
        first=find_tile(route[0])
        expect(first).to_have_attribute("data-atlas-frontier","true")
        assert_fog_grid(page)
        expect(first).to_contain_text(titles[route[0]])
        direction=first.get_attribute("data-atlas-direction")
        opposite={"north":"south","south":"north","east":"west","west":"east",
                  "northwest":"southeast","southeast":"northwest","northeast":"southwest","southwest":"northeast"}
        first.tap()
        expect(page.locator("#current-title")).to_have_text(titles[route[0]])
        # In a two-way challenge the prior paper remains a marked, legal exit.
        previous=find_tile(start)
        expect(previous).to_contain_text(titles[start])
        expect(previous).to_contain_text("Previous paper")
        expect(previous).to_have_attribute("data-atlas-direction",opposite[direction])
        # Keyboard travel commits the corresponding compass exit, not the focused paper.
        keys={"north":"ArrowUp","east":"ArrowRight","south":"ArrowDown","west":"ArrowLeft",
              "northwest":"Numpad7","northeast":"Numpad9","southwest":"Numpad1","southeast":"Numpad3"}
        previous.press(keys[opposite[direction]])
        expect(page.locator("#hop-count")).to_have_text("2")
        revisited=find_tile(route[0])
        expect(revisited).to_contain_text(titles[route[0]])
        expect(revisited).to_contain_text("Previous paper")
        revisited.tap()
        for hop in route[1:]:
            next_tile=find_tile(hop)
            if hop==challenge["target"]:
                expect(next_tile).to_contain_text(titles[hop])
                expect(next_tile).to_contain_text("TARGET")
            next_tile.tap()
        expect(page.locator("#results")).to_be_visible()
        expect(page.locator("#result-hops")).to_have_text(str(len(route)+2))
    finally:
        context.close()

def main():
    with tempfile.TemporaryDirectory() as temp:
        dest=Path(temp)/"project-name"
        stage_pages(dest)
        # Keep the independent VPS download-cap regression off the Pages site.
        vps=Path(temp)/"vps"
        vps.mkdir()
        for name in ("index.html","dashboard.js"):
            shutil.copyfile(ROOT/"online"/"dashboard"/name,vps/name)
        shutil.copyfile(ROOT/"shared/style.css",vps/"style.css")
        server=ThreadingHTTPServer(("127.0.0.1",0),partial(QuietHandler,directory=temp))
        threading.Thread(target=server.serve_forever,daemon=True).start()
        url=f"http://127.0.0.1:{server.server_port}/project-name/play/"
        manifest=json.loads((dest/"play/manifest.json").read_text())
        entry=next(e for e in manifest["datasets"] if e["active"] and e["corpus"]=="arxiv")
        graph=json.loads((dest/"play"/entry["file"]).read_text())
        challenge=next(c for c in graph["challenges"] if c["direction"]=="references")
        try:
            with sync_playwright() as pw:
                options={}
                if os.environ.get("CHROMIUM_EXECUTABLE"):
                    options["executable_path"]=os.environ["CHROMIUM_EXECUTABLE"]
                browser=pw.chromium.launch(**options)
                check_mode_gallery(browser,url)
                check_alternative_views(browser,url,entry,graph,challenge)
                check_fog_discovery(browser,url,entry,graph)
                check_layout_modes(browser,url)
                measure_first_race(browser,url)
                check_first_choice(browser,url,entry,graph)
                check_direct_guided_practice(browser,url,manifest,entry)
                check_book_loader(browser,url)
                explore_hubs(browser,url,entry,graph,manifest)
                explore_papers(browser,url,entry,graph,manifest)
                explore_between(browser,url,entry,graph,manifest)
                context=browser.new_context(permissions=["clipboard-read","clipboard-write"],viewport={"width":1280,"height":920})
                page=context.new_page()
                errors=[]
                page.on("pageerror",lambda e: errors.append(str(e)))
                page.goto(url)
                # The unpinned landing URL opens the menu, not a race or challenge form.
                expect(page.locator("#menu")).to_be_visible()
                expect(page.locator("#setup")).to_be_hidden()
                expect(page.locator("#race")).to_be_hidden()
                expect(page.locator("#menu-play")).to_be_visible()
                quick=browser.new_context().new_page()
                quick.goto(url)
                quick.locator("#menu-play").click()
                quick.locator("#quick-play").click()
                expect(quick.locator("#race")).to_be_visible()
                expect(quick.locator("#duration-select")).to_have_value("300")
                expect(quick.locator("#hint-select")).to_have_value("on")
                expect(quick.locator("#modifier-select")).to_have_value("standard")
                expect(quick.locator("#visual-ghost-race")).to_be_hidden()
                expect(quick.locator("#links [data-paper-id]").first).to_be_visible()
                quick.locator("#links [data-paper-id]").first.click()
                expect(quick.locator("#hop-count")).to_have_text("1")
                paper = quick.locator("#current-title").inner_text()
                quick.wait_for_timeout(1200)
                clock = quick.locator("#clock").inner_text()
                quick.reload()
                expect(quick.locator("#race")).to_be_visible()
                expect(quick.locator("#current-title")).to_have_text(paper)
                expect(quick.locator("#hop-count")).to_have_text("1")
                assert quick.locator("#clock").inner_text() <= clock
                quick.context.close()
                page.locator("#menu-leaderboard").click()
                page.locator("#menu-career").click()
                expect(page.locator("#career")).to_be_visible()
                expect(page.locator("#career-xp")).to_have_text("0 XP · Rank 1 of 7")
                expect(page.locator("#achievement-count")).to_have_text("0 of 7 unlocked")
                page.reload()
                expect(page.locator("#career")).to_be_visible()
                page.locator("#career-back").click()
                check_menu_layout(page)
                for menu_id in ("menu-play","menu-help","menu-settings","menu-leaderboard"):
                    assert page.locator("#"+menu_id).bounding_box()["height"]>=44
                page.locator("#menu-settings").click()
                expect(page.locator("#settings")).to_be_visible()
                expect(page.locator("#menu")).to_be_hidden()
                expect(page.locator("#setup")).to_be_hidden()
                assert page.url.endswith("#settings")
                for detail, control in [("privacy-details","auto-save"),("bibliography-details","bib-url")]:
                    expect(page.locator("#"+detail+" > summary")).to_be_visible()
                    expect(page.locator("#"+control)).to_be_hidden()
                    expect(page.locator("#"+detail)).not_to_have_attribute("open","")
                # Native summary activates with keyboard and restores the collapsed state.
                privacy_summary=page.locator("#privacy-details > summary")
                privacy_summary.focus()
                privacy_summary.press("Enter")
                expect(page.locator("#auto-save")).to_be_visible()
                privacy_summary.press("Space")
                expect(page.locator("#auto-save")).to_be_hidden()
                settings_theme=page.locator("#settings-theme-select")
                settings_theme.select_option("dark")
                expect(page.locator("#theme-select")).to_have_value("dark")
                page.reload()
                expect(page.locator("#settings")).to_be_visible()
                expect(settings_theme).to_have_value("dark")
                settings_theme.select_option("system")
                page.locator("#settings-done").click()
                expect(page.locator("#menu")).to_be_visible()
                page.locator("#menu-leaderboard").click()
                expect(page.locator("#leaderboard")).to_be_visible()
                expect(page.locator("#setup")).to_be_hidden()
                assert page.url.endswith("#lending-log")
                page.reload()
                expect(page.locator("#leaderboard")).to_be_visible()
                page.locator("#leaderboard-back").click()
                expect(page.locator("#menu")).to_be_visible()
                page.locator("#menu-help").click()
                expect(page.locator("#help")).to_be_visible()
                expect(page.get_by_role("link", name="Choose a challenge")).to_have_attribute("href", "./online.html")
                walkthrough = page.get_by_role("link", name="Start online walkthrough")
                description = page.locator(".tutorial-panel p").last.bounding_box()
                assert walkthrough.bounding_box()["y"] >= description["y"] + description["height"] + 12
                expect(page.locator("#guided-start")).to_be_enabled()
                page.locator("#guided-start").click()
                expect(page.locator("#tour-popup")).to_be_visible()
                expect(page.locator("#tour-shade")).to_have_css("background-color", "rgba(25, 59, 50, 0.78)")
                expect(page.locator("#tour-shade")).to_have_css("backdrop-filter", "none")
                expect(page.locator("#race")).to_be_hidden()
                page.locator("#tour-exit").click()
                expect(page.locator("#help")).to_be_visible()
                page.locator("#help-back").click()
                expect(page.locator("#menu")).to_be_visible()
                page.locator("#menu-play").click()
                expect(page.locator("#setup")).to_be_visible()
                expect(page.locator("#menu")).to_be_hidden()
                expect(page.locator("#race")).to_be_hidden()
                expect(page.locator("#start-button")).to_be_enabled()
                assert page.url.endswith("#play")
                expect(page.locator("#catalogue-step")).to_be_visible()
                for control in ("dataset-select","challenge-select","duration-select","daily-button","random-button"):
                    expect(page.locator("#"+control)).to_be_visible()
                for control in ("dataset-summary","modifier-select","shuffle-max"):
                    expect(page.locator("#"+control)).to_be_hidden()
                expect(page.locator("#advanced-state")).to_have_text("Standard")
                expand(page,"collection-details")
                expect(page.locator("#dataset-summary")).to_contain_text("papers")
                page.locator("#collection-details > summary").click()
                expect(page.locator("#dataset-summary")).to_be_hidden()
                expect(page.locator("#preview-papers > li")).to_have_count(2)
                preview=[page.locator("#preview-"+field+"-title").inner_text() for field in ("start","target")]
                expect(page.locator("#setup-next")).to_be_visible()
                expect(page.locator("#start-button")).to_be_hidden()
                expect(page.locator("#leaderboard")).to_be_hidden()
                page.locator("#setup-next").click()
                expect(page.locator("#challenge-step")).to_be_visible()
                expect(page.locator("#catalogue-step")).to_be_hidden()
                expect(page.locator("#start-title")).to_be_visible()
                expect(page.locator("#target-title")).to_be_visible()
                expect(page.locator("#papers > li")).to_have_count(2)
                for field,title in zip(("start","target"),preview):
                    expect(page.locator("#"+field+"-title")).to_have_text(title)
                expect(page.locator("#review-rule")).to_be_hidden()
                expect(page.locator("#start-meta")).to_be_hidden()
                page.locator("#paper-credits summary").click()
                expect(page.locator("#start-meta")).to_be_visible()
                page.locator("#paper-credits summary").click()
                expect(page.locator("#hint-select")).to_be_visible()
                for control in ("prediction-guess","ghost-enabled","visual-record","visual-enabled","share-button","personal-best"):
                    expect(page.locator("#"+control)).to_be_hidden()
                expect(page.locator("#race")).to_be_hidden()
                assert page.locator("#start-button").bounding_box()["y"]+page.locator("#start-button").bounding_box()["height"]<=page.viewport_size["height"]
                assert page.locator("#start-button").bounding_box()["y"]>=page.locator("#challenge-step .setup-grid").bounding_box()["y"]+page.locator("#challenge-step .setup-grid").bounding_box()["height"]
                page.locator("#setup-log").click()
                expect(page.locator("#leaderboard")).to_be_visible()
                expect(page.locator("#setup")).to_be_hidden()
                expect(page.locator("#leader-finishes")).to_be_visible()
                page.locator("#leaderboard-back").click()
                expect(page.locator("#challenge-step")).to_be_visible()
                page.locator("#challenge-back").click()
                expect(page.locator("#catalogue-step")).to_be_visible()
                # System preference, manual override, persistence and token contrast in both themes.
                theme=page.locator("#theme-select")
                def verify_theme(expected, background):
                    expect(theme).to_have_value(expected)
                    assert page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()")==background
                    assert page.evaluate("""() => {
                      const s=getComputedStyle(document.documentElement);
                      const lum=k=>{const h=s.getPropertyValue(k).trim().slice(1);
                        return [0,2,4].map(i=>parseInt(h.slice(i,i+2),16)/255)
                          .map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
                          .reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);};
                      const ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
                      return [['--text','--panel'],['--text','--panel2'],['--muted','--panel2'],
                        ['--teal','--panel'],['--ink','--teal'],['--shell-muted','--bg'],
                        ['--graph-label','--graph-bg'],['--graph-option','--graph-bg']].every(([a,b])=>ratio(a,b)>=4.5)
                        && ratio('--line','--panel2')>=3;
                    }"""), "Theme token contrast"
                page.emulate_media(color_scheme="light");verify_theme("system","#193B32")
                page.emulate_media(color_scheme="dark");verify_theme("system","#211A15")
                theme.select_option("light");verify_theme("light","#193B32")
                page.reload();expect(page.locator("#start-button")).to_be_enabled();verify_theme("light","#193B32")
                theme.select_option("dark");verify_theme("dark","#211A15")
                assert page.evaluate("localStorage.getItem('research-race-lite-theme-v1')")== "dark"
                page.emulate_media(color_scheme="light");verify_theme("dark","#211A15")
                theme.select_option("system");verify_theme("system","#193B32")
                theme.select_option("dark");verify_theme("dark","#211A15")
                # Cap options come directly from the loaded snapshot. Shuffle never exceeds the cap.
                lengths=sorted({c["minHops"] for c in graph["challenges"]})
                by_id={c["id"]:c for c in graph["challenges"]}
                cap=page.locator("#shuffle-max")
                assert cap.locator("option").evaluate_all("(opts)=>opts.map(o=>o.value)")==[""]+[str(h) for h in lengths]
                expect(page.locator("#shuffle-summary")).to_contain_text("Equal chance")
                catalogue_page(page)
                expand(page,"advanced-setup")
                cap.select_option(str(lengths[0]))
                expect(page.locator("#shuffle-summary")).to_contain_text("Only "+str(lengths[0])+" hops")
                page.locator("#advanced-setup > summary").click()
                expect(cap).to_be_hidden()
                expect(page.locator("#advanced-state")).to_contain_text("Shuffle ≤ "+str(lengths[0]))
                expect(page.locator("#setup-next")).to_be_enabled()
                for _ in range(5):
                    catalogue_page(page)
                    page.locator("#random-button").click()
                    assert by_id[page.locator("#challenge-select").input_value()]["minHops"]==lengths[0]
                catalogue_page(page)
                expand(page,"advanced-setup")
                cap.select_option(str(lengths[1]))
                for _ in range(8):
                    catalogue_page(page)
                    page.locator("#random-button").click()
                    assert by_id[page.locator("#challenge-select").input_value()]["minHops"]<=lengths[1]
                # Direct selection remains possible regardless of the Shuffle-only cap.
                catalogue_page(page)
                expand(page,"advanced-setup")
                cap.select_option(str(lengths[0]))
                long_challenge=next(c for c in graph["challenges"] if c["minHops"]==lengths[-1])
                catalogue_page(page)
                page.locator("#challenge-select").select_option(long_challenge["id"])
                expect(page.locator("#challenge-select")).to_have_value(long_challenge["id"])
                catalogue_page(page)
                page.locator("#daily-button").click()
                expect(cap).to_have_value(str(lengths[0]))
                catalogue_page(page)
                expand(page,"advanced-setup")
                cap.select_option("")
                catalogue_page(page)
                page.locator("#challenge-select").select_option(challenge["id"])
                catalogue_page(page)
                page.locator("#duration-select").select_option("180")
                challenge_page(page)
                page.locator("#hint-select").select_option("off")
                page.locator("#main-menu-button").click()
                expect(page.locator("#menu")).to_be_visible()
                page.locator("#menu-play").click()
                expect(page.locator("#challenge-select")).to_have_value(challenge["id"])
                expect(page.locator("#duration-select")).to_have_value("180")
                expect(page.locator("#hint-select")).to_have_value("off")
                challenge_page(page)
                page.locator("#hint-select").select_option("on")
                challenge_page(page)
                expand(page,"race-info")
                page.locator("#share-button").click()
                expect(page.locator("#notice")).to_contain_text("Challenge link copied")
                shared=page.evaluate("navigator.clipboard.readText()")
                assert shared.startswith(url+"#"),shared
                second=browser.new_context().new_page()
                second.goto(shared)
                expect(second.locator("#menu")).to_be_hidden()
                expect(second.locator("#setup")).to_be_visible()
                expect(second.locator("#challenge-step")).to_be_visible()
                expect(second.locator("#race")).to_be_hidden()
                expect(second.locator("#start-button")).to_be_enabled()
                expect(second.locator("#challenge-select")).to_have_value(challenge["id"])
                expect(second.locator("#duration-select")).to_have_value("180")
                second.context.close()
                # Archived pinned challenges still load and resolve after pool expansion.
                archived=next(e for e in manifest["datasets"] if not e["active"] and e["corpus"]=="arxiv")
                old_graph=json.loads((dest/"play"/archived["file"]).read_text())
                old_challenge=old_graph["challenges"][0]
                old_page=browser.new_context().new_page()
                old_page.goto(url+f"#dataset={archived['id']}&challenge={old_challenge['id']}&seconds=180")
                expect(old_page.locator("#start-button")).to_be_enabled()
                expect(old_page.locator("#dataset-select")).to_have_value(archived["id"])
                expect(old_page.locator("#challenge-select")).to_have_value(old_challenge["id"])
                old_page.context.close()
                challenge_page(page)
                page.locator("#start-button").click()
                expect(page.locator("#current-title")).to_be_visible()
                expect(page.locator("#current-meta")).to_be_hidden()
                expect(page.locator("#route-list")).to_be_visible()
                expand(page,"paper-notes")
                expect(page.locator("#route-list li").first).to_be_visible()
                page.locator("#paper-notes summary").click()
                relation=page.locator("#links .relation").first
                expect(relation).to_have_text(re.compile(r"^(Cited by your current paper|Cites your current paper|Mutual citation)"))
                if challenge["direction"]=="references":
                    assert all(label.startswith(("Cited by your current paper","Mutual citation")) for label in page.locator("#links .relation").all_text_contents())
                original_paper=page.locator("#current-title").inner_text()
                page.locator("#race-graph-toggle").click()
                expect(page.locator("#race-graph-panel")).to_be_visible()
                before_paths=page.locator("#race-graph .network-arrow").evaluate_all("(paths)=>paths.map(p=>p.getAttribute('d'))")
                theme.select_option("light");verify_theme("light","#193B32")
                expect(page.locator("#race")).to_be_visible();expect(page.locator("#hop-count")).to_have_text("0")
                expect(page.locator("#current-title")).to_have_text(original_paper)
                expect(page.locator("#race-graph-panel")).to_be_visible()
                assert page.locator("#race-graph .network-arrow").evaluate_all("(paths)=>paths.map(p=>p.getAttribute('d'))")==before_paths
                theme.select_option("dark");verify_theme("dark","#211A15")
                assert page.locator("#race-graph .network-marker.travel").evaluate("el=>getComputedStyle(el).fill")=="rgb(214, 169, 106)"
                page.locator("#race-graph-toggle").click()
                route=path_for(graph,challenge)
                for hop in route[:-1]:
                    page.locator(f'[data-paper-id="{hop}"]').click()
                expect(page.locator("#links .link-button").first).to_have_attribute("data-paper-id",route[-1])
                expect(page.locator("#links .link-button.is-target").first).to_have_attribute("data-paper-id",route[-1])
                expect(page.locator("#links .link-button.is-target")).to_contain_text("TARGET")
                # A deferred filter must mark the old cards busy immediately.
                # Two inputs in one task coalesce into exactly one new revision.
                page.locator("#race-graph-toggle").click()
                expect(page.locator("#race-graph-panel")).to_be_visible()
                links=page.locator("#links")
                expect(links).to_have_attribute("aria-busy","false")
                previous_revision=int(links.get_attribute("data-render-revision"))
                assert previous_revision>0
                stale=page.locator("#links .is-target").element_handle()
                assert stale
                state=page.evaluate("""() => {
                    const filter=document.getElementById('filter'), links=document.getElementById('links');
                    for(const value of ['first transient query','no matching paper']){
                        filter.value=value;filter.dispatchEvent(new Event('input',{bubbles:true}));
                    }
                    return {busy:links.getAttribute('aria-busy'),revision:Number(links.dataset.renderRevision)};
                }""")
                assert state=={"busy":"true","revision":previous_revision},state
                wait_for_citation_render(page,previous_revision,"no matching paper")
                expect(links).to_have_attribute("data-render-revision",str(previous_revision+1))
                expect(page.locator("#links .is-target")).to_have_count(0)
                expect(page.locator("#link-count")).to_contain_text("0 of ")
                expect(page.locator("#race-graph-summary")).to_contain_text("0 of ")
                assert stale.evaluate("el=>!el.isConnected")
                expect(page.locator("#clear-filter")).to_be_visible()
                page.locator("#clear-filter").press("Enter")
                expect(page.locator("#filter")).to_be_focused()
                wait_for_citation_render(page,previous_revision+1,"")
                expect(page.locator("#links .link-button").first).to_have_attribute("data-paper-id",route[-1])
                # Force the exact original Playwright detachment error on the
                # old handle; the retry must resolve the fresh citation card.
                capture_attempts=[]
                def detached_scroll():
                    capture_attempts.append(1)
                    if len(capture_attempts)==1:
                        stale.scroll_into_view_if_needed(timeout=1000)
                    else:
                        page.locator("#links .is-target").scroll_into_view_if_needed(timeout=1000)
                    return len(capture_attempts)
                assert retry_detached_capture(detached_scroll,Error)==2
                stale.dispose()
                page.locator("#race-graph-toggle").click()
                expect(page.locator("#race-graph-panel")).to_be_hidden()
                page.locator(f'[data-paper-id="{route[-1]}"]').click()
                expect(page.locator("#results")).to_be_visible()
                expect(page.locator("#result-caption")).to_contain_text("Shortest route matched")
                expect(page.locator("#result-hops")).to_have_text(str(len(route)))
                expect(page.locator("#result-cost")).to_have_text(re.compile(r"^\d+ points$"))
                expect(page.locator("#result-cost")).to_be_visible()
                for panel, child in [("score-details","cost-path"),("hop-times","timeline"),("papers-read","reading-list")]:
                    expect(page.locator("#"+child)).to_be_hidden()
                    expand(page,panel)
                    expect(page.locator("#"+child)).to_be_visible()
                expect(page.locator("#cost-path")).to_have_text("0 / 600")
                expect(page.locator("#cost-time")).to_have_text(re.compile(r"^\d+ / 400$"))
                finished_time=page.locator("#result-time").inner_text()
                total=int(page.locator("#result-cost").inner_text().split()[0])
                time_cost=400-int(page.locator("#cost-time").inner_text().split(" / ")[0])
                assert total==1000-time_cost and 600<=total<=1000
                expect(page.locator("#cost-route-detail")).to_contain_text(f"{challenge['minHops']} shortest")
                expect(page.locator("#timeline tr")).to_have_count(len(route))
                expect(page.locator("#reading-list .reading-paper")).to_have_count(len(route)+1)
                expect(page.locator("#result-career")).to_be_visible()
                expect(page.locator("#result-career-xp")).to_have_text(f"+{25*challenge['minHops']+50} XP")
                expect(page.locator("#dossier-scope")).to_contain_text("not total worldwide")
                expect(page.locator("#dossier-unreached")).to_be_hidden()
                theme.select_option("light");verify_theme("light","#193B32")
                expect(page.locator("#result-cost")).to_have_text(f"{total} points")
                expect(page.locator("#reading-list .reading-paper")).to_have_count(len(route)+1)
                theme.select_option("dark");verify_theme("dark","#211A15")

                for pid in [challenge["start"]]+route:
                    card=page.locator(f'[data-reading-paper="{pid}"]')
                    expect(card.locator(".paper-references")).to_have_text(str(len({b for a,b in graph["edges"] if a==pid})))
                    expect(card.locator(".paper-cited-by")).to_have_text(str(len({a for a,b in graph["edges"] if b==pid})))

                expect(page.locator("#reading-list a").first).to_have_attribute("href", re.compile(r"^https://"))
                page.locator("#result-copy").click()
                expect(page.locator("#notice")).to_contain_text("Result and pinned challenge link copied")
                result=page.evaluate("navigator.clipboard.readText()")
                assert shared in result and "unverified" in result and "Score v6:" in result and "path 0/600" in result
                page.reload()
                expect(page.locator("#start-button")).to_be_enabled()
                expect(page.locator("#score-list .score")).to_have_count(1)
                expect(page.locator("#score-list .score").first).to_contain_text("Score ")
                catalogue_page(page)
                page.locator("#challenge-select").select_option(challenge["id"])
                catalogue_page(page)
                page.locator("#duration-select").select_option("180")
                expect(page.locator("#personal-best")).to_contain_text(f"Best local score: {total} points")
                expect(page.locator("#leader-fastest")).to_have_text(finished_time)
                expect(page.locator("#leader-slowest")).to_have_text(finished_time)
                expect(page.locator("#leader-cost")).to_have_text(f"{total} points")
                expect(page.locator("#leader-finishes")).to_have_text("1")
                # Editing a legacy reward total cannot change the evidence-backed career.
                page.evaluate("""({version,challenge})=>localStorage.setItem('research-race-lite-progression-v1',JSON.stringify({schemaVersion:1,entries:[{key:version+'|'+challenge,base:150,optimal:true}]}))""",{"version":entry["id"],"challenge":challenge["id"]})
                page.goto(url+"#career");page.reload()
                expect(page.locator("#career-integrity-status")).to_contain_text("1 locally replayed")
                expect(page.locator("#career-xp")).to_have_text(f"{25*challenge['minHops']+50} XP · Rank 1 of 7" if 25*challenge['minHops']+50<200 else f"{25*challenge['minHops']+50} XP · Rank 2 of 7")
                page.goto(shared);page.reload()
                expect(page.locator("#start-button")).to_be_enabled()
                expect(page.locator("#leader-finishes")).to_have_text("1")
                lending_log(page)
                expect(page.locator("#leader-finishes")).to_be_visible()
                back_from_log(page)
                # A shortest route is unique per paper; deterministic tie-break is paper ID.
                favorite_id=min(route[:-1]); favorite_title=next(p["title"] for p in graph["papers"] if p["id"]==favorite_id)
                expect(page.locator("#favorite-paper")).to_have_text(favorite_title)
                expect(page.locator("#favorite-count")).to_contain_text("1 intermediate selection")
                catalogue_page(page)
                page.locator("#duration-select").select_option("300")
                expect(page.locator("#leader-fastest")).to_have_text("—")
                expect(page.locator("#leader-cost")).to_have_text("—")
                expect(page.locator("#favorite-paper")).to_have_text(favorite_title)
                catalogue_page(page)
                page.locator("#duration-select").select_option("180")

                # Unassisted mode carries through sharing, graph, result, history and replay.
                hard=browser.new_context(permissions=["clipboard-read","clipboard-write"]).new_page()
                hard.clock.install()
                hard.goto(shared)
                expect(hard.locator("#start-button")).to_be_enabled()
                expect(hard.locator("#hint-select")).to_have_value("on")
                challenge_page(hard)
                hard.locator("#hint-select").select_option("off")
                challenge_page(hard)
                expand(hard,"race-info")
                hard.locator("#share-button").click()
                expect(hard.locator("#notice")).to_contain_text("Challenge link copied")
                hard_link=hard.evaluate("navigator.clipboard.readText()")
                assert hard_link==shared+"&hint=off"
                hard.goto(hard_link);hard.reload()
                expect(hard.locator("#start-button")).to_be_enabled()
                expect(hard.locator("#hint-select")).to_have_value("off")
                challenge_page(hard)
                hard.locator("#start-button").click()
                expect(hard.locator("#hint-select")).to_be_hidden()
                expect(hard.locator("#race-corpus")).to_contain_text("Unassisted")
                hard.clock.fast_forward(30000)
                for hop in route[:-1]:
                    hard.locator(f'[data-paper-id="{hop}"]').click()
                target=hard.locator(f'[data-paper-id="{route[-1]}"]')
                expect(target).to_be_visible()
                expect(hard.locator("#links .is-target")).to_have_count(0)
                assert "TARGET" not in target.inner_text()
                titles=hard.locator("#links .link-button strong").all_text_contents()
                assert titles==hard.evaluate("(titles)=>[...titles].sort((a,b)=>a.localeCompare(b))",titles)
                hard.locator("#race-graph-toggle").click()
                expect(hard.locator(f'#race-graph [data-graph-paper="{route[-1]}"]')).to_be_visible()
                expect(hard.locator("#race-graph .target-node")).to_have_count(0)
                hard.locator("#race-graph-toggle").click()
                target.click()
                expect(hard.locator("#results")).to_be_visible()
                expect(hard.locator("#result-hint-mode")).to_contain_text("Unassisted")
                expand(hard,"score-details")
                time_reward=int(hard.locator("#cost-time").inner_text().split(" / ")[0])
                time_penalty=400-time_reward
                hint_credit=int(time_reward*.2+.5)
                assert hint_credit>0
                expect(hard.locator("#cost-hint")).to_have_text(f"+{hint_credit} points")
                expect(hard.locator("#result-cost")).to_have_text(f"{1000-max(0,time_penalty-hint_credit)} points")
                hard.locator("#result-copy").click()
                expect(hard.locator("#notice")).to_contain_text("Result and pinned challenge link copied")
                copied=hard.evaluate("navigator.clipboard.readText()")
                assert hard_link in copied and "Unassisted" in copied and f"credit +{hint_credit}" in copied
                hard.locator("#replay-button").click()
                expect(hard.locator("#race-corpus")).to_contain_text("Unassisted")
                hard.clock.fast_forward(180000)
                expect(hard.locator("#results")).to_be_visible()
                expect(hard.locator("#cost-breakdown")).to_be_hidden()
                expect(hard.locator("#cost-hint-component")).to_be_hidden()
                hard.locator("#home-button").click()
                expect(hard.locator("#leader-finishes")).to_have_text("1")
                expect(hard.locator("#score-list .score").first).to_contain_text("Unassisted")
                hard.reload()
                expect(hard.locator("#start-button")).to_be_enabled()
                expect(hard.locator("#personal-best")).to_contain_text("Unassisted")
                hard.context.close()

                # Optional per-race hop prediction: bounds, exact credit,
                # symmetric penalties, no score on timeout, no replay carry-over.
                bet=browser.new_context(viewport={"width":390,"height":844},is_mobile=True,has_touch=True,permissions=["clipboard-read","clipboard-write"]).new_page()
                bet.clock.install()
                bet.goto(shared)
                expect(bet.locator("#start-button")).to_be_enabled()
                challenge_page(bet)
                expand(bet,"prediction-setup")
                guess=bet.locator("#prediction-guess")
                assert guess.bounding_box()["height"]>=44
                minimum=len(route)
                expect(guess).to_have_attribute("min",str(minimum))
                expect(guess).to_have_attribute("max",str(2*minimum))
                for invalid in ["0","99",str(minimum+.5)]:
                    expand(bet,"prediction-setup")
                    guess.fill(invalid)
                    bet.locator("#prediction-setup > summary").click()
                    expect(guess).to_be_hidden()
                    expect(bet.locator("#prediction-state")).to_have_text("Check prediction")
                    bet.locator("#start-button").click()
                    expect(guess).to_be_visible()
                    expect(bet.locator("#challenge-step")).to_be_visible()
                    expect(bet.locator("#race")).to_be_hidden()
                expand(bet,"prediction-setup")
                guess.fill(str(minimum))
                bet.locator("#prediction-setup > summary").click()
                expect(bet.locator("#prediction-state")).to_have_text(f"{minimum} hops")
                bet.locator("#start-button").click()
                expect(bet.locator("#race-prediction")).to_have_text(f"Hop prediction: {minimum} hops")
                # A full 25-point credit requires at least 25 points of base cost.
                # Run timer callbacks and verify the simulated time before finishing.
                expect(bet.locator("#duration-select")).to_have_value("180")
                expect(bet.locator("#hint-select")).to_have_value("on")
                bet.clock.run_for(30000)
                expect(bet.locator("#clock")).to_have_text(re.compile(r"^2:[0-3]\d$"))
                for hop in route:
                    bet.locator(f'[data-paper-id="{hop}"]').click()
                expect(bet.locator("#prediction-outcome")).to_have_text("Prediction correct!")
                expect(bet.locator("#new-achievement-list")).to_contain_text("Perfect Prediction")
                expand(bet,"score-details")
                time_cost=400-int(bet.locator("#cost-time").inner_text().split(" / ")[0])
                assert time_cost>=25, (time_cost,bet.locator("#result-time").inner_text())
                expect(bet.locator("#cost-prediction")).to_have_text("+25 points")
                expect(bet.locator("#result-cost")).to_have_text(f"{1000-time_cost+25} points")
                bet.locator("#result-copy").click()
                expect(bet.locator("#notice")).to_contain_text("Result and pinned challenge link copied")
                assert "Hop prediction: Prediction correct!" in bet.evaluate("navigator.clipboard.readText()")
                bet.locator("#home-button").click()
                challenge_page(bet)
                expect(guess).to_have_value("")
                # Higher guess with the same shortest actual route: +25.
                expect(bet.locator("#ghost-enabled")).to_be_enabled()
                expand(bet,"ghost-setup")
                bet.locator("#ghost-enabled").check()
                expand(bet,"prediction-setup")
                guess.fill(str(minimum+1))
                bet.locator("#start-button").click()
                expect(bet.locator("#ghost-race")).to_be_visible()
                expect(bet.locator("#ghost-player")).to_have_text("0 hops taken")
                for hop in route:
                    bet.locator(f'[data-paper-id="{hop}"]').click()
                expect(bet.locator("#prediction-outcome")).to_have_text("Fewer hops than predicted")
                expect(bet.locator("#cost-prediction")).to_have_text("−25 points")
                expect(bet.locator("#ghost-result")).to_be_visible()
                expect(bet.locator("#ghost-finish")).to_contain_text("faster than your ghost")
                expect(bet.locator("#ghost-splits tr")).to_have_count(0)
                bet.locator("#ghost-split-details summary").click()
                expect(bet.locator("#ghost-splits tr")).to_have_count(minimum)
                bet.locator("#home-button").click()
                challenge_page(bet)
                expect(bet.locator("#leader-finishes")).to_have_text("2")
                expand(bet,"prediction-setup")
                guess.fill(str(minimum))
                bet.locator("#start-button").click()
                bet.clock.fast_forward(180000)
                expect(bet.locator("#prediction-outcome")).to_have_text("Prediction not scored")
                expect(bet.locator("#cost-breakdown")).to_be_hidden()
                expect(bet.locator("#result-cost")).to_have_text("Not scored")
                bet.locator("#replay-button").click()
                expect(bet.locator("#race-prediction")).to_be_hidden()
                bet.once("dialog",lambda d:d.accept())
                bet.locator("#leave-button").click()
                challenge_page(bet)
                expand(bet,"prediction-setup")
                guess.fill(str(minimum))
                bet.locator("#start-button").click()
                bet.reload()
                expect(bet.locator("#start-button")).to_be_enabled()
                challenge_page(bet)
                expect(guess).to_have_value("")
                expect(bet.locator("#leader-finishes")).to_have_text("2")
                # Overshoot by revisiting the start of a two-way challenge.
                two=next(c for c in graph["challenges"] if c["direction"]=="both" and c["minHops"]==2)
                two_route=path_for(graph,two)
                bet.goto(url+f"#dataset={entry['id']}&challenge={two['id']}&seconds=300")
                bet.reload()  # a fragment-only navigation does not reinitialize the static app
                expect(bet.locator("#start-button")).to_be_enabled()
                expect(bet.locator("#challenge-select")).to_have_value(two["id"])
                challenge_page(bet)
                expand(bet,"prediction-setup")
                expand(bet,"prediction-setup")
                guess.fill("2")
                bet.locator("#start-button").click()
                for hop in [two_route[0],two["start"],*two_route]:
                    bet.locator(f'[data-paper-id="{hop}"]').click()
                expect(bet.locator("#prediction-outcome")).to_have_text("More hops than predicted")
                expect(bet.locator("#cost-prediction")).to_have_text("−50 points")
                bet.context.close()

                # Modified challenges pin their rules, restrict navigation and keep rank scopes separate.
                mod=browser.new_context(viewport={"width":390,"height":844},is_mobile=True,has_touch=True).new_page()
                mod.goto(shared+"&modifier=hardcore")
                expect(mod.locator("#start-button")).to_be_enabled()
                expect(mod.locator("#review-modifier")).to_have_text("Hardcore")
                expect(mod.locator("#review-rule li")).to_have_count(2)
                expect(mod.locator("#review-rule")).to_contain_text("No final-paper hint")
                expect(mod.locator("#review-rule")).to_contain_text("Auto-resolve")
                expect(mod.locator("#hint-select")).to_have_value("off")
                expect(mod.locator("#hint-select")).to_be_disabled()
                mod.locator("#start-button").click()
                expect(mod.locator("#link-assistance")).to_be_hidden()
                for hop in route:
                    mod.locator(f'[data-paper-id="{hop}"]').click()
                expect(mod.locator("#results-title")).to_have_text("Destination reached")
                expect(mod.locator("#result-mode")).to_contain_text("Hardcore")
                expect(mod.locator("#result-career")).to_be_hidden()
                mod.locator("#home-button").click()
                expect(mod.locator("#leader-finishes")).to_have_text("1")
                lending_log(mod)
                mod.locator("#leader-modifier").select_option("standard")
                expect(mod.locator("#leader-finishes")).to_have_text("0")
                back_from_log(mod)
                catalogue_page(mod)
                expand(mod,"advanced-setup")
                mod.locator("#modifier-select").select_option("no-repeats")
                mod.locator("#challenge-select").select_option(two["id"])
                challenge_page(mod)
                mod.locator("#start-button").click()
                mod.locator(f'[data-paper-id="{two_route[0]}"]').click()
                expect(mod.locator(f'[data-paper-id="{two["start"]}"]')).to_have_count(0)
                expect(mod.locator("#link-assistance")).to_be_hidden()
                # Quit in the same JavaScript task that queues a filter.
                # Cancellation clears busy without publishing a new revision.
                mod.once("dialog",lambda dialog:dialog.accept())
                cancelled=mod.evaluate("""() => {
                    const filter=document.getElementById('filter'), links=document.getElementById('links');
                    const before=Number(links.dataset.renderRevision);
                    filter.value='cancelled query';filter.dispatchEvent(new Event('input',{bubbles:true}));
                    const pending=links.getAttribute('aria-busy');
                    document.getElementById('leave-button').click();
                    return {before,pending,busy:links.getAttribute('aria-busy'),revision:Number(links.dataset.renderRevision)};
                }""")
                assert cancelled=={"before":cancelled["before"],"pending":"true","busy":"false","revision":cancelled["before"]},cancelled
                expect(mod.locator("#race")).to_be_hidden()
                catalogue_page(mod)
                expand(mod,"advanced-setup")
                mod.locator("#modifier-select").select_option("limited")
                mod.locator("#challenge-select").select_option(two["id"])
                challenge_page(mod)
                expect(mod.locator("#review-rule")).to_contain_text("Maximum 4 hops")
                mod.locator("#start-button").click()
                for hop in [two_route[0],two["start"]]*2:
                    mod.locator(f'[data-paper-id="{hop}"]').click()
                expect(mod.locator("#results-title")).to_have_text("Hop budget exhausted")
                expect(mod.locator("#result-cost")).to_have_text("Not scored")
                mod.locator("#home-button").click()
                catalogue_page(mod)
                expand(mod,"advanced-setup")
                mod.locator("#modifier-select").select_option("blind")
                challenge_page(mod)
                mod.locator("#start-button").click()
                expect(mod.locator("#race-min")).to_have_text("Hidden")
                expect(mod.locator("#link-assistance")).to_be_hidden()
                expect(mod.locator("#ghost-race")).to_be_hidden()
                mod.once("dialog",lambda dialog:dialog.accept())
                mod.locator("#leave-button").click()
                catalogue_page(mod)
                expand(mod,"advanced-setup")
                mod.locator("#modifier-select").select_option("historical")
                demo_id=next(e["id"] for e in manifest["datasets"] if e["corpus"]=="demo")
                mod.locator("#dataset-select").select_option(demo_id)
                expect(mod.locator("#modifier-count")).to_contain_text("0 solvable challenges")
                expect(mod.locator("#preview-papers")).to_be_hidden()
                mod.locator("#advanced-setup > summary").click()
                expect(mod.locator("#setup-warning")).to_be_visible()
                expect(mod.locator("#advanced-state")).to_contain_text("Historical Research")
                expect(mod.locator("#setup-next")).to_be_disabled()
                expect(mod.locator("#modifier-select")).to_be_enabled()
                expand(mod,"advanced-setup")
                mod.locator("#modifier-select").select_option("standard")
                expect(mod.locator("#setup-next")).to_be_enabled()
                assert mod.evaluate("document.documentElement.scrollWidth <= innerWidth")
                mod.context.close()

                # Paid hint and automatic rescue on a real two-way mobile challenge.
                neighbors=defaultdict(set)
                for a,b in graph["edges"]:
                    neighbors[a].add(b);neighbors[b].add(a)
                aid_challenge=next(c for c in graph["challenges"] if c["direction"]=="both" and c["minHops"]==2 and len(neighbors[c["start"]])>=5)
                aid=browser.new_context(viewport={"width":390,"height":844},is_mobile=True,has_touch=True,permissions=["clipboard-read","clipboard-write"]).new_page()
                aid.goto(url+f"#dataset={entry['id']}&challenge={aid_challenge['id']}&seconds=300")
                expect(aid.locator("#start-button")).to_be_enabled()
                challenge_page(aid)
                aid.locator("#start-button").click()
                full=len(neighbors[aid_challenge["start"]])
                choices=aid.locator("#links .link-button")
                expect(choices).to_have_count(full)
                aid.locator("#filter").fill("no matching paper")
                expect(choices).to_have_count(0)
                expect(aid.locator("#link-hint-button")).to_be_hidden()
                aid.locator("#clear-filter").click()
                expect(choices).to_have_count(full)
                expect(aid.locator("#hop-count")).to_have_text("0")
                expect(aid.locator("#race-tools")).not_to_have_attribute("open","")
                aid.locator("#race-tools summary").tap()
                aid.locator("#link-hint-button").click()
                removed=full*30//100
                expect(choices).to_have_count(full-removed)
                expect(aid.locator("#link-hint-button")).to_be_disabled()
                expect(aid.locator("#link-hint-status")).to_contain_text(f"{removed} removed")
                expect(aid.locator("#link-hint-status")).to_contain_text("−50")
                remaining=set(choices.evaluate_all("(els)=>els.map(e=>e.dataset.paperId)"))
                hidden=neighbors[aid_challenge["start"]]-remaining
                hidden_id=next(iter(hidden))
                aid.locator("#filter").fill(next(p["title"] for p in graph["papers"] if p["id"]==hidden_id))
                expect(aid.locator(f'#links [data-paper-id="{hidden_id}"]')).to_have_count(0)
                aid.locator("#filter").fill("")
                expect(choices).to_have_count(full-removed)
                aid.locator("#race-graph-toggle").click()
                for pid in hidden:
                    expect(aid.locator(f'#race-graph [data-from="{aid_challenge["start"]}"][data-to="{pid}"][data-count="0"]')).to_have_count(0)
                aid.locator("#race-graph-toggle").click()
                assert aid.evaluate("document.documentElement.scrollWidth <= innerWidth")
                # Backtrack to the start three times, triggering rescue precisely at hop 6.
                loop=sorted(remaining)[0]
                for i in range(3):
                    aid.locator(f'#links [data-paper-id="{loop}"]').click()
                    aid.locator(f'#links [data-paper-id="{aid_challenge["start"]}"]').click()
                    expect(aid.locator("#hop-count")).to_have_text(str((i+1)*2))
                    if i<2:expect(aid.locator("#link-hint-button")).to_be_visible()
                expect(aid.locator("#link-hint-button")).to_be_hidden()
                expect(aid.locator("#link-hint-status")).to_contain_text("Rescue mode")
                expect(aid.locator("#link-hint-status")).to_contain_text("Assistance: −200")
                expect(choices).to_have_count(full-full*80//100)
                # Select a shortest remaining path from options visible in rescue mode.
                for _ in range(2):
                    visible=choices.evaluate_all("(els)=>els.map(e=>e.dataset.paperId)")
                    selected_hop=min(visible,key=lambda pid:len(path_for(graph,{**aid_challenge,"start":pid})))
                    aid.locator(f'#links [data-paper-id="{selected_hop}"]').click()
                expect(aid.locator("#results")).to_be_visible()
                expect(aid.locator("#cost-assist")).to_have_text("−200 points")
                expect(aid.locator("#cost-assist-detail")).to_contain_text("rescue used")
                aid.locator("#result-copy").click()
                expect(aid.locator("#notice")).to_contain_text("Result and pinned challenge link copied")
                assert "assistance −200" in aid.evaluate("navigator.clipboard.readText()")
                aid.locator("#home-button").click()
                expect(aid.locator("#score-list .score").first).to_contain_text("1 link hint · rescue used")
                aid.reload()
                expect(aid.locator("#score-list .score").first).to_contain_text("rescue used")
                aid.context.close()

                # User-entered bibliography is stored locally, not in the published snapshot.
                local=browser.new_context(viewport={"width":390,"height":844},is_mobile=True,has_touch=True,permissions=["clipboard-read","clipboard-write"]).new_page()
                local.goto(url+"#settings")
                expect(local.locator("#settings")).to_be_visible()
                expect(local.locator("#bib-add-paper")).to_be_enabled()
                expect(local.locator("#bib-play")).to_be_disabled()
                expand(local,"bibliography-details")
                local.locator("#bib-url").fill("10.1234/synthetic-bibliography-fixture")
                local.locator("#bib-title").fill("Synthetic bibliography fixture")
                local.locator("#bib-authors").fill("Fixture author")
                local.locator("#bib-year").fill("2024")
                local.locator("#bib-add-paper").click()
                expect(local.locator("#bib-papers .bib-item")).to_have_count(1)
                expect(local.locator("#bib-papers")).to_contain_text("no playable route yet")
                expect(local.locator("#bib-play")).to_be_disabled()
                local.reload()
                expect(local.locator("#bib-papers .bib-item")).to_have_count(1)
                expect(local.locator("#bib-add-paper")).to_be_enabled()
                expand(local,"bibliography-details")
                local.locator("#bib-url").fill("https://doi.org/10.1234/SYNTHETIC-BIBLIOGRAPHY-FIXTURE")
                local.locator("#bib-title").fill("Duplicate")
                local.locator("#bib-add-paper").click()
                expect(local.locator("#bib-status")).to_contain_text("already")
                expect(local.locator("#bib-papers .bib-item")).to_have_count(1)
                local_id=local.locator("#bib-citing option").evaluate_all("(opts)=>opts.find(o=>o.textContent.includes('Synthetic bibliography fixture')).value")
                local.locator("#bib-citing").select_option(local_id)
                local.locator("#bib-cited").select_option("ARXIV:1706.03762")
                local.locator("#bib-add-link").click()
                expect(local.locator("#bib-citations .bib-item")).to_have_count(1)
                expect(local.locator("#bib-play")).to_be_enabled()
                expect(local.locator("#bib-papers")).to_contain_text("Playable in local challenges")
                assert local.evaluate("document.documentElement.scrollWidth <= innerWidth")
                expand(local,"bibliography-details")
                local.locator("#bib-play").click()
                expect(local.locator("#start-button")).to_be_enabled()
                expect(local.locator("#dataset-kind")).to_have_text("My bibliography")
                expect(local.locator("#share-button")).to_be_disabled()
                challenge_page(local)
                expect(local.locator("#local-share-note")).to_be_visible()
                # Select a two-hop directed challenge from the added paper.
                option=local.locator("#challenge-select option").evaluate_all("""opts=>opts.map(o=>({id:o.value,text:o.textContent})).find(o=>o.text.startsWith('Synthetic bibliography fixture → ')&&o.text.endsWith('(2 hops, references)'))""")
                target_title=option["text"].split(" → ",1)[1].removesuffix(" (2 hops, references)")
                target_id=next(p["id"] for p in graph["papers"] if p["title"]==target_title)
                local_version=local.locator("#dataset-select").input_value()
                assert local_version.startswith("local-")
                catalogue_page(local)
                local.locator("#challenge-select").select_option(option["id"])
                challenge_page(local)
                expand(local,"prediction-setup")
                local.locator("#prediction-guess").fill("2")
                challenge_page(local)
                local.locator("#start-button").click()
                expect(local.locator("#race-prediction")).to_have_text("Hop prediction: 2 hops")
                expect(local.locator("#current-title")).to_have_text("Synthetic bibliography fixture")
                local.locator('#links [data-paper-id="ARXIV:1706.03762"]').click()
                local.locator(f'#links [data-paper-id="{target_id}"]').click()
                expect(local.locator("#results")).to_be_visible()
                expect(local.locator("#prediction-outcome")).to_have_text("Prediction correct!")
                expect(local.locator("#dossier-scope")).to_contain_text("user-entered citations")
                expect(local.locator("#result-copy")).to_have_text("Copy local result")
                local.locator("#result-copy").click()
                expect(local.locator("#notice")).to_contain_text("Local result copied")
                copied_local=local.evaluate("navigator.clipboard.readText()")
                assert "no shareable challenge link" in copied_local and "Hop prediction: Prediction correct!" in copied_local
                # Clipboard fallback must not retain private results after closing or navigation.
                local.evaluate("""Object.defineProperty(navigator.clipboard,'writeText',{configurable:true,value:()=>Promise.reject(new Error('Fixture permission denied'))})""")
                local.locator("#result-copy").click()
                expect(local.locator("#copy-fallback")).to_be_visible()
                assert "Synthetic bibliography fixture" in local.locator("#copy-text").input_value()
                local.locator("#close-copy").click()
                expect(local.locator("#copy-fallback")).to_be_hidden()
                expect(local.locator("#copy-text")).to_have_value("")
                local.locator("#result-copy").click()
                expect(local.locator("#copy-fallback")).to_be_visible()
                local.locator("#home-button").click()
                expect(local.locator("#copy-fallback")).to_be_hidden()
                expect(local.locator("#copy-text")).to_have_value("")
                expect(local.locator("#score-list .score").first).to_contain_text("My bibliography")
                local.goto(url+"#settings");local.reload()
                expect(local.locator("#bib-play")).to_be_enabled()
                expand(local,"bibliography-details")
                local.locator("#bib-play").click()
                expect(local.locator("#dataset-select")).to_have_value(local_version)
                # Another tab deletes the collection while the first tab is in setup.
                # The first tab must invalidate its selected local snapshot automatically.
                sibling=local.context.new_page()
                sibling.goto(url+"#settings")
                expect(sibling.locator("#bib-papers .bib-item")).to_have_count(1)
                sibling.once("dialog",lambda d:d.accept())
                expand(sibling,"bibliography-details")
                sibling.locator("#bib-papers button").click()
                expect(sibling.locator("#bib-papers .bib-item")).to_have_count(0)
                expect(local.locator("#dataset-select option[value^='local-']")).to_have_count(0)
                expect(local.locator("#dataset-kind")).to_have_text("arXiv papers")
                sibling.close()
                local.goto(url+"#settings");local.reload()
                expect(local.locator("#bib-papers .bib-item")).to_have_count(0)
                expect(local.locator("#bib-citations .bib-item")).to_have_count(0)
                expect(local.locator("#bib-play")).to_be_disabled()
                local.locator("#settings-done").click()
                local.locator("#menu-play").click()
                expect(local.locator("#dataset-select option[value^='local-']")).to_have_count(0)
                expect(local.locator("#share-button")).to_be_enabled()
                local.context.close()

                # A timed-out race must not show a numeric cost or enter local finishes.
                timed=browser.new_context().new_page()
                timed.clock.install()
                timed.goto(shared)
                expect(timed.locator("#start-button")).to_be_enabled()
                challenge_page(timed)
                timed.locator("#start-button").click()
                timed.clock.fast_forward(180000)
                expect(timed.locator("#results")).to_be_visible()
                expect(timed.locator("#result-cost")).to_have_text("Not scored")
                expect(timed.locator("#result-caption")).to_contain_text("No score this time")
                expect(timed.locator("#cost-breakdown")).to_be_hidden()
                expect(timed.locator("#reading-list .reading-paper")).to_have_count(1)
                expand(timed,"papers-read")
                expect(timed.locator(f'[data-reading-paper="{challenge["start"]}"] .paper-references')).to_be_visible()
                expect(timed.locator(f'[data-reading-paper="{challenge["target"]}"]')).to_have_count(0)
                expect(timed.locator("#dossier-unreached")).to_be_visible()

                timed.locator("#home-button").click()
                expect(timed.locator("#score-list .score")).to_have_count(0)
                expect(timed.locator("#leader-finishes")).to_have_text("0")
                timed.context.close()
                def assert_tour(progress, target):
                    expect(page.locator("#tour-popup")).to_be_visible()
                    expect(page.locator("#tour-progress")).to_have_text(progress)
                    expect(page.locator("#tour-shade")).to_be_visible()
                    expect(page.locator("#tour-hat")).to_be_visible()
                    expect(target).to_have_class(re.compile(r"tour-target"))
                    expect(target).to_be_enabled()
                    # The target sits above the backdrop and is not hidden under the pop-up.
                    assert target.evaluate("""el => {
                      const r=el.getBoundingClientRect();
                      const x=r.left+r.width/2,y=r.top+r.height/2;
                      const hit=document.elementFromPoint(x,y);
                      return el===hit||el.contains(hit);
                    }"""), "Guided target is covered"
                    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

                back_from_log(page)
                page.locator("#practice-button").click()
                expect(page.locator("#start-button")).to_be_enabled()
                assert_tour("Step 1 of 6", page.locator("#start-button"))
                for selector in ("#challenge-step .setup-step-label","#challenge-back","#hint-select","#practice-button","#setup-log"):
                    expect(page.locator(selector)).to_be_hidden()
                challenge_page(page)
                page.locator("#start-button").click()
                first=page.locator('[data-paper-id="DEMO_2"]')
                expect(page.locator("#tour-feedback")).to_contain_text("NOICE")
                assert_tour("Step 2 of 6",first)
                expect(page.locator("#filter")).to_be_enabled()
                expect(page.locator('[data-paper-id="DEMO_1"]')).to_be_disabled()
                # Regression: a full title must work as well as a partial query.
                revision=int(page.locator("#links").get_attribute("data-render-revision"))
                page.locator("#filter").fill("unrelated search")
                wait_for_citation_render(page,revision,"unrelated search")
                expect(page.locator("#links")).to_have_attribute("data-render-revision",str(revision+1))
                expect(page.locator("#tour-instruction")).to_contain_text("does not show")
                assert_tour("Step 2 of 6",page.locator("#filter"))
                page.locator("#filter").fill("Demo: Navigation Algorithms")
                assert_tour("Step 2 of 6",first)
                first.click()
                second_hop=page.locator('[data-paper-id="DEMO_4"]')
                assert_tour("Step 3 of 6",second_hop)
                second_hop.click()
                expect(page.locator("#filter")).to_be_enabled()
                page.locator("#filter").fill("attention")
                third_hop=page.locator('[data-paper-id="DEMO_6"]')
                assert_tour("Step 4 of 6",third_hop)
                third_hop.click()
                final_hop=page.locator('[data-paper-id="DEMO_7"]')
                assert_tour("Step 5 of 6",final_hop)
                final_hop.click()
                assert_tour("Step 6 of 6",page.locator("#review-button"))
                page.locator("#review-button").click()
                expect(page.locator("#notice")).to_contain_text("NOICE")
                expect(page.locator("#tour-popup")).to_be_hidden()
                expect(page.locator("#tour-shade")).to_be_hidden()
                expect(page.locator("#tour-hat")).to_be_hidden()
                expect(page.locator("#report-content")).to_be_visible()
                expect(page.locator("#result-hops")).to_have_text("4")
                expect(page.locator("#cost-path")).to_have_text("0 / 600")
                expect(page.locator("#cost-note")).to_contain_text("Practice score")
                expect(page.locator("#reading-list .reading-paper")).to_have_count(5)
                page.locator("#home-button").click()
                expect(page.locator("#score-list .score")).to_have_count(1)

                # Repeat on a narrow screen without typing: guided citation buttons
                # work immediately and the overlay cannot trap the player.
                page.set_viewport_size({"width":390,"height":844})
                back_from_log(page)
                page.locator("#practice-button").click()
                assert_tour("Step 1 of 6",page.locator("#start-button"))
                challenge_page(page)
                page.locator("#start-button").click()
                for index,hop in enumerate(["DEMO_2","DEMO_4","DEMO_6","DEMO_7"],2):
                    target=page.locator(f'[data-paper-id="{hop}"]')
                    assert_tour(f"Step {index} of 6",target)
                    target.click()
                assert_tour("Step 6 of 6",page.locator("#review-button"))
                page.locator("#review-button").click()
                expect(page.locator("#result-hops")).to_have_text("4")
                expect(page.locator("#tour-popup")).to_be_hidden()
                page.locator("#home-button").click()
                back_from_log(page)
                page.locator("#practice-button").click()
                assert_tour("Step 1 of 6",page.locator("#start-button"))
                page.locator("#tour-exit").click()
                expect(page.locator("#tour-popup")).to_be_hidden()
                expect(page.locator("#start-button")).to_be_enabled()
                expect(page.locator("#dataset-select")).to_be_enabled()
                catalogue_page(page)
                page.locator("#dataset-select").select_option(entry["id"])
                expect(page.locator("#start-button")).to_be_enabled()
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
                # Cycle regression: two nodes, two curved travel directions,
                # repeated counts, and a new outgoing branch from the revisited node.
                demo_entry=next(e for e in manifest["datasets"] if e["active"] and e["corpus"]=="demo")
                demo_graph=json.loads((dest/"play"/demo_entry["file"]).read_text())
                # A confirmed solution shows the shortest route without inventing a win.
                guided_pair=next(c for c in demo_graph["challenges"] if c["start"]=="DEMO_0" and c["target"]=="DEMO_7" and c["direction"]=="both" and c["minHops"]==4)
                solve=browser.new_page(viewport={"width":844,"height":390},is_mobile=True,has_touch=True)
                solve.goto(url+f"#dataset={demo_entry['id']}&challenge={guided_pair['id']}&seconds=300")
                expect(solve.locator("#start-button")).to_be_enabled()
                solve.locator("#start-button").tap()
                for i in range(9):
                    expect(solve.locator("#resolve")).to_be_hidden()
                    solve.locator('[data-paper-id="DEMO_2"]' if i%2==0 else '[data-paper-id="DEMO_0"]').tap()
                expect(solve.locator("#resolve")).to_contain_text("-400 points")
                solve.once("dialog",lambda dialog:dialog.dismiss())
                solve.locator("#resolve").tap()
                expect(solve.locator("#race")).to_be_visible()
                solve.once("dialog",lambda dialog:dialog.accept())
                solve.locator("#resolve").tap()
                expect(solve.locator("#result-cost")).to_have_text("-400 points")
                expect(solve.locator("#solution li")).to_have_count(5)
                expect(solve.locator("#result-hops")).to_have_text("9")
                expect(solve.locator("#result-career")).to_be_hidden()
                solve.close()
                demo_challenge=next(c for c in demo_graph["challenges"] if c["start"]=="DEMO_9" and c["direction"]=="both" and c["target"] not in ("DEMO_5","DEMO_10"))
                catalogue_page(page)
                expand(page,"advanced-setup")
                page.locator("#shuffle-max").select_option(str(lengths[0]))
                catalogue_page(page)
                page.locator("#dataset-select").select_option(demo_entry["id"])
                expect(page.locator("#start-button")).to_be_enabled()
                expect(page.locator("#shuffle-max")).to_have_value("")
                demo_lengths=sorted({c["minHops"] for c in demo_graph["challenges"]})
                assert page.locator("#shuffle-max option").evaluate_all("(opts)=>opts.map(o=>o.value)")==[""]+[str(h) for h in demo_lengths]
                expect(page.locator("#shuffle-summary")).to_contain_text("Equal chance")
                catalogue_page(page)
                page.locator("#challenge-select").select_option(demo_challenge["id"])
                challenge_page(page)
                page.locator("#start-button").click()
                expect(page.locator("#race-graph-panel")).to_be_hidden()
                page.locator("#race-graph-toggle").click()
                expect(page.locator("#race-graph-panel")).to_be_visible()
                expect(page.locator("#race-graph-toggle")).to_have_attribute("aria-expanded","true")
                expect(page.locator('#race-graph [data-from="DEMO_9"][data-to="DEMO_5"]')).to_have_attribute("data-count","0")
                for hop in ["DEMO_10","DEMO_9","DEMO_10","DEMO_9"]:
                    page.locator(f'[data-paper-id="{hop}"]').click()
                expect(page.locator('#race-graph [data-graph-paper="DEMO_9"]')).to_have_count(1)
                expect(page.locator('#race-graph [data-graph-paper="DEMO_10"]')).to_have_count(1)
                forward=page.locator('#race-graph [data-from="DEMO_9"][data-to="DEMO_10"]')
                reverse=page.locator('#race-graph [data-from="DEMO_10"][data-to="DEMO_9"]')
                expect(forward).to_have_attribute("data-count","2")
                expect(reverse).to_have_attribute("data-count","2")
                assert forward.locator("path").get_attribute("d")!=reverse.locator("path").get_attribute("d")
                expect(forward.locator("text")).to_have_text("#1, #3 · ×2")
                expect(forward).to_have_attribute("data-steps","1,3")
                expect(reverse).to_have_attribute("data-steps","2,4")
                expect(page.locator('#race-graph [data-graph-paper="DEMO_9"]')).to_have_attribute("data-visits","0,2,4")
                expect(page.locator('#race-graph [data-graph-paper="DEMO_10"]')).to_have_attribute("data-visits","1,3")
                page.locator('[data-paper-id="DEMO_5"]').click()
                expect(page.locator('#race-graph [data-from="DEMO_9"][data-to="DEMO_5"]')).to_have_attribute("data-count","1")
                expect(forward).to_have_attribute("data-count","2")
                expect(reverse).to_have_attribute("data-count","2")
                expect(page.locator("#route-list li")).to_have_count(6)
                expect(page.locator("#route-list")).to_have_attribute("start","0")
                expect(page.locator('#race-graph [data-graph-paper="DEMO_5"]')).to_have_class(re.compile("current"))
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
                page.locator("#race-graph-toggle").click()
                expect(page.locator("#race-graph-panel")).to_be_hidden()
                expect(page.locator("#race-graph-toggle")).to_have_attribute("aria-expanded","false")
                page.locator("#race-graph-toggle").click()
                expect(page.locator("#race-graph-panel")).to_be_visible()
                expect(forward).to_have_attribute("data-count","2")
                # Complete the selected challenge and ensure the graph also appears in results.
                continuation={**demo_challenge,"start":"DEMO_5"}
                for hop in path_for(demo_graph,continuation):
                    page.locator(f'[data-paper-id="{hop}"]').click()
                expect(page.locator("#results")).to_be_visible()
                expect(page.locator("#results-graph-panel")).to_be_visible()
                expect(page.locator('#results-graph [data-from="DEMO_9"][data-to="DEMO_10"]')).to_have_attribute("data-count","2")
                expect(page.locator('#results-graph [data-count="0"]')).to_have_count(0)
                # Repeated/cyclic hops contribute to cost; practice remains unranked.
                expand(page,"score-details")
                expect(page.locator("#result-caption")).to_contain_text("beyond the shortest route")
                path_cost=int(page.locator("#cost-path").inner_text().split(" / ")[0])
                assert path_cost>0
                expect(page.locator("#cost-note")).to_contain_text("Practice score")
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
                # Directed dead end: return is a timed, logged hop, not a new citation.
                adj=defaultdict(list)
                for a,b in graph["edges"]: adj[a].append(b)
                for candidate in graph["challenges"]:
                    if candidate["direction"]!="references": continue
                    q=deque([(candidate["start"],[])])
                    visited={candidate["start"],candidate["target"]}
                    detour=None
                    while q:
                        current,hops=q.popleft()
                        try: path_for(graph,{**candidate,"start":current})
                        except AssertionError:
                            detour=hops;break
                        for other in adj[current]:
                            if other not in visited:
                                visited.add(other);q.append((other,hops+[other]))
                    if detour:break
                assert detour
                check=browser.new_context().new_page()
                check.goto(url)
                check.locator("#menu-play").click()
                expect(check.locator("#start-button")).to_be_enabled()
                catalogue_page(check)
                check.locator("#challenge-select").select_option(candidate["id"])
                challenge_page(check)
                check.locator("#start-button").click()
                for hop in detour:
                    check.locator(f'[data-paper-id="{hop}"]').click()
                expect(check.locator("#unreachable-warning")).to_be_visible()
                expect(check.locator("#backtrack-button")).to_be_visible()
                last_paper=detour[-1]
                previous_paper=([candidate["start"]]+detour)[-2]
                paper_titles={p["id"]:p["title"] for p in graph["papers"]}
                expect(check.locator("#backtrack-help")).to_contain_text(paper_titles[previous_paper])
                check.locator("#race-graph-toggle").click()
                check.locator("#backtrack-button").click()
                expect(check.locator("#current-title")).to_have_text(paper_titles[previous_paper])
                expect(check.locator("#hop-count")).to_have_text(str(len(detour)+1))
                expect(check.locator("#unreachable-warning")).to_be_hidden()
                expect(check.locator("#route-list li").last).to_contain_text("Backtrack")
                return_edge=f'[data-from="{last_paper}"][data-to="{previous_paper}"]'
                expect(check.locator("#race-graph "+return_edge)).to_have_attribute("data-backtrack-steps",str(len(detour)+1))
                expect(check.locator("#race-graph "+return_edge+" .network-count")).to_contain_text("↩")
                expect(check.locator(f'#race-graph [data-graph-paper="{last_paper}"]')).to_have_attribute("data-visits",str(len(detour)))
                continuation=path_for(graph,{**candidate,"start":previous_paper})
                for hop in continuation:
                    check.locator(f'[data-paper-id="{hop}"]').click()
                expect(check.locator("#results")).to_be_visible()
                expect(check.locator("#result-hops")).to_have_text(str(len(detour)+1+len(continuation)))
                expect(check.locator("#timeline tr").nth(len(detour))).to_contain_text("(Backtrack)")
                expect(check.locator("#results-graph "+return_edge)).to_have_attribute("data-backtrack-steps",str(len(detour)+1))
                expand(check,"papers-read")
                expect(check.locator(f'[data-reading-paper="{last_paper}"]')).to_be_visible()
                # Restart remains available, but explicitly abandons the current route.
                check.locator("#replay-button").click()
                for hop in detour:
                    check.locator(f'[data-paper-id="{hop}"]').click()
                expect(check.locator("#unreachable-warning")).to_be_visible()
                check.once("dialog",lambda d:d.accept())
                check.locator("#restart-dead-end").click()
                expect(check.locator("#hop-count")).to_have_text("0")
                expect(check.locator("#unreachable-warning")).to_be_hidden()
                check.once("dialog",lambda d:d.dismiss())
                check.locator("#main-menu-button").click()
                expect(check.locator("#race")).to_be_visible()
                check.once("dialog",lambda d:d.accept())
                check.locator("#main-menu-button").click()
                expect(check.locator("#menu")).to_be_visible()
                expect(check.locator("#race")).to_be_hidden()
                check.context.close()
                # Public dashboard applies its own download cap, independent of CI.
                stats=browser.new_context().new_page()
                stats.route("**/data/stats.json",lambda r:r.fulfill(status=200,body='{"schemaVersion":1}'+(' '*262144),content_type="application/json"))
                stats.goto(f"http://127.0.0.1:{server.server_port}/vps/")
                expect(stats.locator("#updated")).to_contain_text("Snapshot exceeds size limit")
                expect(stats.locator("#leaders")).to_contain_text("No qualifying public data")
                stats.context.close()
                # Extra bytes must fail closed even when the response is valid JSON prefix.
                oversized=browser.new_context().new_page()
                oversized.route("**/"+entry["file"],lambda r:r.fulfill(status=200,body=(dest/"play"/entry["file"]).read_bytes()+b" "))
                oversized.goto(url)
                oversized.locator("#menu-play").click()
                expect(oversized.locator("#notice")).to_contain_text("exceeds allowed size")
                expect(oversized.locator("#start-button")).to_be_disabled()
                oversized.context.close()
                # The fitted overview must display the entire SVG with zero initial panning,
                # not just hide scrollbars around an oversized graph.
                def assert_graph_fit(p, name):
                    viewport=p.locator(f"#{name}-graph")
                    expect(viewport).to_have_attribute("data-fitted","true")
                    assert viewport.evaluate("""el => {
                      const svg=el.querySelector('svg'),r=svg.getBoundingClientRect();
                      return r.width<=el.clientWidth+1&&r.height<=el.clientHeight+1
                        &&el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1
                        &&el.scrollLeft===0&&el.scrollTop===0;
                    }"""), "Fitted graph exceeds viewport"
                    assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
                    return viewport.locator("svg")
                # Mobile layout, real emulated touch and sticky context across baseline widths.
                mobile=browser.new_context(is_mobile=True,has_touch=True,viewport={"width":390,"height":844}).new_page()
                mobile.goto(url)
                expect(mobile.locator("#menu")).to_be_visible()
                for width,height in [(320,640),(360,800),(390,844),(667,375),(844,390)]:
                    mobile.set_viewport_size({"width":width,"height":height})
                    check_menu_layout(mobile)
                    assert mobile.evaluate("document.documentElement.scrollWidth <= innerWidth"),("menu",width,height)
                mobile.set_viewport_size({"width":390,"height":844})
                mobile.locator("#menu-settings").tap()
                expect(mobile.locator("#settings")).to_be_visible()
                mobile.locator("#settings-theme-select").select_option("dark")
                mobile.locator("#settings-back").tap()
                expect(mobile.locator("#menu")).to_be_visible()
                mobile.locator("#menu-play").tap()
                expect(mobile.locator("#setup")).to_be_visible()
                expect(mobile.locator("#start-button")).to_be_enabled()
                expect(mobile.locator("#start-button")).to_be_hidden()
                expect(mobile.locator("#modifier-select")).to_be_hidden()
                mobile.locator("#setup-next").tap()
                expect(mobile.locator("#challenge-step")).to_be_visible()
                for selector in ("#start-title","#target-title","#challenge-mode"):
                    assert mobile.locator(selector).evaluate("el=>parseFloat(getComputedStyle(el).fontSize)>=18")
                expect(mobile.locator(".challenge-settings")).to_be_visible()
                expect(mobile.locator("#prediction-guess")).to_be_hidden()
                expect(mobile.locator("#ghost-enabled")).to_be_hidden()
                assert mobile.evaluate("document.documentElement.scrollWidth <= innerWidth")
                assert mobile.locator("#start-button").bounding_box()["y"]>=mobile.locator("#challenge-step .setup-grid").bounding_box()["y"]+mobile.locator("#challenge-step .setup-grid").bounding_box()["height"]
                mobile.locator("#setup-log").tap()
                expect(mobile.locator("#leaderboard")).to_be_visible()
                assert mobile.evaluate("document.documentElement.scrollWidth <= innerWidth")
                mobile.locator("#leaderboard-back").tap()
                catalogue_page(mobile)
                mobile.locator("#challenge-select").select_option(challenge["id"])
                catalogue_page(mobile)
                mobile.locator("#duration-select").select_option("180")
                catalogue_page(mobile)
                expand(mobile,"advanced-setup")
                mobile.locator("#shuffle-max").select_option(str(lengths[0]))
                challenge_page(mobile)
                mobile.locator("#hint-select").select_option("off")
                back_from_log(mobile)
                mobile.locator("#practice-button").tap()
                expect(mobile.locator("#tour-popup")).to_be_visible()
                expect(mobile.locator("#hint-select")).to_have_value("on")
                expect(mobile.locator("#hint-select")).to_be_disabled()
                mobile.locator("#tour-exit").tap()
                expect(mobile.locator("#dataset-select")).to_have_value(entry["id"])
                expect(mobile.locator("#challenge-select")).to_have_value(challenge["id"])
                expect(mobile.locator("#duration-select")).to_have_value("180")
                expect(mobile.locator("#hint-select")).to_have_value("off")
                expect(mobile.locator("#shuffle-max")).to_have_value(str(lengths[0]))
                for mode in ["light","dark"]:
                    mobile.locator("#theme-select").select_option(mode)
                    for width,height in [(320,640),(360,800),(390,844),(430,932),(667,375),(844,390),(768,1024),(1024,768)]:
                        mobile.set_viewport_size({"width":width,"height":height})
                        assert mobile.evaluate("document.documentElement.scrollWidth <= innerWidth"),(mode,width,height)
                mobile.set_viewport_size({"width":390,"height":844})
                challenge_page(mobile)
                mobile.locator("#start-button").tap()
                expect(mobile.locator("#mobile-target")).to_be_visible()
                for size in [(320,640),(667,375),(390,844)]:
                    mobile.set_viewport_size(dict(zip(("width","height"),size)))
                    summary=mobile.locator("#destination-details summary")
                    assert summary.bounding_box()["height"]>=44
                    summary.tap()
                    expect(mobile.locator("#destination-details")).to_have_attribute("open","")
                    expect(mobile.locator("#mobile-target")).to_have_css("display","block")
                    assert mobile.evaluate("document.documentElement.scrollWidth <= innerWidth")
                    summary.tap()
                    expect(mobile.locator("#hop-count")).to_have_text("0")
                assert mobile.locator("#leave-button").bounding_box()["height"]>=44
                assert mobile.evaluate("document.activeElement.id !== 'filter'")
                mobile.locator("#race-graph-toggle").tap()
                live_svg=assert_graph_fit(mobile,"race")
                fitted_width=live_svg.bounding_box()["width"]
                assert mobile.locator("#race-zoom-in").bounding_box()["height"]>=44
                # A direct tap enlarges the actual graph; the overflow stays local.
                live_svg.tap()
                expect(mobile.locator("#race-graph")).to_have_attribute("data-fitted","false")
                assert live_svg.bounding_box()["width"]>fitted_width
                assert mobile.locator("#race-graph").evaluate("el=>el.scrollWidth>el.clientWidth||el.scrollHeight>el.clientHeight")
                assert mobile.evaluate("document.documentElement.scrollWidth <= innerWidth")
                mobile.locator("#race-zoom-in").tap()
                larger=live_svg.bounding_box()["width"]
                mobile.locator("#race-zoom-out").tap()
                assert live_svg.bounding_box()["width"]<larger
                mobile.locator("#race-zoom-fit").tap()
                assert_graph_fit(mobile,"race")
                for width,height in [(320,640),(844,390),(390,844)]:
                    mobile.set_viewport_size({"width":width,"height":height})
                    expect(mobile.locator("#race-graph")).to_have_attribute("data-fitted","true")
                    # Poll through locator.evaluate, which works with the game's strict CSP.
                    # wait_for_function uses eval internally and would violate script-src.
                    for _ in range(40):
                        if mobile.locator("#race-graph").evaluate("""el => {
                          const svg=el.querySelector('svg'),r=svg.getBoundingClientRect(),css=getComputedStyle(el);
                          const w=Number(svg.getAttribute('width')),h=Number(svg.getAttribute('height'));
                          const fit=Math.min(1,el.clientWidth/w,(parseFloat(css.maxHeight)-parseFloat(css.borderTopWidth)-parseFloat(css.borderBottomWidth))/h);
                          return Math.abs(r.width-Math.floor(w*fit))<=1&&Math.abs(r.height-Math.floor(h*fit))<=1;
                        }"""):
                            break
                        time.sleep(.025)
                    else:
                        raise AssertionError("Graph did not refit after viewport resize")
                    assert_graph_fit(mobile,"race")
                # Zooming is only presentational; opening/closing does not add hops.
                expect(mobile.locator("#hop-count")).to_have_text("0")
                mobile.locator("#graph-back").tap()
                for index,hop in enumerate(route):
                    mobile.locator(f'[data-paper-id="{hop}"]').tap()
                    if index<len(route)-1:
                        assert mobile.evaluate("document.activeElement.id !== 'filter'")
                        mobile.evaluate("window.scrollTo(0,Math.min(400,document.documentElement.scrollHeight-innerHeight))")
                        header=mobile.locator("#race-sticky").bounding_box()
                        assert header["y"]>=-1 and header["y"]+header["height"]<400,header
                        assert mobile.evaluate("document.documentElement.scrollWidth <= innerWidth")
                expect(mobile.locator("#results")).to_be_visible()
                expect(mobile.locator("#result-hops")).to_have_text(str(len(route)))
                expect(mobile.locator("#results-graph-panel")).to_be_visible()
                result_svg=assert_graph_fit(mobile,"results")
                result_width=result_svg.bounding_box()["width"]
                mobile.locator("#results-zoom-in").tap()
                assert result_svg.bounding_box()["width"]>result_width
                mobile.locator("#results-zoom-fit").tap()
                assert_graph_fit(mobile,"results")
                mobile.locator("#results-zoom-in").tap()
                mobile.locator("#results-graph-toggle").tap()
                mobile.locator("#results-graph-toggle").tap()
                assert_graph_fit(mobile,"results")
                mobile.context.close()
                assert not errors,errors
                expect(page.locator("#timeline tr").first.locator("td").first).to_contain_text("#1 ·")
                # Reproduce the reported visual ambiguity in the original screenshot.
                page.locator("#home-button").click()
                reported=next(c for c in demo_graph["challenges"] if c["start"]=="DEMO_8" and c["target"]=="DEMO_12" and c["direction"]=="both")
                catalogue_page(page)
                page.locator("#challenge-select").select_option(reported["id"])
                challenge_page(page)
                page.locator("#start-button").click()
                for hop in ["DEMO_4","DEMO_8","DEMO_13"]:
                    page.locator(f'[data-paper-id="{hop}"]').click()
                page.locator("#race-graph-toggle").click()
                long_edge=page.locator('#race-graph [data-from="DEMO_8"][data-to="DEMO_13"]')
                expect(long_edge).to_have_attribute("data-steps","3")
                expect(long_edge).to_have_attribute("data-route","gutter")
                expect(long_edge.locator("text")).to_have_text("#3")
                expect(page.locator('#race-graph [data-from="DEMO_4"][data-to="DEMO_13"]')).to_have_count(0)
                expect(page.locator('#race-graph [data-graph-paper="DEMO_8"]')).to_have_attribute("data-visits","0,2")
                # Check the rendered path never crosses the intermediate Neural Networks card.
                assert long_edge.locator("path").evaluate("""path => {
                  const card=path.ownerSVGElement.querySelector('[data-graph-paper="DEMO_4"] rect');
                  const bounds=card.getBoundingClientRect(), matrix=path.getScreenCTM();
                  const len=path.getTotalLength();
                  for(let i=0;i<=200;i++){
                    const pt=path.getPointAtLength(len*i/200).matrixTransform(matrix);
                    if(pt.x>=bounds.left&&pt.x<=bounds.right&&pt.y>=bounds.top&&pt.y<=bounds.bottom)return false;
                  }
                  return true;
                }"""), "Hop 3 crosses Neural Networks"
                page.locator('[data-paper-id="DEMO_12"]').click()
                expect(page.locator("#results")).to_be_visible()
                expect(page.locator("#timeline tr").nth(2).locator("td").first).to_contain_text("#3 · Demo: Neural Representation → Demo: Graph Theory")
                expect(page.locator("#dossier-scope")).to_contain_text("Fictional practice")
                expect(page.locator("#reading-list .paper-citation-counts")).to_have_count(0)


                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
                # A fragment-only navigation can leave the same document/game state alive.
                # Reload the pinned URL so the academic snapshot and exact scope are selected.
                page.goto(shared)
                page.reload()
                expect(page.locator("#start-button")).to_be_visible()
                expect(page.locator("#start-button")).to_be_enabled()
                expect(page.locator("#dataset-select")).to_have_value(entry["id"])
                expect(page.locator("#challenge-select")).to_have_value(challenge["id"])
                expect(page.locator("#duration-select")).to_have_value("180")
                expect(page.locator("#leader-finishes")).to_have_text("1")
                lending_log(page)
                expect(page.locator("#leader-finishes")).to_be_visible()
                back_from_log(page)
                page.once("dialog",lambda dialog: dialog.accept())
                lending_log(page)
                page.locator("#clear-scores").click()
                expect(page.locator("#leader-finishes")).to_have_text("0")
                expect(page.locator("#leader-fastest")).to_have_text("—")
                expect(page.locator("#favorite-paper")).to_have_text("No linking-paper selections recorded yet.")
                assert page.evaluate("localStorage.getItem('research-race-lite-leaderboard-v1')===null && localStorage.getItem('research-race-lite-scores-v1')===null")
                assert page.evaluate("localStorage.getItem('research-race-lite-theme-v1')")== "dark"
                # Tampering with the sealed ledger invalidates every remaining reward.
                page.evaluate("""()=>{const key='research-race-lite-evidence-v1';const data=JSON.parse(localStorage.getItem(key));data.rows[0].evidence.moves[0][1]++;localStorage.setItem(key,JSON.stringify(data));}""")
                page.goto(url+"#career");page.reload()
                expect(page.locator("#career-integrity-status")).to_contain_text("could not be read")
                expect(page.locator("#career-xp")).to_have_text("0 XP · Rank 1 of 7")
                page.locator("#career-back").click()
                page.locator("#menu-leaderboard").click()
                page.once("dialog",lambda dialog:dialog.accept())
                page.locator("#clear-evidence").click()
                expect(page.locator("#record-integrity-status")).to_contain_text("0 locally replayed")
                assert page.evaluate("localStorage.getItem('research-race-lite-evidence-v1')===null && localStorage.getItem('research-race-lite-theme-v1')==='dark'")
                # Independent tabs must not overwrite wins; an in-flight race
                # from before a reset must not resurrect cleared records.
                concurrent=browser.new_context()
                a,b=concurrent.new_page(),concurrent.new_page()
                for tab in [a,b]:
                    tab.goto(shared)
                    expect(tab.locator("#start-button")).to_be_enabled()
                    tab.locator("#start-button").click()
                for hop in route:
                    a.locator(f'[data-paper-id="{hop}"]').click()
                    b.locator(f'[data-paper-id="{hop}"]').click()
                for tab in [a,b]:
                    expect(tab.locator("#results")).to_be_visible()
                    expect(tab.locator("#leader-finishes")).to_have_text("2")
                a.locator("#home-button").click()
                challenge_page(a)
                a.locator("#start-button").click()
                b.locator("#home-button").click()
                lending_log(b)
                b.once("dialog",lambda dialog: dialog.accept())
                b.locator("#clear-scores").click()
                expect(b.locator("#leader-finishes")).to_have_text("0")
                for hop in route:
                    a.locator(f'[data-paper-id="{hop}"]').click()
                expect(a.locator("#notice")).to_contain_text("was reset")
                expect(b.locator("#leader-finishes")).to_have_text("0")
                concurrent.close()
                # Idle Back/Forward restores views without auto-starting.
                hist=browser.new_context().new_page()
                hist.goto(url)
                hist.locator("#menu-play").click()
                expect(hist.locator("#catalogue-step")).to_be_visible()
                expect(hist.locator("#setup-next")).to_be_enabled()
                hist.locator("#setup-next").click()
                expect(hist.locator("#challenge-step")).to_be_visible()
                hist.evaluate("history.back()")
                expect(hist.locator("#catalogue-step")).to_be_visible()
                hist.evaluate("history.forward()")
                expect(hist.locator("#challenge-step")).to_be_visible()
                expect(hist.locator("#race")).to_be_hidden()
                hist.locator("#start-button").click()
                expect(hist.locator("#race")).to_be_visible()
                current=hist.locator("#current-title").inner_text()
                hops=hist.locator("#hop-count").inner_text()
                hist.once("dialog",lambda d:d.dismiss())
                hist.evaluate("history.back()")
                expect(hist.locator("#race")).to_be_visible()
                assert hist.locator("#current-title").inner_text()==current
                assert hist.locator("#hop-count").inner_text()==hops
                hist.once("dialog",lambda d:d.accept())
                hist.evaluate("history.back()")
                expect(hist.locator("#challenge-step")).to_be_visible(timeout=30000)
                expect(hist.locator("#race")).to_be_hidden()
                hist.context.close()
                keyboard=browser.new_context(viewport={"width":360,"height":800}).new_page()
                keyboard.goto(shared)
                expect(keyboard.locator("#start-button")).to_be_enabled()
                keyboard.locator("#start-button").focus()
                keyboard.keyboard.press("Enter")
                expect(keyboard.locator("#filter")).to_be_focused()
                keyboard.locator("#race-graph-toggle").focus()
                keyboard.keyboard.press("Enter")
                expect(keyboard.locator("#race-graph-text summary")).to_be_focused()
                keyboard.keyboard.press("Enter")
                expect(keyboard.locator("#race-graph-text-list li").first).to_contain_text("Available next hop")
                keyboard.locator("#graph-back").focus()
                keyboard.keyboard.press("Enter")
                expect(keyboard.locator("#filter")).to_be_focused()
                for hop in route:
                    keyboard.locator(f'[data-paper-id="{hop}"]').focus()
                    keyboard.keyboard.press("Enter")
                expect(keyboard.locator("#results-title")).to_be_focused()
                keyboard.locator("#results-graph-toggle").focus()
                # A live graph stays open across results; close then reopen to focus the text summary.
                if keyboard.locator("#results-graph-toggle").get_attribute("aria-expanded")=="true":
                    keyboard.keyboard.press("Enter")
                keyboard.keyboard.press("Enter")
                expect(keyboard.locator("#results-graph-text summary")).to_be_focused()
                keyboard.keyboard.press("Enter")
                expect(keyboard.locator("#results-graph-text-list li").first).to_contain_text("travelled")
                for mode in ["light","dark"]:
                    keyboard.locator("#theme-select").select_option(mode)
                    # Verify semantic text/focus colors against panel and shell.
                    ratios=keyboard.evaluate("""() => {
                      const s=getComputedStyle(document.documentElement);
                      const lum=name=>{const h=s.getPropertyValue(name).trim().replace('#','');const v=[0,2,4].map(i=>parseInt(h.slice(i,i+2),16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*v[0]+.7152*v[1]+.0722*v[2]};
                      return [['--text','--panel'],['--muted','--panel'],['--shell-text','--bg'],['--focus','--panel'],['--shell-focus','--bg']].map(([a,b])=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05));
                    }""")
                    assert min(ratios[:3])>=4.5 and min(ratios[3:])>=3,ratios
                    for width,height in [(320,640),(360,800),(390,844),(667,375)]:
                        keyboard.set_viewport_size({"width":width,"height":height})
                        assert keyboard.evaluate("document.documentElement.scrollWidth <= innerWidth")
                keyboard.set_viewport_size({"width":390,"height":844})
                keyboard.evaluate("document.documentElement.style.fontSize='200%'")
                assert keyboard.evaluate("document.documentElement.scrollWidth <= innerWidth"), keyboard.evaluate("""() => [...document.querySelectorAll('body *')].filter(el=>el.getBoundingClientRect().right>innerWidth+1&&getComputedStyle(el).position!=='fixed'&&el.getBoundingClientRect().width>0).slice(0,20).map(el=>[el.tagName,el.id,el.className.toString(),Math.round(el.getBoundingClientRect().right)])""")
                keyboard.context.close()
                # Opt-out and read-only fallback are exercised with real browser UI.
                privacy_context=browser.new_context(accept_downloads=True)
                privacy=privacy_context.new_page()
                privacy.goto(url+"#settings")
                expect(privacy.locator("#auto-save")).to_be_checked()
                expand(privacy,"privacy-details")
                privacy.locator("#auto-save").uncheck()
                expect(privacy.locator("#privacy-status")).to_contain_text("saving is off")
                privacy.goto(shared);privacy.reload()
                expect(privacy.locator("#start-button")).to_be_enabled()
                privacy.locator("#start-button").click()
                for hop in route: privacy.locator(f'[data-paper-id="{hop}"]').click()
                expect(privacy.locator("#notice")).to_contain_text("Automatic saving is off")
                assert privacy.evaluate("localStorage.getItem('research-race-lite-evidence-v1')===null")
                privacy.goto(url+"#settings");privacy.reload()
                expect(privacy.locator("#auto-save")).not_to_be_checked()
                expand(privacy,"privacy-details")
                privacy.locator("#auto-save").check()
                expect(privacy.locator("#privacy-status")).to_contain_text("saving is on")
                privacy.goto(shared);privacy.reload()
                expect(privacy.locator("#start-button")).to_be_enabled()
                privacy.locator("#start-button").click()
                for hop in route: privacy.locator(f'[data-paper-id="{hop}"]').click()
                expect(privacy.locator("#leader-finishes")).to_have_text("1")
                privacy.goto(url+"#settings");privacy.reload()
                expand(privacy,"privacy-details")
                with privacy.expect_download() as exported:
                    privacy.locator("#privacy-export").click()
                payload=json.loads(exported.value.path().read_text())
                assert "research-race-lite-evidence-v1" in payload["values"]
                # Build a deterministic, isolated historical fixture from the real
                # finish. Lite must migrate and replay the entire ledger before
                # showing rewards, with no aggregate or dataset edits.
                privacy.evaluate("""() => {
                  const key='research-race-lite-evidence-v1';
                  const row=JSON.parse(localStorage.getItem(key)).rows[0];
                  const rows=Array.from({length:120},(_,i)=>({
                    evidence:{...row.evidence,startedAt:new Date(Date.UTC(2026,0,1,0,i)).toISOString()},
                    categories:row.categories
                  }));
                  localStorage.removeItem('research-race-lite-evidence-format');
                  localStorage.setItem(key,JSON.stringify({schemaVersion:1,rows}));
                }""")
                privacy.goto(shared);privacy.reload()
                expect(privacy.locator("#leader-finishes")).to_have_text("120",timeout=30000)
                expect(privacy.locator("#record-integrity-status")).to_contain_text("120 locally replayed")
                assert privacy.evaluate("JSON.parse(localStorage.getItem('research-race-lite-evidence-v1')).schemaVersion===2")
                privacy.goto(url+"#settings");privacy.reload()
                privacy.locator("#layout-select").select_option("mobile")
                privacy.once("dialog",lambda d:d.accept())
                expand(privacy,"privacy-details")
                privacy.locator("#privacy-delete-all").click()
                privacy.wait_for_function("() => localStorage.getItem('research-race-lite-evidence-v1')===null")
                expect(privacy.locator("#auto-save")).to_be_checked()
                expect(privacy.locator("#layout-select")).to_have_value("auto")
                privacy_context.close()
                readonly_context=browser.new_context()
                readonly_context.add_init_script("Object.defineProperty(navigator,'locks',{value:undefined,configurable:true})")
                readonly=readonly_context.new_page()
                readonly.goto(url+"#settings")
                expect(readonly.locator("#auto-save")).to_be_disabled()
                expect(readonly.locator("#privacy-status")).to_contain_text("Web Locks unsupported")
                readonly.locator("#layout-select").select_option("mobile")
                expect(readonly.locator("html")).to_have_attribute("data-layout","mobile")
                assert readonly.evaluate("localStorage.getItem('research-race-lite-layout-v1')===null")
                readonly.goto(shared);readonly.reload()
                expect(readonly.locator("#start-button")).to_be_enabled()
                readonly.locator("#start-button").click()
                for hop in route: readonly.locator(f'[data-paper-id="{hop}"]').click()
                expect(readonly.locator("#results")).to_be_visible()
                expect(readonly.locator("#notice")).to_contain_text("read-only")
                assert readonly.evaluate("localStorage.getItem('research-race-lite-evidence-v1')===null")
                readonly_context.close()
                # Optional compact cursor recording, cross-viewport replay,
                # and strict practice-only eligibility.
                vg_context=browser.new_context(viewport={"width":1280,"height":920},permissions=["clipboard-read","clipboard-write"])
                vg=vg_context.new_page()
                vg.clock.install()
                vg.goto(shared)
                expect(vg.locator("#start-button")).to_be_enabled()
                expect(vg.locator("#visual-record")).to_be_enabled()
                expect(vg.locator("#visual-record")).not_to_be_checked()
                expect(vg.locator("#visual-enabled")).to_be_disabled()
                expand(vg,"ghost-setup")
                vg.locator("#visual-record").check()
                vg.locator("#start-button").click()
                expect(vg.locator("#visual-ghost-race")).to_contain_text("Recording cursor")
                for hop in route:
                    card=vg.locator(f'[data-paper-id="{hop}"]')
                    card.hover()
                    vg.clock.fast_forward(4000)
                    card.click()
                vg.wait_for_function("() => !!localStorage.getItem('research-race-lite-visual-ghost-v1')")
                saved_visual=vg.evaluate("localStorage.getItem('research-race-lite-visual-ghost-v1')")
                packed=json.loads(saved_visual)["records"][0]
                assert len(packed["points"])%8==0 and set(packed)=={"key","elapsedMs","route","points"}
                saved_evidence=vg.evaluate("localStorage.getItem('research-race-lite-evidence-v1')")
                vg.goto(shared);vg.reload()
                expect(vg.locator("#visual-enabled")).to_be_enabled()
                expect(vg.locator("#visual-record")).not_to_be_checked()
                vg.set_viewport_size({"width":390,"height":844})
                expand(vg,"ghost-setup")
                vg.locator("#visual-enabled").check()
                expect(vg.locator("#ghost-state")).to_contain_text("Replay · unscored")
                expect(vg.locator("#visual-record")).to_be_disabled()
                vg.locator("#visual-opacity").select_option("45")
                vg.locator("#ghost-setup > summary").click()
                expect(vg.locator("#visual-enabled")).to_be_hidden()
                expect(vg.locator("#ghost-state")).to_be_visible()
                vg.locator("#start-button").click()
                expect(vg.locator("#visual-ghost-race")).to_contain_text("assisted practice")
                first_tick=int.from_bytes(base64.b64decode(packed["points"])[:2],"little")&16383
                vg.clock.fast_forward((first_tick+3)*100)
                marker=vg.locator(".visual-ghost-marker")
                expect(marker).to_have_count(1)
                assert marker.evaluate("(el)=>getComputedStyle(el).pointerEvents==='none' && getComputedStyle(el).opacity==='0.45'")
                assert marker.evaluate("(el)=>el.parentElement.dataset.paperId")==route[0]
                vg.locator("#filter").fill("no matching paper xyz")
                expect(marker).to_have_count(0)
                vg.locator("#filter").fill("")
                expect(marker).to_have_count(1)
                for hop in route: vg.locator(f'[data-paper-id="{hop}"]').click()
                expect(vg.locator("#result-cost")).to_have_text("Not scored")
                expect(vg.locator("#cost-note")).to_contain_text("Visual ghost assisted practice")
                expect(vg.locator("#result-career")).to_be_hidden()
                assert vg.evaluate("localStorage.getItem('research-race-lite-evidence-v1')")==saved_evidence
                assert vg.evaluate("localStorage.getItem('research-race-lite-visual-ghost-v1')")==saved_visual
                vg.locator("#result-copy").click()
                assert "visual ghost assisted practice" in vg.evaluate("navigator.clipboard.readText()")
                vg.locator("#home-button").click()
                lending_log(vg)
                vg.once("dialog",lambda d:d.accept())
                vg.locator("#ghost-clear").click()
                vg.wait_for_function("() => localStorage.getItem('research-race-lite-visual-ghost-v1')===null")
                vg_context.close()
                # Synthetic fixture exists only in the temporary HTTP tree.
                # Exercise the supported graph cap and a 60-hop report under
                # desktop and 4x throttled mobile Chromium.
                n=10000
                fixture_papers=[{"id":f"P{i}","title":f"Paper {i:05d}","authors":"Synthetic","year":2020} for i in range(n)]
                fixture_edges=[[f"P{i}",f"P{i+1}"] for i in range(60)]
                fixture_edges.extend([["P61",f"P{i}"] for i in range(62,n)])
                for step in range(1,12):
                    for i in range(62,n):
                        if len(fixture_edges)==100000: break
                        fixture_edges.append([f"P{i}",f"P{62+(i-62+step)%(n-62)}"])
                    if len(fixture_edges)==100000: break
                chain_id="c-"+"a"*20
                hub_id="c-"+"b"*20
                fixture={"schemaVersion":1,"corpus":"demo","sourceNote":"Synthetic performance fixture","papers":fixture_papers,"edges":fixture_edges,"challenges":[
                    {"id":chain_id,"start":"P0","target":"P60","direction":"references","minHops":60},
                    {"id":hub_id,"start":"P61","target":"P9999","direction":"references","minHops":1}]}
                encoded=json.dumps(fixture,separators=(",",":")).encode()
                digest=hashlib.sha256(encoded).hexdigest()
                fixture_id="demo-"+digest[:24]
                fixture_path=f"datasets/{fixture_id}.json"
                (dest/"play"/fixture_path).write_bytes(encoded)
                manifest["datasets"].append({"id":fixture_id,"file":fixture_path,"sha256":digest,"bytes":len(encoded),"corpus":"demo","title":"Synthetic performance test","active":True,"paperCount":n,"edgeCount":len(fixture_edges),"challengeCount":2})
                (dest/"play/manifest.json").write_text(json.dumps(manifest))
                for mobile_fixture in [False,True]:
                    perf_context=browser.new_context(viewport={"width":360 if mobile_fixture else 1280,"height":800},is_mobile=mobile_fixture,has_touch=mobile_fixture,accept_downloads=True)
                    perf=perf_context.new_page()
                    cdp=perf_context.new_cdp_session(perf)
                    if mobile_fixture:
                        cdp.send("Emulation.setCPUThrottlingRate",{"rate":4})
                    before_heap=cdp.send("Runtime.getHeapUsage")["usedSize"]
                    t=time.perf_counter()
                    perf.goto(url+f"#dataset={fixture_id}&challenge={hub_id}&seconds=900")
                    expect(perf.locator("#start-button")).to_be_enabled(timeout=30000)
                    perf.locator("#start-button").click()
                    expect(perf.locator("#links .link-button")).to_have_count(60)
                    links=perf.locator("#links")
                    revision=int(links.get_attribute("data-render-revision"))
                    perf.locator("#filter").fill("Paper 09999")
                    wait_for_citation_render(perf,revision,"Paper 09999")
                    expect(perf.locator("#links .link-button")).to_have_count(1)
                    elapsed=time.perf_counter()-t
                    heap_delta=cdp.send("Runtime.getHeapUsage")["usedSize"]-before_heap
                    dom_nodes=perf.evaluate("document.querySelectorAll('*').length")
                    print(f"10k/100k {'4x mobile' if mobile_fixture else 'desktop'} load/start/filter seconds: {elapsed:.3f}; JS heap delta bytes: {heap_delta}; DOM elements: {dom_nodes}")
                    if not mobile_fixture:
                        # Keep the existing load/start/filter benchmark workload
                        # comparable; exercise pagination only after measurement.
                        revision=int(links.get_attribute("data-render-revision"))
                        perf.locator("#filter").fill("")
                        wait_for_citation_render(perf,revision,"")
                        revision=int(links.get_attribute("data-render-revision"))
                        perf.locator("#more-links").click()
                        expect(links).to_have_attribute("data-render-revision",str(revision+1))
                        expect(links).to_have_attribute("aria-busy","false")
                        expect(perf.locator("#links .link-button")).to_have_count(120)
                        if not perf.locator("#citation-view-select").is_visible():
                            perf.locator("#race-tools summary").click()
                        perf.locator("#citation-view-select").select_option("dungeon")
                        expect(perf.locator("#links [data-door]")).to_have_count(6)
                        door=perf.locator("#links [data-door]").first
                        door.focus()
                        door.press("ArrowRight")
                        expect(perf.locator("#links .citation-pages span")).to_contain_text("Page 2 of")
                        perf.keyboard.press("ArrowLeft")
                        expect(perf.locator("#links .citation-pages span")).to_contain_text("Page 1 of")
                        expect(perf.locator("#hop-count")).to_have_text("0")
                        perf.get_by_label("Scale to more doors").check()
                        expect(perf.locator("#links [data-door]")).to_have_count(24)
                        perf.get_by_label("Scale to more doors").uncheck()
                        expect(perf.locator("#links [data-door]")).to_have_count(6)
                        perf.locator('#links [data-citation-page="next"]').click()
                        expect(perf.locator("#links .citation-pages span")).to_contain_text("Page 2")
                        perf.locator('#links [data-citation-page="jump"]').fill("1000")
                        perf.locator("#links .citation-page-jump button").click()
                        expect(perf.locator("#links .citation-pages span")).to_contain_text("Page 1000 of")
                        expect(perf.locator("#links [data-door]")).to_have_count(6)
                        expect(perf.locator("#hop-count")).to_have_text("0")
                        perf.locator("#filter").fill("Paper 09999")
                        expect(perf.locator('#links [data-paper-id="P9999"]')).to_be_visible()
                        expect(perf.locator("#links [data-door]")).to_have_count(1)
                        perf.locator("#citation-view-select").select_option("list")
                    perf.locator('[data-paper-id="P9999"]').click()
                    expect(perf.locator("#results")).to_be_visible()
                    if not mobile_fixture:
                        perf.goto(url+f"#dataset={fixture_id}&challenge={hub_id}&seconds=900");perf.reload()
                        expect(perf.locator("#start-button")).to_be_enabled(timeout=30000)
                        perf.locator("#setup-citation-view").select_option("fog")
                        perf.locator("#hint-select").select_option("on")
                        perf.locator("#start-button").click()
                        grid=assert_fog_grid(perf)
                        expect(grid.locator("button[data-paper-id]")).to_have_count(8)
                        expect(grid.locator(".citation-atlas-count")).to_have_text(str(n-62))
                        expect(grid.locator("[data-atlas-empty]")).to_have_count(0)
                        perf.locator('#links [data-citation-page="jump"]').fill("1000")
                        perf.locator("#links .citation-page-jump button").click()
                        expect(perf.locator("#links .citation-pages span")).to_contain_text("Page 1000 of")
                        expect(grid.locator("button[data-paper-id]")).to_have_count(8)
                        expect(perf.locator("#hop-count")).to_have_text("0")
                        perf.locator('#links [data-citation-page="jump"]').fill("1")
                        perf.locator("#links .citation-page-jump button").click()
                        perf.get_by_label("Rows",exact=True).select_option("5")
                        perf.get_by_label("Columns",exact=True).select_option("7")
                        expect(grid.locator(":scope > *")).to_have_count(35)
                        expect(grid.locator("[data-atlas-empty]")).to_have_count(4)
                        expect(grid.locator("button")).to_have_count(30)
                        north=grid.locator('[data-row="1"][data-column="3"]')
                        north.focus()
                        north.press("ArrowRight")
                        expect(grid.locator('[data-row="1"][data-column="4"]')).to_be_focused()
                        expect(perf.locator("#hop-count")).to_have_text("0")
                        perf.set_viewport_size({"width":390,"height":844})
                        assert perf.evaluate("document.documentElement.scrollWidth <= innerWidth")
                        assert grid.locator("..").evaluate("el=>el.scrollWidth>el.clientWidth")
                        expect(grid.locator('[data-atlas-direction="southeast"]').first).to_have_accessible_name(re.compile(r'Southeast 1[0-7][0-9] degrees'))
                        expect(grid.locator('[data-paper-id="P9999"]')).to_contain_text("Paper 09999")
                        grid.locator('[data-paper-id="P9999"]').click()
                        expect(perf.locator("#results")).to_be_visible()
                    if mobile_fixture:
                        perf.goto(url+f"#dataset={fixture_id}&challenge={chain_id}&seconds=900");perf.reload()
                        expect(perf.locator("#start-button")).to_be_enabled(timeout=30000)
                        perf.locator("#start-button").click()
                        for i in range(1,61):
                            perf.locator(f'[data-paper-id="P{i}"]').click()
                        expect(perf.locator("#timeline tr")).to_have_count(40)
                        expect(perf.locator("#timeline-page-status")).to_have_text("1–40 of 60")
                        expect(perf.locator("#reading-list .reading-paper")).to_have_count(12)
                        expand(perf,"hop-times")
                        expand(perf,"papers-read")
                        perf.locator("#timeline-next").click()
                        expect(perf.locator("#timeline tr")).to_have_count(20)
                        expect(perf.locator("#timeline-page-status")).to_have_text("41–60 of 60")
                        perf.locator("#dossier-next").click()
                        expect(perf.locator("#dossier-page-status")).to_have_text("13–24 of 61")
                        with perf.expect_download() as downloaded:
                            perf.locator("#dossier-export").click()
                        full=downloaded.value.path().read_text()
                        assert "60. Paper 00059 → Paper 00060" in full and "Complete reading dossier" in full
                    perf_context.close()
                assert not errors,errors
                browser.close()
        finally:
            server.shutdown()
    print("PASS: nested Pages path, pinned challenge, directed race, report, local score, guided practice, full-title search, direct clicks, overlay positioning, mobile layout, exit, reciprocal route graph, outgoing branches and race cost scoring")
if __name__=="__main__":
    main()
