# Citation hub exploration mode

## Implementation plan

1. Add a dedicated, untimed Explore citation hubs entry from the Lite game menu; use the existing immutable public catalogue manifest and verified snapshots, including labelled archive and fictional practice.
2. Default to four distinct playable neighbors in both directions. Allow references (outgoing), citing papers (incoming), or both; count reciprocal neighbors once in both mode. Degree is snapshot-local connectivity, not a global scholarly-impact metric or proof of a shortest route.
3. Render qualifying hubs and actual directed edges between displayed hubs, with size based on degree. Keep every qualifying paper reachable via bounded graph pages; show exact counts and distinguish hidden/page-external links. Hover, keyboard focus or tap reveals title, authors, year and all three counts; provide a keyboard-accessible ranked list and empty/error/loading states.
4. Isolate explorer from race timers, scores, progression, evidence and personal bibliography. Use same-origin hash-verified assets, no new dependencies or external network calls, preserve strict Pages allowlist and accessible mobile themes.
5. Add deterministic degree/direction/boundary tests and browser smoke coverage for filters, details, navigation, empty states and storage isolation; validate public assets, engine, Python tests and syntax. Update README, Lite documentation and CHANGELOG. Review concurrent PRs before any merge.

## Implementation and scope

- Entry point: `lite/play/explore.html`, linked from the public dashboard and game menu. The static page is independent of the race app and uses its theme, graph model and bounded response reader.
- `explore-core.mjs`: validates public-only manifest paths/counts/hash/byte budgets, verifies immutable downloads, calculates distinct degree in O(V + E), ranks by selected degree and title/id tie-break, and builds 24-node induced graph pages with actual citation directions.
- `explore.mjs` / `explore.css`: input validation, abortable catalogue switching, load/error/retry states, responsive fitted graph with 150%, 200%, 300% and Fit zoom controls and local scrolling, pointer/focus/keyboard details, selected-node edge highlighting, ranked-list access, and no new dependencies or storage writes.
- Full-snapshot degrees never depend on the displayed subgraph. At minimum four in both directions, the currently published interdisciplinary arXiv snapshot has 12 matching hubs and 23 directed edges between them; the archive has four hubs and three edges, and fictional practice has no qualifying hubs. Results change with the selected snapshot, threshold and direction.
- Hub degree is not a guarantee of an optimal move or a measure of route-specific betweenness. Historical, no-repeats, budget and assistance restrictions may narrow the usable choices in a particular race. The graph layout is illustrative; it does not calculate geometric centroids.
- No local/merged personal catalogue is accessed. No dataset, server, history, race rule, scoring or reward schema is modified. Continue to use HTTPS or localhost and deploy the entire strict public asset tree through Pages.

## Validation

- Engine tests compare all published snapshot degrees with actual race neighbor traversal in all directions, cover reciprocal-link deduplication, inclusive and invalid thresholds, page completeness, edge fidelity, and layout bounds.
- Chromium smoke coverage exercises the nested Pages path, menu, three directions, node details with hover/focus/tap, paging, empty and invalid inputs, practice/archive switching, corrupted snapshot rejection and retry, keyboard list access, 320/360/390px and landscape reflow, 200% text, touch, fitted overview, local zoom and browser-record isolation.
- Existing Pages tests, unit tests and module syntax checks remain mandatory before publication. Use the README commands and confirm the exact GitHub Actions validation and deployment runs.

## Landing page discovery

Both the public dashboard root and the Lite game main menu now expose an explicitly labelled **Explore citation hubs** link beside Play. Direct path: `/citation-links/play/explore.html`. This remains a separate untimed page. Browser smoke tests follow both links on the nested Pages path and check visibility, tap area and narrow-screen layout.

## Integration with code-audit follow-ups

PR #48 was reconciled with the merged audit tracker [#35](https://github.com/naakt/citation-links/pull/35) and subsequent accessibility, privacy, scoring and reproducible-CI changes on main. The all-module syntax loop and local-state allowlist entry are retained; only the four explorer assets are added to the strict Pages allowlist. No changes were made to protected Race Cost v5/v4 history, evidence, timers or dataset bytes. Real-device and screen-reader sign-off and repository owner security checks remain independent manual tasks.

## Individual paper connections

`play/paper.html` and `paper.mjs` reuse the hash-verified immutable public catalogue, bounded response reader and theme. The search indexes title, authors, year and paper ID once per collection. The selected paper is centered in a paged direct-neighbor graph, with solid outgoing references and dashed incoming citations. Reciprocal links have distinct curved arrows, one node, and the same ordinal in both direction-specific lists. All neighbors and search matches are accessible through 12-item pages; full-snapshot counts are never clipped. Node details support keyboard, pointer and touch; selecting a linked title re-centers the diagram. The public query parameters are checked against the manifest and loaded model before selection. No race state, personal bibliography, datasets or storage writes are introduced.

Engine tests cover reciprocal, isolated, high-degree, paged, and every retained snapshot's exact incident edges; browser integration tests search, reload, navigate, switch collections, compare displayed counts/edges/lists, exercise keyboard and mobile zoom, and verify storage isolation.

## Between-paper shortest path and one-hop neighborhood

`play/between.html` uses selectable start/end paper searches in the same verified snapshot. `shortestCitationPath` uses breadth-first search over preindexed adjacency sets with a queue head index and predecessor map, worst-case O(V + E) time and O(V) search space. Each permitted edge is visited at most once per endpoint in the traversal. Shortest path reconstruction follows predecessors; a second pass traverses adjacency of the selected path nodes and deduplicates all non-path papers. Direction is applied consistently to path and alternatives; no external lookups or all-simple-path enumeration. One tied shortest route is returned according to snapshot adjacency order.

The view shows exact total hops, path size and distinct alternatives. Route pages overlap one step at segment boundaries (maximum four hops and five path nodes); each segment displays up to 12 numbered alternative papers per graph page. Shared alternatives have one node and every actual permitted incident citation arrow, including reciprocal directions; the same neighbor may reappear on a different route segment where another path paper links to it. Edges between two off-route papers are not requested or drawn. Solid arrows represent route traversal, dashed arrows preserve actual citation direction. The graph starts fitted, supports zoom, and lists the full titles on the active page. Hover/focus/tap a node or activate a list button; its detail links to individual-paper exploration. No path, same-paper zero-hop, invalid/stale selection and dataset switching are handled without modifying local records.

Unit tests cross-check BFS lengths and legal transitions against the existing shortest-distance engine for every retained challenge and all three directions. Synthetic long-path/dense-neighborhood tests prove segment/page completeness, shared/reciprocal edges, bounded graph layout and no-path behavior. Chromium checks actual graph edges, one-hop counts, pagination, keyboard/mobile zoom and unreachable pairs. Descriptive benchmarks measure BFS plus neighborhood collection, segment preparation and graph page layout on shipped and 10k/100k synthetic graphs (no timing-based CI gate).

## Online graph navigation

When you follow a paper from the Online graph, its connections open at Fit. Browser Back restores the previous graph’s zoom, scroll position and keyboard focus. If you resize or rotate the screen while reading the linked paper, Back brings the source paper into view.
