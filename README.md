# Slipt

**Slipt: Debt & Receipt Tracker** — *"Track what you borrowed. Check it off with proof."*

Full-stack monorepo using **PostgreSQL 17**, **Node.js / TypeScript (Express + Zod)**, **MinIO / Cloudflare R2** receipt storage metadata, **Docker Compose**, **GitHub Actions**, and **React Native (Expo + Expo Router)**.

## Branding
- **App Name:** Slipt
- **Play Store Title / Subtitle:** `Slipt: Debt & Receipt Tracker`
- **Android Package ID:** `com.zerf.slipt`
- **Database Name:** `slipt_db`

## Repository Layout
```text
.
├── .github/workflows/
│   ├── api-ci.yml          # PG 17 service container, typecheck, migrate (x2), build, Docker Buildx
│   └── mobile-ci.yml       # tsc --noEmit, eslint, unit tests
├── infra/
│   └── compose.yaml        # PostgreSQL 17, MinIO (9000/9001), API (4000)
├── apps/
│   ├── api/                # Express + Zod + pg + integer-cent ledger API
│   │   ├── migrations/001_init.sql
│   │   ├── src/
│   │   │   ├── db.ts
│   │   │   ├── migrate.ts
│   │   │   ├── index.ts
│   │   │   └── routes/
│   │   │       ├── friends.ts
│   │   │       ├── items.ts
│   │   │       ├── receipts.ts
│   │   │       └── settlements.ts
│   │   └── Dockerfile      # Multi-stage Node 22 Alpine with /health HEALTHCHECK
│   └── mobile/             # Expo SDK 58 + TypeScript + Expo Router
│       ├── app/
│       │   ├── _layout.tsx
│       │   ├── (tabs)/
│       │   │   ├── _layout.tsx
│       │   │   ├── index.tsx      # Friends & net open balance (MYR)
│       │   │   └── history.tsx    # Settled items & receipt viewer
│       │   └── friends/[id].tsx   # Friend ledger, add item, multi-item settle + receipt flow
│       └── src/
│           ├── api/client.ts
│           └── utils/currency.ts
└── README.md
```

## Accounting Guarantees
All monetary values are stored and calculated strictly as **integer cents** (`amount_cents`, `paid_amount_cents`, `allocated_cents`) — zero floating-point currency math anywhere in PostgreSQL, the API, or the mobile app.

`POST /settlements` executes inside a single PostgreSQL transaction (`BEGIN` / `COMMIT` / `ROLLBACK`):
1. Rejects duplicate `debt_item_id` entries and enforces `sum(allocated_cents) === paid_amount_cents`.
2. Locks affected `debt_items` rows in deterministic UUID order using `SELECT ... FOR UPDATE`.
3. Sums existing `settlement_allocations` and rejects over-allocations with HTTP `409`.
4. Inserts the settlement and allocation rows and transitions each item's status to `open`, `partial`, or `settled` (recording `settled_at`).

## Quick Start

### 1. Start Infrastructure & API with Docker Compose
```bash
docker compose -f infra/compose.yaml up --build
```
- API: `http://localhost:4000` (health check: `GET /health`)
- PostgreSQL 17: `localhost:5432` (`slipt_db`)
- MinIO S3 API: `http://localhost:9000`
- MinIO Console: `http://localhost:9001` (default credentials: `minioadmin` / `minioadmin123`)

Create the `slipt-receipts` bucket in the MinIO console (or via `mc`).

### 2. Local API Development
```bash
cd apps/api
cp .env.example .env
npm ci
npm run migrate
npm run dev
```

### 3. Mobile App (Expo)
```bash
cd apps/mobile
cp .env.example .env
npm ci
npx expo start
```
- Default `EXPO_PUBLIC_API_URL` is `http://10.0.2.2:4000` (Android emulator host loopback).
- For a physical device, set `EXPO_PUBLIC_API_URL=http://<YOUR_LAN_IP>:4000`.
- For iOS simulator, set `EXPO_PUBLIC_API_URL=http://localhost:4000`.

## API Endpoints
| Method | Route | Description |
| --- | --- | --- |
| `GET` | `/health` | Verifies PostgreSQL connectivity (`SELECT 1`) |
| `GET` | `/friends` | Lists friends with `open_cents` and `open_items_count` |
| `GET` | `/friends/:id` | Single friend summary with open balance |
| `POST` | `/friends` | Creates a new friend |
| `GET` | `/items` | Lists debt items (optional `friend_id`, `status`) with `allocated_cents`, `remaining_cents`, and linked receipts |
| `POST` | `/items` | Creates a borrowed item (`amount_cents` > 0) |
| `GET` | `/receipts` | Lists registered receipt metadata |
| `GET` | `/receipts/:id` | Fetches single receipt metadata |
| `POST` | `/receipts` | Registers receipt metadata and returns bucket/object key `upload_target` |
| `GET` | `/settlements` | Lists settlements with allocations and receipt metadata |
| `POST` | `/settlements` | Atomic multi-item settlement allocation with row locking |

## Receipt Storage (Presigned MinIO / Cloudflare R2 URLs)
The API uses `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner` (`apps/api/src/storage.ts`) to issue short-lived AWS SigV4 presigned `PUT` upload URLs and `GET` preview URLs so the `slipt-receipts` bucket stays completely private. For local MinIO endpoints, the presigner rewrites the hostname to match the incoming `Host` header (e.g., `10.0.2.2:9000` on Android emulator or your LAN IP on a physical phone).

## Authentication & Cloud Deployment (Neon + Cloudflare R2 + Render)
- **Auth:** Email + password login (`POST /auth/register`, `POST /auth/login`, `GET /auth/me`) using Node `scrypt` password hashing and HS256 JWT tokens stored securely in `expo-secure-store` on mobile. Every friend, debt item, receipt, and settlement is isolated by `user_id`.
- **Database:** [Neon](https://neon.tech) serverless PostgreSQL (free tier). Set `DATABASE_URL` to your Neon connection string (`?sslmode=require`).
- **Receipt Storage:** [Cloudflare R2](https://www.cloudflare.com/developer-platform/r2/) (free 10 GB) via AWS SigV4 presigned `PUT`/`GET` URLs. Keep the `slipt-receipts` bucket private.
- **API Hosting:** [Render](https://render.com) Blueprint (`render.yaml`) builds `apps/api/Dockerfile` directly from GitHub with `healthCheckPath: /health` and auto-generates `JWT_SECRET`.

## Manual Production Steps
1. Create a **Neon** database and copy its `postgresql://...` URL.
2. Create a private **Cloudflare R2** bucket (`slipt-receipts`) and an R2 API token (Object Read & Write).
3. On **Render**, click **New → Blueprint**, select this GitHub repo, and fill in `DATABASE_URL`, `S3_ENDPOINT`, `S3_PUBLIC_ENDPOINT`, `S3_ACCESS_KEY`, and `S3_SECRET_KEY`.
4. Set `EXPO_PUBLIC_API_URL=https://<your-service>.onrender.com` in `apps/mobile/.env`.
5. Provision Android signing credentials / EAS Build profile for package `com.zerf.slipt`.
