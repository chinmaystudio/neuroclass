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
