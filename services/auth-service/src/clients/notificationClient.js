const { getEnv, requireEnv } = require("@internal/backend-core");

const sendPasswordResetOtp = async ({ to, otp, expiresMinutes, requestId }) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const response = await fetch(
      `${getEnv("NOTIFICATION_SERVICE_URL", "http://localhost:4104")}/internal/password-reset-otp`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-internal-token": requireEnv("INTERNAL_SERVICE_TOKEN"),
          "x-request-id": requestId,
        },
        body: JSON.stringify({ to, otp, expiresMinutes }),
        signal: controller.signal,
      }
    );

    if (!response.ok) {
      throw new Error(`Notification service returned ${response.status}`);
    }
  } finally {
    clearTimeout(timeout);
  }
};

module.exports = { sendPasswordResetOtp };
