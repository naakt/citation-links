# Bibliography and shortest-route audit — 2026-12-20

## Scope and verdict

**PASS.** Reviewed the public Lite snapshot at [`22fd9253d664`](https://github.com/naakt/citation-links/commit/22fd9253d664deeb71b7a9056ac378b1a6062fc89c55b2298826ff80fa54c8c9). All 155 unique directed academic edges are supported by the citing papers' reference lists. All 620 real challenge definitions and all 80 fictional practice definitions have exactly their advertised minimum hop count. No corrections to the immutable datasets or gameplay are necessary.

This is an audit of the curated public Lite graphs, not of the separate full edition or the global citation network. The fictional practice graph is structurally validated, not bibliographically verified.

| Snapshot | Papers | Directed edges | 2 hops | 3 hops | 4 hops | 5 hops | 6 hops | Total |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Active arXiv (`arxiv-2d6e219db979a52684123227`) | 121 | 155 | 223 | 123 | 154 | 0 | 0 | 500 |
| Archived arXiv (`arxiv-9b1cb583b264c6b4295c7c42`) | 21 | 31 | 91 | 28 | 1 | 0 | 0 | 120 |
| Fictional practice (`demo-e9d087e5016b81e68d1943b7`) | 14 | 18 | 33 | 25 | 13 | 7 | 2 | 80 |

The 31 archived academic edges are also in the active graph, so they are not counted twice in the bibliography ledger. The ledger contains exactly the active directed edge set; none of the archived edges is missing.

## Route verification

For each challenge, independently construct directed adjacency from its immutable snapshot: reference-only permits only the citing-to-cited edge; two-way adds its reverse. Breadth-first search from the start verifies the destination's minimum distance, with each legal transition costing one hop. Count shortest paths by accumulating the number of paths reaching each vertex at the same minimum distance. A shortest path uses only those edges whose distance increases by one at every step. Longer legal routes also use verified edges, and cycles can be repeated; there is no finite enumeration of all possible walks.

| Snapshot | Reference-only | Two-way | Challenges with multiple shortest paths | Shortest paths, summed per challenge | Failed challenges |
|---|---:|---:|---:|---:|---:|
| Active arXiv | 154 | 346 | 119 | 692 | 0 |
| Archived arXiv | 24 | 96 | 11 | 134 | 0 |
| Fictional practice | 27 | 53 | 23 | 109 | 0 |

Counts of shortest paths are per challenge definition, so they can overlap between directions and snapshots. A legal reference-only detour may lead to a paper from which the destination is unreachable; this is intentional, and does not invalidate the challenge's original solution. Two-way navigation permits moving to a citing paper, not a claim that the original cited paper references the newer paper. Publication versions can also be revised after initial submission; initial publication year does not establish edge direction. No academic challenges of five or six minimum hops are present in these snapshots. Shuffle selects among available hop buckets only.

## Academic citation ledger

Reviewed the reference/bibliography sections of 15 citing publications, not merely mentions in their body text. The 146 normalized title matches were corroborated by author metadata or the arXiv ID. The remaining nine links were reconciled using exact arXiv IDs or a DOI corresponding to the same published work, including title variants, abbreviations and a title across a PDF page break. Each row represents `citing arXiv ID → cited arXiv ID`. The headings link to the consulted reference source; cited IDs link to the canonical arXiv record. PDF page locations below are **one-based PDF viewer pages**, not necessarily printed page numbers. HTML sources use their References section. Sources may be revised, so page locations are those observed during this review. A title/identity match proves a bibliographic citation exists; it does not imply the cited claims are correct.

### [1706.03762](https://arxiv.org/html/1706.03762#bib) — 13 citations

| Cited arXiv ID | Reference location | Match |
|---|---|---|
| [1308.0850](https://arxiv.org/abs/1308.0850) | References | Title and author |
| [1406.1078](https://arxiv.org/abs/1406.1078) | References | Title and author |
| [1409.0473](https://arxiv.org/abs/1409.0473) | References | Title and author |
| [1409.3215](https://arxiv.org/abs/1409.3215) | References | Title and author |
| [1412.6980](https://arxiv.org/abs/1412.6980) | References | Title and author |
| [1508.04025](https://arxiv.org/abs/1508.04025) | References | Title and author |
| [1508.07909](https://arxiv.org/abs/1508.07909) | References | Title and author |
| [1512.03385](https://arxiv.org/abs/1512.03385) | References | Title and author |
| [1602.02410](https://arxiv.org/abs/1602.02410) | References | Title and author |
| [1607.06450](https://arxiv.org/abs/1607.06450) | References | Title and author |
| [1610.02357](https://arxiv.org/abs/1610.02357) | References | Title and author |
| [1701.06538](https://arxiv.org/abs/1701.06538) | References | Title and author |
| [1705.03122](https://arxiv.org/abs/1705.03122) | References | Title and author |

### [1810.04805](https://aclanthology.org/N19-1423.pdf) — 2 citations

| Cited arXiv ID | Reference location | Match |
|---|---|---|
| [1706.03762](https://arxiv.org/abs/1706.03762) | PDF p. 11 | Title and author |
| [1802.05365](https://arxiv.org/abs/1802.05365) | PDF p. 11 | Title and author |

### [1508.04025](https://aclanthology.org/D15-1166.pdf) — 3 citations

| Cited arXiv ID | Reference location | Match |
|---|---|---|
| [1406.1078](https://arxiv.org/abs/1406.1078) | PDF p. 10 | Title and author |
| [1409.0473](https://arxiv.org/abs/1409.0473) | PDF p. 10 | Title and author |
| [1409.3215](https://arxiv.org/abs/1409.3215) | PDF p. 10 | Title and author |

### [1705.03122](https://proceedings.mlr.press/v70/gehring17a/gehring17a.pdf) — 4 citations

| Cited arXiv ID | Reference location | Match |
|---|---|---|
| [1406.1078](https://arxiv.org/abs/1406.1078) | PDF p. 9 | Title and author |
| [1409.0473](https://arxiv.org/abs/1409.0473) | PDF p. 9 | Title and author |
| [1409.3215](https://arxiv.org/abs/1409.3215) | PDF p. 10 | Title and author |
| [1607.06450](https://arxiv.org/abs/1607.06450) | PDF p. 9 | Title and author |

### [2302.13971](https://arxiv.org/html/2302.13971) — 6 citations

| Cited arXiv ID | Reference location | Match |
|---|---|---|
| [1308.0850](https://arxiv.org/abs/1308.0850) | References | Title and author |
| [1602.02410](https://arxiv.org/abs/1602.02410) | References | Title and author |
| [1706.03762](https://arxiv.org/abs/1706.03762) | References | Title and author |
| [1810.04805](https://arxiv.org/abs/1810.04805) | References | Title and author |
| [2005.14165](https://arxiv.org/abs/2005.14165) | References | Title and author |
| [2205.14135](https://arxiv.org/abs/2205.14135) | References | Title and author |

### [2310.06825](https://arxiv.org/html/2310.06825) — 3 citations

| Cited arXiv ID | Reference location | Match |
|---|---|---|
| [1706.03762](https://arxiv.org/abs/1706.03762) | References | Title and author |
| [2302.13971](https://arxiv.org/abs/2302.13971) | References | Title and author |
| [2307.09288](https://arxiv.org/abs/2307.09288) | References | Title and author |

### [2502.17504](https://aclanthology.org/2025.findings-emnlp.1255.pdf) — 27 citations

| Cited arXiv ID | Reference location | Match |
|---|---|---|
| [1706.03762](https://arxiv.org/abs/1706.03762) | PDF p. 15 | Title and author |
| [1810.04805](https://arxiv.org/abs/1810.04805) | PDF p. 11 | Title and author |
| [2007.06225](https://arxiv.org/abs/2007.06225) | PDF p. 11 | Journal version ([DOI 10.1109/TPAMI.2021.3095381](https://doi.org/10.1109/TPAMI.2021.3095381)) |
| [2108.07435](https://arxiv.org/abs/2108.07435) | PDF p. 16 | Title and author |
| [2204.01168](https://arxiv.org/abs/2204.01168) | PDF p. 14 | Title and author |
| [2205.05789](https://arxiv.org/abs/2205.05789) | PDF p. 12 | Title and author |
| [2207.13921](https://arxiv.org/abs/2207.13921) | PDF p. 11 | Title and author |
| [2301.00813](https://arxiv.org/abs/2301.00813) | PDF p. 16 | Title and author |
| [2301.06568](https://arxiv.org/abs/2301.06568) | PDF p. 11 | Title and author |
| [2301.13154](https://arxiv.org/abs/2301.13154) | PDF p. 17 | Title and author |
| [2302.13971](https://arxiv.org/abs/2302.13971) | PDF p. 15 | Title and author |
| [2303.06275](https://arxiv.org/abs/2303.06275) | PDF p. 17 | Title and author |
| [2310.03269](https://arxiv.org/abs/2310.03269) | PDF p. 15–16 | Title and author |
| [2401.06199](https://arxiv.org/abs/2401.06199) | PDF p. 10 | Title and author |
| [2401.14656](https://arxiv.org/abs/2401.14656) | PDF p. 16 | Title and author |
| [2401.14819](https://arxiv.org/abs/2401.14819) | PDF p. 11 | Title and author |
| [2402.05856](https://arxiv.org/abs/2402.05856) | PDF p. 17 | Title and author |
| [2402.09649](https://arxiv.org/abs/2402.09649) | PDF p. 15 | Title and author |
| [2402.17810](https://arxiv.org/abs/2402.17810) | PDF p. 14 | Title and author |
| [2403.07920](https://arxiv.org/abs/2403.07920) | PDF p. 17 | Title and author |
| [2403.08167](https://arxiv.org/abs/2403.08167) | PDF p. 16 | Title and author |
| [2404.16866](https://arxiv.org/abs/2404.16866) | PDF p. 16 | Title and author |
| [2408.11363](https://arxiv.org/abs/2408.11363) | PDF p. 16 | Title and author |
| [2409.17726](https://arxiv.org/abs/2409.17726) | PDF p. 15 | Title and author |
| [2410.03553](https://arxiv.org/abs/2410.03553) | PDF p. 16 | arXiv ID; title variant |
| [2411.08909](https://arxiv.org/abs/2411.08909) | PDF p. 15 | arXiv ID; shortened title |
| [2501.06271](https://arxiv.org/abs/2501.06271) | PDF p. 15 | Title and arXiv ID |

### [2501.06271](https://arxiv.org/pdf/2501.06271) — 22 citations

| Cited arXiv ID | Reference location | Match |
|---|---|---|
| [1409.3215](https://arxiv.org/abs/1409.3215) | PDF p. 64 | Title and author |
| [1508.07909](https://arxiv.org/abs/1508.07909) | PDF p. 42 | Title and author |
| [1706.03762](https://arxiv.org/abs/1706.03762) | PDF p. 42 | Title and author |
| [1810.04805](https://arxiv.org/abs/1810.04805) | PDF p. 35 | Title and author |
| [2004.03497](https://arxiv.org/abs/2004.03497) | PDF p. 52 | Title and author |
| [2005.14165](https://arxiv.org/abs/2005.14165) | PDF p. 35 | Title and author |
| [2007.06225](https://arxiv.org/abs/2007.06225) | PDF p. 48 | Journal version ([DOI 10.1109/TPAMI.2021.3095381](https://doi.org/10.1109/TPAMI.2021.3095381)) |
| [2204.00300](https://arxiv.org/abs/2204.00300) | PDF p. 47–48 | arXiv ID; extraction page break |
| [2204.01168](https://arxiv.org/abs/2204.01168) | PDF p. 52 | Title and author |
| [2205.05789](https://arxiv.org/abs/2205.05789) | PDF p. 52 | Title and author |
| [2303.15935](https://arxiv.org/abs/2303.15935) | PDF p. 36 | Title and author |
| [2304.02198](https://arxiv.org/abs/2304.02198) | PDF p. 54 | Title and author |
| [2306.01824](https://arxiv.org/abs/2306.01824) | PDF p. 52 | Title and author |
| [2306.15006](https://arxiv.org/abs/2306.15006) | PDF p. 48 | Title and author |
| [2307.02514](https://arxiv.org/abs/2307.02514) | PDF p. 40 | Title and arXiv ID |
| [2310.04017](https://arxiv.org/abs/2310.04017) | PDF p. 63 | Title and author |
| [2401.04155](https://arxiv.org/abs/2401.04155) | PDF p. 35–36 | arXiv ID; v1 title |
| [2401.06199](https://arxiv.org/abs/2401.06199) | PDF p. 53 | Title and author |
| [2401.14656](https://arxiv.org/abs/2401.14656) | PDF p. 51 | Title and author |
| [2401.18006](https://arxiv.org/abs/2401.18006) | PDF p. 56 | Title and author |
| [2409.09825](https://arxiv.org/abs/2409.09825) | PDF p. 37 | Title and author |
| [2411.03743](https://arxiv.org/abs/2411.03743) | PDF p. 51 | Title and author |

### [2510.16658](https://arxiv.org/pdf/2510.16658) — 30 citations

| Cited arXiv ID | Reference location | Match |
|---|---|---|
| [1706.03762](https://arxiv.org/abs/1706.03762) | PDF p. 43 | Title and author |
| [1811.02629](https://arxiv.org/abs/1811.02629) | PDF p. 53 | Title and author |
| [2005.14165](https://arxiv.org/abs/2005.14165) | PDF p. 46 | Title and author |
| [2104.09356](https://arxiv.org/abs/2104.09356) | PDF p. 56 | Title and author |
| [2107.02314](https://arxiv.org/abs/2107.02314) | PDF p. 53–54 | Title and author |
| [2208.08263](https://arxiv.org/abs/2208.08263) | PDF p. 48 | Title and author |
| [2311.03764](https://arxiv.org/abs/2311.03764) | PDF p. 47 | Title and author |
| [2401.05908](https://arxiv.org/abs/2401.05908) | PDF p. 50 | Title and author |
| [2401.10278](https://arxiv.org/abs/2401.10278) | PDF p. 43 | Title and author |
| [2402.10251](https://arxiv.org/abs/2402.10251) | PDF p. 43 | Title and author |
| [2403.11207](https://arxiv.org/abs/2403.11207) | PDF p. 44 | Title and author |
| [2405.18765](https://arxiv.org/abs/2405.18765) | PDF p. 47 | Title and author |
| [2408.07079](https://arxiv.org/abs/2408.07079) | PDF p. 44 | Title and author |
| [2409.01867](https://arxiv.org/abs/2409.01867) | PDF p. 48 | Title and author |
| [2409.12454](https://arxiv.org/abs/2409.12454) | PDF p. 47 | Title and author |
| [2410.19779](https://arxiv.org/abs/2410.19779) | PDF p. 48 | arXiv ID; earlier title |
| [2410.20268](https://arxiv.org/abs/2410.20268) | PDF p. 45 | Title and author |
| [2412.07236](https://arxiv.org/abs/2412.07236) | PDF p. 44 | Title and author |
| [2502.01678](https://arxiv.org/abs/2502.01678) | PDF p. 47 | arXiv ID; title variant |
| [2502.02779](https://arxiv.org/abs/2502.02779) | PDF p. 45 | arXiv ID; title variant |
| [2502.04394](https://arxiv.org/abs/2502.04394) | PDF p. 44 | Title and author |
| [2502.21106](https://arxiv.org/abs/2502.21106) | PDF p. 47 | Title and author |
| [2503.06479](https://arxiv.org/abs/2503.06479) | PDF p. 48 | Title and author |
| [2505.06291](https://arxiv.org/abs/2505.06291) | PDF p. 47 | Title and author |
| [2505.18185](https://arxiv.org/abs/2505.18185) | PDF p. 47 | Title and author |
| [2505.20480](https://arxiv.org/abs/2505.20480) | PDF p. 47 | Title and author |
| [2506.02044](https://arxiv.org/abs/2506.02044) | PDF p. 44 | arXiv ID; title variant |
| [2506.09110](https://arxiv.org/abs/2506.09110) | PDF p. 47 | Title and author |
| [2506.16056](https://arxiv.org/abs/2506.16056) | PDF p. 47 | Title and author |
| [2506.23075](https://arxiv.org/abs/2506.23075) | PDF p. 47 | Title and author |

### [2404.09939](https://arxiv.org/pdf/2404.09939) — 23 citations

| Cited arXiv ID | Reference location | Match |
|---|---|---|
| [1608.02644](https://arxiv.org/abs/1608.02644) | PDF p. 25 | Title and author |
| [1706.03762](https://arxiv.org/abs/1706.03762) | PDF p. 24 | Title and author |
| [1710.10903](https://arxiv.org/abs/1710.10903) | PDF p. 24 | Title and author |
| [1807.10268](https://arxiv.org/abs/1807.10268) | PDF p. 17 | Title and author |
| [1810.04805](https://arxiv.org/abs/1810.04805) | PDF p. 14 | Title and author |
| [1811.00796](https://arxiv.org/abs/1811.00796) | PDF p. 18 | Title and author |
| [2002.00423](https://arxiv.org/abs/2002.00423) | PDF p. 11 | Title and author |
| [2005.14165](https://arxiv.org/abs/2005.14165) | PDF p. 12 | Title and author |
| [2006.11259](https://arxiv.org/abs/2006.11259) | PDF p. 11 | Title and author |
| [2009.03393](https://arxiv.org/abs/2009.03393) | PDF p. 21 | Title and author |
| [2207.06679](https://arxiv.org/abs/2207.06679) | PDF p. 19 | Title and author |
| [2211.07524](https://arxiv.org/abs/2211.07524) | PDF p. 11 | Title and author |
| [2302.12433](https://arxiv.org/abs/2302.12433) | PDF p. 11 | Title and author |
| [2306.01694](https://arxiv.org/abs/2306.01694) | PDF p. 13 | Title and author |
| [2309.04295](https://arxiv.org/abs/2309.04295) | PDF p. 19 | Title and author |
| [2311.03755](https://arxiv.org/abs/2311.03755) | PDF p. 16 | Title and author |
| [2312.04556](https://arxiv.org/abs/2312.04556) | PDF p. 15 | Title and author |
| [2404.07382](https://arxiv.org/abs/2404.07382) | PDF p. 11 | Title and author |
| [2406.01940](https://arxiv.org/abs/2406.01940) | PDF p. 19 | Title and author |
| [2406.14219](https://arxiv.org/abs/2406.14219) | PDF p. 24 | Title and author |
| [2407.00695](https://arxiv.org/abs/2407.00695) | PDF p. 21 | Title and author |
| [2407.10040](https://arxiv.org/abs/2407.10040) | PDF p. 18 | Title and author |
| [2407.11214](https://arxiv.org/abs/2407.11214) | PDF p. 23 | Title and author |

### [2302.05631](https://arxiv.org/pdf/2302.05631) — 14 citations

| Cited arXiv ID | Reference location | Match |
|---|---|---|
| [0912.3848](https://arxiv.org/abs/0912.3848) | PDF p. 8 | Title and author |
| [1606.09375](https://arxiv.org/abs/1606.09375) | PDF p. 8 | Title and author |
| [1609.02907](https://arxiv.org/abs/1609.02907) | PDF p. 8 | Title and author |
| [1706.03762](https://arxiv.org/abs/1706.03762) | PDF p. 9 | Title and author |
| [1710.10903](https://arxiv.org/abs/1710.10903) | PDF p. 9 | Title and author |
| [1907.12972](https://arxiv.org/abs/1907.12972) | PDF p. 8–9 | Title and author |
| [2007.11202](https://arxiv.org/abs/2007.11202) | PDF p. 9 | Title and author |
| [2008.01918](https://arxiv.org/abs/2008.01918) | PDF p. 8 | Title and author |
| [2102.09587](https://arxiv.org/abs/2102.09587) | PDF p. 8 | Title and author |
| [2106.03535](https://arxiv.org/abs/2106.03535) | PDF p. 8 | Title and author |
| [2202.13013](https://arxiv.org/abs/2202.13013) | PDF p. 9 | Title and author |
| [2205.11172](https://arxiv.org/abs/2205.11172) | PDF p. 9 | Title and author |
| [2205.12454](https://arxiv.org/abs/2205.12454) | PDF p. 9 | Title and author |
| [2205.13892](https://arxiv.org/abs/2205.13892) | PDF p. 8 | Title and author |

### [2306.15006](https://arxiv.org/pdf/2306.15006) — 2 citations

| Cited arXiv ID | Reference location | Match |
|---|---|---|
| [1706.03762](https://arxiv.org/abs/1706.03762) | PDF p. 13 | Title and author |
| [1810.04805](https://arxiv.org/abs/1810.04805) | PDF p. 12 | Title and author |

### [2106.03535](https://arxiv.org/pdf/2106.03535) — 2 citations

| Cited arXiv ID | Reference location | Match |
|---|---|---|
| [1609.02907](https://arxiv.org/abs/1609.02907) | PDF p. 15 | Title and author |
| [1710.10903](https://arxiv.org/abs/1710.10903) | PDF p. 15 | Title and author |

### [2412.07236](https://arxiv.org/pdf/2412.07236) — 1 citations

| Cited arXiv ID | Reference location | Match |
|---|---|---|
| [2405.18765](https://arxiv.org/abs/2405.18765) | PDF p. 13 | Title and author |

### [2407.11214](https://arxiv.org/pdf/2407.11214) — 3 citations

| Cited arXiv ID | Reference location | Match |
|---|---|---|
| [2302.12433](https://arxiv.org/abs/2302.12433) | PDF p. 10 | Title and author |
| [2309.04295](https://arxiv.org/abs/2309.04295) | PDF p. 12 | Title and author |
| [2404.09939](https://arxiv.org/abs/2404.09939) | PDF p. 11 | Title and author |

## Regression checks

The offline Pages validator verifies publication rules, immutable dataset hashes, connectivity and shortest routes. The engine regression asserts every shipped challenge's minimum route, legal direction, equal-probability Shuffle buckets and reverse reachability. Export tests verify curated source edge coverage and versioned publication. Run from the repository root:

```bash
python3 tools/lite/validate_pages.py
node --test tools/lite/tests/core.test.mjs
python3 -m unittest discover -s tools/lite/tests -p 'test_*.py'
node --check public-dashboard/play/app.mjs
node --check public-dashboard/play/route-graph.mjs
node --check public-dashboard/dashboard.js
```

Local results: Pages validator passed; 35 Node and 17 Python tests passed; all three syntax checks passed. The local browser smoke test could not launch because the Chromium wrapper's binary was missing; the PR workflow includes the browser integration gate.

For future datasets, repeat both stages: confirm each directed citation against primary bibliography evidence, then independently verify every challenge's exact minimum route under its permitted direction. Graph connectivity alone does not establish academic citation authenticity. Keep historical dataset IDs unchanged, and do not invent edges to fill missing hop buckets.

## Modifier solvability audit

The original bibliographic records, citation facts and immutable snapshots are unchanged. The engine now independently checks all 700 canonical challenges across all eight modes against a separate breadth-first search in the regression suite. Only eligible pairs with a route of at least two hops are listed. Counts (snapshot × modifier):

| Snapshot | Standard | References | Citing | No repeats | Limited | Blind | Hardcore | Historical (through 2019) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Active academic | 500 | 158 | 6 | 500 | 500 | 500 | 500 | 17 |
| Archived academic | 120 | 34 | 5 | 120 | 120 | 120 | 120 | 64 |
| Fictional practice | 80 | 37 | 9 | 80 | 80 | 80 | 80 | 0 |

No Repeats has a simple shortest path by definition. Limited allows two more moves than that path. Blind and Hardcore preserve the underlying route direction. No fictional paper is eligible for Historical because none meets the 2019 cutoff. The user can change the modifier or collection rather than receiving an invalid task. Counts reflect verified snapshot links, not the global literature.
