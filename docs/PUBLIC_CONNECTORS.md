# NeuroClass remote plugin

The ChatGPT directory submission and the hosted MCP service are separate. No public listing is assumed. Teachers use **Copy prompt** in Integrations. The prompt first tries an existing connection, then requests native setup where supported. Some hosts still require adding the URL once in connector settings. ZIP files are publisher artifacts and are not a teacher setup step. An OAuth grant does not prove the selected chat can call a tool.

The optional offline list is opt-in and restricted to the signed-in teacher’s classroom names. It is shown before copying and included as a JSON array, without IDs, codes or roster data. Pasting it shares those names even if live connection succeeds. Never embed personal tokens, cookies, login links or access codes.

OAuth policy pins the published identifiers for Claude and ChatGPT with the same strict callback URLs as their registered clients. No user-supplied metadata URL is fetched. Store the exact client ID for exchange and refresh, and group it by provider only when rendering grants. The existing flags still apply. Claude’s optional JWT bearer grant is excluded from registration. Only the authorization code and refresh flows are supported.

## Owner release checklist

1. Verify the deployed frontend is https://neuroclass.pages.dev and the API issuer is https://neuroclass-swart.vercel.app. Check /privacy, /terms, /contact and /help/mcp-integration. Confirm the verified publisher identity and branding in the package. In the backend, confirm NEUROCLASS_DIRECTORY_OAUTH_ENABLED and NEUROCLASS_DIRECTORY_CHATGPT_ENABLED are true, with the exact issuer and frontend origins configured. Management and grading require NEUROCLASS_DIRECTORY_TEACHER_ENABLED and the corresponding reviewed database migrations. Do not change database configuration through the plugin.
2. Run `npm run test:connectors`, the backend unit suite, and `node scripts/check-remote-mcp.mjs`. The latter stops before sign-in. Rebuild the ZIPs with Node 22 using `node scripts/neuroclass-plugin.mjs` after changing the source, version or logo. The three files under public/plugins are alternative permission presets for one plugin, not three separate public listings. Personal uploads need manual updates.
3. For the full teacher release, upload `public/plugins/neuroclass-records.zip` at https://platform.openai.com/plugins using the verified publisher. The archive declares OAuth with dynamic registration, no secret and four requested scopes. The server accepts only exact pre-approved redirect URIs and uses S256 PKCE. If the dashboard requests a provided client, use neuroclass-chatgpt with token endpoint authentication none. Confirm the exact callback shown by OpenAI matches the configured stable URL. If it differs, stop and update the exact server and consent allowlists together after verification. Never add wildcard redirects.
4. For a challenge on the API host, set NEUROCLASS_OPENAI_DOMAIN_CHALLENGE in the backend to the dashboard's exact public proof and redeploy. Verify /.well-known/openai-apps-challenge returns that value as plain text. Leave it unset unless verifying ownership. Never put an API key, password, access token or OAuth secret in that variable.
5. Complete the dashboard connection and tool scan. Test with isolated synthetic teacher and student accounts. Supply reviewer access through the dashboard only. Record a walkthrough, add test results and release notes, review policy attestations and submit for review. Do not use real student data.
6. After approval and publication, set VITE_NEUROCLASS_CHATGPT_LISTING to the actual HTTPS ChatGPT plugin listing URL and rebuild the frontend. Without it, Integrations offers private setup without advertising an unpublished listing. Verify in a second workspace by enabling the plugin, approving consent and running list_classrooms. Test disconnect as well.

## Reviewer scenarios to run before submission

- List my classrooms. Confirm list_classrooms returns only the current user's classes.
- Show tests in the sample classroom. Confirm list_tests lists times without answers or scores.
- Show assignments in that classroom. Confirm list_assignments lists the synthetic assignment and due date.
- List classroom names only after granting read access as a student. Confirm no other student's information is visible.
- In a second synthetic teacher account, list classrooms. Confirm tenant isolation and correct account selection.
- Decline consent. Verify there is no usable grant and no classroom data.
- Attempt to access an unrelated class using its fixture ID. Verify access is denied.
- As a student or a read-only teacher, request a grading change. Confirm no write occurs.

Also cover teacher-only tools with disposable fixtures, record-level consent, explicit confirmation for publishing or releasing results, and revoked, expired and replayed credentials. Document the outcomes; these are test plans, not results.

## References

- https://developers.openai.com/plugins/deploy/submission
- https://developers.openai.com/plugins/build/auth
- https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt
- https://help.openai.com/en/articles/20001256-plugins-in-chatgpt

## Staging and rollback

Use an isolated synthetic database for grant migrations and SQL smoke tests. For the in-memory test, pin PGlite 0.6.4 in a separate local sandbox, set NC_PGLITE_SANDBOX to that folder and run `node scripts/test-directory-oauth-sql.mjs`. Keep draft-only write access behind its own flag. Disable the relevant directory feature flags for rollback and retain grant data for owner review. Do not weaken OAuth or modify the separate legacy /api/mcp personal-token endpoint.

Claude custom connectors use their own public ID neuroclass-claude and exact callback https://claude.ai/api/mcp/auth_callback. The ChatGPT ZIP does not register Claude. Never choose a paid plan on the user's behalf.
