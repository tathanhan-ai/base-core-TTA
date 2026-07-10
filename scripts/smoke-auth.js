const assert = require("node:assert/strict");

const apiUrl = process.env.API_URL || "http://localhost:4100";
const email = process.env.SMOKE_EMAIL || `auth-smoke-${Date.now()}@example.test`;
const password = process.env.SMOKE_PASSWORD || "AuthSmoke123!";

const request = async (path, { method = "GET", body, token, status = 200 } = {}) => {
  const response = await fetch(`${apiUrl}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json();

  assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(data)}`);
  return data;
};

const run = async () => {
  await request("/api/v1/auth/login", {
    method: "POST",
    body: { email: "invalid", password: "x" },
    status: 400,
  });

  const registered = await request("/api/v1/auth/register", {
    method: "POST",
    body: { name: "Auth Smoke", email, password },
    status: 201,
  });
  assert.equal(registered.user.email, email);
  assert.ok(registered.accessToken);
  assert.ok(registered.refreshToken);

  await request("/api/v1/auth/register", {
    method: "POST",
    body: { name: "Auth Smoke", email, password },
    status: 409,
  });

  await request("/api/v1/auth/me", { token: "invalid", status: 401 });

  const loggedIn = await request("/api/v1/auth/login", {
    method: "POST",
    body: { email, password },
  });
  const me = await request("/api/v1/auth/me", { token: loggedIn.accessToken });
  assert.equal(me.id, registered.user.id);

  await request("/api/v1/auth/admin/login", {
    method: "POST",
    body: { email, password },
    status: 403,
  });

  const refreshed = await request("/api/v1/auth/refresh", {
    method: "POST",
    body: { refreshToken: loggedIn.refreshToken },
  });
  await request("/api/v1/auth/refresh", {
    method: "POST",
    body: { refreshToken: loggedIn.refreshToken },
    status: 401,
  });

  await request("/api/v1/auth/logout", {
    method: "POST",
    token: refreshed.accessToken,
    body: { refreshToken: refreshed.refreshToken },
  });
  await request("/api/v1/auth/refresh", {
    method: "POST",
    body: { refreshToken: refreshed.refreshToken },
    status: 401,
  });
  await request("/api/v1/auth/logout", {
    method: "POST",
    token: registered.accessToken,
    body: { refreshToken: registered.refreshToken },
  });

  await request("/api/v1/auth/forgot-password", {
    method: "POST",
    body: { email },
  });
  await request("/api/v1/notifications/internal/password-reset-otp", {
    method: "POST",
    body: { to: email, otp: "123456", expiresMinutes: 5 },
    status: 404,
  });

  console.log(`Auth smoke passed for ${email}`);
};

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
