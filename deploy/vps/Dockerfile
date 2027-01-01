FROM python:3.13-alpine AS build
WORKDIR /src
COPY tools/lite/validate_pages.py tools/lite/dataset.py tools/lite/public_text.py tools/lite/
COPY lite/ lite/
COPY shared/ shared/
COPY online/dashboard/ online/dashboard/
# Reuse the production graph checks and Pages allowlist. No private inputs.
RUN python tools/lite/validate_pages.py --pages-output /site

FROM caddy:2-alpine
# Caddy listens above 1024. Clear file capabilities for cap_drop: ALL.
RUN chown root:root /usr/bin/caddy && mkdir -p /data/caddy /config/caddy \
    && chown -R 10001:10001 /data /config
COPY --from=build /site/play/ /srv/play/
COPY deploy/vps/menu-entry.mjs /srv/play/vps-menu-entry.mjs
COPY deploy/vps/Caddyfile /etc/caddy/Caddyfile
USER 10001:10001
EXPOSE 8080 8443
HEALTHCHECK --interval=15s --timeout=4s --start-period=5s --retries=3 \
    CMD wget -q -O /dev/null http://127.0.0.1:9090/play/manifest.json || exit 1
CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
