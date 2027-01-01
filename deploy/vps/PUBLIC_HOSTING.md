# Public hosting first — direct HTTPS

Launch the game directly on the VPS before configuring Cloudflare. The existing Caddy container terminates public HTTPS and forwards same-origin online requests to the private Node/SQLite service. No Cloudflare account, DNS proxy, token, tunnel, extra daemon or paid service is necessary. GitHub Pages Lite remains independently hosted.

**Hardware envelope:** Debian 13, 1 vCPU, 1 GiB RAM, 25 GB system SSD plus 20 GB attached SSD. Keep the existing 128 MiB Caddy and 448 MiB Node/SQLite limits (128 MiB V8 old-space), 64 PIDs per container, and no container swap. This one-shot verifier uses the system Python standard library and curl, not a resident process. Build and prepare catalogues off-host. Require at least 150 MiB available RAM, 5 GiB system free and 2 GiB attached free before the online release. Initial acceptance is 20 simultaneous active clients, p95 <= 500 ms, zero OOMs/restarts; actual host testing is mandatory, not implied by CI.

## 1. Prepare the origin

- Review and land the dependent production-readiness series in order. Use the reviewed main commit and its matching verified image bundle; do not deploy drafts or PR artifacts. Follow [the deployment runbook](README.md) for installing Docker, mounting the separate SSD, preparing state, loading prebuilt images and [catalogue transfer](../../docs/CATALOG_TRANSFER.md).
- For a hostname launch, choose a DNS hostname under your control. Set exactly one A record to the VPS's assigned public IPv4, with no AAAA or additional A records for this IPv4-only deployment. Use DNS-only records (no proxy). Check public authoritative/public resolver records independently, without a hosts-file override. The wrapper checks the local system resolver and the connected IP; it does not change DNS.
- Review provider firewall and [SSH-preserving hardening](HARDENING.md) before opening web ingress. Preserve existing independent human and agent SSH access plus provider console recovery. Open only public TCP 80/443 for web traffic, allowing Caddy automatic certificate validation and redirects. Keep Node 3000, probe 9090, Docker API 2375/2376 and internal 8080/8443 unexposed. Review actual public listeners and provider rules from outside; Docker-published ports may bypass some host firewall rules. Do not replace SSH access or trust arbitrary forwarded headers. Caddy stores TLS state in persistent volumes.
- Install Python 3, curl, trusted CA certificates, and the prerequisites from the runbook. Do not run container builds/data ingestion on this VPS. Review the privacy contact, state retention, backups, restore rehearsal, reboot recovery and independent alerts. Public network exposure is not approval for general player traffic.

For an IP-only launch, use the assigned public IPv4 as both arguments to `public-release.sh`, and as `CITATION_DOMAIN` in the service environment. Caddy uses the Let’s Encrypt short-lived IP certificate profile and persistent certificate storage. Keep port 80 or 443 reachable for renewals and monitor the public certificate expiry. Verification checks the IP subject alternative name with the system trust store and checks the standard HTTP redirect. [Let’s Encrypt IP certificates](https://letsencrypt.org/2026/01/15/6day-and-ip-general-availability)

## 2. Select the launch edition and start

Use a root-controlled, clean checked-out release. Replace the examples with the actual domain, assigned IP and genuine operator contact; substitute the same values into the root-owned production environment for systemd. The built-in online catalogue is a bounded initial edition, not the full academic dataset.

```sh
export DOMAIN=game.example.org
export DIRECT_PUBLIC_IPV4=REPLACE_WITH_ASSIGNED_PUBLIC_IPV4
export EDGE=direct ONLINE=1 CATALOG=0
export PUBLIC_PRIVACY_CONTACT_URL=https://example.org/contact
sh deploy/vps/public-release.sh plan "$DOMAIN" "$DIRECT_PUBLIC_IPV4"
sh deploy/vps/public-release.sh deploy "$DOMAIN" "$DIRECT_PUBLIC_IPV4"
```

- Full online game with approved external edition: set `CATALOG=1` and `CATALOG_VERSION` to the exact approved edition ID, after the attached catalogue is verified and installed as documented. Set the same options in the systemd environment. Never represent synthetic QA data as the full catalogue.
- Lite-only launch: set `ONLINE=0 CATALOG=0`. The root leads to `/play/` for both profiles. Online Play opens the local VPS lobby in the online profile and the hosted online game on static sites.
- Plan requires matching DNS but does not bind ports. Deploy uses the existing locked release process, mount and resource checks, and preloaded revision-labelled images. It refuses to implicitly switch an active tunnel profile supplied in the environment. No DNS, firewall or Cloudflare setting is changed. The online deploy requires a nonempty HTTPS privacy contact without credentials, query or fragment; the operator must confirm its actual ownership and accessibility.
- A failed verification may leave services running; troubleshoot or use the existing controlled stop/rollback procedure. Do not announce a successful launch or automate blind retries. Retain the prior compatible image, settings, state and TLS volumes.

## 3. Verify independently before inviting players

On a different Internet connection (not SSH on the origin), use Python 3 and curl with normal system trust, no hosts-file override, and the exact reviewed checkout. Set the selected flags and assigned public IP/domain again. No Docker or VPS credentials are needed:

```sh
ONLINE=1 CATALOG=0 EDGE=direct sh deploy/vps/public-release.sh verify "$DOMAIN" "$DIRECT_PUBLIC_IPV4"
```

For the approved external catalogue use the exact same `CATALOG=1 CATALOG_VERSION=...` as the deployment; for Lite use `ONLINE=0 CATALOG=0`. Verification requires a matching DNS resolution and actual IPv4 connection, normal HTTP redirect to HTTPS on 443, trusted hostname-valid TLS, appropriate game root and Lite fallback, JavaScript MIME type, absence of selected private paths, and Online health, anonymous session and public privacy contact when enabled. The combined profile also verifies the Solo, Multiplayer and Custom entry pages and the MIME type of their shared race module without creating any player state. It never follows redirects or disables certificate verification. It is not a comprehensive vulnerability scan.

Complete the [production readiness gates](../../docs/PRODUCTION_READINESS.md) including the controlled real-host load test, recovery and security/firewall review. Open the public HTTPS game on mobile and desktop, play a race and check two independent anonymous queue clients if online is enabled. Confirm the direct URL also works from an unrelated network and record the results. Only then invite a small beta group; avoid exceeding the measured capacity. Do not change GitHub Pages.

## 4. Optional Cloudflare migration later

After direct public hosting is proven, [review the Cloudflare plan](CLOUDFLARE.md). Test the named tunnel and resource cost on a staging hostname first, including independent human/agent SSH, anonymous queue performance, caching exclusions and HTTPS cookie/origin behavior. In an approved maintenance window, switch to the reviewed loopback-only `EDGE=tunnel` profile and make the corresponding DNS/routing changes. Close direct public web ingress only after the external tunnel is verified; retain a documented direct rollback route. Do not add a Cloudflare token to Git or run both conflicting public/loopback origin profiles simultaneously. Firewall, DNS and Cloudflare changes remain separate operator-approved actions.
