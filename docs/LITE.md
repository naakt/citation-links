# Research Race — GitHub Pages Lite

The static edition lives at `lite/play/`. It requires no server, accounts or API keys. Share a challenge URL with friends; everyone plays the same immutable dataset version, directed citation rule, start, target, time limit and initial hint setting independently. Results and scores are client-measured and can be modified; do not use them to award competitive prizes. The full Debian/SQLite version remains independent.

## Visual walkthrough

The README embeds a complete animated walkthrough and links to the captioned MP4 player at `/citation-links/walkthrough.html`. The current public collection is used in a fresh localhost Chromium context; the scripted three-hop race navigates the actual game UI. The highlighted control and captions are composited in a separate band. No player accounts, private library, existing browser records, audio, external assets or real user session are captured. Generated MP4/GIF files are not tracked in Git. The Pages validation job generates and verifies the media, uploads the exact two-file artifact, then deployment verifies its hash and strict final public allowlist. Locally, install Chromium with the pinned browser requirements and install FFmpeg (including ffprobe, libx264 and DejaVu Sans fonts); run `.lite-test-env/bin/python tools/lite/record_walkthrough.py --output .test-run/walkthrough` in an empty output directory.


### Citation-render synchronization

The live citation list (`#links`) exposes an in-memory render contract: `aria-busy="true"` is set synchronously when a deferred filter is queued, and `data-render-revision` increases only after the actual cards, count, pagination controls, route graph and visual cursor have been updated. `aria-busy="false"` marks completion. Rapid filters coalesce into one committed revision; leaving the race cancels pending work without advancing the revision. Synchronous race/practice/pagination updates use the same contract. The attributes contain no paper identifiers, queries or persisted records and are not an authentication or scoring mechanism.

The recorder checks the active race, expected filter value, a newer revision and non-busy state (10-second timeout) using a CSP-compatible DOM locator wait and a read-only snapshot instead of relying on animation-frame delays. The strict script policy is unchanged. If Playwright reports that an element was detached, it resolves the locator again and repeats only the read-only capture, up to three total attempts. Unrelated errors, timeouts, missing controls and exhausted retries still fail CI. Gameplay actions are never retried by this wrapper. The browser test covers coalescing, actual DOM detachment, empty results, graph refresh, cancellation, guided practice and pagination; dependency-free Python tests verify retry limits and error propagation.

## Main menu and screen flow

The unpinned `/play/` URL opens a centered menu with the library illustration at the top right and the options Local Play, Online Play, How to Play, Scores and history, Settings, and Explore papers in Lite. Local Play opens the race setup, including Quick Play and Other game modes. Scores and history includes progress and achievements. Named fragments `#other-game-modes`, `#play`, `#how-to-play`, `#lending-log` and `#settings` restore idle screens on reload. Quick Play starts a random five-minute Standard race in Classic list on the active public academic collection with the final-paper hint enabled. It clears the prediction and turns off ghost racing, cursor recording and replay. Custom race opens the catalogue screen with just the collection, specific/daily/shuffled challenge and time limit visible by default. **About this collection** reveals dataset provenance; **Advanced options** reveals modifiers and maximum shuffle hops. The collapsed advanced summary shows the active modifier and any shuffle cap; an unavailable challenge warning remains visible even when the panel is closed.

On short landscape screens at least 640 pixels wide, the current paper and sole choice sit side by side. Mobile races hide the unused filter for a single legal link. An active search, guided practice or visual replay keeps the field. The player still selects each paper.

The challenge picker uses compact labels. The two bullets below it show full paper titles and update on selection, Daily challenge and Shuffle. **Review challenge** keeps the same Start and Destination bullets. **Authors and years** starts closed. **Settings & rules** separates the time limit, shortest route and allowed links from the papers. Only applicable restrictions appear. Limited Hops shows the actual maximum for the selected pair. Native keyboard/touch-accessible disclosures reveal **Hop prediction**, **Personal ghost**, and **Scoring & sharing** (local best and copyable challenge link). Closed summaries show active predictions, recording and replay selections; visual replay explicitly says unscored. Invalid hidden predictions expand their panel before validation. Collapsing a panel does not change inputs, start the timer, or write new state. The original five-minute Standard defaults and existing options remain intact.

Back preserves selections in memory. Public review screens retain the pinned dataset/challenge fragment and reopen the same review on reload; personal bibliography review uses `#play` to avoid exposing private identifiers and reloads the catalogue. In Custom race, **Play** starts the timer. Pinned links skip the menu and catalogue without auto-start. The **Scores and history** screen displays scope-specific records, favorite paper and recent finishes; opening it from setup preserves the chosen step and settings when returning. Opening or reloading it from the menu uses the default collection and daily challenge for scope-specific records.

**Hop history** shows the travelled papers as soon as the race starts. Paper details and the route graph start closed. Results show elapsed time, hops and score above the optional **Score breakdown**, **Transition timeline** and **Reading list and download** sections. Unscored runs have no score breakdown.

**How to Play** offers two walkthroughs. Guided practice uses fictional papers and the Lite race controls. The online walkthrough spotlights the assigned player name, a practice hop, the anonymous waiting room, private invitations, custom rules and citation views. Players can go back or exit at any step. Leaving a walkthrough opened from the help screen restores the previous challenge settings and returns to help. The setup quick tutorial returns to the originating catalogue or review step. Settings shows the theme selector and two closed sections, **Local data & privacy** and **My bibliography**. The selector edits the same saved appearance preference as the quick theme selector on setup and race screens. Main menu navigation from an active normal race prompts before quitting. No new game state is stored by the menu, and no existing scores, dataset IDs, share formats, or scoring rules change.


## Explore citation hubs

Explore opens the independent static `play/explore.html` page from the public landing page or game main menu. It uses the same public manifest, immutable snapshot IDs, bounded same-origin downloads, SHA-256 integrity verification and graph model as the race. Archived snapshots and fictional practice are labelled; private and user-entered bibliography links are deliberately excluded.

The default minimum is four distinct next papers in both directions. Outgoing counts references made by a paper; incoming counts other papers that cite it. Both is the union, not the sum, so reciprocal citations count once. Counts include the entire selected snapshot, including neighbors below the threshold or on other pages. These are local degree measures, not citation impact, betweenness centrality or guarantees of reachability to a specific target. The arrows preserve original citation direction regardless of the count filter. Nodes show qualifying count with stronger size for higher degree; layout positions are illustrative, not scholarly distances.

Ranked pages (at most 24 nodes) show the actual directed edges between displayed hubs, with full-graph counts and a visible-neighbor explanation in paper details. Hover, focus or tap reveals title, authors, year, references, citing papers and distinct neighbors. The details remain readable after hover; use the collapsible ranked list for text navigation or enlarge the initially fitted graph with the +, − and Fit controls (150%, 200%, 300%). Scrolling remains inside the graph viewport. Changing direction, threshold or catalogue resets paging; invalid input, empty results and failed verification have explicit states. No score, timing, evidence, leaderboard, achievement, ghost, bibliography or new storage writes; the existing theme preference is read only.

## Explore individual paper connections

The separate static `play/paper.html` view is linked from the public landing page and the citation hub explorer. Search the selected verified public catalogue by title, author, year or paper ID; choose a result or use **Explore this paper** on a hub. The central paper has all outgoing references and incoming citing papers listed in separate panels. Each distinct neighbor is numbered once, with two distinct directed arrows if reciprocal; the same number occurs in both lists. Larger neighborhoods and search results are paged in batches of 12. Hover/focus/tap a node to inspect it; select a linked title to re-center. The fit/zoom controls contain scrolling within the diagram. The public dataset/paper query pins the selection on reload; changing collection clears the selection. No personal data, race records or external lookups are involved. See [exploration documentation](EXPLORATION.md).

## Explore between papers

The `play/between.html` view selects two public papers from one verified immutable collection. Breadth-first search over the existing outgoing/incoming adjacency maps finds one exact shortest path in the chosen direction. A second traversal collects the distinct one-hop alternatives adjacent to its path nodes (excluding papers already on the path). Solid arrows indicate traversal order, not necessarily citation direction; dashed arrows indicate actual permitted one-hop citations. Shared neighbors are represented once per segment, preserving every incident relationship. Route segments overlap by one boundary node (up to four hops/five path papers), with 12 alternatives per graph page; no one-hop neighbor or shortest-path transition is dropped. Counts are global to the route, not just the current view. Keyboard lists and graph details link to individual-paper exploration. No-route, zero-hop, catalogue loading and error states are explicit. This view never writes game data or consults external citations.

## My bibliography

Expand **Settings → My bibliography** to open the personal bibliography manager. Enter an arXiv ID (version suffixes are normalized), an arXiv abstract/PDF URL, or a DOI/HTTPS DOI URL, plus title and optional author/year metadata. No external metadata lookup or citation inference occurs. Save standalone papers for later, or explicitly specify a verified reference from a citing paper to the paper it cites. At least one end must be a saved local paper. Duplicate identifiers and duplicate directed citations are rejected; syntactically valid bibliographic IDs are not independently validated against publishers. URLs with credentials, queries, fragments or unapproved domains are rejected. Only metadata and user-entered edges are stored.

The browser persists one bounded versioned envelope under `research-race-lite-bibliography-v1` (100 papers, 500 links, 250,000 characters maximum). Remove a saved paper to remove its incident local links, remove an individual recorded citation, or clear the bibliography after confirmation. Corrupt storage fails closed; explicit clear allows recovery. Browser data deletion also clears the bibliography. There is no account, cloud sync, telemetry, upload, publication or automatic DOI lookup. Changes in other tabs refresh idle collections; a running race or its report retains its immutable version until leaving it. A changed local version cannot silently restart the previous challenge. Edits are serialized across tabs using Web Locks; reads and writes occur under one origin-wide exclusive lock. Identifier paths containing dot segments, backslashes or percent encodings are rejected rather than silently normalized. Personal metadata is never committed or sent to GitHub. Results can be copied voluntarily; deleting a paper/citation or clearing the bibliography purges all private-collection score and ghost versions while preserving public records.

The feature extends the **active non-fictional base collection** in memory, not its published manifest or bytes. The local builder samples up to 500 deterministic directed and two-way challenges with 2–6 shortest hops, all involving at least one added paper as endpoint. It computes paths from actual entered edges and preserves their directions. A paper without a valid local challenge remains saved; there is no playable local option until at least one route is found. If a later public base includes a previously added paper, or a cited base paper disappears, conflicting/unavailable records remain saved but invalid edges are excluded from play. Citation counts in the dossier reflect this local slice and are not independently verified. The private graph's content hash (including the public base version) scopes local scores; editing papers/links or changing base version creates a new scope. Local challenge links are disabled and cannot be parsed from URL fragments. Copied local results contain text only, not a purported shared challenge URL. Existing public URLs, public scores and practice remain unchanged. Other browser tabs pick up bibliography changes when Settings is reopened or the page is reloaded; storage is not a transactional multi-tab database.

## Race score v6

Points = 1,000 − race cost. Higher scores win. Historical v4 and v5 evidence retains its original cost and omits the extra deduction. It balances route efficiency with speed; each actual transition counts, including revisits and backtracking. The shortest route is verified for the challenge's direction using the selected immutable graph.

When the current paper cannot reach the target in the permitted citation direction, **Back to previous paper** retraces the most recent unresolved step in the player's own trail. It is not a citation choice, does not expose a path to the answer, and does not change the dataset or its verified shortest route. Consecutive returns unwind longer dead-end excursions one paper at a time; the action disappears once a path to the target is again possible. Each return is an additional timed hop (including for prediction and rescue thresholds); the original move, return and elapsed timings appear in the route and results timeline, and return arrows are marked ↩ in the graph. The returned-to paper is not counted as a deliberately selected favorite linking paper. The local leaderboard continues to store aggregate hops and time rather than individual route histories. Timeouts cannot be evaded by returning; a fresh restart remains optional.

Let H be actual hops, S the verified minimum hops, T elapsed milliseconds and L the configured time limit in milliseconds:

- Path penalty = round(600 × (1 − S / H)), range 0–600 points. Zero for any shortest route.
- Time penalty = round(400 × (T / L)), range 0–400 points.
- Time reward = 400 − time penalty (higher is better).
- Unassisted credit = round(20% × time reward) when the final-paper hint is off, otherwise zero.
- Link assistance = 50 points per manual hint + 150 points once if rescue removes any choices.
- Base cost B = max(0, path penalty + time penalty − unassisted credit) + link assistance.
- Optional hop prediction P must satisfy S ≤ P ≤ 2S. If H = P, subtract min(25, B); otherwise add min(150, 25 × |H − P|). A blank prediction contributes zero.
- Race cost = B + prediction penalty − prediction credit + 50 × (H − S); lower wins and the result cannot be negative. The base path/time scale is 0–1,000; assistance and prediction penalties may increase total cost above that scale. Each base component is rounded independently.
- Equal costs favor fewer hops, then shorter elapsed time. Identical values tie. Compare only the same dataset version, challenge identity/direction, time limit and scoring version. Different time limits should not be compared even though time is normalized.
- Only successful target arrivals before the deadline receive cost; expired or quit races are unscored. Fictional practice shows an illustrative cost but never stores a finish or joins rankings. All scores are browser-measured, editable/unverified and never sent to the public dashboard.

| Example (minimum 4 hops, 5-minute race) | Path | Time | Total cost including extra hops |
|---|---:|---:|---:|
| 4 hops, 30 seconds | 0 | 40 | 40 |
| 4 hops, 90 seconds | 0 | 120 | 120 |
| 5 hops, 30 seconds | 120 | 40 | 210 |
| 4 hops, 150 seconds | 0 | 200 | 200 |
| 6 hops, 30 seconds | 200 | 40 | 340 |

Choose the Final-paper hint in setup; it cannot change in a running race. Assisted mode pins only legal matching destination citations first before pagination and clearly highlights them. Unassisted mode keeps alphabetical order, removes the target badge and live graph marker, but retains the destination title in the objective. Searches still apply in both modes. Guided practice forces assisted mode and restores the previous setup on exit. Existing URLs default to assisted; unassisted links add `&hint=off`. For example, 90 seconds on a four-hop optimum costs 120 assisted versus 64 unassisted, with a time reward of 280 and 56 credit. A slower finish can never earn greater time reward or unassisted credit. A timeout never earns a credit.

### Auto-resolve

After nine unsuccessful moves (including retracing), link-enabled races offer a confirmed exit for −150 − 50 × max(0, H − S) points. The clock still applies. Guided and visual ghost practice are excluded. The solution follows decreasing target distances from the original start using the configured direction. It never adds moves to the player history or creates completion evidence.

### Link reduction and rescue

- **Manual link hint:** once per paper visit, click the hint button to remove floor(30% × N) options from all N legal adjacent citations, even when a search filter is active. The hint clears the active search, the remaining list stays alphabetical apart from the optional final-target pin, and unavailable choices stay unavailable in search, pagination, graph and move validation until the next hop. There is no charge if zero links can be removed or the destination is unreachable.
- **Automatic rescue:** after reaching 3 × the selected challenge's verified shortest-route length (e.g. 12 actual hops for a four-hop challenge), remove floor(80% × N) at that and each subsequent visit. This is independent of the maximum Shuffle hops setting, which only controls selection. Charge 150 points once, on the first actual removal; no additional charge on later hops. Manual hints are unavailable in rescue mode.
- Both prioritize retaining the smallest remaining distance to the destination in the permitted citation direction, with stable alphabetical tie-breaking. They never remove every option or all shortest forward routes when one exists. If a directed detour is unreachable, the dead-end warning offers a return to the previous unresolved paper or a fresh restart. Rescue cannot create invented citation edges. The filtered live graph reflects exactly the permitted displayed choices. No hints in guided tutorial; normal fictional practice can try them without leaderboard entries.
- Manual hints cost 50 points each, including on separate revisits; the final-paper-hint-off credit remains independent. The result and copied text show the penalty and usage; leaderboard history and best records persist the counts locally. Earlier records retain their historical scoring formula and migrate with zero paid assistance when applicable. A timeout is not scored.

This deliberately rewards an efficient route while allowing a faster moderate detour to win. Race setup displays the persistent lowest cost among retained personal records for that pinned challenge and duration, results expose all components and the formula, and copied results include the cost/version, hops, time and pinned link. A URL share still contains only challenge parameters, not identity or the score.

### Hop prediction

The optional setup field predicts the number of citation hops in the current race, not full attempts or retries. The verified minimum S and twice S bound the integer input on challenge review; e.g., a 4-hop minimum accepts 4–8, not 99. The engine independently validates that range before creating the race and when calculating or reading its score. It does not impose a move limit. Every legal transition, including repeated links and backtracking, counts. The prediction is fixed before the timer starts and stored on the race object; no changes during play.

For a completed race, an exact prediction earns up to 25 points of Race Cost credit (limited to the pre-prediction cost to prevent negative totals), independent of the guess length. Both overestimation and underestimation cost 25 points per absolute hop of error, capped at 150. A larger guess never earns a larger exact credit, and path penalties still discourage detours. There is no separate prediction-points balance. For S=4 and a 90-second assisted finish in a five-minute race with no paid assistance:

| Predicted | Actual | Cost including extra hops | Adjustment | Final cost |
|---:|---:|---:|---:|---:|
| — | 4 | 120 | 0 | 120 |
| 4 | 4 | 120 | −25 | 95 |
| 6 | 4 | 120 | +50 | 170 |
| 4 | 6 | 420 | +50 | 470 |
| 6 | 6 | 420 | −25 | 395 |

The final report shows the guess, actual hops, exact/under/over outcome and credit or penalty in the score breakdown. A timeout does not settle a score or grant a prediction credit. Quits, restarts and reloads discard the in-progress guess; an automatic replay starts unpredicted, or the player may enter a new guess on review before manually starting. A change to the challenge resets the draft. The previous full-attempt session prediction is retired (its unfinished record is discarded); it was never part of ranked cost. The new guess is stored only with a completed ranked local result, and included in copied result text but not public or private challenge URLs. Personal bibliography and normal fictional practice races support it, while the guided walkthrough disables it and restores the previous draft on exit. This is purely an optional in-game scoring mechanic with no currency, prizes or new network calls.

### Game layout

Settings → Appearance → Game layout defaults to Automatic. Mobile applies at widths up to 820 CSS pixels, on coarse primary pointers up to 1180 pixels wide, or in landscape windows at most 1024 × 500. Media queries follow viewport changes without device identification, orientation permission or a reload. Manual Mobile and Desktop override this selection. Mobile opens the route graph fitted to its panel, including on wide screens. The compact landscape header still adapts to short windows. Narrow desktop views reflow to avoid horizontal scrolling.

The browser stores only a manual choice in `research-race-lite-layout-v1`. Automatic removes that key. The preference participates in the storage inventory, export, cross-tab updates and delete-all. Without Web Locks or writable storage, the change applies to this tab only. Changing layout leaves the challenge, timer, route, score and data files alone.

### Library themes

The Appearance control selects Reading Room (green library surroundings and parchment cards), After Hours (espresso/walnut/leather, candlelight amber and warm parchment), or System (device colour preference). Only the semantic CSS tokens change; the same controls, graph geometry, score and race state are retained. The non-identifying preference is stored separately in localStorage; blocked storage falls back to System on reload, but manual selection works for the document. No external fonts/images, tracking or new requests. Both modes are tested at desktop and mobile widths, and theme changes during a race and results are covered by browser regression. See [the approved design specification](LIBRARY_UI_REQUIREMENTS.md).

### Research dossier

The win/timeout report provides unique consulted papers in first-visit order, last paper, and a separate unreached target when applicable. The timeline displays up to 40 transitions at once and the dossier up to 12 paper cards, with labeled page controls. Download complete dossier exports every transition, timing, paper, metadata and available source link as plain text; the user explicitly initiates the local download. Ghost split rows are built only when expanded. Long SVG annotations are summarized; the complete timeline and download preserve the full sequence. Real-paper cards display the distinct outgoing and incoming counts from the pinned snapshot adjacency sets; these counts do not represent total references or citations worldwide. Zero is valid for an empty set; invalid/missing adjacency is unavailable. Fictional data shows no academic counts. No schema, network or scoring change. See [library UI requirements](LIBRARY_UI_REQUIREMENTS.md).

### Browser-local leaderboard

The Scores and history screen shows fastest and slowest completed finish, highest score (including the existing tie-break), and completed-race count for the selected immutable dataset version, challenge (including direction) and race duration. Both hint settings and optional predictions share a scope because score v6 accounts for their adjustments. Best cost and recent finishes identify their mode, link assistance usage and predicted hops when present. Existing v1–v3 rows and aggregate best records migrate to v4 with no prediction; v1/v2 have zero paid assistance, maintaining all previous numerical costs and final-paper hint modes. Legacy rows without hint information use the assisted formula when recomputed. The newest scoring version takes precedence. Historical v4 and v5 costs remain identifiable by version. Times/costs from unlike challenges are not mixed. All values are browser-measured and unverified, not public rankings. A favorite linking paper is the most frequently selected **intermediate** destination of a legal move in completed academic races in the selected dataset version. Count legitimate revisits, but not the automatically assigned start or required final target; ties use canonical paper ID. Practice, timeouts and abandoned races never contribute. Older history lacked linking-paper data and is not retroactively estimated.

For replay-backed records, the sealed evidence ledger is the only persistent source of truth; the versioned leaderboard envelope is reconstructed in memory. Historical aggregate-only data remains separately archived. The derived envelope keeps the 50 newest finishes (five displayed), plus independent records for up to 2,000 most recently played challenge/time/snapshot scopes and intermediate-paper counts for up to four most recently played snapshots (up to 10,000 paper IDs per snapshot). The serialized envelope is capped at two million characters; oldest favorite groups and record scopes may be pruned to fit, so this is not unlimited lifetime retention. Archived aggregate-only v1–v4 rows remain available as unverified records when the correct pinned model is available; they are not imported into replay-backed totals. Clear removes the leaderboard and legacy scores, including linking-paper counts. Clearing browser data also removes records. Storage failure leaves the race playable and prompts the user to copy the result. Cooperating current-version tabs serialize race writes and resets using Web Locks. A reset or save-preference change rotates the local epoch before deleting data, so older in-progress races cannot restore cleared records. The browser does not guarantee crash-atomic transactions across separate localStorage keys; quota/deletion failures are reported. Browsers without Web Locks can play and read/export existing local data but cannot safely write or delete it via the app; use browser site-data settings. Close older app-version tabs before managing data. The app caches the decoded local leaderboard per tab until a local write, clear or external storage change, avoiding repeated synchronous decoding while browsing challenges. For a full evidence replay, Lite reuses the already validated in-memory score boards and yields to the browser between short slices when necessary. The completed projection is published only if its ledger, format marker and collection snapshot still match; a concurrent reset or edit invalidates stale work. The per-row verification, scoring, retention and SHA-256 chain are unchanged.

Settings → Local data & privacy lists categories, approximate UTF-16 storage sizes and caps; opt out of automatic race records/career/badges/ghosts without affecting explicit bibliography edits or theme. JSON export includes only known app keys, with potentially private metadata; keep it private. Delete all removes those categories (save preference and reset epoch retained); separate resets remain available. No cookies, identity, network submission, analytics, backend public scoreboard, cross-device synchronization or change to dataset schema/contents. No favorite statistics are sent when copying a challenge or result.

## 1. Deploy

Build into a fresh directory with `--pages-output`. The validator checks the Lite, shared and dashboard source allowlists. It assembles the reviewed Lite and shared files under the existing Pages paths and resolves Lite’s relative imports to their published siblings. CI includes the two verified walkthrough media files with `--generated-walkthrough`. Upload only the staged directory.


1. Clone the authoritative repository, `https://github.com/naakt/citation-links`, and create a feature branch for changes. Do not copy private databases, logs or credentials into the clone.
2. Install Git, Python 3 and Node.js 22. Use GitHub's authorized connector, CLI, SSH or a credential manager; never put tokens in source code.
3. From the repository root, validate and preview:

   ```bash
   python3 tools/lite/validate_pages.py
   node --test tools/lite/tests/core.test.mjs
   python3 -m unittest discover -s tools/lite/tests -p 'test_*.py'
   python3 tools/lite/validate_pages.py --pages-output .test-run/pages
   python3 -m http.server 8085 --bind 127.0.0.1 --directory .test-run/pages
   ```

   Open http://localhost:8085/play/ in a browser. Use localhost or HTTPS: snapshot integrity verification uses Web Crypto. Opening index.html directly via a file URL is unsupported. Choose **Explore citation links** in the Lite game menu or visit http://localhost:8085/play/explore.html.
4. Review the allowlisted files, push your tested branch, and open a pull request targeting main. Check ongoing changes from other sessions and merge only after required checks pass.
5. The repository owner must set **Settings → Pages → Build and deployment → Source → GitHub Actions**. Enable Actions if disabled. Open Actions → **Publish Research Race Lite** → **Run workflow**, choose main, if initial deployment needs to be rerun.
6. Confirm the deployment job succeeded and verify the actual Pages URL. The expected game URL is https://naakt.github.io/citation-links/play/. The project root redirects to the game. Confirm that `dashboard.js` and `data/stats.json` under the project root return 404.
7. Play a race; copy its challenge URL; open it in a different browser. Open How to play from the main menu and use guided practice: follow the pop-up, Santa-hat marker and highlighted citation. Search by a partial or complete paper title, or click the indicated paper directly; Exit walkthrough returns to its originating help or setup screen. Toggle Show route graph alongside the text route to inspect visited papers and visible adjacent choices. Two-way backtracking has separate curved arrows and repeated traversals have counts. Dash marks show available, untraversed options from the current paper; arrows show travel direction, not the underlying citation direction. Then inspect the race's transition timeline, completed graph and reading list.

GitHub docs: [Configure a publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site), [Custom Pages workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

### Access and security

- Repository owner can configure Pages manually. An authorized GitHub connection or secure local Git authentication is enough to push source. Do not send access tokens in chat or store them in any committed file.
- If you choose a fine-grained personal access token for **local Git HTTPS**, select only the target repository and permit Contents read/write and Workflows read/write to push the included workflow. Use expiration and a credential manager. If organizational approval/SSO is required, follow the organization's policy.
- Creating the remote repository and enabling Pages in its settings is separate from uploading files. The deployed workflow uses ephemeral `GITHUB_TOKEN` permissions (contents read, pages write and id-token write only in the deploy job); no long-lived deployment token, OAuth client secret, or API key is needed.
- Workflows deploy only trusted main branch commits, never pull requests. Validate the output; do not include private DBs, credentials, ingest caches or entire research provider responses. Public artifacts and Git history persist. Review redistribution rights before publishing.
- The Lite site uses DOM text rendering, relative same-origin assets, a restrictive meta CSP, and HTTPS paper-link allowlists. It does not collect player identities, send gameplay data to a backend, or claim to be secure against browser manipulation. Browser-local stats may disappear if storage is cleared, disabled or a different device is used.

### Alternative citation views

The optional Custom race and in-race citation view selectors use the existing filtered legal choices and route memory. Fog Atlas starts with a 3×3 compass centered on the current paper. Above ten legal citation choices, players can set rows and columns independently to 3, 5 or 7. A larger chart fits more neighbors on one page. The four outer corners of an expanded chart stay fogged. Empty squares remain fog and additional citations are paged. Mock bearings use north as 0° and east as 90°. They describe tile positions only. It uses stable opaque-ID ordering, with known papers and the optional highlighted target prioritized. Committing a legal hop replaces the local neighborhood: unvisited papers' onward adjacency and former nonadjacent frontier titles are not rendered. A legal previous paper stays pinned opposite the entry direction; previous route memory remains visible. The live route graph includes only visited papers and the current page. Title search and cursor recording/replay are disabled and the view is locked for the race. The gallery defaults the final-paper highlight off. On the compact chart, arrow keys and the number pad follow a direction. On expanded charts they move focus between visible citations and Enter follows the selected paper. Paging never commits a hop. The complete citation snapshot remains public, so Fog is a UI constraint rather than an anti-cheat guarantee. Compass direction slots are local and do not assert geographic or pairwise adjacency. The views add no dataset fields or network calls; the existing strict Pages asset allowlist includes the local renderer module. Guided practice and visual ghost remain on Classic list. Browser smoke coverage checks desktop and touch race completion in each view.

The **Other game modes** screen under **Local Play** at `#other-game-modes` includes five themed, keyboard-accessible timed views and a separate link to 3D Library Mode. Selecting a timed card opens setup without starting the timer. New Quick Play and Custom race sessions start with Classic list. Select Fog Atlas before starting; the other views remain switchable during ordinary races. The selected alternative remains tab-local and is not included in pinned challenge URLs. Empty filters preserve journey/current-paper context and offer Clear filter. Dense exit banks avoid copying the entire choice list during pagination; recent route metadata is cached for each immutable race snapshot. The public dataset and manifest are unchanged.

**Mode UX review:** container-width reflow keeps the 3-column dungeon only on sufficiently wide panels and swaps to a two-column exit bank on narrower panels. Branch comparison stacks the commit action and prospective choices before muted alternatives; restricted inspection renders direct legal links with context. The Knowledge Graph uses centered nodes on wide panels and a connected one-column layout on very narrow ones. Subway and graph trails keep the latest three stops visible, with earlier stops disclosed separately. All mode pagers precede the choices; large banks support a bounded direct page-number jump. Focus remains on the enabled paging action where possible, and touch navigation returns to the new current paper below the sticky race header. Regression coverage includes 320/390 px portrait, 667 × 375 px landscape and desktop, both palettes, 44 px controls, empty filters, no overflow, Fog concealment and two-way revisit disclosure.

- **Subway Transit**: Builds a chronological train line of your actual travelled stops and distinguishes references (papers this article cites), citing papers (papers that cite it) and mutual citations. Visited stations remain marked. It reads existing version-pinned data, uses the shared citation view renderer and is covered by the same Pages validation.

- **Branching Tree**: Inspect a one-hop candidate without committing, then choose **Confirm selection and follow citation** beneath the preview to take one hop. **Choose a different citation** returns to the choices. Previews disclose at most six legal prospective next links; they are disabled in Blind Navigation, Hardcore and when link assistance would affect the preview, including the hop immediately before automatic rescue. The timer continues and scores are not reclassified; the preview provides extra information compared with Classic list. It reads existing version-pinned data, uses the shared citation view renderer and is covered by the same Pages validation.

- **Retro TUI Dungeon**: Defaults to six doors per page. **Scale to more doors** fits up to 24 in a responsive grid. Left and Right page through citations while focused in the dungeon. Click, tap or press Enter on a door to take a hop, with the previous legal matching citation pinned as a marked entrance door on each page. Large citation neighborhoods are searchable and paginated; unavailable return links stay informational. It reads existing version-pinned data, uses the shared citation view renderer and is covered by the same Pages validation.

- **Knowledge Graph**: Displays clickable labelled nodes around the current paper and a persistent recent travelled path. Revisited nodes are marked; repeated trips and backtracks remain in history. Pages make high-degree papers manageable without bypassing legal choices. It reads existing version-pinned data, uses the shared citation view renderer and is covered by the same Pages validation.

### 3D Library Mode

**Local Play → Other game modes → 3D Library Mode** opens `play/library-mode/`. The menu loads only the card styling. The WebGL renderer, worker, rooms and public catalogue load inside the library. Existing timed races, personal bibliographies and Online scores stay separate. Each visit starts an in-memory game.

Use **J** for the journal, **M** for the map and **Esc** for the pause menu. The journal and book view pause the world too. To check a staged build, open **View & lighting** in the pause menu. It reports whether the browser granted native anti-aliasing. Try moving in both camera views at Low and High, then resume to confirm the same journey continues.

All daylight calculations run in the browser. The optional local clock uses the device time without requesting a location. The window artwork is generated once per WebGL context. This adds three allowlisted JavaScript modules and no external assets, data changes or hosting services.

Use the same Pages staging command as the rest of Lite. Keep the directory structure, serve modules with a JavaScript MIME type and use HTTPS or localhost. The public file list in `tools/lite/validate_pages.py` explicitly includes the runtime and excludes tests and import tools. For the reviewed source snapshot, hashes, new packs and validation commands see [Library Mode](../tools/lite/library-mode/README.md).

## 2. Dataset updates

Use the full application's documented OpenAlex/arXiv/Semantic Scholar/OpenCitations ingestion and licensing gates. Do not scrape Google Scholar, run mass arXiv requests in Actions, or make gameplay depend on a live provider. Export from a consistent **private** SQLite backup on your VPS or workstation (consult the separate VPS edition’s deployment documentation). Keep the backup outside the public Git checkout. The exporter is offline, dependency-free Python 3, read-only and selects only paper fields, citations and optional reviewed excerpts.

```bash
# Use a private, existing SQLite backup. Computer and arXiv are separate.
python3 tools/lite/dataset.py export --db /private/path/verified-backup.db \
  --corpus computer --max-papers 5000 --max-edges 35000 --challenges 500

python3 tools/lite/dataset.py export --db /private/path/verified-backup.db \
  --corpus arxiv --max-papers 5000 --max-edges 35000 --challenges 500

# Optional: set --seed to a verified existing ID such as ARXIV:1706.03762.
# Omit --seed for automatic root selection.
python3 tools/lite/dataset.py export --help
python3 tools/lite/validate_pages.py
node --test tools/lite/tests/core.test.mjs
python3 -m unittest discover -s tools/lite/tests -p 'test_*.py'
git status --short
git add shared/play/manifest.json shared/play/datasets/
git diff --cached --stat
# Inspect all new research metadata, links, sources and any optional excerpts.
git commit -m "Update public Lite research graph"
git push -u origin HEAD
```

Open a pull request targeting main; do not push directly to main. The validation and Pages workflow starts automatically for these changes. No scheduled ingestion is included. This deliberately separates private data collection from static hosting. The exporter does not write to the database or alter full-game challenges.

| Option | Default / policy |
|---|---|
| `--corpus` | Required: computer or arxiv |
| `--seed` | Optional existing paper identifier in that corpus |
| `--max-papers` | 5,000; maximum 10,000 |
| `--max-edges` | 35,000; maximum 100,000 |
| `--max-neighbors` | 250; limit neighbor discovery per direction |
| `--challenges` | 500; maximum 500 |
| `--include-abstracts` | Off; only for rights-approved cached abstracts |
| `--keep-versions` | Retain all by default; explicitly prune older versions of the selected corpus |

The exporter takes a weakly connected bounded slice with actual directed citation links. The validator verifies all challenge endpoints, path rules, shortest distances, graph connectivity, allowed fields, SHA-256 and exact publication files. Weak connectivity is not strong directed reachability; reference-only challenges must have a valid directed path, while two-way challenges may traverse either references or citing papers. All challenges are generated from reachable pairs.

Each file is at most 10 MiB, total retained payloads at most 50 MiB; exporter limits bound size in addition to the caps. If the cap is exceeded, reduce papers/edges/challenges or prune with `--keep-versions 2` during export. Larger snapshots cost browser bandwidth and memory; aim for smaller versions on mobile. No large bulk dataset or database is bundled. This is compatible with the 40 GB VPS policy: export from a verified backup and account for backup disk use separately. Git history continues growing even after file removal.

## 3. Dataset provenance

See the [independent bibliography and shortest-route audit](BIBLIOGRAPHY_AUDIT.md) for all 155 academic edge evidence locations, hop distributions and verification of every published challenge.

The archived original research collection is a manually curated subset: 21 arXiv records, 31 directed citations and 120 generated solvable challenges. Bibliographic metadata and links identify the arXiv records; the four optional curator notes are original descriptions, **not copied abstracts**. The original snapshot remains immutable and accessible via its pinned challenge links, but is no longer the default collection. A separate fictional practice graph contains 14 papers, 18 edges and 80 generated challenges (including a four-hop canned tutorial). Its papers have no fabricated academic DOIs.

Reference verification sources grouped by citing paper:

- [Attention Is All You Need](https://arxiv.org/html/1706.03762#bib): reference list for Layer Normalization, Bahdanau, Cho, Xception, Gehring, Graves, ResNet, Jozefowicz, Adam, Luong, Sennrich, MoE, Sutskever.
- [BERT (ACL)](https://aclanthology.org/N19-1423.pdf): Transformer, ELMo.
- [Effective Approaches to Attention-based Neural Machine Translation](https://aclanthology.org/D15-1166.pdf): Bahdanau, Cho, Sutskever.
- [Convolutional Sequence to Sequence Learning](https://proceedings.mlr.press/v70/gehring17a/gehring17a.pdf): Ba, Bahdanau, Cho, Sutskever.
- [LLaMA](https://arxiv.org/html/2302.13971): Transformer, BERT, GPT-3, FlashAttention, Graves, Jozefowicz.
- [Mistral 7B](https://arxiv.org/html/2310.06825): Transformer, LLaMA, Llama 2.

Original starter source: `tools/lite/starter_arxiv.json`.

### Interdisciplinary expansion (active arXiv collection)

The active release includes all 21 original papers plus **100 additional papers**: 34 biology (protein science, genomics, RNA and bioinformatics), 33 neuroscience (neural representations, cognition, EEG, neuroimaging and network neuroscience), and 33 mathematics (graph theory, spectral graph methods, mathematical reasoning and formal theorem proving). These are deliberately computationally focused so that the added papers share real citation connections with the initial collection. The graph contains 121 papers and 155 directed links, 124 of which were added based on the following published reference lists. All 121 papers appear as a start or destination among 500 solvable challenges (154 reference-only and 346 two-way). The active snapshot is about 95 KiB uncompressed.

Expansion source: `tools/lite/starter_arxiv_expansion.json`. Each field contains arXiv ID, title, public author metadata and first submission year; every added directed edge is listed under a citing paper and its bibliography URL. The category labels describe curated topics rather than official arXiv subject classifications. The existing display-length limits on titles and authors still apply. The collection is metadata-only for the added papers: no abstracts or private research data are bundled.

Citation evidence for the expansion:

- Biology: [Protein Large Language Models: A Comprehensive Survey](https://aclanthology.org/2025.findings-emnlp.1255.pdf) (27 links); [Large Language Models for Bioinformatics](https://arxiv.org/pdf/2501.06271) (22 links); [DNABERT-2](https://arxiv.org/pdf/2306.15006) (2 links).
- Neuroscience: [Large-Scale AI and Foundation Models for Neuroscience](https://arxiv.org/pdf/2510.16658) (30 links); [Graph Neural Networks in Network Neuroscience](https://arxiv.org/pdf/2106.03535) (2 links); [CBraMod](https://arxiv.org/pdf/2412.07236) (1 link).
- Mathematics: [A Survey on Deep Learning for Theorem Proving](https://arxiv.org/pdf/2404.09939) (23 links); [A Survey on Spectral Graph Neural Networks](https://arxiv.org/pdf/2302.05631) (14 links); [PutnamBench](https://arxiv.org/pdf/2407.11214) (3 links).

The expansion records bibliographic facts and explicitly selected references, not all references of each paper. The network is relatively survey-centered; a link between two papers is included only when backed by the listed bibliography, not merely because the papers share a topic. Reference/citing-paper counts in the dossier remain snapshot-local and must not be interpreted as worldwide counts. Run `python3 tools/lite/dataset.py starter` from the repository root to reproduce the snapshots and manifest offline; the original and practice payloads retain their content hashes. Deploy via the existing GitHub Pages workflow; no server or API change is required.

The paper lists give canonical arXiv landing pages. Use bibliographic facts and authorized excerpts only; MIT licensing of the code does not relicense third-party paper text or datasets. In exported collections all upstream sources may have differing publication restrictions. Missing excerpts remain missing rather than being invented. Check upstream data terms before any public publication.

## Balanced Shuffle and maximum shortest-route length

Shuffle operates on the validated challenges in the loaded, versioned snapshot. Group them by exact `minHops` (the shortest legal route, respecting citation direction); draw one available group uniformly and then draw a challenge uniformly within it. Avoid immediately repeating the selected challenge only when another challenge exists in that group. A singleton may repeat so that rare hop lengths retain equal probability. No new or unsolvable pairs are generated.

The setup's **Maximum shuffle hops** offers the actual published hop lengths and an unrestricted option. With a cap, only groups at or below it enter the draw. Missing lengths are excluded and a single eligible length has 100% probability. The cap resets when changing collections and is restored after guided practice. Daily, direct, and pinned challenge selection, share links and race move limits are unchanged.

Current active arXiv distribution: 2: 223, 3: 123, 4: 154 (500 total). Archived original arXiv: 2: 91, 3: 28, 4: 1 (120 total). Fictional demo 2: 33, 3: 25, 4: 13, 5: 7, 6: 2 (80 total). Each available group receives equal odds, not a weighting proportional to its size.

## Numbered citation route graphs

The route graph remains a unique-paper network (not an assertion that the underlying citation direction matches the travelled direction). The start is visit #0. Each actual hop has a chronological number matching its transition timeline row, and each card shows arrival/visit numbers. Revisited papers remain one node; repeated arrows give hop numbers and traversal count. Long lists of visits/hops display an initial subset plus an additional count, with full numbers in SVG descriptions and the ordered text timeline. Dashed options are not assigned a hop number until travelled. Non-neighbor connections use row/column gutters so they cannot run behind unrelated paper cards; adjacent reciprocal travel keeps separate curved arrows. For example, Neural Representation → Neural Networks (#1), Neural Networks → Neural Representation (#2), then Neural Representation → Graph Theory (#3) routes #3 around the Neural Networks card instead of through it. Graph scroll and the ordered text equivalent remain available.

The live and results route graphs open in fit-to-viewport mode at widths up to 900 CSS pixels, constrained by both the panel width and its available graph height. This gives a complete overview without initial horizontal or vertical panning, even for long routes. Tap/click the graph to zoom around that point, or use the keyboard-accessible +/− controls; pan within the graph when enlarged and select **Fit** to restore the full overview. The controls also work on desktop, where the original native-size default is preserved. Reopening a graph or starting a new race restores the responsive default; fit mode adapts to rotation and resizing. Zoom changes only presentation, not race state, timing, visits, or scoring. The existing text route and timeline remain available when a dense overview has tiny labels.

## 4. Versioned links, rollback and troubleshooting

- Each immutable dataset filename/version is content-addressed. The manifest chooses one active version for each available corpus. Shared URL hashes encode the snapshot, challenge, time limit and optional unassisted setting. Archived versions can still be played from their original links while retained.
- Daily challenges use the UTC date and snapshot. Two visitors using different versions may see different daily challenges. For a fair independent race, share a pinned challenge link.
- To roll back, restore a known-good public manifest and corresponding payload files from Git, validate, and commit the rollback. Revert via a reviewed commit; avoid rewriting shared history. Never edit a snapshot in place. If you drop a version, its old links explicitly report that it is unavailable.
- The `starter` command regenerates the bundled collections and selects them as active. Do not rerun it on a customized production site unless you intentionally want to restore the starter versions.
- If Pages shows 404: check source GitHub Actions, repository visibility/plan, successful deployment, and actual output URL. The game is under `play/`, not the repository root.
- If the page cannot load a dataset: verify HTTPS/localhost, the manifest and payload hash, and that all referenced files are deployed. Use the supplied validator before committing. A browser cache may need a reload.
- If an export has too few reachable pairs: use a different verified seed or ingest a larger connected slice. Do not manufacture references. Start with the bundled starter while the private corpus grows.
- If a public-source update accidentally includes private information, stop publication, rotate exposed secrets, and investigate history, deployed artifacts and mirrors. A normal deletion commit does not erase the public record.

The source dashboard remains a separate **VPS** statistics export outside the Pages artifact. Lite gameplay never adds records to it. For authoritative scores and synchronized competitions of up to eight people, use the separate full Debian/VPS edition, which is not part of this repository.

## 5. Release validation and browser smoke test

The initial import passed the 6 JavaScript engine tests and 6 Python exporter tests, strict public-tree/graph validation, and JavaScript syntax checks. The included browser smoke test requires a working Chromium browser (not available in the import environment). Run it in CI or on a machine with Chromium:

```bash
python3 -m venv .lite-test-env
. .lite-test-env/bin/activate
python -m pip install -r tools/lite/tests/requirements-browser.txt
python -m pip check
python -m playwright install chromium
python tools/lite/tests/browser_smoke.py
deactivate
```

Keep the virtual environment local; it is ignored by Git. The test serves a nested project path, verifies a pinned link in a second browser context, follows an allowed reference-only race, checks timing and reading list, completes the guided practice by full-title search and direct clicks on desktop and narrow screens, checks that the popup/hat do not obstruct expected controls, verifies the exit and local costs (shortest-route penalty, share text, scoped best and timeout exclusion), tests reciprocal curved arrows, repeated hop counts, branching from revisited papers, graph toggling/results, and checks narrow-screen overflow. The smoke test also opens Explore under the nested project path, verifies directional counts against actual edges, keyboard/hover/tap details, paging, empty/invalid states, archived and demo switching, hash-failure recovery, mobile fit/zoom, keyboard list access, touch, 200% text and storage isolation. The Pages workflow runs validation, unit tests, JavaScript syntax checks, and the Chromium smoke test before deployment. The full Docker/VPS service is not included in this repository.

### Public publication safety gate (S-01)

The dashboard's public validator enforces strict types, fixed definitions, bounded
records, at least five qualifying rooms per aggregate and ten attempts for hardest
targets. It checks consistency of publicly claimed counts and detects obvious
private identifiers in metadata; it cannot establish uniqueness, consent,
publication rights, or complete absence of private data. The current production
gate deliberately rejects **all nonempty statistics**, including structurally
valid rankings and aggregates. Do not remove the gate, lower thresholds, or
enable unattended publication until S-02–S-05 are verified and the owner reviews
the private export procedure separately.

Before any new public snapshot: review the exact staged artifact and diff,
confirm public bibliographic attribution and excerpt rights, check allowed fields
and detect unexpected private/credential-like text. For future statistics,
independently count distinct eligible rooms, attempts and finishes from the private
source; verify explicit opt-in and reviewed pseudonyms for player rankings.
Exclude all identifiers and private evidence from public files and retain any
review record outside the public repository. Do not mistake a checksum for consent.
Small cohorts also present residual reidentification risk even at the thresholds.

If a suspected leak is found: stop publication, privately notify the owner,
revoke/rotate exposed credentials, review history and generated artifacts, and
coordinate appropriate removal/republication. Do not print the value in CI or
public issues. A deletion commit alone does not erase historical exposure.

### Release safeguards (S-02–S-05)

All pull requests, including documentation-only proposals, run the `validate`
job. It checks the exact proposed merge revision and verifies both parent SHAs.
Main pushes only deploy on relevant paths; the production job refuses a moved
ref. GitHub's settings must independently enforce the required check on a current
base, review policy, no force-push/deletion and controlled bypass. The repository
owner must configure and verify these controls, push protection, secret scanning
and author-email privacy; workflows alone cannot enforce branch protection.

The checkout is scanned before installing dependencies: a text-only tracked-file
policy and Gitleaks 8.28.0 (official Linux x64 release asset pinned by SHA-256).
Reports are withheld from public logs; privately investigate failures. This
covers the proposed tree, not historical intermediate commits, and is not proof
of absence of secrets. Review commits before pushing and arrange a private
history scan. Keep all private sources outside the checkout. The four Actions
are pinned to upstream commit SHAs; review updates deliberately and rerun CI.
The existing Playwright version is pinned. Review scanner and workflow
dependency versions and hashes alongside dependency updates.

Both Pages documents use same-origin CSP meta policies and no-referrer. Paper
links must match canonical DOI/arXiv/OpenAlex destinations. A meta CSP cannot
enforce frame-ancestors; actual anti-framing headers would require separate
hosting or proxy review. No new tracking or external runtime dependencies.

### Engine optimization and directed-route recovery (P-01–P-03/U-01)

Legal moves use existing adjacency sets; sorted neighbors and normalized paper
search text are cached per graph/model. Visible links render in bounded pages;
show-more appends instead of replacing existing buttons. Normal filters schedule
one paint-frame update; guided practice remains immediate. Identical route graph
renders are reused. Very large diagrams (over 250 nodes or 1,000 edges) show a
clear fallback to the full result timeline instead of creating an oversized SVG.
Bounded streaming enforces manifest and snapshot limits, cancels excessive and
superseded downloads, and preserves SHA-256 integrity verification. A reverse
reachability check warns of irreversible directed detours without revealing the
optimal next step; restarting is an explicit new race with a fresh timer.

Run `node --expose-gc tools/lite/tests/benchmark_engine.mjs` for all published snapshots, synthetic 10,000-paper hub and 100,000-edge graph, and 10,000-hop report timings. Browser smoke generates a temporary, hash-pinned fixture at the supported graph cap, exercises desktop and 4× CPU-throttled 360px mobile Chromium, checks bounded results and export, and prints descriptive timings. See [performance evaluation](PERFORMANCE_QA.md). No hard CI milliseconds threshold is assumed; real-device profiling remains recommended.

### Accessibility and record scope

The route diagram includes a keyboard-operable **Text route graph** alternative with start/current context, directed edge counts, available choices, backtrack markers and 40-direction pagination. The complete sequence and timing remain available in the paginated results and downloadable text dossier. Keyboard activation of Show route graph focuses its text-summary control; Back to citations returns focus to the filter. Current-paper changes are announced politely; the timer is not an every-tick live announcement. The scores and history labels snapshot identity, challenge, duration and mode, distinguishes historical cost formulas, and explains that ghost pace compares elapsed timestamps rather than cost.

Automated browser QA covers 320/360/390px and landscape, keyboard selection from review to report, both palettes, contrast of semantic text and focus tokens (4.5:1 text, 3:1 focus), no document overflow, 200% root text scaling and graph fit/zoom. This is not a full WCAG certification. Manually verify actual screen-reader announcements and focus order, native mobile pinch/browser zoom with large system fonts, and hardware touch on iOS/Android before claiming accessibility conformance.

### Mobile layout and navigation (M01–M05/U-02–U-05)

Narrow screens keep a compact sticky timer, hop count, shortest route, destination
and quit control above the scrollable citations. The header is temporarily static
during guided instruction to keep highlighted controls accessible. Touch/pen
navigation never deliberately reopens the search keyboard on a hop; keyboard and
desktop navigation retain focus support. Exiting guided practice or returning
home after review restores the previous collection, challenge and time limit.
Mobile viewport emulation and actual emulated touch cover width, no page overflow,
sticky context, race completion and restoration. Real iOS/Android, WebKit/Firefox,
screen readers, zoom/keyboard and manual visual checks are still required before
claiming the entire mobile release specification is satisfied.

### Bounded read-only SQLite export (P-04)

Metadata and explicitly opted-in abstract reads now use parameterized batches of
128 IDs from the already selected corpus. A bounded 64-entry neighbor cache
reduces duplicate queries without retaining the whole private database. The
read-only transaction, source restriction, deterministic graph limits and public
validation remain in place. A synthetic 260-paper test observes three metadata
and three abstract queries rather than 260 each, confirms deterministic repeated
output, and verifies the database bytes did not change. No private database,
index or schema was inspected or modified. Representative query plans, runtime
and peak memory still require an authorized private backup and local, private
profiling before increasing export sizes.

### Pages artifact availability and retry

Each production workflow attempt uploads a uniquely named artifact
(`github-pages-<run-id>-<attempt>`). Before deployment a bounded poll checks the
Actions artifact metadata for exactly one non-expired artifact with the precise
upload output ID. This prevents deployment of an earlier attempt or ambiguous
same-name artifact after a retry. The deploy job has only read access to Actions
metadata in addition to its existing deployment permissions; no new write
privileges are granted. A failed availability check stops publication without
changing the current Pages release. Retry a failed job after checking status.

## Progress and achievements

Career progression uses the independent, browser-local `research-race-lite-progression-v1` key, with a bounded 2,000-entry ledger keyed by pinned public snapshot and challenge ID (not duration or hint setting). Each unique challenge earns 25 XP per verified shortest hop, clamped to 50–150; a first optimal finish adds 50 XP once. No retroactive XP, XP for modified/private/fictional tasks, or changes to Race Cost. The seven fictional ranks unlock at 0, 200, 600, 1,200, 2,200, 3,600 and 5,500 XP. At capacity existing entries can still earn their optimal bonus; new entries do not displace old ones. Malformed or unavailable storage is handled without affecting the race. Career reset is independent of scores.

### Achievement tracking

The independent `research-race-lite-achievements-v1` key stores only the four one-time flags, at most ten distinct optimal challenge keys, 50 public paper IDs and seven unique UTC daily dates. A win updates milestones once; repeated visits and duplicate days do not inflate counts. Speed Scholar measures total elapsed time (at most 30 seconds) on a challenge with a four-hop optimum; a fast legal detour can qualify, but does not award an optimal-route milestone. No Assistance requires target hint off, no manual hints and no actual rescue removals. The daily badge uses the deterministic daily challenge for the pinned collection and UTC date at start, regardless of whether the player selected the Daily button or independently chose the matching challenge. A run crossing UTC midnight belongs to the UTC start date. No previous results are inferred; the current public graph lacks structured discipline labels, so the proposed interdisciplinary achievement awaits audited discipline metadata. Resetting achievements does not reset XP, scores or bibliography.

## Personal ghost

The separate local `research-race-lite-ghosts-v1` store keeps at most 64 fastest replays (ties favor fewer hops) of at most 256 timestamped hops each, scoped by snapshot, challenge, time limit and final-paper hint; mode is part of the scope. It stores monotonic elapsed milliseconds and assistance flags, not paper identities or route choices. Ghost selection is optional and freezes a copy of the previous fastest record when Play starts. Live progress is the number of ghost timestamps reached; differences match ordinal hops and do not claim geographic/graph distance. The finish report compares total times and a bounded split table. No timed-out, abandoned, Blind Navigation or fictional runs are recorded. Local users can clear ghost data without removing their leaderboard or academic career. Friend replay import and live multiplayer are not included.

### Visual ghost cursor

Visual recording is a separate, per-race opt-in in challenge review. It requires valid save policy and Web Locks; fictional/demo runs, Blind Navigation, timeouts, abandoned races, routes longer than 256 hops and visual-assisted runs are ineligible. A recording starts only when Play starts and writes only after the actual completion passes the existing evidence replay/save. The same origin-level write lock and reset epoch protect the visual store against concurrent updates and reset resurrection. Removing private papers/citations purges visual traces for every private snapshot; Clear personal ghosts clears timing and cursor data, Clear all verified evidence clears cursor data too, and the privacy inventory/export/delete-all includes the new key. Policy changes or cursor-store changes from another tab stop the in-memory recording/replay; the race remains assisted if visual playback was selected.

The store `research-race-lite-visual-ghost-v1` is separate from the sealed evidence ledger; visual traces never drive score, progression, badges, official timing records or server ranking. Each entry contains an exact version/challenge/duration/hint/modifier scope, elapsed finish milliseconds, a compact route of numeric sorted-snapshot paper ordinals and arrival ticks, and packed cursor samples. Frames use six bytes: 14 bits for the 100 ms elapsed tick, 2 kind bits (move/click/tap/hide), an 8-bit hop index, a 14-bit anchor-paper ordinal and two 5-bit coordinates relative to the card. Base64 adds one third overhead (8 characters/sample); the route uses four bytes per visit before Base64. Movement/leave frames coalesce within a tick and unchanged positions are omitted. Only actual citation-card interaction is captured; keyboard selections, filter input, absolute coordinates, device identifiers, names, mouse activity outside cards and network telemetry are not recorded. No generic trail or off-card pointer visualization.

Maximums: 9,257 packed samples, 256 hops, 8 traces, 250,000 stored characters (roughly 500 KB UTF-16 plus key). Decode rejects malformed, oversized, out-of-order or incompatible values. The fastest cursor-recorded finish per scope is retained; oldest scopes may be evicted to fit the global character cap. Old timing-only evidence stays intact, but cannot supply historic cursor positions. A cursor recording is untrusted local practice data, not a proof of play.

Replay resolves numeric anchors against the exact pinned graph and the current visible legal card. It checks the full chronological route prefix and hop, hides on divergence, filtering, missing links or when the recording finishes, and does not inject controls, click or scroll. Click/tap pulses expire after about 400 ms. Visual opacity is per session (20/30/45%, default 30%); marker is aria-hidden and pointer-transparent. Both timing and visual comparisons may be enabled independently; the timing ghost may be a different run. Keyboard and mobile players can use the normal citation controls unchanged. Visual replay from the first moment labels the run assisted and disables prediction/score rewards; the engine's cost calculation and evidence creation both reject the visual-assisted flag. Retry of a visual run remains assisted or returns to review if the trace is unavailable. The server reference is unchanged and does not accept or use these traces.

## Challenge modifiers

A modifier is a closed enum (`standard`, `references`, `citing`, `no-repeats`, `limited`, `blind`, `hardcore`, `historical`). Standard preserves the existing canonical challenge and its share URL. Modified challenges derive directional minima from immutable adjacency sets; Historical additionally rejects unknown years and years after 2019. The engine validates permitted transitions, disallows revisits when required, and records the final hop before returning an unscored `failed` result for exhausted budgets. Limited Hops accepts a prediction no greater than the smaller of twice the optimum or the budget. The restriction-specific dead-end check considers prior visits, historical years, and remaining hops. Manual link hints/rescue are disabled where their unconstrained ranking would be misleading or the rule forbids assistance. Hardcore also prevents target highlights and returns; Blind hides the live shortest metric and ghost. Standard guided practice and archived links retain their semantics.

The pool is filtered before listing, daily selection and equal-length Shuffle. A modified share fragment adds `modifier=<enum>`; invalid or duplicate parameters are rejected. No personal collection sharing. Scores use score v6 but each modified category is projected in memory using the existing bounded leaderboard schema under `research-race-lite-leaderboard-v1-<modifier>`, never the Standard key or legacy migration. The Scores and history selects categories explicitly; Clear removes all mode leaderboards, not career or ghosts. Ghosts use the same mode in their timing scope, excluding Blind. XP and achievements are Standard public-race-only. The 2019 cutoff and +2 hop budget are initial fixed balancing decisions. Interdisciplinary restrictions require verified paper-level subject metadata and remain deferred.

The independent engine audit checks every challenge in all three retained datasets against an independently constructed directed/restricted BFS for every modifier. It also checks illegal transitions, exhaustion, restricted assistance, share validation, scope isolation and standard regression tests.

### Defensive browser validation

Public graph indexing checks paper, edge and challenge bounds before allocation, rejects duplicate or malformed edges and invalid challenge distances, and reuses the verified snapshot model. The public statistics download is independently bounded at 256 KiB and 100 rows per table. Invalid or oversized share fragments and ambiguous DOI paths are rejected. Clipboard fallback text is cleared when dismissed or when navigating away; a delayed permission error cannot restore text into another screen. This does not erase the operating-system clipboard after a successful copy.


## Local race evidence (phase 1)

A completion is replayed with the trusted, version-pinned model, original duration, modifier, target-hint setting and prediction. The evidence includes a client UTC start time, ordered destination IDs with exact relative elapsed times and a backtrack flag, and manual hint events (move ordinal and elapsed time). The same engine validates citation adjacency, backtracking, historical cutoff, no-repeat rules, hop budget, time limit and automatic rescue. Race Cost is recomputed; no caller-supplied cost, achievement or XP is accepted as evidence. Bound evidence to 1,024 moves; invalid or oversized evidence cannot award records, but the result remains available. Fictional practice is excluded. No network or credentials are introduced; a browser owner can still fabricate rule-consistent evidence.


### Evidence-backed records (phase 2)

The browser writes a single bounded local ledger under `research-race-lite-evidence-v1` (1,000 completions or 1.5 million characters, whichever is reached first). Each completion stores its pinned snapshot, challenge and rule settings, UTC start time, ordered paper IDs, relative transition times and hints, never titles, author names, free text, credentials, or remote telemetry. Personal collection IDs remain local. Scores, favorite linking papers, ghost timings, public XP and achievement milestones are re-derived in memory from eligible replayed records; legacy aggregate keys are read only for separately labeled archived summaries. They cannot be authenticated retrospectively. Neither unavailable archived snapshots nor malformed or duplicate evidence counts. No record is silently evicted: a full ledger refuses new entries and reports that fact. Players can reset any category independently (shared evidence is retained only for remaining categories) or clear all verified evidence and legacy records. Explicit bibliography clearing removes its local evidence; edits invalidate unavailable older collection versions. This intentionally changes the displayed progression baseline for existing players who have no replayable evidence.


### Managing saved finishes

A result receipt confirms the local write or explains why it failed. Settings → Local data & privacy shows the history count and text usage. At 90% of either limit, the receipt and Scores and history also flag capacity. Export a private JSON copy before removal. There is no built-in restore. Review removal recalculates XP and badges without writing. Confirmation removes the selected race and recalculates scores and timing ghosts. Cursor recordings are separate. A stale selection is rejected after another tab changes history. No finish is automatically discarded.

Appends verify every existing row but seal only the new entry. Replay can extend a copy of the previous in-memory result only for an exact, previously verified prefix with the same catalogue and local collection. Changes to older rows, resets, unavailable snapshots and page reloads take the full replay path. The format and both caps are unchanged.

### Local integrity seal (phase 3)

The evidence key now uses schema 2: each row contains its evidence, retained categories, previous SHA-256 digest and own digest; the envelope stores the final digest. All are checked before replay. A bounded v1 evidence ledger can be sealed once (aggregate-only history is never converted); a separate non-secret format marker prevents accidental v1 downgrade. If the chain fails, the whole ledger is excluded and writes stop until the player explicitly clears all evidence. This avoids silently rewriting corrupted history. A user who controls browser storage and code can recompute the unkeyed chain, restore a complete earlier valid snapshot, falsify client timings, or remove the marker. It is not a signature, identity proof, or server anti-cheat. No encryption key or token is shipped. Web Locks serialize supported multi-tab ledger mutations and resets. The evidence module retains an internal same-context queue for isolated unit tests and non-app use; the browser application requires Web Locks for all writes and remains read-only when unsupported. Reuse unchanged verified projections across setup rendering; archived model availability can trigger a retry.


### Server-only reference (phase 4)

See [ranked server reference](RANKED_SERVER_REFERENCE.md). The reference uses the production rule engine from Node, but the reverse dependency does not exist: Lite never imports it. It requires verified authentication, independently digest-verified graph snapshots, durable atomic session storage and server-observed timing; no production adapters, endpoint or credentials are provided. The strict Pages allowlist excludes the server source. Use it only as a future implementation starting point, not as a deployed or fully production-secure service.

New replay evidence pins cost version 5. Existing evidence without the optional cost-version field is replayed with v4; its original SHA-256 chain bytes remain valid and its cost remains historical. Older aggregate-only records remain archived, unverified and excluded from replay-backed totals.

The outer app-wide local data lock wraps evidence mutation and preference/epoch resets; the evidence store retains its own inner lock and SHA-256 integrity checks. New rewards are projected only from replay evidence, never from writable aggregate archives. Privacy export includes the bounded evidence ledger, its format marker and archived category keys. If corruption prevents a selective private-evidence purge, clear all verified evidence first; bibliography content is not silently removed while its evidence remains.

### Browser Back and Forward

Idle menu, settings, career, scores and history, catalogue and public challenge review use same-document history. Back/Forward restores the screen or verified pinned challenge, without starting a race. Private review state keeps no paper identifiers in history or URL and can only reuse the in-memory selection. During guided practice and a running race, same-document Back/Forward reinstates the current guard and asks before leaving; cancellation keeps the same timer, moves and prediction. A full reload, browser close or leaving the origin still discards the in-progress race (no score), and browser history never restores a running timer.

### Reproducible validation

CI pins Node 22.23.5 (the actual version from PR #43) and Playwright 1.52.0 plus its three upstream pinned runtime dependencies. The committed requirements file serves local installs too. CI checks the resolved Python environment and logs version information, syntax-checks every Lite module and prints descriptive graph benchmarks without timing thresholds. GitHub-hosted Ubuntu system libraries and runner images remain managed by GitHub; this is version-pinned validation, not a hermetic bit-for-bit build. Review upgrades periodically in dedicated tested PRs.

Ghost timestamps from qualifying finishes are saved automatically only while automatic race saving is enabled. The timing ghost checkbox opts into replay comparison, not cursor recording; the separate visual recording checkbox is always an explicit opt-in.

## Optional self-hosting on Debian 13

The [VPS runbook](../deploy/vps/README.md#debian-13-production-checklist) serves the same static Lite game under `/play/`. Published graph snapshots are validated at build time and shipped with the image. Updating the data requires a new reviewed release. No live ingestion, shared scores, account service or private export runs on the server. GitHub Pages retains its own deployment workflow.
