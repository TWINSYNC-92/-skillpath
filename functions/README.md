# SkillPath Firebase Functions scaffold

This directory contains an alternative Firebase Functions payment prototype. It is **not the active checkout backend used by the website**. The Plans page currently calls the separate Cloudflare Worker in `cloudflare/skillpath-payments-worker.js`.

## Current limitations

- The callable function's `notify_url` is still a placeholder: `SET_PUBLIC_FUNCTION_NOTIFY_URL_AFTER_DEPLOYMENT`.
- The Firebase Functions payment flow has not been deployed or end-to-end tested.
- The live site does not call this Firebase Functions checkout scaffold.
- Do not deploy this scaffold as a production payment service or use it for real charges.
- Before any future use, complete the public callback URL, idempotency and replay protection, order expiry, cancellation and renewal handling, monitoring, automated tests, customer-data validation, and legal/privacy review.
- The current PayHere integration elsewhere in the repository is Sandbox-only. No paid subscription entitlements or automatic renewals are active.

## Security model

- PayHere credentials must remain server-side secrets. Never put them in HTML, browser JavaScript, GitHub, screenshots or chat.
- The callable function accepts a plan key; prices are fixed server-side.
- Firestore client rules deny direct writes to payment orders and subscriptions.
- Payment notifications must be verified server-side before changing order or subscription state.
- Deployment and merchant setup must be managed by the responsible account holder.

## Local development

1. Install Node.js 22, Java and the Firebase CLI.
2. From the repository root, install the Firebase CLI: `npm install -g firebase-tools`.
3. Authenticate with the Firebase CLI and select project `skillpath-b2a8c`.
4. Run `cd functions && npm install`.
5. Start local emulators with `firebase emulators:start --only auth,functions,firestore`.

Local emulators are for development only. PayHere cannot reach a local notification endpoint; a public callback is required for a Sandbox notification test.

## Before any Sandbox test

The responsible account holder must obtain the correct PayHere Sandbox credentials and configure them as server-side secrets after reviewing the test plan. Never use Live credentials in this prototype.
