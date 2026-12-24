# SkillPath Cloudflare Workers

Two isolated Workers are used:

| Worker | Source | Purpose |
| --- | --- | --- |
| `black-sun-33dctaya-skillpath` | `taya-skillpath/worker.js` | Firebase-authenticated TAYA and server-side membership/quota enforcement |
| `billowing-meadow-3b70skillpath-payments` | `skillpath-payments-worker.js` | PayHere checkout creation, signed callback verification and subscription updates |

## Automated deployment from GitHub

The repository workflow `.github/workflows/deploy-cloudflare-workers.yml` deploys both Workers when either Worker source/config changes. It requires these repository Actions secrets:

- `CLOUDFLARE_API_TOKEN`: scoped Cloudflare API token with permission to edit Workers for the SkillPath account.
- `CLOUDFLARE_ACCOUNT_ID`: the Cloudflare account ID that owns both Workers.

If either secret is absent, deployment safely skips and reports a notice. Do not paste the token into source files or chat.

## Cloudflare Worker secrets that must already exist

**TAYA Worker**
- `GEMINI_API_KEY`
- `GOOGLE_SERVICE_ACCOUNT_EMAIL`
- `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`

**Payments Worker**
- `PAYHERE_MERCHANT_ID`
- `PAYHERE_MERCHANT_SECRET` (Sandbox)
- `GOOGLE_SERVICE_ACCOUNT_EMAIL`
- `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`
- `FIREBASE_API_KEY` and `FIREBASE_PROJECT_ID` as text variables

For later Live PayHere operation, separate `PAYHERE_LIVE_MERCHANT_ID` and `PAYHERE_LIVE_MERCHANT_SECRET` secrets are required, and `PAYHERE_MODE` must only be changed after merchant approval and production review. The checked-in payments config deliberately sets Sandbox mode.

## Verification after deployment

- TAYA: `GET /health` must show configured mode and membership configuration. This checks binding presence, not successful Gemini or Firestore authorization.
- Payments: `GET /health` must show Sandbox mode and the expected configuration booleans.
- Then run authenticated Free/Pro/Max tests and a PayHere Sandbox callback test. Health checks alone are not end-to-end QA.

## Important boundaries

GitHub cannot publish Firestore rules or approve a PayHere merchant/domain integration. Those remain external account-console tasks. Do not enable live payments or enter real card details as a test.
