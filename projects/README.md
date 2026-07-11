# Project Profiles Guide

Mỗi thư mục con trong `projects` mô tả một ứng dụng kế thừa nền microservices này.
Profile giúp thống nhất feature, adapter và domain service cần dùng giữa development,
documentation và deployment.

## Profile hiện có

| Project | Type | Feature chính | Ghi chú runtime |
| --- | --- | --- | --- |
| `my-app` | `basic-site` | settings, content, media | Settings đã functional; content/media vẫn scaffold; auth đang tắt |
| `anti-scam` | `anti-scam` | auth, RBAC, audit, content, media, notification, jobs, extension | Auth/User/RBAC/Audit/Settings chạy thật; các domain/extension còn thiếu |
| `projectos` | `admin-dashboard` | auth, RBAC, audit, media, notification | Auth/User/RBAC/Audit/Settings chạy thật; media/in-app notification còn thiếu |

Feature bật trong JSON thể hiện nhu cầu của dự án, không có nghĩa service tương ứng đã
được triển khai hoàn chỉnh.

## Cấu trúc profile

```text
projects/<project-id>/
  project.config.json   feature, adapter và domain service
  .env.example          URL/config mẫu phía ứng dụng
```

Schema hiện tại:

```json
{
  "schemaVersion": "1.0",
  "projectId": "new-app",
  "name": "New App",
  "type": "admin-dashboard",
  "locales": ["vi", "en"],
  "features": {
    "auth": true,
    "rbac": true,
    "audit": true,
    "settings": false,
    "content": false,
    "media": true,
    "notification": true,
    "jobs": false,
    "extension": false,
    "realtime": false,
    "commerce": false,
    "booking": false
  },
  "domainServices": ["new-app-service"],
  "adapters": {
    "storage": "local",
    "mail": "smtp",
    "payment": "none",
    "queue": "none"
  }
}
```

## Tạo profile mới

### 1. Copy profile gần nhất

```powershell
Copy-Item -Recurse projects/projectos projects/new-app
```

Sửa `projectId`, `name`, `type`, feature và adapter. Không bật feature chỉ vì có thể
cần trong tương lai.

### 2. Đối chiếu feature với runtime

| Feature | Thành phần dự kiến | Trạng thái hiện tại |
| --- | --- | --- |
| `auth` | gateway + auth + MongoDB | Functional development |
| `notification` | notification-service | Partial, chỉ OTP email |
| `rbac`, `audit` | rbac-audit-service | Functional development |
| `content` | content-service | Scaffold |
| `media` | media-service | Scaffold |
| `commerce` | catalog, inventory, order, promotion, payment | Scaffold |
| `booking` | booking-service | Scaffold |
| `settings` | settings-service | Functional development |
| `jobs` | worker-service | Chưa tạo |
| `extension` | extension-service | Chưa tạo |
| `realtime` | notification/realtime adapter | Chưa tạo |

Chỉ đưa service vào deployment khi trạng thái runtime đáp ứng flow mà ứng dụng cần.

### 3. Cấu hình URL phía ứng dụng

Web:

```env
NEXT_PUBLIC_API_URL=http://localhost:4100
```

Expo hoặc thiết bị thật:

```env
EXPO_PUBLIC_API_URL=http://192.168.1.10:4100
```

Production:

```env
NEXT_PUBLIC_API_URL=https://api.example.com
```

Không lưu URL LAN/ngrok hoặc secret production trực tiếp trong source feature.

### 4. Chọn adapter

`adapters` trong JSON ghi lại lựa chọn. Cấu hình kết nối thật vẫn đi qua env:

```env
MAIL_PROVIDER=smtp
MAIL_APP_NAME=New App
EMAIL_HOST=smtp.example.com
EMAIL_PORT=465
EMAIL_SECURE=true
EMAIL_USER=service@example.com
EMAIL_PASSWORD=do-not-commit-this-value
```

Tương tự, S3/payment/queue credentials phải nằm trong secret manager hoặc env của
môi trường deploy.

### 5. Chạy service tối thiểu

Project chỉ cần auth:

```powershell
docker compose up -d --build mongo notification-service auth-service user-service rbac-audit-service settings-service api-gateway
npm run smoke:auth
npm run smoke:core
```

Không cần chạy catalog/order/booking nếu project không bật các domain đó.

## Cơ chế kế thừa hiện tại

```text
projects/<id>/project.config.json
  -> nhóm phát triển chọn service/package cần dùng
  -> .env của app trỏ về gateway
  -> env/Compose cấu hình từng service
  -> package chung cung cấp client, token store và contract
```

Đây là cơ chế có chủ đích nhưng còn thủ công. Hiện chưa có script đọc profile để sinh
Compose hoặc kiểm tra service matrix tự động; không giả định việc sửa JSON sẽ tự thay
đổi runtime.

## Khi cần domain riêng

Ví dụ `anti-scam` cần `anti-scam-service`, `projectos` cần `projectos-service`:

- Đặt model, route và nghiệp vụ riêng trong service domain.
- Dùng auth user id/JWT làm identity; không copy auth model sang domain service.
- Gateway mount `/api/v1/<domain>`.
- Thêm type vào contracts và client vào api-client.
- Không đưa logic scam/project management vào `backend-core`.

## Checklist tích hợp

- Có `project.config.json` và `.env.example`.
- Feature bật khớp với service thực sự được deploy.
- Frontend/mobile chỉ gọi gateway.
- Secret không nằm trong Git.
- Dùng `@internal/contracts`, `@internal/api-client` và token store chung khi phù hợp.
- Domain riêng có service và database ownership rõ ràng.
- Có health/readiness và smoke cho flow chính.
- Đã thử persistence sau restart trước khi gọi là functional.
