# Citation hub exploration mode

## Implementation plan

1. Add a dedicated, untimed Explore citation hubs entry from the Lite game menu; use the existing immutable public catalogue manifest and verified snapshots, including labelled archive and fictional practice.
2. Default to four distinct playable neighbors in both directions. Allow references (outgoing), citing papers (incoming), or both; count reciprocal neighbors once in both mode. Degree is snapshot-local connectivity, not a global scholarly-impact metric or proof of a shortest route.
3. Render qualifying hubs and actual directed edges between displayed hubs, with size based on degree. Keep every qualifying paper reachable via bounded graph pages; show exact counts and distinguish hidden/page-external links. Hover, keyboard focus or tap reveals title, authors, year and all three counts; provide a keyboard-accessible ranked list and empty/error/loading states.
4. Isolate explorer from race timers, scores, progression, evidence and personal bibliography. Use same-origin hash-verified assets, no new dependencies or external network calls, preserve strict Pages allowlist and accessible mobile themes.
5. Add deterministic degree/direction/boundary tests and browser smoke coverage for filters, details, navigation, empty states and storage isolation; validate public assets, engine, Python tests and syntax. Update README, Lite documentation and CHANGELOG. Review concurrent PRs before any merge.

## Implementation and scope

- Entry point: `public-dashboard/play/explore.html`, linked from the game menu. The static page is independent of the race app and uses its theme, graph model and bounded response reader.
- `explore-core.mjs`: validates public-only manifest paths/counts/hash/byte budgets, verifies immutable downloads, calculates distinct degree in O(V + E), ranks by selected degree and title/id tie-break, and builds 24-node induced graph pages with actual citation directions.
- `explore.mjs` / `explore.css`: input validation, abortable catalogue switching, load/error/retry states, responsive local graph scrolling, pointer/focus/keyboard details, selected-node edge highlighting, ranked-list access, and no new dependencies or storage writes.
- Full-snapshot degrees never depend on the displayed subgraph. At minimum four in both directions, the currently published interdisciplinary arXiv snapshot has 12 matching hubs and 23 directed edges between them; the archive has four hubs and three edges, and fictional practice has no qualifying hubs. Results change with the selected snapshot, threshold and direction.
- Hub degree is not a guarantee of an optimal move or a measure of route-specific betweenness. Historical, no-repeats, budget and assistance restrictions may narrow the usable choices in a particular race. The graph layout is illustrative; it does not calculate geometric centroids.
- No local/merged personal catalogue is accessed. No dataset, server, history, race rule, scoring or reward schema is modified. Continue to use HTTPS or localhost and deploy the entire strict public asset tree through Pages.

## Validation

- Engine tests compare all published snapshot degrees with actual race neighbor traversal in all directions, cover reciprocal-link deduplication, inclusive and invalid thresholds, page completeness, edge fidelity, and layout bounds.
- Chromium smoke coverage exercises the nested Pages path, menu, three directions, node details with hover/focus/tap, paging, empty and invalid inputs, practice/archive switching, mobile overflow, and browser-record isolation.
- Existing Pages tests, unit tests and module syntax checks remain mandatory before publication. Use the README commands and confirm the exact GitHub Actions validation and deployment runs.

## Landing page discovery

Both the public dashboard root and the Lite game main menu now expose an explicitly labelled **Explore citation hubs** link beside Play. Direct path: `/citation-links/play/explore.html`. This remains a separate untimed page. Browser smoke tests follow both links on the nested Pages path and check visibility, tap area and narrow-screen layout.
