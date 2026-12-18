const express = require("express");
const router = express.Router();
const authMiddleware = require("../Middleware/authMiddleware");
const {
    addTransaction,
    importTransactions,
    getTransactions,
    updateTransaction,
    deleteTransaction,
    bulkDeleteTransactions,
    bulkUpdateCategory,
    getExpenseAnalytics,
    getBudgets,
    updateBudget,
    deleteBudget
} = require("../controllers/TransactionControllers");

// Transactions CRUD
router.post("/import", authMiddleware, importTransactions);
router.post("/", authMiddleware, addTransaction);
router.get("/", authMiddleware, getTransactions);
router.patch("/bulk/category", authMiddleware, bulkUpdateCategory);
router.delete("/bulk", authMiddleware, bulkDeleteTransactions);
router.patch("/:id", authMiddleware, updateTransaction);
router.delete("/:id", authMiddleware, deleteTransaction);

// Analytics
router.get("/analytics", authMiddleware, getExpenseAnalytics);

// Budgets CRUD
router.get("/budgets", authMiddleware, getBudgets);
router.post("/budgets", authMiddleware, updateBudget);
router.delete("/budgets/:id", authMiddleware, deleteBudget);

module.exports = router;
