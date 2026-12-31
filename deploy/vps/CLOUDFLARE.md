# Cloudflare Free: prioritized protection for a DigitalOcean Debian 13 VPS

**Design and owner rollout checklist, not an installed configuration.** Target the dedicated 1 vCPU / 1 GiB RAM / 25 GB SSD Droplet with an optional 20 GB attached SSD. Keep the GitHub Pages Lite deployment, browser-local play, and existing direct SSH access for humans and agents independent of Cloudflare. A domain under the owner's control is needed for a stable public game hostname; domain registration and VPS costs are separate from Cloudflare's free services. Free-plan limits can change; confirm them in the dashboard before applying any setting.

**Rollout order:** first establish and independently verify the [direct public HTTPS release](PUBLIC_HOSTING.md). The optional Cloudflare profile is a separate later migration; its priorities below apply only within that phase. No Cloudflare service is required for public launch.

## Priorities

| Priority | Free offering | Recommendation and trade-off |
| --- | --- | --- |
| P0 | [Cloudflare Tunnel](https://developers.cloudflare.com/tunnel/) | Use a named, persistent outbound-only HTTP tunnel for the game hostname. Close public web ingress after the tunnel and independent SSH paths are proven. No paid Argo routing is needed. A tunnel does not protect the Droplet's public IP or SSH itself. |
| P0 | [DDoS protection](https://developers.cloudflare.com/ddos-protection/) | Automatic edge mitigation on proxied web traffic. It does not replace DigitalOcean network protection or protect unproxied services. |
| P0 | [Free Managed WAF ruleset](https://developers.cloudflare.com/waf/managed-rules/) and [custom rules](https://developers.cloudflare.com/waf/custom-rules/) | Enable the free managed ruleset. Up to five custom rules per zone; narrower coverage than paid plans. Start with high-confidence probes, scope to the game hostname, and review false positives. |
| P1 | [CDN / cache rules](https://developers.cloudflare.com/cache/how-to/cache-rules/) | Cache public immutable citation snapshots and versioned static assets at the edge to conserve CPU and bandwidth. Do not cache personalized or mutable content. |
| P1 | [Rate limiting](https://developers.cloudflare.com/waf/rate-limiting-rules/) | One free edge rule per zone with a 10-second counting window; reserve for an expensive, abusive route. Server-side limits remain necessary for any future multiplayer API. |
| P1, conditional | [Bot Fight Mode](https://developers.cloudflare.com/bots/get-started/bot-fight-mode/) | Try only after baseline QA and monitor for false positives. Free mode applies zone-wide and cannot be bypassed with a WAF Skip rule. It can challenge legitimate API, curl and browser automation traffic; disable if it breaks deployment probes or play. |
| P2, optional | [Block AI bots](https://developers.cloudflare.com/bots/plans/free/) | Consider for unwanted scraping; respect intended discoverability of the public academic graphs. Crawlers may evade detection; not a substitute for rate limits. |
| P2, future server | [Turnstile](https://developers.cloudflare.com/turnstile/plans/) | Use selectively at abuse-prone session or matchmaking creation, before the race timer starts. Free plan has up to 20 widgets and unlimited challenges. Not useful as a mandatory gate for static Lite, and not proof of fair play. |
| P2, optional | [Zero Trust Access](https://www.cloudflare.com/plans/zero-trust-services/) | Free for up to 50 authorized users; useful for a separate, private administrative web hostname, not public game login. Do not move or gate existing SSH behind Access in this rollout. |

Do not enable paid subscriptions or add Workers, databases, proxies or a second VPS solely to implement this proposal. Observe actual cloudflared CPU / RSS, memory pressure, and reconnect behavior on the 1 GiB profile before production acceptance.

## P0: keep SSH independent and available

The target architecture is:

    Public HTTPS -> Cloudflare edge (DDoS/WAF/cache) -> named tunnel
                 -> cloudflared on Debian 13 -> HTTP on 127.0.0.1:8080
                 -> non-root Caddy container -> game

    Authorized human / agent -> existing direct SSH endpoint -> sshd

Preserve the existing SSH port(s), addresses, human and agent source access, SSH daemon configuration, authorized public keys, account access and host-key trust files (including known_hosts). Do not revoke, overwrite, rotate or commit keys, fingerprints, host files, SSH endpoint details, tunnel tokens or other secrets. No SSH account/key changes are required for an HTTP tunnel.

Normal Cloudflare HTTP proxying [does not proxy direct SSH](https://developers.cloudflare.com/dns/proxy-status/use-cases/). Keep the existing SSH IP or DNS-only hostname working; do not orange-cloud it or replace its DNS record with the game tunnel. If the current web and SSH hostname is shared, use a separate game hostname until a separately reviewed migration is possible. The public IP may remain known via SSH: the firewall must still prevent origin web bypass.

Use the free [DigitalOcean Cloud Firewall](https://docs.digitalocean.com/products/networking/firewalls/getting-started/quickstart/) as the outer firewall, in addition to the host firewall. Review all effective firewall rules, including attached firewalls, IPv4 and IPv6, before changing ingress. Docker-published ports may bypass normal host INPUT rules; after cutover, bind the origin to loopback as defense in depth.

| Traffic | Proposed final policy |
| --- | --- |
| Existing SSH TCP port(s) (22 if default) | Preserve current authorized administration sources and access. Do not narrow sources until both existing human and agent paths are independently confirmed; if addresses change or are unknown, retain the present SSH rule pending separate review. |
| Public TCP 80/443 | Close only after verifying public tunneled HTTPS and SSH. No direct web bypass for IPv4 or IPv6. |
| Origin 8080/8443, Docker/API and internal health port | Do not expose publicly; loopback or internal container network only as appropriate. |
| Outbound tunnel | Permit TCP and UDP 7844 to documented Cloudflare tunnel destinations; see [tunnel firewall requirements](https://developers.cloudflare.com/tunnel/configuration/). |
| Other outbound | Preserve required DNS, HTTPS, Debian/Docker package updates and other already-reviewed application dependencies. Avoid unrelated egress changes during ingress cutover. |

### Staged owner rollout (no automatic firewall or DNS changes)

1. Review the current deployment and other pending VPS changes, particularly [SSH-preserving hardening #85](https://github.com/naakt/citation-links/pull/85), [resource limits #86](https://github.com/naakt/citation-links/pull/86) and [anonymous ranked play #84](https://github.com/naakt/citation-links/pull/84). These are separate proposed changes, not assumed merged. The hardening proposal retains public 80/443 for direct HTTPS; reconcile that policy before switching to tunnel-only web ingress. Do not run competing firewall/deploy automation.
2. Export the current firewall rules, DNS records and known-good release settings to private storage. Keep an existing SSH shell open, establish fresh human and agent SSH sessions via their original endpoints, and verify key/host trust. Confirm owner access to DigitalOcean's out-of-band [Recovery Console](https://docs.digitalocean.com/products/droplets/how-to/recovery/); the ordinary browser Droplet Console is not a substitute for out-of-band recovery. Arrange an owner-controlled rollback or timed host-firewall trial before changing any network rule. Stop if any access or recovery check fails.
3. Set up a persistent named tunnel using the official Cloudflare instructions on a staging game hostname, running cloudflared as a supervised service. Store credentials outside the checkout with restricted access. Route only HTTP game traffic to the loopback upstream; no SSH routing, wildcard service exposure or public admin route. Verify external HTTPS and a correct hostname, redirect, assets and Web Crypto functionality; retain existing SSH paths and a known-good public web release until cutover is approved.
4. Review the release process before moving production: [compose.yaml](compose.yaml) supports loopback binds by default, but [release.sh](release.sh) now supports an explicit EDGE=tunnel profile binding both ports to loopback, using HTTP upstream with public HTTPS terminated by Cloudflare. Persist EDGE=tunnel in the root-owned profile for boot and rollback; direct remains the default. Do not use EDGE=direct for a tunnel deployment.
5. Approve the game DNS cutover separately from firewall changes. Verify game HTTPS and fresh human and agent direct SSH logins from the expected networks, then remove public web ingress at DigitalOcean and the host, including any IPv6 or alternate web-port exposure. Preserve SSH rules, credentials and live sessions; verify again before persisting host changes. Do not remove the SSH access route even temporarily. If either login fails, or the tunnel is unhealthy, stop and restore only the recorded web/network settings using the open session, timed rollback or Recovery Console.
6. Verify public-game access and blocked direct origin web access from an independent network. Recheck after a restart and at the next deployment. Keep the existing direct web release rollback plan privately available, including certificates and DNS; any temporary restoration of public web ingress must be deliberate, not an automatic SSH or firewall reset.

## P0/P1: edge settings

Scope new zone rules to the actual game hostname, not Pages, SSH, or unrelated sites. For the five custom WAF slots, start with high-confidence sensitivity probes (for example /.git/ and /.env), unrelated CMS probes, and non-GET/HEAD methods **only on the currently static game hostname**; reserve remaining slots for observed abuse or narrow future API rules. Review the Free Managed Ruleset before enabling extra rules. Do not rely on User-Agent or country alone to identify bots, or block all traffic from shared university networks.

The single free rate rule should target an expensive page-navigation route (not every asset request). Example trial threshold: 30 matching requests per client IP in 10 seconds, Block for the supported 10-second duration, adjusted using observations of legitimate players and shared IPs. The threshold is not a benchmark. After reviewed backend deployment, move the rule to the most abused session/room creation path; enforce per-session and overall capacity limits at the application too. Test with curl and a browser; do not challenge every hop, or return an HTML challenge inside a JSON API. Use bounded logs and review Cloudflare Security Events during rollout.

Bot Fight Mode is optional, not a prerequisite to the tunnel. It can break curl, monitoring, CI or API requests and is not skippable on Free, even with custom WAF allow/skip rules. Test on a zone where the impact is acceptable, and turn it off if genuine automated checks or browsers are blocked. Keep Under Attack mode for temporary incident response only; it is not a normal gameplay setting.

### Cache without compromising dataset integrity

The current [Caddyfile](Caddyfile) sends no-cache globally. Future reviewed changes can set selective cache headers or scoped cache rules; this document does not enable them.

| Resource | Policy |
| --- | --- |
| /play/datasets/ content-hash filenames listed in the [public manifest](../../public-dashboard/play/manifest.json) | Cache immutable public bytes for up to one year; preserve digest/byte checks. Never replace content at the same versioned URL. |
| Other fingerprinted, public assets | Long TTL only when versioned. |
| /play/manifest.json, HTML, and currently unversioned scripts/CSS | Revalidate; avoid stale imports and mismatched manifest/releases. |
| All /online/* API, private leaderboard/session responses, admin, POST, WebSocket upgrade | Bypass cache; use no-store where appropriate. |

Do not enable blanket Cache Everything or transformations that change dataset bytes. Confirm cache behavior, manifest freshness and successful hash-verified game loading after each release. Keep Pages unchanged.

## P2: future server abuse controls

Main currently ships static Lite. The [ranked-server reference](../../docs/RANKED_SERVER_REFERENCE.md) is not deployed; the anonymous ranked play proposal in #84 uses server-issued guest identity rather than user-provided account names or score totals. Protect future high-cost anonymous session/race/room creation with app-level per-session/IP/concurrency limits, bounded request bodies, replay checks, server-side timing and scoring, and database/retention limits. Do not require Turnstile from the static Pages edition. If used, verify each token server-side with [Siteverify](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/), check expected hostname/action, reject failures/replays, keep the secret only on the server and challenge before timed play. A challenge is not authentication or anti-cheat proof. Do not add a signup flow just for bot mitigation.

If using client IP from Cloudflare headers, trust them only at the verified tunnel/proxy boundary; ignore spoofable client-supplied forwarding headers. Keep WebSocket connection/message rates, sizes and timeouts bounded at the backend if used: Cloudflare's [WebSocket protection](https://developers.cloudflare.com/network/websockets/) inspects the initial HTTP upgrade, not subsequent messages.

## Acceptance checklist before any live change

- [ ] Existing fresh human and agent SSH sessions work before, during and after the web cutover; keys/host trust/session access remain unchanged and Recovery Console access was verified.
- [ ] The provider firewall and host/Docker rules deny public web-origin access on all configured addresses; no Docker, health or admin ports become public.
- [ ] Tunnel restarts recover, HTTPS works externally and no direct origin web ingress returns after restart/deploy/rollback.
- [ ] Public redirect, MIME types, graph manifest and pinned datasets load; a browser can finish practice and a race, and open the explorer. Shared challenge URLs and local scores work, recognizing that different hostnames have separate browser storage.
- [ ] Run [check.sh](check.sh) at the local upstream and the external hostname. It currently requires 404 for blocked/private paths; keep the local 404 requirement and separately document expected edge 403 blocks where a rule is deliberate. Do not weaken the origin exclusion check or interpret a challenge page as a pass.
- [ ] Verify a deliberate excessive-request/spam test is limited, legitimate shared-network play works, and curl/CI health checks are not challenged unexpectedly. Observe edge Security Events, cache HIT/revalidation, VPS memory/CPU, disk and bounded logs during representative load.
- [ ] GitHub Pages validation and browser smoke pass independently. No Cloudflare secret, SSH details or private data enter Git or the Pages artifact.
- [ ] Rollback is reviewed with the owner, preserving SSH and retaining the last known-good web settings. Do not mark the production rollout successful until the above checks pass on the actual Droplet.

Free-plan references are linked throughout; thresholds, service policies and quotas should be rechecked at implementation. This proposal is informational and does not change firewall, SSH, VPS, DNS, Cloudflare or application settings.


## Implemented loopback profile (this PR)

`EDGE=tunnel` in the root-owned production environment applies unchanged to plan/start/stop/deploy/verify/rollback: 127.0.0.1:8080 HTTP, 127.0.0.1:8443 loopback only; public app origin remains HTTPS for secure cookies and exact Origin checks. Use the example ingress configuration with a named tunnel and strict hostname/catch-all; configure credentials privately via the official service workflow. No SSH traffic is routed through it. Caddy continues to overwrite X-Race-Client with its actual immediate peer address. Do not trust unverified CF-Connecting-IP or forwarding headers; in this conservative first profile tunnel users share the address-level rate bucket, while per-title/global caps remain. Test multi-client traffic and 1 GiB memory headroom before adopting it; do not increase limits blindly. The current free-plan quotas are subject to provider change; check the cited official docs before enabling rules. The direct profile remains the tested rollback path, requiring owner-approved DNS and provider firewall changes.

A cache bypass rule for the entire /online/* path is required; challenge-free health/API checks and multiple independent cookie sessions must pass. Never cache personalized data. Keep the existing web ingress until the tested tunnel is ready; preserve independently verified SSH rules and provider console, then close public web ports only after separate cutover approval.
