# TAYA-SkillPath (isolated copy)

This folder contains an independent SkillPath adaptation of the TAYA Worker architecture.

## Isolation
- Separate Worker name: `taya-skillpath`
- SkillPath Firebase project only: `skillpath-b2a8c`
- No imports from Voltix or the original `taya-worker` repository.
- Does not use Voltix's Hyperdrive database or billing endpoints.
- No changes are made to the original Voltix application or Worker.

## Current scope
- Firebase ID-token verification for SkillPath.
- Authenticated `POST /api/chat`.
- SkillPath-specific tutor instructions.
- Gemini 2.5 Flash response generation.
- Restricted CORS to the SkillPath GitHub Pages origin.
- `GET /health` configuration check.
- Bounded recent conversation context supplied by the SkillPath page; conversation history is currently stored in that learner's browser only.

This first isolated version does not include server-side conversation storage, cross-device chat history, robust per-user usage quotas, image analysis, or subscription/billing logic. Do not advertise those features as available.

## Configure and deploy
1. Use a separate Cloudflare Worker named `taya-skillpath`; do not edit `taya-worker` or `taya-worker`'s existing deployment.
2. From this directory, install dependencies with `npm install`.
3. Add the Gemini key as a Worker secret: `npx wrangler secret put GEMINI_API_KEY`. Never put the key in source control or the browser.
4. Deploy with `npm run deploy`.
5. Test `GET /health`; it should report `mode: configured`.
6. Test authenticated chat from a SkillPath account. The Learning Centre is configured to call `https://taya-skillpath.ivtwins89.workers.dev`.
7. Confirm the Worker's `/health` endpoint reports `mode: configured`, then test a signed-in chat request and an unsigned request.

The Learning Centre chat UI is committed, but it cannot answer until the separate Worker has actually been deployed and its Gemini secret configured. Do not copy any production TAYA secret or database binding.
