# Academic Citation · Research Race Lite

A static, browser-based academic citation racing game for GitHub Pages. Navigate from a starting paper to a target by following citation links before time runs out.

**Play:** [Research Race Lite](https://naakt.github.io/citation-links/play/) (available once GitHub Pages deployment succeeds).

## How to play

1. Open the game at its library-themed main menu. Choose **Play**, **How to play** (rules and guided tutorial), or **Settings** (Reading Room, After Hours or System appearance).
2. On the Play setup screen choose the arXiv interdisciplinary research collection or fictional practice, a daily or specific challenge, or balanced **Shuffle**. Set **Maximum shuffle hops**, time limit and final-paper hint, and review your local leaderboard.
3. Select the prominent **Play — Start race** action at the bottom of setup. The timer starts only then. Follow reference links (or references and citing papers, depending on the challenge), and use the filter to narrow your choices.
4. Toggle **Show route graph** alongside the text route to see visited papers, arrows for your travel direction, chronological hop numbers and visit numbers, repeated-hop counts, unobstructed routed edges, and dashed available next hops. On phones and small tablets the entire graph initially fits the viewport; tap the graph or use +/− to zoom, then Fit to reset. Reach the target to see your route, transition timings, graph, and reading list. Copy a pinned challenge link to race independently with friends.

The guided tutorial uses fictional records and is available from How to play or directly from race setup. A dimmed backdrop, instruction pop-up and Santa-hat marker point to the next action. Use the highlighted citation directly or filter by any matching title text; exit the walkthrough at any time. The arXiv interdisciplinary collection has 121 papers, 155 curated citation edges, and 500 solvable challenges. It adds 34 biology, 33 neuroscience and 33 mathematics papers to the original 21-paper neural-network collection. The old snapshot remains available for pinned challenge links. Shared links bypass the splash and open the exact challenge setup without starting the race. The practice graph is separate. Scores are browser-local and unverified, not suitable for prizes. Lite has no live multiplayer, accounts, API, or server.

## Balanced Shuffle

Shuffle chooses an available shortest-route length with equal probability, then chooses a verified challenge of that length. The active arXiv collection has 223 two-hop, 123 three-hop and 154 four-hop challenges, so unrestricted Shuffle gives each length a one-third chance. The fictional collection offers 2–6 hops. Missing lengths are skipped; a challenge can repeat if it is the only one at the drawn length. The maximum applies only to Shuffle, not to the daily challenge, direct selection, shared links or actual moves during a race.

## Race cost (lower wins)

For completed races, Race Cost v3 combines **60% path efficiency** and **40% elapsed time**, on a 0–1,000 point base penalty scale. A shortest possible route incurs no path penalty; time is measured against the selected race limit. A significantly faster detour can beat a slower shortest route. For example, on a four-hop optimum and five-minute limit, 4 hops in 90 seconds costs 120 points, 5 hops in 30 seconds costs 160, and 4 hops in 150 seconds costs 200. Turn **Final-paper hint** off before starting for a 20% credit on the rounded time penalty (lower cost is better); with the hint on, the target is highlighted and pinned first whenever it is a legal, matching citation. Off keeps normal alphabetical order and removes the live graph target marker. The setting is fixed for the race and included in copied challenge links. During a normal race, the optional link hint removes floor(30% of all legal options) for +50 cost, once per paper visit. At 3× the challenge’s shortest route, automatic rescue removes floor(80%) at every remaining paper, charging +150 cost once if links are actually removed. Both preserve at least one shortest next hop; penalties are added to the base cost even above 1,000. Guided practice always uses the final-paper hint, but disables paid hints and rescue. Only compare results using the same pinned challenge, dataset version, time limit and scoring version. Ties favor fewer hops, then faster elapsed time. Expired/quit races are not scored; fictional practice is unranked and never saved. Scores remain unverified and browser-local; the VPS dashboard is unchanged. See [the full formula](docs/LITE.md#race-cost-v3).

## Library appearance

Choose **Reading Room**, **After Hours (Dark Walnut and Candlelight)**, or **System** in the header Appearance control. Both themes support the same game and research dossier. The preference is local to this browser and can be changed without interrupting a race.

## My bibliography (Settings)

Open **Settings → My bibliography** to save a DOI or arXiv identifier, title, optional authors and year. Manually record citation directions you have verified between your papers and the active academic collection or other saved papers. Papers without a playable route remain saved until connected. **Play my bibliography** (or the local collection in Play setup) generates reachable 2–6 hop challenges involving your papers. Up to 100 papers and 500 citations are stored only in your browser. The public dataset is unchanged; local challenges have independent score scopes and cannot be shared as pinned challenge URLs. Local result text can be copied explicitly. See [local bibliography details](docs/LITE.md#my-bibliography).

## Research dossier

After a win or timeout, the reading list shows each real paper’s references and citing papers **within the pinned dataset**, not worldwide totals. Fictional practice is explicitly labeled and does not display genuine citation counts.

## Local leaderboard

Your browser retains fastest and slowest completed times, lowest Race Cost and completed-race counts for each comparable challenge (both hint modes, with adjusted cost and mode labels), independently of the 50-entry recent history. Your favorite linking paper is the most frequently chosen intermediate paper in completed real-paper races in the selected snapshot. Practice, expired and quit races do not contribute. Records are bounded, stored locally without cookies, not verified or shared, and can be cleared together. See [retention and migration details](docs/LITE.md#browser-local-leaderboard).

## Run locally

Requires Python 3 and Node.js 22 for validation; gameplay requires only a current browser with JavaScript and Web Crypto.

```bash
python3 tools/lite/validate_pages.py
node --test tools/lite/tests/core.test.mjs
python3 -m unittest discover -s tools/lite/tests -p 'test_*.py'
python3 -m http.server 8085 --directory public-dashboard
```

Open http://localhost:8085/play/. Do not open the HTML via a file URL.

The Pages workflow also runs the Chromium integration smoke test before deployment.

See [deployment, dataset provenance, exports, rollback, and browser testing](docs/LITE.md), [bibliography and shortest-route audit](docs/BIBLIOGRAPHY_AUDIT.md), [changelog](CHANGELOG.md), and [repository instructions](AGENTS.md).

This repository contains the Lite static edition and its dataset tools only. The separate full VPS edition is not included. The validator rejects nonempty public statistics pending owner review of private export and release safeguards. The dashboard starts with an empty public statistics snapshot; Lite does not submit scores to it.
