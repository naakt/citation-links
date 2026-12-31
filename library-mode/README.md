# Research Race · Library Mode

A self-contained **unranked 3D citation adventure**, separate from the published Research Race Lite game. Retrieve the starting paper from a physical shelf, choose a genuine connected citation, find and retrieve its book, and repeat until the destination is reached. Selection alone does not advance the graph or count a hop. Wrong books and NPCs can be inspected without advancing; directed dead ends can be retraced physically, with each return counted as a hop.

## Run locally or host independently

From the repository root:

```sh
python3 -m http.server 8765 --bind 127.0.0.1 --directory library-mode
```

Open <http://127.0.0.1:8765/> in a WebGL-enabled browser. Serve this folder as its own static site over HTTPS in production; preserve its relative paths and JavaScript MIME types. Do not open the HTML via `file://`, because the same-origin catalogue and Web Crypto integrity check need a secure context. No build, external CDN, account, API key, database, or network service is required. This folder is intentionally **not in the existing Lite Pages publication allowlist**. The production dashboard, game logic, scoring, deployment and datasets are unchanged. No production URL is implied.

### Play

- **WASD / arrow keys** or hold the movement buttons; drag/touch the view to look; turn buttons are also available.
- Select **First person** or **Third person** at any time. The camera follows smoothly, and movement respects shelves, furniture and walls.
- Click any spine or approach and press **E** to inspect; select/retrieve the desired book within reach. Use **Walk route** for assisted navigation or turn **Route** off to explore unaided. The map is a navigation aid, not another camera mode.
- Follow cyan for the selected route; amber marks previously retrieved books and recent travelled paths, violet identifies the final paper. A nearby roaming librarian can give a stack/wing/row clue. Each request counts as a hint.
- **New challenge** randomizes the paper locations and selects another audited challenge. All 121 catalogue papers receive distinct accessible locations on each run; use the filter and eight-item pages rather than loading or searching every physical book. Shelf codes (e.g. `006.01`) are Dewey-inspired fictional gameplay classifications, not official cataloguing.
- Toggle the lantern and ambient falling decorative books. Falling books do not block aisles, change the citation graph, or remove academic papers. Reduced-motion preferences suppress head bob and default falling books off.

### Seven original interiors

| Level | Inspiration | Layout character | Nominal shelf height |
| --- | --- | --- | ---: |
| Firestone Stacks | Princeton University | Narrow collegiate stack aisles | 4.9 m |
| Butler Reading Room | Columbia University | Neoclassical perimeter stacks and reading tables | 5.45 m |
| Fisher Arts Library | University of Pennsylvania | Warm brick, transverse wings | 5.1 m |
| Sainte-Geneviève Hall | Paris | Twin iron naves, long tables | 4.9 m |
| Strahov Scholars’ Hall | Prague | Baroque vault, central aisle | 6.05 m |
| A. D. White Library | Cornell University | Cast-iron galleries, stacks | 4.65 m |
| The Long Room | Trinity College Dublin | Oak alcoves and barrel vault | 5.7 m |

The environments are stylized original procedural interpretations, not exact architectural models or photoreal scans. Gallery structures are scenic; gameplay is on the navigable ground floor. Each level includes three roaming NPCs, individually inspectable spines, warm architectural lighting, and optional player lantern.

## Catalogue and privacy

`catalog.json` is a compact, exact projection of the repo's reviewed public arXiv collection, `public-dashboard/play/datasets/arxiv-2d6e219db979a52684123227.json`. It includes 121 public bibliographic records (ID, title, year and public author display), 155 directed verified edges and 500 challenges with their rule and shortest-hop count. No excerpts, manuscript content, private bibliography, account records, or identifiers other than public academic/challenge IDs enter the scene. The graph is a curated sample, not the complete literature graph. All other spine titles are fictional. Full evidence and scope: [bibliography audit](../docs/BIBLIOGRAPHY_AUDIT.md) and [Lite data notes](../docs/LITE.md).

Pinned source SHA-256: `2d6e219db979a52684123227f74703543c6ccd605e0bb8ac1f0cb480b52890ca`.

Compact SHA-256: `ff62801dbefe0f0d751f76fdb7476fd7509eb9508c0f4409f9bfd611c257bc3b`. The 38,538-byte UTF-8 catalogue is 60% smaller than the original 97,233-byte snapshot. Loading is time- and size-bounded, digest verified, and the graph is validated and indexed once per tab. There is no browser tracking, external fetch or persisted score; all session progress is in memory.

Reproduce or check the exact projection with the checked-in source (do not substitute arbitrary private datasets):

```sh
python3 library-mode/build_catalog.py
python3 library-mode/build_catalog.py --write
```

To update the audited dataset, review the new public snapshot and both checksums, adjust the source and catalogue pins in `build_catalog.py` / `app.mjs`, and rerun validation. Do not bypass hash or shareability checks.

## Five development and QA passes

| Pass | Inspected | Result / changes |
| --- | --- | --- |
| 1 — Core journey | Citation choices, start retrieval, nearby consecutive papers, dead ends | Require physical retrieval, show legal choices only, support immediate close-by retrieval and physically retracing directed detours; preserve hop/trail accounting. |
| 2 — Catalogue and loading | All 500 shortest paths, source digest, placement, scene reuse | 38.5 KB single-file projection; pre-indexed directed/bidirectional adjacency, filter and pagination, one active scene; same-level challenge restart reuses the geometry/GPU mesh. |
| 3 — Movement | Collision, frame-rate stability, both perspectives, path navigation | Fixed 120 Hz simulation, exponential acceleration/deceleration and camera easing, obstacle-aware route smoothing, buffered static geometry, bounded recent route history. |
| 4 — Difficulty and ambience | Repeated randomized clear placements, NPC routes and hints, book physics | 121 unique real papers among 2,814–4,028 spines; stack classifications, three NPCs, two concurrent falling decorative books maximum, dynamic lantern and ambient illumination, toggles. |
| 5 — Visual and interaction | Seven GPU-rendered scenes, signs, tracking, UI layout and responsive controls | Visually inspected actual renderer geometry with a native software GLES2 shader/mesh render of all seven levels; adjusted sign orientation and camera path; created browser smoke coverage of keyboard movement, retrieval, selection, camera, toggles, all levels, touch layout and reduced-motion behavior. |

Local engine test: **15 passed** including every level's full shortest-path journey, 21 varied seeded/directed journeys, all 500 catalogue challenges, collision, picking and effect limits. Native GLES2 rendering compiled/drew each scene without GL errors. Local descriptive Node benchmark (not GPU frame rates): 14–70 ms level geometry, 132–356 ms static mesh creation, 5–16 ms placement, 3.67–4.88 MiB static vertex buffers per level. Timings vary with hardware; no frame-rate or phone performance claims are made. Adaptive render resolution reduces pixel load on slower devices, and hidden tabs stop rendering. Actual Chromium browser QA is supplied separately and must pass on a machine with Chromium; the development environment had no Chromium executable.

## Validate

```sh
python3 library-mode/build_catalog.py
for module in library-mode/*.mjs; do node --check "$module"; done
node --test library-mode/tests/engine.test.mjs
python3 -m venv .library-test-env
.library-test-env/bin/python -m pip install -r tools/lite/tests/requirements-browser.txt
.library-test-env/bin/python -m playwright install chromium
.library-test-env/bin/python library-mode/tests/browser_smoke.py
```

The dedicated browser test uses a fresh loopback server and Chromium software WebGL. It neither depends on nor deploys the Lite site. No external assets or recordings are checked in.
