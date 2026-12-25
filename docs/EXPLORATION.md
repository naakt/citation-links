# Citation hub exploration mode

## Implementation plan

1. Add a dedicated, untimed Explore citation hubs entry from the Lite game menu; use the existing immutable public catalogue manifest and verified snapshots, including labelled archive and fictional practice.
2. Default to four distinct playable neighbors in both directions. Allow references (outgoing), citing papers (incoming), or both; count reciprocal neighbors once in both mode. Degree is snapshot-local connectivity, not a global scholarly-impact metric or proof of a shortest route.
3. Render qualifying hubs and actual directed edges between displayed hubs, with size based on degree. Keep every qualifying paper reachable via bounded graph pages; show exact counts and distinguish hidden/page-external links. Hover, keyboard focus or tap reveals title, authors, year and all three counts; provide a keyboard-accessible ranked list and empty/error/loading states.
4. Isolate explorer from race timers, scores, progression, evidence and personal bibliography. Use same-origin hash-verified assets, no new dependencies or external network calls, preserve strict Pages allowlist and accessible mobile themes.
5. Add deterministic degree/direction/boundary tests and browser smoke coverage for filters, details, navigation, empty states and storage isolation; validate public assets, engine, Python tests and syntax. Update README, Lite documentation and CHANGELOG. Review concurrent PRs before any merge.
