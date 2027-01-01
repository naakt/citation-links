# Research Race Lite · complete gameplay and deployment guide

A static, browser-based academic citation racing game for GitHub Pages. Navigate from a starting paper to a target by following citation links before time runs out.

**Play:** [Research Race Lite](https://naakt.github.io/citation-links/play/) · **Explore:** [Citation hubs](https://naakt.github.io/citation-links/play/explore.html) · [Paper connections](https://naakt.github.io/citation-links/play/paper.html) · [Between papers](https://naakt.github.io/citation-links/play/between.html).

## Watch the game walkthrough

[![Visual walkthrough: choose a challenge, follow citations, and review the result. Click to watch the full MP4.](https://naakt.github.io/citation-links/walkthrough-preview.gif)](https://naakt.github.io/citation-links/walkthrough.html)

**[Watch the captioned walkthrough →](https://naakt.github.io/citation-links/walkthrough.html)** · [Open the MP4](https://naakt.github.io/citation-links/walkthrough.mp4). The animation above shows a real three-hop race; open the player to pause, seek or watch full-size. No sound is needed.

## How to play

The goal is to reach the destination paper by following genuine citation links before the timer expires. The shortest route is the minimum number of hops in the selected dataset, not a limit on how many moves you can make.

| Choose | What happens |
| --- | --- |
| **New here? Try guided practice** | Follow four highlighted hops with fictional papers. Select **Play** when ready. Practice is unscored. |
| **Quick Play · 5 min** | Start the timer immediately on a random public challenge with standard rules and the final-paper hint on. |
| **Custom race** | Choose a challenge, rules and a time limit. Review your challenge before starting. |
| **Explore citation links** | Browse connected papers and paths without a timer. |

### Choose your layout

Open **Settings → Appearance → Game layout**. **Automatic** follows your screen size and orientation. Choose **Mobile** for a single column, a pinned destination and a **See choices** shortcut, or **Desktop** for the standard layout. Narrow screens still wrap controls. Your choice stays in this browser when local saving is available.

### Alternative citation views

Open **Other game modes** from the main menu to choose one of five illustrated timed race cards. The card opens race setup without starting the timer. You can also change **Citation view** in Custom race review or during play, except Fog Atlas must be selected before the timer starts and remains locked until the race ends. Classic list remains the default for Quick Play and a new Custom race. **Fog Atlas** places the current paper and its legal-link count in the center of a Minesweeper-inspired 3×3 compass. Up to eight surrounding tiles show the titles and citation relations of legal next papers; empty cells are fogged and cannot be selected. Tap or click a tile, use arrow keys when the compass is focused, or select diagonals with Tab/Enter or the number pad. Committing a hop replaces the entire neighborhood, so the onward citations of unvisited papers are hidden until you travel. Visited choices stay marked, and a legal previous paper is pinned in the opposite direction on every page. For more than eight legal choices, page through additional tiles without taking a hop. The live route graph contains only visited papers and the displayed local choices; title search and cursor recording/replay are disabled. The gallery defaults the final-paper highlight off (titles of immediate choices remain visible). Compass directions are local to the current paper, not permanent geography. Fog is a visual exploration constraint, not hidden information at the server: the public snapshot and shared scoring still exist. The selection is tab-local and not encoded in challenge links; guided practice and cursor-ghost recording/playback keep Classic list. Fog Atlas does not accept a switch to another view during its race.

- **Subway Transit** — Builds a chronological train line of your actual travelled stops and distinguishes references (papers this article cites), citing papers (papers that cite it) and mutual citations. Visited stations remain marked.

- **Branching Tree** — Inspect a one-hop candidate without committing, with a centered travel button and muted alternatives. Previews disclose at most six legal prospective next links; they are disabled in Blind Navigation, Hardcore and when link assistance would affect the preview, including immediately before automatic rescue becomes active. The timer continues and scores are not reclassified; the preview provides extra information compared with Classic list.

- **Retro TUI Dungeon** — Uses a top-down terminal-style room and arrow-key exits, with the previous legal matching citation pinned as a marked entrance door on each page. Large citation neighborhoods are searchable and paginated; unavailable return links stay informational.

- **Knowledge Graph** — Displays clickable labelled nodes around the current paper and a persistent recent travelled path. Revisited nodes are marked; repeated trips and backtracks remain in history. Pages make high-degree papers manageable without bypassing legal choices.

On narrow panels, dungeon exits use a roomy two-column layout; branch inspection puts the selected paper and preview before muted siblings; the knowledge graph uses stacked connected nodes. Recent trail summaries disclose earlier stops on request and page controls appear above the choices.

### 3D Library Mode

Choose **Local Play → Other game modes → 3D Library Mode**. This untimed hunt uses the public arXiv collection and has no leaderboard. Walk with **WASD** or the arrow keys. Drag to look around, or turn with **Q** and **R**. On a touchscreen, drag on the left to walk or on the right to look. Tap a book to inspect it.

The book icon or **J** opens your research journal. **M** opens the floor plan. Use the pause icon or **Esc** to pause. **View & lighting** holds the first- and third-person cameras, graphics, route, lantern, dust, falling books and time settings. **Libraries & challenges** lets you change rooms or start over. **Esc** also closes an open page or clue.

**Day cycle** starts at 08:30 and completes a full day in 12 minutes of play. Morning light comes from the east and evening light from the west. Select **Local time** to follow your device clock. Drag the time slider or focus it and use the arrow keys to switch to **Fixed time**. The clock setting carries across rooms and leaves the paper trail intact. Reduced motion starts at fixed 08:30 and keeps the dust still.

1. Follow the cyan trail or choose **Walk route** in the journal. At the shelf, press **E** to inspect the starting book and **E** again to retrieve it. The start costs zero hops.
2. Select a connected paper. The rules show whether you can follow only references or also citing papers. Face a nearby scholar and press **E** or tap them to ask for a clue. Mira knows the row, Theo the call number and Sofia the year.
3. Retrieve the selected book to add a hop. Amber marks your trail and violet marks the target. When no route remains, **Retrace to previous paper** lets you walk back along your last hop. That return also counts.
4. Reach the target to finish. Changing rooms, starting a new challenge or leaving the page ends the current hunt.

### Find a race or make a set

Under **Local Play**, choose **Find a topic or share a set of three public races**. Search words across both titles. Filter by travel direction and how many links the first paper offers. A short race can still have a long list later.

For a group, choose **Add to set** on three different challenges. You can change filters between picks. Copy the set link and send it to the group. Each race opens in a new tab for review before the timer starts. After playing, open **Reveal one shortest route** to discuss the citations. The URL contains the public snapshot and three challenge IDs. It carries no participant names, answers, scores or private papers.

To compare daily results, open **Review today’s race**. Use the same Standard rules, five-minute timer and final-paper hint. Finish without predictions, extra assistance or ghosts to see **Copy daily result without the route**. The UTC date is the day the race started. The message includes the local score, time, hops and a pinned link. Results are self-reported. No leaderboard submission is made.

### Learn with the guided tutorial

1. Select **New here? Try guided practice**. You can also start the tutorial from **How to play** or race setup. A Santa-hat marker highlights each control.
2. Review the two papers, then select **Play** to start the timer. Your current paper is **Demo: Bee Navigation**.
3. Type *Navigation Algorithms* into **Filter these choices**, or select its outlined card directly. Each selection is one hop, even if you revisit a paper.
4. Choose **Demo: Neural Networks**, then **Demo: Attention Mechanisms** (search for *attention* if desired). Finally, select **Demo: Transformer Architectures** to reach the destination.
5. Select **Review my route**. The report shows four hops, elapsed and per-hop timings, a practice score, the reading list and optional graphical route. Use **New challenge** to return to where you started. You can also exit during practice.

The fictional tutorial is assisted, disables paid link hints, rescue and hop predictions, and never modifies ranked local results.

### Set up a custom race

On phones, tap Destination to read the full title and tap again to collapse it. The timer keeps running. Each choice describes how it connects to the current paper.

1. Select **Custom race**. Choose the active academic collection, fictional practice, or a playable personal bibliography if you have created one. Select a specific challenge, **Daily challenge** (same UTC-day challenge for that snapshot), or **Shuffle**. Choose a 3-, 5-, 10- or 15-minute time limit (five minutes by default). For modifiers or a maximum shuffle hop count, expand **Advanced options**; the standard rules are ready to play. Expand **About this collection** for dataset details. Select **Review challenge**.
2. Read the full **Start** and **Destination** titles below the challenge picker. On review, open **Authors and years** for details. **Settings & rules** lists the time limit, shortest route, citation direction and any restrictions. Choose the final-paper hint if desired, then select **Play**. Optional **Hop prediction**, **Personal ghost**, and **Scoring & sharing** panels are collapsed by default; expand only what you need. Use **Change challenge** to return to the catalogue. Open **Scores and history** for saved results. Copying a challenge link or navigating settings never starts a race.
3. Look at the current paper and destination. The citation list contains only reachable papers: **Cited by the current paper** follows a reference. **Cites the current paper** follows a link in reverse. The challenge determines which directions you can use. Search by title, author or year and choose any legal citation. The search filters adjacent links, not the entire catalogue. Clear a filter if it hides your desired option.
4. Open **Paper details** for authors and available excerpts, or **Hop history** for earlier moves. Use **Show route graph** to view your journey: solid arrows show actual travel (including cycles), dashed arrows are available next hops. On mobile the entire graph initially fits; tap or use +/− to zoom and **Fit** to reset. If a directed detour becomes unreachable, select **Back to previous paper** to retrace one step; the dead end and return remain in the route graph and transition timeline. Each return counts as a hop, and the timer continues. Restart is still available if you want to abandon the current route. Paid assistance can narrow links but increases Race Cost.
5. Reach the target before expiry to obtain a scored result. Review your score, route, transition timings, graph and reading list. **Race this challenge again** restarts with a fresh timer; **New challenge** returns to setup. Timeouts and quits are not scored. Copy a result or open **Scoring & sharing → Copy challenge link** on review to race independently with friends.

**On a phone**, tap **See choices** to jump to the first available paper without selecting it. The timer continues. Scroll back to review your current paper.

**Settings** changes the Reading Room, After Hours or System appearance. The active academic collection contains 121 papers, 155 independently audited citation links and 500 solvable challenges across two to four hops. The original academic snapshot remains available through its pinned URLs. Shared links open the exact setup without starting the race. Practice is separate and unranked. Scores are browser-local and unverified, not suitable for prizes. The clipboard fallback is cleared when closed or when navigating away; successful clipboard copies remain in your system clipboard. Lite has no live multiplayer, accounts, API or backend.

### Optional hop prediction

On mobile, **Follow the only link** skips the filter when there is just one legal option. Selecting the paper still counts as a hop. Clear filter restores the current paper’s choices without taking a hop. Link hints apply to the entire list, so clear the search before using a hint. Each use adds 50 to Race Cost.

On the review screen, expand **Hop prediction**. Before pressing Play, predict the **total citation hops in the current race**, not retries. Leave the field blank for an unpredicted race. Allowed guesses run from the verified shortest route S to 2 × S; a four-hop challenge accepts 4–8, never 99. Actual navigation is not capped. Each selection, including repeats, counts as a hop.

On successful completion:

| Prediction | Score adjustment (higher wins) |
|---|---:|
| Exact | +25, limited to the available base cost |
| Actual hops fewer or greater than guessed | −25 per hop of absolute error, capped at −150 |
| No prediction | 0 |

For a four-hop optimum and 90-second finish with a 120-point base cost, finishing in four hops with a prediction of 4 earns 905 points. Predicting 6 earns 830. A long exact guess cannot earn more credit than a short exact guess. Quits and timeouts are unscored. Predictions lock at Play, are not included in shared challenge URLs, and do not carry into retries or reloads. A new review can set another guess. Personal bibliography races support the same rules; guided practice disables prediction. The old full-attempt forecast has been replaced, with no currency, stakes or prizes.

## Explore citation hubs

Choose **Explore citation links** on the Lite game main menu for untimed practice. Select a verified public paper collection (active, archived, or clearly labelled fictional practice), choose **Both directions**, **Outgoing · references**, or **Incoming · citing papers**, and enter a minimum link count (default **4**). A paper qualifies if it has at least that many distinct playable neighbors in the selected direction in that snapshot. Reciprocal links count once in Both directions.

The largest, numbered nodes have more choices. Arrows always represent actual citations (citing paper → reference); only edges between hubs on the current graph page are drawn. Hover a node or focus/tap it to inspect the title, authors, year and all three directional counts. The graph initially fits its viewport; use +, − and Fit to zoom without page-wide scrolling. The ranked list provides a keyboard-accessible text alternative, and graph pages of up to 24 hubs let you browse every match. No matches? Lower the minimum or change direction.

These are snapshot-local connectivity hubs, not worldwide citation counts or guaranteed shortest-path papers. The explorer does not start races, read personal bibliographies, or change scores, XP, achievements, ghost records or evidence. See [exploration design and validation](EXPLORATION.md).

## Explore individual paper connections

Open **Paper connections** beside **Citation hubs** in the game explorer. Pick a verified collection and search by title, author, year or paper ID. Select a match to see the paper at the center, with solid outgoing reference arrows and dashed incoming citation arrows. Reciprocal neighbors are drawn once with two arrows. Both lists display paper titles and metadata; the same number identifies the node in the graph and list. Click any listed paper or use **Explore this paper** from a node or hub to make that paper the new center. All neighbors are available on bounded pages and the graph starts fitted, with zoom and keyboard/touch controls. Counts are snapshot-local; the explorer is untimed and read-only. The URL pins the public collection and selected paper so it can be reopened.

## Explore between papers

Choose **Between papers** in the explorer. Pick a verified collection, search for your start and destination papers, select **Both directions**, **Outgoing references only** or **Incoming citing papers only**, and select **Find shortest route**. A breadth-first search finds one exact minimum-hop path using the indexed citation graph. Solid arrows follow the route in travel order; dashed arrows represent actual citations to/from additional papers one permitted hop from any path node. A neighbor shared by multiple path nodes is drawn once per segment page, with its relationships preserved. Lists provide complete paper titles and relationships; inspect any node and open its individual-paper view. The complete route and all relevant neighbors are reachable through overlapping four-hop route segments and pages of twelve alternatives. No path is reported clearly, and selecting the same paper gives zero hops. The results are educational, snapshot-local and untimed; equally short routes may exist.

## Balanced Shuffle

Shuffle chooses an available shortest-route length with equal probability, then chooses a verified challenge of that length. The active arXiv collection has 223 two-hop, 123 three-hop and 154 four-hop challenges, so unrestricted Shuffle gives each length a one-third chance. The fictional collection offers 2–6 hops. Missing lengths are skipped; a challenge can repeat if it is the only one at the drawn length. The maximum applies only to Shuffle, not to the daily challenge, direct selection, shared links or actual moves during a race.

## Race score (higher wins)

After a win, the result tells you whether you matched the shortest route and how many extra hops you took. Race this challenge again starts a fresh attempt.

For completed races, **Score v6** starts at 1,000 points. Subtract the race cost and **50 more points per hop beyond the shortest route**. A four-hop challenge finished in 90 seconds of five minutes scores 880 at four hops or 148 at eleven, with default hints and no prediction. Scores can be negative. Historical v4 and v5 costs retain their formulas. Base cost combines **60% path efficiency** and **40% elapsed time**, on a 0–1,000 point base penalty scale. A shortest possible route incurs no path penalty; time is measured against the selected race limit. A significantly faster detour can beat a slower shortest route. For example, on a four-hop optimum and five-minute limit, 4 hops in 90 seconds costs 120 points, 5 hops in 30 seconds costs 210 including the extra hop, and 4 hops in 150 seconds costs 200. Turn **Final-paper hint** off before starting for a 20% credit on the remaining time reward (400 minus the rounded time penalty) (lower cost is better); with the hint on, the target is highlighted and pinned first whenever it is a legal, matching citation. Off keeps normal alphabetical order and removes the live graph target marker. The setting is fixed for the race and included in copied challenge links. During a normal race, the optional link hint removes floor(30% of all legal options) for +50 cost, once per paper visit. At 3× the challenge’s shortest route, automatic rescue removes floor(80%) at every remaining paper, charging +150 cost once if links are actually removed. Both preserve at least one shortest next hop; penalties are added to the base cost even above 1,000. Optional hop predictions adjust the completed race cost as above. Guided practice always uses the final-paper hint, but disables paid hints, rescue and hop predictions. Only compare results using the same pinned challenge, dataset version, modifier, time limit and scoring version. Ties favor fewer hops, then faster elapsed time. Expired/quit races are not scored; fictional practice is unranked and never saved. Scores remain unverified and browser-local; the VPS dashboard is unchanged. The time reward starts at 400 and falls toward zero as time elapses; legacy v4 best costs remain separately labeled. See [the full formula](LITE.md#race-score-v6).

### Stuck after nine hops?

In a race with link hints, choose **Auto-resolve** to end the attempt and see one shortest route from the start. You can keep playing instead. The confirmed result is −150 points minus 50 for every hop above the minimum. It is shown and can be copied, but earns no win, record or XP. Automatic rescue only reduces choices and does not end a race.

## Library appearance

Choose **Reading Room**, **After Hours (Dark Walnut and Candlelight)**, or **System** in the header Appearance control. Both themes support the same game and research dossier. The preference is local to this browser and can be changed without interrupting a race.

## My bibliography (Settings)

Open **Settings → My bibliography** to save a DOI or arXiv identifier, title, optional authors and year. Manually record citation directions you have verified between your papers and the active academic collection or other saved papers. Papers without a playable route remain saved until connected. **Play my bibliography** (or the local collection in Play setup) generates reachable 2–6 hop challenges involving your papers. Up to 100 papers and 500 citations are stored only in your browser. The public dataset is unchanged; local challenges have independent score scopes and cannot be shared as pinned challenge URLs. Local result text can be copied explicitly. See [local bibliography details](LITE.md#my-bibliography).

## Research dossier

Results show the outcome, time, hops and score up front. Open Score breakdown for scored runs, Transition timeline for individual hops, or Reading list and download for the complete dossier.

After a win or timeout, the reading list shows each real paper’s references and citing papers **within the pinned dataset**, not worldwide totals. Fictional practice is explicitly labeled and does not display genuine citation counts.

## Local leaderboard

Your browser retains fastest and slowest completed times, highest comparable score and completed-race counts for each comparable challenge (both hint modes, with adjusted cost and mode labels), independently of the 50-entry recent history. Your favorite linking paper is the most frequently chosen intermediate paper in completed real-paper races in the selected snapshot. Practice, expired and quit races do not contribute. Records are bounded, stored locally without cookies, not verified or shared, and can be cleared together. See [retention and migration details](LITE.md#browser-local-leaderboard).

## Progress and achievements

Open **Progress and achievements** on the main menu to see your research rank, XP and progress towards the next rank. Your first completed public challenge in a pinned snapshot awards 25 XP per shortest-route hop (50–150); your first optimal finish adds 50 XP, even on a later retry. Repeated finishes cannot farm XP. Modified races, fictional practice, personal bibliographies, abandoned and timed-out races do not contribute. The race report shows new XP. Reset career progress separately from the scores and history. Ranks are fictional, browser-local and independent of Race Cost.

### Achievements

The career screen also tracks seven local badges: **Perfect Prediction**, **The Optimal Path** (10 distinct optimal challenges), **Speed Scholar** (a four-hop challenge in 30 seconds), **No Assistance**, **The Comeback** (win after a dead-end return), **The Curator** (50 unique papers) and **Dedicated Researcher** (seven different UTC daily-challenge days). The results screen announces newly unlocked badges. Badges are cosmetic, independent of XP and scoring, and can be reset separately. The daily challenge is evaluated at race start, even across midnight. Only completed standard public races count.

## Personal ghost racing

After a completed real-paper race, the browser saves its fastest transition times for the exact collection, challenge, timer, modifier and final-paper hint. On challenge review, expand **Personal ghost** and select **Race against my fastest recorded time** to compare against that ghost. Live bars show hop counts, and a split compares the same hop ordinal (not distance from the target). No ghost paper titles or choices are revealed. The results show the finish-time difference and optional split table, including the ghost's assistance settings. Fictional practice and Blind Navigation are excluded; personal bibliographies are supported locally. Clear ghosts independently in the Scores and history. Ghost racing changes neither Race Cost nor challenge sharing.

### Visual ghost cursor (optional assisted practice)

In challenge review, expand **Personal ghost**, then select **Record my cursor on citation cards for this race** before starting. Only a completed, locally replay-validated academic win can save a cursor trace; recording is off by default and requires automatic saving and Web Locks. Recordings omit search text, keystrokes, absolute screen coordinates and activity outside citation cards. Mouse/pen movements and pointer clicks/taps are stored relative to each card; touch records taps rather than drag movements. You can later enable **Replay my saved cursor (assisted practice)** for the exact snapshot, challenge, timer, modifier and final-paper hint. Choose 20%, 30% (default) or 45% opacity. The marker appears only on a visible citation card when your route prefix and hop match the recording. It will never reveal a filtered/hidden card or change your route.

A visual ghost can reveal past choices, so playback is unscored practice even if the cursor is not currently visible. It does not award Race Cost, leaderboard finishes, XP, badges or new timing/visual ghosts. The existing timing-only comparison remains independently available and eligible; it may be based on a different, faster race. The fastest **cursor-recorded** finish is retained for each scope. Existing timing records cannot reconstruct cursor locations.

Six bytes per point (8 Base64 characters), 100 ms ticks, 5-bit card-relative coordinates and numeric paper ordinals keep typical recordings small; the store is capped at eight traces and 250,000 characters, with oldest traces evicted when necessary. The 256-hop cap and sample bounds also apply. No backend, network transmission, accounts or cookies. Clear personal ghosts in the Scores and history or use Settings → Local data & privacy to delete/export the optional recordings. See [visual ghost details](LITE.md#visual-ghost-cursor).

## Challenge modifiers

On the catalogue step, select one optional modifier. The challenge selector, Daily challenge and balanced Shuffle use only pairs that are solvable under the chosen rules. Changing modifiers recalculates shortest routes and eligible shuffle lengths, without changing any pinned dataset.

| Mode | Rules | Eligible active academic challenges |
|---|---|---:|
| Standard | Original challenge directions and assistance | 500 |
| Citation Purist | References only | 158 |
| Forward in Time | Citing papers only | 6 |
| No Repeats | A paper may be visited once; no backtrack, link hints or rescue | 500 |
| Limited Hops | Shortest route + 2 hops; no link hints or rescue | 500 |
| Blind Navigation | Shortest route hidden during race; no link hints, rescue or ghost | 500 |
| Hardcore | Final-paper hint, manual hints, rescue and backtrack disabled | 500 |
| Historical Research | All papers must have a known publication year of 2019 or earlier; no link hints or rescue | 17 |

Limited Hops ends without a score if the budget is exhausted before reaching the target. No Repeats and Hardcore may reach an unrecoverable detour; restart or quit rather than breaking their rules. Shared public links pin the modifier; old links remain Standard. Select **Record category** in the Scores and history to browse separate local records. Modified races never mix with Standard scores and do not earn career XP or achievement milestones. Guided practice always uses Standard; its previous modifier is restored afterward. No new backend, datasets, or dependencies.

## Local race integrity

Completed real-paper runs are replayed against the pinned citation graph before any local score, XP, achievement or ghost is recorded. Illegal links, backtracks, timing, predictions and assistance are rejected; exceptionally long runs (over 1,024 hops) remain reviewable but cannot be verified for rewards. Browser-local verification is a consistency check, not proof of identity or actual play. All new local XP, achievements, leaderboards and ghosts are rebuilt from bounded, replayable completion evidence. Older aggregate-only scores and career values are kept as separately labeled, unverified archives; they cannot be promoted into the validated totals. A category reset clears that category independently; Clear all verified evidence removes all new race history and legacy reward stores without deleting bibliography or theme. Clearing a bibliography removes its local race evidence. A versioned SHA-256 hash chain detects accidental and casual changes to race evidence; it does not authenticate a browser owner who can recompute hashes. Supported browsers serialize local ledger writes across tabs using Web Locks; the UI disables unsafe saving on browsers without Web Locks. No accounts, cookies, secrets or server calls are required. Large evidence histories are rebuilt in time-sliced, browser-local batches; only a complete projection of the current ledger is displayed. See [performance QA](PERFORMANCE_QA.md).

### Optional future ranked server (not active in Lite)

The repository includes an isolated, tested [ranked server reference](RANKED_SERVER_REFERENCE.md). It requires real server-provided authentication, trusted pinned datasets and atomic session transactions, rejects spoofed/out-of-order actions, and measures time and computes score on the server. It is not imported or published by Lite. No live backend, identity provider, cookie, token or registration is included.

## Repository security

See the [owner security and publication checklist](SECURITY_OWNER_CHECKLIST.md) for verified CI controls, pending owner-only repository settings, private historical scan guidance, and the empty public-data gate.

## Deploy and play locally

### 1. Get the code

Install Git, Python 3 and a current browser. Node.js 22 (CI pins 22.23.5) is required for JavaScript validation, but not gameplay. The static game has no build step, npm dependencies, database, API keys or server configuration.

```bash
git clone https://github.com/naakt/citation-links.git
cd citation-links
git switch main
git pull --ff-only
```

### 2. Run the validation checks

The browser smoke test logs menu-to-citation actions and automated elapsed time in fresh desktop and touch sessions. See the first-race protocol in docs/MOBILE_REQUIREMENTS.md for manual testing.

From the repository root:

```bash
python3 tools/lite/validate_pages.py
node --test tools/lite/tests/core.test.mjs
python3 -m unittest discover -s tools/lite/tests -p 'test_*.py'
node --check lite/play/app.mjs
node --check shared/play/route-graph.mjs
node --check shared/play/explore-core.mjs
node --check lite/play/explore.mjs
node --check lite/play/bibliography.mjs
node --check shared/play/progression.mjs
node --check shared/play/achievements.mjs
node --check lite/play/ghost.mjs
node --check shared/play/core.mjs
node --check online/dashboard/dashboard.js
```

Optional browser integration (the GitHub Pages workflow requires it):

```bash
python3 -m venv .lite-test-env
.lite-test-env/bin/python -m pip install -r tools/lite/tests/requirements-browser.txt
.lite-test-env/bin/python -m pip check
.lite-test-env/bin/python -m playwright install chromium
.lite-test-env/bin/python tools/lite/tests/browser_smoke.py
```

The browser smoke test also covers citation-render completion and transient DOM detachment; the Python suite verifies the three-attempt capture limit. The walkthrough recording waits for the committed citation render rather than fixed delays. See [visual walkthrough synchronization](LITE.md#citation-render-synchronization).

On Windows, use `py -3` if `python3` is unavailable and `.lite-test-env\Scripts\python.exe` in place of the virtual-environment Python shown above. On a Linux host with missing browser libraries, use Playwright's `install --with-deps chromium` as appropriate.

### 3. Serve the static application

```bash
python3 tools/lite/validate_pages.py --pages-output .test-run/pages
python3 -m http.server 8085 --bind 127.0.0.1 --directory .test-run/pages
```

Use a fresh output directory for each build. The root opens the game menu. Open [http://localhost:8085/play/](http://localhost:8085/play/) in the browser ([http://localhost:8085/play/explore.html](http://localhost:8085/play/explore.html) for the read-only explorer). If port 8085 is occupied, choose a free port and update the URL. Stop the server with Ctrl+C. Do not double-click the HTML via a `file://` URL; the game fetches its datasets and checks their hashes with Web Crypto, so it requires localhost or HTTPS. Local browser records are separate from the GitHub Pages origin, and records are not sent to a server.

### 4. Deploy to GitHub Pages

After deployment, try Automatic in portrait and landscape, then reload with Mobile selected. Confirm the layout persists and rotating during play keeps the current paper and hop count.

Check the workflow for the latest commit on `main`. Confirm that both race paths ran at all four viewport sizes, the walkthrough passed validation and the **deploy** job succeeded. Open the game link above in a fresh browser session to check the published menu.

In the repository's Pages configuration, use **GitHub Actions** as the deployment source. The existing `.github/workflows/pages.yml` validates the proposed merge, tests the browser engine and integration, then stages only the game, root redirect and walkthrough for Pages. The [site root](https://naakt.github.io/citation-links/) opens `/play/`. Existing challenge links remain valid. Confirm both the validation and deploy jobs succeeded in the Actions tab before using the public URL above. The workflow can also be started manually. Do not upload private bibliographies, credentials or VPS data.

See [deployment, dataset provenance, exports, rollback, and browser testing](LITE.md), [bibliography and shortest-route audit](BIBLIOGRAPHY_AUDIT.md), [changelog](../CHANGELOG.md), and [repository instructions](../AGENTS.md).

This repository contains the Lite static edition and its dataset tools only. The separate full VPS edition is not included. The validator rejects nonempty public statistics pending owner review of private export and release safeguards. The VPS dashboard stays in the source tree. Its page, script and statistics snapshot are excluded from GitHub Pages. Lite scores stay on the device.

### Local data and privacy

Expand **Settings → Local data & privacy** for automatic race saving, a category/size inventory, private JSON export and delete-all controls. Current tabs serialize local writes with Web Locks; a reset invalidates already-running races for saving. Browsers without Web Locks remain playable in read-only mode. Removing bibliography content deletes local collection records and ghosts. See [local data lifecycle](LITE.md#browser-local-leaderboard).

Long results use paginated timelines and reading dossiers; **Download complete dossier** preserves the entire route. See [performance validation](PERFORMANCE_QA.md) for before/after timing, memory and DOM measurements.

Use **Text route graph** for a keyboard-readable representation of travelled directions and options. Both themes support keyboard focus and responsive layouts; see the [accessibility checks](LITE.md#accessibility-and-record-scope).

Browser Back/Forward navigates idle screens; it asks before leaving an active race. Reloading discards unfinished races without a score.

## Self-host Lite on Debian 13

The [Debian 13 deployment checklist](../deploy/vps/README.md#debian-13-production-checklist) covers DNS, Docker, HTTPS verification and rollback. Use a dedicated hostname with TCP ports 80 and 443 available. The [first combined VPS revision](https://github.com/naakt/citation-links/commit/f4ca09673aa780394a1c61ed73f6771958bc0a1fd0a6ef242105daab3cd435d6) includes #76 and #77. Git pushes do not install anything on your server.

Run `sh deploy/vps/test.sh` on a disposable Docker Engine host with Compose v2 or newer and curl. This builds the image, tests the game on loopback and removes its test containers and volumes. See [VPS image notes](../deploy/vps/README.md). GitHub Pages continues to publish independently.
