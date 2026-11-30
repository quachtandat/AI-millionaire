const authService = require("../services/auth.service");
const pool = require("../config/db");

async function register(req, res) {
    try {
        const {
            username,
            email,
            password
        } = req.body;

        const normalizedUsername = typeof username === "string" ? username.trim() : "";
        const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
        const validationErrors = {};
        if (normalizedUsername.length < 3 || normalizedUsername.length > 50) validationErrors.username = "Must be 3–50 characters";
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || normalizedEmail.length > 100) validationErrors.email = "Must be a valid email up to 100 characters";
        if (typeof password !== "string" || password.length < 8 || Buffer.byteLength(password, "utf8") > 72) validationErrors.password = "Must be at least 8 characters and no more than 72 UTF-8 bytes";
        if (Object.keys(validationErrors).length) {
            return res.status(400).json({
                success: false,
                message: "Invalid registration data",
                errors: validationErrors
            });
        }

        // Đăng ký user
        const user = await authService.registerUser(
            normalizedUsername,
            normalizedEmail,
            password
        );

        return res.status(201).json({
            success: true,
            message: "Register successfully",
            data: user
        });

    } catch (error) {
        if (error.code !== "ER_DUP_ENTRY") console.error("Registration failed:", error.code || error.message);

        return res.status(400).json({
            success: false,
            message: error.message
        });
    }
}

async function login(req, res) {
    try {
        const {
            email,
            password
        } = req.body;

        // Validate input
        if (typeof email !== "string" || !email.trim() || typeof password !== "string" || !password) {
            return res.status(400).json({
                success: false,
                message: "Email and password are required"
            });
        }

        // Login
        const result = await authService.loginUser(
            email.trim().toLowerCase(),
            password
        );

        return res.status(200).json({
            success: true,
            message: "Login successfully",
            data: result
        });

    } catch (error) {
        if (error.message !== "Invalid email or password") console.error("Login failed:", error.code || error.message);

        return res.status(401).json({
            success: false,
            message: error.message
        });
    }
}

async function getMe(req, res) {
    try {
        const userId = req.user.userId;

        const [users] = await pool.query(
            `SELECT
                id,
                username,
                email,
                avatar_url,
                role,
                created_at
             FROM users
             WHERE id = ?`,
            [userId]
        );

        if (users.length === 0) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        res.json({
            success: true,
            data: users[0]
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            success: false,
            message: "Server error"
        });
    }
}

module.exports = {
    register,
    login,
    getMe
};
