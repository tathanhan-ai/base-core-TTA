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

## Production gate còn lại

- Thay placeholder JWT/internal token và SMTP credentials.
- MongoDB authentication, backup và migration strategy.
- HTTPS ingress; không expose trực tiếp port service nội bộ.
- Shared rate-limit store khi chạy nhiều auth replica.
- Centralized logs/metrics/tracing và graceful shutdown.
- Staging UAT trước khi gọi là production-ready.
