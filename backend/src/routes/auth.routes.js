const express = require("express");

const authController = require("../controllers/auth.controller");

const {
    authenticateToken
} = require("../middleware/auth.middleware");

const router = express.Router();
const { createRateLimiter } = require("../middleware/rate-limit.middleware");

const authRateLimit = createRateLimiter({ windowMs: 60_000, max: 10 });
router.post("/register", authRateLimit, authController.register);

router.post("/login", authRateLimit, authController.login);

router.get(
    "/me",
    authenticateToken,
    authController.getMe
);

module.exports = router;
