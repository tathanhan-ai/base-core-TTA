const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");

const apiUrl = process.env.API_URL || "http://localhost:4100";
const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const password = "CoreSmoke123!";

const request = async (
  path,
  { method = "GET", body, token, headers = {}, status = 200 } = {}
) => {
  const response = await fetch(`${apiUrl}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  assert.equal(response.status, status, `${method} ${path}: ${text}`);
  return data;
};

const register = (email, name) =>
  request("/api/v1/auth/register", {
    method: "POST",
    body: { email, name, password },
    status: 201,
  });

const promoteToSuperAdmin = (email) => {
  const result = spawnSync("docker", [
    "compose", "exec", "-T",
    "-e", `SUPER_ADMIN_EMAIL=${email}`,
    "-e", `SUPER_ADMIN_PASSWORD=${password}`,
    "-e", "SUPER_ADMIN_NAME=Core Admin",
    "-e", "SUPER_ADMIN_PROJECT_IDS=core-smoke",
    "auth-service", "npm", "run", "bootstrap:super-admin",
  ], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || result.stdout);
};

const run = async () => {
  await Promise.all([
    request("/health"),
    request("/api/v1/settings/public", { headers: { "x-project-id": "core-smoke" } }),
    request("/api/v1/settings/public", {
      headers: { "x-project-id": "unprovisioned-project" },
      status: 404,
    }),
  ]);
  await request("/api/v1/users/me", { status: 401 });

  const adminEmail = `core-admin-${suffix}@example.test`;
  const scopedAdminEmail = `core-scoped-admin-${suffix}@example.test`;
  const targetEmail = `core-target-${suffix}@example.test`;
  const registeredAdmin = await register(adminEmail, "Core Admin");
  const registeredScopedAdmin = await register(scopedAdminEmail, "Core Scoped Admin");
  const registeredTarget = await register(targetEmail, "Core Target");
  const customerToken = registeredAdmin.accessToken;
  const targetToken = registeredTarget.accessToken;

  const initialProfile = await request("/api/v1/users/me", { token: customerToken });
  assert.equal(initialProfile.userId, registeredAdmin.user.id);
  assert.equal(initialProfile.email, adminEmail);

  const updatedProfile = await request("/api/v1/users/me", {
    method: "PUT",
    token: customerToken,
    body: { name: "Core Admin Updated", locale: "vi", timezone: "Asia/Bangkok" },
  });
  assert.equal(updatedProfile.name, "Core Admin Updated");

  const withAddress = await request("/api/v1/users/me/addresses", {
    method: "POST",
    token: customerToken,
    body: {
      label: "Home",
      name: "Core Admin",
      phone: "0900000000",
      address: "1 Test Street",
      city: "Ho Chi Minh City",
      district: "District 1",
      ward: "Ward 1",
      isDefault: true,
    },
    status: 201,
  });
  assert.equal(withAddress.addresses.length, 1);

  const withFavorite = await request("/api/v1/users/me/favorites", {
    method: "POST",
    token: customerToken,
    body: { productId: "product-smoke" },
    status: 201,
  });
  assert.deepEqual(withFavorite.favoriteProductIds, ["product-smoke"]);

  const withPayment = await request("/api/v1/users/me/payment-methods", {
    method: "POST",
    token: customerToken,
    body: { type: "card", label: "Smoke card", provider: "test", last4: "4242", isDefault: true },
    status: 201,
  });
  assert.equal(withPayment.paymentMethods[0].last4, "4242");
  assert.equal("cardNumber" in withPayment.paymentMethods[0], false);

  await request("/api/v1/settings/admin", {
    method: "PUT",
    token: customerToken,
    headers: { "x-project-id": "core-smoke" },
    body: { siteName: "Forbidden" },
    status: 403,
  });
  await request("/api/v1/rbac/roles", { token: customerToken, status: 403 });

  promoteToSuperAdmin(adminEmail);
  await request("/api/v1/users/me", { token: customerToken, status: 401 });
  const adminSession = await request("/api/v1/auth/admin/login", {
    method: "POST",
    body: { email: adminEmail, password },
  });
  const adminToken = adminSession.accessToken;

  await request(`/api/v1/auth/admin/users/${registeredScopedAdmin.user.id}/access`, {
    method: "PATCH",
    token: adminToken,
    body: { role: "admin", projectIds: ["core-smoke"] },
  });
  await request("/api/v1/users/me", { token: registeredScopedAdmin.accessToken, status: 401 });
  const scopedAdminSession = await request("/api/v1/auth/admin/login", {
    method: "POST",
    body: { email: scopedAdminEmail, password },
  });
  const scopedAdminToken = scopedAdminSession.accessToken;

  await request("/api/v1/settings/admin", {
    method: "PUT",
    token: scopedAdminToken,
    headers: { "x-project-id": "default" },
    body: { siteName: "Cross-project forbidden" },
    status: 403,
  });
  await request(`/api/v1/auth/admin/users/${registeredTarget.user.id}/access`, {
    method: "PATCH",
    token: scopedAdminToken,
    body: { role: "admin", projectIds: ["core-smoke"] },
    status: 403,
  });

  await request("/api/v1/settings/admin", {
    method: "PUT",
    token: adminToken,
    headers: { "x-project-id": "unprovisioned-project" },
    body: { siteName: "Not allowed" },
    status: 404,
  });
  const systemRole = await request("/api/v1/rbac/roles", {
    method: "POST",
    token: adminToken,
    body: { key: `system-${suffix}`, name: "System role", system: true },
    status: 201,
  });
  assert.equal(systemRole.system, true);
  await request("/api/v1/rbac/roles", {
    method: "POST",
    token: scopedAdminToken,
    body: { key: `forbidden-system-${suffix}`, name: "Forbidden system role", system: true },
    status: 403,
  });
  await request("/api/v1/rbac/roles", {
    method: "POST",
    token: adminToken,
    body: { key: "invalid/role", name: "Invalid role" },
    status: 400,
  });

  const adminProfiles = await request("/api/v1/users/admin/users?page=1&limit=20", {
    token: adminToken,
  });
  assert.ok(adminProfiles.items.some((profile) => profile.userId === registeredAdmin.user.id));

  const authUsers = await request("/api/v1/auth/admin/users?page=1&limit=20", {
    token: adminToken,
  });
  assert.ok(authUsers.items.some((user) => user.id === registeredTarget.user.id));
  await request(`/api/v1/auth/admin/users/${registeredAdmin.user.id}/status`, {
    method: "PATCH",
    token: adminToken,
    body: { status: "locked" },
    status: 409,
  });

  await request(`/api/v1/auth/admin/users/${registeredTarget.user.id}/status`, {
    method: "PATCH",
    token: adminToken,
    body: { status: "locked" },
  });
  await request("/api/v1/auth/login", {
    method: "POST",
    body: { email: targetEmail, password },
    status: 403,
  });
  await request("/api/v1/users/me", { token: targetToken, status: 403 });

  const projectHeaders = { "x-project-id": "core-smoke" };
  const savedSettings = await request("/api/v1/settings/admin", {
    method: "PUT",
    token: scopedAdminToken,
    headers: projectHeaders,
    body: {
      siteName: "Core Smoke",
      locales: ["vi", "en"],
      defaultLocale: "vi",
      features: { auth: true, rbac: true },
      seo: { title: "Core Smoke Title" },
    },
  });
  assert.equal(savedSettings.siteName, "Core Smoke");
  const publicSettings = await request("/api/v1/settings/public", { headers: projectHeaders });
  assert.equal(publicSettings.features.auth, true);
  assert.equal(publicSettings.seo.title, "Core Smoke Title");

  const roleKey = `core-reviewer-${suffix}`.toLowerCase();
  const role = await request("/api/v1/rbac/roles", {
    method: "POST",
    token: adminToken,
    body: {
      key: roleKey,
      name: "Core Reviewer",
      permissionKeys: ["reports.read", "reports.review"],
    },
    status: 201,
  });
  assert.equal(role.key, roleKey);

  const assigned = await request(`/api/v1/rbac/users/${registeredAdmin.user.id}/roles`, {
    method: "PUT",
    token: adminToken,
    body: { roles: [roleKey] },
  });
  assert.deepEqual(assigned.roles, [roleKey]);

  const permissions = await request("/api/v1/rbac/me/permissions", { token: adminToken });
  assert.ok(permissions.permissionKeys.includes("reports.review"));
  const permissionCheck = await request("/api/v1/rbac/me/check", {
    method: "POST",
    token: adminToken,
    body: { permission: "reports.review" },
  });
  assert.equal(permissionCheck.allowed, true);

  const audit = await request("/api/v1/audit/logs?page=1&limit=20", { token: adminToken });
  assert.ok(audit.items.some((entry) => entry.action === "role.create"));
  assert.ok(audit.items.some((entry) => entry.action === "user_roles.set"));

  await request("/api/v1/rbac/roles", {
    method: "POST",
    token: adminToken,
    body: { key: roleKey, name: "Duplicate" },
    status: 409,
  });
  await request("/api/v1/rbac/internal/audit", {
    method: "POST",
    body: { actorId: "external", action: "invalid", resource: "test" },
    status: 404,
  });
  await request("/api/v1/auth/internal/introspect", { method: "POST", status: 404 });

  console.log(
    JSON.stringify({
      status: "passed",
      adminUserId: registeredAdmin.user.id,
      targetUserId: registeredTarget.user.id,
      projectId: "core-smoke",
      roleKey,
    })
  );
};

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
