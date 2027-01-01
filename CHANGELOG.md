# Changelog

## Unreleased

- Give Library Mode the full viewport. Show one action in reach, move citations and the floor plan into a journal, and group settings in a pause menu. Smooth edges with native WebGL anti-aliasing and prefiltered textures. Stop rendering while paused and scale resolution inside each graphics budget.

- Cast volumetric light through tall stained-glass windows in all seven libraries. Illuminated dust, floor patterns and pendant lighting follow an accelerated day, local clock or fixed time. Reduced motion starts with the sun and dust still.

- Add an untimed 3D Library Mode to Lite with seven rooms, first- and third-person navigation, a glowing trail and shelf retrieval using the public arXiv graph. Three animated scholars in weathered robes offer stack clues. Fine dust catches lantern, pendant and jewel light. Connected-paper labels and dead-end returns follow standard race rules.

- Preserve a pending switch to solo when a waiting-room tab becomes visible during a queue refresh.

- Reuse the academic snapshot when a player opens a pinned Lite challenge from the VPS main menu.

- Explain the first citation choice and let waiting players switch directly to a five-minute solo race.

- Verify the Online Solo, Multiplayer and Custom entry pages and the shared race module during a combined VPS release.

- Read each room roster once per poll and send fresh standings without repeating unchanged citation choices.

- Defer the Lite dataset on the VPS main menu and reuse the authenticated race state after one-tap Online start.

- Preserve zoom, page and keyboard focus when inspecting the current paper in the Online citation graph.

- Show the anonymous 1v1 queue size when opening Multiplayer and during existing queue updates.

- Bring the first Lite citation into view, identify revisited papers and return to the new title after a long touch scroll. Group optional mobile controls under Views and hints.

- Compact the Online race header on phones and reveal author details on demand.

- Show the destination and current paper together in Online races. The citation view and hint sit above a wider list with two desktop columns and one mobile column.

- Show the hop cost of a return in Subway Transit, retain the journey while filtering departures, and name the Online dead-end return destination.

- Show a full-room message and a link back to multiplayer options when a private room reaches six players. Clear the warning when the player opens another invitation or edits the room code.

- Restore the Online paper graph on browser Back without running a blank search when the player was only browsing connections.

- Confirm one Online hop at a time when players tap twice or a room refresh is underway.

- Keep an Online room invitation available to retry when another tab has an active game.

- Return directly to an active Online race or multiplayer room from the explorer’s conflict message.
- Show Research Race Online in the header and browser tab on the Online-enabled VPS main menu. Local Play keeps its Lite label.

- Use the small Online activity summary to show and confirm Resume on the shared main menu.

- Load Online score history when the player opens it, without fetching a live citation route.

- Show a small page-turning book during foreground loads in Lite and Online. Reduced-motion mode shows a still book.

- Keep the Online citation graph’s zoom and scroll position when returning from a linked paper. Bring the focused paper into view after a screen resize.

- Limit private VPS rooms to six players including the host and show occupancy in the lobby.

- Release an anonymous duel room when both guest identities have been deleted or expired.

- Put citation direction directly below each paper title and display year and authors together in Lite and Online.
- Keep the current Online explorer page and route segment when a request fails so retrying shows the next set of papers in order.

- Restore both papers and the confirmed Online route when returning from Lite, including on the first visit to Between papers.

- Let Online players refresh and resume the same race if its first state read fails.

- Show the previous paper after each Online hop. The complete timeline is available in the post-race dossier.

- In Between papers, keep the latest search and endpoints after returning from a paper. Reload waits for Find path after an endpoint or direction changes.

- Load only the fictional demo when entering Lite guided practice from the Online guide.

- Return to the main menu from the Research Race Online banner on every Online page. The account page links to the active paper explorer and labels the Lite practice and bibliography links.

- Open the active Online paper catalogue directly from the VPS main menu. The static menu labels its browser catalogue as Lite.

- Carry the current explorer mode across when switching from Online to Lite.

- Prepare a 123,990-paper Online catalogue with 991,607 citations and 35,000 playable links.

- Send “Choose a challenge” to the Online play menu, give the walkthrough link its own row, and shade guided practice in Reading Room green.

- Keep a custom race’s pace comparison on reconnect, resume daily challenges on the Solo Race page, and reuse reachability results between moves.

- Honor the saved Custom race pace preference on the server when a player reconnects.

- Resume local races after a same-tab reload with the original route, rules and deadline.

- Keep saved timing ghosts with Lite and ship the shared pace helpers to both games.

- Restore the starting paper to view on mobile, jump directly to a citation, filter custom challenges, and resume timed races from the Online account page.

- Open Solo Race, Multiplayer Room or Custom Races on dedicated pages. Share private room invitations from Multiplayer Room using native share, clipboard or manual copy.

- Keep the current paper results and paging controls available after a failed Online search request.

- Restore the Online paper search and results page with Back, and offer a way to recover when a bookmarked paper is unavailable.

- Open catalogue graph nodes with Enter, browse with arrow keys, and restore the focused paper and scroll position when returning to explorer results. Show citation direction on each race choice.

- Page through six Dungeon doors with Left and Right, or enable scaling to show up to 24 citations per page.

- Require a new challenge selection when a shared Online race link is invalid or retired.

- Show hop history during races and add a separate confirmation button beneath the Branching Tree preview.

- Play another private race in the same room with the friends who mark themselves ready.

- Expand Fog Atlas rows and columns for papers with more than ten playable citations. Tiles show mock compass bearings in Lite and online races.

- Open catalogue hubs and paper choices immediately, bookmark a paper in its edition, and reach guided practice and browser bibliography settings directly from online play.

- Start a five-minute ranked race or resume the current game from the main menu on an online-enabled VPS.

- Use the Lite reading-room controls throughout online play and citation exploration. Inspect a graph node, zoom its neighborhood, or follow a paper from any explorer result.

- Open the VPS and Pages at the six-choice Lite menu. Local Play includes quick and custom races, and Online Play opens a lobby with Solo Race, Multiplayer Room, Custom Race and a citation-view dropdown. The player name opens account controls at the top right. How to Play includes an online walkthrough with a highlighted practice hop.

- Support direct HTTPS on the assigned public IPv4, including clients that omit SNI and verification of the standard public redirect.

- Fix catalogue imports when a long paper title or author list reaches the length limit at a space.

- Add direct public HTTPS launch before optional Cloudflare, with explicit edition selection, DNS/IPv4 preflight, independent trusted-TLS and public route checks, offline tests and operator handoff.

- Add opt-in 15-minute single-stage constrained soak workflow, validated load stages and browser privacy-deletion smoke, with explicit real-host launch gates.

- Add guarded immutable catalogue rotation with streamed trusted digest, stopped-service check, same-filesystem atomic promotion and previous-inode retention.

- Add online privacy notice, configurable operator contact URL and confirmed authenticated self-deletion for anonymous live data.

- Route the VPS root to the full online menu only when ONLINE=1; preserve static Lite and verify both root profiles.

- Record backup release revision, serialize native backups with releases, and add non-destructive checksum/schema/integrity restoration rehearsal.

- Add lightweight periodic readiness/resource/backup monitoring and systemd journal alerts; document independent external uptime escalation.

- Reject incomplete Online identity and catalogue-health responses during VPS release verification.

- Add explicit loopback-only Cloudflare Tunnel release profile, preserving the public HTTPS cookie origin and trusted proxy boundary; retain direct rollback.

- Integrate the opt-in SSH-preserving Debian guard, timed firewall rollback, review instructions and isolated network-namespace QA.

- Add mount-ordered systemd startup and local-only start/stop actions; bound production online crash restarts and preserve attached-disk fail-closed checks.

- Add offline catalogue release manifest and secure transfer runbook (including explicit synthetic rejection, whole-file digest and edition pin).

- Add production release gate, serial deployment lock, host headroom checks and exact approved catalogue version verification.

- Add a rate-limited, authenticated active-edition online explorer for hubs, individual-paper citations and shortest routes with paginated one-hop neighborhoods, fit and zoom; keep the private full catalogue out of the web API.

- Integrate the pending offline catalogue and indexed, read-only bounded race editions with the current Lite-parity online features; preserve version-scoped scoring and private progress.

- Add the UTC daily challenge, server-computed private research career and seven achievements for anonymous browser identities; bound state and prevent repeat XP farming.

- Port Branching Tree with authenticated, bounded, read-only server previews restricted to opted-in unranked custom races and the existing assistance restrictions.

- Port Fog Atlas, Subway Transit, Retro TUI Dungeon and Knowledge Graph to online racing with the same Lite renderers, responsive theme, gallery and server-owned Fog lock.

- Add online citation search, paginated authoritative hop history and a shared zoomable route graph with reciprocal travel and legal frontier markers.

- Add server-validated custom solo challenge setup, equal-hop shuffle, duration, modifiers, hints, hop prediction and v6 score breakdown. Isolate custom scores from standard anonymous rankings with an additive SQLite migration.

- Match the VPS online menu to the Lite library palette, with responsive settings, same-origin tutorial/explorer links and separate solo/anonymous/private controls.

- Integrate the pending anonymous VPS series with the current Lite baseline; preserve static hosting, off-host images, bounded online queue, server verification, backup/health tools and Node 24 CI. Document parity and staged review.

- Rework Fog Atlas as a theme-matched 3×3 citation compass: show local paper titles and legal-link count, fog unused cells and any unexplored neighborhood beyond the current paper, re-center after every hop, pin the legal return opposite travel, and support eight exits per page with arrow-key and touch navigation.

- Make Fog Atlas a true blind-frontier exploration presentation: reveal unknown paper identities only after travel, mark visited/return tiles, disable hidden-title filtering and cursor ghosts, restrict the live graph to revealed choices, and lock the selected view for the race. Gallery entry defaults the optional target hint off; scoring and public data remain unchanged.
- Improve responsive mode layouts, move navigation controls before dense choice banks, compact journey history, keep Branching Tree inspection actions above siblings on narrow panels, and return touch players to the current paper after a hop. Add desktop, portrait, landscape, theme and discovery regression coverage.

- Tab through the six Lite mode cards in their displayed order.

- Add a dedicated Other game modes gallery to the home menu with five themed selectable cards. Quick Play and new Custom races explicitly start in Classic list.

- Reduce static asset requests when changing rooms or graphics quality in 3D Library Mode.
- Preserve alternative navigation context when no choices match a filter, improve keyboard paging and dungeon arrow-key handling, center single graph nodes, connect subway journey stops, and avoid repeated route scans or full exit-bank copies. Suppress branch projections immediately before automatic rescue.
- Compact the README into core and alternative mode overviews; retain detailed gameplay and deployment guidance in docs/GAMEPLAY.md. Expand desktop/mobile gallery and empty-filter regression coverage.

- Add Knowledge Graph as a browser-local alternative citation view. Displays clickable labelled nodes around the current paper and a persistent recent travelled path. Revisited nodes are marked; repeated trips and backtracks remain in history. Pages make high-degree papers manageable without bypassing legal choices.

- Add Retro TUI Dungeon as a browser-local alternative citation view. Uses a top-down terminal-style room and arrow-key exits, with the previous legal matching citation pinned as a marked entrance door on each page. Large citation neighborhoods are searchable and paginated; unavailable return links stay informational.

- Add Branching Tree as a browser-local alternative citation view. Inspect a one-hop candidate without committing, with a centered travel button and muted alternatives. Previews disclose at most six legal prospective next links; they are disabled in Blind Navigation, Hardcore and when link assistance would affect the preview. The timer continues and scores are not reclassified; the preview provides extra information compared with Classic list.

- Add Subway Transit as a browser-local alternative citation view. Builds a chronological train line of your actual travelled stops and distinguishes references (papers this article cites), citing papers (papers that cite it) and mutual citations. Visited stations remain marked.

- Add Fog Atlas and the tab-local citation view selector. Retain the classic list, scoring, existing legal links, dataset versions and static deployment.

- Center the Lite footer attribution beneath the home menu on desktop and mobile.

- Document first installation, preflight checks and rollback for the combined Debian 13 release (#76 and #77).
- Package the validated Lite game in a non-root Caddy container with a loopback smoke test.
- Add Debian 13 installation, HTTPS release checks and rollback to a retained local image.

- Show larger Start and Destination bullets in Custom race, separate rules from papers and tuck author and year details behind a summary.

- Open Lite directly from the Pages root. Exclude the VPS rankings page, statistics snapshot and dashboard script from the deployed site. Keep local scores and all three exploration modes.

- Offer a negative-score Auto-resolve after nine unsuccessful hops, separate from link rescue.

- Show higher-is-better v6 points and deduct 50 more per extra hop. Preserve v4/v5 replay and costs.

- Add Automatic, Mobile and Desktop game layouts in Settings. Adapt to orientation during play, remember manual choices locally and include the preference in export and reset. No dataset or scoring changes.

- Simplify guided practice setup to show one progress counter, the route and Play.

- Require both Quick Play and Custom race in desktop and touch browser checks. Document the first-race options and how to verify the Pages release.

- Keep a single mobile citation within easier reach by hiding the empty filter.

- Quick Play starts a random standard race immediately from the active public academic collection. You get five minutes and a final-paper hint. Choose Custom race to set options or use your own bibliography.

- Simplify the Lite menu, race setup and Settings with compact defaults and native progressive disclosure for collection details, modifiers, shuffle caps, predictions, ghosts, scoring/sharing, privacy and bibliography. Keep selected advanced states and blocking warnings visible; preserve race rules, URLs, defaults and storage. Regenerate the walkthrough and exercise keyboard, touch and collapsed-control regressions.

- Publish a monotonic citation-render completion signal and busy state, synchronize walkthrough capture with the committed render, and retry only transient read-only DOM detachment at most three times. Add regression tests for rapid filters, cancellation, pagination and bounded failures.

- Add a captioned real-game walkthrough with an inline README animation, playable MP4 on Pages and repeatable browser capture/encoding; keep media generated and validated in CI rather than committing binary assets.

- Add opt-in compact visual ghost cursor recordings and card-relative low-opacity assisted replays, with pointer/tap markers, exact route matching, versioned storage caps, privacy lifecycle and no competitive rewards from visual playback. Preserve timing ghosts and existing scores.

- Add between-paper shortest-path exploration using linear-time BFS and one-hop neighborhood collection, with directed relationship arrows, bounded route segments and adjacent pages, searchable endpoints, fit/zoom, and no race or storage changes.

- Add individual-paper citation exploration with verified-catalogue search, directional graphs and paper lists, reciprocal edges, direct links from the hub explorer, paged results, mobile zoom, and public pinned paper URLs.

- Reduce large browser-local evidence replay blocking by reusing validated in-memory score boards and scheduling replay in short slices. Reject stale projections after local data changes; preserve scoring, integrity and record limits. Add mixed-version differential tests and a 1,000-record benchmark.

- Add read-only citation hub exploration from the public landing page and game menu with verified public catalogues, selectable incoming/outgoing/distinct link threshold (default 4), bounded directed graph pages, hover/focus/tap paper details, fitted/zoomable mobile graphs and an accessible ranked list. Preserve race state, scores, local privacy and immutable datasets.

- Complete audit measurement coverage with comparable indexing-memory samples, Chromium heap/DOM diagnostics, and browser opt-out, export, delete-all and unsupported-Web-Locks regressions. Clarify replay-backed versus archived data.

- Add isolated, tested server-side ranked verification reference requiring real authentication and atomic session adapters; explicitly unused and excluded from Lite publication.

- Seal the local evidence ledger with SHA-256 links, fail closed on corruption or downgrade, provide explicit recovery and serialize supported cross-tab writes.

- Derive XP, achievements, lending-log records and ghost timings from replay-validated browser-only evidence; archive older aggregate-only history separately, retain independent resets and reject duplicate records.

- Replay completed real-paper races against the verified citation graph before recording local rewards; validate moves, hints, modifiers and timing with bounded evidence.

- Pin CI Node and browser-test runtime dependencies, check the installed environment, syntax-check all Lite modules, and publish descriptive benchmark output without brittle timing gates. Record verified desktop/throttled mobile measurements.

- Center the Lite menu and its labels, move the library artwork to the upper right, and use plain names for paper connections, scores, history, progress and achievements. Preserve existing links and browser data.

- Add guarded same-document Back/Forward for idle navigation and challenge review, prevent history navigation from silently resetting an active race, and verify speed, assistance, backtrack and UTC daily badge boundaries.

- During a race, open Paper details for authors and excerpts or Hop history for your previous steps. Both start closed so the current title and citation choices stay easy to find. The route graph remains directly accessible.

- Clear filter restores the current paper’s choices without taking a hop. Link hints apply to the entire list, so clear the search before using a hint. Each use adds 50 to Race Cost.

- Add a keyboard-readable graph alternative with bounded direction pages, improve focus contrast and narrow-screen reflow, announce current paper changes, and clarify leaderboard and ghost scope. Extend keyboard/mobile/contrast checks.

- Results show the outcome, time, hops and Race Cost up front. Open Cost breakdown for scored runs, Transition timeline for individual hops, or Reading list and download for the complete dossier.

- Bound long result timelines and dossiers with accessible pagination, defer ghost split work until expansion, summarize long SVG labels, and add full plain-text dossier download. Benchmark published and maximum-size synthetic graphs; exercise desktop and CPU-throttled mobile Chromium.

- Serialize cooperating tabs’ local writes and resets with Web Locks, prevent stale race saves after resets, provide save opt-out, storage inventory, JSON export and delete-all, and purge private collection records when bibliography content is removed. Unsupported browsers are read-only for saved data.

- After a win, the result tells you whether you matched the shortest route and how many extra hops you took. Race this challenge again starts a fresh attempt.

- Introduce Race Cost v5: show a positive time reward that decreases as elapsed time increases, correct the unassisted credit to reward faster finishes, preserve historical v4 best scores separately and keep assistance and prediction penalties.

- Document the P1 security and publication control verification from PR #35, including owner-only ruleset, secret scanning and historical scan sign-off. No runtime or repository settings changed.

- Add seven independently solvability-checked challenge modifiers with directional/visit/year/budget enforcement, separated local leaderboard scopes, modifier-aware share URLs and balanced Shuffle, and preserve the Standard tutorial/score experience.

- On a phone, See choices moves focus to the first available paper without choosing it. You can scroll back to review the current paper. The timer continues.

- Add optional personal ghost races with scoped fastest replay times, live hop counts and post-race split comparison. Keep paper identities hidden and preserve Race Cost, practice and local privacy.

- Add seven local academic achievement badges with progress indicators, newly unlocked badges in race results, bounded unique paper/challenge/day retention and separate reset.

- Add a browser-local academic career with seven fictional ranks, unique-challenge XP, one-time optimal-route bonuses, a career screen and post-race feedback. No changes to Race Cost or public data.

- Harden local bibliography and copy privacy, reject malformed graph/DOI/share data, and bound dashboard responses. Refresh personal collections across tabs without changing an active race; reduce repeated graph indexing, shortest-path searches and leaderboard decoding. Add regression tests for these cases.

- Add a dead-end backtrack action that returns to the previous unresolved paper without resetting the timer or removing the detour. Count the return as a hop, mark it in the route history, timeline and graph, preserve scoring and leave restart optional.

- Replace full-race-attempt forecasts with optional, bounded per-race hop predictions (shortest route through twice its length). Race Cost v4 gives at most 25 exact credit, adds 25 per absolute hop of over/under error up to 150, prevents negative cost, and migrates older records as unpredicted without changing their scores. Never score timeouts or guided practice; preserve review flow and personal bibliographies.

- Split race preparation into a catalogue/time-limit screen and a challenge review with clear endpoints, hint controls and optional ±100 per-prediction game points (separate from ranked race cost). Move local records to a standalone, responsive library lending log. Preserve pinned challenge links and guided-practice return state; no dataset or storage-schema change.

- Add an optional, non-monetary attempt prediction before Play. Count complete race starts across timeouts, quits, retries and reloads in a single tab, lock the guess to the exact challenge settings, show prediction progress/outcome, and keep Race Cost, the leaderboard and guided practice unchanged. Expand the README with the full guided tutorial and local/Pages deployment instructions.

- Add My bibliography to Settings: save DOI/arXiv paper metadata and explicit citation directions in browser storage, remove records, generate a separate playable local collection and isolate local scores. No public dataset changes, external lookup, or shareable private challenge URLs.

- Document the independent primary-bibliography audit of all 155 unique academic citation links and exact minimum-hop verification of all 700 published challenges, including the immutable archive and fictional practice. No dataset or gameplay changes were required.

- Choose New here? Try guided practice on the menu for a four-hop fictional exercise. The timer waits for Play. Exit to return to the menu. The shortcut stays available without tracking first visits.

- Add an original academic-library splash menu with separate Play setup, How to play/tutorial, and Settings screens. Move race launch to a prominent bottom Play action, preserve pinned challenge links, theme preferences, leaderboard and guided-practice restoration, and test desktop/mobile navigation.

- Add paid citation-link assistance (30% rounded down, +50 cost per use) and automatic rescue after three times the challenge’s shortest route (80% rounded down, one-time +150 cost). Preserve a shortest next hop, apply exclusions consistently to search and graph, and upgrade scoring and local records to v3 without changing old cost values.

- Expand the active arXiv Lite collection by 100 public bibliographic records (34 biology, 33 neuroscience, 33 mathematics), with 124 sourced citation links and 500 verified challenges. Archive the original 21-paper snapshot unchanged to preserve shared URLs; preserve fictional practice and document the bibliography evidence.

- Add selectable final-paper hints: assisted mode highlights and pins legal matching targets first; unassisted mode removes live target cues and earns a 20% time-penalty credit on completion (Race Cost v2). Preserve existing assisted scores, carry mode in shares and local records, and keep the guided tutorial assisted.

- Fit the live and completed citation graphs to the mobile viewport on open, with tap-to-zoom, accessible +/− and Fit controls, and local panning only after enlargement.

- Introduce the Reading Room and Dark Walnut and Candlelight After Hours library themes with System/manual browser-local preference, consistent graph and tutorial styling, and desktop/mobile theme regression coverage.

- Add snapshot-scoped outgoing reference and incoming citing-paper counts to the win/timeout research dossier, distinguish fictional practice and an unreached target.

- Add a browser-local leaderboard with durable scoped fastest/slowest finish times, lowest Race Cost, completed-race counts, favorite intermediate linking paper, bounded history migration and clear-all controls. No cookies or server submission.

- Balance Shuffle by shortest-route hop count rather than the number of challenges at each length; add a snapshot-aware maximum shuffle hops control, eligible pool feedback and deterministic regression tests.

- Make Pages artifact names unique to each workflow attempt and verify the exact uploaded artifact before deployment, preventing stale or ambiguous retry artifacts.

- Batch read-only SQLite metadata and opt-in abstract reads in groups of 128, and bound neighbor-query memoization.

- The browser smoke test logs menu-to-citation actions and automated elapsed time in fresh desktop and touch sessions. See the first-race protocol in docs/MOBILE_REQUIREMENTS.md for manual testing.

- On phones, tap Destination to read the full title and tap again to collapse it. The timer keeps running. Each choice describes how it connects to the current paper.

- Add mobile sticky race context, minimum 44px action targets, touch-aware focus, restoration of pre-walkthrough setup, accessible focus and reduced timer DOM updates.

- Cache citation neighbors/search, validate hops directly, bound and cancel dataset downloads, avoid repeated graph rendering, and offer a retry when a directed detour makes the target unreachable.

- Add Race Cost v1: lower-is-better 60% path-efficiency / 40% elapsed-time scoring, explicit component breakdown, shared cost/version and lowest retained local cost. Preserve legacy finishes, exclude expired/quit runs and keep fictional practice unranked. Add scoring unit and browser regression coverage.

- Require all-PR validation of the merge revision, add tracked-file and redacted secret scanning, pin workflow dependencies, and align dashboard and game browser policies.

- Harden public-statistics and dataset validation, including a fail-closed nonempty-statistics publication gate and synthetic privacy regression tests.

- Organize source into `shared/`, `lite/`, and `online/` so contributors can find the owner of a rule, screen or asset. Preserve existing Pages and VPS URLs.


## 0.1.1 — 2026-12-20

- Add guided walkthrough pop-ups with dimmed backgrounds, outlined interactive controls, and a Santa hat pointing to the next action.
- Fix the Bee Navigation tutorial: select the intended citation immediately, or filter by any matching title text (including the full title); recover from empty searches.
- Keep controls accessible with keyboard navigation and a clear exit option; validate desktop search and mobile direct-click routes in browser CI.
- Add a toggleable citation-route graph below the race and results: unique paper nodes, current/target cues, separate curved reciprocal arrows, traversal counts, and dashed available citation options.
- Number every travelled edge and paper arrival in the route graph and timeline; route non-neighbor edges through empty gutters to avoid false visual connections through unrelated cards.

## 0.1.0 — 2026-12-20

- Import the prepared Research Race GitHub Pages Lite edition: timed citation challenges, guided practice, private browser-local scores, pinned share links, and route reports.
- Include the curated arXiv starter and separate synthetic practice graph, static dashboard with empty public statistics, and offline read-only dataset exporter.
- Add repository maintenance instructions and Lite deployment documentation.
- Include the existing automated engine, dataset, static tree, and browser smoke tests; run Chromium integration in Pages CI before deployment.
