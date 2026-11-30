const express = require("express");

const router = express.Router();

const { authenticateToken } = require("../middleware/auth.middleware");

const { requireAdmin } = require("../middleware/admin.middleware");
const { createRateLimiter } = require("../middleware/rate-limit.middleware");

const { generateQuestions, getAIDraftQuestions, approveAIQuestion, rejectAIQuestion } = require("../controllers/ai-question.controller");

router.post("/generate", authenticateToken, requireAdmin,
  createRateLimiter({ windowMs: 60_000, max: 5, keyGenerator: (req) => req.user.userId }),
  generateQuestions );

router.get("/draft", authenticateToken, requireAdmin, getAIDraftQuestions );

router.post("/:id/approve", authenticateToken, requireAdmin, approveAIQuestion );

router.post("/:id/reject", authenticateToken, requireAdmin, rejectAIQuestion );

module.exports = router;
