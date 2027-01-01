# 3D Library Mode

Choose **Local Play → Other game modes → 3D Library Mode** in Lite. This separate, unranked game follows the public arXiv graph. It has no timer, scores, account or stored progress. All controls and data live in [the runtime directory](../../../lite/play/library-mode/). See [art direction](ART-DIRECTION.md) for the original characters and bindings.

## Run locally and deploy

From the repository root, stage a fresh directory.

```sh
python3 tools/lite/validate_pages.py --pages-output .test-run/pages
python3 -m http.server 8085 --bind 127.0.0.1 --directory .test-run/pages
```

Open [Other game modes](http://localhost:8085/play/#other-game-modes). The existing Pages build stages this same tree. Serve it over HTTPS or localhost with JavaScript MIME types for `.mjs`, retaining the relative `play/library-mode/` URLs. WebGL and Web Crypto are required. The menu loads no character models or game data until you enter. Hosting and validation follow [Lite deployment](../../../docs/LITE.md).

## Play

- Walk with **WASD** or the arrow keys. Drag to look or turn with **Q** and **R**. On touchscreens, drag on the left to walk and on the right to look. A tap on either side selects a book or scholar. Press **E** twice beside the selected book to inspect and retrieve it. Retrieve the starting paper at zero hops, then choose a legal connection and locate its book to advance one hop. Only a dead end allows retracing the latest unresolved hop. Returning requires retrieval and costs one hop.
- Face a nearby scholar and choose **Ask for a clue**, press **E** or tap the scholar. Names appear during conversation. Mira gives a shelf row, Theo the call number and Sofia a year or row. Their hints point to the selected book. Hints leave your route and hop count intact.
- The book icon or **J** opens the journal with your target, citations, trail and **Walk route**. Press **M** for the floor plan. The cyan line leads to the selected stack, amber records your trail and violet identifies the target. Turning off **Route** hides the guide.
- Press **Esc** to dismiss the active page or clue. In the stacks, **Esc** or the pause icon opens the pause menu. Switch camera, graphics and effects under **View & lighting**. Open **Libraries & challenges** to choose a room or collection.
- **New challenge** changes the paper locations. The filter searches title, author or year. The Dewey-inspired stack codes are fictional. Decorative books can fall without affecting retrieval or the graph.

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

The environments are stylized original procedural interpretations, not exact architectural models or photoreal scans. Gallery structures are scenic; gameplay is on the navigable ground floor. Each level includes three roaming NPCs, individually inspectable spines, warm architectural lighting, and optional player lantern. Mira, Theo and Sofia wear oxblood, indigo and moss green. Their rounded 3D models blink, sway, move their robes as they walk and turn to give a hint. Reduced motion keeps the walking cycle and suppresses idle movement and nodding. The inspectable books feature 48 procedural leather/tooling combinations and title-specific cover art. See [The scholar’s collection: art direction](ART-DIRECTION.md) for historical English library and literary references, asset authorship, and implementation details.

## Catalogue and privacy

`catalog.json` is a compact, exact projection of the repo's reviewed public arXiv collection, `shared/play/datasets/arxiv-2d6e219db979a52684123227.json`. It includes 121 public bibliographic records (ID, title, year and public author display), 155 directed verified edges and 500 challenges with their rule and shortest-hop count. No excerpts, manuscript content, private bibliography, account records, or identifiers other than public academic/challenge IDs enter the scene. The graph is a curated sample, not the complete literature graph. Non-assigned spines are clearly labeled historical literary references or invented archival titles, never additional graph papers. Full evidence and scope: [bibliography audit](../../../docs/BIBLIOGRAPHY_AUDIT.md) and [Lite data notes](../../../docs/LITE.md).

Pinned source SHA-256: `2d6e219db979a52684123227f74703543c6ccd605e0bb8ac1f0cb480b52890ca`.

Compact SHA-256: `ff62801dbefe0f0d751f76fdb7476fd7509eb9508c0f4409f9bfd611c257bc3b`. The 38,538-byte UTF-8 catalogue is 60% smaller than the original 97,233-byte snapshot. Loading is time- and size-bounded, digest verified, and the selected graph is indexed once per collection. CI verifies all shortest paths; the browser verifies the selected challenge independently before gameplay. There is no browser tracking, external fetch or persisted score; all session progress is in memory.

Reproduce or check the exact projection with the checked-in source (do not substitute arbitrary private datasets):

```sh
python3 tools/lite/library-mode/build_catalog.py
python3 tools/lite/library-mode/build_catalog.py --write
```

## Extending levels and collections

The browser reads `content-manifest.json` (schema 1), then the hash-pinned `levels.json` descriptor and only the selected catalogue. All paths are same-origin local JSON files. The manifest is trusted repository content; its size, entry schema, file lengths, hashes and paths are validated before use. Unselected catalogues do not download.

**Add a library:** copy a descriptor in `levels.json`, assign a unique short lowercase `key`, set the name, inspiration, dimensions, shelf height, palette, architectural style, spawn, rack/table coordinates and default view. Existing supported styles are iron, vault, gothic, classical, brick, double and baroque. Update the level entry's exact UTF-8 byte length and SHA-256 in `content-manifest.json` (e.g. `wc -c lite/play/library-mode/levels.json` and `sha256sum lite/play/library-mode/levels.json`). No changes to the engine, renderer, or menu are required; CI checks each room's navigable shelf capacity. Shelf leather materials are shared across levels; the level palette remains available for other furnishings. Descriptor limits: 32 levels; room size 12–48 m per axis; up to 24 racks, 12 tables, bounded total shelf length and 24 MiB static mesh.

**Add a public academic catalogue:** obtain and separately audit a Lite-format public source including papers, directed edges, and challenge endpoints/rules/shortest paths. Use the reviewed source hash; the importer does not fetch files or grant publication rights.

```sh
python3 tools/lite/library-mode/build_catalog.py --source /path/to/reviewed-public.json \
  --source-id new-public-collection --source-sha256 "$REVIEWED_SHA256" \
  --name "New public collection"
node tools/lite/library-mode/verify-content.mjs
```

The importer projects the same allowlisted columns, checks all challenges using the JS engine before writing, creates `content/<source-id>.json`, and registers its byte length and hash in the manifest. Add the exact new public pack path to `LITE_FILES` in `tools/lite/validate_pages.py`. Review the resulting diff and add bibliography evidence before committing. Multiple registered collections enable the Collection selector automatically. Preserve the starter snapshot and never include private bibliographies, excerpts or credentials. Bounds per pack: 8 MiB UTF-8, 10,000 papers, 100,000 directed edges, 5,000 challenges; 16 packs total. Split larger reviewed corpora into separate bounded packs. A full catalogue is not a full literature database.

When a collection fits a level's reachable shelves, every paper is placed as before. Larger collections allocate the selected paper and target immediately, preload up to 24 available legal citations after retrieval, and assign further connected papers on selection. Once shelf slots are exhausted, the least-recently-used unpinned placement is recycled (current, target and active selection protected); previously visited IDs, hops, and recent trail history are independent of physical placement. Revisiting an evicted paper gives it a new accessible book. Existing starters retain all placements. Reachable capacities of the original rooms are 316–812, depending on architecture. Recent physical routes, graph distance cache (12 rows), and return history (2,048 papers) are bounded.

## Stained glass and time of day

The clock under **View & lighting** starts at 08:30. Day cycle simulates one hour every 30 seconds of active play. Local time uses the device clock. The slider changes the mode to Fixed time. Reduced motion starts at a fixed hour and stops dust drift. Clock changes affect only presentation.

`daylight.mjs` places windows between existing piers and computes a stylized east-to-west sun path with sunrise at 06:00, sunset at 18:00 and cooler moonlight overnight. The model uses no dates, geographic location or network service. `glass.mjs` paints one shared rose and lancet texture. `shafts.mjs` samples the openings and stops rays at the first shelf, column, tabletop, wall or floor. Depth-tested strips approximate single scattering through the air. Soft kernels blend the samples, with a second layer of individual motes and a glass projection on exposed floor cells. Thin details such as mullions and railings have approximate shadows. The simulation does not cast moving character shadows.

The light field reuses typed arrays, updates at most six times per second of active play during a normal cycle and remains cached for fixed lighting and camera motion. Low, Balanced and High sample 5×10, 8×16 and 11×22 points per lit opening. The benchmark reports CPU buffer sizes and median rebuild time separately from static geometry.

## Graphics and hardware compatibility

**Dust** toggles both the shaft grains and the ambient point draw. The ambient layer uses a shared 63 KiB seed buffer. Low, Balanced and High draw up to 480, 1,280 and 2,304 ambient motes respectively. The lantern and spines share the same light falloff. Pendant placement comes from the room and jewel light follows each scholar. Reduced motion freezes drift, glints and lantern flicker. The browser test checks pixel brightness, motion and restored depth writes.

| Preset | Geometry detail | Render target cap | Pixel budget | Max DPR |
| --- | --- | ---: | ---: | ---: |
| Low | Individual leather-coloured spines; full cover inspector; simpler NPC meshes | 30 FPS | 450,000 | 1.0 |
| Balanced | One spine band, medium NPC detail nearby | 60 FPS | 1,000,000 | 1.3 |
| High | Full spine ornament, highest NPC detail within 7 m | 60 FPS | 2,200,000 | 1.75 |

Auto selects Low for coarse-pointer devices or reported memory/CPU counts of 4 or fewer, otherwise Balanced. These hints stay local and are optional. Change quality at any time without losing a journey. Resolution adapts within each budget and the GPU's reported viewport/renderbuffer limit. The graphics context requests native multisample anti-aliasing (MSAA) with the default GPU power preference. When the driver declines MSAA or sustained frame times exceed the preset budget, render the room once into a single-sample target. One edge-aware pass smooths high-contrast contours. The game keeps this lighter path for the rest of the session, reuses the target until resize and releases it on disposal. If allocation fails the scene draws directly. Both paths use mipmaps for distant detail. The pause menu reports the active path. Adaptive scaling applies after the pixel cap, including on high-DPI screens. The FPS figures are targets and actual frame times depend on the device. Context loss pauses play and attempts to regenerate GPU data on restoration rather than reloading the session. A WebGL-disabled browser displays a clear error; there is no 2D gameplay fallback.

A cancellable module worker generates geometry and collision/navigation data, then transfers typed buffers and only the pickable/collision scene objects. Only one level remains resident; reusing the same level reuses navigation and geometry; changing graphics transfers only a replacement mesh. Browsers without module-worker support fall back to synchronous generation after yielding. The worker imports the CPU mesh builder directly. WebGL rendering, shader programs and GPU uploads stay on the main thread. Balanced/High use a single shared 512×512 procedural spine atlas with mipmaps and an immutable UV batch; Low allocates neither. NPCs use cached indexed geometry with smooth shading. Each frame updates a small set of joint transforms. Models use simpler curves beyond 7 m on High and the lowest detail beyond 14 m on all profiles. The browser test renders and animates each of the nine staff meshes across the three profiles. The engine retains 120 Hz fixed-step simulation, while rendering is capped separately and hidden tabs and open pages stop the animation loop. The floor plan draws on demand. A change to view or lighting while paused requests one preview frame. Cached marker mesh, reduced distant-NPC drawing, rack-level picking, analytic segment/obstacle intersection and reused navigation buffers reduce per-frame work.

## Validate

```sh
python3 tools/lite/library-mode/build_catalog.py
for module in lite/play/library-mode/*.mjs tools/lite/library-mode/*.mjs; do node --check "$module"; done
node tools/lite/library-mode/verify-content.mjs
node --test tools/lite/library-mode/tests/*.test.mjs
node tools/lite/library-mode/benchmark.mjs
python3 -m venv .library-test-env
.library-test-env/bin/python -m pip install -r tools/lite/tests/requirements-browser.txt
.library-test-env/bin/python -m playwright install chromium
.library-test-env/bin/python tools/lite/library-mode/tests/browser_smoke.py
```

The browser smoke test stages the site below a project prefix, enters through the Lite menu, checks that pausing stops WebGL draws, compares synchronized 480×270 frame timings without smoothing, with native smoothing and with the adaptive filter, verifies touch movement, hints and retrieval, and exercises the camera, quality settings and collection switching. The graph test compares every paper and both traversal rules with `shared/play/core.mjs`. The benchmark reports CPU times and buffer sizes, which vary by device.
