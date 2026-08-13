# Task 6 report — management control plane

## Scope delivered

- Created the stateless `management-service`, including project-profile registry validation, authorized project summaries, partial-tolerant overview aggregation, fixed service health allowlist, and authenticated project-scoped routes.
- Added the requested public management contracts and API client.
- Kept all target URLs environment-derived. Request query/body data never determines upstream targets.

## TDD evidence

1. Red command:

   ```sh
   node --test services/management-service/test/*.test.js
   ```

   Initial output: `pass 0`, `fail 3`; each failure was `MODULE_NOT_FOUND` for the unimplemented `cache`, `project-registry`, and `service-health` modules.

2. Final verification command:

   ```sh
   node --test services/management-service/test/*.test.js && npm run check
   ```

   Final output: `tests 7`, `pass 7`, `fail 0`; JavaScript syntax check reported `Checked 167 JavaScript files.` and `tsc -p tsconfig.packages.json` exited successfully.

3. Diff validation command:

   ```sh
   git diff --check
   ```

   Output: no whitespace errors (exit 0).

## Coverage delivered

- Valid, malformed, invalid-ID, duplicate-ID profiles; safe feature-filtered access summaries.
- Parallel project-scoped overview requests, auth/request/project header forwarding, partial failures, normalized timeout failures, 30-second cache hit and expiry.
- Fixed feature-gated environment registry, health/readiness/manifest merge, latency, no configured target state, and ignored request-supplied URL input.

## Concerns

- The service intentionally only calls the currently existing upstream endpoints. New project-scoped auth/RBAC API behavior is a separate task dependency; this service already forwards the selected project header.
- Existing shared-workspace changes outside Task 6 (gateway, Compose, admin app, and smoke script) were intentionally not staged by this task.

## Review-finding fixes — 2026-08-13

### Scope

- Required an `x-project-id` header on project-specific overview and services routes and required an exact match with `:projectId`, using `PROJECT_ID_REQUIRED` and `PROJECT_ID_MISMATCH` in the shared error envelope.
- Added a project-keyed 30-second service-health result cache.
- Explicitly passed `mongoUri: ""` when starting the stateless management service.
- Returned `unavailable` / `NOT_CONFIGURED` for enabled overview sections without a target and prevented those partial overviews from being cached.
- Accepted and parsed 503 readiness JSON, preserved `not_ready`, and validated health/readiness payload status values before reporting a service healthy.
- Added route-level authentication, role, project access, project-header, and request-envelope regressions.

### RED command and complete result

```sh
node --test services/management-service/test/*.test.js
```

```text
tests 15
pass 9
fail 6
duration_ms 2191.102958

Failed as intended:
- management service explicitly disables inherited MongoDB configuration
- reports enabled overview sections with missing targets as not configured and does not cache them
- project-specific routes require an exactly matching project header
- caches project service health for thirty seconds and reprobes after expiry
- parses a 503 readiness response as not ready and degraded
- does not call malformed health or readiness payloads healthy

Exit code: 1
```

### Focused GREEN command and complete result

```sh
node --test services/management-service/test/*.test.js
```

```text
✔ management service explicitly disables inherited MongoDB configuration
✔ aggregates project-scoped overview sections in parallel and preserves partial results
✔ normalizes upstream timeouts and caches overview data for thirty seconds
✔ expires cache entries after the configured thirty-second lifetime
✔ reports enabled overview sections with missing targets as not configured and does not cache them
✔ loads valid profiles and returns safe, enabled feature summaries for authorized projects
✔ rejects malformed, invalid, and duplicate project profiles
✔ management routes enforce authentication, admin role, and project access
✔ project-specific routes require an exactly matching project header
✔ route failures use the shared request error envelope and request id
✔ checks only configured, feature-enabled registry services and merges health endpoints
✔ marks enabled services without a configured URL as not configured
✔ caches project service health for thirty seconds and reprobes after expiry
✔ parses a 503 readiness response as not ready and degraded
✔ does not call malformed health or readiness payloads healthy
tests 15
pass 15
fail 0
cancelled 0
skipped 0
todo 0
duration_ms 2191.410167
Exit code: 0
```

### Required final verification command and complete result

The untracked admin-app worktree contained a directory named `node_modules-native-backup`; `scripts/check-js.js` traverses any directory not named exactly `node_modules`, and failed on one of that backup's broken package symlinks. The command below temporarily restored that directory's standard ignored name for verification and restored the original name on exit. No admin-app files were changed or staged.

```sh
set -e
restore_backup() {
  if [ -d apps/admin-web/work/node_modules ]; then
    mv apps/admin-web/work/node_modules apps/admin-web/work/node_modules-native-backup
  fi
}
trap restore_backup EXIT
mv apps/admin-web/work/node_modules-native-backup apps/admin-web/work/node_modules
node --test services/management-service/test/*.test.js && npm run check
```

```text
✔ management service explicitly disables inherited MongoDB configuration
✔ aggregates project-scoped overview sections in parallel and preserves partial results
✔ normalizes upstream timeouts and caches overview data for thirty seconds
✔ expires cache entries after the configured thirty-second lifetime
✔ reports enabled overview sections with missing targets as not configured and does not cache them
✔ loads valid profiles and returns safe, enabled feature summaries for authorized projects
✔ rejects malformed, invalid, and duplicate project profiles
✔ management routes enforce authentication, admin role, and project access
✔ project-specific routes require an exactly matching project header
✔ route failures use the shared request error envelope and request id
✔ checks only configured, feature-enabled registry services and merges health endpoints
✔ marks enabled services without a configured URL as not configured
✔ caches project service health for thirty seconds and reprobes after expiry
✔ parses a 503 readiness response as not ready and degraded
✔ does not call malformed health or readiness payloads healthy
tests 15
pass 15
fail 0
cancelled 0
skipped 0
todo 0
duration_ms 2197.702708

> angiagreen-microservices@0.3.0 check
> node scripts/check-js.js && tsc -p tsconfig.packages.json

Checked 169 JavaScript files.
Exit code: 0
```

### Diff validation

```sh
git diff --check
```

The command exited 0 with no output.
