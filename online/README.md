# Optional Debian VPS online play

Only enable this service on a dedicated HTTPS origin. GitHub Pages and the default Compose file remain local-only. The account UI lives at `/online/`. Use the [Debian guide](../deploy/vps/README.md) for DNS, installation and the reviewed checkout. Use the same environment for every plan, deploy, verify and rollback.

```sh
export ONLINE=1 SIGNUP=closed
sh deploy/vps/release.sh plan "$DOMAIN"
sh deploy/vps/release.sh deploy "$DOMAIN"
sh deploy/vps/release.sh verify "$DOMAIN"
```

Set `SIGNUP=open` and deploy again to allow registration. This permits anyone who can reach the site to register. Close signup and redeploy after onboarding. Use aliases only. There is no email, recovery or identity verification. Passwords are salted with scrypt. Secure HttpOnly cookies expire after seven days. Logout revokes the current session. A single Node 24 process owns the SQLite database. Caddy is the only public entry point and overwrites the address used for in-memory rate limiting. No external database port is needed.

Keep both prior images and back up the private `citation-lite_players` volume before upgrades. Stop the online service before copying its entire volume, including WAL files, and restore only to a compatible release. Restrict backups like credentials. Do not mount the volume in the web server or commit it. The deployment script never removes account data. Check account retention and recovery requirements before a public launch. Switch to local-only by redeploying without ONLINE and explicitly stopping the old online service with the two-file Compose project. Users keep their separate browser histories.

## Server-scored races

After login, start a five-minute race or reload to resume. The server verifies the active arXiv graph digest, selects a solvable two-way challenge and validates each move, player, race ID and sequence inside a SQLite transaction. The clock includes network delay. A graph or scoring version change invalidates unfinished races. Only one active run per account is supported.

The shared Lite engine calculates v6 points including detours and rescue. After nine unsuccessful hops, Auto-resolve records a negative result, never a win. Quit and timeout are unscored. The UI shows the last five scores. SQLite retains results and each player's latest route until replaced or removed by the operator. Plan a retention policy and provide a contact for deletion before inviting users. No endpoint accepts browser scores or imports Lite progress. Legal-move verification cannot rule out route solvers or automation.

## Private multiplayer

1. On the HTTPS VPS, have 2–8 players sign in at `/online/` with separate aliases.
2. Select **Create private room** and share the 16-character code privately. Others enter it under **Join room**. Anyone signed in with the code can join before launch.
3. Check the roster and choose **Start group race**. Only the host can start. Leaving as host before launch closes the room. Waiting rooms expire after 15 minutes.
4. Every player starts on the same paper with the same destination and server deadline. Standings refresh about every 1.5 seconds, so start visibility can vary by that interval plus network delay. Reload to reconnect. Other members see your alias, hop count, status and points, never your route.
5. The highest score wins. Equal scores tie. Unscored players appear last. After quitting or finishing, wait for the remaining players or the five-minute deadline before leaving. The final roster reflects remaining members and expires 15 minutes after launch. Personal results persist separately.

This is a single-server game for small groups. There is no public matchmaking or chat. To smoke-test a deployment, use two independent browser profiles, join one room, compare destinations, make a move, reload and verify that only the moving player's hop count changed. Quit both races, leave and check that Lite still opens at `/play/` without signing in.
