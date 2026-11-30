const express = require("express");
const cors = require("cors");

const pool = require("./config/db");
const authRoutes = require("./routes/auth.routes");
const categoryRoutes = require("./routes/category.routes");
const questionRoutes = require("./routes/question.routes");

const gameRoutes = require("./routes/game.routes");
const userRoutes = require("./routes/user.routes");

const aiQuestionRoutes = require("./routes/ai-question.routes");
const { errorHandler } = require("./middleware/error.middleware");

const app = express();

// Browser origins are configured per deployment. Native mobile requests may omit Origin.
const allowedOrigins = (process.env.CORS_ORIGINS || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
app.use(cors({
    origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
        return callback(null, false);
    }
}));
app.use(express.json({ limit: "1mb" }));

// Authentication routes
app.use("/api/auth", authRoutes);

app.use("/api/categories",categoryRoutes);

app.use( "/api/questions", questionRoutes);

app.use("/api/games", gameRoutes);

app.use("/api/users", userRoutes);

// AI Question routes
app.use("/api/ai/questions", aiQuestionRoutes);
// Home
app.get("/", (req, res) => {
    res.json({
        message: "AI Millionaire API is running"
    });
});

app.use(errorHandler);

module.exports = app;
