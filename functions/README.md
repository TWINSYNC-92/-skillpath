# SkillPath payment backend (sandbox-first)

This folder is a starter backend. It does not enable live payments.

## Safety and current limitations
- PayHere credentials are server-side secrets; never put them in HTML, JavaScript, GitHub, screenshots, or chat.
- The callable function accepts only a plan key. Prices are fixed on the server (Pro LKR 350, Max LKR 750).
- Firestore client writes to payment orders and subscriptions are denied.
- The PayHere notification endpoint verifies the official MD5 signature and checks the order amount/currency before changing access.
- This is a development scaffold, not ready for production. Add idempotency/replay protection, expiry/renewal handling, robust customer detail collection, monitoring, tests, and a full legal/privacy review before real use.
- The return/cancel pages and public notify URL still need to be implemented/configured.
- Do not deploy or enable billing until the adult account holder has reviewed and approved the costs and merchant setup.

## Local setup
1. Install Node.js 22, Java JDK 25 (for the current Firestore emulator), and Firebase CLI.
2. In the project root run: `npm install -g firebase-tools`
3. Run: `firebase login`
4. Run: `firebase use skillpath-b2a8c`
5. Run: `cd functions && npm install && cd ..`
6. Start local emulators: `firebase emulators:start --only auth,functions,firestore`

Local emulators are for development only. A local PayHere notification cannot be reached by PayHere; public callback testing requires a deployed public endpoint.

## Before Sandbox checkout testing
An adult account holder should obtain the correct Sandbox merchant credentials from PayHere and set them as Firebase Functions secrets only after reviewing the project and test plan. Do not use Live credentials here.
