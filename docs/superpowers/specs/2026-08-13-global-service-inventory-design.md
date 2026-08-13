# Global Service Inventory Dashboard Design

## Status

Approved in conversation on 2026-08-13. This specification replaces the project-first dashboard navigation for service monitoring while preserving existing project-scoped APIs for compatibility.

## Goal

The management dashboard must open as a platform-wide control plane. An administrator can see every service registered by the microservices workspace without choosing a project or category first. The inventory includes running, degraded, stopped, and unconfigured services.

## User Experience

After admin login, the application redirects to `/overview`. The top bar identifies the page as the platform control plane and does not show a project switcher, project breadcrumb, project category, or project selector.

The primary navigation contains:

- **Overview** at `/overview`, with global service totals and a compact health summary.
- **All Services** at `/services`, with the complete service inventory.

The All Services page displays one row or card per registered service. Each entry shows:

- friendly service name and stable key;
- configured port when known;
- state: `healthy`, `degraded`, `unreachable`, or `not_configured`;
- health and readiness values when returned;
- version and responsibilities from the manifest when returned;
- check latency and last-check timestamp;
- normalized error code when a probe fails.

The default order follows the canonical service registry so the page is stable between refreshes. Status is communicated with text and an icon in addition to color. The layout remains responsive and keyboard accessible.

Project-scoped accounts, roles, audit, and settings modules are removed from the primary navigation because they still require project authorization. Their existing backend APIs are not deleted by this change.

## Architecture

### Management API

Add an additive endpoint:

```text
GET /api/v1/management/services
```

It requires a valid JWT and the `admin` or `super_admin` role. It does not require `x-project-id`, does not read project profiles, and does not filter services by project feature flags.

The service registry remains server-owned and allowlisted through environment variables. Browser input can never provide or override an upstream URL. The endpoint probes every canonical service definition in parallel with the existing two-second per-endpoint timeout and thirty-second cache. Missing URLs return `not_configured`; refused connections return `unreachable`; invalid or partially failing responses return `degraded`.

The endpoint sends the caller's bearer token and request ID to configured services. It does not invent a project header. Health, readiness, and manifest endpoints are expected to be operational endpoints that do not require project context.

The existing routes remain unchanged:

```text
GET /api/v1/management/projects
GET /api/v1/management/projects/:projectId/overview
GET /api/v1/management/projects/:projectId/services
```

They provide backwards compatibility for clients that still need project-scoped views.

### Contract

Extend `ServiceStatus` additively with optional operational metadata:

```ts
type ServiceStatus = {
  key: string;
  name: string;
  port?: number;
  state: "healthy" | "degraded" | "unreachable" | "not_configured";
  health?: "ok";
  readiness?: "ready" | "not_ready";
  latencyMs?: number;
  checkedAt: string;
  manifest?: { version?: string; responsibilities: string[] };
  errorCode?: "UPSTREAM_TIMEOUT" | "UPSTREAM_ERROR" | "UPSTREAM_INVALID_RESPONSE" | "NOT_CONFIGURED";
};
```

Add `listServices()` to `createManagementClient`. Existing project client methods remain available.

### Admin Web

The session provider authenticates the admin identity only. It no longer loads project summaries, chooses a project, or falls back to demo projects. Global service loading uses `listServices()` and applies the existing refresh/retry behavior for expired access tokens.

The global overview is derived only from the returned service inventory:

- total registered services;
- healthy services;
- degraded services;
- unavailable services (`unreachable` plus `not_configured`);
- last successful refresh.

No sample metrics appear while loading. Infrastructure failures may display clearly marked demo service data, but authorization failures clear the session and redirect to login. The main service table preserves every state and all returned diagnostic metadata.

Legacy `/projects/:projectId/*` frontend routes redirect to `/overview` so old bookmarks do not break. New frontend code does not use project profiles.

## Error Handling and Security

- `401` clears the session after the existing one-time refresh attempt fails and redirects to login.
- `403` never enters demo mode and redirects to login/access handling.
- Network and `5xx` failures may show a clearly labeled demo fallback.
- Individual service failures never fail the whole inventory response.
- Upstream bodies are validated before health/readiness status is trusted.
- The API exposes no filesystem paths, secrets, environment variable names, or raw upstream URLs.
- Operational actions such as restart, scale, deploy, and configuration mutation remain out of scope.

## Testing and Verification

Backend tests must prove:

- the global endpoint requires authentication and an admin role;
- no project header or project membership is required;
- every canonical service is returned, including missing configurations;
- project feature flags do not filter the global inventory;
- health caching and response validation still work;
- old project routes retain their current authorization behavior.

Frontend tests must prove:

- navigation contains Overview and All Services without project controls;
- global service states and metadata are preserved;
- loading does not render demo values as live;
- `401/403` cannot trigger demo mode;
- legacy project URLs redirect to `/overview`;
- mobile drawer focus and responsive behavior remain correct.

Release verification includes repository checks, management tests, dashboard tests, strict TypeScript, production build, management smoke, and a desktop/mobile browser run against live APIs with no console errors or horizontal overflow.

## Rollout

1. Add the global service contract, probe function, route, and client method.
2. Replace project-based frontend session, navigation, routes, and pages with the global shell.
3. Keep project API routes operational and add redirects for legacy frontend URLs.
4. Rebuild and verify locally. Docker remains stopped unless the user explicitly asks to run it again.

## Out of Scope

- Removing project profiles from the repository.
- Removing project authorization from accounts, roles, audit, or settings APIs.
- Service lifecycle controls, deployments, log streaming, metrics storage, or alert management.
- Pushing code or Docker images without a separate user request.
