# ApexLedger

Body-recomposition nutrition telemetry with clinical cardiovascular and gut-health guardrails.
Expo (SDK 58, React Native 0.88, TypeScript) · Supabase (Auth, Postgres + RLS, Deno Edge Functions) · RevenueCat · Gemini, with a model fallback chain (`gemini-3.5-flash-lite` → `gemini-flash-lite-latest` → `gemini-3.8-flash`; override with the `GEMINI_MODELS` secret). 2.5 Flash is retired for new keys.

## Architecture

```
Mobile app (Expo Router, NativeWind, Reanimated)
  │  Supabase JWT only — no AI keys in the bundle
  ├──► Postgres (RLS)        profiles · intake_entries/items · usuals · audits · daily_ledger view
  ├──► Edge: analyze-intake  verifies JWT → server-side Pro/quota check → Gemini (structured JSON) → normalise
  ├──► Edge: delete-account  in-app account deletion (App Store 5.1.1(v))
  └──► RevenueCat SDK        purchases; app_user_id = Supabase user id
RevenueCat ──webhook──► Edge: revenuecat-webhook → entitlements table (source of truth for the server)
```

| Path | What it is |
| --- | --- |
| `src/app/` | Expo Router screens: `(auth)/sign-in`, `onboarding`, `(tabs)/{index,log,audit,settings}`, `camera`, `paywall`, `targets` |
| `src/lib/targets.ts` | Mifflin–St Jeor TDEE, per-protocol deficits/protein, 9% refined-sugar cap, guardrail status maths |
| `src/lib/image.ts` | Client-side downscale + JPEG compression before base64 upload |
| `src/components/Ring.tsx`, `MetricBar.tsx` | Reanimated SVG rings / bars with emerald → amber → rose status |
| `supabase/functions/_shared/gemini.ts` | System instruction, `responseSchema`s, Gemini REST call w/ retry, output normalisation |
| `supabase/migrations/…_init.sql` | Schema, RLS, `log_intake` RPC, `daily_ledger` view (distinct plant species = plant points) |

### Server-side guarantees
- Gemini key exists only as a Supabase secret. All AI goes through `analyze-intake`.
- Totals are **recomputed from items** server-side; numbers are clamped and sanitised.
- Pro gating is enforced in the function (Auditor, photo quota) **and** in RLS (Usuals insert requires `is_pro`). Clients cannot write `entitlements` or call the quota function.
- Free plan: 3 photo scans/day, 25 text logs/day (env-configurable). Pro has abuse ceilings.

## Setup

### 1. Supabase
```bash
supabase link --project-ref <ref>
supabase db push                                   # applies migrations
cp supabase/.env.example supabase/.env             # fill GEMINI_API_KEY, REVENUECAT_WEBHOOK_SECRET
supabase secrets set --env-file supabase/.env
npm run functions:deploy
```
Auth providers (Dashboard → Authentication → Providers):
- **Apple**: enable; add your iOS bundle id (`com.apexledger.app`) to *Client IDs* for native sign-in.
- **Google**: enable with a Web OAuth client; add `apexledger://auth-callback` to *Redirect URLs*.
- **Email**: keep enabled (also gives App Review a demo account).

### 2. RevenueCat
1. Create products in App Store Connect / Play Console: monthly + annual auto-renewable subscriptions in one group, each with a **7-day free-trial introductory offer**.
2. RevenueCat: entitlement `pro` → attach both products; create the **current** offering with `$rc_monthly` and `$rc_annual` packages.
3. Integrations → Webhooks: URL `https://<ref>.supabase.co/functions/v1/revenuecat-webhook`, Authorization header = `REVENUECAT_WEBHOOK_SECRET`.

### 3. App
```bash
cp .env.example .env        # Supabase URL + anon key, RevenueCat public SDK keys, legal URLs
npm install
npx eas-cli@latest build --profile development --platform ios   # native modules → needs a dev build (not Expo Go)
npx expo start --dev-client
```

## Checks
```bash
npm run typecheck   # tsc
npm test            # targets maths + Gemini normalisation / request shape / retry (node:test)
npm run test:db     # migration + RLS + quota assertions on any local Postgres (PGHOST/PGPORT/PGUSER)
```

## Store submission checklist
- [x] Sign in with Apple offered alongside Google (Guideline 4.8)
- [x] In-app account deletion (5.1.1(v)); notes that store subscriptions must be cancelled separately
- [x] Paywall shows price, period, trial terms, auto-renew text, Restore, Terms (EULA) + Privacy links (3.1.2)
- [x] Health disclaimer acknowledged at onboarding and shown in Settings / Auditor (1.4.1)
- [x] Camera / photo-library purpose strings; `RECORD_AUDIO` blocked on Android
- [x] iOS privacy manifest declares health, email, photos, purchase history (no tracking)
- [ ] Host real Terms / Privacy pages and set `EXPO_PUBLIC_TERMS_URL` / `EXPO_PUBLIC_PRIVACY_URL`
- [ ] Replace placeholder icon/splash in `assets/`, set `ascAppId` in `eas.json`
- [ ] Provide App Review demo credentials (email account) and a note that AI estimates aren't medical advice
- [ ] Play Console: Data safety form (health + photos, encrypted in transit, deletable)
