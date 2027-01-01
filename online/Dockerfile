FROM node:24-alpine
WORKDIR /app
RUN mkdir /state && chown node:node /state
COPY online/*.mjs ./online/
COPY online/ui/ ./online/ui/
COPY shared/play/pace.mjs shared/play/core.mjs shared/play/citation-views.mjs shared/play/progression.mjs shared/play/achievements.mjs shared/play/explore-core.mjs shared/play/public-snapshots.mjs shared/play/manifest.json ./shared/play/
COPY shared/play/datasets/ ./shared/play/datasets/
USER node
HEALTHCHECK --interval=10s --timeout=5s --retries=5 CMD wget -q -O /dev/null http://127.0.0.1:3000/online/health || exit 1
CMD ["node","--max-old-space-size=128","online/server.mjs"]
