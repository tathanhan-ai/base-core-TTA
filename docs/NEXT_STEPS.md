# Next steps

## Đã hoàn tất

- Workspace cài dependency và type-check được.
- Gateway proxy `/api/v1` và chặn public internal route.
- MongoDB connection, health và readiness dùng chung.
- Auth v1: session, reset password, admin account status.
- User v1: profile, address, favorite và saved payment method.
- RBAC/Audit v1: role, assignment, permission check và audit log.
- Settings v1: public project settings, SEO, contact và feature flags.
- Contracts, API clients và smoke test cho v1 core.
- Production Compose: secret bắt buộc, Mongo authentication/replica set và port isolation.
- Access-token revocation tức thời qua `tokenVersion` + internal introspection.
- RBAC mutation/audit transaction, Settings project scope, super-admin CLI và Core CI.

## Bước tiếp theo: v1.0-content

1. Hoàn thiện `media-service` với local storage trước và metadata MongoDB.
2. Hoàn thiện `content-service` cho posts/pages, draft/published và SEO.
3. Mở rộng `notification-service` với in-app notification và SMTP production.
4. Thêm contracts, API clients và smoke test cho ba flow trên.
5. Tích hợp một project thật qua gateway để làm UAT.

## Chưa nên ưu tiên

- Commerce (`catalog`, `inventory`, `order`, `promotion`, `payment`) chỉ làm khi có project cần.
- Booking chỉ làm khi có project booking.
- Worker/extension/realtime thuộc mốc `v1.1`.
- Multi-tenant sâu và event bus thuộc `v2.0` khi có nhu cầu thực tế.

## Deployment gate còn lại

- Nạp secret/SMTP credentials thật từ secret manager.
- Backup/restore drill và migration strategy trên hạ tầng thật.
- HTTPS ingress và production CORS theo domain thật.
- Shared rate-limit store khi chạy nhiều auth replica.
- Centralized logs/metrics/tracing và graceful shutdown.
- Staging UAT trước khi gọi là production-ready.
