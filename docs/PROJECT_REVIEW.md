# CODED FIT project review

> This scorecard describes the initial review. See the [release guide](RELEASE.md) for the follow-up implementation, checks and outstanding rollout steps.

**Product experience 8/10 · Launch readiness 6.5/10**

These are engineering and UX judgments from the code, local tests and browser walkthrough. There is no customer conversion data or production traffic benchmark behind the scores.

The best reason to shop here is the link between a saved fit, an original design and the actual instructions the workshop receives. A customer can reorder their fit, and staff can see what to make without retyping measurements. I would preserve that flow and measure how many first-time visitors find it.

## Feature ratings

| Feature | /10 | What works and what would improve it |
|---|---:|---|
| Homepage and brand | 8.5 | Strong photography and a distinctive wordmark. Test a direct Shop action beside the first fit action so ready-made shoppers can start sooner. |
| Catalogue and discovery | 8 | Quick add, wishlist and category sorting fit the brand. The shop filters a limited set in the browser. Search across the full catalogue before expanding the range. |
| Custom prints and tailoring | 9 | Server pricing, saved measurements and workshop artwork are a strong combination. Validate a real sample order from both print and tailoring with the people making it. |
| Account and sign-in | 8 | One form handles email and registered mobile numbers. The server checks the password and account role. Signup still needs email and does not prove ownership. Add verified staff invitations and MFA. |
| Bag, orders and payment | 7 | Server pricing and COD fulfilment worked locally. Confirm capture and recovery from delayed or repeated payment events before enabling live online sales. |
| Returns and refunds | 7 | The manager receives stock, the admin handles payout. The dashboards now distinguish closed returns from completed refunds. Recovery from an interrupted payout still needs testing. |
| Admin dashboard | 8.5 | Sales, pending payouts, drafts, listing updates, access control and staff activity in one place. The 30-day sales figure groups paid orders by order creation date, so use provider reports for settlement accounting. |
| Manager dashboard | 8.5 | Dispatch stages, order search, stock conflict checks and returns work on a phone-sized screen. Test a full shift with realistic volumes and unreliable connectivity. |
| Fit, 3D and photo try-on | 7 | Promising experience with separate services. Validate latency, fit accuracy, image retention and availability on the intended hardware. The rating covers integration, not model accuracy. |
| Astra assistant | 6.5 | Useful product and order context. The order-number matcher in `backend/services/ollamaService.js` contains literal backspace characters. Add a test with a valid order number before changing the matcher. |
| Mobile app | 7 | The active WebView reuses the shop and dashboard. Confirm camera permissions, checkout redirects and session recovery on real Android and iOS devices. |
| Backend security | 7 | Role checks, revocable sessions, restricted uploads and account reset limits are in place. Antivirus, staff MFA, ongoing monitoring and dependency review need production attention. |

## What I would prioritise next

1. **Reconcile online payments.** `backend/controllers/paymentController.js` calls `markPaid` for both `authorized` and `captured`. It also records a webhook ID before the handler finishes. Test interrupted processing, delayed capture and duplicate delivery in the provider sandbox. Make recovery safe to retry before relying on paid status for dispatch. Stock release, return updates and payout recording also span separate writes.
2. **Protect customer images and staff access.** Signed-in try-on job polling checks ownership. Local result files under `/uploads/tryon` still work for anyone holding the link until cleanup, scheduled after seven days. Consider authenticated download or short-lived signed links. Confirm new managers independently, add MFA and use shared rate limits if running multiple API instances. See [OWASP access control guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) and [session guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).
3. **Verify the production environment.** Follow [staff setup and deployment](STAFF_ACCESS.md) for HTTPS, Mongo indexes, mail, scanner and proxy settings. Exercise real scanner failure handling before opening uploads. See [OWASP file upload controls](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html). The repository's [model notes](../fit-engine/LICENSES.md) flag a licensing difference between the separate fit engine and the local provider. Confirm the specific model and weights chosen for commercial use.
4. **Check discovery at scale.** `frontend/app/shop/page.tsx` filters the products returned by `useCatalog()`. The default request in `frontend/services/api.ts` stops collecting after reaching 60 products. Add paginated search with a test for a product beyond the first 60. Set Next.js `metadataBase` to the deployed site for social previews.

The follow-up release keeps the visual style and addresses the code changes listed above. The original observations are preserved for comparison.

## Evidence and limits

- 32 backend tests and 57 frontend tests passed with no skips. The API suite used a disposable MongoDB database. A separate first-admin check created one test admin and refused a second attempt. No store accounts were changed.
- Web typecheck and production build passed. Next.js warned about the fallback social preview URL. Browser checks covered admin email login, manager phone login, customer denial, session restore, logout and mobile stock editing. The API returned 403 for customer dashboard access.
- Changed mobile modules passed TypeScript syntax and WebView origin checks. Native dependencies and Python `pytest` were unavailable. Full device tests and the Python fit suite remain outstanding.
- The scanner and reset mail tests used local substitutes. Live ClamAV, SMTP, Razorpay and GPU services were not exercised. Automatic approval review blocked the public npm audit because it would send private dependency metadata to the registry. A dependency scan through an approved service and an independent security review are still needed.
