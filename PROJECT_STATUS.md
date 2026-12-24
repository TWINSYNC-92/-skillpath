# SkillPath launch status

Last repository review: 24 December 2026.

## Verified in the repository

- Static website pages and five robotics project guides are committed.
- Learning Centre includes three courses and nine lessons.
- Google sign-in and per-account browser storage are implemented.
- Lesson progress cloud synchronization is implemented in the frontend and Firestore rules are committed.
- TAYA's authenticated chat interface and isolated Worker source are committed.
- PayHere checkout and notification Worker source supports separate Sandbox and Live configuration; Sandbox is the default and Live fails closed without separate Live credentials.\n- TAYA Worker source includes server-side membership lookup and daily message quotas (Pro 30; Max 100) using a Firestore compare-and-set counter.\n- First successful PayHere notification grants 30 days; TAYA rejects expired paid memberships.
- Learner dashboard reads the signed-in user's subscription record and displays only backend-recorded membership state.
- GitHub Actions validates the repository. GitHub Pages publishing is handled by the built-in Pages workflow.

## Still needs external configuration or live testing

| Area | What remains | Why GitHub alone cannot finish it |
| --- | --- | --- |
| Firestore | Publish updated rules including read-only own usage records; test sync and usage privacy | Rules are deployed in Firebase Console, not by a GitHub Pages push |
| TAYA | Deploy current Worker source; configure the Google service-account email and private-key secrets; test Free denial, Pro/Max quotas, expiry, and Gemini response | Worker secrets and deployment are managed in Cloudflare |
| PayHere | Confirm the authorized checkout domain; deploy and test the current Worker in Sandbox; verify callback and subscription-state handling | Merchant integration approval, secrets and Worker deployment are managed outside GitHub |
| Live payments | Merchant approval, authorized domain, separate Live credentials, guardian-managed merchant authorization and end-to-end production test | PayHere controls merchant approval and the account holder controls financial credentials |
| Logo | Add approved logo and favicon assets | Final logo file has not yet been supplied |

## Production restrictions

- Pro and Max remain proposed until PayHere domain approval and end-to-end Sandbox callback tests pass.
- PayHere is Sandbox-only. Do not claim real payments or automatic renewals are live. Entitlement enforcement is source-implemented but requires deployment and end-to-end verification.
- TAYA health status showing a configured secret does not prove that Gemini chat succeeds.
- Firestore rules being committed does not prove they have been published or that cloud synchronization works.
- Project sketches are educational examples and have not all been compiled or tested on physical hardware.

## Deployment architecture

- Push website changes to `main`.
- GitHub Pages built-in `pages build and deployment` workflow publishes the static site.
- `.github/workflows/deploy-pages.yml` performs validation only. It must not run a second Pages deployment.
