const nodemailer = require("nodemailer");
const { AppError, getEnv, getNumberEnv, requireEnv } = require("@internal/backend-core");

let transporter;

const getTransporter = () => {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: requireEnv("EMAIL_HOST"),
      port: getNumberEnv("EMAIL_PORT", 465),
      secure: getEnv("EMAIL_SECURE", "true") === "true",
      auth: {
        user: requireEnv("EMAIL_USER"),
        pass: requireEnv("EMAIL_PASSWORD"),
      },
    });
  }

  return transporter;
};

const sendPasswordResetOtp = async ({ to, otp, expiresMinutes }) => {
  const provider = getEnv("MAIL_PROVIDER", "disabled").toLowerCase();
  const appName = getEnv("MAIL_APP_NAME", "Internal Platform");

  if (provider === "console") {
    if (getEnv("NODE_ENV") === "production") {
      throw new AppError("Console mail provider is disabled in production", 500, "MAIL_CONFIG_INVALID");
    }

    console.info(JSON.stringify({ event: "password_reset_otp", to, otp, expiresMinutes }));
    return;
  }

  if (provider !== "smtp") {
    throw new AppError("Mail provider is disabled", 503, "MAIL_PROVIDER_DISABLED");
  }

  const user = requireEnv("EMAIL_USER");
  await getTransporter().sendMail({
    from: getEnv("EMAIL_FROM", user),
    to,
    subject: `${appName} password reset code`,
    text: `Your ${appName} password reset code is ${otp}. It expires in ${expiresMinutes} minutes.`,
  });
};

module.exports = { sendPasswordResetOtp };
