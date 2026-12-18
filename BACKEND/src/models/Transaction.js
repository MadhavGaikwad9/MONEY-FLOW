const mongoose = require("mongoose");

const TransactionSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },
    title: {
        type: String,
        required: true,
        trim: true
    },
    type: {
        type: String,
        enum: ["income", "expense"],
        required: true
    },
    amount: {
        type: Number,
        required: true,
        min: 0
    },
    category: {
        type: String,
        required: true,
        trim: true
    },
    merchant: {
        type: String,
        trim: true,
        default: ""
    },
    paymentMethod: {
        type: String,
        enum: ["upi", "cash", "credit_card", "debit_card", "bank_transfer", "other"],
        default: "other"
    },
    status: {
        type: String,
        enum: ["completed", "pending", "failed", "cancelled"],
        default: "completed"
    },
    tags: {
        type: [{ type: String, trim: true }],
        default: []
    },
    source: {
        type: String,
        enum: ["manual", "imported"],
        default: "manual"
    },
    description: {
        type: String,
        trim: true
    },
    date: {
        type: Date,
        default: Date.now
    }
}, { timestamps: true });

module.exports = mongoose.model("Transaction", TransactionSchema);
