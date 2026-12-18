const jwt = require("jsonwebtoken");
const User = require("../models/User");

module.exports = async (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
        return res.status(401).json({ message: "Access denied. No token provided." });
    }

    const parts = authHeader.split(" ");
    if (parts.length !== 2 || parts[0] !== "Bearer") {
        return res.status(401).json({ message: "Token format must be Bearer <token>" });
    }

    const token = parts[1];

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET, {
            issuer: "finance-flow",
            audience: "finance-flow-web"
        });
        const user = await User.findById(decoded.id).select("_id +tokenVersion");
        if (!user) {
            return res.status(401).json({ message: "Invalid or expired session." });
        }
        if (Number(decoded.tokenVersion || 0) !== Number(user.tokenVersion || 0)) {
            return res.status(401).json({ message: "Invalid or expired session." });
        }
        req.user = { id: user._id.toString() };
        next();
    } catch (error) {
        res.status(401).json({ message: "Invalid or expired token." });
    }
};