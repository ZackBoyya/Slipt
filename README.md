<div align="center">
  <img src="apps/mobile/assets/icon.png" width="96" height="96" alt="Slipt Logo" style="border-radius: 22px;" />
  <h1>Slipt</h1>
  <p><strong>Slipt: Debt &amp; Receipt Tracker</strong> — <em>"Track what you borrowed. Check it off with proof."</em></p>
  <p>
    <img src="https://img.shields.io/badge/version-1.0.1-0F766E?style=flat-square" alt="Version 1.0.1" />
    <a href="https://github.com/ZackBoyya/Slipt/releases/latest"><img src="https://img.shields.io/github/v/release/ZackBoyya/Slipt?label=download%20APK&color=059669&style=flat-square&logo=android&logoColor=white" alt="Download Latest APK" /></a>
    <img src="https://img.shields.io/badge/android-com.zerf.slipt-3DDC84?style=flat-square&logo=android&logoColor=white" alt="Android com.zerf.slipt" />
    <img src="https://img.shields.io/badge/expo-SDK%2058-000020?style=flat-square&logo=expo&logoColor=white" alt="Expo SDK 58" />
    <img src="https://img.shields.io/badge/API%20CI-GitHub%20Actions-2088FF?style=flat-square&logo=githubactions&logoColor=white" alt="API CI" />
    <img src="https://img.shields.io/badge/Mobile%20CI-GitHub%20Actions-2088FF?style=flat-square&logo=githubactions&logoColor=white" alt="Mobile CI" />
  </p>
</div>

---

## Screenshots

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/01-friends-light.png" width="210" alt="Friends & Open Balance" /><br /><sub><b>Friends &amp; Open Balance</b></sub></td>
    <td align="center"><img src="docs/screenshots/02-ledger-dark.png" width="210" alt="Friend Ledger (Dark Mode)" /><br /><sub><b>Friend Ledger (Dark Mode)</b></sub></td>
    <td align="center"><img src="docs/screenshots/03-receipt-proof.png" width="210" alt="Zoomable Receipt Proof" /><br /><sub><b>Zoomable Receipt Proof</b></sub></td>
    <td align="center"><img src="docs/screenshots/04-history-filter.png" width="210" alt="History & Date Filters" /><br /><sub><b>History &amp; Date Filters</b></sub></td>
  </tr>
</table>

---

## Highlights

- **Borrowed Debt Ledger & Multi-Item Settlement:** Track every borrowed item per friend with live open balances, search by name, edit/delete items, and check off multiple open or partial items in a single settlement.
- **Verifiable Receipt Proof:** Attach payment receipts from your camera or photo library, stored privately in Cloudflare R2. Inspect slips directly from a friend's ledger or History with simultaneous **pinch-to-zoom & pan**, full-screen expand view, and one-tap **Share / Save Receipt**.
- **Strict Integer-Cent Accounting:** All balances and allocations are stored and computed strictly in integer cents (`amount_cents`, `paid_amount_cents`, `allocated_cents`) — zero floating-point rounding bugs. Settlements execute inside PostgreSQL transactions using `SELECT ... FOR UPDATE` row locking to prevent over-allocation under concurrent requests.
- **History Search & Native Date Range Filters:** Quickly filter settled records by keyword or preset (`All`, `Today`, `7 Days`, `This Month`, `Last Month`, or native date picker `Custom` range).
- **Light & Forest-Emerald Dark Themes:** Persistent theme selection (`Light`, `Dark`, `System`), default currency preference (`MYR`, `SGD`, `USD`), and tactile haptic feedback on selections, confirmations, and destructive actions.
- **Production Security:** Email/password auth (`scrypt` hashing + HS256 JWT stored in `expo-secure-store`), strict per-user tenant isolation, `helmet` security headers, IP-based auth/API rate limiting (`trust proxy: 1`), `100kb` global JSON limit with auth-gated receipt upload parsing, and MIME allowlist + magic-byte file verification.

---

## Install on Android

### Download Prebuilt `.apk` (GitHub Releases)
1. Open the [**Latest GitHub Release**](https://github.com/ZackBoyya/Slipt/releases/latest).
2. Download **`Slipt-v1.0.1.apk`** (or the latest `Slipt-v*.apk`, plus optional `.sha256` checksum) from **Assets**.
3. Open the `.apk` on your Android phone (allow *"Install unknown apps"* if prompted) and sign in.

### Automated Release Builds (GitHub Actions / EAS Build)
Pushing any `v*` tag (e.g. `git tag v1.0.1 && git push origin v1.0.1`) automatically builds a signed standalone Android `.apk` via [android-release.yml](.github/workflows/android-release.yml) and attaches it to GitHub Releases.

For Play Store `.aab` bundles or EAS cloud builds using [eas.json](apps/mobile/eas.json):

```bash
cd apps/mobile
npm ci

# Installable standalone APK via EAS
npx eas-cli build --platform android --profile preview

# Play Store App Bundle (.aab) via EAS
npx eas-cli build --platform android --profile production
```

Both release pipelines target the live production API (`https://slipt-api.onrender.com`).

---

## Architecture & Tech Stack

| Layer | Technology |
| --- | --- |
| **Mobile App** | React Native `0.88`, Expo SDK `58`, Expo Router, TypeScript `6`, `expo-secure-store`, `expo-image-picker`, `expo-haptics`, `expo-splash-screen` |
| **Backend API** | Node.js `22`, Express, TypeScript, Zod, `helmet`, `express-rate-limit`, AWS SDK v3 S3 Presigner |
| **Database** | PostgreSQL `17` (hosted on **Neon** serverless with TCP keep-alive & idle error guards) |
| **Object Storage** | Private **Cloudflare R2** bucket (`slipt-receipts`) with AWS SigV4 short-lived presigned URLs |
| **Hosting** | **Render** Docker Web Service (`render.yaml`, `/health` check, auto-deploy on `main`) |
| **CI / QA** | GitHub Actions — API CI (Postgres 17 service container, idempotent migrations, unit & concurrency integration tests, Docker Buildx) & Mobile CI (`tsc`, `eslint`, unit tests) |

---

## API Overview

| Method | Route | Description |
| --- | --- | --- |
| `GET` | `/health` | Verifies PostgreSQL connectivity (`SELECT 1`); exempt from rate limits |
| `POST` | `/auth/register` | Creates a new user account and returns a JWT |
| `POST` | `/auth/login` | Authenticates with timing-safe `scrypt` verification |
| `GET` | `/auth/me` | Returns the authenticated user profile |
| `PATCH` | `/auth/profile` | Updates the user's display name |
| `POST` | `/auth/change-password` | Changes password after verifying current password |
| `DELETE` | `/auth/account` | Permanently deletes account, ledger records, and stored receipts |
| `GET / POST` | `/friends` | Lists friends with `open_cents` / `open_items_count`, or adds a friend |
| `GET / PATCH / DELETE` | `/friends/:id` | Reads, updates, or deletes a friend and cascaded records |
| `GET / POST` | `/items` | Lists items (filterable by `friend_id`, `status`) or creates a borrowed item |
| `PATCH / DELETE` | `/items/:id` | Edits item details (guards against lowering below settled amount) or deletes an item |
| `GET / POST` | `/receipts` | Lists receipts with presigned preview URLs, or registers metadata + upload target |
| `GET` | `/receipts/:id` | Fetches single receipt metadata and short-lived preview URL |
| `PUT` | `/receipts/:id/file` | Auth-gated base64 upload with MIME allowlist & magic-byte validation |
| `GET / POST` | `/settlements` | Lists settlements with receipts, or executes an atomic multi-item settlement |

---

## Repository Layout

```text
.
├── .github/workflows/
│   ├── api-ci.yml          # PG 17, typecheck, migrate (x2), unit & integration tests, Docker Buildx
│   ├── mobile-ci.yml       # tsc --noEmit, eslint, unit tests
│   └── android-release.yml # Signed Android release APK build & GitHub Release publisher
├── docs/screenshots/       # v1.0 release screenshots
├── infra/
│   └── compose.yaml        # Local PostgreSQL 17, MinIO (9000/9001), API (4000)
├── apps/
│   ├── api/                # Express + Zod + pg + R2/MinIO API (multi-stage Node 22 Alpine Dockerfile)
│   └── mobile/             # Expo SDK 58 app (com.zerf.slipt, icons, splash, eas.json)
├── render.yaml             # Render Docker Blueprint
└── README.md
```

---

## Self-Hosting & Local Development

### Docker Compose (API + PostgreSQL 17 + MinIO)
```bash
docker compose -f infra/compose.yaml up --build
```
- API: `http://localhost:4000` (`GET /health`)
- PostgreSQL 17: `localhost:5432` (`slipt_db`)
- MinIO S3 API / Console: `http://localhost:9000` / `http://localhost:9001`

### API
```bash
cd apps/api
cp .env.example .env
npm ci
npm run migrate
npm run test:unit
npm run dev
```

### Mobile App
```bash
cd apps/mobile
cp .env.example .env
npm ci
npx expo start
```
- Set `EXPO_PUBLIC_API_URL` to your API URL (defaults to `http://10.0.2.2:4000` for the Android emulator, or your Render deployment URL for cloud mode).
