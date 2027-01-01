"""Build a silent, chapter-captioned MP4 and inline GIF from real game interactions.

Run only against a fresh localhost browser and public repo datasets. Screenshots
and intermediates are temporary and never committed. No real player data is used.
"""
import argparse
from collections import defaultdict, deque
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import subprocess
import tempfile
import threading

from validate_pages import stage_pages
from walkthrough_media import verify_media

ROOT = Path(__file__).resolve().parents[2]
WIDTH, HEIGHT = 1280, 900
BAND = 108
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
CAPTURE_ATTEMPTS = 3
CAPTURE_TIMEOUT_MS = 10_000


def wait_for_citation_render(page, previous_revision, query):
    """Wait for a *new* committed citation render for the requested filter."""
    # Locator polling works with the site's strict script-src policy;
    # wait_for_function compiles a predicate using eval in Chromium.
    ready = page.locator(
        f"#race:not([hidden]) #links[aria-busy='false'][data-render-revision]"
        f":not([data-render-revision='{previous_revision}'])"
    )
    ready.wait_for(state="visible", timeout=CAPTURE_TIMEOUT_MS)
    # Check the whole snapshot together, not only that a different revision
    # appeared. A document replacement or a superseded query must fail closed.
    state = page.evaluate("""() => {
        const links = document.getElementById('links');
        return {active: !document.getElementById('race').hidden,
                query: document.getElementById('filter').value,
                busy: links.getAttribute('aria-busy'),
                revision: Number(links.dataset.renderRevision)};
    }""")
    if not (state["active"] and state["query"] == query and state["busy"] == "false"
            and state["revision"] > previous_revision):
        raise RuntimeError("Citation render changed before capture")


def retry_detached_capture(operation, playwright_error):
    """Retry only read-only captures, and only explicit DOM-detachment errors.

    Reacquire the locator inside operation on each attempt. A timeout, missing
    control, invalid geometry or other real failure must still fail validation.
    Never wrap a click or any other state-changing game action in this helper.
    """
    for attempt in range(1, CAPTURE_ATTEMPTS + 1):
        try:
            return operation()
        except playwright_error as error:
            first_line = str(error).splitlines()[0].casefold() if str(error) else ""
            detached = ("element is not attached to the dom" in first_line
                        or "element was detached from the dom" in first_line)
            if not detached or attempt == CAPTURE_ATTEMPTS:
                raise
            print(f"Capture target detached; retry {attempt + 1}/{CAPTURE_ATTEMPTS}", flush=True)



class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def shortest_route(graph, challenge):
    adj = defaultdict(list)
    for a, b in graph["edges"]:
        adj[a].append(b)
        if challenge["direction"] == "both":
            adj[b].append(a)
    start, target = challenge["start"], challenge["target"]
    seen = {start}
    queue = deque([(start, [])])
    while queue:
        node, route = queue.popleft()
        if node == target:
            return route
        for other in sorted(adj[node]):
            if other not in seen:
                seen.add(other)
                queue.append((other, route + [other]))
    raise RuntimeError("Published challenge has no route")


def run_ffmpeg(*args):
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *map(str, args)],
                   check=True, timeout=120)


def capture(work):
    from playwright.sync_api import Error, sync_playwright, expect

    site = work / "site"
    stage_pages(site)
    manifest = json.loads((site / "play/manifest.json").read_text())
    entry = next(e for e in manifest["datasets"] if e["active"] and e["corpus"] == "arxiv")
    graph = json.loads((site / "play" / entry["file"]).read_text())
    challenge = next(c for c in graph["challenges"] if c["direction"] == "both" and c["minHops"] == 3)
    titles = {paper["id"]: paper["title"] for paper in graph["papers"]}
    route = shortest_route(graph, challenge)
    assert len(route) == 3

    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=site))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}/play/"
    scenes = []
    try:
        with sync_playwright() as pw:
            options = {}
            if os.environ.get("CHROMIUM_EXECUTABLE"):
                options["executable_path"] = os.environ["CHROMIUM_EXECUTABLE"]
            browser = pw.chromium.launch(**options)
            context = browser.new_context(viewport={"width": WIDTH, "height": HEIGHT}, device_scale_factor=1,
                                          color_scheme="light", reduced_motion="reduce")
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            # The capture can only use the isolated local site, even if a future
            # page introduces a remote request.
            page.route("**/*", lambda request: request.continue_() if request.request.url.startswith(url.removesuffix("play/")) else request.abort())
            page.goto(url)

            def shot(heading, caption, seconds, selector=None, *, top=False, ready=None):
                """Capture the exact visible state and optional control rectangle."""
                index = len(scenes)
                path = work / f"screen-{index:02}.png"

                def capture_attempt():
                    if ready:
                        ready()
                    bounds = None
                    if top:
                        page.evaluate("window.scrollTo(0,0)")
                    if selector:
                        # Re-resolve the locator after any transient detachment.
                        focus = page.locator(selector)
                        expect(focus).to_be_visible(timeout=CAPTURE_TIMEOUT_MS)
                        focus.scroll_into_view_if_needed(timeout=CAPTURE_TIMEOUT_MS)
                        rect = focus.bounding_box(timeout=CAPTURE_TIMEOUT_MS)
                        assert rect and rect["width"] > 0 and rect["height"] > 0
                        x = max(0, int(rect["x"]) - 4)
                        y = max(0, int(rect["y"]) - 4)
                        w = min(WIDTH - x - 1, int(rect["width"]) + 8)
                        h = min(HEIGHT - y - 1, int(rect["height"]) + 8)
                        assert w > 0 and h > 0
                        bounds = (x, y, w, h)
                    page.screenshot(path=str(path), animations="disabled", timeout=CAPTURE_TIMEOUT_MS)
                    return bounds

                bounds = retry_detached_capture(capture_attempt, Error)
                scenes.append((path, heading, caption, seconds, bounds))
                print(f"Captured scene {index+1}: {heading}", flush=True)

            expect(page.locator("#menu-play")).to_be_visible()
            shot("01  START HERE", "Select Local Play to choose your papers. How to Play opens guided practice.", 5, "#menu-play")
            page.locator("#menu-play").click()
            expect(page.locator("#dataset-select")).to_be_enabled()
            page.locator("#dataset-select").select_option(entry["id"])
            page.locator("#challenge-select").select_option(challenge["id"])
            page.locator("#duration-select").select_option("180")
            shot("02  CHOOSE A CHALLENGE", "Pick a collection, challenge and time limit. Advanced options are optional.", 5, "#challenge-select")
            shot("02  CHOOSE A CHALLENGE", "Select Review challenge. You have not started the timer yet.", 4, "#setup-next")
            page.locator("#setup-next").click()
            expect(page.locator("#target-title")).to_have_text(titles[challenge["target"]])
            expect(page.locator("#start-title")).to_have_text(titles[challenge["start"]])
            shot("03  REVIEW YOUR PAPERS", "Review both papers and the hint. Expand optional panels only if needed.", 5, top=True)
            shot("03  REVIEW YOUR PAPERS", "Select Play when ready. The countdown begins now.", 4, "#start-button")
            page.locator("#start-button").click()
            expect(page.locator("#race")).to_be_visible()
            expect(page.locator("#current-title")).to_have_text(titles[challenge["start"]])
            shot("04  FOLLOW THE CITATIONS", "Watch time, hops and the target. Browse only papers linked to the current one.", 6, top=True)

            for i, paper_id in enumerate(route):
                # Search for a real reachable title, never an injected graph or race.
                query = titles[paper_id]
                revision = int(page.locator("#links").get_attribute("data-render-revision"))
                searchable = page.locator("#filter").is_visible()
                if searchable:
                    page.locator("#filter").fill(query)
                # Wait for the application's explicit completion signal, not a
                # fixed delay or an assumed number of animation frames.
                def ready():
                    if searchable:
                        wait_for_citation_render(page, revision, query)
                    else:
                        expect(page.locator("#links [data-paper-id]")).to_have_count(1)

                link = f'[data-paper-id="{paper_id}"]'
                if i == 0:
                    shot("05  FOLLOW A LINK", "Select the only link or filter a longer list by title, author or year.", 6, link, ready=ready)
                elif i == 1:
                    shot("06  KEEP CONNECTING", "Each selection counts as one hop. Keep choosing useful citation links.", 5, link, ready=ready)
                else:
                    shot("07  REACH THE TARGET", "The destination is now reachable. Select it before your time runs out.", 5, link, ready=ready)
                # Mutating actions are not wrapped in the capture retry.
                page.locator(link).click()
                if i < len(route)-1:
                    expect(page.locator("#current-title")).to_have_text(titles[paper_id])
                    if i == 0:
                        page.locator("#race-graph-toggle").click()
                        expect(page.locator("#race-graph-panel")).to_be_visible()
                        shot("06  INSPECT THE ROUTE", "Open the route graph to see your journey and possible next links.", 5, "#race-graph")
                        page.locator("#graph-back").click()
            expect(page.locator("#results")).to_be_visible()
            expect(page.locator("#result-hops")).to_have_text(str(len(route)))
            shot("08  RACE COMPLETE", "Review elapsed time, hops and Race Cost. Lower cost is better.", 6, top=True)
            # A graph opened during the race stays open on the results screen.
            # Only toggle if needed; a second click would hide the desired graph.
            if not page.locator("#results-graph-panel").is_visible():
                page.locator("#results-graph-toggle").click()
            expect(page.locator("#results-graph-panel")).to_be_visible()
            shot("08  REVIEW YOUR ROUTE", "Inspect your completed citation graph and transition timeline.", 5, "#results-graph")
            page.locator("#main-menu-button").click()
            expect(page.locator("#menu")).to_be_visible()
            shot("09  PRACTICE AND IMPROVE", "Try How to play or Explore citation links to build your navigation skills.", 5, "#menu-explore")
            assert not errors, errors
            context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
    return scenes


def render(scenes, work, output):
    # Captions are outside the original viewport: no game controls are obscured.
    # Overlay only a border on the control being described, never fake game UI.
    frames = []
    for i, (src, title, caption, duration, bounds) in enumerate(scenes):
        head, body = work / "title.txt", work / "caption.txt"
        head.write_text(title, encoding="utf-8")
        body.write_text(caption, encoding="utf-8")
        # Work dir uses standard tempfile paths; relative text files avoid filter escaping.
        filters = [f"pad={WIDTH}:{HEIGHT+BAND}:0:0:color=0x172b27"]
        if bounds:
            x, y, w, h = bounds
            filters.append(f"drawbox=x={x}:y={y}:w={w}:h={h}:color=0xffcf78:t=5")
        filters.extend([
            f"drawbox=x=0:y={HEIGHT}:w=iw:h=4:color=0xffcf78:t=fill",
            f"drawtext=fontfile={BOLD}:textfile={head}:fontcolor=0xffcf78:fontsize=24:x=30:y={HEIGHT+15}",
            f"drawtext=fontfile={FONT}:textfile={body}:fontcolor=white:fontsize=24:x=30:y={HEIGHT+56}"
        ])
        frame = work / f"frame-{i:02}.png"
        run_ffmpeg("-i", src, "-vf", ",".join(filters), "-frames:v", 1, "-threads", 1, frame)
        frames.append((frame, duration))
    concat = work / "frames.txt"
    concat.write_text("".join(f"file '{frame}'\nduration {duration}\n" for frame, duration in frames)
                      + f"file '{frames[-1][0]}'\n", encoding="utf-8")
    mp4 = output / "walkthrough.mp4"
    run_ffmpeg("-f", "concat", "-safe", "0", "-i", concat, "-vf", "fps=12,format=yuv420p",
               "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "21", "-threads", "2",
               "-t", str(sum(duration for _, duration in frames)), "-movflags", "+faststart", mp4)
    # The inline README animation contains the same complete walkthrough, at a
    # reduced size/frame rate. A click opens the crisp, user-controlled MP4.
    gif = output / "walkthrough-preview.gif"
    run_ffmpeg("-i", mp4, "-filter_complex_threads", "1", "-filter_complex",
               "fps=1,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=3",
               "-loop", "0", gif)
    verify_media(output)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    if any(output.iterdir()):
        raise SystemExit("Choose an empty walkthrough output directory.")
    with tempfile.TemporaryDirectory(prefix="race-walkthrough-") as tmp:
        work = Path(tmp)
        render(capture(work), work, output)


if __name__ == "__main__":
    main()
