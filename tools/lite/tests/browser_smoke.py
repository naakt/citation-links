"""Optional local browser integration: pip install playwright; playwright install chromium.
Set CHROMIUM_EXECUTABLE for an existing Chromium installation. No internet used.
"""
import json
import os
import re
import shutil
import tempfile
import threading
from collections import defaultdict, deque
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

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

def main():
    with tempfile.TemporaryDirectory() as temp:
        dest=Path(temp)/"project-name"
        shutil.copytree(ROOT/"public-dashboard",dest)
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
                context=browser.new_context(permissions=["clipboard-read","clipboard-write"],viewport={"width":1280,"height":920})
                page=context.new_page()
                errors=[]
                page.on("pageerror",lambda e: errors.append(str(e)))
                page.goto(url)
                expect(page.locator("#start-button")).to_be_enabled()
                page.locator("#challenge-select").select_option(challenge["id"])
                page.locator("#duration-select").select_option("180")
                page.locator("#share-button").click()
                expect(page.locator("#notice")).to_contain_text("Challenge link copied")
                shared=page.evaluate("navigator.clipboard.readText()")
                assert shared.startswith(url+"#"),shared
                second=browser.new_context().new_page()
                second.goto(shared)
                expect(second.locator("#start-button")).to_be_enabled()
                expect(second.locator("#challenge-select")).to_have_value(challenge["id"])
                expect(second.locator("#duration-select")).to_have_value("180")
                second.context.close()
                page.locator("#start-button").click()
                route=path_for(graph,challenge)
                for hop in route:
                    page.locator(f'[data-paper-id="{hop}"]').click()
                expect(page.locator("#results")).to_be_visible()
                expect(page.locator("#result-hops")).to_have_text(str(len(route)))
                expect(page.locator("#timeline tr")).to_have_count(len(route))
                expect(page.locator("#reading-list .reading-paper")).to_have_count(len(route)+1)
                expect(page.locator("#reading-list a").first).to_have_attribute("href", re.compile(r"^https://"))
                page.locator("#result-copy").click()
                expect(page.locator("#notice")).to_contain_text("Result and pinned challenge link copied")
                result=page.evaluate("navigator.clipboard.readText()")
                assert shared in result and "unverified" in result
                page.reload()
                expect(page.locator("#start-button")).to_be_enabled()
                expect(page.locator("#score-list .score")).to_have_count(1)
                page.locator("#practice-button").click()
                expect(page.locator("#start-button")).to_be_enabled()
                page.locator("#start-button").click()
                expect(page.locator("#race-guide")).to_contain_text("NOICE")
                expect(page.locator("#filter")).to_be_enabled()
                page.locator("#filter").fill("navigation")
                for hop in ["DEMO_2","DEMO_4"]:
                    page.locator(f'[data-paper-id="{hop}"]').click()
                expect(page.locator("#filter")).to_be_enabled()
                page.locator("#filter").fill("attention")
                for hop in ["DEMO_6","DEMO_7"]:
                    page.locator(f'[data-paper-id="{hop}"]').click()
                expect(page.locator("#review-button")).to_be_visible()
                page.locator("#review-button").click()
                expect(page.locator("#review-guide")).to_contain_text("NOICE")
                expect(page.locator("#report-content")).to_be_visible()
                expect(page.locator("#result-hops")).to_have_text("4")
                expect(page.locator("#reading-list .reading-paper")).to_have_count(5)
                page.locator("#home-button").click()
                expect(page.locator("#score-list .score")).to_have_count(1)
                page.set_viewport_size({"width":390,"height":844})
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
                page.locator("#dataset-select").select_option(entry["id"])
                expect(page.locator("#start-button")).to_be_enabled()
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
                assert not errors,errors
                browser.close()
        finally:
            server.shutdown()
    print("PASS: nested Pages path, pinned challenge, directed race, report, local score, guided practice, mobile layout")
if __name__=="__main__":
    main()
