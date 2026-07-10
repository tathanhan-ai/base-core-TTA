# Legacy source folders

The `legacy-src` folders are copied from the current An Gia Green projects.

They are here so each service has its source material nearby:

- `services/*/legacy-src`: backend controllers, routes, models, validations and services from `angiagreen_backend`.
- `packages/backend-core/legacy-src`: reusable backend middleware and utilities.
- `packages/contracts/legacy-src`: frontend interfaces from `angiagreen/interface`.
- `packages/api-client/legacy-src`: customer and admin API clients.
- `packages/admin-kit/legacy-src`: current admin shell and resource manager.
- `packages/ui/legacy-src`: current reusable UI components.
- `packages/i18n/legacy-src`: current language/content files.
- `packages/web-auth/legacy-src`: current customer auth context.

Migration rule:

1. Read the matching `legacy-src` file.
2. Move only reusable logic into `src`.
3. Replace direct model imports with service clients when crossing service boundaries.
4. Add tests before switching the old app route to the new service.
