# An Gia Green Microservices Workspace

This folder is the internal microservices workspace extracted from the current An Gia Green projects.

It is intentionally separate from:

- `D:\duancode\angiagreen_backend`
- `D:\duancode\angiagreen`
- `D:\duancode\angiagreen_admin`

That keeps the live project stable while the reusable services are prepared.

## What is inside

```text
microservices
  services
    api-gateway
    auth-service
    user-service
    rbac-audit-service
    notification-service
    payment-service
    media-service
    catalog-service
    inventory-service
    order-service
    promotion-service
    loyalty-service
    booking-service
    content-service
  packages
    backend-core
    contracts
    api-client
    admin-kit
    ui
    i18n
    web-auth
  docs
    MIGRATION_MAP.md
    SERVICE_PORTS.md
    NEXT_STEPS.md
```

## Recommended workflow

1. Keep An Gia Green running from the old apps while services are extracted.
2. Move shared backend utilities into `packages/backend-core`.
3. Move shared FE/BE types into `packages/contracts`.
4. Move one stable service first: `auth-service`.
5. Add contract tests before replacing the old route in `angiagreen_backend`.

## Run checks

```bash
npm run check
```

## Run a service

Install dependencies from this folder first:

```bash
npm install
```

Then run one service:

```bash
npm run start:auth
```

Each service exposes:

- `GET /health`
- `GET /`

`auth-service` now has functional v1 domain APIs. Other domain services remain scaffolds and are moved one by one.

Auth integration and configuration: `docs/AUTH_V1.md`.

## `src` vs `legacy-src`

Most services/packages have:

- `src`: clean scaffold for the new reusable service/package.
- `legacy-src`: copied source files from the current An Gia Green projects, kept as migration material.

Do not treat `legacy-src` as production-ready microservice code yet. Move code from `legacy-src` into `src` gradually, then update imports so each service only depends on shared packages or service clients.
