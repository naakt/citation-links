# Research Race Lite container

Build from the repository root with Docker Engine and its Compose plugin. The build reuses Lite's source checks and copies only the game and published graphs into Caddy. The root redirects to the menu. The optional recorded walkthrough redirects to GitHub Pages. Guided practice runs locally.

For a local preview on a dedicated test host, run the following in one shell.

```sh
export RELEASE_TAG=preview SITE_ADDRESS=http://:8080
docker compose -f deploy/vps/compose.yaml up -d --build --wait
sh deploy/vps/check.sh http://127.0.0.1:8080
docker compose -f deploy/vps/compose.yaml down
```

The default binds are loopback only. Use HTTPS for a public hostname because the game uses Web Crypto. For a host-managed HTTPS proxy, use the loopback preview configuration as the upstream, preserve the original Host and forward the whole origin. The application stores scores in each browser. It includes no accounts, multiplayer backend or VPS dashboard. Keep certificates in the Compose volumes and out of Git. The VPS test workflow builds and checks the container without deploying it.
