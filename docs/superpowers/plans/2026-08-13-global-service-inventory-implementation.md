# Global Service Inventory Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the project-first dashboard with a global control plane that lists every canonical microservice and its live operational state.

**Architecture:** Add an authenticated, admin-only `GET /api/v1/management/services` endpoint backed by the existing allowlisted health probe, but without project feature filtering. Extend the shared client contract additively, then simplify the Next.js shell and session to global `/overview` and `/services` routes while redirecting legacy project URLs.

**Tech Stack:** Node.js 20+, Express, JWT middleware, Node test runner, TypeScript 5.9, Next.js 16, React 19, Vitest, Testing Library, Tailwind/CSS.

## Global Constraints

- Return every canonical service in stable registry order, including missing and stopped services.
- Preserve the states `healthy`, `degraded`, `unreachable`, and `not_configured` without collapsing them.
- The server owns all upstream URLs; browser input cannot provide an upstream URL.
- Require `admin` or `super_admin`; global inventory does not require `x-project-id` or project membership.
- Preserve existing project-scoped management APIs for compatibility.
- Authorization failures never enter demo mode; only network and `5xx` failures may use marked demo data.
- Docker remains stopped unless the user explicitly asks to run it.
- Do not push code or Docker images without a separate user request.

---

### Task 1: Global service inventory API and contract

**Files:**
- Modify: `services/management-service/test/service-health.test.js`
- Modify: `services/management-service/test/routes.test.js`
- Modify: `services/management-service/src/service-health.js`
- Modify: `services/management-service/src/routes.js`
- Modify: `packages/contracts/src/index.ts`
- Modify: `packages/api-client/src/v1/management.client.ts`

**Interfaces:**
- Produces: `checkAllServices({ requestId, token, registry, now }): Promise<ServiceStatus[]>`
- Produces: `GET /api/v1/management/services`
- Produces: `createManagementClient(api).listServices(): Promise<ServiceStatus[]>`

- [ ] **Step 1: Write failing health and route tests**

Add a test that calls `checkAllServices` with only `auth` configured and asserts that the result length equals `Object.keys(SERVICE_DEFINITIONS).length`, `auth` is healthy, missing entries are `not_configured`, and no `x-project-id` header is sent. Add route assertions that `/services` returns `401` without a token, `403` for a viewer, and `200` for an admin whose `projectIds` is empty.

- [ ] **Step 2: Run tests and verify red**

Run: `node --test services/management-service/test/*.test.js`

Expected: FAIL because `checkAllServices` and `/services` do not exist.

- [ ] **Step 3: Implement the global probe and route**

Refactor the probe context so `x-project-id` is included only when present. Define canonical ports in `SERVICE_DEFINITIONS`, reuse `checkOne`, and add:

```js
const checkAllServices = async ({ requestId, token, registry = {}, now = Date.now() }) => {
  const cached = getCache("health:global", now);
  if (cached) return cached;
  const services = await Promise.all(Object.entries(SERVICE_DEFINITIONS)
    .map(([key, definition]) => checkOne({
      key,
      definition,
      url: registry[key],
      context: { requestId, token },
    })));
  return setCache("health:global", services, 30_000, now);
};
```

Expose it through the admin middleware at `/services`. Extend `ServiceStatus` with optional `port`, and add `listServices()` to the management client.

- [ ] **Step 4: Verify backend green**

Run:

```bash
node --test services/management-service/test/*.test.js
npm run check
```

Expected: all management tests pass and repository type checks exit 0.

- [ ] **Step 5: Commit the backend slice**

```bash
git add services/management-service packages/contracts packages/api-client
git commit -m "feat: add global service inventory API"
```

---

### Task 2: Global dashboard routes, session, and navigation

**Files:**
- Modify: `apps/admin-web/src/test/navigation.test.ts`
- Modify: `apps/admin-web/src/test/admin-shell.test.tsx`
- Modify: `apps/admin-web/src/test/api-mappers.test.ts`
- Create: `apps/admin-web/src/test/service-inventory.test.tsx`
- Modify: `apps/admin-web/src/lib/navigation.ts`
- Modify: `apps/admin-web/src/lib/session.tsx`
- Modify: `apps/admin-web/src/lib/api.ts`
- Modify: `apps/admin-web/src/lib/api-mappers.ts`
- Modify: `apps/admin-web/src/lib/types.ts`
- Modify: `apps/admin-web/src/lib/demo-data.ts`
- Modify: `apps/admin-web/src/components/admin-shell.tsx`
- Create: `apps/admin-web/src/components/service-inventory.tsx`
- Modify: `apps/admin-web/src/components/overview-dashboard.tsx`
- Create: `apps/admin-web/src/app/(dashboard)/layout.tsx`
- Create: `apps/admin-web/src/app/(dashboard)/overview/page.tsx`
- Create: `apps/admin-web/src/app/(dashboard)/services/page.tsx`
- Modify: `apps/admin-web/src/app/page.tsx`
- Modify: `apps/admin-web/src/app/projects/[projectId]/layout.tsx`

**Interfaces:**
- Consumes: `managementApi.listServices(): Promise<ServiceStatus[]>`
- Produces: `fetchServices(): Promise<ServiceView[]>`
- Produces: global authenticated routes `/overview` and `/services`

- [ ] **Step 1: Write failing global UI tests**

Update navigation expectations to exactly `/overview` and `/services`, assert that the shell has no project switcher or project breadcrumb, assert all four backend states remain unchanged in mapping, and render the inventory to verify port, readiness, version, error, and last-check content.

- [ ] **Step 2: Run UI tests and verify red**

Run: `npm --workspace=@internal/admin-web run test:run`

Expected: FAIL because global navigation, inventory mapping, and component do not exist.

- [ ] **Step 3: Implement global data and session**

Replace project state with:

```ts
type SessionValue = {
  user: AdminUser | null;
  ready: boolean;
  demo: boolean;
  logout: () => Promise<void>;
};
```

Authenticate with `authApi.me()` only. Add `fetchServices()` using `managementApi.listServices()`. Preserve authentication and infrastructure error classification.

- [ ] **Step 4: Implement global shell and pages**

Build static navigation groups for Overview and All Services, remove project props and `ProjectSwitcher`, and update the breadcrumb to `Platform / All services` based on the pathname. Add a dashboard route-group layout wrapping both pages in the global session and shell. Redirect `/` and all `/projects/:projectId/*` pages to `/overview`.

- [ ] **Step 5: Implement overview and full inventory presentation**

Derive global summary counts exclusively from live service records. The inventory renders a semantic table on desktop and remains horizontally safe on mobile, with explicit status text, optional diagnostics, refresh control, loading state, and marked demo fallback.

- [ ] **Step 6: Verify UI green**

Run:

```bash
npm --workspace=@internal/admin-web run test:run
npm --workspace=@internal/admin-web run typecheck
NEXT_PUBLIC_API_URL=http://localhost:4100 npm --workspace=@internal/admin-web run build
```

Expected: all tests pass, TypeScript exits 0, and Next.js builds `/overview` and `/services`.

- [ ] **Step 7: Commit the UI slice**

```bash
git add apps/admin-web
git commit -m "feat: make admin dashboard platform-wide"
```

---

### Task 3: Compatibility, smoke coverage, and final verification

**Files:**
- Modify: `scripts/smoke-management.js`
- Modify: `README.md`

**Interfaces:**
- Consumes: `GET /api/v1/management/services`
- Produces: smoke evidence that global inventory works without `x-project-id`

- [ ] **Step 1: Extend smoke assertions**

After admin login, call `/api/v1/management/services` without a project header. Assert that it returns an array containing canonical service keys and at least one explicit operational state.

- [ ] **Step 2: Update dashboard documentation**

Document `/overview`, `/services`, the global inventory endpoint, and the fact that project profiles remain for project-scoped business APIs but are not required to monitor services.

- [ ] **Step 3: Run the complete non-Docker gate**

Run:

```bash
node --test services/management-service/test/*.test.js
npm run check
npm --workspace=@internal/admin-web run test:run
npm --workspace=@internal/admin-web run typecheck
NEXT_PUBLIC_API_URL=http://localhost:4100 npm --workspace=@internal/admin-web run build
git diff --check
```

Expected: every command exits 0. Do not run Docker because the user requested its removal.

- [ ] **Step 4: Commit verification/docs**

```bash
git add scripts/smoke-management.js README.md
git commit -m "docs: describe global service dashboard"
```

- [ ] **Step 5: Review the completed branch**

Review the full diff from the design commit for correctness, authentication boundaries, honest data rendering, responsive accessibility, and backwards compatibility. Fix Important/Critical findings and rerun affected checks.
