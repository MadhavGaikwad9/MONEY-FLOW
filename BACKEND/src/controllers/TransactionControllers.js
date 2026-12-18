const Transaction = require("../models/Transaction");
const Budget = require("../models/Budget");
const User = require("../models/User");
const mongoose = require("mongoose");
const { checkBudgetAlert } = require("../services/notificationServices");

const PAYMENT_METHODS = ["upi", "cash", "credit_card", "debit_card", "bank_transfer", "other"];
const TRANSACTION_STATUSES = ["completed", "pending", "failed", "cancelled"];

const isValidTags = (tags) =>
    tags === undefined ||
    (Array.isArray(tags) && tags.length <= 12 &&
        tags.every((tag) => typeof tag === "string" && tag.trim().length <= 40));

const transactionFingerprint = (transaction) => [
    transaction.type,
    String(transaction.title || "").trim().toLowerCase(),
    Number(transaction.amount).toFixed(2),
    new Date(transaction.date).toISOString().slice(0, 10)
].join("|");

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const parseDateRange = (query) => {
    const dateFilter = {};
    for (const [key, boundary] of [["from", "start"], ["to", "end"]]) {
        if (!query[key]) continue;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(query[key])) {
            return { error: `${key} must be a date in YYYY-MM-DD format.` };
        }
        const date = new Date(`${query[key]}T${boundary === "start" ? "00:00:00.000" : "23:59:59.999"}Z`);
        if (Number.isNaN(date.getTime())) return { error: `Invalid ${key} date.` };
        dateFilter[boundary === "start" ? "$gte" : "$lte"] = date;
    }
    if (dateFilter.$gte && dateFilter.$lte && dateFilter.$gte > dateFilter.$lte) {
        return { error: "The start date must be on or before the end date." };
    }
    return { dateFilter };
};

const getDateRangeAnalytics = async (userId, dateFilter) => {
    const [result] = await Transaction.aggregate([
        {
            $match: {
                userId: new mongoose.Types.ObjectId(userId),
                ...(Object.keys(dateFilter).length ? { date: dateFilter } : {})
            }
        },
        {
            $facet: {
                summary: [{
                    $group: {
                        _id: null,
                        totalIncome: {
                            $sum: {
                                $cond: [{
                                    $and: [
                                        { $eq: ["$type", "income"] },
                                        { $eq: [{ $ifNull: ["$status", "completed"] }, "completed"] }
                                    ]
                                }, "$amount", 0]
                            }
                        },
                        totalExpenses: {
                            $sum: {
                                $cond: [{
                                    $and: [
                                        { $eq: ["$type", "expense"] },
                                        { $eq: [{ $ifNull: ["$status", "completed"] }, "completed"] }
                                    ]
                                }, "$amount", 0]
                            }
                        },
                        totalTransactions: { $sum: 1 }
                    }
                }],
                categoryBreakdown: [
                    { $match: { type: "expense", $expr: { $eq: [{ $ifNull: ["$status", "completed"] }, "completed"] } } },
                    { $group: { _id: "$category", total: { $sum: "$amount" } } },
                    { $sort: { total: -1 } }
                ],
                paymentMethodBreakdown: [
                    { $match: { $expr: { $eq: [{ $ifNull: ["$status", "completed"] }, "completed"] } } },
                    { $group: { _id: "$paymentMethod", total: { $sum: "$amount" } } },
                    { $sort: { total: -1 } }
                ],
                dailyExpenses: [
                    { $match: { type: "expense", $expr: { $eq: [{ $ifNull: ["$status", "completed"] }, "completed"] } } },
                    { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$date" } }, total: { $sum: "$amount" } } },
                    { $sort: { _id: -1 } },
                    { $limit: 62 },
                    { $sort: { _id: 1 } }
                ],
                weeklyExpenses: [
                    { $match: { type: "expense", $expr: { $eq: [{ $ifNull: ["$status", "completed"] }, "completed"] } } },
                    { $group: { _id: { year: { $isoWeekYear: "$date" }, week: { $isoWeek: "$date" } }, total: { $sum: "$amount" } } },
                    { $sort: { "_id.year": -1, "_id.week": -1 } },
                    { $limit: 16 },
                    { $sort: { "_id.year": 1, "_id.week": 1 } }
                ],
                monthlyTotals: [
                    { $group: {
                        _id: { year: { $year: "$date" }, month: { $month: "$date" } },
                        income: { $sum: { $cond: [{ $and: [{ $eq: ["$type", "income"] }, { $eq: [{ $ifNull: ["$status", "completed"] }, "completed"] }] }, "$amount", 0] } },
                        expenses: { $sum: { $cond: [{ $and: [{ $eq: ["$type", "expense"] }, { $eq: [{ $ifNull: ["$status", "completed"] }, "completed"] }] }, "$amount", 0] } }
                    } },
                    { $sort: { "_id.year": -1, "_id.month": -1 } },
                    { $limit: 12 }
                ]
            }
        }
    ]);

    const summary = result.summary[0] || {
        totalIncome: 0,
        totalExpenses: 0,
        totalTransactions: 0
    };

    return {
        summary: {
            ...summary,
            netBalance: summary.totalIncome - summary.totalExpenses
        },
        analytics: {
            categoryBreakdown: result.categoryBreakdown,
            paymentMethodBreakdown: result.paymentMethodBreakdown,
            dailyExpenses: result.dailyExpenses,
            weeklyExpenses: result.weeklyExpenses,
            monthlyTotals: result.monthlyTotals.reverse()
        }
    };
};

const checkMonthlyBudgetAlerts = async (userId, affectedCategories) => {
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const endOfMonth = new Date();
    endOfMonth.setMonth(endOfMonth.getMonth() + 1);
    endOfMonth.setDate(0);
    endOfMonth.setHours(23, 59, 59, 999);

    const totals = await Transaction.aggregate([
        {
            $match: {
                userId: new mongoose.Types.ObjectId(userId),
                type: "expense",
                date: { $gte: startOfMonth, $lte: endOfMonth },
                $or: [{ status: "completed" }, { status: { $exists: false } }]
            }
        },
        { $group: { _id: "$category", total: { $sum: "$amount" } } }
    ]);

    const affected = new Set(affectedCategories);
    const budgets = affected.size
        ? await Budget.find({ userId, category: { $in: [...affected] } })
        : [];
    for (const budget of budgets) {
        const categoryTotal = totals.find((item) => item._id === budget.category);
        checkBudgetAlert(userId, budget.category, categoryTotal?.total || 0, budget.limit);
    }

    const user = await User.findById(userId);
    if (user && user.monthlyBudget > 0) {
        const overallSpent = totals.reduce((sum, item) => sum + item.total, 0);
        checkBudgetAlert(userId, "Overall Monthly", overallSpent, user.monthlyBudget);
    }
};

// Add Transaction (Income or Expense)
exports.addTransaction = async (req, res) => {
    try {
        const body = req.body || {};
        const {
            title, amount, category, type, description, date, merchant,
            paymentMethod, status, tags, source
        } = body;

        if (
            typeof title !== "string" || !title.trim() || title.trim().length > 120 ||
            typeof category !== "string" || !category.trim() || category.trim().length > 60 ||
            !Number.isFinite(Number(amount)) || Number(amount) <= 0 ||
            !["income", "expense"].includes(type)
        ) {
            return res.status(400).json({ message: "Provide a title (up to 120 characters), category (up to 60 characters), positive amount, and valid transaction type." });
        }
        if ((merchant && (typeof merchant !== "string" || merchant.trim().length > 100)) ||
            (description && (typeof description !== "string" || description.trim().length > 1000))) {
            return res.status(400).json({ message: "Merchant or notes exceed the allowed length." });
        }
        if (paymentMethod && !PAYMENT_METHODS.includes(paymentMethod)) {
            return res.status(400).json({ message: "Invalid payment method." });
        }
        if (status && !TRANSACTION_STATUSES.includes(status)) {
            return res.status(400).json({ message: "Invalid transaction status." });
        }
        if (source && !["manual", "imported"].includes(source)) {
            return res.status(400).json({ message: "Invalid transaction source." });
        }
        if (!isValidTags(tags)) {
            return res.status(400).json({ message: "Tags must be a list of up to 12 items, each no longer than 40 characters." });
        }
        if (date && Number.isNaN(new Date(date).getTime())) {
            return res.status(400).json({ message: "Invalid transaction date." });
        }

        const transaction = await Transaction.create({
            userId: req.user.id,
            title: title.trim(),
            amount: Number(amount),
            category: category.trim(),
            type,
            description: typeof description === "string" ? description.trim() : "",
            merchant: typeof merchant === "string" ? merchant.trim() : "",
            paymentMethod: paymentMethod || "other",
            status: status || "completed",
            tags: tags || [],
            source: source || "manual",
            date: date || new Date()
        });

        // Trigger real-time budget checking if it is an expense
        if (type === "expense" && transaction.status === "completed") {
            await checkMonthlyBudgetAlerts(req.user.id, [category]);
        }

        res.status(201).json({
            success: true,
            transaction
        });

    } catch (error) {
        if (error.name === "ValidationError") {
            return res.status(400).json({ message: error.message });
        }
        res.status(500).json({ message: error.message });
    }
};

exports.importTransactions = async (req, res) => {
    const transactions = req.body && req.body.transactions;
    if (!Array.isArray(transactions) || transactions.length < 1 || transactions.length > 100) {
        return res.status(400).json({ message: "Import between 1 and 100 transactions per request." });
    }

    try {
        const normalized = [];
        for (const [index, item] of transactions.entries()) {
            if (
                !item || typeof item.title !== "string" || !item.title.trim() || item.title.trim().length > 120 ||
                typeof item.category !== "string" || !item.category.trim() || item.category.trim().length > 60 ||
                !Number.isFinite(Number(item.amount)) || Number(item.amount) <= 0 ||
                !["income", "expense"].includes(item.type) ||
                Number.isNaN(new Date(item.date).getTime())
            ) {
                return res.status(400).json({ message: `Invalid transaction data on import row ${index + 1}.` });
            }
            if ((item.merchant && (typeof item.merchant !== "string" || item.merchant.trim().length > 100)) ||
                (item.description && (typeof item.description !== "string" || item.description.trim().length > 1000))) {
                return res.status(400).json({ message: `Merchant or notes exceed the limit on import row ${index + 1}.` });
            }
            if (item.paymentMethod && !PAYMENT_METHODS.includes(item.paymentMethod)) {
                return res.status(400).json({ message: `Invalid payment method on import row ${index + 1}.` });
            }
            if (item.status && !TRANSACTION_STATUSES.includes(item.status)) {
                return res.status(400).json({ message: `Invalid status on import row ${index + 1}.` });
            }
            if (!isValidTags(item.tags)) {
                return res.status(400).json({ message: `Invalid tags on import row ${index + 1}.` });
            }

            normalized.push({
                userId: req.user.id,
                title: item.title.trim(),
                amount: Number(item.amount),
                category: item.category.trim(),
                type: item.type,
                date: new Date(item.date),
                merchant: typeof item.merchant === "string" ? item.merchant.trim() : "",
                paymentMethod: item.paymentMethod || "other",
                status: item.status || "completed",
                description: typeof item.description === "string" ? item.description.trim() : "",
                tags: item.tags || [],
                source: "imported"
            });
        }

        const candidates = normalized.map((item) => {
            const start = new Date(item.date);
            start.setUTCHours(0, 0, 0, 0);
            const end = new Date(start);
            end.setUTCDate(end.getUTCDate() + 1);
            return {
                type: item.type,
                title: { $regex: `^${escapeRegex(item.title)}$`, $options: "i" },
                amount: item.amount,
                date: { $gte: start, $lt: end }
            };
        });
        const existing = await Transaction.find({
            userId: req.user.id,
            $or: candidates
        }).select("title amount type date").lean();
        const fingerprints = new Set(existing.map(transactionFingerprint));
        const unique = normalized.filter((item) => {
            const fingerprint = transactionFingerprint(item);
            if (fingerprints.has(fingerprint)) return false;
            fingerprints.add(fingerprint);
            return true;
        });

        const created = unique.length ? await Transaction.insertMany(unique) : [];
        const affectedExpenseCategories = [...new Set(
            created
                .filter((transaction) => transaction.type === "expense" && transaction.status === "completed")
                .map((transaction) => transaction.category)
        )];
        if (affectedExpenseCategories.length) {
            await checkMonthlyBudgetAlerts(req.user.id, affectedExpenseCategories);
        }
        res.status(201).json({
            success: true,
            importedCount: created.length,
            skippedDuplicates: normalized.length - created.length
        });
    } catch (error) {
        if (error.name === "ValidationError" || error.name === "CastError") {
            return res.status(400).json({ message: error.message });
        }
        res.status(500).json({ message: error.message });
    }
};

// Get Transactions (with filtering and search)
exports.getTransactions = async (req, res) => {
    try {
        const {
            type, category, search, merchant, paymentMethod, status,
            minAmount, maxAmount, sort = "date_desc"
        } = req.query;
        const { dateFilter, error: dateError } = parseDateRange(req.query);
        if (dateError) return res.status(400).json({ message: dateError });

        const query = { userId: req.user.id };
        if (Object.keys(dateFilter).length) query.date = dateFilter;

        if (type) {
            if (!["income", "expense"].includes(type)) {
                return res.status(400).json({ message: "Invalid transaction type." });
            }
            query.type = type;
        }
        if (category) query.category = category;
        const compatibilityFilters = [];
        if (paymentMethod) {
            if (!PAYMENT_METHODS.includes(paymentMethod)) {
                return res.status(400).json({ message: "Invalid payment method." });
            }
            if (paymentMethod === "other") {
                compatibilityFilters.push({
                    $or: [{ paymentMethod: "other" }, { paymentMethod: { $exists: false } }]
                });
            } else {
                query.paymentMethod = paymentMethod;
            }
        }
        if (status) {
            if (!TRANSACTION_STATUSES.includes(status)) {
                return res.status(400).json({ message: "Invalid transaction status." });
            }
            if (status === "completed") {
                compatibilityFilters.push({
                    $or: [{ status: "completed" }, { status: { $exists: false } }]
                });
            } else {
                query.status = status;
            }
        }
        if (compatibilityFilters.length) query.$and = compatibilityFilters;
        if (search || merchant) {
            const searchText = String(search || merchant).trim().slice(0, 100);
            const escaped = searchText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const titleOrMerchant = { $regex: escaped, $options: "i" };
            query.$or = search && merchant
                ? [{ title: titleOrMerchant }, { merchant: titleOrMerchant }]
                : search
                    ? [{ title: titleOrMerchant }, { merchant: titleOrMerchant }]
                    : [{ merchant: titleOrMerchant }];
        }
        const amountFilter = {};
        for (const [key, operator] of [["minAmount", "$gte"], ["maxAmount", "$lte"]]) {
            if (req.query[key] === undefined || req.query[key] === "") continue;
            const value = Number(req.query[key]);
            if (!Number.isFinite(value) || value < 0) {
                return res.status(400).json({ message: `${key} must be a non-negative number.` });
            }
            amountFilter[operator] = value;
        }
        if (amountFilter.$gte !== undefined && amountFilter.$lte !== undefined && amountFilter.$gte > amountFilter.$lte) {
            return res.status(400).json({ message: "Minimum amount cannot exceed maximum amount." });
        }
        if (Object.keys(amountFilter).length) query.amount = amountFilter;

        const sortOptions = {
            date_desc: { date: -1, _id: -1 },
            date_asc: { date: 1, _id: 1 },
            amount_desc: { amount: -1, date: -1 },
            amount_asc: { amount: 1, date: -1 }
        };
        if (!sortOptions[sort]) return res.status(400).json({ message: "Invalid sort order." });

        const paginated = req.query.page !== undefined || req.query.pageSize !== undefined;
        let page;
        let pageSize;
        if (paginated) {
            page = Number(req.query.page || 1);
            pageSize = Number(req.query.pageSize || 20);
            if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
                return res.status(400).json({ message: "Page must be positive and pageSize must be between 1 and 100." });
            }
        }

        const count = await Transaction.countDocuments(query);
        let findQuery = Transaction.find(query).sort(sortOptions[sort]);
        if (paginated) findQuery = findQuery.skip((page - 1) * pageSize).limit(pageSize);
        const data = await findQuery.lean();
        data.forEach((transaction) => {
            transaction.merchant = transaction.merchant || "";
            transaction.paymentMethod = transaction.paymentMethod || "other";
            transaction.status = transaction.status || "completed";
            transaction.tags = transaction.tags || [];
            transaction.source = transaction.source || "manual";
        });

        if (!paginated) {
            return res.json({ success: true, transactions: data });
        }

        const dateAnalytics = await getDateRangeAnalytics(req.user.id, dateFilter);
        res.json({
            success: true,
            transactions: data,
            pagination: {
                page,
                pageSize,
                total: count,
                pages: Math.ceil(count / pageSize)
            },
            ...dateAnalytics
        });

    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.updateTransaction = async (req, res) => {
    try {
        const body = req.body || {};
        const allowed = ["title", "amount", "category", "type", "description", "date", "merchant", "paymentMethod", "status", "tags"];
        const update = {};
        for (const field of allowed) {
            if (body[field] !== undefined) update[field] = body[field];
        }
        if (!Object.keys(update).length) {
            return res.status(400).json({ message: "At least one transaction field is required." });
        }
        if (update.title !== undefined &&
            (typeof update.title !== "string" || !update.title.trim() || update.title.trim().length > 120)) {
            return res.status(400).json({ message: "Title must contain 1 to 120 characters." });
        }
        if (update.category !== undefined &&
            (typeof update.category !== "string" || !update.category.trim() || update.category.trim().length > 60)) {
            return res.status(400).json({ message: "Category must contain 1 to 60 characters." });
        }
        if (update.merchant !== undefined && (typeof update.merchant !== "string" || update.merchant.trim().length > 100)) {
            return res.status(400).json({ message: "Merchant must be 100 characters or fewer." });
        }
        if (update.description !== undefined && (typeof update.description !== "string" || update.description.trim().length > 1000)) {
            return res.status(400).json({ message: "Notes must be 1000 characters or fewer." });
        }
        if (update.amount !== undefined && (!Number.isFinite(Number(update.amount)) || Number(update.amount) <= 0)) {
            return res.status(400).json({ message: "Amount must be greater than zero." });
        }
        if (update.type !== undefined && !["income", "expense"].includes(update.type)) {
            return res.status(400).json({ message: "Invalid transaction type." });
        }
        if (update.paymentMethod !== undefined && !PAYMENT_METHODS.includes(update.paymentMethod)) {
            return res.status(400).json({ message: "Invalid payment method." });
        }
        if (update.status !== undefined && !TRANSACTION_STATUSES.includes(update.status)) {
            return res.status(400).json({ message: "Invalid transaction status." });
        }
        if (update.tags !== undefined && !isValidTags(update.tags)) {
            return res.status(400).json({ message: "Invalid tags." });
        }
        if (update.date !== undefined && Number.isNaN(new Date(update.date).getTime())) {
            return res.status(400).json({ message: "Invalid transaction date." });
        }
        if (typeof update.title === "string") update.title = update.title.trim();
        if (typeof update.category === "string") update.category = update.category.trim();
        if (typeof update.merchant === "string") update.merchant = update.merchant.trim();
        if (typeof update.description === "string") update.description = update.description.trim();
        if (update.amount !== undefined) update.amount = Number(update.amount);

        const transaction = await Transaction.findOneAndUpdate(
            { _id: req.params.id, userId: req.user.id },
            { $set: update },
            { new: true, runValidators: true }
        );
        if (!transaction) return res.status(404).json({ message: "Transaction not found." });
        res.json({ success: true, transaction });
    } catch (error) {
        if (error.name === "ValidationError" || error.name === "CastError") {
            return res.status(400).json({ message: error.message });
        }
        res.status(500).json({ message: error.message });
    }
};

exports.bulkDeleteTransactions = async (req, res) => {
    const ids = req.body && req.body.ids;
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > 100 || ids.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
        return res.status(400).json({ message: "Provide between 1 and 100 valid transaction IDs." });
    }
    try {
        const result = await Transaction.deleteMany({
            userId: req.user.id,
            _id: { $in: ids }
        });
        res.json({ success: true, deletedCount: result.deletedCount });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.bulkUpdateCategory = async (req, res) => {
    const ids = req.body && req.body.ids;
    const category = req.body && req.body.category;
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > 100 ||
        ids.some((id) => !mongoose.Types.ObjectId.isValid(id)) ||
        typeof category !== "string" || !category.trim() || category.trim().length > 60) {
        return res.status(400).json({ message: "Provide valid transaction IDs and a category." });
    }
    try {
        const result = await Transaction.updateMany(
            { userId: req.user.id, _id: { $in: ids } },
            { $set: { category: category.trim() } },
            { runValidators: true }
        );
        res.json({ success: true, updatedCount: result.modifiedCount });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Delete Transaction
exports.deleteTransaction = async (req, res) => {
    try {
        const transaction = await Transaction.findOneAndDelete({
            _id: req.params.id,
            userId: req.user.id
        });

        if (!transaction) {
            return res.status(404).json({ message: "Transaction not found" });
        }

        res.json({
            success: true,
            message: "Transaction deleted successfully",
            id: req.params.id
        });

    } catch (error) {
        if (error.name === "CastError") {
            return res.status(400).json({ message: "Invalid transaction ID." });
        }
        res.status(500).json({ message: error.message });
    }
};

// Expense Analytics (by Category & Monthly progression)
exports.getExpenseAnalytics = async (req, res) => {
    try {
        // Aggregated category spending for Pie Chart
        const categoryAnalytics = await Transaction.aggregate([
            {
                $match: {
                    userId: req.user.id,
                    type: "expense"
                }
            },
            {
                $group: {
                    _id: "$category",
                    total: { $sum: "$amount" }
                }
            },
            {
                $sort: { total: -1 }
            }
        ]);

        // Monthly totals for current year for Bar Chart (6 months)
        const sixMonthsAgo = new Date();
        sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5);
        sixMonthsAgo.setDate(1);
        sixMonthsAgo.setHours(0, 0, 0, 0);

        const monthlyAnalytics = await Transaction.aggregate([
            {
                $match: {
                    userId: req.user.id,
                    type: "expense",
                    date: { $gte: sixMonthsAgo }
                }
            },
            {
                $group: {
                    _id: {
                        year: { $year: "$date" },
                        month: { $month: "$date" }
                    },
                    total: { $sum: "$amount" }
                }
            },
            {
                $sort: { "_id.year": 1, "_id.month": 1 }
            }
        ]);

        res.status(200).json({
            success: true,
            categoryAnalytics,
            monthlyAnalytics
        });

    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Budgets endpoints inside transaction controller
exports.getBudgets = async (req, res) => {
    try {
        const budgets = await Budget.find({ userId: req.user.id });
        res.json({
            success: true,
            budgets
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.updateBudget = async (req, res) => {
    try {
        const { category, limit } = req.body;
        if (!category || typeof limit !== "number" || limit < 0) {
            return res.status(400).json({ message: "Invalid budget payload" });
        }

        const budget = await Budget.findOneAndUpdate(
            { userId: req.user.id, category },
            { limit },
            { new: true, upsert: true }
        );

        res.json({
            success: true,
            budget
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.deleteBudget = async (req, res) => {
    try {
        const budget = await Budget.findOneAndDelete({
            _id: req.params.id,
            userId: req.user.id
        });

        if (!budget) {
            return res.status(404).json({ message: "Budget not found" });
        }

        res.json({
            success: true,
            message: "Budget limit cleared",
            id: req.params.id
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};