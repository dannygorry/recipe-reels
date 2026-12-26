---
name: security-check
description: Security check for an app or website before launch, especially one built quickly or with AI. Goes through 20 common holes (secret keys in code, open database, weak login, no rate limits, seeing other users' data, unprotected admin pages, unchecked input, file uploads, test accounts, leaky errors, copied code, old pages, skipped payments, abusable AI features, unsafe sign-up, outdated packages, backups, logging). Use when the user asks if their app is secure, hackable or safe, asks for a security review or audit, or is about to launch.
---

# Security check before launch

Check the project against the 20 points below, fix what you safely can, and report the rest in plain language.
Look at the actual code and settings (and the live database or hosting settings if you have tools for them);
don't guess. If a point doesn't apply (for example, the app has no logins), say so and move on.

## How to work

1. Map the project: what runs on the user's device (app or browser), what runs on a server, which database,
   which hosting, which outside services (payments, AI, email), and where secrets are configured.
2. Remember that anything in the app or browser can be read and changed by an attacker. Every security rule
   must be enforced on the server or in the database, never only in the app.
3. Go through the checklist. For each point: passes / fixed / needs the user / not applicable.
4. Fix code issues directly when the fix is safe and small. For anything that needs the user (dashboard
   settings, rotating a key, buying a service), give exact click-by-click steps. Never ask the user to paste a
   secret into the chat.
5. Never run attacks against systems the user doesn't own, and don't send real data anywhere to "test".

## The checklist

1. **Secret keys in code.** Search the code, config files, build files and git history for API keys, tokens,
   passwords and private keys (e.g. `sk_`, `sk-`, `AIza`, `service_role`, `-----BEGIN`, `.env` committed).
   Secrets live only in server-side environment variables or a secrets manager. Public keys meant for the client
   (publishable/anon keys) are fine. If a real secret was ever committed, it must be rotated, not just deleted.

2. **Database open to anyone.** Check that every table is protected (e.g. Supabase/Postgres row level security
   on, with policies that only allow what each user should do; Firebase rules not `allow read, write: if true`).
   Try to reason about what the public/anon key can read and write.

3. **Any password works.** Login is handled by a proper auth provider or library; passwords are hashed
   (bcrypt/argon2), never stored or compared in plain text; sessions expire; password reset links are single-use
   and expire.

4. **No limit on tries.** Login, sign-up, password reset, verification codes, and any expensive endpoint (AI,
   email, SMS, uploads) have rate limits per user and per IP, and lockout or backoff after repeated failures.

5. **Seeing each other's data.** Every request that reads or changes a record checks that the record belongs
   to the signed-in user, on the server. Changing an ID in a URL or request (`/invoice/1043` to `/invoice/1044`)
   must not show someone else's data.

6. **Admin page at `/admin`.** Admin pages and admin API routes check the user's role on the server, not just
   hide the link. "Not signed in" must mean "no access", not an empty page that still loads data.

7. **Trusting whatever people type.** All input is validated on the server (type, length, format). Database
   queries use parameters, never string-building (SQL injection). Text shown back to users is escaped (no
   cross-site scripting via `innerHTML` / `dangerouslySetInnerHTML`).

8. **File uploads.** Uploads are limited by size and type (checked on the server, by content, not just the
   file name), stored outside the web root or in private storage, given new random names, and never executed.
   Upload buckets are not public unless they're meant to be.

9. **No two-step login** (apps with accounts). Offer two-factor authentication, at least for admin accounts.
   Admin and hosting accounts of the owner (cloud, database, domain, app stores, GitHub) should all have 2FA on.

10. **Test account still live.** Remove or disable test users, demo logins, default passwords, debug modes,
    test API keys and "skip check" switches before launch. Check that production uses live, not test, settings.

11. **The app tells hackers what went wrong.** Error messages shown to users are short and generic; stack
    traces, SQL errors, file paths and internal details go to server logs only. Debug output is off in production.

12. **Copied code.** Code pasted from tutorials, forums or AI can contain old, unsafe patterns or someone
    else's keys. Look for disabled security checks (`verify=False`, `rejectUnauthorized: false`, CORS `*` with
    credentials, commented-out auth checks).

13. **Old pages still online.** Old dashboards, test pages, previous API versions, preview deployments and
    unused cloud functions are removed or protected. Check the hosting for forgotten deployments.

14. **Payments skipped.** Whether someone has paid is decided on the server, from the payment provider
    (webhooks or server API), never from a value the app sends ("paid: true", price from the client). Prices
    come from the server. Webhooks verify their signature.

15. **AI chatbot with no limits.** AI features run through your server, never with the AI key in the app.
    Limit cost per user (rate limits, monthly caps), keep the system prompt on the server rather than accepting
    it from the client, treat user input and fetched content as data (prompt injection), and never give the AI
    tools that can reach other users' data.

16. **Plain text.** Everything travels over HTTPS. Sensitive data (passwords, tokens, personal data) isn't
    stored in plain text where it doesn't need to be, and isn't written to logs or analytics.

17. **Anyone can sign up as admin.** Sign-up can't set a role, plan or permission from the request body. New
    accounts get the lowest access; roles are changed only by an admin, on the server.

18. **Never update.** Dependencies are reasonably current with no known critical vulnerabilities
    (`npm audit`, `pip-audit`, Dependabot or similar). Lock files are committed.

19. **No backup.** The database has automatic backups, and restoring has been tried at least once. User data
    that lives only on a device has an export or backup option.

20. **No idea what happened.** There is logging for sign-ins, admin actions, payments and errors (without
    secrets or personal data in the logs), plus crash/error reporting, so a problem can be noticed and traced.

## Report format

Start with a short plain-language summary for a non-developer: how safe it is overall and the most important
things to fix first. Then a table: point, status (passes / fixed / needs you / not applicable), and one line on
why. Then step-by-step instructions for anything the user must do themselves.
