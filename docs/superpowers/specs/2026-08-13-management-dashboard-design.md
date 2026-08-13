# Microservices Management Dashboard Design

**Status:** Approved for implementation planning

**Date:** 2026-08-13

**Repository:** `NguyenPhat2412/microservices`

**Product direction:** Central WordPress-style administration portal with a modern overview

## 1. Goal and success criteria

Build one secure management portal for all project profiles in `projects/*/project.config.json`. A super administrator can switch among every provisioned project; a project administrator sees only assigned projects. The first release manages the repository's functional core and provides read-only service visibility.

The first release is successful when an authorized administrator can:

- Sign in through the existing admin authentication flow and retain a refreshable session.
- Select an authorized project and use a stable, project-scoped URL.
- View a partial-tolerant overview of account totals, roles, recent audit activity, and service health.
- Search accounts, inspect profiles, change account status, and manage project membership within authorization rules.
- Create, edit, delete, and assign project-scoped roles and permissions.
- Filter and inspect project-scoped audit events.
- Edit project settings, SEO, contact information, locales, social links, and feature flags.
- Inspect service health, readiness, manifest data, latency, and the last check without restart, deploy, scale, or log controls.
- Use the portal at desktop, tablet, and mobile widths with keyboard navigation and accessible status/error feedback.

Content, media, full in-app notifications, commerce, booking, deployment controls, logs, scaling, arbitrary service discovery, and plugin installation are outside the first release.

## 2. Experience design

### Layout direction

Use the approved **WordPress + Modern Hybrid** layout:

- A dark, persistent desktop sidebar grouped into **Workspace**, **Manage**, and **Configure**.
- A compact mobile drawer with the same information architecture.
- A top bar containing breadcrumb, project switcher, account menu, and logout.
- A modern overview page with a project-health summary, four compact KPIs, recent activity, and service status.
- Dense WordPress-like list tables for daily administration, with search/filter controls above the table and edit forms in a right-side drawer or dedicated page when the form is long.
- Restrained neutral surfaces, blue interaction color, green/amber/red semantic statuses, strong visible focus, and no gradients or decorative dashboard filler.

### Information architecture

Routes are project-scoped after login:

```text
/login
/projects/{projectId}/overview
/projects/{projectId}/users
/projects/{projectId}/users/{userId}
/projects/{projectId}/roles
/projects/{projectId}/audit
/projects/{projectId}/settings
/projects/{projectId}/services
```

The sidebar is feature-driven. Core entries appear only when the selected profile enables the corresponding feature. Future content/media modules can be inserted without changing the shell.

The project switcher preserves the current module when that module exists in the destination project; otherwise it redirects to the destination overview. An unauthorized or unknown project returns a contextual 403/404 screen and offers the first authorized project.

### Key screens

- **Login:** email/password, clear rate-limit and account-state errors, no public registration link.
- **Overview:** accounts in project, role count, healthy/checked services, recent audit activity, and a degradation banner when one source is unavailable.
- **Users:** paginated account list scoped to the selected project; search and status filters; account/profile detail; status change; project membership and role assignment. Only super admins can add an existing global account to a project or change global role/project access.
- **Roles & access:** project roles, permission-key editor, assignments, protected system-role behavior, and destructive confirmation.
- **Audit:** paginated filters for time, actor, action, resource, resource ID, and request ID; metadata detail drawer.
- **Settings:** sections for identity, locale, SEO, contact, social links, and feature flags; secrets/provider credentials are never accepted or displayed.
- **Services:** allowlisted services derived from the selected project profile plus the core platform; show `healthy`, `degraded`, `unreachable`, or `not_configured`, readiness checks, manifest version/responsibilities, latency, and timestamp.

## 3. System architecture

### Components and boundaries

```text
Admin browser
  -> Next.js admin-web
  -> API Gateway (only public API entrypoint)
     -> management-service (projects, overview, service health)
     -> auth-service (accounts and session)
     -> user-service (profiles)
     -> rbac-audit-service (roles, assignments, audit)
     -> settings-service (project settings)
```

Create `apps/admin-web` as a Next.js 16.3 App Router application using React 19.2, TypeScript, Tailwind CSS 4, Lucide icons, and the existing internal packages. Add `apps/*` to npm workspaces. The application consumes `@internal/api-client`, `@internal/web-auth`, `@internal/contracts`, `@internal/platform-config`, and reusable components from `@internal/admin-kit`; it does not copy code from `legacy-src`.

Create `services/management-service` as a stateless Express service using `@internal/backend-core`. It has no database and no direct access to another service's MongoDB. It reads validated project profiles from a read-only `PROJECTS_DIR`, checks an explicit service registry supplied by environment variables, and aggregates existing admin APIs with bounded timeouts.

The API Gateway remains a router/BFF edge and receives a new `MANAGEMENT_SERVICE_URL`. It proxies `/api/v1/management/*` and continues blocking all public paths containing `internal`.

### Authentication and project authorization

- Continue using access/refresh tokens from `auth-service`; the admin web never receives `JWT_SECRET` or `INTERNAL_SERVICE_TOKEN`.
- Every management and project-scoped admin request requires `admin` or `super_admin`, validates `x-project-id`, and verifies it against the authenticated token's `projectIds`.
- Super administrators are not implicitly omniscient: bootstrap/configuration assigns their allowed projects explicitly, matching current token behavior.
- The selected project is stored in the URL, not as the sole authority in browser storage. Every API request sends the same project ID in `x-project-id`.
- Project switching clears project-specific query/cache state.

### Project-isolation correction

The current account list, role, assignment, and audit APIs are global. They must be made project-aware before exposing them through a central portal:

- `auth-service` admin list/status endpoints accept and enforce `x-project-id`. Project admins can list or update only accounts whose `projectIds` contain that project. Super admins use the same scoped routes for normal project administration; a separate super-admin-only lookup supports adding an existing account to a project.
- `user-service` admin profile endpoints verify the target account belongs to the selected project through an internal auth lookup; they do not infer tenancy from profile documents.
- `Role`, `UserRole`, and `AuditLog` gain required `projectId`. Unique keys become compound (`projectId + key` for roles and `projectId + userId` for assignments). Every query and mutation is scoped by project.
- Internal audit ingestion requires `projectId`, validates it, and stores it. All new audit events include project scope.
- A one-time migration assigns existing RBAC/audit records to a required `MIGRATION_PROJECT_ID`; it aborts on missing/invalid input and is idempotent. Production deploy runs the migration before the new scoped APIs are enabled.

### Management data flow

- **Projects:** load `projects/*/project.config.json`, validate against the shared `ProjectConfig` schema, intersect with `req.auth.projectIds`, sort by name, and return no filesystem paths or environment data.
- **Overview:** request project-scoped counts and recent audit data from existing services in parallel. Each section returns its own `status` and optional error code; one unavailable upstream does not fail the whole response.
- **Health:** for each allowlisted service, call `/health`, `/ready`, and `/manifest` in parallel with a two-second timeout. Return normalized status and latency. Never accept a target URL from the browser, preventing SSRF.
- **Refresh:** project/overview data uses a 30-second server cache; the service page polls every 30 seconds while visible and supports a manual refresh. Mutations bypass/invalidate relevant client queries.

### Public API additions

```text
GET /api/v1/management/projects
GET /api/v1/management/projects/:projectId/overview
GET /api/v1/management/projects/:projectId/services

GET /api/v1/auth/admin/users?page=&limit=&search=&status=       # x-project-id required
GET /api/v1/auth/admin/users/lookup?email=            # super_admin only
PATCH /api/v1/auth/admin/users/:userId/status         # x-project-id required
PATCH /api/v1/auth/admin/users/:userId/access         # super_admin only

GET/POST /api/v1/rbac/roles                           # x-project-id required
GET/PUT/DELETE /api/v1/rbac/roles/:roleKey            # x-project-id required
GET/PUT /api/v1/rbac/users/:userId/roles               # x-project-id required
GET /api/v1/audit/logs                                 # x-project-id required
```

Add typed `ProjectSummary`, `ManagementOverview`, `ServiceStatus`, project-scoped RBAC/audit shapes, and management clients to `@internal/contracts` and `@internal/api-client`. Preserve existing response envelopes and `ApiError` behavior.

### Error behavior and resilience

- `401`: clear the session after refresh fails and return to login with the intended destination.
- `403`: keep the session, show a project-access error, and offer another authorized project.
- `404`: distinguish unknown/unprovisioned project from a missing resource.
- `429`: show retry guidance from the API without automatic rapid retries.
- `502/503/504`: keep navigation usable, identify the unavailable section/service, expose the request ID, and permit retry.
- Forms keep user input after validation or network failure; destructive operations require explicit confirmation.
- The overview uses partial results; direct management pages fail closed when their source service is unavailable.

## 4. Delivery sequence

1. **Project isolation foundation:** add project-aware authorization, RBAC/audit schema migration, contracts, API clients, and isolation smoke tests.
2. **Management control plane:** add project registry, overview aggregation, health aggregation, gateway route, Compose configuration, and API tests.
3. **Admin shell:** add Next.js workspace, authentication/session handling, project switcher, responsive Layout C shell, navigation guards, and overview.
4. **Core management pages:** users/profiles, roles/assignments, audit, settings, and service status.
5. **Production readiness:** containerize admin web, expose it through the deployment ingress while keeping internal services private, extend CI, add browser accessibility tests, document setup, and run staging UAT.

After v1 is accepted, implement the repository's `v1.0-content` milestone and add Posts, Pages, Media, and Notifications as a separate release. Commerce and booking remain profile-gated future modules.

## 5. Verification and acceptance

### Automated verification

- Unit tests for project-profile validation, access intersection, health normalization, timeouts, cache behavior, and partial overview results.
- Service integration tests proving project admins cannot list, read, mutate, or infer users, roles, assignments, audit events, or settings from another project.
- Migration tests for first run, repeat run, invalid `MIGRATION_PROJECT_ID`, and compound uniqueness.
- Gateway tests for the management proxy, request ID propagation, header forwarding, timeouts, and blocked internal paths.
- Frontend component tests for authorization guards, project switching, navigation gating, forms, pagination/filter state, error preservation, and status presentation.
- Playwright flows at desktop and mobile widths: admin login, authorized project switch, cross-project denial, user status update, role creation/assignment, audit filtering, settings save, degraded service display, logout, and expired-session recovery.
- Accessibility checks for keyboard traversal, focus visibility, labels, dialogs/drawers, table alternatives at narrow widths, color contrast, and live error/status announcements.
- Existing `npm run check`, `smoke:auth`, and `smoke:core` remain green; CI adds management smoke, admin type-check/build, and browser tests.

### Release acceptance

- No admin API returns cross-project data in adversarial tests.
- Only the admin web and API Gateway are publicly reachable in production; management and domain-service ports remain private.
- A failed health target cannot delay the service page beyond the configured timeout or break other service results.
- The portal remains usable with one overview source unavailable and clearly labels stale/degraded data.
- No secret, internal token, filesystem path, raw upstream URL, or stack trace appears in browser responses.
- Core tasks work at 1440 px, 768 px, and 390 px widths and meet WCAG 2.2 AA checks used by the project.

## 6. Assumptions and fixed defaults

- UI copy is English in v1; the architecture remains compatible with the repository's `vi/en` locale profiles, but translating the admin shell is a later increment.
- Development uses Docker Compose; production provides HTTPS ingress/reverse proxy and secret management outside this repository.
- `management-service` uses port `4108`; `admin-web` uses port `3000` in development.
- Service discovery is configuration-based, not Docker-socket or Kubernetes discovery.
- Health checks are read-only and use a two-second upstream timeout, 30-second cache, and 30-second visible-page polling.
- Existing accounts with an empty `projectIds` array do not appear in any project until a super admin assigns them.
- The migration project ID is chosen by the deployer because it is deployment data, not a safe repository default.
- Content/media, operational controls, and deep multi-tenant infrastructure are separate specifications rather than hidden v1 work.
