# Migration map from An Gia Green

Use this file as the checklist when moving code from the current monolith to the new microservices workspace.

## Shared packages

### `packages/backend-core`

Move or keep reusable equivalents of:

- `angiagreen_backend/middlewares/asyncHandler.js`
- `angiagreen_backend/middlewares/errorMiddleware.js`
- `angiagreen_backend/middlewares/requestContext.js`
- `angiagreen_backend/middlewares/validateRequest.js`
- `angiagreen_backend/middlewares/rateLimiters.js`
- `angiagreen_backend/utils/AppError.js`
- `angiagreen_backend/utils/query.js`
- `angiagreen_backend/utils/resourceIds.js`
- `angiagreen_backend/utils/runInTransaction.js`
- `angiagreen_backend/config/env.js`

### `packages/contracts`

Move and normalize types from:

- `angiagreen/interface`
- `angiagreen_admin/lib/api.ts`
- Backend Zod validations in `angiagreen_backend/validations`

Important fixes before reuse:

- Add `failed` and `returned` to frontend `OrderStatus`.
- Normalize `OrderItem` fields to backend fields: `productName`, `price`, `image`.
- Normalize review rating to `rating`.
- Normalize doctor schedule shape.
- Add refresh token response types.

### `packages/api-client`

Move and unify:

- `angiagreen/lib/apiClient`
- `angiagreen_admin/lib/api.ts`

Required improvement:

- One token/session strategy for customer and admin.
- Refresh token handling.
- Shared error shape.

### `packages/admin-kit`

Move and generalize:

- `angiagreen_admin/components/resource-manager.tsx`
- `angiagreen_admin/components/status-badge.tsx`
- `angiagreen_admin/components/admin-shell.tsx`

Required improvement:

- Remove An Gia Green hard-coded logo/text.
- Inject API client and navigation config.
- Keep theme configurable per project.

## Services

### `services/auth-service`

Source files:

- `angiagreen_backend/controllers/authController.js`
- `angiagreen_backend/routes/authRoutes.js`
- `angiagreen_backend/models/User.js`
- `angiagreen_backend/models/RefreshToken.js`
- `angiagreen_backend/models/PasswordResetRequest.js`
- `angiagreen_backend/utils/generateToken.js`
- `angiagreen_backend/utils/tokens.js`
- `angiagreen_backend/utils/toSafeUser.js`
- `angiagreen_backend/validations/authSchemas.js`

First extraction target because it is stable and reusable.

### `services/user-service`

Source files:

- `angiagreen_backend/modules/account/account.controller.js`
- `angiagreen_backend/modules/account/account.routes.js`
- `angiagreen_backend/controllers/userController.js`
- `angiagreen_backend/routes/userRoutes.js`
- `angiagreen_backend/models/User.js`
- `angiagreen_backend/validations/accountSchemas.js`
- `angiagreen_backend/validations/userSchemas.js`

Note:

- If Identity stays together in phase 1, this can remain inside `auth-service` until the second project needs account reuse.

### `services/rbac-audit-service`

Source files:

- `angiagreen_backend/controllers/rbacController.js`
- `angiagreen_backend/controllers/auditController.js`
- `angiagreen_backend/routes/rbacRoutes.js`
- `angiagreen_backend/routes/auditRoutes.js`
- `angiagreen_backend/models/Role.js`
- `angiagreen_backend/models/UserRole.js`
- `angiagreen_backend/models/RolePermission.js`
- `angiagreen_backend/models/AuditLog.js`
- `angiagreen_backend/middlewares/auditMiddleware.js`
- `angiagreen_backend/utils/audit.js`

Required improvement:

- Add `requirePermission(permissionKey)`.

### `services/notification-service`

Source files:

- `angiagreen_backend/controllers/notificationController.js`
- `angiagreen_backend/routes/notificationRoutes.js`
- `angiagreen_backend/models/Notification.js`
- `angiagreen_backend/utils/notifications.js`
- `angiagreen_backend/utils/mailer.js`

Required improvement:

- Adapter pattern for email, SMS, push and in-app notifications.

### `services/payment-service`

Source files:

- `angiagreen_backend/controllers/paymentController.js`
- `angiagreen_backend/routes/paymentRoutes.js`
- `angiagreen_backend/services/payment.service.js`
- `angiagreen_backend/utils/vnpay.js`
- `angiagreen_backend/validations/paymentSchemas.js`

Required improvement:

- Provider adapters: `vnpay`, `momo`, `zalopay`, `stripe`.
- Do not let order service call VNPay utility directly.

### `services/media-service`

Current project has no real upload service yet.

Use this service for:

- Upload file/image.
- Store media metadata.
- Return public URLs.
- Later switch local storage to cloud storage.

### `services/catalog-service`

Source files:

- `angiagreen_backend/controllers/productController.js`
- `angiagreen_backend/controllers/categoryController.js`
- `angiagreen_backend/controllers/reviewController.js`
- `angiagreen_backend/routes/productRoutes.js`
- `angiagreen_backend/routes/categoryRoutes.js`
- `angiagreen_backend/routes/reviewRoutes.js`
- `angiagreen_backend/models/Product.js`
- `angiagreen_backend/models/Category.js`
- `angiagreen_backend/models/Review.js`
- `angiagreen_backend/validations/productSchemas.js`
- `angiagreen_backend/validations/reviewSchemas.js`

Required improvement:

- Review purchase check should call `order-service` or consume an `OrderDelivered` event.

### `services/inventory-service`

Source files:

- `angiagreen_backend/controllers/inventoryController.js`
- `angiagreen_backend/routes/inventoryRoutes.js`
- `angiagreen_backend/services/inventory.service.js`
- `angiagreen_backend/models/Inventory.js`
- `angiagreen_backend/models/InventoryMovement.js`
- `angiagreen_backend/validations/inventorySchemas.js`

Required improvement:

- Expose stable internal APIs: check, reserve, release, commit.

### `services/order-service`

Source files:

- `angiagreen_backend/controllers/orderController.js`
- `angiagreen_backend/controllers/cartController.js`
- `angiagreen_backend/routes/orderRoutes.js`
- `angiagreen_backend/routes/cartRoutes.js`
- `angiagreen_backend/services/order.service.js`
- `angiagreen_backend/models/Order.js`
- `angiagreen_backend/models/OrderStatusHistory.js`
- `angiagreen_backend/models/CartItem.js`
- `angiagreen_backend/validations/orderSchemas.js`
- `angiagreen_backend/validations/cartSchemas.js`

Required improvement:

- Replace direct imports with service clients:
  - `catalogClient`
  - `inventoryClient`
  - `promotionClient`
  - `loyaltyClient`
  - `paymentClient`
  - `notificationClient`

### `services/promotion-service`

Source files:

- `angiagreen_backend/controllers/voucherController.js`
- `angiagreen_backend/routes/voucherRoutes.js`
- `angiagreen_backend/models/Voucher.js`
- `angiagreen_backend/validations/voucherSchemas.js`

Reason for separate service:

- Voucher rules should not be locked inside order logic.

### `services/loyalty-service`

Source files:

- `angiagreen_backend/controllers/membershipController.js`
- `angiagreen_backend/routes/membershipRoutes.js`
- `angiagreen_backend/services/membership.service.js`
- `angiagreen_backend/models/MembershipLevel.js`
- `angiagreen_backend/models/MembershipPackage.js`
- `angiagreen_backend/models/MembershipOrder.js`
- `angiagreen_backend/models/MembershipSubscription.js`
- `angiagreen_backend/models/PointTransaction.js`
- `angiagreen_backend/validations/membershipSchemas.js`

Required improvement:

- Make point and tier rules configurable.
- Remove hard-coded package id checks such as package id containing `gold`.

### `services/booking-service`

Source files:

- `angiagreen_backend/controllers/doctorController.js`
- `angiagreen_backend/controllers/doctorScheduleController.js`
- `angiagreen_backend/controllers/appointmentController.js`
- `angiagreen_backend/routes/doctorRoutes.js`
- `angiagreen_backend/routes/doctorScheduleRoutes.js`
- `angiagreen_backend/routes/appointmentRoutes.js`
- `angiagreen_backend/models/Doctor.js`
- `angiagreen_backend/models/DoctorSchedule.js`
- `angiagreen_backend/models/Appointment.js`
- `angiagreen_backend/models/AppointmentHistory.js`
- `angiagreen_backend/validations/appointmentSchemas.js`
- `angiagreen_backend/validations/doctorScheduleSchemas.js`

Reusable for:

- Clinic
- Spa
- Education booking
- Service appointment projects

### `services/content-service`

Source files:

- `angiagreen_backend/controllers/articleController.js`
- `angiagreen_backend/routes/articleRoutes.js`
- `angiagreen_backend/models/Article.js`
- `angiagreen_backend/modules/content/content.controller.js`
- `angiagreen_backend/modules/content/content.routes.js`
- `angiagreen_backend/modules/content/content.model.js`
- `angiagreen_backend/validations/contentListSchemas.js`

Required improvement:

- Add SEO fields.
- Keep draft/published workflow.
- Keep multilingual content configurable.
