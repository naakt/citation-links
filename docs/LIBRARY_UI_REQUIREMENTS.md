# Research Race Lite — university library / archive design proposal

**Status:** Proposed requirements, awaiting owner approval; documentation only.  
**Baseline:** `main` at `dfd5bb2ab7f12d1398531a0dcac1ffa2870bda32010d1a5aafb51d97814ece25` (numbered route graph #10, mobile #12, performance #13).  
**Related:** [mobile requirements](MOBILE_REQUIREMENTS.md), [Lite deployment and dataset documentation](LITE.md), and [Race Cost #7](https://github.com/naakt/citation-links/pull/7).

## 1. Design goal and non-goals

Make Research Race feel like finding research in a university library, reading room, or archival stack: select a collection from the catalogue, retrieve a starting research paper, follow its bibliographic trail, and assemble a reading list of sources. The atmosphere should be scholarly and warm, not a fictional university brand or a decorative obstacle course.

Retain the existing name, gameplay, timer, directed-citation rules, pinned immutable challenge URLs, accessible tutorial, numbered route graph, local-only results, dataset integrity checks, and static GitHub Pages deployment. No login, live network requests for paper data, third-party tracking, proprietary institutional artwork, public score leaderboard, or change to ranking rules. Do not fork separate desktop/mobile games.

## 2. Visual direction: The Research Stacks

| Role | Proposed treatment |
|---|---|
| Page background | Deep library green `#193B32` and walnut `#4A3025`; understated trim, no distracting full-screen texture |
| Reading surfaces | Warm parchment `#F5EFE1`, dark ink `#28342D`; plain background under all reading content |
| Primary action | Library green with parchment text; consistent strong button affordance |
| Accents | Brass `#B79049` for ornament or borders (not low-contrast body text); burgundy `#782F40` for urgency, distinct from success |
| Typography | Local/system serif (Georgia, Cambria) for headings and paper titles; system sans for UI; tabular numerals for time, hops, and counts |
| Paper cards | Subtle catalogue-card rules; title, authors, year and meaningful dataset metadata. No made-up shelf marks, invented DOIs or artificial page numbering |
| Graph | Preserve correctly routed numbered arrows and visits; theme edges, labels, node surfaces, available dashed links, and current/target outlines with sufficient contrast |
| Decoration | Optional modest decorative stack/reading-room motif on setup only; no fake institution seals or unnecessary labels. Use CSS, system fonts and, only if justified, a locally bundled original/licensed photo with documented provenance, compressed budget and graceful fallback |

Treat colours as initial design tokens, not automatic guarantees of contrast. Verify final foreground/background pairs, including hover, focus, disabled controls, warning text, overlays, SVG labels and graph edge strokes. Use WCAG AA contrast targets (4.5:1 for normal text, 3:1 for large text and relevant non-text controls/indicators). Respect reduced motion, avoid sound and heavy animation, do not animate layout at each timer tick; paper titles must remain legible. Retain the existing dark environment as an outer shell, with high-contrast bright reading surfaces; a dark reading alternative can be considered later, not required for initial release.

## 3. Screen-level requirements

### Setup: the catalogue
- Present the existing collection selector, starting paper and destination as a library catalogue and a research objective. Keep the existing daily/random challenge, direction, time limit and start/share actions recognizable and in logical order.
- Use the existing source note to distinguish the academic starter/slices from fictional practice; avoid claiming institutional ownership or complete coverage. Preserve pinned snapshot/version and challenge checks.
- Keep the guided practice action and Santa-hat cues recognizable. Existing focus, dimming, exit, and restoration behavior must survive the theme change.

### Race: the reading desk
- The current paper is the prominent open catalogue card; citations are the browsable bibliography. Keep each choice a real button with its paper title, available bibliographic metadata, and the explicit relation (Reference / Citing paper / Both directions).
- Retain the sticky time, hops, shortest route and destination in the mobile header. On wider layouts, the route and destination remain a secondary sidebar.
- Keep filter, show-more, restart on directed dead end, quit, graph toggle and graph back controls fully functional. Preserve chronology, visit labels, arrow endpoints, relation semantics, and existing performance caches. Do not draw decorative lines that imply additional playable citations.
- At small widths use a single column; the graph and timeline may scroll within their own labelled regions, but the page must not horizontally overflow. No simulated shelf navigation or animation between race moves.

### Results: research dossier (win and timeout)
- Retain the outcome as a conspicuous text heading (success: Destination reached; timeout: Time expired), not colour alone. Keep elapsed time, hops, average hop, fastest/slowest hop, graph, chronological timeline, reading list, share/replay/new challenge and optional Race Cost results.
- Show a research dossier with the papers actually consulted, unique by canonical paper ID in first-visit order. Start paper remains included, even on zero-hop timeout; revisits are reflected in the existing numbered timeline and graph, not duplicated in the reading list.
- Each academic paper card includes title, authors if available, year if available, validated external paper/DOI link if available, **References in this dataset** and **Cited by papers in this dataset**. Prefer explicitly scoped text in the UI; a shared heading/legend may shorten repeated labels to References / Cited by only when the scope remains obvious.
- For a timeout show the last visited paper and objective separately. If the target was not visited, clearly label it “Target not reached”; do not add it to papers consulted or count it as a visit. If showing its bibliography metrics in a separate objective card, label them with the same scope.
- For fictional practice explicitly label the dossier fictional and suppress academic citation counts (optional separate “practice links” counts are permitted only with a clear synthetic label); never imply fake papers are real or have genuine research citations.
- No changes to existing quit/abandon behavior or completion-only score semantics. Do not start a new race automatically.

## 4. Citation statistics: correctness and provenance (P0)

The deployed v1 paper schema contains title, authors, year, URL, excerpt and excerpt provenance, but **no global reference or citation count**. The starter is deliberately a small curated bibliography (21 academic papers, 31 directed edges as of the baseline). The exporter similarly produces bounded slices; hence local graph degrees are not the complete bibliography/citation index.

For each visited real paper ID `id`, obtain:
- `referencesInDataset = model.outgoing.get(id).size`: unique directed edges from that paper to other papers included in the pinned snapshot.
- `citedByInDataset = model.incoming.get(id).size`: unique other included papers with a directed edge to this paper.

These are independent of race direction, search filters, number of traversals, and graph viewport. Use the already constructed adjacency sets, not per-card scans of the edge array, browser requests or rescans of the private database. Cost is O(1) per unique card and O(number of unique visited papers) for the readout; no additional data download or schema migration. Use the finished race's pinned model, not the current active manifest selection. Return unavailable for absent/invalid model/ID (not zero); validated empty sets legitimately display zero **in this dataset**. Render numbers with safe text APIs and locale grouping. Do not add author contact information or change public publication policy.

Example measured from the shipped `arxiv-9b1cb583b264c6b4295c7c42` snapshot:

| Paper | Year | References in this dataset | Cited by papers in this dataset |
|---|---:|---:|---:|
| Attention Is All You Need | 2017 | 13 | 3 |
| BERT: Pre-training of Deep Bidirectional Transformers for Language Understanding | 2018 | 2 | 1 |

Suggested shared footnote: “Counts reflect links captured in this dataset version, not total worldwide references or citations.” Show snapshot title/version in the dossier or an existing source-details region. Do not combine in/out counts, infer external totals, or use these counts to alter Race Cost or route eligibility.

### Optional future global statistics (P2; separate proposal, not part of this release)

If a future licensed, authoritative bibliographic source provides total reference/citation counts, publish vetted optional fields with source, date of retrieval, definition and validated nonnegative integer values, using a versioned schema and compatible readers/exporter. Keep snapshot counts and source-reported total counts distinctly labelled. Missing source counts remain “Not available”; zero is shown only when explicitly reported. Ingest offline, preserve immutable old snapshots, privacy checks and strict public allowlists. No live external calls or keys embedded in browser source. Current release must not claim global totals.

## 5. Implementation order and file ownership

| Priority | Work | Likely files |
|---|---|---|
| P0 | Real-paper results count helper, result-dossier labeling and tests | `public-dashboard/play/core.mjs`, `app.mjs`, `index.html`, `tools/lite/tests/core.test.mjs`, `browser_smoke.py` |
| P0 | Preserve correctness/accessibility and mobile/graph/scoring integration | Existing UI files and regression tests; merge #7 first or reconcile before changing shared templates |
| P1 | Library theme design tokens and styles for setup/race/results, graph and tutorial | `public-dashboard/play/style.css`, `index.html`, `route-graph.mjs` only if required for theme tokens |
| P1 | Documentation and playtest | README, `docs/LITE.md`, CHANGELOG, mobile requirements as applicable |
| P2 | Optional source-reported global counts and optional local imagery/theme variants | Separate reviewed proposal; no scope creep into v1 |

Do not alter the public dashboard/statistics release gate or dataset publisher for this v1. Prefer one small results-statistics implementation PR and one theme implementation PR (both reference this specification); the theme PR must not duplicate scoring or graph logic. Update existing tests rather than weakening them. Preserve #7 Race Cost panel and formula if merged in the interim.

## 6. Acceptance criteria / regression plan

- [ ] Real dataset results on both win and timeout display the two correct snapshot-scoped counts for each unique consulted paper; validate the two shipped example rows and direction semantics with a synthetic asymmetric graph (A→B, A→C, D→A).
- [ ] Real zero counts show 0 in snapshot, missing/invalid data shows unavailable, demo shows no authentic academic counts. Zero-hop timeout includes start; unvisited target excluded from consulted list. Repeated path visits do not change counts or duplicate papers. External source URL still uses validated safe link behavior.
- [ ] No changes to dataset bytes, schema, pinned share links, legal moves, shortest hops, timer, direction, graph geometry, local result privacy or Race Cost. No extra network requests; results count lookup is bounded by the visited list. No invented bibliographic totals.
- [ ] Visually coherent library/archives concept across setup, race and result; text contrast, controls, graph and tutorial have clear focus/hover/disabled/urgent states, with noncolour cues.
- [ ] Verify desktop and phone 320/360/390/430px, landscape and tablet; accessible keyboard focus, 44px touch targets, responsive citation filters/cards, sticky metrics, no page-level horizontal overflow, accessible graph/timeline scrolling, works with zoom and reduced motion.
- [ ] Run the repository guard, strict static Pages validation, Node and Python tests, syntax checks, and Playwright smoke on the exact merge revision. Manually playtest both outcome paths and guided practice; confirm no external loads. Verify deployed Pages only after the implementation PRs merge and checks pass.

This proposal contains no deployed implementation or assets. Approve the theme and scope before making changes.
