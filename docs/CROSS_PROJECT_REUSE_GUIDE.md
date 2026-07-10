# Cross-project microservices reuse guide

Mục tiêu của workspace này là làm nền chung cho nhiều website/app như
`my-app`, `anti-scam`, `projectos` hoặc các dự án mới, nhưng không biến core
thành một cục code ôm hết mọi domain.

Nguyên tắc:

- Cái nào dự án nào cũng cần thì đưa vào core/shared service.
- Cái nào chỉ một ngành cần thì để thành domain service riêng.
- App mới chỉ nên sửa `.env`, `project.config`, adapter, theme và contracts.
- Không để project mới sửa trực tiếp `backend-core`.

## Hiện trạng đã đối chiếu

Đã nhìn thấy:

- `D:\duancode\my-app`: Next app cơ bản, hiện chưa có backend domain rõ.
- `D:\uytinmang\anti-scam`: hệ thống lớn gồm backend, frontend, admin,
  extension, worker, Redis, Mongo, Traefik, S3, Socket.IO, Swagger, rate limit,
  audit, auth, notification, content, report/domain modules.
- `D:\test_java\my-app`: có tên giống `my-app`, chưa dùng làm nguồn chính.
- `projectos`: chưa thấy trong lần quét thư mục gần.

## Điểm chung nên bổ sung vào microservices

| Nhóm chung | Vì sao cần | Nên nằm ở đâu |
| --- | --- | --- |
| Auth/session | Web nào cũng cần login, token, refresh, logout | `auth-service`, `web-auth`, `api-client` |
| User/profile | Hồ sơ user, trạng thái, vai trò | `user-service` |
| RBAC/audit | Admin, nhân viên, phân quyền, log thao tác | `rbac-audit-service` |
| API Gateway | Một entrypoint cho frontend/app khác | `api-gateway` |
| Project config | Mỗi app bật/tắt tính năng khác nhau | `packages/platform-config` |
| Settings | Cấu hình runtime như logo, SEO, contact, feature flags | `settings-service` hoặc `content-service` |
| Content/CMS | Post, page, policy, notification banner | `content-service` |
| Media/upload | Avatar, ảnh bài viết, chứng cứ, logo, file | `media-service` |
| Notification | Email, OTP, in-app, push/realtime | `notification-service` |
| Security middleware | CORS, helmet, rate limit, sanitize, anti-bot cơ bản | `backend-core` |
| API docs | Swagger/OpenAPI cho app khác đấu nối | `backend-core` + từng service |
| Health/readiness | Docker/deploy cần kiểm tra sống/sẵn sàng | `backend-core` |
| Worker/jobs | Cron, crawler, sync, queue | `worker-service` hoặc `packages/backend-core/jobs` |
| Storage adapter | Local/S3/Cloudinary tùy project | `media-service` adapter |
| Mail adapter | SMTP/Gmail/SendGrid/SES | `notification-service` adapter |
| Payment adapter | VNPay/Stripe/MoMo/ZaloPay, nếu app cần tiền | `payment-service` adapter |
| Frontend SDK | App khác không tự nhớ endpoint | `packages/api-client` |
| Shared types | Type request/response chung | `packages/contracts` |
| Admin reusable UI | CRUD table/form/status badge | `packages/admin-kit` |
| i18n helper | `vi/en/zh`, text fallback | `packages/i18n` |

## Không nên đưa vào core

Những phần dưới đây là domain riêng, chỉ nên làm service/module riêng khi dự án
cần:

- `scammer`, `whitelist`, `check-web`, `share-campaign`: domain của anti-scam.
- `company`, `industry`, `province`, crawler mã số thuế: domain doanh nghiệp.
- `catalog`, `order`, `loyalty`, `booking`: reusable cho e-commerce/booking,
  nhưng không phải project nào cũng cần bật.
- Tích hợp bank/charity/donation: để adapter/module riêng, không nhét vào core.
- Extension-specific auth/sync: để `extension-service` nếu cần.

## Target architecture

```text
Frontend / Admin / Mobile / Extension
              |
              v
          API Gateway
              |
   +----------+----------+
   |          |          |
 auth      user      content
 rbac      media     notification
 settings  jobs      domain services

Shared packages:
  backend-core
  contracts
  api-client
  web-auth
  admin-kit
  i18n
  platform-config
```

## Những package/service cần bổ sung

### 1. `packages/platform-config`

Dùng để mô tả mỗi project.

Ví dụ:

```json
{
  "projectId": "anti-scam",
  "name": "Uy Tin Mang",
  "type": "anti-scam",
  "locales": ["vi", "en"],
  "features": {
    "auth": true,
    "rbac": true,
    "content": true,
    "media": true,
    "notification": true,
    "realtime": true,
    "jobs": true,
    "commerce": false,
    "booking": false
  },
  "security": {
    "rateLimit": true,
    "antiBot": true,
    "sanitize": true
  },
  "adapters": {
    "mail": "smtp",
    "storage": "s3",
    "payment": "none"
  }
}
```

### 2. `settings-service`

Nên thêm nếu muốn nhiều web cùng dùng:

- Site name.
- Logo/favicon.
- Contact info.
- SEO defaults.
- Social links.
- Feature flags.
- Public runtime config cho frontend.

Endpoint tối thiểu:

```text
GET /settings/public
GET /settings/admin
PUT /settings/admin
```

### 3. `worker-service`

Nên thêm vì `anti-scam` đang có nhiều worker/crawler/cron.

Endpoint tối thiểu:

```text
GET /jobs
POST /jobs/:name/run
GET /jobs/:name/status
```

Chỉ cần job lock đơn giản bằng Mongo trước. Redis/queue thêm khi cần realtime
hoặc throughput cao.

### 4. `search-service` hoặc search helper

Chưa cần Elasticsearch. Trước mắt chỉ cần chuẩn hóa:

- query pagination.
- sort.
- filter.
- text search bằng Mongo index.
- metadata endpoint.

Đặt helper trong `backend-core`, domain service tự dùng.

### 5. `extension-service`

Chỉ thêm nếu muốn tái dùng cho extension/mobile:

- Device registration.
- OTP flow.
- Push token.
- Sync events.
- Realtime room.

Nếu chỉ web thường thì bỏ qua.

## Service matrix cho từng loại project

| Project type | Bật service |
| --- | --- |
| Landing/basic site | gateway, content, media, settings |
| Admin dashboard | gateway, auth, user, rbac-audit, settings, admin-kit |
| Community/content | gateway, auth, user, content, media, notification |
| Anti-scam | gateway, auth, user, rbac-audit, content, media, notification, worker, extension, anti-scam domain |
| E-commerce | gateway, auth, user, catalog, inventory, promotion, order, payment, notification, loyalty |
| Booking | gateway, auth, user, booking, notification, payment optional |
| Company directory | gateway, content/settings, company domain, metadata, worker |

## Hướng dẫn đấu nối một project mới

### Bước 1: Chọn feature thật sự cần

Ví dụ app content/admin:

```json
{
  "features": {
    "auth": true,
    "rbac": true,
    "content": true,
    "media": true,
    "notification": false,
    "commerce": false
  }
}
```

Không bật service chỉ vì "sau này có thể cần".

### Bước 2: Chạy gateway và service cần thiết

Frontend chỉ gọi gateway:

```env
NEXT_PUBLIC_API_URL=http://localhost:4100
```

Gateway gọi service nội bộ:

```env
AUTH_SERVICE_URL=http://auth-service:4101
USER_SERVICE_URL=http://user-service:4102
CONTENT_SERVICE_URL=http://content-service:4116
MEDIA_SERVICE_URL=http://media-service:4106
```

### Bước 3: Dùng API client chung

Frontend không tự viết axios/fetch mỗi nơi.

```ts
import { createApiClient } from "@internal/api-client";
import { createBrowserTokenStore } from "@internal/web-auth";

export const api = createApiClient({
  baseUrl: process.env.NEXT_PUBLIC_API_URL!,
  tokenStore: createBrowserTokenStore("access_token", window.localStorage),
  onUnauthorized: () => {
    window.location.href = "/login";
  },
});
```

### Bước 4: Dùng contracts chung

Không đoán response bằng tay.

```ts
import type { SafeUser, PaginatedResponse } from "@internal/contracts";
```

Mỗi API public nên có request/response type trong `contracts`.

### Bước 5: Custom bằng config/adapters

Ví dụ đổi storage:

```env
STORAGE_PROVIDER=s3
S3_BUCKET=my-bucket
S3_REGION=ap-southeast-1
```

Ví dụ đổi mail:

```env
MAIL_PROVIDER=smtp
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
```

Không sửa code upload/email trong từng controller.

### Bước 6: Domain riêng thì tạo service riêng

Ví dụ anti-scam:

```text
services/anti-scam-service
  src/routes.js
  src/controllers
  src/models
  src/services
  src/validations
```

Gateway mount:

```text
/anti-scam/* -> anti-scam-service
```

Không đưa `scammer` vào `backend-core`.

## API tối thiểu cần chuẩn hóa

### Auth

```text
POST /auth/login
POST /auth/refresh
POST /auth/logout
GET /auth/me
```

### User

```text
GET /users/me
PUT /users/me
GET /users/admin
PATCH /users/admin/:id/status
```

### RBAC/Audit

```text
GET /rbac/roles
POST /rbac/roles
GET /audit
```

### Content

```text
GET /content/posts
GET /content/posts/:slug
POST /content/admin/posts
PUT /content/admin/posts/:id
DELETE /content/admin/posts/:id
```

### Media

```text
POST /media/uploads
DELETE /media/files/:id
```

### Settings

```text
GET /settings/public
PUT /settings/admin
```

### Jobs

```text
GET /jobs
POST /jobs/:name/run
```

## Thứ tự bổ sung vào workspace hiện tại

1. Sửa `npm install` để workspace chạy được.
2. Gateway proxy thật.
3. Mongo connect/readiness trong `backend-core`.
4. Migrate `auth-service`.
5. Migrate `user-service` + `rbac-audit-service`.
6. Thêm `settings-service`.
7. Migrate `content-service`.
8. Migrate `media-service` với local storage trước, S3 adapter sau.
9. Migrate `notification-service` với SMTP trước.
10. Thêm `worker-service` tối thiểu bằng Mongo job lock.
11. Mở rộng `api-client` thành domain client.
12. Bổ sung OpenAPI docs.

## Checklist khi một project mới muốn dùng nền này

- Có `project.config.json`.
- Có `.env` trỏ về gateway.
- Chỉ gọi API qua gateway.
- Dùng `@internal/api-client`.
- Dùng `@internal/contracts`.
- Chọn adapter storage/mail/payment bằng env.
- Domain riêng nằm trong service riêng.
- Không sửa `backend-core` nếu chỉ là logic domain.
- Có smoke test cho login, health, một endpoint chính.

## Definition of Done

Một project mới được xem là tận dụng microservices đúng cách khi:

1. Clone/copy template.
2. Sửa `.env`.
3. Sửa `project.config.json`.
4. Chạy Docker Compose.
5. Frontend gọi gateway.
6. Login được.
7. Upload hoặc content chạy được nếu bật.
8. Không phải copy controller/model từ project cũ sang frontend.
9. Không phải sửa core service để đổi branding/domain.

## Ghi chú cho `my-app`, `anti-scam`, `projectos`

- `my-app`: trước mắt chỉ cần gateway + content/settings/media, auth nếu có
  dashboard.
- `anti-scam`: nên dùng auth, rbac, audit, content, media, notification,
  worker, extension; domain scam/whitelist để riêng.
- `projectos`: chưa thấy source local, khi có đường dẫn thì đối chiếu vào
  service matrix này.

