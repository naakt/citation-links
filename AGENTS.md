# Academic Citation repository instructions

Repository: https://github.com/naakt/citation-links
Production branch: main
Editions: GitHub Pages Lite and the VPS-hosted Online game.

- Treat GitHub as the authoritative source code repository.
- Retrieve the latest repository state before implementing changes.
- Follow the [repository style guide](docs/STYLE_GUIDE.md) when writing code, player-facing text, tests and documentation. Use its review checklist alongside the validation commands below.
- Automatically commit and push completed, tested changes to a dedicated branch and open a pull request.
- Enable auto-merge for routine, low-risk changes when required checks pass and permissions allow.
- Maintain the README, deployment instructions, CHANGELOG, tests, and dataset documentation.
- Preserve compatibility with GitHub Pages and static hosting.
- Never commit credentials, private datasets, API keys, or personal information; intentionally published academic bibliographic metadata is part of the public starter graph.
- Check for concurrent changes from other Academic Citation sessions before merging.
- Report the commit, pull request, test results, and deployment status at the end of development tasks.
- Do not claim that changes were published unless verified.

## Source ownership

Place code and assets used by both editions in `shared/`. Keep browser-local features in `lite/` and the VPS API, database code and Online UI in `online/`. Use the directory map in README.md when choosing a home for tests and deployment tooling. Shared code must work independently of either edition. Use the staged site for browser previews and keep existing public URLs and dataset IDs stable when moving files.

## Validation

Run the commands in README.md, plus `node --check lite/play/app.mjs`, `node --check shared/play/route-graph.mjs`, and `node --check online/dashboard/dashboard.js`. Run the Playwright smoke test when Chromium is available; it gates Pages deployment. Review public dashboard data and dataset contents before committing. Keep private ingestion files and server backups outside this repository.

Run `node --test online/test/*.test.mjs` for changes to Online or shared modules. Changes to static assembly or Docker inputs also run through the VPS container workflow.
