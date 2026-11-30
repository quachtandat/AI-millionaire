const express = require("express");

const authController = require("../controllers/auth.controller");

const {
    authenticateToken
} = require("../middleware/auth.middleware");

const router = express.Router();
const { createRedisRateLimiter } = require("../middleware/redis-rate-limit.middleware");

const authRateLimit = createRedisRateLimiter({ scope: "auth", windowMs: 60_000, max: 10 });
const otpRequestRateLimit = createRedisRateLimiter({ scope: "otp-request", windowMs: 60_000, max: 5 });
const otpVerifyRateLimit = createRedisRateLimiter({ scope: "otp-verify", windowMs: 60_000, max: 10 });
router.post("/register", authRateLimit, authController.register);
router.post("/login", authRateLimit, authController.login);
router.post("/verify-email", otpVerifyRateLimit, authController.verifyEmail);
router.post("/resend-verification", otpRequestRateLimit, authController.resendVerification);
router.post("/password/forgot", otpRequestRateLimit, authController.requestPasswordReset);
router.post("/password/reset", otpVerifyRateLimit, authController.resetPassword);
router.post("/google", authRateLimit, authController.googleLogin);
router.post("/google/link", authenticateToken, authController.linkGoogle);

router.get(
    "/me",
    authenticateToken,
    authController.getMe
);
router.get("/providers", authenticateToken, authController.getProviders);

module.exports = router;
