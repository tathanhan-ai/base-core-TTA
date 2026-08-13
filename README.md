# Reusable Microservices Workspace

Workspace này tách từ hệ thống An Gia Green và đang được chuẩn hóa để dùng lại cho
`my-app`, `anti-scam`, `projectos` và các dự án mới.

## Trạng thái hiện tại

- Root package: `0.3.0`.
- Roadmap: `v1.0-core` đã sẵn sàng cho development/integration; bước tiếp theo là `v1.0-content`.

| Thành phần | Trạng thái | Có thể dùng ngay |
| --- | --- | --- |
| `api-gateway` | Functional trong môi trường development | Proxy `/api/v1/*` đến các service đang chạy |
| `auth-service` | Functional v1, lưu MongoDB | Auth, session, password reset, account status admin |
| `user-service` | Functional v1, lưu MongoDB | Profile, address, favorite, saved payment method |
| `rbac-audit-service` | Functional v1, lưu MongoDB | Role, permission assignment/check và audit log |
| `settings-service` | Functional v1, lưu MongoDB | Public settings, SEO, contact và feature flags theo project |
| `notification-service` | Partial | Gửi OTP reset password bằng console hoặc SMTP |
| `backend-core` | Functional | Express bootstrap, validation, errors, health/readiness, MongoDB |
| `contracts`, `api-client`, `web-auth` | Functional cho v1 core | Auth/User/RBAC/Settings clients, types và token store |
| Các domain service còn lại | Scaffold | Chỉ có health, manifest và `legacy-src`; chưa có nghiệp vụ hoàn chỉnh |

Không xem `GET /health`, manifest hoặc code trong `legacy-src` là bằng chứng một
service đã sẵn sàng production.

## Luồng đang chạy thật

```text
Frontend/mobile
  -> http://localhost:4100/api/v1/{auth,users,rbac,audit,settings}/*
  -> api-gateway
  -> auth/user/rbac-audit/settings service
  -> MongoDB riêng của từng service
  -> notification-service khi auth gửi OTP
```

Frontend chỉ gọi gateway. Không cấu hình frontend gọi trực tiếp port của từng service.

## Cấu trúc tài liệu

| Vị trí | Nội dung |
| --- | --- |
| [`services/README.md`](services/README.md) | Chạy, tạo, migrate và kế thừa một backend service |
| [`packages/README.md`](packages/README.md) | Dùng các package chung trong backend/frontend |
| [`projects/README.md`](projects/README.md) | Tạo profile dự án và kế thừa cấu hình |
| [`docs/AUTH_V1.md`](docs/AUTH_V1.md) | API, env và cách tích hợp auth v1 |
| [`docs/CROSS_PROJECT_REUSE_GUIDE.md`](docs/CROSS_PROJECT_REUSE_GUIDE.md) | Ma trận tái sử dụng giữa các loại dự án |
| [`docs/MIGRATION_MAP.md`](docs/MIGRATION_MAP.md) | Nguồn legacy và đích migrate |
| [`docs/DIRECTORY_VERSION_PLAN.md`](docs/DIRECTORY_VERSION_PLAN.md) | Cấu trúc thư mục và roadmap phiên bản |
| [`docs/V1_CORE_IMPLEMENTATION_REPORT.md`](docs/V1_CORE_IMPLEMENTATION_REPORT.md) | Những thay đổi và bằng chứng QA của v1 core |
| [`docs/PRODUCTION_HARDENING_REPORT.md`](docs/PRODUCTION_HARDENING_REPORT.md) | Sáu remediation bảo mật và bằng chứng production-stack QA |

## Yêu cầu môi trường

- Node.js 20 trở lên.
- npm 10 trở lên.
- Docker Desktop và Docker Compose nếu chạy theo cách khuyến nghị.

## Chạy nhanh

Tại thư mục gốc:

```powershell
npm install
npm run check
docker compose up -d --build mongo notification-service auth-service user-service rbac-audit-service settings-service api-gateway
docker compose ps
npm run smoke:auth
npm run smoke:core
```

Các địa chỉ chính:

```text
Gateway health:       http://localhost:4100/health
Gateway manifest:     http://localhost:4100/manifest
Auth readiness:       http://localhost:4101/ready
Notification ready:   http://localhost:4104/ready
MongoDB local:        mongodb://localhost:27018
```

## Global service dashboard

The management UI is platform-wide and does not require choosing a project:

```text
Dashboard overview:    http://localhost:3000/overview
All services:          http://localhost:3000/services
Service inventory API: GET http://localhost:4100/api/v1/management/services
```

`/services` displays every canonical microservice, including healthy, degraded,
unreachable, and unconfigured entries. Project profiles remain available for
project-scoped business APIs, but they do not filter the operational inventory.

Dừng container nhưng giữ dữ liệu MongoDB:

```powershell
docker compose down
```

## Chạy cấu hình production

```powershell
Copy-Item .env.production.example .env.production
# Điền secret ngẫu nhiên thật trong .env.production
docker compose --env-file .env.production -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

Production override bật MongoDB authentication, replica-set keyfile và không publish
Mongo/Auth/User/RBAC/Notification/Settings. Chỉ Gateway được mở ra host.

Tạo hoặc nâng cấp super admin bằng CLI chạy một lần:

```powershell
docker compose exec `
  -e SUPER_ADMIN_EMAIL=admin@example.com `
  -e SUPER_ADMIN_PASSWORD='a-long-random-password' `
  -e SUPER_ADMIN_NAME='Platform Admin' `
  -e SUPER_ADMIN_PROJECT_IDS='my-app,anti-scam,projectos' `
  auth-service npm run bootstrap:super-admin
```

## Kế thừa cho một dự án mới

### 1. Tạo profile dự án

Chọn profile gần nhất trong `projects`, sau đó copy và sửa tên:

```powershell
Copy-Item -Recurse projects/my-app projects/new-app
```

Sửa `projects/new-app/project.config.json`:

```json
{
  "schemaVersion": "1.0",
  "projectId": "new-app",
  "name": "New App",
  "type": "basic-site",
  "features": {
    "auth": true,
    "notification": true,
    "commerce": false,
    "booking": false
  },
  "domainServices": [],
  "adapters": {
    "storage": "local",
    "mail": "smtp",
    "payment": "none",
    "queue": "none"
  }
}
```

`project.config.json` hiện là profile khai báo và tài liệu hóa lựa chọn. Nó chưa tự
động sửa `docker-compose.yml` hoặc nạp env; chỉ chạy các service đã được bật và đã
có runtime phù hợp.

### 2. Cấu hình frontend chỉ gọi gateway

Next.js:

```env
NEXT_PUBLIC_API_URL=http://localhost:4100
```

Expo:

```env
EXPO_PUBLIC_API_URL=http://<IP_MAY_DEV>:4100
```

Thiết bị thật không dùng `localhost` để gọi máy phát triển.

### 3. Dùng client và token store chung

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

Nếu project nằm ngoài npm workspace này, publish package lên private registry hoặc
dùng đường dẫn Git/package tarball ổn định; không copy rải rác source của package vào app.

### 4. Kế thừa và ghi đè cài đặt

Thứ tự quyết định cấu hình runtime:

```text
Biến môi trường thật
  -> giá trị trong Docker Compose hoặc file .env của service
  -> giá trị mặc định trong source code
```

Quy tắc:

- Copy `.env.example` thành `.env`; không commit `.env`.
- Giữ secret, URL, SMTP password và production origin trong env.
- Docker Compose dùng mục `environment`; nó không tự đọc `.env` nằm trong từng service.
- `project.config.json` chọn feature/adapters; env cung cấp thông tin kết nối thật.
- Logic riêng của dự án nằm ở domain service riêng, không đưa vào `backend-core`.
- Thêm `projectId` vào `ALLOWED_PROJECT_IDS` của `settings-service` trước khi đọc/ghi settings.

Ví dụ:

```env
PROJECT_ID=my-app
ALLOWED_PROJECT_IDS=my-app,anti-scam,projectos
```

## Các lệnh thường dùng

| Lệnh | Mục đích |
| --- | --- |
| `npm install` | Cài toàn bộ npm workspaces |
| `npm run check` | Kiểm tra JavaScript và TypeScript packages |
| `npm run smoke:auth` | Kiểm tra auth end-to-end qua gateway |
| `npm run smoke:core` | Kiểm tra Auth/User/RBAC/Audit/Settings qua gateway |
| `npm run start:gateway` | Chạy gateway trực tiếp bằng Node |
| `npm run start:auth` | Chạy auth-service trực tiếp bằng Node |
| `docker compose logs -f auth-service` | Theo dõi log auth |

## `src` và `legacy-src`

- `src`: code được dùng khi service/package khởi động.
- `legacy-src`: code tham chiếu từ monolith để migrate dần.

Khi migrate, chuyển từng luồng hoàn chỉnh vào `src`, thay import model chéo bằng
HTTP client/contract, thêm kiểm tra rồi mới cho frontend dùng route mới.

## Production gate

Repo đã có production override với secret bắt buộc, MongoDB authentication + replica set,
port isolation, token introspection, project authorization và transaction cho RBAC/audit.
GitHub Actions dựng production stack sạch và chạy smoke test trên mỗi push/PR.

Hạ tầng triển khai thật vẫn phải cung cấp HTTPS/reverse proxy, backup ngoài máy chủ,
SMTP production, CORS đúng domain, monitoring và shared rate-limit store nếu chạy nhiều
Auth replica. Đây là deployment gate, không phải giá trị nên commit vào repo.

# base-core-TTA
