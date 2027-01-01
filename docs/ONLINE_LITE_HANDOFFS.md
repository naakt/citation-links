# Where Online sends a player to Lite

The Online game links to Lite from the explorer, guide and account settings. The destinations below are served by the VPS static site. The public dashboard is published separately.

## Player-facing links

| Source and visible control | Destination | What the player gets | History (relative to `dd14079`) |
| --- | --- | --- | --- |
| [Online explorer](../online/ui/explore.html) · Explore in Lite | `/play/explore.html` (hubs), `/play/paper.html` (paper connections), or `/play/between.html` (between papers) | Opens the same exploration mode in the browser catalogue. The link carries no Online paper IDs, searches or route endpoints. | Previously opened hubs in every mode |
| [Online guide](../online/ui/how-to-play.html) · Try the four-hop guided race in Lite | `/play/?practice=guided#how-to-play` | Lite loads the fictional demo for practice and loads the default academic snapshot when the player exits to Help. The shorter example and walkthrough on the Online guide run within Online. | Rollout addition |
| [Account settings](../online/ui/account.html) · My Lite bibliography | `/play/?open=bibliography#settings` | The bibliography stored in this browser on this origin. | Rollout addition |
| Account settings · Export or clear Lite browser data | `/play/?open=privacy#settings` | Lite's local export and clearing controls. Online identity deletion has its own Online page. | Rollout addition |
| Account settings · Practice with a personal timing or cursor ghost in Lite | `/play/?open=ghost#play` | The personal ghost settings for the selected Lite challenge. | Rollout addition |
| [Public dashboard source](../online/dashboard/index.html) · Play Research Race Lite | `./play/` | Lite's main menu, relative to the dashboard's publication root. | Yes, in `public-dashboard/index.html` |
| Public dashboard · Explore citation hubs | `./play/explore.html` | Lite's hub explorer. | Yes |
| Public dashboard · Explore paper connections | `./play/paper.html` | Lite's single-paper explorer. | Yes |
| Public dashboard · Explore between papers | `./play/between.html` | Lite's between-papers explorer. | Yes |

Five links in the Online game and four on the public dashboard open Lite features. The guide and account links name Lite explicitly. The default VPS game image serves the main menu at its root redirect. On an Online-enabled VPS, the menu shows Online in its header and browser tab. Choosing Local Play switches both to Lite. The dashboard is published separately.

## Routing and other references

- The VPS defaults to redirecting `/` to `/play/`. `/walkthrough.html` also redirects to the hosted Pages walkthrough. These are site-level routes. [Caddy configuration](../deploy/vps/Caddyfile)
- The online overlay redirects `/play/online.html`, `/play/online-guide.html` and `/play/catalogue.html` in the reverse direction, to the Online lobby, guide and explorer. The static bridge pages also point toward Online. [Overlay routes](../deploy/vps/routes.caddy)
- The Online game uses `/play/` URLs to load shared styles, game rules, citation renderers, graph controls and pace calculations. Those requests load assets while the player stays in Online. The shared appearance preference retains a key containing “lite.” [Online image](../online/Dockerfile) · [Appearance settings](../online/ui/preferences.mjs)
- The Online privacy notice explains separate Lite browser data, and the dashboard explains that Lite scores do not contribute to Online rankings. These statements have no navigation action. [Privacy notice](../online/ui/privacy.html) · [Dashboard](../online/dashboard/index.html)
- Ranked start and resume, room invitations, rematches, the custom challenge share link and dossier review stay in Online. Reading-list source links, dashboard DOI links and the configured operator contact are external destinations. The dossier download is a local file action.
- The Research Race Online banner opens the site’s main menu at `/play/`. From there, Online Play opens the three-mode lobby. **Explore Online papers** opens the active catalogue directly from that menu. In the explorer, **Explore in Lite** switches to the browser catalogue. The account page also links to the active Online catalogue. [Online header](../online/ui/page.html) · [Player account](../online/ui/account.html)
