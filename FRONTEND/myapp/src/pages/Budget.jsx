import { useEffect, useMemo, useState } from "react";
import { Bar, Doughnut, Line } from "react-chartjs-2";
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
} from "chart.js";
import {
  FiAlertCircle,
  FiCoffee,
  FiCalendar,
  FiEdit2,
  FiFilm,
  FiGrid,
  FiHeart,
  FiHome,
  FiPlus,
  FiShoppingBag,
  FiTag,
  FiTrash2,
  FiTruck,
  FiX,
  FiZap,
} from "react-icons/fi";
import API from "../api/axios";
import Notification from "../components/Notification";
import { formatCurrency } from "../utils/Currency";
import "./Budget.css";

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Filler,
  Tooltip,
  Legend
);

const BASE_CATEGORIES = [
  "Food",
  "Travel",
  "Bills",
  "Shopping",
  "Entertainment",
  "Healthcare",
  "Others",
];
const CATEGORY_COLORS = [
  "#6366f1",
  "#22c55e",
  "#f59e0b",
  "#06b6d4",
  "#ec4899",
  "#8b5cf6",
  "#f97316",
  "#14b8a6",
  "#ef4444",
  "#64748b",
];
const CATEGORY_ICONS = {
  food: FiCoffee,
  travel: FiTruck,
  bills: FiZap,
  shopping: FiShoppingBag,
  entertainment: FiFilm,
  healthcare: FiHeart,
  home: FiHome,
  others: FiGrid,
};
const DAY_MS = 86400000;

const localDateKey = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const monthKey = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

const transactionDateKey = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : localDateKey(date);
};

const dateInRange = (value, start, end) => {
  const key = transactionDateKey(value);
  return Boolean(key && key >= localDateKey(start) && key <= localDateKey(end));
};

const createPeriod = (mode, selectedMonth, selectedYear) => {
  if (mode === "month") {
    const [year, month] = selectedMonth.split("-").map(Number);
    const start = new Date(year, month - 1, 1);
    const end = new Date(year, month, 0, 23, 59, 59, 999);
    const previousStart = new Date(year, month - 2, 1);
    const previousEnd = new Date(year, month - 1, 0, 23, 59, 59, 999);
    return {
      start,
      end,
      previousStart,
      previousEnd,
      from: localDateKey(previousStart),
      to: localDateKey(end),
      label: start.toLocaleDateString(undefined, { month: "long", year: "numeric" }),
      previousLabel: previousStart.toLocaleDateString(undefined, { month: "long", year: "numeric" }),
    };
  }

  const year = Number(selectedYear);
  const start = new Date(year, 0, 1);
  const end = new Date(year, 11, 31, 23, 59, 59, 999);
  const previousStart = new Date(year - 1, 0, 1);
  const previousEnd = new Date(year - 1, 11, 31, 23, 59, 59, 999);
  return {
    start,
    end,
    previousStart,
    previousEnd,
    from: localDateKey(previousStart),
    to: localDateKey(end),
    label: String(year),
    previousLabel: String(year - 1),
  };
};

const transactionAmount = (transaction) => {
  const amount = Number(transaction.amount);
  return Number.isFinite(amount) ? amount : 0;
};

const sumAmounts = (transactions) =>
  transactions.reduce((total, transaction) => total + transactionAmount(transaction), 0);

const getCategoryIcon = (category) =>
  CATEGORY_ICONS[String(category || "").toLowerCase()] || FiTag;

const periodDayCount = (start, end, now) => {
  if (now < start) return 0;
  const lastDay = now < end ? now : end;
  const first = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const last = new Date(lastDay.getFullYear(), lastDay.getMonth(), lastDay.getDate());
  return Math.max(1, Math.floor((last.getTime() - first.getTime()) / DAY_MS) + 1);
};

function Budget({ user, setUser }) {
  const [now] = useState(() => new Date());
  const [periodMode, setPeriodMode] = useState("month");
  const [selectedMonth, setSelectedMonth] = useState(monthKey(now));
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [transactions, setTransactions] = useState([]);
  const [currentMonthTransactions, setCurrentMonthTransactions] = useState([]);
  const [budgets, setBudgets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [actionError, setActionError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState(null);
  const [budgetCategory, setBudgetCategory] = useState("");
  const [budgetLimit, setBudgetLimit] = useState("");
  const [budgetSaving, setBudgetSaving] = useState(false);
  const [budgetToDelete, setBudgetToDelete] = useState(null);
  const [deleteSaving, setDeleteSaving] = useState(false);
  const [overallLimit, setOverallLimit] = useState(String(user?.monthlyBudget || ""));
  const [overallSaving, setOverallSaving] = useState(false);
  const [overallMessage, setOverallMessage] = useState("");
  const currency = user?.currency || "INR";
  const period = useMemo(
    () => createPeriod(periodMode, selectedMonth, selectedYear),
    [periodMode, selectedMonth, selectedYear]
  );
  const currentMonthStart = useMemo(
    () => new Date(now.getFullYear(), now.getMonth(), 1),
    [now]
  );
  const currentMonthEnd = useMemo(
    () => new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999),
    [now]
  );
  const currentMonthIsInRange =
    period.previousStart <= currentMonthStart && period.end >= currentMonthEnd;

  useEffect(() => {
    let active = true;

    const loadBudgetData = async () => {
      setLoading(true);
      setLoadError("");
      try {
        const requests = [
          API.get("/transactions/budgets"),
          API.get("/transactions", {
            params: {
              from: period.from,
              to: period.to,
              status: "completed",
              sort: "date_asc",
            },
          }),
        ];
        if (!currentMonthIsInRange) {
          requests.push(API.get("/transactions", {
            params: {
              from: localDateKey(currentMonthStart),
              to: localDateKey(currentMonthEnd),
              status: "completed",
              sort: "date_asc",
            },
          }));
        }

        const [budgetsResponse, transactionsResponse, currentMonthResponse] =
          await Promise.all(requests);
        if (!budgetsResponse.data.success || !Array.isArray(budgetsResponse.data.budgets)) {
          throw new Error("The server returned invalid budget data.");
        }
        if (!transactionsResponse.data.success || !Array.isArray(transactionsResponse.data.transactions)) {
          throw new Error("The server returned invalid transaction data.");
        }
        if (
          currentMonthResponse &&
          (!currentMonthResponse.data.success ||
            !Array.isArray(currentMonthResponse.data.transactions))
        ) {
          throw new Error("The server returned invalid current-month transaction data.");
        }

        if (active) {
          setBudgets(budgetsResponse.data.budgets);
          setTransactions(transactionsResponse.data.transactions);
          setCurrentMonthTransactions(
            currentMonthIsInRange
              ? transactionsResponse.data.transactions
              : currentMonthResponse.data.transactions
          );
        }
      } catch (error) {
        console.error("Error loading budget data:", error);
        if (active) {
          setLoadError(
            error.response?.data?.message ||
              error.message ||
              "Unable to load your budgets. Please try again."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    loadBudgetData();
    const handleFocus = () => loadBudgetData();
    window.addEventListener("focus", handleFocus);
    return () => {
      active = false;
      window.removeEventListener("focus", handleFocus);
    };
  }, [period.from, period.to, period.previousStart, period.end, currentMonthStart, currentMonthEnd, currentMonthIsInRange, refreshKey]);

  const selectedTransactions = useMemo(
    () => transactions.filter((transaction) => dateInRange(transaction.date, period.start, period.end)),
    [transactions, period.start, period.end]
  );
  const previousTransactions = useMemo(
    () => transactions.filter((transaction) => dateInRange(transaction.date, period.previousStart, period.previousEnd)),
    [transactions, period.previousStart, period.previousEnd]
  );
  const selectedExpenses = useMemo(
    () => selectedTransactions.filter((transaction) => transaction.type === "expense"),
    [selectedTransactions]
  );
  const previousExpenses = useMemo(
    () => previousTransactions.filter((transaction) => transaction.type === "expense"),
    [previousTransactions]
  );
  const selectedIncome = useMemo(
    () => selectedTransactions.filter((transaction) => transaction.type === "income"),
    [selectedTransactions]
  );
  const previousIncome = useMemo(
    () => previousTransactions.filter((transaction) => transaction.type === "income"),
    [previousTransactions]
  );
  const selectedExpenseTotal = sumAmounts(selectedExpenses);
  const selectedIncomeTotal = sumAmounts(selectedIncome);
  const previousExpenseTotal = sumAmounts(previousExpenses);
  const previousIncomeTotal = sumAmounts(previousIncome);
  const categoryBudgetTotal = budgets.reduce((total, budget) => total + transactionAmount({ amount: budget.limit }), 0);
  const overallMonthlyBudget = Number(user?.monthlyBudget) > 0
    ? Number(user.monthlyBudget)
    : categoryBudgetTotal;
  const periodMultiplier = periodMode === "year" ? 12 : 1;
  const periodBudget = overallMonthlyBudget * periodMultiplier;
  const remainingBudget = periodBudget - selectedExpenseTotal;
  const budgetUtilization = periodBudget > 0 ? (selectedExpenseTotal / periodBudget) * 100 : 0;
  const overspending = periodBudget > 0 ? Math.max(selectedExpenseTotal - periodBudget, 0) : 0;
  const activeBudgets = budgets.filter((budget) => Number(budget.limit) > 0).length;
  const expensesByCategory = useMemo(() => {
    const totals = new Map();
    selectedExpenses.forEach((transaction) => {
      const category = transaction.category || "Uncategorized";
      totals.set(category, (totals.get(category) || 0) + transactionAmount(transaction));
    });
    return totals;
  }, [selectedExpenses]);
  const categoryRows = useMemo(() => {
    const budgetMap = new Map(budgets.map((budget) => [budget.category, budget]));
    const categories = new Set([
      ...budgets.map((budget) => budget.category),
      ...expensesByCategory.keys(),
    ]);
    return [...categories]
      .map((category) => {
        const savedBudget = budgetMap.get(category);
        const monthlyLimit = Number(savedBudget?.limit) || 0;
        const allocated = monthlyLimit * periodMultiplier;
        const spent = expensesByCategory.get(category) || 0;
        return {
          category,
          id: savedBudget?._id,
          monthlyLimit,
          allocated,
          spent,
          remaining: allocated - spent,
          utilization: allocated > 0 ? (spent / allocated) * 100 : spent > 0 ? 100 : 0,
        };
      })
      .sort((first, second) => second.spent - first.spent);
  }, [budgets, expensesByCategory, periodMultiplier]);
  const highestCategory = categoryRows.find((category) => category.spent > 0);
  const budgetWarnings = categoryRows.filter(
    (category) => category.allocated > 0 && category.utilization >= 80
  );
  const elapsedDays = periodDayCount(period.start, period.end, now);
  const dailyAverage = elapsedDays > 0 ? selectedExpenseTotal / elapsedDays : 0;
  const currentMonthSpent = currentMonthTransactions
    .filter((transaction) => {
      const date = new Date(transaction.date);
      return transaction.type === "expense" &&
        date.getFullYear() === now.getFullYear() &&
        date.getMonth() === now.getMonth() &&
        date <= now;
    })
    .reduce((total, transaction) => total + transactionAmount(transaction), 0);
  const monthDays = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const projectedMonthSpend = now.getDate() > 0
    ? (currentMonthSpent / now.getDate()) * monthDays
    : 0;
  const previousPeriodChange = previousExpenseTotal > 0
    ? ((selectedExpenseTotal - previousExpenseTotal) / previousExpenseTotal) * 100
    : selectedExpenseTotal > 0 ? 100 : 0;
  const comparisonLabel = periodMode === "year" ? "previous year" : "previous month";
  const formatMoney = (amount) => formatCurrency(amount, currency);
  const percentLabel = (value) => `${value.toFixed(0)}%`;

  const allCategories = useMemo(() => {
    const names = new Set([
      ...BASE_CATEGORIES,
      ...budgets.map((budget) => budget.category),
      ...transactions.map((transaction) => transaction.category).filter(Boolean),
    ]);
    return [...names].sort((first, second) => first.localeCompare(second));
  }, [budgets, transactions]);

  const summaryCards = [
    {
      label: "Total monthly budget",
      value: overallMonthlyBudget > 0 ? formatMoney(overallMonthlyBudget) : "Set a budget",
      detail: Number(user?.monthlyBudget) > 0 ? "Overall monthly limit" : categoryBudgetTotal > 0 ? "Combined category limits" : "No limit configured",
      color: "indigo",
      icon: FiGrid,
    },
    {
      label: "Amount spent",
      value: formatMoney(selectedExpenseTotal),
      detail: `In ${period.label}`,
      color: "blue",
      icon: FiShoppingBag,
    },
    {
      label: "Remaining budget",
      value: periodBudget > 0 ? formatMoney(remainingBudget) : "Set a budget",
      detail: periodMode === "year" ? "Annualized available balance" : "Available for this month",
      color: periodBudget <= 0 ? "blue" : remainingBudget < 0 ? "red" : "green",
      icon: FiTag,
    },
    {
      label: "Budget utilization",
      value: periodBudget > 0 ? percentLabel(budgetUtilization) : "—",
      detail: periodBudget > 0 ? `of ${formatMoney(periodBudget)} ${periodMode === "year" ? "annual limit" : "monthly limit"}` : "No limit configured",
      color: budgetUtilization >= 100 ? "red" : budgetUtilization >= 80 ? "orange" : "green",
      icon: FiZap,
    },
    {
      label: "Active budgets",
      value: String(activeBudgets),
      detail: "Category limits",
      color: "teal",
      icon: FiGrid,
    },
    {
      label: "Overspending",
      value: periodBudget > 0 ? formatMoney(overspending) : "—",
      detail: periodBudget <= 0 ? "No limit configured" : overspending > 0 ? "Above the selected period limit" : "Within your overall limit",
      color: periodBudget <= 0 ? "blue" : overspending > 0 ? "red" : "green",
      icon: FiAlertCircle,
    },
  ];

  const chartTextColor = typeof window === "undefined"
    ? "#64748b"
    : getComputedStyle(document.body).getPropertyValue("--text-muted").trim() || "#64748b";
  const chartGridColor = typeof window === "undefined"
    ? "rgba(148, 163, 184, 0.2)"
    : getComputedStyle(document.body).getPropertyValue("--input-border").trim() || "rgba(148, 163, 184, 0.2)";
  const currencyTooltip = {
    callbacks: {
      label: (context) => `${context.dataset.label || context.label}: ${formatMoney(context.raw)}`,
    },
  };
  const commonChartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { intersect: false, mode: "index" },
    plugins: {
      legend: {
        position: "bottom",
        labels: { color: chartTextColor, usePointStyle: true, boxWidth: 8, padding: 18 },
      },
      tooltip: currencyTooltip,
    },
    scales: {
      x: { ticks: { color: chartTextColor }, grid: { display: false } },
      y: {
        beginAtZero: true,
        ticks: { color: chartTextColor, callback: (value) => formatMoney(value) },
        grid: { color: chartGridColor },
      },
    },
  };
  const percentChartOptions = {
    ...commonChartOptions,
    plugins: {
      ...commonChartOptions.plugins,
      tooltip: {
        callbacks: {
          label: (context) => `${context.dataset.label}: ${Number(context.raw).toFixed(1)}%`,
        },
      },
    },
    scales: {
      ...commonChartOptions.scales,
      y: {
        beginAtZero: true,
        ticks: { color: chartTextColor, callback: (value) => `${value}%` },
        grid: { color: chartGridColor },
      },
    },
  };

  const budgetVsActualData = {
    labels: categoryRows.map((category) => category.category),
    datasets: [
      {
        label: periodMode === "year" ? "Annual budget" : "Monthly budget",
        data: categoryRows.map((category) => category.allocated),
        backgroundColor: "rgba(99, 102, 241, 0.72)",
        borderRadius: 6,
      },
      {
        label: "Actual spending",
        data: categoryRows.map((category) => category.spent),
        backgroundColor: categoryRows.map((category) =>
          category.allocated <= 0
            ? "rgba(148, 163, 184, 0.78)"
            : category.spent > category.allocated
              ? "rgba(239, 68, 68, 0.82)"
              : "rgba(34, 197, 94, 0.78)"
        ),
        borderRadius: 6,
      },
    ],
  };
  const categorySpendingData = {
    labels: [...expensesByCategory.keys()],
    datasets: [{
      data: [...expensesByCategory.values()],
      backgroundColor: [...expensesByCategory.keys()].map((_, index) =>
        CATEGORY_COLORS[index % CATEGORY_COLORS.length]
      ),
      borderWidth: 0,
      hoverOffset: 6,
    }],
  };

  const dailyBudgetLine = useMemo(() => {
    if (periodMode !== "month") return null;
    const [year, month] = selectedMonth.split("-").map(Number);
    const days = new Date(year, month, 0).getDate();
    const totalsByDay = Array(days).fill(0);
    selectedExpenses.forEach((transaction) => {
      const date = new Date(transaction.date);
      if (date.getFullYear() === year && date.getMonth() === month - 1) {
        totalsByDay[date.getDate() - 1] += transactionAmount(transaction);
      }
    });
    const cumulative = [];
    totalsByDay.reduce((total, amount, index) => {
      cumulative[index] = total + amount;
      return cumulative[index];
    }, 0);
    return {
      labels: Array.from({ length: days }, (_, index) => String(index + 1)),
      values: periodBudget > 0
        ? cumulative.map((amount) => (amount / periodBudget) * 100)
        : cumulative,
    };
  }, [periodMode, selectedMonth, selectedExpenses, periodBudget]);

  const monthlyUtilizationData = useMemo(() => {
    if (periodMode === "month") {
      return {
        labels: dailyBudgetLine?.labels || [],
        datasets: [
          {
            label: periodBudget > 0 ? "Budget used" : "Cumulative spending",
            data: dailyBudgetLine?.values || [],
            borderColor: "#6366f1",
            backgroundColor: "rgba(99, 102, 241, 0.12)",
            fill: true,
            tension: 0.3,
            pointRadius: 0,
            pointHoverRadius: 4,
          },
          ...(periodBudget > 0
            ? [{
              label: "Budget limit",
              data: Array(dailyBudgetLine?.labels.length || 0).fill(100),
              borderColor: "#f59e0b",
              borderDash: [6, 5],
              borderWidth: 2,
              pointRadius: 0,
              fill: false,
            }]
            : []),
        ],
      };
    }

    const year = Number(selectedYear);
    const monthlyExpenses = Array(12).fill(0);
    selectedExpenses.forEach((transaction) => {
      const date = new Date(transaction.date);
      if (date.getFullYear() === year) {
        monthlyExpenses[date.getMonth()] += transactionAmount(transaction);
      }
    });
    return {
      labels: Array.from({ length: 12 }, (_, index) =>
        new Date(year, index, 1).toLocaleDateString(undefined, { month: "short" })
      ),
      datasets: [
        {
          label: periodBudget > 0 ? "Monthly budget used" : "Monthly expenses",
          data: monthlyExpenses.map((amount) =>
            periodBudget > 0 ? (amount / (periodBudget / 12)) * 100 : amount
          ),
          borderColor: "#6366f1",
          backgroundColor: "rgba(99, 102, 241, 0.12)",
          fill: true,
          tension: 0.3,
        },
        ...(periodBudget > 0
          ? [{
            label: "Monthly limit",
            data: Array(12).fill(100),
            borderColor: "#f59e0b",
            borderDash: [6, 5],
            borderWidth: 2,
            pointRadius: 0,
            fill: false,
          }]
          : []),
      ],
    };
  }, [periodMode, selectedYear, selectedExpenses, periodBudget, dailyBudgetLine]);

  const incomeExpenseData = (() => {
    if (periodMode === "month") {
      return {
        labels: [period.previousLabel, period.label],
        datasets: [
          {
            label: "Income",
            data: [previousIncomeTotal, selectedIncomeTotal],
            backgroundColor: "rgba(34, 197, 94, 0.78)",
            borderRadius: 6,
          },
          {
            label: "Expenses",
            data: [previousExpenseTotal, selectedExpenseTotal],
            backgroundColor: "rgba(239, 68, 68, 0.78)",
            borderRadius: 6,
          },
        ],
      };
    }

    const year = Number(selectedYear);
    const monthlyIncome = Array(12).fill(0);
    const monthlyExpenses = Array(12).fill(0);
    selectedTransactions.forEach((transaction) => {
      const date = new Date(transaction.date);
      if (date.getFullYear() !== year) return;
      if (transaction.type === "income") monthlyIncome[date.getMonth()] += transactionAmount(transaction);
      if (transaction.type === "expense") monthlyExpenses[date.getMonth()] += transactionAmount(transaction);
    });
    return {
      labels: Array.from({ length: 12 }, (_, index) =>
        new Date(year, index, 1).toLocaleDateString(undefined, { month: "short" })
      ),
      datasets: [
        { label: "Income", data: monthlyIncome, backgroundColor: "rgba(34, 197, 94, 0.78)", borderRadius: 6 },
        { label: "Expenses", data: monthlyExpenses, backgroundColor: "rgba(239, 68, 68, 0.78)", borderRadius: 6 },
      ],
    };
  })();

  const remainingBudgetData = {
    labels: budgets.map((budget) => budget.category),
    datasets: [{
      label: "Remaining budget",
      data: budgets.map((budget) => {
        const spent = expensesByCategory.get(budget.category) || 0;
        return Number(budget.limit) * periodMultiplier - spent;
      }),
      backgroundColor: budgets.map((budget) => {
        const spent = expensesByCategory.get(budget.category) || 0;
        return spent > Number(budget.limit) * periodMultiplier
          ? "rgba(239, 68, 68, 0.8)"
          : "rgba(34, 197, 94, 0.78)";
      }),
      borderRadius: 6,
    }],
  };
  const remainingChartOptions = {
    ...commonChartOptions,
    indexAxis: "y",
    plugins: { ...commonChartOptions.plugins, legend: { display: false } },
    scales: {
      x: {
        ticks: { color: chartTextColor, callback: (value) => formatMoney(value) },
        grid: { color: chartGridColor },
      },
      y: { ticks: { color: chartTextColor }, grid: { display: false } },
    },
  };
  const doughnutOptions = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: "68%",
    plugins: {
      legend: {
        position: "bottom",
        labels: { color: chartTextColor, usePointStyle: true, boxWidth: 8, padding: 16 },
      },
      tooltip: {
        callbacks: {
          label: (context) => `${context.label}: ${formatMoney(context.raw)}`,
        },
      },
    },
  };

  const openBudgetModal = (budget = null) => {
    setEditingBudget(budget);
    setBudgetCategory(budget?.category || allCategories.find(
      (category) => !budgets.some((saved) => saved.category === category)
    ) || allCategories[0] || "Others");
    setBudgetLimit(budget ? String(budget.limit) : "");
    setActionError("");
    setBudgetModalOpen(true);
  };

  const saveCategoryBudget = async (event) => {
    event.preventDefault();
    const limit = Number(budgetLimit);
    if (!budgetCategory || !Number.isFinite(limit) || limit <= 0) {
      setActionError("Choose a category and enter a budget greater than zero.");
      return;
    }
    if (!editingBudget && budgets.some((budget) => budget.category === budgetCategory)) {
      setActionError("A budget already exists for that category. Edit its existing limit instead.");
      return;
    }

    setBudgetSaving(true);
    setActionError("");
    setActionMessage("");
    try {
      const response = await API.post("/transactions/budgets", { category: budgetCategory, limit });
      if (!response.data.success) throw new Error("The budget could not be saved.");
      setActionMessage(`${budgetCategory} budget ${editingBudget ? "updated" : "created"}.`);
      setBudgetModalOpen(false);
      setRefreshKey((key) => key + 1);
    } catch (error) {
      setActionError(
        error.response?.data?.message || error.message || "Unable to save this budget."
      );
    } finally {
      setBudgetSaving(false);
    }
  };

  const deleteCategoryBudget = async () => {
    if (!budgetToDelete?._id) return;
    setDeleteSaving(true);
    setActionError("");
    setActionMessage("");
    try {
      const response = await API.delete(`/transactions/budgets/${budgetToDelete._id}`);
      if (!response.data.success) throw new Error("The budget could not be deleted.");
      setActionMessage(`${budgetToDelete.category} budget deleted.`);
      setBudgetToDelete(null);
      setRefreshKey((key) => key + 1);
    } catch (error) {
      setActionError(
        error.response?.data?.message || error.message || "Unable to delete this budget."
      );
    } finally {
      setDeleteSaving(false);
    }
  };

  const saveOverallBudget = async (event) => {
    event.preventDefault();
    const monthlyBudget = Number(overallLimit);
    if (!Number.isFinite(monthlyBudget) || monthlyBudget < 0) {
      setOverallMessage("Enter a valid budget amount of zero or more.");
      return;
    }

    setOverallSaving(true);
    setOverallMessage("");
    try {
      const response = await API.put("/user/budget", { monthlyBudget });
      if (!response.data.success || !response.data.user) {
        throw new Error("The overall budget could not be saved.");
      }
      setUser?.(response.data.user);
      setOverallLimit(String(response.data.user.monthlyBudget));
      localStorage.setItem("user", JSON.stringify(response.data.user));
      setOverallMessage("Overall monthly budget saved.");
    } catch (error) {
      setOverallMessage(
        error.response?.data?.message || error.message || "Unable to save the overall budget."
      );
    } finally {
      setOverallSaving(false);
    }
  };

  const monthlyCategoryRows = categoryRows.filter((category) => category.monthlyLimit > 0);
  const budgetInsight = periodBudget <= 0
    ? "Set an overall limit or create category budgets to see utilization insights."
    : budgetUtilization >= 100
      ? `You are ${formatMoney(overspending)} over the selected period budget.`
      : budgetUtilization >= 80
        ? `${percentLabel(budgetUtilization)} of the selected period budget is used. Consider slowing discretionary spending.`
        : `${formatMoney(Math.max(remainingBudget, 0))} remains in your selected period budget.`;

  return (
    <main className="budget-page container-fluid">
      <Notification userId={user?._id || user?.id} />

      <header className="budget-page-header">
        <div>
          <span className="budget-eyebrow">MONEY FLOW · PLANNING</span>
          <h1>Budget overview</h1>
          <p>Plan your limits, track real spending, and stay ahead of your goals.</p>
        </div>
        <button type="button" className="btn btn-primary budget-create-button" onClick={() => openBudgetModal()}>
          <FiPlus aria-hidden="true" /> Create category budget
        </button>
      </header>

      {(actionMessage || actionError) && (
        <div className={`alert ${actionError ? "alert-danger" : "alert-success"} budget-action-alert`} role={actionError ? "alert" : "status"}>
          <span>{actionError || actionMessage}</span>
          <button type="button" className="btn-close" aria-label="Dismiss" onClick={() => { setActionError(""); setActionMessage(""); }} />
        </div>
      )}

      <section className="budget-period-toolbar card" aria-label="Budget period filters">
        <div className="budget-period-switch" role="group" aria-label="Choose budget period">
          <button
            type="button"
            className={periodMode === "month" ? "active" : ""}
            aria-pressed={periodMode === "month"}
            onClick={() => setPeriodMode("month")}
          >
            Monthly
          </button>
          <button
            type="button"
            className={periodMode === "year" ? "active" : ""}
            aria-pressed={periodMode === "year"}
            onClick={() => setPeriodMode("year")}
          >
            Yearly
          </button>
        </div>
        <label className="budget-period-input">
          <span>{periodMode === "month" ? "Selected month" : "Selected year"}</span>
          {periodMode === "month" ? (
            <input
              className="form-control"
              type="month"
              value={selectedMonth}
              onChange={(event) => {
                if (event.target.value) setSelectedMonth(event.target.value);
              }}
              aria-label="Select month"
            />
          ) : (
            <input
              className="form-control"
              type="number"
              min="2000"
              max={now.getFullYear()}
              value={selectedYear}
              onChange={(event) => {
                const year = Number(event.target.value);
                if (year >= 2000 && year <= now.getFullYear()) setSelectedYear(year);
              }}
              aria-label="Select year"
            />
          )}
        </label>
        <p className="budget-period-note">
          {periodMode === "year"
            ? "Yearly budgets use 12× your saved monthly limits."
            : "Category limits are monthly; spending is matched to the selected month."}
        </p>
      </section>

      {loadError && (
        <div className="alert alert-danger budget-load-error" role="alert">
          <span>{loadError}</span>
          <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => setRefreshKey((key) => key + 1)}>
            Try again
          </button>
        </div>
      )}

      {loading ? (
        <div className="budget-loading-grid" role="status" aria-label="Loading budgets">
          {Array.from({ length: 6 }, (_, index) => <div className="budget-skeleton" key={index} />)}
        </div>
      ) : !loadError && (
        <>
          <section className="budget-summary-grid" aria-label="Budget summary">
            {summaryCards.map((card) => {
              const Icon = card.icon;
              return (
                <article className={`budget-summary-card ${card.color}`} key={card.label}>
                  <div className="budget-summary-card-top">
                    <span>{card.label}</span>
                    <span className="budget-summary-icon"><Icon aria-hidden="true" /></span>
                  </div>
                  <strong className="budget-summary-value">{card.value}</strong>
                  <small>{card.detail}</small>
                </article>
              );
            })}
          </section>

          <section className="budget-insight-grid" aria-label="Budget insights">
            <article className={`budget-insight-card ${budgetUtilization >= 100 ? "danger" : budgetUtilization >= 80 ? "warning" : ""}`}>
              <div className="budget-insight-icon"><FiAlertCircle aria-hidden="true" /></div>
              <div>
                <h2>Budget health</h2>
                <p>{budgetInsight}</p>
              </div>
            </article>
            <article className="budget-insight-card">
              <div className="budget-insight-icon"><FiShoppingBag aria-hidden="true" /></div>
              <div>
                <h2>Top spending category</h2>
                <p>
                  {highestCategory
                    ? `${highestCategory.category} · ${formatMoney(highestCategory.spent)}`
                    : "No expenses recorded for this period."}
                </p>
              </div>
            </article>
            <article className="budget-insight-card">
              <div className="budget-insight-icon"><FiZap aria-hidden="true" /></div>
              <div>
                <h2>Average daily spending</h2>
                <p>{formatMoney(dailyAverage)} per day in {period.label}</p>
              </div>
            </article>
            <article className="budget-insight-card">
              <div className="budget-insight-icon"><FiCalendar aria-hidden="true" /></div>
              <div>
                <h2>Projected month-end spending</h2>
                <p>{formatMoney(projectedMonthSpend)} based on current-month pace</p>
              </div>
            </article>
          </section>

          <section className="budget-comparison-strip" aria-label="Previous period comparison">
            <div>
              <span>Spending compared with {comparisonLabel}</span>
              <strong className={previousPeriodChange > 0 ? "negative" : "positive"}>
                {previousExpenseTotal === 0 && selectedExpenseTotal === 0
                  ? "No change"
                  : `${previousPeriodChange > 0 ? "+" : ""}${previousPeriodChange.toFixed(1)}%`}
              </strong>
            </div>
            <p>
              {formatMoney(selectedExpenseTotal)} in {period.label}{" "}
              <span>vs.</span> {formatMoney(previousExpenseTotal)} in {period.previousLabel}
            </p>
          </section>

          {budgetWarnings.length > 0 && (
            <section className="budget-warning-panel" aria-label="Budget limit warnings">
              <div className="budget-warning-heading">
                <FiAlertCircle aria-hidden="true" />
                <div>
                  <h2>Budget limit warnings</h2>
                  <p>These categories have used at least 80% of their selected-period allocation.</p>
                </div>
              </div>
              <div className="budget-warning-list">
                {budgetWarnings.map((category) => (
                  <div className="budget-warning-item" key={category.category}>
                    <span>{category.category}</span>
                    <strong>{percentLabel(category.utilization)}</strong>
                    <span>{category.remaining < 0
                      ? `${formatMoney(Math.abs(category.remaining))} over`
                      : `${formatMoney(category.remaining)} left`}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="row g-4 budget-chart-grid" aria-label="Budget charts">
            <div className="col-12 col-xl-8">
              <article className="card budget-panel h-100">
                <div className="budget-panel-heading">
                  <div>
                    <h2>Budget vs actual spending</h2>
                    <p>{period.label} · category allocations compared with completed expenses</p>
                  </div>
                </div>
                {categoryRows.length ? (
                  <div className="budget-chart-area"><Bar data={budgetVsActualData} options={commonChartOptions} /></div>
                ) : <p className="budget-empty-chart">Create category budgets or add expenses to see this chart.</p>}
              </article>
            </div>
            <div className="col-12 col-xl-4">
              <article className="card budget-panel h-100">
                <div className="budget-panel-heading">
                  <div>
                    <h2>Category spending</h2>
                    <p>Expense distribution for {period.label}</p>
                  </div>
                </div>
                {expensesByCategory.size ? (
                  <div className="budget-chart-area budget-doughnut-area"><Doughnut data={categorySpendingData} options={doughnutOptions} /></div>
                ) : <p className="budget-empty-chart">No expenses in this period.</p>}
              </article>
            </div>
            <div className="col-12 col-xl-6">
              <article className="card budget-panel h-100">
                <div className="budget-panel-heading">
                  <div>
                    <h2>Budget utilization trend</h2>
                    <p>{periodMode === "year" ? "Monthly utilization across the selected year" : "Cumulative utilization by day of the selected month"}</p>
                  </div>
                </div>
                <div className="budget-chart-area">
                  <Line
                    data={monthlyUtilizationData}
                    options={periodBudget > 0 ? percentChartOptions : commonChartOptions}
                  />
                </div>
              </article>
            </div>
            <div className="col-12 col-xl-6">
              <article className="card budget-panel h-100">
                <div className="budget-panel-heading">
                  <div>
                    <h2>Income vs expenses</h2>
                    <p>{periodMode === "year" ? `Monthly comparison for ${period.label}` : `${period.label} compared with ${period.previousLabel}`}</p>
                  </div>
                </div>
                <div className="budget-chart-area">
                  <Bar data={incomeExpenseData} options={commonChartOptions} />
                </div>
              </article>
            </div>
            <div className="col-12">
              <article className="card budget-panel">
                <div className="budget-panel-heading">
                  <div>
                    <h2>Remaining budget by category</h2>
                    <p>Green indicates remaining funds; red indicates an exceeded limit.</p>
                  </div>
                </div>
                {budgets.length ? (
                  <div
                    className="budget-chart-area budget-remaining-chart"
                    style={{ height: `${Math.min(Math.max(budgets.length * 45, 260), 520)}px` }}
                  >
                    <Bar data={remainingBudgetData} options={remainingChartOptions} />
                  </div>
                ) : <p className="budget-empty-chart">Create category budgets to see remaining limits.</p>}
              </article>
            </div>
          </section>

          <section className="card budget-panel budget-category-panel">
            <div className="budget-panel-heading budget-category-heading">
              <div>
                <h2>Category budgets</h2>
                <p>Monthly allocations and spending for {period.label}</p>
              </div>
              <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => openBudgetModal()}>
                <FiPlus aria-hidden="true" /> Add category
              </button>
            </div>

            <form className="budget-overall-form" onSubmit={saveOverallBudget}>
              <div>
                <h3>Overall monthly limit</h3>
                <p>Used for total budget utilization and monthly alerts. Yearly views annualize this amount.</p>
              </div>
              <div className="budget-overall-controls">
                <div className="input-group">
                  <span className="input-group-text">{currency === "INR" ? "₹" : currency}</span>
                  <input
                    className="form-control"
                    type="number"
                    min="0"
                    step="0.01"
                    value={overallLimit}
                    onChange={(event) => setOverallLimit(event.target.value)}
                    aria-label="Overall monthly budget"
                    placeholder="Enter monthly limit"
                  />
                </div>
                <button className="btn btn-primary" type="submit" disabled={overallSaving}>
                  {overallSaving ? "Saving…" : "Save limit"}
                </button>
              </div>
              {overallMessage && <span className="budget-overall-message" role="status">{overallMessage}</span>}
            </form>

            {monthlyCategoryRows.length === 0 ? (
              <div className="budget-empty-state">
                <div className="budget-empty-icon"><FiGrid aria-hidden="true" /></div>
                <h3>No category budgets yet</h3>
                <p>Create a category limit to track spending and receive budget warnings.</p>
                <button type="button" className="btn btn-primary" onClick={() => openBudgetModal()}>
                  <FiPlus aria-hidden="true" /> Create your first budget
                </button>
              </div>
            ) : (
              <div className="table-responsive">
                <table className="table align-middle budget-table">
                  <thead>
                    <tr>
                      <th scope="col">Category</th>
                      <th scope="col">{periodMode === "year" ? "Annual allocation" : "Monthly allocation"}</th>
                      <th scope="col">Spent</th>
                      <th scope="col">Remaining</th>
                      <th scope="col">Utilization</th>
                      <th scope="col" className="text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {monthlyCategoryRows.map((category) => {
                      const Icon = getCategoryIcon(category.category);
                      const progress = Math.min(category.utilization, 100);
                      const state = category.utilization >= 100
                        ? "danger"
                        : category.utilization >= 80 ? "warning" : "healthy";
                      return (
                        <tr key={category.id || category.category}>
                          <td>
                            <div className="budget-category-cell">
                              <span className={`budget-category-icon ${state}`}><Icon aria-hidden="true" /></span>
                              <span>
                                <strong>{category.category}</strong>
                                <small>{category.utilization >= 100 ? "Limit exceeded" : category.utilization >= 80 ? "Near limit" : "On track"}</small>
                              </span>
                            </div>
                          </td>
                          <td>{formatMoney(category.allocated)}</td>
                          <td>{formatMoney(category.spent)}</td>
                          <td className={category.remaining < 0 ? "budget-negative" : "budget-positive"}>
                            {formatMoney(category.remaining)}
                          </td>
                          <td>
                            <div className="budget-progress-cell">
                              <div className="progress" role="progressbar" aria-label={`${category.category} budget used`} aria-valuenow={Math.min(Math.round(category.utilization), 100)} aria-valuemin="0" aria-valuemax="100">
                                <div
                                  className={`progress-bar bg-${state === "healthy" ? "success" : state}`}
                                  style={{ width: `${progress}%` }}
                                />
                              </div>
                              <span>{percentLabel(category.utilization)}</span>
                            </div>
                          </td>
                          <td>
                            <div className="budget-row-actions">
                              <button type="button" className="btn btn-light btn-sm" aria-label={`Edit ${category.category} budget`} onClick={() => openBudgetModal(budgets.find((budget) => budget._id === category.id))}>
                                <FiEdit2 aria-hidden="true" />
                              </button>
                              <button type="button" className="btn btn-light btn-sm danger-action" aria-label={`Delete ${category.category} budget`} onClick={() => setBudgetToDelete(budgets.find((budget) => budget._id === category.id))}>
                                <FiTrash2 aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {budgetModalOpen && (
        <div className="budget-modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !budgetSaving) setBudgetModalOpen(false);
        }}>
          <section className="budget-modal" role="dialog" aria-modal="true" aria-labelledby="budget-modal-title">
            <div className="budget-modal-heading">
              <div>
                <h2 id="budget-modal-title">{editingBudget ? "Edit category budget" : "Create category budget"}</h2>
                <p>Set a monthly amount for this spending category.</p>
              </div>
              <button type="button" className="btn btn-light btn-sm" onClick={() => setBudgetModalOpen(false)} aria-label="Close dialog">
                <FiX aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={saveCategoryBudget}>
              <label className="form-label" htmlFor="budget-category">Category</label>
              <select
                id="budget-category"
                className="form-select mb-3"
                value={budgetCategory}
                disabled={Boolean(editingBudget)}
                onChange={(event) => setBudgetCategory(event.target.value)}
                required
              >
                {allCategories.map((category) => (
                  <option key={category} value={category}>{category}</option>
                ))}
              </select>
              <label className="form-label" htmlFor="budget-limit">Monthly limit</label>
              <div className="input-group mb-2">
                <span className="input-group-text">{currency === "INR" ? "₹" : currency}</span>
                <input
                  id="budget-limit"
                  className="form-control"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={budgetLimit}
                  onChange={(event) => setBudgetLimit(event.target.value)}
                  placeholder="e.g. 5000"
                  required
                />
              </div>
              {actionError && <p className="text-danger small mb-2" role="alert">{actionError}</p>}
              <div className="budget-modal-actions">
                <button type="button" className="btn btn-light" onClick={() => setBudgetModalOpen(false)} disabled={budgetSaving}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={budgetSaving}>
                  {budgetSaving ? "Saving…" : editingBudget ? "Save changes" : "Create budget"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {budgetToDelete && (
        <div className="budget-modal-backdrop" role="presentation">
          <section className="budget-modal budget-confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="delete-budget-title">
            <h2 id="delete-budget-title">Delete {budgetToDelete.category} budget?</h2>
            <p>This removes the category limit. Your transaction history will not be changed.</p>
            <div className="budget-modal-actions">
              <button type="button" className="btn btn-light" onClick={() => setBudgetToDelete(null)} disabled={deleteSaving}>Keep budget</button>
              <button type="button" className="btn btn-danger" onClick={deleteCategoryBudget} disabled={deleteSaving}>
                {deleteSaving ? "Deleting…" : "Delete budget"}
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

export default Budget;
