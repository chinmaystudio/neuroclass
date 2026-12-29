# Password recovery deployment and verification

Recovery uses the existing Supabase email/password provider and a dedicated PKCE callback at `/auth/recovery`. The normal portal client never consumes a code on this route. A separate SDK storage namespace persists only the short-lived PKCE verifier for same-browser tab handoff; the recovery session is kept in memory. A recovery event plus a server-confirmed user identity is required before a password update is offered. No password, email token, or reset link is logged or captured by analytics. After a successful password update, global sign-out is attempted to revoke refresh sessions and the isolated recovery session is cleared. Access tokens already issued may remain valid until their normal expiry. The user must enter and submit their own new password.

## Hosted setup

- Add exactly `https://neuroclass.pages.dev/auth/recovery` to Supabase Auth URL Configuration's additional redirect list; preserve every current URI, including the Google callback. No wildcards or new origins. The route is non-indexed, no-store and no-referrer.
- Confirm the project has a real monitored email delivery service that supports recovery email for users outside the project team. Supabase's default development mail service has recipient and rate restrictions; a success response is not proof of receipt. Do not change email confirmation, provider credentials, rate limits, or payment settings as a side effect.
- Verify an email recovery request with one authorized synthetic account belonging to the project operator. Check receipt and the exact redirect origin; open the one-time link only in the browser profile that requested it. The account owner must type and submit the new password, then verify sign-in and that the old link cannot be reused. Do not send real student data or real credential material in test reports.
- If delivery is unavailable or a redirect fails, do not claim end-to-end recovery. Retain existing Google and email/password sign-in behaviour. Record the remaining operator prerequisite.

## Tests

`node --import tsx --test scripts/test-password-recovery.ts` and `node scripts/test-password-recovery-browser.mjs` exercise URL parsing, only-verifier persistence, expiration, password policies, synthetic auth request, same-browser exchange, no recovery grant without the correct purpose, isolated session, update/signout, and replay. The browser stubs every Auth endpoint, blocks external traffic, and sends no actual email.
