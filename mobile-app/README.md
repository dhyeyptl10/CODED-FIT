# CODED FIT mobile

The current Expo 58 release opens the store in the SiteShell WebView. Customers, managers and admins use the same authentication and storefront as the website. The optional native screens remain in the repository behind the SHOW_WEBSITE switch in app/_layout.tsx. They are separate from the active mobile experience.

## Development and release

Run these commands from the repository root with Node 24 LTS.

```sh
npm ci --prefix mobile-app
npm run mobile
npm --prefix mobile-app test
npm --prefix mobile-app run typecheck
```

Use the local shop origin in `mobile-app/.env` during development. For a release set `EXPO_PUBLIC_WEB_BASE` to the final HTTPS origin. Omit `EXPO_PUBLIC_API_BASE` to use the same store's /api proxy. If present it must be an HTTPS API URL ending in /api. Remove localhost values copied from the development template. Never put credentials, signing material or provider keys in Expo public variables. The private GPU is reached through the API.

Run `npm --prefix mobile-app run export:release` to validate bundling on both platforms. Configure preview and production environments and signing in the [Expo console](https://expo.dev/). Signed installations require device tests for camera permissions, uploads, WebView navigation, staff MFA, checkout redirects, UPI and logout. See the [release guide](../docs/RELEASE.md).

## Optional native screens and hooks

```
mobile-app/
├── app/
│   ├── _layout.tsx               # Root Navigation shell (Dark Luxury Theme)
│   ├── (tabs)/
│   │   ├── _layout.tsx           # Custom 5-Tab Bar with dynamic cart count badge
│   │   ├── index.tsx             # Home: Hero Split, Location ETA, Tech highlights
│   │   ├── shop.tsx              # Shop: Dual-Funnel (24H / Bespoke) + Gender & Category filters
│   │   ├── tryon.tsx             # AI Try-On Studio: Camera + YouCam AI + Body Visualizer
│   │   ├── dashboard.tsx         # UR PICKS: 3-Piece Outfit Mixer + Drop Countdown Timer
│   │   └── cart.tsx              # Bag: Biometric Checkout (FaceID/Fingerprint) + Location ETA
│   └── product/
│       └── [id].tsx              # Product Detail: Multi-Image Gallery + AI Try-On launcher
├── components/
│   ├── ui/
│   │   ├── GoldButton.tsx        # Reusable luxury button with haptic feedback
│   │   └── Badge.tsx             # Micro status badges (Gold, Green, Rust, Purple)
│   ├── ProductCard.tsx           # 4:5 aspect ratio card with quick-add
│   ├── GarmentCard.tsx           # Garment selector card for AI Try-On
│   └── CartItem.tsx              # Shopping bag row with quantity and size indicators
├── services/
│   ├── products.ts               # 16 Men & Women products with Ahmedabad mill specs
│   ├── cart.ts                   # AsyncStorage persistent cart with promo codes
│   └── youcam.ts                 # Perfect Corp YouCam Generative AI API wrapper
├── hooks/
│   ├── useCamera.ts              # Unit 4: 1.Camera (expo-camera & expo-image-picker)
│   ├── useLocation.ts            # Unit 4: 2.Location (expo-location & dispatch ETA)
│   ├── useContacts.ts            # Unit 4: 3.Contacts (expo-contacts)
│   ├── useShare.ts               # Unit 4: 4.Clipboard & 5.Share (expo-sharing)
│   ├── useNotifications.ts       # Unit 4: 6.Notifications (expo-notifications)
│   └── useAuth.ts                # Unit 4: 7.Authentication (expo-local-authentication)
├── constants/
│   └── theme.ts                  # Dark Luxury tokens (#0A0A0A & Gold #C9A84C)
├── app.json                      # Comprehensive iOS InfoPlist & Android permissions
└── package.json                  # Expo SDK 58 dependencies
```

---

## 🚀 Native Features Implemented (Unit 4 Reference)

All features from your reference repository ([`CGxSU_Semester_1/Semester_3/react-native/Unit 4_Native Features`](https://github.com/dhyeyptl10/CGxSU_Semester_1/tree/main/Semester_3/react-native/Unit%204_Native%20Features)) are fully integrated:

| Native Module | Implementation Hook | Where It Is Used |
|---|---|---|
| **1. Camera** | [`useCamera.ts`](./hooks/useCamera.ts) | Real-time body photo capture & gallery upload in AI Try-On Studio |
| **2. Location** | [`useLocation.ts`](./hooks/useLocation.ts) | GPS reverse geocoding to calculate same-day Ahmedabad & metro dispatch ETA |
| **3. Contacts** | [`useContacts.ts`](./hooks/useContacts.ts) | Share custom bespoke looks and invite friends with VIP ₹500 credits |
| **4. Clipboard** | [`useShare.ts`](./hooks/useShare.ts) | 1-tap copy of promo code `NOVA10` with haptic feedback |
| **5. Share** | [`useShare.ts`](./hooks/useShare.ts) | Native OS share sheet for outfits to WhatsApp, Instagram & Messages |
| **6. Notifications** | [`useNotifications.ts`](./hooks/useNotifications.ts) | Push alerts for Order Confirmation, Bespoke Tailoring progress, and Drop radar alarms |
| **7. Authentication** | [`useAuth.ts`](./hooks/useAuth.ts) | Biometric Face ID, Touch ID, and Fingerprint security for 1-touch high-value checkout |

---
