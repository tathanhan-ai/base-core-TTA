// Console-only for now (MAIL_PROVIDER=console equivalent). Swap the body of
// sendPasswordResetOtp for a real SMTP/provider call before production.
const sendPasswordResetOtp = async (email, otp) => {
  console.log(`[notification] Password reset OTP for ${email}: ${otp}`);
};

module.exports = { sendPasswordResetOtp };
