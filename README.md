# SkillPath — Technology Learning Platform

SkillPath is an IVUnionTech learning platform for robotics, electronics and programming.

## Live website

- Home and skill check: https://twinsync-92.github.io/-skillpath/
- Learning Centre: https://twinsync-92.github.io/-skillpath/learn.html
- Learner dashboard: https://twinsync-92.github.io/-skillpath/dashboard.html
- Robotics project library: https://twinsync-92.github.io/-skillpath/robotics-project-library.html
- Plans: https://twinsync-92.github.io/-skillpath/plans.html

## Implemented

- Google sign-in through Firebase Authentication.
- Three learning courses with nine lessons, quizzes, completion tracking and progress display.
- Learning progress stored locally and synchronized to the signed-in learner's Firestore profile.
- Skill-check results stored locally and synchronized to `assessmentResults/{uid}`; the homepage restores the signed-in learner's latest result from Firestore on another device.
- Learner dashboard with progress, membership status, expiry and TAYA usage display.
- TAYA AI tutor connected to an isolated Cloudflare Worker. The Worker verifies Firebase ID tokens and checks membership on the server before sending a request to Gemini.
- Server-enforced TAYA limits: Free 0, Pro 30 and Max 100 message reservations per UTC day. Failed/empty Gemini responses attempt to release the reserved count.
- PayHere checkout request and callback processing source, with sandbox/live configuration separation, order verification, subscription expiry and renewal handling.

## Plan entitlement status — important

The only plan difference currently enforced by the backend is TAYA access and its daily quota:
- Free: no TAYA access.
- Pro: up to 30 TAYA messages per UTC day.
- Max: up to 100 TAYA messages per UTC day.

The current courses, assessments and static robotics project pages are shared across plans. Do not describe them as premium-only. GitHub Pages serves static files publicly, so hiding a link or page with browser JavaScript would not secure paid content. A genuinely restricted paid content library requires private content delivery through an authenticated server/Worker or another access-controlled storage service. That is not yet implemented.

## Payments and launch status

- Displayed prices: Pro LKR 350/month; Max LKR 750/month.
- PayHere integration is configured for Sandbox by default.
- A verified PayHere success callback is designed to activate a 30-day membership; renewals are manual.
- No live charges or production payment activation should be claimed until the merchant/domain is approved, the correct Worker version is deployed, and the full Sandbox callback test passes.
- Do not enter real card details during testing. Card entry belongs on PayHere's hosted checkout.
- The merchant account, settlement settings and any live-payment activation must be managed by the responsible account holder.

## GitHub automation

- GitHub Pages deployment is handled by the repository's Pages workflow.
- The validation workflow checks site files, internal links, backend JavaScript syntax and inline browser JavaScript.
- `.github/workflows/deploy-cloudflare-workers.yml` can deploy both Workers when the repository Actions secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are configured. If either is absent, the deployment step safely skips.
- Worker configurations are in `cloudflare/wrangler.taya.toml` and `cloudflare/wrangler.payments.toml`.

## External setup still required

1. **Firestore rules:** the repository now includes a manual GitHub Actions workflow at `.github/workflows/deploy-firestore-rules.yml`. Before running it, the responsible project administrator must create a dedicated Google service account with only the permissions needed to deploy Firebase Rules and add its JSON key as the repository Actions secret `FIREBASE_RULES_DEPLOYER_JSON`. Then run **Deploy SkillPath Firestore Rules** from GitHub Actions. Alternatively, publish `firestore.rules` from Firebase Console. Never put the service-account key in repository files or chat.
2. **Cloudflare deployment:** configure the two GitHub Actions secrets using a scoped Cloudflare API token and the correct account ID. Then push a Worker-source change or run the deployment workflow manually. Keep Worker secrets (Gemini, PayHere merchant secrets and Google service-account private key) in Cloudflare encrypted secret bindings; never put them in GitHub files.
3. **PayHere host approval:** the checkout origin must be accepted by PayHere. The current GitHub Pages host/domain approval issue must be resolved before a meaningful Sandbox checkout/callback test can pass.
4. **End-to-end QA:** test Free rejection, Pro/Max quotas, expired/suspended memberships, successful Sandbox callback, failed/canceled payment, duplicate callback, chargeback, account isolation and cross-device sync. No real payment is needed for QA.

## Security and engineering notes

- Firebase browser configuration is public configuration, not a private credential.
- Never commit service-account private keys, Gemini API keys, PayHere merchant secrets or Cloudflare API tokens.
- Firestore client rules deny client writes to subscriptions, usage and payment orders. Trusted server-side Worker code owns those records.
- A green GitHub build validates code and deployment steps; it does not prove external Firebase, Cloudflare or PayHere configuration is correct.
- Engineering guides should identify component ratings, voltage limits, power requirements and relevant standards. Safety-critical or mains work requires qualified engineering practice.

## Contact

twinsyncivtechnology92@gmail.com
