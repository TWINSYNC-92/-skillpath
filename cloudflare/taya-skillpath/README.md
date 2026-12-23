# TAYA-SkillPath

This directory contains the isolated SkillPath tutor Worker source.

## Isolation
- Deployed Worker name: `black-sun-33dctaya-skillpath`
- Public endpoint: `https://black-sun-33dctaya-skillpath.ivtwins89.workers.dev`
- SkillPath Firebase project: `skillpath-b2a8c`
- No imports from Voltix or the original `taya-worker` repository.
- No Voltix Hyperdrive database or billing bindings.

## Current scope
- Firebase ID-token signature and claim verification.
- Authenticated `POST /api/chat`.
- SkillPath-specific robotics, electronics and programming tutor instructions.
- Gemini GenerateContent API; the current source requests `gemini-3.5-flash-lite`.
- Restricted CORS to the SkillPath GitHub Pages origin.
- `GET /health` reports whether the Gemini secret is configured.
- The Learning Centre sends a bounded recent conversation history. Chat history is stored in the learner's browser, not in a server-side conversation database.

Not implemented: cross-device chat history, durable server-side conversation storage, robust per-user usage quotas, image analysis, and subscription-based access control. Do not advertise these as available.

## Configure and deploy
1. Use the existing isolated Worker `black-sun-33dctaya-skillpath`. Do not edit `taya-worker` or the SkillPath payments Worker.
2. Install dependencies with `npm install`.
3. Configure `GEMINI_API_KEY` as a Cloudflare Worker secret. Never put the key in source control, HTML, or browser code.
4. Deploy with `npm run deploy` only after checking the Wrangler target and Cloudflare account.
5. Test `GET /health`; `mode: configured` confirms only that the secret exists.
6. Test a signed-in chat request from the Learning Centre and verify that a real Gemini answer is returned. Also verify that an unsigned request is rejected.

The current health endpoint has responded with `mode: configured`, but that alone does not prove the Gemini model request succeeds. Do not mark live AI chat as verified until an authenticated end-to-end test succeeds.
