# Public NeuroClass connector preparation (not deployed)

## Listing
**NeuroClass AI Classroom** — Classroom assessments and drafts. For teachers and students who already use NeuroClass. Connect securely using your own NeuroClass account. Teachers can prepare unpublished tests (including coding questions) and assignments for review. Students can view their available class assessment schedules. No automated grades, exam attempts, attendance, rosters, Face ID, individual results, or publishing through this release.

Website: https://neuroclass.pages.dev/
Support: https://neuroclass.pages.dev/contact
Privacy: https://neuroclass.pages.dev/privacy
Terms: https://neuroclass.pages.dev/terms
Documentation: https://neuroclass.pages.dev/help/mcp

## Current status
The existing personal token endpoint remains unchanged. Directory tools and protocol policy in this branch are local candidates, not a live OAuth server. Do not upload an incomplete manifest or mark the endpoint as unauthenticated. No production data or Supabase settings have been changed.

## Security and rollout gate
- Separate directory endpoint and separate scoped credentials; keep legacy /api/mcp unchanged.
- Use a reviewed OAuth 2.1 server with registered exact HTTPS callbacks, S256 PKCE, state, consent, resource-bound opaque token issuance, atomic one-time code exchange, expiry, refresh rotation and family revocation. No personal token or Supabase access JWT is returned to the external client. Client registration uses the actual platform callback, never a wildcard.
- User sees app name and exact requested scopes; teacher-only write permission is explicitly authorized. Deny unrecognized clients and scopes; verify current account roles and membership on every tool call.
- Durable grant storage must use server-only hashed credentials, one-use transaction constraints and no public access; prepare and test with disposable synthetic DB, production migration and authorization configuration require separate approval.
- Connect OpenAI with official mTLS-supported provider path; confirm domain challenge, OAuth discovery and tool scan, token handling, synthetic reviewer credentials, and published privacy notice. Keep real student records outside review. Test replay, wrong redirect, invalid client, expired/revoked access, insufficient scope and tenant isolation; audit atomic draft creation and retries before production.
- Do not enable or submit until real signed-in staging tests pass. Do not change production Supabase while the owner has it on hold.

Local checks: 23 synthetic unit tests across the directory allowlist, OAuth validation and existing MCP security; TypeScript typecheck passed. Never represent these as live OAuth, reviewer or production tests.

## Reviewer scenarios (planned; not represented as passing)
Positive:
1. “List my classrooms” returns only the signed-in user's accessible classroom titles.
2. “List exams in [classroom]” returns titles, status and schedules; no grades.
3. “List assignments in [classroom]” returns due dates, titles and status.
4. “Create a five-minute draft SQL test with two MCQs” returns an unpublished draft identifier.
5. “Create a draft assignment on JavaScript arrays” returns an unpublished assignment identifier.

Negative:
1. A student attempts to create a test: reject without writes.
2. A caller attempts to access another classroom's information: reject.
3. A request asks to publish a draft, access answer keys or grade a student: unavailable; direct the user to the website.

## Submission
OpenAI: https://developers.openai.com/plugins/deploy/submission
Review: https://developers.openai.com/plugins/deploy/app-review
Auth: https://developers.openai.com/plugins/build/auth
Claude custom connectors: https://support.claude.com/en/articles/11176164-use-connectors-to-extend-claude-s-capabilities
Claude public directory: https://claude.com/resources/articles/build-plugins-for-claude

Claude directory publishing requires paid publisher access; do not purchase a plan. Use free custom connector support after the scoped OAuth endpoint is qualified. ChatGPT directory publishing requires a verified developer identity, a public HTTPS OAuth endpoint, domain verification, accurate submission materials, a walkthrough, and approval. No guarantee of listing review or ranking.

## Claude chat-driven setup candidate (not publicly deployed)

The Claude free-plan custom connector can use a remote OAuth server; the app directory is a separate review workflow. Claude may not create connectors directly in a conversation, so the setup request never asks it to bypass its own settings. Users add the connector once, choose OAuth and "Your own OAuth client", enter the public ID `neuroclass-claude` (no secret), then authorize NeuroClass once. The exact official callback is `https://claude.ai/api/mcp/auth_callback`. After sign-in, chat can list classrooms and assessment metadata. Teacher draft write access is behind a **separate disabled flag** until safe atomic creation and review are qualified. No broad personal tokens or Supabase session tokens are given to the client.

Staging setup:
- Apply only the additive candidate migration `20261231000100_directory_oauth_candidate.sql` on a separate synthetic database. Do not apply to NeuroClass production until separately authorized and reviewed.
- Set server variables `NEUROCLASS_DIRECTORY_OAUTH_ENABLED=true`, `NEUROCLASS_DIRECTORY_ISSUER=<exact HTTPS API origin>`, `NEUROCLASS_DIRECTORY_FRONTEND=<exact HTTPS web origin>` only on an isolated staging deployment. The matching frontend detects the protected-resource metadata automatically; it displays OAuth setup only after the server is enabled. Leave `NEUROCLASS_DIRECTORY_DRAFTS_ENABLED` unset/false.
- Discovery: `/.well-known/oauth-authorization-server` and `/.well-known/oauth-protected-resource/api/mcp/directory`; OAuth /api/mcp/oauth/authorize and /token; MCP /api/mcp/directory.
- No default production enablement, new OpenAI API billing, or Claude paid plan is needed for a manual private test. No public directory submission is claimed.
- Confirm anonymous access is 401, correct discovery, one-use codes and strict redirect matching, legitimate consent, expiry and refresh replay revocation, no direct database access, disconnect, student/teacher isolation, and real Claude connectivity. Verify the exact Claude client metadata and negotiated protocol in a private synthetic account before any public release.
- SQL smoke test: pin PGlite 0.6.4 in a **separate** local sandbox, set `NC_PGLITE_SANDBOX` to that folder and run `node scripts/test-directory-oauth-sql.mjs`. It creates an in-memory database with fixture roles/users, never accesses Supabase, and checks migration, one-use code, replay revocation and role denial. Existing OAuth unit tests mock only data-access boundaries.
- Owner controls production rollout. To roll back disable the server and frontend feature flags; retain grant tables with revocation for owner review. Never drop existing database content or weaken authentication.

ChatGPT private custom plugin compatibility is staged separately with `NEUROCLASS_DIRECTORY_CHATGPT_ENABLED=true`. Registered public client ID `neuroclass-chatgpt`, exact RFC 9207 stable callback `https://chatgpt.com/connector_platform_oauth_redirect`, and strict resource/issuer/PKCE checks. Verify the actual callback shown in ChatGPT before enabling; no wildcard or paid public directory submission. Claude and ChatGPT use the same isolated scoped grants, never the older PAT endpoint. The MCP request deadlines also wrap directory auth and tool calls.
