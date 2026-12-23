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

This first isolated version intentionally does not yet include persistent conversation history, usage quotas, image analysis, or subscription/billing logic. Those need SkillPath-specific storage and policy design before being enabled.

## Configure and deploy
1. Use a separate Cloudflare Worker named `taya-skillpath`; do not edit `taya-worker` or `taya-worker`'s existing deployment.
2. From this directory, install dependencies with `npm install`.
3. Add the Gemini key as a Worker secret: `npx wrangler secret put GEMINI_API_KEY`. Never put the key in source control or the browser.
4. Deploy with `npm run deploy`.
5. Test `GET /health`; it should report `mode: configured`.
6. Test authenticated chat from a SkillPath account before adding the Worker URL to the website.

The Worker URL is not configured in the SkillPath website yet. Deployment and live integration are separate steps.
