const mongoose = require("mongoose");

const UserSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        trim: true,
        maxlength: 100
    },
    email: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        lowercase: true,
        match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    },
    password: {
        type: String,
        required: true
    },
    currency: {
        type: String,
        enum: ["USD", "EUR", "INR", "GBP"],
        default: "INR"
    },
    monthlyBudget: {
        type: Number,
        default: 0
    },
    resetPasswordTokenHash: {
        type: String,
        select: false
    },
    resetPasswordExpires: {
        type: Date,
        select: false
    },
    tokenVersion: {
        type: Number,
        default: 0,
        select: false
    }
}, { timestamps: true });

module.exports = mongoose.model("User", UserSchema);
