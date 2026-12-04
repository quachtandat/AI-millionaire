
const app = require("./src/app");
const pool = require("./src/config/db");
const {
    closeEmailQueue
} = require("./src/infrastructure/queue/email.queue");
const {
    closeRedisClient
} = require("./src/infrastructure/redis/redis.client");

const PORT = process.env.PORT || 5555;
const HOST = "0.0.0.0";

let httpServer;
let shuttingDown = false;

// Health check API
app.get("/health", async (req, res) => {
    let connection;

    try {
        // Kiểm tra MySQL
        connection = await pool.getConnection();
        await connection.ping();

        res.status(200).json({
            success: true,
            message: "Backend is running",
            status: "healthy",
            services: {
                backend: "online",
                mysql: "connected"
            },
            timestamp: new Date().toISOString()
        });

    } catch (error) {
        console.error("Health check failed:", error.message);

        res.status(503).json({
            success: false,
            message: "Backend is not ready",
            status: "unhealthy",
            services: {
                backend: "online",
                mysql: "disconnected"
            },
            timestamp: new Date().toISOString()
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
});

async function startServer() {
    try {
        // Validate JWT_SECRET
        if (
            !process.env.JWT_SECRET ||
            process.env.JWT_SECRET.length < 32
        ) {
            throw new Error(
                "JWT_SECRET must be configured with at least 32 characters"
            );
        }

        // Test MySQL
        const connection = await pool.getConnection();
        await connection.ping();
        connection.release();

        console.log("MySQL connected successfully!");

        // Start HTTP server
        httpServer = app.listen(PORT, HOST, () => {
            console.log(`Server running on ${HOST}:${PORT}`);
        });

        httpServer.on("error", (error) => {
            console.error("HTTP server error:", error);
            shutdown("SERVER_ERROR");
        });

    } catch (error) {
        console.error("Unable to start backend:");
        console.error(error.message);

        await Promise.allSettled([
            closeEmailQueue(),
            closeRedisClient(),
            pool.end()
        ]);

        process.exit(1);
    }
}

// Graceful shutdown
async function shutdown(signal) {
    if (shuttingDown) return;

    shuttingDown = true;

    console.log(`Backend shutting down (${signal})`);

    if (httpServer) {
        await new Promise((resolve) => {
            httpServer.close(resolve);
        });
    }

    await Promise.allSettled([
        closeEmailQueue(),
        closeRedisClient(),
        pool.end()
    ]);

    console.log("Backend shutdown completed");

    process.exit(0);
}

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));

startServer();
