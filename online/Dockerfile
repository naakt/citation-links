FROM node:24-alpine
WORKDIR /app
RUN mkdir /state && chown node:node /state
COPY online/*.mjs ./online/
COPY online/ui/ ./online/ui/
COPY public-dashboard/play/core.mjs public-dashboard/play/ghost.mjs public-dashboard/play/citation-views.mjs public-dashboard/play/progression.mjs public-dashboard/play/achievements.mjs public-dashboard/play/explore-core.mjs public-dashboard/play/manifest.json ./public-dashboard/play/
COPY public-dashboard/play/datasets/ ./public-dashboard/play/datasets/
USER node
HEALTHCHECK --interval=10s --timeout=5s --retries=5 CMD wget -q -O /dev/null http://127.0.0.1:3000/online/health || exit 1
CMD ["node","--max-old-space-size=128","online/server.mjs"]
