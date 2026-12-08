# CodedFit — Phase 1 Audit & Architecture Plan

_Audit date: 2026-12-08. Baseline commit: `e82136e`._

## 1. What exists

| Layer | Technology | Location |
|---|---|---|
| Web frontend | Static multi-page HTML + vanilla JS + CSS (no build step), Three.js r128 + MediaPipe from CDN on studio pages, Fabric.js for the design editor | repo root `*.html`, `js/`, `css/` |
| Backend | Node 24, Express 4, Mongoose 8, JWT (jsonwebtoken), bcryptjs, helmet, express-rate-limit, multer, razorpay SDK, axios | `server/` |
| Database | MongoDB (local service `mongodb://127.0.0.1:27017/coded_fit`, running) | — |
| Mobile | Expo 54 / React Native / Expo Router (separate app, consumes `/api/try-on`) | `mobile-app/` |
| AI | Ollama (local LLM) assistant, YouCam virtual try-on behind `virtualTryOnService` (honest 503 without keys), Three.js parametric avatar | `server/services`, `js/avatar3d.js`, `js/body-visualizer.js` |

Express serves the frontend statically from the repo root and the API under `/api`.

### Pages (16)
`index`, `shop`, `product`, `cart` (cart + checkout in one page), `order-success`, `auth`, `dashboard` (account), `admin`, `body-visualizer`, `tryon`, `customize` (bespoke flow), `editor` (design studio), `fit-profile`, `onboarding`, `concierge`, `qr`.
All pages mount the shared header from `js/navbar.js` into `#cf-navbar-mount`.

### API inventory (before this milestone)
| Route | Status |
|---|---|
| `POST /api/auth/register`, `/login`, `GET/PUT /me` | Works (bcrypt + JWT). **Not used by the web frontend.** |
| `POST /api/auth/forgot-password`, `/reset-password` | **Fake** — always returns success, does nothing. |
| `GET /api/products`, `/:id`, `/slug/:slug` | Works (regex search, unescaped → ReDoS/injection risk). Not used by web frontend. |
| `/api/cart/*` | Works for logged-in users; no stock validation; not used by web. |
| `POST /api/orders` | Unauthenticated guest orders allowed; **trusts client price** for non-catalogue items; order number is random 6 digits (collisions); no stock decrement. |
| `GET /api/orders/:orderNumber` | **Unauthenticated — anyone can read any order (PII leak).** |
| `POST /api/payments/create-order`, `/verify` | **Unauthenticated; simulates a successful payment when keys are missing (`order_sim_` always verifies). Fakes payment.** No webhook. |
| `/api/admin/*` | Protected by JWT + role. `updateProduct` passes `req.body` straight to Mongo (mass assignment). |
| `/api/fit-profile`, `/api/customization`, `/api/inventory`, `/api/reviews`, `/api/ai`, `/api/try-on` | Work; `/api/inventory/summary` is public. |

### Data models
`User` (wishlist array embedded), `Product` (single price, colours, sizes, one aggregate stock number — **no per-variant inventory**), `Cart`, `Order`, `FitProfile`, `Review`, `Inventory`, `Fabric`.
Missing: Category, ProductVariant/SKU stock, Address book, Payment record, Coupon, Try-on history, Saved custom outfits, Return/Cancellation requests, password-reset tokens.

## 2. Authentication workflow (before)
Backend: correct bcrypt + JWT. Frontend: `auth.html` writes a fake user object to `localStorage.CODED_USER` without calling the API; `navbar.js` **auto-creates a demo user** ("Dhyey M.") for every visitor; a "Continue as demo user" button bypasses login. No protected pages, no logout.

## 3. E-commerce (before)
- Catalogue: hard-coded `PRODUCTS` array in `js/products.js` (numeric IDs), separate from the 24 products in MongoDB.
- Cart: `localStorage.NOVA_CART` only.
- Checkout: `cart.html` builds an order object in the browser and writes it to `localStorage.CODED_ORDERS`; no API call, no payment.
- Admin: reads/writes `localStorage.CODED_ORDERS`, has a "seed demo orders" button; product CRUD UI is not connected.
- Wishlist: none on web.

## 4. AI functionality (before)
- Try-on (`tryon.html` → `/api/try-on`): honest — returns 503 "unavailable" without YouCam keys.
- Body visualizer: real client-side Three.js parametric avatar + optional MediaPipe pose; saves to `/api/fit-profile` when a token exists (never existed on web).
- Assistant: Ollama-backed with fallbacks.
- Copy elsewhere contains fake claims ("99.4% confidence", "Neural ID", "#CF-8821 AI synced") — to be removed.

## 5. Technical debt, bugs and risks
**Security (critical)**
1. Payment verification fakes success when keys are missing → orders can be marked paid without payment.
2. Payment and order-lookup endpoints are unauthenticated (IDOR on orders by number).
3. Client-supplied prices accepted for custom items in orders.
4. Regex search built from raw user input (ReDoS).
5. `updateProduct` mass assignment; `CORS origin '*'`; default hard-coded JWT secret fallback.
6. `protect` middleware treats DB errors as "authenticated" with the token's claimed role.
7. Password reset is fake.

**Functional**
- Frontend not connected to backend for auth, catalogue, cart, orders, admin.
- Duplicate script includes (`index.html`, `order-success.html` load products/cart/navbar twice).
- No stock reservation/decrement; no order cancellation/return/refund flows.
- Order numbers can collide.
- Product images are Unsplash hotlinks, some reused across unrelated products. No product videos exist (only `images/fashion-hero.mp4`).

**UX**
- Inconsistent visual language (gold/obsidian, crimson, mono "terminal" copy) and jargon-heavy copy; many decorative or fake controls (demo login, fake tracking, simulated metrics).

## 6. Architecture plan (kept stack: static MPA + Express + MongoDB)

No framework migration: the multi-page vanilla app works, deploys with the API as one Node process, and the studio pages (Three.js / Fabric.js) depend on it. A rewrite to React/Next would cost more than it returns at this stage.

**Frontend**
- `css/cf.css` — design tokens + component library (reference-based: neutral greys, near-black, wide grotesk display type, square edges).
- `js/cf/api.js` — single API client (JWT in localStorage, JSON errors, 401 handling).
- `js/cf/store.js` — session, cart (server cart when signed in, guest cart in localStorage merged at login), wishlist.
- `js/cf/ui.js` — header, footer, cart drawer, search overlay, toasts, product card (image swap + hover video + touch), skeletons, empty/error states, reveal-on-scroll.
- `js/navbar.js` becomes a thin loader for the new chrome so studio pages get it unchanged.
- Commerce pages rebuilt on the API: `index`, `shop`, `product`, `cart`, `checkout`, `order-success`, `auth`, `account` (profile, addresses, orders, tracking, cancel/return), `wishlist`, `admin`.
- Studio pages (`body-visualizer`, `tryon`, `customize`, `editor`) keep their engines; they get the new chrome/tokens and server persistence where available.

**Backend additions**
- Models: `Category`, `Product` (+ `variants[]` with SKU/size/colour/stock, `videos[]`, `categoryRef`), `Address`, `Wishlist` (kept on User), `Coupon`, `Payment`, `TryOnSession`, `CustomOutfit`, `ReturnRequest`, password-reset token fields on User.
- Services: pricing (single source of truth for shipping/coupons/tax), inventory (atomic reserve/release per variant), razorpay (real only — no simulation), order state machine.
- Routes: `/api/categories`, `/api/wishlist`, `/api/addresses`, `/api/coupons/validate`, `/api/checkout/*`, `/api/payments/webhook`, `/api/orders/:id/cancel|return`, `/api/admin/{products,categories,inventory,customers,orders,returns,refunds,uploads}`, `/api/outfits`, `/api/try-on/history`.
- Hardening: escaped search, whitelisted updates, CORS from `CLIENT_URL`, required JWT secret, rate limits on auth/reset, secure uploads (type + size + random names), mongo-sanitize-style key stripping.

**Payments**: Razorpay Standard Checkout. Server creates the Razorpay order from server-computed totals, verifies `razorpay_signature` with HMAC-SHA256, and processes `payment.captured` / `payment.failed` / `refund.processed` webhooks with `RAZORPAY_WEBHOOK_SECRET`. Without keys checkout returns a clear "payments not configured" error — it never marks an order paid.

## 7. Mobile app (`mobile-app/`) — the product being built in this milestone

**Stack:** Expo SDK 57, React Native 0.86, React 19.2, Expo Router 57 (typed routes), TypeScript 6 strict (`tsc --noEmit` clean at baseline), AsyncStorage, expo-camera / image-picker / haptics / local-authentication / location / notifications / sharing, react-native-web (so `expo start --web` runs the same code).

**Routes:** `(tabs)/index` Home, `(tabs)/shop`, `(tabs)/bespoke` (7-step bespoke flow), `(tabs)/tryon` (camera/gallery → `/api/try-on`), `(tabs)/profile`, `(tabs)/cart` (hidden tab), `product/[id]`, `design-studio`, `jarvis` (rule-based command assistant), `login`.

**Findings**
| Area | State |
|---|---|
| Auth (`login.tsx`) | **Fake.** Any email/password logs in; admin credentials `admin@codedfit.com / admin123` are hard-coded in the bundle; user stored in AsyncStorage. No API call, no token, no logout. |
| Catalogue (`services/products.ts`) | 16 hard-coded products; several images don't match the product name (e.g. "Tactical Cargo Trousers" shows a pile of jeans). |
| Cart (`services/cart.ts`) | AsyncStorage only; promo codes evaluated on the device (`NOVA10`, `CODED500`, `FIRSTTRIAL`). Tab badge polls storage every 2.5 s. |
| Checkout (`(tabs)/cart.tsx`) | Biometric prompt then writes an order to AsyncStorage. **No payment, no server order.** `useAuth.authenticate()` returns **success on devices without biometrics** (fake). |
| Orders / profile | Device-local list only. |
| Wishlist, addresses, order tracking, cancel/return, admin | Not present. |
| Try-on (`services/youcam.ts`) | Calls `/api/try-on`, but **returns `success: true` with the garment photo when the backend fails** (fake result), and sends a local `file://` URI the server cannot read. `executeBodyReshape` is a no-op that reports success. |
| Uncommitted local change | `(tabs)/_layout.tsx` registers `login` as a tab screen, but `login.tsx` lives in the root stack, so Expo Router warns about a missing route. |

**Mobile plan:** keep Expo Router and the existing studio screens (bespoke, design studio, try-on, Jarvis). Add `lib/api.ts` (typed client, JWT in `expo-secure-store` on native), `context/` providers for session, cart and wishlist backed by the API, a reference-based design system in `constants/theme.ts` + `components/ui/*`, and new screens: auth (login/register/forgot/reset), checkout, addresses, orders + order detail (tracking, cancel, return), wishlist, edit profile, and an admin area (dashboard, products, categories, inventory, orders, customers, returns/refunds) gated by the server role. New dependencies, only where Expo has no built-in: `expo-secure-store` (token storage), `expo-video` (product video previews), `expo-image` (cached images with crossfade).

## 8. Blockers
None critical. Needs from the owner: Razorpay test keys + webhook secret, an SMTP/email provider for password-reset delivery, and real product photography/video (see `assets/REQUIRED.md`).
