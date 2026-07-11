# Services Guide

Thư mục này chứa các backend service chạy độc lập. Mỗi service có port, env, database
và quyền sở hữu dữ liệu riêng; frontend chỉ truy cập chúng qua `api-gateway`.

## Trạng thái service

| Service | Port | Trạng thái hiện tại | Dữ liệu/chức năng sở hữu |
| --- | ---: | --- | --- |
| `api-gateway` | 4100 | Functional development | Proxy `/api/v1/*`, request id, chặn route internal |
| `auth-service` | 4101 | Functional v1 | Credential, JWT, refresh token, password reset, account status |
| `user-service` | 4102 | Functional v1 | Profile, address, favorite, saved payment method |
| `rbac-audit-service` | 4103 | Functional v1 | Role, permission assignment/check và audit log |
| `notification-service` | 4104 | Partial | OTP reset password; in-app notification chưa migrate |
| `payment-service` | 4105 | Scaffold | Payment provider dự kiến |
| `media-service` | 4106 | Scaffold | Upload và metadata dự kiến |
| `settings-service` | 4107 | Functional v1 | Settings, SEO, contact và feature flags theo project |
| `catalog-service` | 4110 | Scaffold | Product, category, review dự kiến |
| `inventory-service` | 4111 | Scaffold | Stock và reservation dự kiến |
| `order-service` | 4112 | Scaffold | Cart và order dự kiến |
| `promotion-service` | 4113 | Scaffold | Voucher dự kiến |
| `loyalty-service` | 4114 | Scaffold | Membership và point dự kiến |
| `booking-service` | 4115 | Scaffold | Doctor, schedule, appointment dự kiến |
| `content-service` | 4116 | Scaffold | Article và CMS content dự kiến |

`Scaffold` nghĩa là service có thể boot và trả health/manifest, nhưng chưa có API
nghiệp vụ đủ để tích hợp vào ứng dụng.

## Chạy service

### Docker, cách khuyến nghị

Chạy auth stack đã được kiểm chứng:

```powershell
docker compose up -d --build mongo notification-service auth-service user-service rbac-audit-service settings-service api-gateway
npm run smoke:auth
npm run smoke:core
```

Chạy toàn bộ scaffold để kiểm tra boot:

```powershell
docker compose up -d --build
```

Lệnh trên không biến các scaffold thành service nghiệp vụ hoàn chỉnh.

### Chạy trực tiếp bằng Node

MongoDB và các dependency nội bộ phải chạy trước. Tạo env cục bộ:

```powershell
Copy-Item services/auth-service/.env.example services/auth-service/.env
Copy-Item services/notification-service/.env.example services/notification-service/.env
Copy-Item services/api-gateway/.env.example services/api-gateway/.env
```

Sau đó mở terminal riêng cho từng tiến trình:

```powershell
npm run start:notification
npm run start:auth
npm run start:gateway
```

## Cách service kế thừa cấu hình

Mỗi service nhận cấu hình theo thứ tự:

1. Biến môi trường của process/container.
2. File `.env` trong service khi chạy trực tiếp bằng Node và `dotenv`.
3. Giá trị mặc định trong `backend-core` hoặc source service.

Khi chạy Docker, `docker-compose.yml` truyền env trực tiếp. File
`services/<name>/.env` không tự được inject vào container.

Ví dụ auth:

```env
PORT=4101
MONGO_URI=mongodb://localhost:27018/auth_service
JWT_SECRET=replace-with-at-least-32-random-characters
ACCESS_TOKEN_EXPIRES_IN=15m
REFRESH_TOKEN_EXPIRES_DAYS=30
DEFAULT_USER_ROLE=customer
ADMIN_ROLES=admin,super_admin
NOTIFICATION_SERVICE_URL=http://localhost:4104
INTERNAL_SERVICE_TOKEN=use-the-same-value-in-notification-service
```

Chỉ giữ giá trị mẫu trong `.env.example`; không commit secret thật.

## Cấu trúc một service

Service đã migrate nên dùng cấu trúc tối thiểu sau:

```text
services/<name>-service/
  src/
    index.js          bootstrap bằng backend-core
    routes.js         route và manifest
    controllers/      HTTP handler
    services/         nghiệp vụ nội bộ
    models/           model do service sở hữu
    validations/      schema tại trust boundary
    clients/          gọi service khác
    adapters/         SMTP, storage, payment provider
  legacy-src/         chỉ để đối chiếu trong thời gian migrate
  package.json
  .env.example
```

Không tạo thư mục rỗng nếu service chưa cần chức năng tương ứng.

## Thêm hoặc migrate một service

1. Xác định dữ liệu và nghiệp vụ service sở hữu.
2. Chuyển một flow end-to-end từ `legacy-src` vào `src`.
3. Dùng `@internal/backend-core` cho app, validation, errors và Mongo readiness.
4. Không import model từ service khác; gọi qua client HTTP hoặc event khi thật sự cần.
5. Thêm env vào `.env.example` và `docker-compose.yml`.
6. Thêm URL nội bộ vào `api-gateway` và prefix public `/api/v1/<domain>`.
7. Thêm request/response type vào `@internal/contracts`.
8. Thêm domain client vào `@internal/api-client` nếu frontend cần gọi.
9. Viết ít nhất một smoke/test cho success và failure path chính.
10. Chỉ đổi trạng thái khỏi `Scaffold` sau khi route, persistence và response đã được kiểm chứng.

## Quy tắc kết nối service

```text
Caller
  -> gateway public route
  -> service route + validation
  -> controller/service
  -> database hoặc side effect
  -> response contract
  -> client state
```

- Route `/internal/*` chỉ dành cho service-to-service và phải xác thực bằng secret nội bộ.
- Gateway chặn public URL chứa segment `internal`.
- Gateway URL dùng hostname Docker, ví dụ `http://auth-service:4101`.
- Chạy trực tiếp dùng `localhost`, ví dụ `http://localhost:4101`.
- Timeout, lỗi upstream và request id phải được giữ trên đường gọi.

## Definition of Done cho một service

- Dependency cài được và service boot được.
- `/health` và `/ready` phản ánh đúng dependency.
- Route nghiệp vụ có validation và error contract.
- Dữ liệu lưu và đọc lại được sau restart.
- Không còn import model chéo từ monolith/service khác.
- Có env example, manifest và hướng dẫn gọi.
- Có smoke/test cho flow chính.
- Gateway và client chung gọi đúng API version.
