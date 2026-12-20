# Academic Citation repository instructions

Repository: https://github.com/naakt/citation-links
Production branch: main
Target: Academic Citation GitHub Pages Lite game.

- Treat GitHub as the authoritative source code repository.
- Retrieve the latest repository state before implementing changes.
- Read and follow this AGENTS.md.
- Automatically commit and push completed, tested changes to a dedicated branch and open a pull request.
- Enable auto-merge for routine, low-risk changes when required checks pass and permissions allow.
- Maintain the README, deployment instructions, CHANGELOG, tests, and dataset documentation.
- Preserve compatibility with GitHub Pages and static hosting.
- Never commit credentials, private datasets, API keys, or personal information; intentionally published academic bibliographic metadata is part of the public starter graph.
- Check for concurrent changes from other Academic Citation sessions before merging.
- Report the commit, pull request, test results, and deployment status at the end of development tasks.
- Do not claim that changes were published unless verified.

## Validation

Run the commands in README.md, plus `node --check public-dashboard/play/app.mjs`, `node --check public-dashboard/play/route-graph.mjs`, and `node --check public-dashboard/dashboard.js`. Run the Playwright smoke test when Chromium is available; it gates Pages deployment. Review public dashboard data and dataset contents before committing. Keep private ingestion files and server backups outside this repository.
