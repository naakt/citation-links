# Where Online sends a player to Lite

Reviewed earlier main at `dd14079` and current main at `1791894` (which includes rollout #142) with the main-menu shortcut, explorer navigation and private rematch changes applied together. The combined checkout contained 198 tracked text files, including 57 under `online/`. The scan covered Online's page templates, dashboard, JavaScript navigation, server routes, shared browser modules, VPS configuration and publication path. The destination column describes what opens when a player follows the link.

## Player-facing links

| Source and visible control | Destination | What the player gets | Present on earlier main |
| --- | --- | --- | --- |
| [Online page template](../online/ui/page.html), [explorer header](../online/ui/explore.html), [privacy header](../online/ui/privacy.html) · Research Race Online wordmark | `/play/` | The site-wide menu served by the Lite client. On an online-enabled VPS the proposed menu also offers ranked play and resume. The separate “Online Play” back link goes to the online lobby. | Yes |
| [Online explorer](../online/ui/explore.html) · Lite explorer | `/play/explore.html` | Untimed exploration of Lite's selectable browser datasets. The player leaves the server's active-edition explorer. | Yes |
| [Online guide](../online/ui/how-to-play.html) · Try the four-hop guided race | `/play/?practice=guided#how-to-play` | Lite's fictional guided practice. The shorter example and walkthrough on the Online guide run within Online. | Rollout addition |
| [Account settings](../online/ui/account.html) · My browser bibliography | `/play/?open=bibliography#settings` | The bibliography stored in this browser on this origin. | Rollout addition |
| Account settings · Export or clear Lite browser data | `/play/?open=privacy#settings` | Lite's local export and clearing controls. Online identity deletion has its own Online page. | Rollout addition |
| Account settings · Practice with a personal timing or cursor ghost in Lite | `/play/#play` | The Lite setup screen. The player still selects or configures their ghost there. | Rollout addition |
| [Public dashboard source](../online/dashboard/index.html) · Play Research Race Lite | `./play/` | Lite's main menu, relative to the dashboard's publication root. | Yes, in `public-dashboard/index.html` |
| Public dashboard · Explore citation hubs | `./play/explore.html` | Lite's hub explorer. | Yes |
| Public dashboard · Explore paper connections | `./play/paper.html` | Lite's single-paper explorer. | Yes |
| Public dashboard · Explore between papers | `./play/between.html` | Lite's between-papers explorer. | Yes |

The repeated wordmark accounts for three source links. Current main contains twelve such link declarations across these surfaces. Four arrived in rollout #142. The dashboard's exploration link labels and the guide's four-hop link do not visibly say “Lite.” The bibliography link says “browser” but also changes edition. The dashboard source moves to `online/dashboard/` during the source reorganization. The default game image publishes the staged `play/` tree and serves the main menu at its root redirect. It does not expose a dashboard at `/online/dashboard/`.

## Routing and other references

- The VPS defaults to redirecting `/` to `/play/`. `/walkthrough.html` also redirects to the hosted Pages walkthrough. These are site-level routes. [Caddy configuration](../deploy/vps/Caddyfile)
- The online overlay redirects `/play/online.html`, `/play/online-guide.html` and `/play/catalogue.html` in the reverse direction, to the Online lobby, guide and explorer. The static bridge pages also point toward Online. [Overlay routes](../deploy/vps/routes.caddy)
- The Online game uses `/play/` URLs to load shared styles, game rules, citation renderers, graph controls and pace calculations. Those requests load assets while the player stays in Online. The shared appearance preference retains a key containing “lite.” [Online image](../online/Dockerfile) · [Appearance settings](../online/ui/preferences.mjs)
- The Online privacy notice explains separate Lite browser data, and the dashboard explains that Lite scores do not contribute to Online rankings. These statements have no navigation action. [Privacy notice](../online/ui/privacy.html) · [Dashboard](../online/dashboard/index.html)
- Ranked start and resume, room invitations, rematches, the custom challenge share link and dossier review stay in Online. Reading-list source links, dashboard DOI links and the configured operator contact are external destinations. The dossier download is a local file action.

The most easily mistaken handoff is the **Online** wordmark. Its accessible name describes the main menu, while its visible label can suggest the online lobby. The guide and dashboard links listed above are the other places where an edition label would help a player predict the destination.

## Concurrent edition-link change

[PR #145](https://github.com/naakt/citation-links/pull/145) changes the wordmark in all three templates to the Online lobby, adds a lobby link to the active Online catalogue, and names Lite in the guide and bibliography links. With that PR applied, the three wordmark declarations stay in Online, leaving nine Lite-directed declarations across the game and dashboard sources. Five are inside the Online game and four are in the dashboard. The Lite explorer, browser-data tools, guided practice and dashboard destinations remain available.
