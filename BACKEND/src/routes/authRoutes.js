const express = require("express");
const router = express.Router();
const { rateLimit } = require("express-rate-limit");
const {
    register,
    login,
    getMe,
    forgotPassword,
    resetPassword,
    logout
} = require("../controllers/authController");
const authMiddleware = require("../Middleware/authMiddleware");

const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { message: "Too many login attempts. Please try again later." }
});

const passwordResetLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { message: "Too many password reset attempts. Please try again later." }
});

// POST /api/auth/register
router.post("/register", register);

// POST /api/auth/login
router.post("/login", loginLimiter, login);

// GET /api/auth/me
router.get("/me", authMiddleware, getMe);

router.post("/forgot-password", passwordResetLimiter, forgotPassword);
router.post("/reset-password", passwordResetLimiter, resetPassword);
router.post("/logout", authMiddleware, logout);

module.exports = router;
