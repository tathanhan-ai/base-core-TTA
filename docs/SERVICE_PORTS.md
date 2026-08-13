# Service ports

| Service | Port | Purpose |
| --- | ---: | --- |
| api-gateway | 4100 | Frontend entrypoint and BFF layer |
| auth-service | 4101 | Register, login, admin login, refresh token, password reset |
| user-service | 4102 | Profile, address, favorite, account admin |
| rbac-audit-service | 4103 | Roles, permissions, audit logs |
| notification-service | 4104 | In-app notifications, email, OTP |
| payment-service | 4105 | VNPay and future payment providers |
| media-service | 4106 | Uploads and media URLs |
| settings-service | 4107 | Project settings, SEO, contact and feature flags |
| management-service | 4108 | Project registry, admin overview and read-only service health (loopback-only in development) |
| catalog-service | 4110 | Products, categories, reviews |
| inventory-service | 4111 | Stock, reservation, inventory movements |
| order-service | 4112 | Cart, orders, order status history |
| promotion-service | 4113 | Voucher and discount validation |
| loyalty-service | 4114 | Membership, subscriptions, points |
| booking-service | 4115 | Doctors, schedules, appointments |
| content-service | 4116 | Articles, policies, content pages |

Recommended local MongoDB port for this workspace: `27018`.
