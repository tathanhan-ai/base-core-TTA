# Production Hardening Report

Ngày thực hiện: 2026-07-17

## Phạm vi

Khắc phục sáu finding của `v1.0-core`: production Compose, access-token revocation,
RBAC/audit atomicity, Settings tenant authorization, GitHub CI và super-admin bootstrap.

## Thay đổi

1. `docker-compose.prod.yml` yêu cầu Mongo/JWT/internal/keyfile secrets, bật MongoDB
   authentication + replica set và chỉ publish API Gateway.
2. Access JWT có `tokenVersion` và `projectIds`. User/RBAC/Settings gọi Auth internal
   introspection; khóa account, reset password hoặc bootstrap lại sẽ revoke token cũ ngay.
3. Role create/update/delete và user-role assignment ghi audit trong cùng Mongo transaction.
4. Settings admin route yêu cầu `projectId` có trong claim `projectIds`, kể cả super admin.
5. Super admin cấp role/project scope qua `/admin/users/:userId/access`; CLI bootstrap tạo
   hoặc nâng cấp super admin idempotent và không có public bootstrap endpoint.
6. `.github/workflows/core-ci.yml` dựng production stack sạch và chạy check/audit/smoke.

## Security invariants đã kiểm chứng

- Production không publish MongoDB hoặc bất kỳ internal domain service nào.
- Production thiếu một secret bắt buộc sẽ không render được Compose config.
- Token phát trước khi đổi `tokenVersion` trả `401`; token của account bị khóa trả `403`.
- Admin không thuộc project trả `403` khi cập nhật Settings.
- RBAC mutation thành công luôn có audit log trong cùng transaction.
- MongoDB production dùng username/password và replica-set keyfile.

## Lệnh QA

```powershell
npm run check
npm audit --omit=dev
docker compose config --quiet
docker compose -f docker-compose.yml -f docker-compose.prod.yml config --quiet
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build --wait
npm run smoke:core
npm run smoke:auth
```

## Kết quả

- Development replica-set upgrade giữ nguyên volume và core smoke PASS.
- Production stack được dựng từ volume sạch; toàn bộ container healthy.
- `smoke:core` PASS gồm immediate revocation, project isolation, RBAC và audit.
- `smoke:auth` PASS.
- JavaScript/TypeScript check PASS và npm báo 0 vulnerability.

## Giới hạn ngoài repo

Repo hardening đã hoàn tất. Production deployment vẫn phải cung cấp HTTPS, backup/restore,
SMTP, monitoring, production CORS và shared rate-limit store nếu Auth chạy nhiều replica.
Các giá trị thật phải nằm trong secret manager hoặc environment, không commit vào Git.
