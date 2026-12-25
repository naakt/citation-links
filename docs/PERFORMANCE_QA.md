# Performance QA — bounded result rendering

Run from the root:

```bash
node --expose-gc tools/lite/tests/benchmark_engine.mjs
python3 tools/lite/tests/browser_smoke.py
```

The latter requires the documented Playwright/Chromium setup. Fixtures are generated in a temporary HTTP tree only, never committed to public datasets. Chromium tests the 10,000-paper / 100,000-edge graph on desktop and a 360px viewport at 4× CDP CPU throttling, then traverses a separate 60-hop synthetic chain and asserts pagination and full download. Timings are descriptive, not flaky pass/fail thresholds. This is emulation, not real-device measurement.

## Before / after (local Node, single run)

| Measurement | Before | After |
|---|---:|---:|
| Synthetic 10,000-paper / 9,999-edge hub graph construction (ms) | 77.68 | 86.62 |
| Cold hub neighbors (ms) | 25.81 | 12.41 |
| Hub filter p95 (ms) | 3.86 | 3.03 |
| Visible rows for a 10,000-hop synthetic report | 10,000 | 40 |
| Max initially rendered dossier cards | All consulted papers | 12 |
| Collapsed ghost split rows | Up to 256 | 0 |

Single-run timings are noisy; no claim of engine speedup based on them. The 100,000-edge fixture constructed in 204.47 ms and filtered at p95 3.72 ms locally. The 10,000-hop report model took p95 6.78 ms, first-page extraction p95 0.017 ms, and two-node repeated-route aggregation/layout p95 7.16 ms. PR #43’s [successful CI validation job](https://github.com/naakt/citation-links/actions/runs/51755820479/job/159999214897) reported 0.206 s desktop and 0.695 s 4× throttled mobile load/start/filter for the 10k/100k fixture; pagination and complete download passed. Local browser binary was unavailable; these are CI emulation measurements. The monotonic timer still uses performance.now(), and the complete route remains in memory until leaving results.


## Memory and DOM follow-up

Comparable local Node heap retained during graph indexing (forced GC before and after; same synthetic fixture, original pre-follow-up engine versus reconciled engine). Bytes are approximate and the actual process RSS is workload/allocator dependent.

| Fixture | Baseline heap delta | Reconciled heap delta |
|---|---:|---:|
| Published arXiv starter (21 papers) | 14,232 B | 15,520 B |
| Published arXiv interdisciplinary (121 papers) | 68,496 B | 68,496 B |
| Fictional graph (14 papers) | 10,088 B | 10,088 B |
| 10,000-paper hub | 4,746,952 B | 4,746,600 B |
| 10,000-paper / 100,000-edge dense graph | 9,546,808 B | 9,585,112 B |

There is no claim of lower indexing memory. The major improvement is bounded rendered result DOM. The benchmark now prints heap and RSS deltas for each fixture; Chromium prints JS heap delta and total DOM element count after load/start/filter under desktop and throttled mobile. CI checks the functional row/card limits rather than flaky memory/time thresholds.

The reconciled production run [51758185708](https://github.com/naakt/citation-links/actions/runs/51758185708) passed the desktop/mobile fixture, with 0.246 s desktop and 0.844 s 4× mobile load/start/filter. Real-device profiling remains recommended.


## Full local evidence replay

The benchmark now builds 1,000 distinct legal completions across the active arXiv collection and projects scores, career, achievements and ghosts. This exercises the evidence retention cap without creating actual user data or evaluating wall-clock time as a CI gate.

| Replay (local Node; descriptive single runs) | Wall time |
|---|---:|
| Previous synchronous projection | 4,479 ms |
| Reuse validated in-memory score boards | 2,541 ms |
| Time-sliced replay, including scheduling | 2,142 ms |

During the sliced run a 10 ms diagnostic timer ran 140 times; a separate run of the committed benchmark measured 1,585 ms synchronous and 1,727 ms sliced with 117 callbacks. the original synchronous path cannot service callbacks until it returns. These timings depend on CPU, runtime, GC and scheduling and are not directly measured on a physical phone. UI replay yields after approximately 12 ms of work, not a hard per-race maximum; one long proof can exceed that budget. No hash, score or retention rules changed. A deterministic differential test compares replay outputs with independently recorded finishes across scoring versions, modifiers and pinned datasets. Browser smoke migrates a 120-entry fixture, checks the complete replay and deletes it. A reset during replay invalidates stale projections.

### Citation route exploration

The engine benchmark now measures breadth-first path search plus one-hop deduplication, segment preparation, and bounded graph-page layout for every retained public snapshot and the existing 10k/100k synthetic graphs. These are descriptive p50/p95 measurements; search is O(V + E) and uses indexed adjacency with a head-index queue, while the rendered page is capped at five path and twelve adjacent nodes. Results vary by hardware and dataset; no wall-clock threshold is imposed.
