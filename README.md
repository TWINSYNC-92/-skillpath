# SkillPath — Technology Learning Platform

SkillPath is an IVUnionTech learning platform for robotics, electronics and programming.

## Live website

- [Home and skill check](https://twinsync-92.github.io/-skillpath/)
- [Learning Centre](https://twinsync-92.github.io/-skillpath/learn.html)
- [Learner dashboard](https://twinsync-92.github.io/-skillpath/dashboard.html)
- [Robotics project library](https://twinsync-92.github.io/-skillpath/robotics-project-library.html)
- [Plans and pricing preview](https://twinsync-92.github.io/-skillpath/plans.html)
- [Privacy policy](https://twinsync-92.github.io/-skillpath/privacy-policy.html)
- [Terms](https://twinsync-92.github.io/-skillpath/terms.html)
- [Return and refund policy](https://twinsync-92.github.io/-skillpath/return-policy.html)

## Implemented website features

- Public home page and browser-based skill check.
- Learning Centre with three courses, nine lessons, quizzes and completion tracking.
- Five practical project guides: Wi-Fi rover, obstacle-avoiding rover, plant monitor, line-following rover and ESP32 desktop buddy.
- Google sign-in through Firebase Authentication.
- Lesson progress stored separately for guest mode and each signed-in account. Firestore synchronization is implemented in the site code, but it depends on publishing the matching Firestore rules and completing an authenticated cloud-sync test.
- Skill-check results are stored separately for guest mode and each signed-in account in that browser. Skill-check results are not currently synced to Firestore or between devices. The dashboard now reads the signed-in user's Firestore subscription record and displays backend-recorded membership state; this requires the matching Firestore read rule and deployed payment Worker.
- TAYA chat interface in the Learning Centre. Its Cloudflare Worker source is in `cloudflare/taya-skillpath/`; authenticated Gemini chat still requires a successful live end-to-end test.

## Plans and payment status

Free learning content is available. Pro (proposed LKR 350/month) and Max (proposed LKR 750/month) are previews, not active subscriptions.

The PayHere integration is sandbox-only. No live charges, paid access activation, automatic renewals or live subscriptions are available. The payment Worker source is `cloudflare/skillpath-payments-worker.js`; changes in this repository do not automatically deploy to Cloudflare. A sandbox callback test is still required after the current source is deployed. Live processing depends on merchant approval and live credentials.

## Deployment and validation

GitHub Pages is published by the repository's GitHub Pages build-and-deployment workflow. The repository workflow `.github/workflows/deploy-pages.yml` is validation-only; it does not perform a second Pages deployment.

Every push to `main` runs checks for required files, HTML structure, internal links, inline browser JavaScript and backend JavaScript syntax. GitHub Pages must use **GitHub Actions** as its publishing source.

## External configuration still required

1. **Firebase:** publish `firestore.rules` in the Firebase Console for project `skillpath-b2a8c`, then test progress synchronization while signed in.
2. **TAYA:** deploy `cloudflare/taya-skillpath/worker.js` to the existing isolated Worker `black-sun-33dctaya-skillpath`, then test a signed-in chat request and an unsigned rejection.
3. **PayHere:** deploy `cloudflare/skillpath-payments-worker.js` to the existing SkillPath payments Worker and run a complete Sandbox checkout/callback test. Keep Live mode disabled until the merchant account is approved and the responsible account holder has configured live credentials.
4. **Branding:** verify the supplied SkillPath logo across pages and add/verify favicon assets.

These steps require access to Firebase Console, Cloudflare and PayHere; GitHub commits alone cannot complete them.

## Security and development notes

- Firebase web-app configuration in browser code is public configuration. Never commit service-account private keys, Gemini keys, PayHere merchant secrets or other credentials.
- Keep Cloudflare secrets in encrypted Worker secret bindings.
- Firestore client rules deny access to payment records and subscription writes. Trusted server-side payment code owns those records.
- Do not represent proposed plans, sandbox checkout, unverified AI responses or untested hardware examples as production-ready.
- Engineering content should identify component ratings, voltage limits, power requirements and relevant standards. Mains installations, energized equipment and safety-critical work require qualified engineering practice.

## Contact

twinsyncivtechnology92@gmail.com
\n\n## Membership limits\n\nTAYA access is enforced server-side by the isolated Worker. Free: no TAYA requests; Pro: 30 message reservations per UTC day; Max: 100 per UTC day. Usage records are stored in Firestore under `usage/{uid_YYYY-MM-DD}`; each learner can read only their own usage and all client writes are denied. The TAYA Worker reads the subscription record directly and requires an active status and a future `expiresAt`. The first successful PayHere callback grants 30 days; renewals are manual. Deploy the updated Worker and Firestore rules before treating these controls as active.\n