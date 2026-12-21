# CODED FIT staff access

The website and the current app WebView use the same sign-in screen. Sign in with an email or a unique registered Indian mobile number and your password. The server reads the role from the account after checking the password. A mobile number is a login alias. There is no SMS verification.

| Account | After sign-in | Access |
|---|---|---|
| Customer | Continues shopping, or opens My account from a staff URL | Own profile, bag, saved designs and orders |
| Manager | `/manager` | Fulfilment, courier details, delivery, stock, return approval, rejection and receipt |
| Admin | `/admin` | Manager tools, order cancellation, financial metrics, refunds, listings, pricing, coupons, account suspension, manager access and recent staff changes |

## Using the dashboards

1. Use the existing administrator account if the store has one. **Do not run the seed command on an existing store.** It drops collections.
2. For a store with no administrator, configure `MONGODB_URI` for the intended database. Temporarily provide `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD` and optionally `BOOTSTRAP_ADMIN_PHONE` to the backend process. Use a new identity and a unique password of 16 or more characters including letters and digits, up to 72 bytes. Run `npm --prefix backend run create-admin` from the project root. Remove the temporary variables afterward. The script refuses to overwrite accounts or promote an existing registration.
3. Start MongoDB, then use `npm run backend` and `npm run frontend` in separate terminals. Sign in from the store or visit `/admin`.
4. A new team member registers normally. Confirm the identity, then find the exact email in **Admin dashboard → Accounts → Make manager** and confirm with your own password. In production an invitation is emailed. The recipient has 15 minutes to sign in with their password and enter the invitation code. They stay a customer until they also finish authenticator setup. Use **Cancel invitation**, **Remove manager** or **Suspend** to revoke access.
5. A manager can add a phone in **My account → Profile**. Phone sign-in accepts ten digits, a leading zero, or the Indian country code. Email sign-in continues to work for accounts with no phone or an ambiguous legacy number.

## Staff verification

Production enforces two-step verification. To exercise the same flow in local development, use `STAFF_MFA=required`, a separate random 64-hex-character `STAFF_MFA_KEY` and a test SMTP mailbox. Local development without this setting keeps the password-only demo flow with immediate promotion. Never expose that mode publicly.

On first login, an existing staff member enters a five-minute setup code sent to their account email. Newly invited managers use the invitation code. Add the displayed key to a time-based authenticator account for CODED FIT. Save the six recovery codes securely and confirm a fresh six-digit code. Later sign-ins require the password plus an authenticator code or an unused recovery code.

Back up the MFA encryption key in your secret manager. Losing it blocks normal authenticator use. Recovery codes are one-time sign-in credentials. Rotating the JWT secret also invalidates recovery codes. Keep an independent recovery procedure for the owner. If a manager loses the authenticator, confirm their identity, remove their access and invite them again. Password reset alone cannot remove MFA.

## Deployment checklist

- Deploy the API and web changes together. Old JWTs and browser-readable tokens are retired, so existing users must sign in once. The native API contract still accepts bearer tokens. Staff tokens expire in eight hours. Logout, password changes, suspension and role changes revoke previous sessions.
- Back up the database. Resolve duplicate nonempty phone numbers with their owners and verify the partial unique phone index on `users` was created. Existing duplicated numbers are never automatically assigned to one account.
- Use HTTPS, `NODE_ENV=production`, a private random `JWT_SECRET` of at least 32 characters, and exact `CLIENT_URL` origins. Prefer the same-origin Next.js `/api` proxy. Set `API_ORIGIN` when building the web app. If using a direct API URL, keep it on the same site to support Strict cookies. Configure `TRUSTED_PROXIES` to match the actual proxy network. Keep the database and inference services private.
- Set SMTP host, port, username, password and sender for password resets. Codes are single-use and expire in 15 minutes. Test delivery before launch. Never place private variables in the app, public web environment or Git.
- The production API requires ClamAV on loopback. Configure `CLAMD_PORT`, current definitions and stream and scan limits covering the 60 MB video cap. Startup sends a harmless probe. If scanning later fails, uploads stop and `/api/ready` returns 503. Local development can omit the port to skip antivirus. Type, size and dimension checks remain active. See the [ClamAV protocol](https://docs.clamav.net/manual/Usage/ClamdProtocol.html).
- Use a MongoDB replica set or sharded cluster for transactions. Production checks indexes and shares rate limits across replicas. Preserve the originating client IP at the trusted proxy, strip untrusted forwarding headers and prevent direct public access to the backend. Use persistent storage and sticky routing for in-process fitting jobs if running multiple web workers.
- Run `npm --prefix backend run check-production` and set `SITE_URL` to the public HTTPS shop origin before the frontend build. Follow the [release guide](RELEASE.md) before enabling live traffic.
- Local preview URLs are valid for five minutes. History requests can obtain fresh links for the signed-in owner for seven days. Never expose the uploads directory directly through a reverse proxy. Avoid logging query strings.
- Local fitting reads store images from disk. If the catalogue uses an external image CDN, list its trusted HTTPS origins in `GARMENT_IMAGE_ORIGINS` for local fitting. Redirects are disabled.
- Validate Razorpay capture, signed webhooks, settlements and refunds in the provider test environment. **Record payout** means money has already been sent outside the store. It only records the reference. Check failed gateway refunds with the provider before paying manually.
- **Activity** shows up to 50 recent successful staff writes. Records expire after 90 days and are recorded on a best-effort basis. Configure independent monitoring and backup retention for production.

## Verification

Run `npm test`, `npm --prefix frontend test`, `npm run typecheck` and `npm run web:build`. The HTTP tests require `mongod` on PATH. They create a temporary database on loopback, use generated credentials and avoid the shop database. Without the MongoDB executable the HTTP group reports a skip. The scanner tests simulate the daemon protocol.
