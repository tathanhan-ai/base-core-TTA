# Task 7 report — management gateway and deployment

## Scope delivered

- Added `MANAGEMENT_SERVICE_URL` to the API Gateway and proxied `/api/v1/management/*` to the management service while retaining the existing public `internal` path block.
- Added `management-service` to development Compose at port `4108`, bound to `127.0.0.1` only, with a health check, required internal upstream URLs, and a read-only `./projects:/app/projects:ro` mount.
- Added production Compose overrides that require the JWT and internal-service tokens and reset the management port. Production Compose exposes only `api-gateway`.
- Documented port `4108`, added the gateway environment example, and created `scripts/smoke-management.js`.

## TDD and verification evidence

1. The gateway smoke script was created before the proxy route. Its initial run could not reach the stopped core stack and failed with `ECONNREFUSED`; the planned pre-wiring 404 was therefore not observable in this environment.
2. After Compose startup, `node scripts/smoke-management.js` passed through port `4100`. It verified authorized-project intersection, overview/services access, cross-project `403`s, blocked management internal paths (`404`), and a stopped optional service (`content`) reported as `unreachable`.
3. Focused checks passed:

   ```sh
   npm --workspace @angiagreen-ms/api-gateway run check
   node scripts/check-js.js
   docker compose config --quiet
   docker compose --env-file .env.production.example -f docker-compose.yml -f docker-compose.prod.yml config --quiet
   ```

4. The production rendered configuration was checked programmatically: `Production public services: api-gateway`.

## Concerns

- The smoke script depends on Docker Compose and mutates local smoke data by bootstrapping users; it is intended for the integration environment, not a unit-test runner.
- The management service itself is delivered in its preceding commit (`209b00c`); this commit contains only Task 7 routing/deployment and smoke changes.

## P1 review follow-up — CI management smoke

### Exact changes

- Added the root `smoke:management` script: `node scripts/smoke-management.js`.
- Regenerated `package-lock.json` root workspace metadata; it now includes the `@angiagreen-ms/management-service` workspace link and package metadata.
- Added `management-service` to the Core CI `docker compose up` command.
- Added `npm run smoke:management` immediately after the existing `smoke:auth` step, preserving the auth rate-limiter reset that precedes both authentication-dependent smoke checks.

### Verification outputs

The first local invocation of `npm run smoke:management` returned the expected auth limiter response from the already-used smoke environment:

```text
AssertionError [ERR_ASSERTION]: POST /api/v1/auth/admin/login: {"message":"Too many authentication attempts","code":"RATE_LIMITED"}
429 !== 200
```

After `docker compose restart auth-service && sleep 3`, the focused smoke completed successfully:

```text
> angiagreen-microservices@0.3.0 smoke:management
> node scripts/smoke-management.js

{"status":"passed","superAdminId":"user-347885de-bf02-43e8-87e3-7c0be089c457","scopedAdminId":"user-7de30004-bdb5-4c54-bb2d-3b2345060a47","primaryProjectId":"anti-scam","secondaryProjectId":"projectos","unreachableService":"content"}
```

```text
> angiagreen-microservices@0.3.0 check
> node scripts/check-js.js && tsc -p tsconfig.packages.json

Checked 167 JavaScript files.
```

```text
core-ci.yml: valid YAML
```

`docker compose config --quiet` and `git diff --check` both exited with status `0` and no output. The initial Node YAML check could not run because `js-yaml` is not a project dependency; Ruby's built-in YAML parser was used for the successful focused workflow syntax validation instead.

Final combined verification repeated `npm run check`, YAML parsing, Compose rendering, whitespace validation, and the smoke command; it exited with status `0`. Its management-smoke output was:

```text
{"status":"passed","superAdminId":"user-0107d4d2-55dc-4e20-9422-0af7e4321728","scopedAdminId":"user-930eeb60-e604-41f4-a1d2-1761650b961c","primaryProjectId":"anti-scam","secondaryProjectId":"projectos","unreachableService":"content"}
```
