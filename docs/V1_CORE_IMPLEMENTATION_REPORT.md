# V1 Core Implementation Report

Ngày thực hiện: 2026-07-11

## Phạm vi

Hoàn thiện mốc `v1.0-core` ở mức development-functional cho:

- Auth và quản lý trạng thái tài khoản.
- User profile.
- RBAC và audit.
- Project settings.
- Gateway, contracts và API clients tương ứng.

Root package hiện là `0.3.0`. Chưa gắn nhãn `1.0.0` vì nhóm
`v1.0-content` (content, media, notification đầy đủ) chưa hoàn tất.

## Ownership

| Service | Source of truth |
| --- | --- |
| `auth-service` | Email/password, account role/status, access/refresh token, password reset |
| `user-service` | Profile, address, favorite product id, saved payment method metadata |
| `rbac-audit-service` | Role, permission keys, user-role assignment và audit log |
| `settings-service` | Public settings theo `projectId`, SEO, contact và feature flags |

Không lưu password/card number/provider secret trong User hoặc Settings.

## Những thay đổi chính

### Shared core và gateway

- Thêm JWT authentication/role guard và internal-service guard vào `backend-core`.
- JWT chứa `id`, `email`, `name`, `role` để User tạo profile idempotent lần đầu.
- Gateway mount `/api/v1/users`, `/api/v1/rbac`, `/api/v1/audit`, `/api/v1/settings`.
- Gateway chuyển prefix RBAC/Audit riêng và chặn mọi public URL có segment `internal`.

### Auth

- Admin list account có pagination/search/status filter.
- Admin khóa, disable hoặc kích hoạt tài khoản.
- Không cho admin tự khóa chính mình.
- Khóa/disable sẽ revoke toàn bộ refresh token của account.

### User

- `GET/PUT /api/v1/users/me`.
- CRUD address.
- Add/remove favorite product id.
- Add/remove saved payment method metadata; chỉ nhận `last4`, không nhận card number.
- Admin list/get profile có pagination và search.

### RBAC/Audit

- CRUD role với `permissionKeys` nhúng trực tiếp.
- Gán role cho user và tính effective permissions.
- Current user đọc/check permission.
- Role mutation và assignment tự tạo audit log.
- Internal audit ingestion yêu cầu `INTERNAL_SERVICE_TOKEN`.
- Role key chỉ nhận slug an toàn; admin thường không thể tạo/chuyển `system` role.
- Audit của mutation là best-effort để không trả lỗi giả sau khi dữ liệu chính đã đổi.
- Khi xóa role, assignment liên quan được dọn trước khi xóa role.

### Settings

- `GET /api/v1/settings/public` không ghi database và chỉ nhận project đã provision.
- `PUT /api/v1/settings/admin` chỉ dành cho admin/super_admin.
- Project hợp lệ phải nằm trong `ALLOWED_PROJECT_IDS`; project lạ trả `404`.
- Payload chỉ cho public fields; secret/provider credential bị từ chối.
- Nested SEO/contact updates không xóa các field còn lại.

### Shared clients/contracts

- Thêm types cho UserProfile, RBAC, AuditLog và ProjectSettings.
- Thêm `createUserClient`, `createRbacClient`, `createSettingsClient`.
- Mở rộng auth client cho admin account status.

## API evidence

Các lệnh đã chạy:

```powershell
npm install
npm run check
docker compose config --quiet
docker compose up -d --build mongo notification-service auth-service user-service rbac-audit-service settings-service api-gateway
npm run smoke:core
npm run smoke:auth
```

Kết quả:

- `npm run check`: 156 JavaScript files và TypeScript packages PASS.
- `npm audit`: 0 vulnerability được npm báo.
- Gateway/Auth/User/RBAC/Settings readiness: HTTP 200, Mongo `connected`.
- `smoke:core`: PASS.
- `smoke:auth`: PASS sau thay đổi.
- Customer gọi admin Settings/RBAC: `403`.
- Admin tự khóa: `409`.
- Tài khoản bị khóa đăng nhập: `403`.
- Settings nhận field `smtpPassword`: `400`.
- Internal audit thiếu token: `401`; token đúng tạo record thành công.
- Public/admin Settings với project chưa provision: `404`.
- Admin thường tạo system role: `403`; role key chứa `/`: `400`.

## Persistence evidence

Sau khi restart `auth-service`, `user-service`, `rbac-audit-service` và
`settings-service`, hệ thống đọc lại được:

```json
{
  "profileName": "Core Admin Updated",
  "addressCount": 1,
  "settingsSiteName": "Core Smoke",
  "hasReviewPermission": true,
  "auditCount": 2,
  "lockedLoginStatus": 403
}
```

MongoDB xác nhận có dữ liệu trong các database auth, user, RBAC/audit và settings.

## Readiness verdict

`v1.0-core`: READY cho development/integration.

Compose chỉ publish User/RBAC/Settings trên loopback và cho phép nạp JWT/internal
secret từ environment. Giá trị fallback chỉ phục vụ local development.

Hardening ngày 2026-07-17 đã bổ sung production Compose với Mongo authentication/replica
set, secret bắt buộc, port isolation, token-version/introspection, Settings project scope,
RBAC/audit transaction, super-admin CLI và GitHub Core CI. Xem
[`PRODUCTION_HARDENING_REPORT.md`](PRODUCTION_HARDENING_REPORT.md).

Production deployment thực tế vẫn cần HTTPS, backup/restore, SMTP, monitoring, CORS theo
domain thật, shared rate-limit store khi chạy nhiều Auth replica và staging UAT.

## Bước tiếp theo

Thực hiện `v1.0-content`: media local upload + metadata, content posts/pages và
notification in-app/SMTP production; sau đó mới đánh giá bump root package lên `1.0.0`.
