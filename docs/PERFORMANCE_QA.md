# Performance QA — bounded result rendering

Run from the root:

```bash
node tools/lite/tests/benchmark_engine.mjs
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
