# Microservices Management Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a secure central admin portal for project-scoped users, access control, audit, settings, overview metrics, and read-only service health.

**Architecture:** A Next.js admin application calls only the existing API Gateway. A new stateless management service aggregates validated project profiles, partial dashboard summaries, and allowlisted service checks; auth, user, RBAC/audit, and settings services retain ownership of their data. Project isolation is completed before any central UI is exposed.

**Tech Stack:** Node.js 20+, npm workspaces, Express, MongoDB 6, Zod, Next.js 16.3 App Router, React 19.2, TypeScript 5.9, Tailwind CSS 4.3, Lucide React, Node test runner, Vitest, Testing Library, Playwright, Docker Compose.

## Global Constraints

- Browser traffic uses the API Gateway only; no browser calls an internal service port.
- Every project-scoped request carries `x-project-id`, and the server validates it against `req.auth.projectIds`.
- `management-service` is stateless, has no MongoDB connection, accepts no browser-supplied upstream URL, and exposes no restart/deploy/scale/log action.
- Only live `src` code counts as implemented; do not import or copy `legacy-src`.
- Preserve the existing `{ message, code, details, requestId }` error envelope and paginated response shape.
- Keep admin UI copy English for v1 and retain compatibility with project `vi/en` locale metadata.
- Service health uses a 2,000 ms upstream timeout, 30-second server cache, and 30-second visible-page polling.
- Production exposes only admin web and API Gateway; all management/domain ports remain private.
- Existing accounts with empty `projectIds` are invisible to project administrators until assigned by a super admin.
- Run the RBAC/audit migration with an explicit valid `MIGRATION_PROJECT_ID` before enabling scoped APIs.

---

## Planned file structure

```text
apps/admin-web/                       Next.js application, routes, feature components, browser tests
services/management-service/          Project registry, overview aggregator, health aggregator
services/*/test/                       Node integration/unit tests colocated with affected service
packages/backend-core/src/             Shared project-scope middleware
packages/contracts/src/                Public TypeScript response/request contracts
packages/api-client/src/v1/            Typed management and project-aware admin clients
scripts/migrate-rbac-project-scope.js   Idempotent one-time migration
scripts/smoke-management.js             Gateway-level management and isolation smoke test
docs/                                   Architecture, setup, and operations documentation
```

## Task 1: Establish test and workspace foundations

**Files:**
- Modify: `package.json`
- Modify: `tsconfig.packages.json`
- Modify: `scripts/check-js.js`
- Create: `test/helpers/http.js`
- Create: `test/helpers/tokens.js`

**Interfaces:**
- Produces `requestJson(baseUrl, path, options)` returning `{ status, headers, data }`.
- Produces `signTestToken(payload, secret)` for service tests.
- Adds root commands `test:services`, `test:admin`, `test:e2e`, and `test`.

- [ ] **Step 1: Add a failing helper contract test**

Create `test/helpers/http.test.js` using `node:test`; start a temporary HTTP server, call `requestJson`, and assert JSON parsing, request headers, status, and error-body parsing.

```js
test("requestJson returns status, headers and parsed data", async () => {
  const result = await requestJson(baseUrl, "/example", {
    headers: { "x-project-id": "projectos" },
  });
  assert.equal(result.status, 200);
  assert.equal(result.data.projectId, "projectos");
});
```

- [ ] **Step 2: Verify the helper test fails**

Run: `node --test test/helpers/http.test.js`

Expected: FAIL because `test/helpers/http.js` does not exist.

- [ ] **Step 3: Implement test helpers and root test scripts**

Implement `requestJson` with native `fetch`, optional method/body/token/headers, and JSON-or-text parsing. Implement JWT signing with `jsonwebtoken`. Add `apps/*` to workspaces and include application TypeScript in checking without weakening `strict`.

```json
{
  "scripts": {
    "test:services": "node --test --test-concurrency=1 services/*/test/*.test.js test/helpers/*.test.js",
    "test:admin": "npm --workspace @internal/admin-web test",
    "test:e2e": "npm --workspace @internal/admin-web test:e2e",
    "test": "npm run test:services && npm run test:admin"
  }
}
```

- [ ] **Step 4: Verify foundations**

Run: `npm install && node --test test/helpers/http.test.js && npm run check`

Expected: helper tests PASS and existing JS/TypeScript checks PASS.

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json tsconfig.packages.json scripts/check-js.js test
git commit -m "test: add workspace test foundations"
```

## Task 2: Add shared project-scope authorization

**Files:**
- Modify: `packages/backend-core/src/index.js`
- Create: `packages/backend-core/test/project-scope.test.js`
- Modify: `services/settings-service/src/routes.js`

**Interfaces:**
- Produces `projectIdSchema` using `^[a-z0-9]+(?:-[a-z0-9]+)*$` and maximum length 120.
- Produces `resolveProjectId(req, fallback?) -> string`.
- Produces `requireProjectAccess(req, res, next)` which sets `req.projectId` or returns `PROJECT_ID_INVALID`/`PROJECT_FORBIDDEN`.

- [ ] **Step 1: Write middleware tests**

Cover missing header, invalid slug, allowed project, forbidden project, and explicitly configured fallback. Assert the middleware never treats `super_admin` as globally authorized without matching `projectIds`.

```js
assert.equal(run({ header: "projectos", projectIds: ["projectos"] }).projectId, "projectos");
assert.equal(run({ header: "anti-scam", projectIds: ["projectos"] }).error.code, "PROJECT_FORBIDDEN");
```

- [ ] **Step 2: Verify tests fail**

Run: `node --test packages/backend-core/test/project-scope.test.js`

Expected: FAIL because exports are missing.

- [ ] **Step 3: Implement and adopt shared middleware**

Export the schema/resolver/middleware from backend-core. Replace settings-service's local project-access implementation while retaining its separate provisioned-project check against `ALLOWED_PROJECT_IDS`.

```js
const requireProjectAccess = (req, _res, next) => {
  try {
    const projectId = resolveProjectId(req);
    if (!req.auth?.projectIds?.includes(projectId)) {
      throw new AppError("You do not have access to this project", 403, "PROJECT_FORBIDDEN");
    }
    req.projectId = projectId;
    next();
  } catch (error) {
    next(error);
  }
};
```

- [ ] **Step 4: Verify shared behavior and regression**

Run: `node --test packages/backend-core/test/project-scope.test.js && npm run check`

Expected: project-scope tests PASS; settings and existing package checks PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/backend-core services/settings-service
git commit -m "feat: centralize project scope authorization"
```

## Task 3: Scope Auth administration by project

**Files:**
- Modify: `services/auth-service/src/controllers/authController.js`
- Modify: `services/auth-service/src/routes.js`
- Modify: `services/auth-service/src/validations/authSchemas.js`
- Create: `services/auth-service/test/admin-project-scope.test.js`
- Create: `packages/api-client/src/project-request.ts`
- Modify: `packages/api-client/src/v1/auth.client.ts`
- Modify: `packages/api-client/src/index.ts`

**Interfaces:**
- `GET /admin/users` requires `x-project-id`; results have `projectIds: projectId`.
- `GET /admin/users/lookup?email=` is exact-email and `super_admin` only.
- `PATCH /admin/users/:userId/status` requires target membership in the selected project.
- Existing `PATCH /admin/users/:userId/access` remains `super_admin` only and validates all project IDs.
- `projectRequest<T>(api: ApiClient, projectId: string, path: string, init?: RequestInit): Promise<T>` always sets `x-project-id` and preserves caller headers.
- `createAuthClient` methods receive `projectId` for scoped list/status operations.

- [ ] **Step 1: Write cross-project tests**

Seed admins and users in projects A/B. Assert project-A admin lists/updates A, receives 404 for B to avoid enumeration, and cannot call lookup/access. Assert super admin can lookup by exact normalized email and assign project membership.

```js
assert.equal((await listUsers(adminA, "project-a")).items.every(
  (user) => user.projectIds.includes("project-a")
), true);
assert.equal((await updateStatus(adminA, "project-a", userB.id)).status, 404);
```

- [ ] **Step 2: Verify tests fail on global behavior**

Run: `docker compose up -d --wait mongo && TEST_MONGO_URI='mongodb://localhost:27018/auth_service_test?replicaSet=rs0' node --test services/auth-service/test/admin-project-scope.test.js`

Expected: FAIL because the current list is global and status update lacks project filtering.

- [ ] **Step 3: Implement scoped filters and typed client methods**

Apply `{ projectIds: req.projectId }` to list and status target queries after `authenticateJwt`, `requireRoles`, and `requireProjectAccess`. Add exact email lookup with a maximum 255-character email schema.

```ts
export const projectRequest = <T>(
  api: ApiClient,
  projectId: string,
  path: string,
  init: RequestInit = {}
) => api.request<T>(path, {
  ...init,
  headers: {
    ...Object.fromEntries(new Headers(init.headers)),
    "x-project-id": projectId,
  },
});

adminListUsers: (projectId, page = 1, limit = 20, search = "", status?) =>
  projectRequest<PaginatedResponse<SafeUser>>(api, projectId, `/api/v1/auth/admin/users?${query}`),
adminUpdateStatus: (projectId, userId, status) =>
  projectRequest<SafeUser>(api, projectId, `/api/v1/auth/admin/users/${userId}/status`, {
    method: "PATCH", body: JSON.stringify({ status }),
  }),
```

- [ ] **Step 4: Verify project isolation**

Run: `TEST_MONGO_URI='mongodb://localhost:27018/auth_service_test?replicaSet=rs0' node --test services/auth-service/test/admin-project-scope.test.js && npm run check`

Expected: all project-A/project-B assertions PASS and TypeScript clients compile.

- [ ] **Step 5: Commit**

```bash
git add services/auth-service packages/api-client
git commit -m "feat: scope account administration by project"
```

## Task 4: Migrate and scope RBAC/audit data

**Files:**
- Modify: `services/rbac-audit-service/src/models.js`
- Modify: `services/rbac-audit-service/src/routes.js`
- Create: `services/rbac-audit-service/src/project-scope.js`
- Create: `services/rbac-audit-service/test/project-isolation.test.js`
- Create: `scripts/migrate-rbac-project-scope.js`
- Create: `services/rbac-audit-service/test/migration.test.js`
- Modify: `packages/contracts/src/index.ts`
- Modify: `packages/api-client/src/v1/rbac.client.ts`

**Interfaces:**
- `Role`, `UserRole`, and `AuditLog` contain required indexed `projectId`.
- Compound unique indexes: `{ projectId: 1, key: 1 }` and `{ projectId: 1, userId: 1 }`.
- Every role/assignment/audit route requires `x-project-id` and filters by `req.projectId`.
- `POST /internal/audit` requires body `projectId`.
- Migration exports `migrateProjectScope({ connection, projectId })` and returns updated counts.

- [ ] **Step 1: Write isolation and migration tests**

Assert identical role keys can exist in different projects, cross-project role reads return 404, assignments do not cross projects, audit queries return only selected-project events, internal ingestion rejects missing project, and repeat migration changes zero rows.

```js
assert.equal((await listRoles(adminA, "project-a")).some((r) => r.projectId === "project-b"), false);
assert.deepEqual(await migrateProjectScope({ connection, projectId: "project-a" }), {
  roles: 0, assignments: 0, auditLogs: 0,
});
```

- [ ] **Step 2: Verify tests fail**

Run: `docker compose up -d --wait mongo && TEST_MONGO_URI='mongodb://localhost:27018/rbac_audit_test?replicaSet=rs0' node --test --test-concurrency=1 services/rbac-audit-service/test/project-isolation.test.js services/rbac-audit-service/test/migration.test.js`

Expected: FAIL because models and routes are global.

- [ ] **Step 3: Implement scoped models, routes, migration, contracts, and clients**

Remove global `unique: true` from `key`/`userId`, define compound indexes, include `projectId` in serializers, and include it in every query/audit record. The migration validates the slug, updates only missing `projectId`, calls `syncIndexes()` after data conversion, and exits nonzero on collisions.

```js
roleSchema.index({ projectId: 1, key: 1 }, { unique: true });
userRoleSchema.index({ projectId: 1, userId: 1 }, { unique: true });
const findAccess = async (projectId, userId) => {
  const assignment = await UserRole.findOne({ projectId, userId }).lean();
  const roles = await Role.find({ projectId, key: { $in: assignment?.roleKeys || [] } }).lean();
  return { roles, permissionKeys: [...new Set(roles.flatMap((role) => role.permissionKeys))] };
};
```

- [ ] **Step 4: Verify isolation, migration, and type consistency**

Run: `TEST_MONGO_URI='mongodb://localhost:27018/rbac_audit_test?replicaSet=rs0' node --test --test-concurrency=1 services/rbac-audit-service/test/*.test.js && npm run check`

Expected: both project datasets remain isolated; migration is idempotent; contracts/clients compile.

- [ ] **Step 5: Commit**

```bash
git add services/rbac-audit-service scripts/migrate-rbac-project-scope.js packages/contracts packages/api-client
git commit -m "feat: isolate rbac and audit data by project"
```

## Task 5: Protect project-scoped profile administration

**Files:**
- Modify: `services/auth-service/src/routes.js`
- Modify: `services/auth-service/src/controllers/authController.js`
- Modify: `services/user-service/src/routes.js`
- Create: `services/user-service/src/clients/authClient.js`
- Create: `services/user-service/test/admin-profile-scope.test.js`
- Modify: `packages/api-client/src/v1/user.client.ts`

**Interfaces:**
- Internal Auth endpoint `GET /internal/users/:userId/projects/:projectId` returns 204 when membership exists and 404 otherwise; it requires `x-internal-token`.
- User admin list/get routes require `x-project-id`. List forwards the administrator bearer token, project ID, filters, and request ID to Auth's scoped admin list, then loads profiles for those returned IDs. Detail verifies the target through the internal membership endpoint.
- `createUserClient.adminList(projectId, ...)` and `.adminGet(projectId, userId)` send the header.

- [ ] **Step 1: Write profile-scope tests**

Assert no-token internal lookup is 401, project-A admin cannot read B profile, and project-A list excludes profiles whose auth account lacks A membership even when profile data exists.

- [ ] **Step 2: Verify tests fail**

Run: `docker compose up -d --wait mongo && TEST_MONGO_URI='mongodb://localhost:27018/user_service_test?replicaSet=rs0' node --test services/user-service/test/admin-profile-scope.test.js`

Expected: FAIL because current profile administration does not verify project membership.

- [ ] **Step 3: Implement internal membership verification and scoped clients**

Use `AUTH_SERVICE_URL`, `INTERNAL_SERVICE_TOKEN`, and a 2,000 ms timeout. For list requests, forward the incoming bearer token to Auth's scoped `/admin/users` endpoint and query profiles with `{ userId: { $in: ids } }`; preserve Auth pagination order and create an empty profile projection when no profile exists.

```js
const assertProjectMembership = async (userId, projectId) => {
  const response = await fetch(`${authUrl}/internal/users/${encodeURIComponent(userId)}/projects/${projectId}`, {
    headers: { "x-internal-token": internalToken },
    signal: AbortSignal.timeout(2000),
  });
  if (response.status === 404) throw new AppError("User not found", 404, "USER_NOT_FOUND");
  if (!response.ok) throw new AppError("Authentication service is unavailable", 503, "AUTH_SERVICE_UNAVAILABLE");
};
```

- [ ] **Step 4: Verify profile isolation and upstream failure mapping**

Run: `TEST_MONGO_URI='mongodb://localhost:27018/user_service_test?replicaSet=rs0' node --test services/user-service/test/admin-profile-scope.test.js && npm run check`

Expected: project isolation, 404 anti-enumeration, and 503 upstream behavior PASS.

- [ ] **Step 5: Commit**

```bash
git add services/auth-service services/user-service packages/api-client
git commit -m "feat: scope profile administration by project"
```

## Task 6: Build the stateless management service

**Files:**
- Create: `services/management-service/package.json`
- Create: `services/management-service/.env.example`
- Create: `services/management-service/src/index.js`
- Create: `services/management-service/src/routes.js`
- Create: `services/management-service/src/project-registry.js`
- Create: `services/management-service/src/overview.js`
- Create: `services/management-service/src/service-health.js`
- Create: `services/management-service/src/cache.js`
- Create: `services/management-service/test/project-registry.test.js`
- Create: `services/management-service/test/overview.test.js`
- Create: `services/management-service/test/service-health.test.js`
- Modify: `packages/platform-config/src/index.ts`
- Modify: `packages/contracts/src/index.ts`
- Create: `packages/api-client/src/v1/management.client.ts`
- Modify: `packages/api-client/src/index.ts`

**Interfaces:**
- `loadProjectRegistry(projectsDir) -> Map<string, ProjectConfig>` rejects duplicate/invalid profiles.
- `getAuthorizedProjects(registry, projectIds) -> ProjectSummary[]`.
- `getOverview({ projectId, token, requestId }) -> ManagementOverview` with per-section status.
- `checkServices({ project, requestId }) -> ServiceStatus[]` checks only environment registry entries.
- Public routes: `GET /projects`, `GET /projects/:projectId/overview`, `GET /projects/:projectId/services`.

- [ ] **Step 1: Write project registry tests**

Use temporary fixtures for valid profiles, malformed JSON, invalid IDs, duplicate IDs, feature filtering, and access intersection. Assert returned summaries omit source paths and adapter credentials.

- [ ] **Step 2: Write overview and health tests**

Use local stub servers. Assert parallel calls, forwarded bearer/project/request headers, partial section failures, timeout normalization, cache hit/expiry, health/readiness/manifest merge, configured feature filtering, and rejection of request-supplied URLs.

```js
assert.deepEqual(result.sections.users, { status: "unavailable", errorCode: "UPSTREAM_TIMEOUT" });
assert.equal(result.sections.audit.status, "ok");
assert.equal(result.services.find((s) => s.key === "auth").latencyMs >= 0, true);
```

- [ ] **Step 3: Verify service tests fail**

Run: `node --test services/management-service/test/*.test.js`

Expected: FAIL because management modules do not exist.

- [ ] **Step 4: Implement registry, cache, aggregators, routes, contracts, and client**

Use `Promise.allSettled`, `AbortSignal.timeout(2000)`, a keyed 30-second in-memory cache, explicit environment variables such as `AUTH_SERVICE_URL`, and an immutable feature-to-service map. Authenticate first, require admin roles and project access, then aggregate.

```ts
export type ServiceStatus = {
  key: string;
  name: string;
  state: "healthy" | "degraded" | "unreachable" | "not_configured";
  health?: "ok";
  readiness?: "ready" | "not_ready";
  latencyMs?: number;
  checkedAt: string;
  manifest?: { version?: string; responsibilities: string[] };
  errorCode?: "UPSTREAM_TIMEOUT" | "UPSTREAM_ERROR" | "NOT_CONFIGURED";
};
```

- [ ] **Step 5: Verify management service behavior**

Run: `node --test services/management-service/test/*.test.js && npm run check`

Expected: registry, partial overview, timeout, cache, and allowlist tests PASS; types compile.

- [ ] **Step 6: Commit**

```bash
git add services/management-service packages/platform-config packages/contracts packages/api-client
git commit -m "feat: add management control plane service"
```

## Task 7: Route and deploy the management control plane

**Files:**
- Modify: `services/api-gateway/src/routes.js`
- Modify: `services/api-gateway/.env.example`
- Modify: `docker-compose.yml`
- Modify: `docker-compose.prod.yml`
- Modify: `.env.production.example`
- Modify: `docs/SERVICE_PORTS.md`
- Modify: `.github/workflows/core-ci.yml`
- Create: `scripts/smoke-management.js`
- Modify: `package.json`

**Interfaces:**
- Gateway proxies `/api/v1/management` to `MANAGEMENT_SERVICE_URL`.
- Compose starts management service on internal port 4108; development may bind `127.0.0.1:4108`, production resets ports.
- `npm run smoke:management` verifies project listing, overview, health, and project isolation through port 4100.

- [ ] **Step 1: Extend the smoke test first**

Create two project-scoped administrators and assert project lists are intersected, project-A cannot request project-B overview/services, internal management paths remain 404, and one stopped optional service appears `unreachable` without making the endpoint fail.

- [ ] **Step 2: Verify smoke fails before routing**

Run against the current core stack: `node scripts/smoke-management.js`

Expected: FAIL with 404 for `/api/v1/management/projects`.

- [ ] **Step 3: Add gateway, Compose, environment, CI, and documentation wiring**

Mount the proxy route and add management dependencies/healthcheck. Mount `./projects:/app/projects:ro`; set `PROJECTS_DIR=/app/projects`; provide service URLs internally. In production, require JWT/internal tokens and expose no management port.

```yaml
management-service:
  build:
    context: .
    dockerfile: Dockerfile.service
    args: { SERVICE_PATH: management-service }
  environment:
    PORT: 4108
    PROJECTS_DIR: /app/projects
    AUTH_SERVICE_URL: http://auth-service:4101
  volumes:
    - ./projects:/app/projects:ro
```

- [ ] **Step 4: Verify gateway and production isolation**

Run:

```bash
docker compose up -d --build --wait mongo notification-service auth-service user-service rbac-audit-service settings-service management-service api-gateway
npm run smoke:management
docker compose --env-file .env.production.example -f docker-compose.yml -f docker-compose.prod.yml config --quiet
```

Expected: management smoke PASS; production Compose validation succeeds; only Gateway has a public API port.

- [ ] **Step 5: Commit**

```bash
git add services/api-gateway docker-compose*.yml .env.production.example docs/SERVICE_PORTS.md .github/workflows/core-ci.yml scripts/smoke-management.js package.json
git commit -m "feat: expose management api through gateway"
```

## Task 8: Scaffold the admin web and secure session shell

**Files:**
- Create: `apps/admin-web/package.json`
- Create: `apps/admin-web/next.config.ts`
- Create: `apps/admin-web/tsconfig.json`
- Create: `apps/admin-web/postcss.config.mjs`
- Create: `apps/admin-web/src/app/globals.css`
- Create: `apps/admin-web/src/app/layout.tsx`
- Create: `apps/admin-web/src/app/login/page.tsx`
- Create: `apps/admin-web/src/app/projects/[projectId]/layout.tsx`
- Create: `apps/admin-web/src/app/projects/[projectId]/overview/page.tsx`
- Create: `apps/admin-web/src/components/admin-shell.tsx`
- Create: `apps/admin-web/src/components/project-switcher.tsx`
- Create: `apps/admin-web/src/lib/api.ts`
- Create: `apps/admin-web/src/lib/session.tsx`
- Create: `apps/admin-web/src/lib/navigation.ts`
- Create: `apps/admin-web/src/test/session.test.tsx`
- Create: `apps/admin-web/src/test/navigation.test.ts`
- Modify: `packages/api-client/src/index.ts`
- Create: `packages/api-client/src/index.test.ts`

**Interfaces:**
- `AdminSessionProvider` exposes `{ user, projects, projectId, ready, logout, switchProject }`.
- `buildNavigation(project: ProjectSummary)` returns feature-gated navigation groups.
- `ApiClientOptions.refreshAccessToken?: () => Promise<boolean>` enables one single-flight refresh and one retry after a 401; failed refresh invokes `onUnauthorized`.
- Admin `api` uses `NEXT_PUBLIC_API_URL`, a raw no-retry client for `/auth/refresh`, a retrying client for all other calls, the shared token store, and unauthorized redirect.

- [ ] **Step 1: Install pinned frontend dependencies**

Use Next `16.3.0`, React/React DOM `^19.2.0`, Tailwind `^4.3.3`, Lucide React `^0.564.0`, Vitest, jsdom, Testing Library, axe, and Playwright. Keep internal packages as workspace dependencies.

- [ ] **Step 2: Write failing session/navigation tests**

Cover admin login, rejection of non-admin session, two concurrent 401s producing one refresh request, exactly one request retry, no recursive refresh, session clearing after refresh failure, intended-route preservation, feature-gated navigation, project-switch module preservation, and fallback to overview.

```tsx
expect(buildNavigation(projectWithoutRbac).flatMap((g) => g.items).some((i) => i.key === "roles")).toBe(false);
expect(resolveProjectSwitchPath("/projects/a/settings", projectB)).toBe("/projects/b/settings");
```

- [ ] **Step 3: Verify tests fail**

Run: `npm --workspace @internal/admin-web test -- --run`

Expected: FAIL because application modules do not exist.

- [ ] **Step 4: Implement login, session, responsive Layout C shell, and project switcher**

First extend `createApiClient` with a module-local `refreshPromise`, retry each failed request at most once, and retain existing synchronous `onUnauthorized` compatibility. Use a separate raw client inside `refreshAccessToken` so the refresh request itself cannot recurse. Then implement a dark grouped sidebar on desktop, accessible drawer on mobile, breadcrumb/project switcher/account menu top bar, visible focus, skip link, and project-ID URL authority. Use shared `createAuthClient`, `createManagementClient`, and `createBrowserTokenStore`; never persist the user object as authority.

```tsx
const groups = [
  { label: "Workspace", items: [overview] },
  { label: "Manage", items: [users, roles, audit].filter(enabled) },
  { label: "Configure", items: [settings, services].filter(enabled) },
];
```

- [ ] **Step 5: Verify shell behavior and build**

Run: `npm --workspace @internal/admin-web test -- --run && npm --workspace @internal/admin-web run build`

Expected: session/navigation tests PASS and Next production build exits 0.

- [ ] **Step 6: Commit**

```bash
git add apps/admin-web packages/api-client package.json package-lock.json
git commit -m "feat: add secure project-aware admin shell"
```

## Task 9: Implement overview and service-health screens

**Files:**
- Modify: `apps/admin-web/src/app/projects/[projectId]/overview/page.tsx`
- Create: `apps/admin-web/src/app/projects/[projectId]/services/page.tsx`
- Create: `apps/admin-web/src/features/overview/overview-dashboard.tsx`
- Create: `apps/admin-web/src/features/services/service-status-list.tsx`
- Create: `apps/admin-web/src/hooks/use-visible-polling.ts`
- Create: `apps/admin-web/src/test/overview.test.tsx`
- Create: `apps/admin-web/src/test/services.test.tsx`

**Interfaces:**
- Overview consumes `ManagementOverview` and renders each section independently.
- Service page consumes `ServiceStatus[]`, polls every 30 seconds only while `document.visibilityState === "visible"`, and offers manual refresh.

- [ ] **Step 1: Write failing overview/service tests**

Assert KPI and recent audit rendering, unavailable-section banner with request ID, stale timestamp, service state labels, readiness detail, keyboard-accessible manifest expansion, paused hidden-tab polling, and manual refresh.

- [ ] **Step 2: Verify tests fail**

Run: `npm --workspace @internal/admin-web test -- --run overview services`

Expected: FAIL because feature components are missing.

- [ ] **Step 3: Implement the approved overview and service screens**

Render four compact KPI cards only when data exists, recent activity, and service summary. Use text plus icons for state; never encode state by color alone. Do not invent time-series charts because the API has no historical metrics.

- [ ] **Step 4: Verify components and accessibility**

Run: `npm --workspace @internal/admin-web test -- --run overview services && npm --workspace @internal/admin-web run build`

Expected: feature tests and axe checks PASS; build exits 0.

- [ ] **Step 5: Commit**

```bash
git add apps/admin-web/src/app apps/admin-web/src/features apps/admin-web/src/hooks apps/admin-web/src/test
git commit -m "feat: add dashboard overview and service health"
```

## Task 10: Implement user and profile administration

**Files:**
- Create: `apps/admin-web/src/app/projects/[projectId]/users/page.tsx`
- Create: `apps/admin-web/src/app/projects/[projectId]/users/[userId]/page.tsx`
- Create: `apps/admin-web/src/features/users/user-table.tsx`
- Create: `apps/admin-web/src/features/users/user-detail.tsx`
- Create: `apps/admin-web/src/features/users/account-actions.tsx`
- Create: `apps/admin-web/src/features/users/add-project-user-dialog.tsx`
- Create: `apps/admin-web/src/test/users.test.tsx`

**Interfaces:**
- Filters live in URL search params: `page`, `search`, `status`.
- Account status mutation requires confirmation for lock/disable and reloads the affected row.
- Add-to-project lookup is rendered only for `super_admin` and uses exact email search.

- [ ] **Step 1: Write failing user-flow tests**

Cover pagination/search/status URL state, empty/error/loading states, profile detail, status confirmation, self-lock conflict, forbidden cross-project target, super-admin project assignment, and retention of filters after detail navigation.

- [ ] **Step 2: Verify tests fail**

Run: `npm --workspace @internal/admin-web test -- --run users`

Expected: FAIL because user pages do not exist.

- [ ] **Step 3: Implement user list/detail/actions**

Reuse focused table/status components from `@internal/admin-kit`, but keep orchestration in the feature. Display account ownership fields from Auth separately from profile fields from User. Never display saved payment details beyond the existing safe metadata.

- [ ] **Step 4: Verify user management**

Run: `npm --workspace @internal/admin-web test -- --run users && npm --workspace @internal/admin-web run build`

Expected: user-flow and accessibility tests PASS; build exits 0.

- [ ] **Step 5: Commit**

```bash
git add apps/admin-web/src/app/projects apps/admin-web/src/features/users apps/admin-web/src/test/users.test.tsx
git commit -m "feat: add project-scoped user administration"
```

## Task 11: Implement roles and audit administration

**Files:**
- Create: `apps/admin-web/src/app/projects/[projectId]/roles/page.tsx`
- Create: `apps/admin-web/src/app/projects/[projectId]/audit/page.tsx`
- Create: `apps/admin-web/src/features/roles/role-manager.tsx`
- Create: `apps/admin-web/src/features/roles/role-form.tsx`
- Create: `apps/admin-web/src/features/roles/user-role-dialog.tsx`
- Create: `apps/admin-web/src/features/audit/audit-table.tsx`
- Create: `apps/admin-web/src/features/audit/audit-detail-drawer.tsx`
- Create: `apps/admin-web/src/test/roles.test.tsx`
- Create: `apps/admin-web/src/test/audit.test.tsx`

**Interfaces:**
- Role forms manage `key`, `name`, `description`, `permissionKeys`, and super-admin-only `system`.
- Audit URL filters: `page`, `actorId`, `action`, `resource`, `resourceId`, `requestId`, `from`, `to`.

- [ ] **Step 1: Write failing role/audit tests**

Cover duplicate keys within a project, same key in another project, protected system roles, permission-key editing, assignment, delete confirmation, audit filter serialization, metadata rendering, empty results, and malformed metadata fallback.

- [ ] **Step 2: Verify tests fail**

Run: `npm --workspace @internal/admin-web test -- --run roles audit`

Expected: FAIL because role/audit pages are missing.

- [ ] **Step 3: Implement role and audit features**

Use project-aware RBAC client methods. Keep role key immutable after creation. Render metadata as formatted escaped JSON in a drawer; do not use raw HTML. Persist filters in the URL and announce result-count changes.

- [ ] **Step 4: Verify roles, audit, and accessibility**

Run: `npm --workspace @internal/admin-web test -- --run roles audit && npm --workspace @internal/admin-web run build`

Expected: role/audit tests and axe checks PASS; build exits 0.

- [ ] **Step 5: Commit**

```bash
git add apps/admin-web/src/app/projects apps/admin-web/src/features/roles apps/admin-web/src/features/audit apps/admin-web/src/test
git commit -m "feat: add role and audit management"
```

## Task 12: Implement project settings administration

**Files:**
- Create: `apps/admin-web/src/app/projects/[projectId]/settings/page.tsx`
- Create: `apps/admin-web/src/features/settings/settings-form.tsx`
- Create: `apps/admin-web/src/features/settings/locale-fields.tsx`
- Create: `apps/admin-web/src/features/settings/social-links.tsx`
- Create: `apps/admin-web/src/test/settings.test.tsx`

**Interfaces:**
- Form consumes `ProjectSettings`; submits `Partial<Omit<ProjectSettings, "projectId" | "updatedAt">>`.
- Sections: identity, locale, SEO, contact, social links, feature flags.

- [ ] **Step 1: Write failing settings tests**

Cover initial load, nested partial update preservation, default locale membership validation, URL validation, feature toggles, rejected secret-like fields, dirty-state navigation warning, save success, 403, 404, and network retry with retained values.

- [ ] **Step 2: Verify tests fail**

Run: `npm --workspace @internal/admin-web test -- --run settings`

Expected: FAIL because settings page is missing.

- [ ] **Step 3: Implement sectioned settings form**

Use controlled fields and send only changed public values. Map Zod/API `details.path` entries to fields. Disable submit while saving, retain values on failure, and show the response request ID in the error summary.

- [ ] **Step 4: Verify settings behavior**

Run: `npm --workspace @internal/admin-web test -- --run settings && npm --workspace @internal/admin-web run build`

Expected: settings tests and accessibility checks PASS; build exits 0.

- [ ] **Step 5: Commit**

```bash
git add apps/admin-web/src/app/projects apps/admin-web/src/features/settings apps/admin-web/src/test/settings.test.tsx
git commit -m "feat: add project settings administration"
```

## Task 13: Containerize, verify end-to-end, and document operations

**Files:**
- Create: `Dockerfile.admin`
- Modify: `docker-compose.yml`
- Modify: `docker-compose.prod.yml`
- Modify: `.env.production.example`
- Create: `apps/admin-web/playwright.config.ts`
- Create: `apps/admin-web/e2e/admin-core.spec.ts`
- Create: `apps/admin-web/e2e/accessibility.spec.ts`
- Modify: `.github/workflows/core-ci.yml`
- Modify: `README.md`
- Modify: `docs/ARCHITECTURE.md`
- Create: `docs/MANAGEMENT_DASHBOARD.md`
- Create: `docs/decisions/001-management-control-plane.md`

**Interfaces:**
- Admin web development port 3000; production ingress routes UI and `/api` to the correct containers without publishing internal services.
- CI runs static checks, service tests, migrations against a disposable MongoDB, core/management smoke, admin build, and Playwright.

- [ ] **Step 1: Write Playwright acceptance flows**

Use deterministic seeded users/projects. Cover desktop 1440×900, tablet 768×1024, and mobile 390×844: login, project switch, cross-project denial, account status update, role create/assign, audit filter, settings save, degraded service display, expired-session refresh, logout, and keyboard-only navigation.

- [ ] **Step 2: Verify browser tests fail before deployment wiring**

Run: `npm run test:e2e`

Expected: FAIL because the admin container/base URL is unavailable.

- [ ] **Step 3: Add production container and Compose wiring**

Build the Next app in a multi-stage Node 20 Alpine image, run as a non-root user, add a healthcheck, and publish port 3000 only where the external ingress needs it. Reset all management/domain ports in production and validate that API Gateway is the only API edge.

- [ ] **Step 4: Add CI and operational documentation**

Document environment variables, local startup, super-admin bootstrap, migration command, rollback, project provisioning, health semantics, known v1 exclusions, and ingress expectations. The ADR records why management aggregation is a separate stateless service and why Docker/orchestrator controls are excluded.

- [ ] **Step 5: Run the full release gate**

Run:

```bash
npm ci
npm run check
npm test
docker compose up -d --build --wait
MIGRATION_PROJECT_ID=core-smoke node scripts/migrate-rbac-project-scope.js
npm run smoke:auth
npm run smoke:core
npm run smoke:management
npm run test:e2e
docker compose --env-file .env.production.example -f docker-compose.yml -f docker-compose.prod.yml config --quiet
npm audit --omit=dev
```

Expected: every command exits 0; Playwright covers all three widths; smoke scripts print `"status":"passed"`; production config exposes no internal ports; audit reports zero known production vulnerabilities.

- [ ] **Step 6: Record staging UAT evidence**

Capture the tested commit SHA, Compose image IDs, migration output, smoke output, Playwright HTML report, accessibility results, and screenshots of overview/users/roles/audit/settings/services at desktop and mobile widths in the release report.

- [ ] **Step 7: Commit**

```bash
git add Dockerfile.admin docker-compose*.yml .env.production.example apps/admin-web .github/workflows/core-ci.yml README.md docs
git commit -m "feat: complete management dashboard release gate"
```

## Final review checklist

- [ ] Confirm every project-scoped database query includes `projectId`.
- [ ] Confirm every project-scoped HTTP route uses `requireProjectAccess` after authentication.
- [ ] Confirm no frontend bundle contains JWT/internal/Mongo secrets or internal URLs.
- [ ] Confirm overview partial failures do not hide healthy sections.
- [ ] Confirm direct feature pages fail closed on unavailable upstreams.
- [ ] Confirm all destructive actions require explicit confirmation and provide visible completion/error feedback.
- [ ] Confirm `legacy-src` remains untouched and unimported.
- [ ] Confirm content/media, operational controls, commerce, and booking remain outside this release.
- [ ] Run the full release gate again on the exact commit proposed for merge.
