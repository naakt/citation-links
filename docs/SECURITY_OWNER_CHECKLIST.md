# Owner security and publication review

PR #35, priority P1. This checklist separates observed controls from settings that need an authenticated repository-owner review. An inaccessible control is not presumed disabled.

| Control | Evidence / status |
|---|---|
| Production workflow at the reviewed revision | GitHub Actions run 51688792249 succeeded for commit 486402f3a3237bcfd5f9c0ba5962f14c275e6bc4a1994426d0384b6c5114e837. Validation and Pages deploy succeeded. |
| Exact proposed merge validation | `.github/workflows/pages.yml` fetches the PR merge ref, validates its SHA and both parents, and gates deployment on `validate`. |
| Private-file and secret checks | Tracked-path allowlist, pinned Gitleaks binary with digest and synthetic negative test, strict public asset tree and empty aggregate gate are checked in CI. This does not certify historical commits. |
| Branch rulesets, required review and bypasses | Owner verification pending; the repository connector did not expose effective branch controls. |
| Secret scanning / push protection | Owner verification pending; do not infer status from the checkout scan. |
| Embedding and response headers | Site has a restrictive meta CSP and no-referrer policy. No hosting or proxy change in this phase; evaluate embedding requirements before migration. |

## Owner actions

1. In GitHub repository settings, inspect effective rules for `main` (including classic protection and applicable rulesets). Require the exact proposed-merge **validate** job from the Pages workflow; use an up-to-date merge revision, review higher-risk dataset, CI and deployment changes, and document who may bypass rules. Verify controls with a disposable test PR rather than weakening them for a release.
2. Review repository security settings for secret scanning and push protection where available. Confirm that notifications, access and remediation are assigned to a maintainer. On an authorized private machine, run the reviewed, pinned Gitleaks release against the complete fetched history (all relevant refs). Store any redacted findings outside the checkout with restricted access; do not retain scan reports in CI artifacts or issues. Rotate and revoke confirmed secrets; assess exposure and coordinate history remediation if necessary. Only publish sanitized pass/fail and remediation status.
3. Keep the public aggregate gate empty until the private exporter, consent and exact public fields are separately approved. Never publish underlying private inputs, account data, private citations or raw scanner findings.
4. Review whether embedding the Pages game is intended. Meta CSP cannot enforce `frame-ancestors`; response-header controls require a supported host. Avoid a disruptive hosting migration solely for a speculative issue.
5. Record a dated, sanitized sign-off in this checklist. Recheck effective rules and required workflow checks after any CI or repository configuration change.

No repository settings, secrets, private data, hosting or access permissions were changed by this PR. Repository owner approval is required for operations outside the observable codebase.
