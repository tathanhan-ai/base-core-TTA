# Directory and version plan

Tài liệu này chia workspace theo thư mục, chức năng và phiên bản để nhiều dự
án như `my-app`, `anti-scam`, `projectos` dùng lại cùng một nền microservices.

## Version roadmap

| Version | Trạng thái | Mục tiêu |
| --- | --- | --- |
| `v0.1` | Hoàn tất | Scaffold service, `/health`, `/manifest`, legacy source để migrate |
| `v0.2` | Phiên bản package hiện tại | Workspace, gateway proxy, Mongo, project config và v1 core development |
| `v1.0` | Đang thực hiện | Core đã hoàn tất; còn content, media và notification đầy đủ |
| `v1.1` | App extension | Worker/jobs, extension/mobile sync, realtime notification |
| `v2.0` | Breaking changes | Multi-tenant sâu, event bus/queue chuẩn, breaking API contracts |

Không tạo `v2` nếu chưa có breaking change thật.

## Target root structure

```text
microservices/
  services/
  packages/
  projects/
  templates/
  infra/
  docs/
  scripts/
```

| Thư mục | Chức năng | Version áp dụng |
| --- | --- | --- |
| `services` | Các backend service chạy độc lập | `v0.1+` |
| `packages` | Code dùng chung cho backend/frontend | `v0.1+` |
| `projects` | Config riêng cho từng dự án dùng nền này | thêm ở `v0.2` |
| `templates` | Mẫu khởi tạo app mới | thêm ở `v1.0` |
| `infra` | Docker, Traefik, deploy config dùng chung | thêm ở `v0.2` |
| `docs` | Hướng dẫn vận hành/tích hợp | `v0.1+` |
| `scripts` | Check, create project, migrate helper | `v0.1+` |

## `services`

### Core services

Các service này nên là nền chung cho mọi dự án có backend nghiêm túc.

| Service | Chức năng | Bắt đầu | Dự án dùng |
| --- | --- | --- | --- |
| `api-gateway` | Entry point, proxy, auth guard, route versioning | `v0.2` | tất cả |
| `auth-service` | Login, register, refresh token, logout, password reset | `v1.0` | `my-app`, `anti-scam`, `projectos` |
| `user-service` | Profile, account status, user admin | `v1.0` | tất cả app có user |
| `rbac-audit-service` | Role, permission, audit log | `v1.0` | admin, anti-scam, projectos |
| `settings-service` | Site config, logo, SEO, contact, feature flags | `v1.0` | tất cả |
| `content-service` | Posts, pages, policies, CMS content | `v1.0` | my-app, anti-scam |
| `media-service` | Upload, file metadata, local/S3 storage | `v1.0` | tất cả app có file |
| `notification-service` | Email, OTP, in-app, push/realtime adapter | `v1.0` | anti-scam, admin apps |

### Optional platform services

| Service | Chức năng | Bắt đầu | Khi nào bật |
| --- | --- | --- | --- |
| `worker-service` | Cron, crawler, sync jobs, job lock | `v1.1` | anti-scam, company directory |
| `extension-service` | Device, extension auth, sync, push token | `v1.1` | anti-scam/extension |
| `search-service` | Search API chung nếu Mongo text search không đủ | `v2.0` | khi nhiều domain cần search mạnh |

### Domain services

Các service này không phải core. Chỉ bật theo loại dự án.

| Service | Chức năng | Dùng cho |
| --- | --- | --- |
| `catalog-service` | Product, category, review | e-commerce |
| `inventory-service` | Stock, reserve, release, movement | e-commerce |
| `order-service` | Cart, order, status history | e-commerce |
| `promotion-service` | Voucher, discount rule | e-commerce |
| `payment-service` | VNPay/Stripe/MoMo adapter | e-commerce, booking, paid services |
| `loyalty-service` | Membership, points, tier | e-commerce/loyalty |
| `booking-service` | Doctor/schedule/appointment | booking app |
| `anti-scam-service` | Scammer, whitelist, report, check-web | anti-scam |
| `company-directory-service` | Company, tax code, industry, province | company directory |

## Standard service folder

Mỗi service chạy thật nên theo khung này:

```text
services/<name>-service/
  src/
    index.js
    routes.js
    manifest.js
    models/
    controllers/
    services/
    validations/
    clients/
    adapters/
  migrations/
  openapi/
  package.json
  .env.example
```

| Thư mục/file | Chức năng |
| --- | --- |
| `src/index.js` | Bootstrap service |
| `src/routes.js` | Mount route chính |
| `src/manifest.js` | Service name, owns, endpoints, dependencies |
| `src/models` | Model service sở hữu |
| `src/controllers` | HTTP handler mỏng |
| `src/services` | Business logic nội bộ |
| `src/validations` | Zod/Joi schema |
| `src/clients` | HTTP client gọi service khác |
| `src/adapters` | Provider thay được: mail, payment, storage |
| `migrations` | Migration/seed riêng service |
| `openapi` | OpenAPI spec của service |
| `.env.example` | Env tối thiểu để service chạy |

Rule: service không import model của service khác.

## `packages`

| Package | Chức năng | Version |
| --- | --- | --- |
| `backend-core` | Express app, errors, request id, CORS, security, DB connect, health/ready | `v0.2+` |
| `contracts` | Type request/response dùng chung | `v1.0+` |
| `api-client` | Frontend SDK gọi gateway | `v1.0+` |
| `web-auth` | Token store, auth session helper | `v1.0+` |
| `admin-kit` | CRUD manager, status badge, admin shell | `v1.0+` |
| `ui` | UI primitives nếu muốn chia sẻ | `v1.0+` |
| `i18n` | Language helpers, text fallback | `v1.0+` |
| `platform-config` | Đọc/validate `project.config.json` | `v0.2+` |

### `packages/backend-core`

Nên chia:

```text
packages/backend-core/src/
  app.js
  db.js
  env.js
  errors.js
  health.js
  pagination.js
  security.js
  validation.js
```

Chưa cần framework plugin phức tạp.

### `packages/contracts`

Đặt theo domain:

```text
packages/contracts/src/
  v1/
    common.ts
    auth.ts
    user.ts
    rbac.ts
    content.ts
    media.ts
    notification.ts
    settings.ts
    index.ts
```

Chỉ thêm `v2` khi response/request đổi không tương thích.

### `packages/api-client`

Đặt theo domain client:

```text
packages/api-client/src/
  v1/
    create-client.ts
    auth.client.ts
    user.client.ts
    content.client.ts
    media.client.ts
    settings.client.ts
    index.ts
```

Frontend chỉ dùng client này, không tự viết endpoint rải rác.

## `projects`

Thư mục này chứa config của từng dự án dùng nền chung.

```text
projects/
  my-app/
    project.config.json
    .env.example
  anti-scam/
    project.config.json
    .env.example
  projectos/
    project.config.json
    .env.example
```

### `projects/my-app`

Phù hợp bản nhẹ:

```json
{
  "schemaVersion": "1.0",
  "projectId": "my-app",
  "type": "basic-site",
  "features": {
    "auth": false,
    "rbac": false,
    "settings": true,
    "content": true,
    "media": true,
    "notification": false,
    "jobs": false
  }
}
```

Nếu có admin thì bật `auth` và `rbac`.

### `projects/anti-scam`

Phù hợp bản nhiều module:

```json
{
  "schemaVersion": "1.0",
  "projectId": "anti-scam",
  "type": "anti-scam",
  "features": {
    "auth": true,
    "rbac": true,
    "audit": true,
    "settings": true,
    "content": true,
    "media": true,
    "notification": true,
    "jobs": true,
    "extension": true,
    "realtime": true
  },
  "domainServices": ["anti-scam-service"],
  "adapters": {
    "storage": "s3",
    "mail": "smtp",
    "queue": "redis"
  }
}
```

### `projects/projectos`

Chưa có source để đối chiếu, nên dùng profile admin/project mặc định:

```json
{
  "schemaVersion": "1.0",
  "projectId": "projectos",
  "type": "admin-dashboard",
  "features": {
    "auth": true,
    "rbac": true,
    "audit": true,
    "settings": true,
    "content": false,
    "media": true,
    "notification": true,
    "jobs": false
  },
  "domainServices": ["projectos-service"]
}
```

## `templates`

```text
templates/
  basic-site/
  admin-dashboard/
  anti-scam/
  ecommerce/
  booking/
  company-directory/
```

| Template | Service mặc định |
| --- | --- |
| `basic-site` | gateway, settings, content, media |
| `admin-dashboard` | gateway, auth, user, rbac-audit, settings, media |
| `anti-scam` | core + worker + extension + anti-scam-service |
| `ecommerce` | core + catalog + inventory + order + payment |
| `booking` | core + booking + notification + payment optional |
| `company-directory` | gateway + settings + worker + company-directory-service |

## `infra`

```text
infra/
  docker/
    docker-compose.base.yml
    docker-compose.dev.yml
    docker-compose.prod.yml
  traefik/
    traefik.yml
```

Hiện tại `docker-compose.yml` đang ở root. Có thể giữ ở root trong `v0.2`;
chỉ tách vào `infra` khi compose bắt đầu dài và nhiều môi trường.

## API versioning

Gateway nên expose:

```text
/api/v1/auth/*
/api/v1/users/*
/api/v1/settings/*
/api/v1/content/*
/api/v1/media/*
/api/v1/notifications/*
/api/v1/<domain>/*
```

Service nội bộ có thể giữ route ngắn:

```text
/login
/me
/posts
```

Gateway chịu trách nhiệm prefix version.

## Package versioning

| Loại | Cách version |
| --- | --- |
| Root platform | `package.json` version: `0.1.0`, `0.2.0`, `0.3.0`, `1.0.0` |
| Service API | URL prefix `/api/v1` |
| Contracts | `packages/contracts/src/v1` |
| API client | `packages/api-client/src/v1` |
| Project config | `schemaVersion` trong `project.config.json` |
| Database | `services/<service>/migrations` |

## Current-to-target mapping

| Hiện tại | Giữ nguyên | Cần bổ sung |
| --- | --- | --- |
| `services/api-gateway` | Functional development | Bổ sung production ingress/observability |
| `services/auth-service` | Functional v1 | Bổ sung production secret/rate-limit store |
| `services/user-service` | Functional v1 | Kết nối media khi upload avatar chạy thật |
| `services/rbac-audit-service` | Functional v1 | Bổ sung retention/export audit khi có nhu cầu |
| `services/settings-service` | Functional v1 | Bổ sung deployment config generator khi cần |
| `services/content-service` | Có legacy source | Posts/pages API |
| `services/media-service` | Chưa có legacy | Upload local/S3 |
| `packages/backend-core` | Functional v0.2 | Production telemetry/graceful shutdown |
| `packages/contracts` | Core contracts | Mở rộng theo content/media/notification |
| `packages/api-client` | Core domain clients | Mở rộng theo content/media/notification |
| `packages/ui` | Placeholder | Chỉ bổ sung khi app thứ hai cần thật |

## Build order

1. `v0.2`: hoàn tất install, DB connect, gateway proxy, project config.
2. `v1.0-core`: hoàn tất auth, user, rbac-audit, settings ở development.
3. `v1.0-content`: bước tiếp theo gồm content, media, notification đầy đủ.
4. `v1.1-anti-scam`: worker, extension, anti-scam-service.
5. `v1.1-commerce`: catalog, inventory, order, payment nếu cần.

## Done criteria

Một thư mục/service được xem là sẵn sàng dùng lại khi có:

- `src` chạy thật, không chỉ `legacy-src`.
- `.env.example`.
- `/health` và `/ready`.
- Manifest đúng.
- OpenAPI hoặc docs endpoint.
- Contract type trong `packages/contracts/src/v1`.
- API client trong `packages/api-client/src/v1`.
- Smoke check tối thiểu.
