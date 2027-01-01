# Academic Citation · Research Race

Follow real citation links from a start paper to a target before time runs out. Play locally in the GitHub Pages Lite edition or race with other players in the VPS-hosted Online edition.

**[Play Research Race](https://naakt.github.io/citation-links/play/)** · **[Other game modes](https://naakt.github.io/citation-links/play/#other-game-modes)** · [Watch the walkthrough](https://naakt.github.io/citation-links/walkthrough.html)

[Find a topic, review the daily race or share three public challenges](https://naakt.github.io/citation-links/play/challenges.html). See the [group activity guide](docs/GAMEPLAY.md#find-a-race-or-make-a-set).

## Where to make a change

| Directory | Owner and contents |
| --- | --- |
| [shared/](shared/) | Both editions. Race rules, graph queries and rendering, common styles, and versioned public datasets and pace-comparison helpers. |
| [lite/](lite/) | GitHub Pages game. Browser entry points, local race history, saved timing ghosts, private bibliography, walkthrough and Pages landing page. |
| [online/](online/) | VPS game. HTTP server, guest identity, SQLite, multiplayer rooms, server-controlled rankings and Online UI. The public statistics snapshot lives in `online/dashboard/`. |
| [tools/lite/](tools/lite/) | Static-site assembly, public dataset validation and Lite tests. |
| [tools/catalog/](tools/catalog/) and [deploy/vps/](deploy/vps/) | Off-host preparation of the Online catalogue and VPS build, release and recovery tools. |

For a rule or visual change that affects both games, edit the shared source and run both editions’ tests. Preview Lite with the staged-site command below. The build assembles `lite/` and `shared/` at their published URLs, including `/play/`. Caddy serves that same static game alongside the Online service at `/online/`.

## Core game

The main menu opens at `/play/`. Choose **Local Play** for a browser race or **Online Play** to join the hosted game. Guided practice is under **How to Play**, and achievements are under **Scores and history**.

| Play option | What you do |
| --- | --- |
| **Quick Play** | Start a random five-minute Standard race in Classic list. |
| **Custom race** | Select a collection, challenge, time limit and optional rules. |
| **Guided practice** | Learn in four fictional hops, without scoring. The practice link in the Online guide opens the demo directly. |
| **[Explore citation links](https://naakt.github.io/citation-links/play/explore.html)** | Browse citation hubs, [individual papers](https://naakt.github.io/citation-links/play/paper.html) and [paths between papers](https://naakt.github.io/citation-links/play/between.html) without a timer. |

Reach the target in as few hops as possible. Completed races earn a score based on path efficiency, time, hints and optional predictions. Review the route in a research dossier, compare local scores and achievements, or use your own bibliography. See the [complete gameplay guide](docs/GAMEPLAY.md) for all rules, modifiers and features.

In **Online Play**, open **Solo Race** for ranked Quick Play or **Multiplayer Room** to create a private room. Share the invitation link so guests can join without typing a code.

## Other game modes

Open **Local Play**, then **Other game modes**, and select a card. **3D Library Mode** opens a separate untimed, unranked shelf hunt. Explore seven rooms, ask Mira, Theo or Sofia for clues, and retrieve connected papers until you reach the target. Press **J** for your research journal or **Esc** to pause, change libraries and adjust the stained-glass lighting. See the [Library Mode guide](tools/lite/library-mode/README.md) for controls, content, validation and static hosting.

The five timed views share race rules, themes and results. Choose a challenge before starting.

| Mode | Navigation |
| --- | --- |
| **Fog Atlas** | Explore a 3×3 compass of named citation tiles. Travel to reveal the next neighborhood; previous unexplored exits return to fog. |
| **Subway Transit** | Follow reference and citing-paper lines; see your previous stops. |
| **Branching Tree** | Inspect possible next branches without committing a hop. |
| **Retro TUI Dungeon** | Explore terminal-style rooms and marked return doors. |
| **Knowledge Graph** | Choose labeled paper nodes and retain a visible trail of visits. |

Change **Citation view** in race review or during play, except Fog Atlas is chosen and locked before the race. Its gallery entry defaults the final-paper hint off; title search and cursor ghosts are unavailable. Quick Play and new Custom races start in Classic list. The view selection is tab-local; guided practice and cursor ghosts use Classic list. Fog Atlas hides information and Branching Tree provides extra inspection; both use the same local scoring rules (scores are not evidence of equivalent assistance).

On the VPS, open **Scores & settings → Explore papers and citations** for the active edition’s untimed explorer. In the explorer, select a node or paper title to follow its connections.

With automatic saving enabled, reloading the same tab resumes a local race with its original deadline. The temporary checkpoint contains paper IDs and move timings and stays in the tab’s session storage. Guided tutorials, active cursor recordings and runs beyond the 1,024-hop replay limit use the browser’s leave warning instead.

## Local play and validation

Requires Python 3 and a current browser; CI uses Node.js 24. No npm dependencies, accounts, API keys, or backend are needed.

```bash
git clone https://github.com/naakt/citation-links.git
cd citation-links
git switch main
git pull --ff-only
python3 tools/lite/validate_pages.py
node --test tools/lite/tests/core.test.mjs
python3 tools/lite/library-mode/build_catalog.py
node tools/lite/library-mode/verify-content.mjs
node --test tools/lite/library-mode/tests/*.test.mjs
python3 -m unittest discover -s tools/lite/tests -p 'test_*.py'
for file in lite/play/*.mjs lite/play/library-mode/*.mjs shared/play/*.mjs online/dashboard/dashboard.js; do node --check "$file" || exit 1; done
```

Browser QA (required in Pages CI):

```bash
python3 -m venv .lite-test-env
.lite-test-env/bin/python -m pip install -r tools/lite/tests/requirements-browser.txt
.lite-test-env/bin/python -m pip check
.lite-test-env/bin/python -m playwright install chromium
.lite-test-env/bin/python tools/lite/tests/browser_smoke.py
.lite-test-env/bin/python tools/lite/library-mode/tests/browser_smoke.py
```

Serve the staged Pages artifact from a fresh output directory:

```bash
python3 tools/lite/validate_pages.py --pages-output .test-run/pages
python3 -m http.server 8085 --bind 127.0.0.1 --directory .test-run/pages
```

Open [localhost:8085/play/](http://localhost:8085/play/). Use localhost or HTTPS for dataset verification; do not open the HTML directly via `file://`.

## Documentation and deployment

- [Full gameplay guide](docs/GAMEPLAY.md) — tutorial, scoring, rules, modifiers, ghosts, data and privacy.
- [Lite architecture, dataset provenance, deployment and rollback](docs/LITE.md) · [Bibliography audit](docs/BIBLIOGRAPHY_AUDIT.md) · [Exploration](docs/EXPLORATION.md).
- [Online refactor priorities](docs/REFACTOR_PRIORITIES.md) · [Performance QA](docs/PERFORMANCE_QA.md) · [Mobile requirements](docs/MOBILE_REQUIREMENTS.md) · [Security checklist](docs/SECURITY_OWNER_CHECKLIST.md).
- [Changelog](CHANGELOG.md) · [Contributor instructions](AGENTS.md) · [Repository style guide](docs/STYLE_GUIDE.md) · [Debian 13 VPS deployment](deploy/vps/README.md).

GitHub Pages deploys from `main` via [GitHub Actions](https://github.com/naakt/citation-links/actions). Confirm validation and deployment succeed on the intended commit. Settings offers local data export/deletion; private bibliographies and race records remain in the browser. Never publish private datasets, credentials or VPS data.

### VPS edition (review branch)

The optional anonymous, server-verified edition lives at `/online/` on the same origin; `/play/` continues to run the latest Lite with no network calls to online APIs. See [VPS rollout and parity plan](docs/VPS_ROLLOUT.md), [online architecture](online/README.md) and the [deployment runbook](deploy/vps/README.md). For the initial rollout use [direct public HTTPS hosting](deploy/vps/PUBLIC_HOSTING.md); Cloudflare is optional after successful launch. Do not build on the 1 GB production host. Load a reviewed prebuilt image, preserve database and TLS volumes, and verify in a staging environment before any public rollout.

## Full VPS catalogue (offline preparation)

See [OpenAlex/OpenCitations ingestion](docs/CATALOG_INGESTION.md). Keep bulk data and intermediate exports off the VPS and outside Git; Lite remains unchanged. The [proposed 123,990-paper Online catalogue](docs/CATALOG_SQLITE.md#january-2027-openalex-candidate) keeps 991,607 citations on disk and makes 35,000 playable in a single edition.

The VPS online menu also offers a separate, authenticated active-edition citation explorer (hubs, individual incoming/outgoing links, shortest paths and one-hop neighbors). It uses the active race edition, not the entire private catalogue; the Pages explorer remains independent.

[Production readiness and engineering handoff](docs/PRODUCTION_READINESS.md) — Debian 13, 1 vCPU, 1 GiB RAM, 25 GB system SSD and 20 GB attached SSD.
