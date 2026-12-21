# CODED FIT release guide

## Deployment decision

Keep public checkout closed until the staging checks below have passed against the intended services. This implementation has been exercised locally with disposable data. Service credentials, DNS, deployment and actual money movement remain with the store operator.

## What the store owner supplies

| Setting | Where to put it |
|---|---|
| Final shop domain and hosting provider | Point DNS to the host. Use the hostname for `SHOP_DOMAIN` and the exact HTTPS origin for `SITE_URL`, `CLIENT_URL`, `PUBLIC_URL` and `EXPO_PUBLIC_WEB_BASE`. |
| `MONGODB_URI` | API secret store. Include the database name and an application user for a private replica set or Atlas cluster. Use TLS for remote connections. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | API secret store. Use a verified sender and a provider-issued SMTP password. |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | API secret store only when enabling online payments. COD works without these three. |
| Administrator email, optional registered mobile and temporary bootstrap password | Only for the first admin on a new database. Follow [staff access](STAFF_ACCESS.md) and remove bootstrap variables immediately. |
| Private compute | Use the selected FASHN GPU service on 7861 and the separate avatar service on 7870. No YouCam key is required. Restrict remote access to an authenticated private connection. |
| Mobile publishing | Configure [Expo build environments](https://docs.expo.dev/build/eas-json/), app signing and store accounts directly in provider consoles. |

Never send secret values in chat. For a **new** API installation on a Linux host, create an owner-only directory outside Git and synced storage. Run the following from the repository root with access to that directory. The generator creates fresh JWT and MFA keys, refuses overwrites and prints neither key. Existing deployments must preserve their original keys. On Windows use an access-controlled directory or the hosting secret manager.

```sh
npm run production:init -- https://shop.example.com /etc/coded-fit/api.env
export CODED_FIT_ENV_FILE=/etc/coded-fit/api.env
# Fill in the database and mail settings privately before continuing.
npm run production:check
npm start
```

Pass the absolute file path to the API service only. Alternatively supply all server variables through the host secret manager. Production processes ignore the development `backend/.env` when `NODE_ENV=production` is already set. Keep the web build in a separate environment with only public settings and the private proxy address.

```sh
export SITE_URL=https://shop.example.com
export API_ORIGIN=http://127.0.0.1:5000
npm run production:build
npm --prefix frontend start -- --hostname 127.0.0.1
```

For a single host, use the [Caddy template](../deploy/Caddyfile) with `SHOP_DOMAIN` and expose only the HTTPS edge and its HTTP redirect. The API handles uploads directly behind the same origin. Merge the [scanner settings](../deploy/clamd.conf) into the host's ClamAV configuration and schedule [definition updates](https://docs.clamav.net/manual/Usage/SignatureManagement.html). Run `python -m cfvton serve --port 7861` from `fit-engine` with the engine environment active. Supervise each service and mount persistent storage for uploads.

After startup run `npm run production:services` from the API environment. This checks MongoDB indexes, SMTP authentication, scanning, GPU model identity, the avatar endpoint, HTTPS headers, API readiness and optional read-only Razorpay authentication. It sends no email and creates no payment. Test actual delivery, webhook events and a real phone separately.

## Configuration

1. Use Node 24 LTS, the committed lockfiles and a MongoDB replica set or sharded cluster. Install dependencies with `npm ci --prefix backend` and `npm ci --prefix frontend`. Back up and rehearse restoring the database and private media. Resolve duplicate nonempty phone numbers with their owners before creating the unique phone index. Do not run the demo seed against store data.
2. Follow [staff access](STAFF_ACCESS.md) for the first administrator and authenticator enrollment. Verify existing staff can receive mail before changing access. Store a strong JWT secret and an independent 32-byte hex MFA key in secret storage. Back up the MFA key separately. Set `NODE_ENV=production` for the API and remove bootstrap passwords. Configure SMTP with TLS for invitations and resets. Use separate staging accounts and credentials.
3. Terminate HTTPS at your trusted proxy. Set `CLIENT_URL` and `PUBLIC_URL` to exact public origins. Set `SITE_URL` on the frontend to the canonical HTTPS shop origin at build time and `API_ORIGIN` to the private API address. Use the same-origin Next.js proxy. Configure `TRUSTED_PROXIES` to match the actual infrastructure. Verify that two users get independent rate limits. Do not log request bodies, cookies or signed URL query strings.
4. Run updated ClamAV on loopback, configure `CLAMD_PORT` and size limits covering the 60 MB video maximum. Keep private storage outside public web roots. Back up product assets. Local fitting files expire after seven days and links after five minutes. Guest preview links are bearer links during their short lifetime. For third-party fitting providers, confirm retention and deletion terms before sending customer photos.
5. The demo service uses [CatVTON](https://huggingface.co/zhengchong/CatVTON), whose model card lists a non-commercial license. Production local fitting should point `LOCAL_TRYON_URL` at the separate fit engine on port 7861. Confirm the deployed model, weights, parsers and notices against [the model inventory](../fit-engine/LICENSES.md) and [FASHN's model card](https://huggingface.co/fashn-ai/fashn-vton-1.5). The service URL alone cannot establish usage rights. Test `/health` on the private engine, a real fitting, cleanup and the separate avatar service. Keep inference ports private.
6. Run `npm --prefix backend run check-production` before startup. It validates configuration without sending mail or charging anyone. Start with `npm start`. Startup checks database topology, unique indexes and scanner availability. Monitor `/api/health` for liveness and `/api/ready` for database and scanner availability. Alert on repeated 5xx responses, missing backups, rejected uploads, SMTP failures, staff access changes and unresolved payments. Keep external audit logs with restricted access. The staff activity feed is best effort.
7. Run `npm run web:build` and `npm --prefix frontend start`. Deploy both services together. Test customer, admin and manager sessions on desktop and phones after deployment. Check both supported login aliases, sign-out, MFA, role removal, camera permission, checkout redirects, reloading and back navigation.

## Payments and refunds

- Leave all Razorpay settings empty for COD-only operation. Use separate non-production credentials and a test merchant account for sandbox testing. Set live credentials only after validating the live business account and callback configuration. Subscribe the signed raw-body webhook at `/api/payments/razorpay/webhook` to payment capture, payment failure, order paid and refund processed or failed events.
- Confirm the amount, currency and order ID. An authorized payment stays pending and is checked again. Confirmed orders require capture or COD. Dashboard paid sales use payment date with an order-date fallback for older records. Reconcile fees, settlement dates and actual deposits in provider reports.
- Order changes and event receipts commit together on a replica set. Confirm delayed, repeated and reordered notifications in staging. See [Razorpay webhook validation](https://razorpay.com/docs/webhooks/validate-test/).
- Online refund intent is committed before sending. A worker uses the same request key on retries and checks the provider once an ID is available. Uncertain outcomes remain pending. After six attempts or an hour without a provider reference the job stops submitting and logs a review request. Check these in **Orders → Unsettled refunds** and reconcile against the provider before any manual action. See [Razorpay retry guidance](https://razorpay.com/blog/payment-gateway-webhooks-india).
- Closing a return and recording an actual payout are separate actions. **Record payout** only records a completed external payment. Verify its bank reference first.

## Release checks

### Local verification

- All 140 automated tests passed with no skips. The API suite covered 50 cases, web 58, mobile 4 and Python fit 28. Both TypeScript checks and the 18-page production build passed. Six local routes returned 200 with the release headers. Both Android and iOS JavaScript bundles exported with a test HTTPS origin. These are unsigned test exports.
- A disposable MongoDB replica set passed the production index checks. In a 390 px browser viewport, catalogue search found an item beyond the first 60 results. An admin signed in by registered mobile number, verified with a one-use recovery code and reloaded the dashboard with all 73 test products still visible. Signing out returned to the store with the sign-in button visible.
- The private GPU smoke test completed a fitting on an RTX 4060 Laptop GPU with FASHN VTON 1.5 in 40.29 seconds using shop assets. Repeat with `python fit-engine/smoke_gpu.py`. This verifies inference and the HTTP response. It does not measure accuracy.
- A temporary ClamAV 1.4.7 instance with updated definitions accepted a catalogue JPEG and blocked a custom harmless signature. Readiness changed to 503 after the scanner stopped. An isolated STARTTLS server verified SMTP authentication without delivering mail. The production configuration check rejects the development settings as intended. Hosted services, real mail delivery, Razorpay, the separate avatar service and signed device builds still require staging verification.

### Repeat before release

Run `npm test` with `mongod` on PATH, `npm --prefix frontend test`, `npm run typecheck`, `npm run web:build`, the mobile TypeScript checker and `python -m pytest -q fit-engine/tests` with the fit dependencies installed. Investigate skipped suites. The local HTTP tests use generated identities, simulated email, payment and scanner responses, and a separate disposable database. Validate a physical print and tailored garment against the saved order before promising fit accuracy. Test real Android and iOS devices before publishing the app.

### Dependency review

The local scan of all three npm lockfiles matched zero production or development advisories after the upgrade. Expo 58 removed the affected paths through query-string, glob, xcode and Zod. Expo fingerprint 0.22 uses a scoped minimatch 11.0.19 override, verified by generating the Android and iOS fingerprint and exporting both bundles. Recheck the override when upgrading Expo. The API uses Node watch mode and the web build uses a patched selector parser. The unused direct React Navigation and development ngrok packages were removed.

| Former dependency | Previous parent | Resolved OSV advisory identifiers |
|---|---|---|
| decode-uri-component | query-string | GHSA-qr28-fpjm-wq7f, GHSA-vcc3-ghjq-m6fr |
| glob | Expo tooling | GHSA-c6wh-w8c3-cv3g, GHSA-qxr8-q827-836c |
| minimatch | Expo fingerprint, glob | GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249 |
| uuid | xcode | GHSA-w5hq-g745-h8pq |
| zod | Expo CLI | GHSA-mrhx-c7xc-m3w5 |

Download the [OSV npm archive](https://osv-vulnerabilities.storage.googleapis.com/npm/all.zip) and run `npm run check:advisories -- /path/to/all.zip` with backend development dependencies and Python 3 installed. Set `PYTHON` to the executable if required. The checker compares explicit versions and semantic version ranges locally. This keeps package inventories private. Native libraries, Python packages and new or unreported issues are outside this check.

### Rollback

If rollout fails, stop new orders, preserve the payment event history and pending refunds, and restore matched web and API builds. Reconcile payments received during the interruption before re-enabling checkout. Never replay a payout solely because the web request timed out.
