const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const nodemailer = require("nodemailer");
const User = require("../models/User");

const normalizeEmail = (email) => String(email || "").trim().toLowerCase();

const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

const isStrongPassword = (password) =>
    typeof password === "string" &&
    password.length >= 8 &&
    /[a-z]/.test(password) &&
    /[A-Z]/.test(password) &&
    /\d/.test(password);

const publicUser = (user) => ({
    id: user._id,
    name: user.name,
    email: user.email,
    currency: user.currency,
    monthlyBudget: user.monthlyBudget
});

const createToken = (user) => jwt.sign(
    {
        id: user._id.toString(),
        tokenVersion: Number(user.tokenVersion || 0)
    },
    process.env.JWT_SECRET,
    { expiresIn: "7d", issuer: "finance-flow", audience: "finance-flow-web" }
);

const createResetTransport = () => {
    if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
        return null;
    }

    return nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT || 587),
        secure: String(process.env.SMTP_SECURE || "false").toLowerCase() === "true",
        auth: {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS
        }
    });
};

// Register User
exports.register = async (req, res) => {
    try {
        const { name, email, password, confirmPassword } = req.body;
        const normalizedEmail = normalizeEmail(email);
        const normalizedName = String(name || "").trim();

        if (!normalizedName || !normalizedEmail || !password) {
            return res.status(400).json({ message: "Please fill in all fields" });
        }
        if (normalizedName.length > 100) {
            return res.status(400).json({ message: "Name must be 100 characters or fewer" });
        }
        if (!isValidEmail(normalizedEmail)) {
            return res.status(400).json({ message: "Please enter a valid email address" });
        }
        if (!isStrongPassword(password)) {
            return res.status(400).json({
                message: "Password must be at least 8 characters and include uppercase, lowercase, and a number"
            });
        }
        if (confirmPassword !== undefined && confirmPassword !== password) {
            return res.status(400).json({ message: "Passwords do not match" });
        }

        // Check if user exists
        const existingUser = await User.findOne({ email: normalizedEmail });
        if (existingUser) {
            return res.status(409).json({ message: "An account already exists with this email" });
        }

        // Hash password
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        // Create User
        const user = await User.create({
            name: normalizedName,
            email: normalizedEmail,
            password: hashedPassword
        });
        const token = createToken(user);

        res.status(201).json({
            success: true,
            token,
            user: publicUser(user)
        });

    } catch (error) {
        if (error && error.code === 11000) {
            return res.status(409).json({ message: "An account already exists with this email" });
        }
        console.error("Registration failed:", error.message);
        res.status(500).json({ message: "Unable to create account. Please try again." });
    }
};

// Login User
exports.login = async (req, res) => {
    try {
        const { email, password } = req.body;
        const normalizedEmail = normalizeEmail(email);

        if (!normalizedEmail || !password) {
            return res.status(400).json({ message: "Please provide email and password" });
        }
        if (!isValidEmail(normalizedEmail)) {
            return res.status(400).json({ message: "Please enter a valid email address" });
        }

        // Find user
        const user = await User.findOne({ email: normalizedEmail }).select("+tokenVersion");
        if (!user) {
            return res.status(401).json({ message: "Invalid email or password" });
        }

        // Compare password
        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.status(401).json({ message: "Invalid email or password" });
        }

        const token = createToken(user);

        res.json({
            success: true,
            token,
            user: publicUser(user)
        });

    } catch (error) {
        console.error("Login failed:", error.message);
        res.status(500).json({ message: "Unable to sign in. Please try again." });
    }
};

// Get current user profile
exports.getMe = async (req, res) => {
    try {
        const user = await User.findById(req.user.id).select("-password");
        if (!user) {
            return res.status(404).json({ message: "User not found" });
        }
        res.json({
            success: true,
            user
        });
    } catch (error) {
        console.error("User profile lookup failed:", error.message);
        res.status(500).json({ message: "Unable to load account information" });
    }
};

exports.forgotPassword = async (req, res) => {
    try {
        const email = normalizeEmail(req.body.email);
        if (!isValidEmail(email)) {
            return res.status(400).json({ message: "Please enter a valid email address" });
        }

        const transport = createResetTransport();
        if (!transport) {
            return res.status(503).json({
                message: "Password reset email is not configured. Please contact support."
            });
        }

        const user = await User.findOne({ email });
        if (user) {
            const rawToken = crypto.randomBytes(32).toString("hex");
            const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");

            user.resetPasswordTokenHash = tokenHash;
            user.resetPasswordExpires = new Date(Date.now() + 30 * 60 * 1000);
            await user.save();

            const frontendUrl = (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, "");
            const resetUrl = `${frontendUrl}/reset-password/${encodeURIComponent(rawToken)}`;
            const from = process.env.SMTP_FROM || process.env.SMTP_USER;

            await transport.sendMail({
                from,
                to: user.email,
                subject: "Reset your Finance Flow password",
                text: `Reset your Finance Flow password using this link: ${resetUrl}\n\nThis link expires in 30 minutes.`,
                html: `<p>Reset your Finance Flow password:</p><p><a href="${resetUrl}">Reset password</a></p><p>This link expires in 30 minutes.</p>`
            }).catch(async (emailError) => {
                user.resetPasswordTokenHash = undefined;
                user.resetPasswordExpires = undefined;
                await user.save();
                throw emailError;
            });
        }

        res.json({
            success: true,
            message: "If an account exists for that email, a password reset link has been sent."
        });
    } catch (error) {
        console.error("Password reset request failed:", error.message);
        res.status(500).json({ message: "Unable to process password reset request. Please try again." });
    }
};

exports.resetPassword = async (req, res) => {
    try {
        const { token, password, confirmPassword } = req.body;
        if (!token) {
            return res.status(400).json({ message: "Password reset token is required" });
        }
        if (!password) {
            return res.status(400).json({ message: "New password is required" });
        }
        if (confirmPassword !== undefined && confirmPassword !== password) {
            return res.status(400).json({ message: "Passwords do not match" });
        }
        if (!isStrongPassword(password)) {
            return res.status(400).json({
                message: "Password must be at least 8 characters and include uppercase, lowercase, and a number"
            });
        }

        const tokenHash = crypto.createHash("sha256").update(String(token)).digest("hex");
        const user = await User.findOne({
            resetPasswordTokenHash: tokenHash,
            resetPasswordExpires: { $gt: new Date() }
        }).select("+resetPasswordTokenHash +resetPasswordExpires");

        if (!user) {
            return res.status(400).json({ message: "Reset link is invalid or has expired" });
        }

        user.password = await bcrypt.hash(password, 12);
        user.resetPasswordTokenHash = undefined;
        user.resetPasswordExpires = undefined;
        user.tokenVersion = Number(user.tokenVersion || 0) + 1;
        await user.save();

        res.json({ success: true, message: "Password updated successfully. Please sign in." });
    } catch (error) {
        console.error("Password reset failed:", error.message);
        res.status(500).json({ message: "Unable to reset password. Please try again." });
    }
};

exports.logout = async (req, res) => {
    try {
        const user = await User.findById(req.user.id).select("+tokenVersion");
        if (!user) {
            return res.status(404).json({ message: "User not found" });
        }
        user.tokenVersion = Number(user.tokenVersion || 0) + 1;
        await user.save();
        res.json({ success: true, message: "Signed out successfully" });
    } catch (error) {
        console.error("Logout failed:", error.message);
        res.status(500).json({ message: "Unable to complete sign out" });
    }
};