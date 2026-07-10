# Next steps

## Phase 1 - Prepare shared foundation

1. Install dependencies inside `D:\duancode\microservices`.
2. Move backend utility code into `packages/backend-core`.
3. Normalize shared types in `packages/contracts`.
4. Replace customer/admin API clients with `packages/api-client`.
5. Extract `ResourceManager` and admin shell into `packages/admin-kit`.

## Phase 2 - Extract stable services first

Recommended order:

1. `auth-service`
2. `notification-service`
3. `payment-service`
4. `rbac-audit-service`
5. `media-service`

These services are the most reusable and have fewer domain dependencies.

## Phase 3 - Extract domain services

Recommended order:

1. `catalog-service`
2. `inventory-service`
3. `promotion-service`
4. `loyalty-service`
5. `order-service`
6. `booking-service`
7. `content-service`

`order-service` should not be extracted first because it depends on many other services.

## Phase 4 - Connect frontend apps

1. Point `angiagreen_admin` to `api-gateway`.
2. Point `angiagreen` customer site to `api-gateway`.
3. Enable refresh token flow in both frontends.
4. Keep the old backend running until each route has been moved and tested.

## Acceptance checklist

- Each service has `GET /health`.
- Each service has a manifest showing owned models and planned routes.
- Shared contracts match frontend and backend status fields.
- Auth 401/403/refresh/logout tests pass.
- Order create/cancel/status tests pass after order extraction.
- Inventory reserve/release/commit tests pass after inventory extraction.
- Payment callback success/fail tests pass after payment extraction.
