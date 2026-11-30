const app = require("./src/app");
const pool = require("./src/config/db");
const { closeEmailQueue } = require("./src/infrastructure/queue/email.queue");
const { closeRedisClient } = require("./src/infrastructure/redis/redis.client");

const PORT = process.env.PORT || 5555;
let httpServer;
let shuttingDown = false;

async function startServer() {
    try {
        if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
            throw new Error("JWT_SECRET must be configured with at least 32 characters");
        }

        // Test kết nối MySQL
        const connection = await pool.getConnection();

        console.log("MySQL connected successfully!");

        connection.release();

        // Start server
        httpServer = app.listen(PORT, () => {
            console.log(`Server running on http://localhost:${PORT}`);
        });

    } catch (error) {
        console.error("Unable to start backend:");
        console.error(error.message);

        process.exit(1);
    }
}

async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Backend shutting down (${signal})`);
    if (httpServer) await new Promise((resolve) => httpServer.close(resolve));
    await Promise.allSettled([closeEmailQueue(), closeRedisClient(), pool.end()]);
    process.exit(0);
}

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));

startServer();
