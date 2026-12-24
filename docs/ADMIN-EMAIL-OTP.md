# Optional council email OTP

Default: disabled for every administrator. An administrator must already have
an active account and enrolled authenticator. After entering the correct
password, the account can use either TOTP or its owner-configured email OTP.
Email is a weaker alternative to TOTP: secure the mailbox with MFA, and only
enable the alternative when necessary. Prefer separate staff accounts and
least-privilege grants for routine access. Sharing an account reduces audit
attribution.

## Enable or disable
Apply migration 008 with the migration owner. Existing `ecell_app` grants
must allow SELECT on admins and SELECT/INSERT/DELETE on challenges. **Do not**
grant UPDATE on admins.email_otp to the runtime role. Only the database owner
or an authorized administrative role can change the destination.

From the repository root in a private terminal with DATABASE_URL pointing
at the intended administrative database (verify which database/branch before
running), use:

```powershell
npm run cli -- admin-email-otp councilowner staff@example.org
# Type CONFIRM after checking the displayed username and recipient.
npm run cli -- admin-email-otp councilowner off
# Type CONFIRM.
```

Both operations revoke existing sessions for that account, including pending
password sessions. Disabling removes the email alternative without another deploy.
Keep TOTP available for recovery. Never give out the owner DATABASE_URL, secret
key, SMTP password, or authenticator enrollment key.

## Behavior and verification

- Log in with the existing username and password, then choose "Use email OTP
  instead". Request a code and enter it in the same browser. No client-supplied
  recipient is accepted. Only the masked configured email is shown.
- Each code is cryptographically random, scoped to that admin and that
  pending password session, HMAC-protected in the database and expires no later
  than the five-minute pending session. A resend replaces the previous code.
  Successful redemption consumes the challenge and rotates the session.
- Sends are limited to one per 45 seconds and three per 15 minutes per admin.
  Verification shares the existing account/IP login failure and authenticator
  attempt limits. Sign-in mail uses the existing encrypted outbox. The worker
  skips stale, expired, consumed and revoked challenges; ordinary queue delays
  or provider issues may prevent timely arrival. TOTP remains available.
- Launch checks: verify old TOTP login, unconfigured accounts hiding email
  OTP, correct and incorrect email code, logout/replay failure, disabling
  and signing in from two independent browsers. Use disposable test databases
  for automated tests. Confirm real delivery only to the authorized mailbox.
