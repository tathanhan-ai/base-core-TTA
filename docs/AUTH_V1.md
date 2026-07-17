# Auth API v1

`auth-service` is the first functional reusable domain service in this workspace.
Frontend applications call it through `api-gateway`; they do not call port `4101` directly.

## Connection path

```text
Web/mobile app
  -> api-gateway /api/v1/auth/*
  -> auth-service /*
  -> MongoDB auth_service
  -> notification-service /internal/password-reset-otp
  -> console (development) or SMTP (production)
```

## Implemented endpoints

| Method | Public gateway path | Purpose |
| --- | --- | --- |
| POST | `/api/v1/auth/register` | Create an account and session |
| POST | `/api/v1/auth/login` | Create a user session |
| POST | `/api/v1/auth/admin/login` | Login only for roles in `ADMIN_ROLES` |
| POST | `/api/v1/auth/refresh` | Rotate a refresh token and issue a new session |
| POST | `/api/v1/auth/logout` | Revoke the supplied refresh token |
| GET | `/api/v1/auth/me` | Return the authenticated user |
| POST | `/api/v1/auth/forgot-password` | Create and deliver a password reset OTP |
| POST | `/api/v1/auth/reset-password` | Reset the password and revoke all sessions |
| GET | `/api/v1/auth/admin/users` | Paginated credential/account list for admins |
| PATCH | `/api/v1/auth/admin/users/:userId/status` | Lock, disable or reactivate an account |
| PATCH | `/api/v1/auth/admin/users/:userId/access` | Super admin assigns role and project scope |

`POST /internal/introspect` is internal-only. Protected services call it for every bearer
token, so account status and `tokenVersion` changes revoke existing access tokens immediately.

The notification route is internal-only. Gateway requests containing an `internal` path are rejected.

## Service folders

```text
services/auth-service/src/
  clients/       HTTP calls to other services
  controllers/   HTTP handlers
  middlewares/   Bearer-token authentication
  models/        Auth-owned MongoDB models
  services/      Token creation, rotation, and revocation
  utils/         Response sanitization
  validations/   Zod request schemas
  index.js       Service bootstrap
  routes.js      Route registration and manifest
```

## Required configuration

Set these values outside source code:

```env
MONGO_URI=mongodb://localhost:27018/auth_service?replicaSet=rs0
JWT_SECRET=use-a-random-secret-with-at-least-32-characters
INTERNAL_SERVICE_TOKEN=use-the-same-random-token-in-auth-and-notification
NOTIFICATION_SERVICE_URL=http://localhost:4104
```

Common project customization:

```env
DEFAULT_USER_ROLE=customer
ADMIN_ROLES=admin,super_admin
ACCESS_TOKEN_EXPIRES_IN=15m
REFRESH_TOKEN_EXPIRES_DAYS=30
OTP_EXPIRES_MINUTES=5
MAIL_PROVIDER=smtp
MAIL_APP_NAME=Your Project Name
```

Use `MAIL_PROVIDER=console` only in development. Production rejects console delivery and must provide SMTP values from `services/notification-service/.env.example`.

## Frontend connection

```ts
import { createApiClient, createAuthClient } from "@internal/api-client";
import { createBrowserTokenStore } from "@internal/web-auth";

const tokenStore = createBrowserTokenStore("access_token", window.localStorage);
const api = createApiClient({
  baseUrl: process.env.NEXT_PUBLIC_API_URL!,
  tokenStore,
});
export const auth = createAuthClient(api, tokenStore);
```

The frontend only needs its gateway URL:

```env
NEXT_PUBLIC_API_URL=http://localhost:4100
```

For `anti-scam` and `projectos`, keep `features.auth=true`. `my-app` currently has auth disabled; enable it only when that project needs user or admin login.

## Run and verify

```bash
docker compose up -d --build mongo notification-service auth-service api-gateway
npm run check
npm run smoke:auth
```

The smoke script verifies validation, registration, duplicate email, login, `/me`, user/admin `403`, refresh rotation, refresh replay `401`, logout revocation, forgot-password delivery, and blocking of internal notification routes.

## Bootstrap super admin

Do not expose a public bootstrap endpoint. Run the one-time CLI from inside the Auth container:

```bash
docker compose exec -e SUPER_ADMIN_EMAIL=admin@example.com \
  -e SUPER_ADMIN_PASSWORD='a-long-random-password' \
  -e SUPER_ADMIN_NAME='Platform Admin' \
  -e SUPER_ADMIN_PROJECT_IDS='my-app,anti-scam,projectos' \
  auth-service npm run bootstrap:super-admin
```

Running it again is idempotent: it preserves the existing password, refreshes role/project
scope and increments `tokenVersion` to revoke prior access tokens.

## Production gate

Use `docker-compose.prod.yml` with `.env.production`. It requires real JWT/internal/Mongo
secrets and removes direct internal-service ports. Deployment still owns HTTPS, backups,
SMTP and a shared rate-limit store when running more than one Auth replica.
