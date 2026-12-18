import React from "react";
import { Bar, Chart, Doughnut, Line } from "react-chartjs-2";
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
import API from "../api/axios";
import { formatCurrency } from "../utils/Currency";
import {
  calculateFinanceAnalytics,
  calculatePercentChange,
} from "../utils/financeAnalytics";
import "./Analytics.css";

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

const DATE_RANGES = [
  { label: "7 days", value: 7 },
  { label: "30 days", value: 30 },
  { label: "90 days", value: 90 },
  { label: "6 months", value: 180 },
  { label: "All time", value: 0 },
];

const CHART_COLORS = ["#6366f1", "#22c55e", "#f59e0b", "#06b6d4", "#ec4899", "#8b5cf6", "#f97316"];

const formatDate = (date) => new Date(`${date}T00:00:00`).toLocaleDateString(undefined, {
  month: "short",
  day: "numeric",
});

const createDate = (value, endOfDay = false) => {
  if (!value) return undefined;
  const date = new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00"}`);
  return Number.isNaN(date.getTime()) ? undefined : date;
};

function Analytics({ user }) {
  const [transactions, setTransactions] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const [rangeDays, setRangeDays] = React.useState(180);
  const [startDate, setStartDate] = React.useState("");
  const [endDate, setEndDate] = React.useState("");
  const [reloadKey, setReloadKey] = React.useState(0);
  const currency = user?.currency || "INR";
  const budget = Number(user?.monthlyBudget) || 0;
  const hasCustomRange = Boolean(startDate || endDate);
  const invalidDateRange = Boolean(startDate && endDate && startDate > endDate);

  React.useEffect(() => {
    let active = true;

    const fetchTransactions = async () => {
      setLoading(true);
      setError("");
      try {
        const response = await API.get("/transactions");
        if (!response.data.success || !Array.isArray(response.data.transactions)) {
          throw new Error("The server returned invalid transaction data.");
        }
        if (active) setTransactions(response.data.transactions);
      } catch (err) {
        console.error("Error loading analytics:", err);
        if (active) {
          setError(
            err.response?.data?.message ||
              err.message ||
              "Unable to load analytics. Please try again."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchTransactions();
    return () => {
      active = false;
    };
  }, [reloadKey]);

  const analytics = React.useMemo(() => {
    if (invalidDateRange) return null;
    return calculateFinanceAnalytics(transactions, {
      rangeDays: hasCustomRange ? 0 : rangeDays,
      startDate: createDate(startDate),
      endDate: createDate(endDate, true),
      endAtNow: true,
      monthlyWithinRange: true,
    });
  }, [transactions, rangeDays, startDate, endDate, hasCustomRange, invalidDateRange]);

  const fmt = (value) => formatCurrency(value, currency);
  const themeColor = (property, fallback) => {
    if (typeof window === "undefined") return fallback;
    return getComputedStyle(document.body).getPropertyValue(property).trim() || fallback;
  };
  const chartTextColor = themeColor("--text-muted", "#64748b");
  const chartGridColor = themeColor("--input-border", "rgba(148, 163, 184, 0.25)");
  const currencyTooltip = {
    callbacks: {
      label: (context) => `${context.dataset.label || ""}: ${fmt(context.raw)}`,
    },
  };
  const currencyAxis = {
    beginAtZero: true,
    ticks: { color: chartTextColor, callback: (value) => fmt(value) },
    grid: { color: chartGridColor },
  };
  const baseOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: "bottom",
        labels: { color: chartTextColor, usePointStyle: true, boxWidth: 8, padding: 18 },
      },
      tooltip: currencyTooltip,
    },
    scales: {
      x: { ticks: { color: chartTextColor }, grid: { display: false } },
      y: currencyAxis,
    },
  };
  const dailyOptions = {
    ...baseOptions,
    plugins: {
      ...baseOptions.plugins,
      legend: { display: false },
      tooltip: currencyTooltip,
    },
    scales: {
      ...baseOptions.scales,
      x: {
        ...baseOptions.scales.x,
        ticks: {
          color: chartTextColor,
          maxRotation: 0,
          autoSkip: true,
          maxTicksLimit: 9,
        },
      },
    },
  };
  const savingsOptions = {
    ...baseOptions,
    plugins: {
      ...baseOptions.plugins,
      tooltip: {
        callbacks: {
          label: (context) => `${context.dataset.label}: ${Number(context.raw).toFixed(1)}%`,
        },
      },
    },
    scales: {
      ...baseOptions.scales,
      y: {
        beginAtZero: true,
        ticks: { color: chartTextColor, callback: (value) => `${value}%` },
        grid: { color: chartGridColor },
      },
    },
  };

  const monthlySpendingData = {
    labels: analytics?.months.map((month) => month.label) || [],
    datasets: [
      {
        type: "bar",
        label: "Spending",
        data: analytics?.months.map((month) => month.expense) || [],
        backgroundColor: "rgba(239, 68, 68, 0.78)",
        borderRadius: 6,
        order: 2,
      },
      ...(budget > 0
        ? [{
          type: "line",
          label: "Monthly limit",
          data: analytics?.months.map(() => budget) || [],
          borderColor: "#f59e0b",
          borderDash: [6, 5],
          pointRadius: 0,
          borderWidth: 2,
          order: 1,
        }]
        : []),
    ],
  };
  const incomeExpenseData = {
    labels: analytics?.months.map((month) => month.label) || [],
    datasets: [
      {
        label: "Income",
        data: analytics?.months.map((month) => month.income) || [],
        backgroundColor: "rgba(34, 197, 94, 0.78)",
        borderRadius: 6,
      },
      {
        label: "Expenses",
        data: analytics?.months.map((month) => month.expense) || [],
        backgroundColor: "rgba(239, 68, 68, 0.78)",
        borderRadius: 6,
      },
    ],
  };
  const dailySpendingData = {
    labels: analytics?.dailyExpenses.map((item) => formatDate(item.date)) || [],
    datasets: [{
      label: "Daily spending",
      data: analytics?.dailyExpenses.map((item) => item.total) || [],
      borderColor: "#6366f1",
      backgroundColor: "rgba(99, 102, 241, 0.12)",
      fill: true,
      tension: 0.35,
      pointRadius: 2,
      pointHoverRadius: 5,
    }],
  };
  const savingsData = {
    labels: analytics?.months.map((month) => month.label) || [],
    datasets: [{
      label: "Savings rate",
      data: analytics?.months.map((month) => month.rate) || [],
      borderColor: "#06b6d4",
      backgroundColor: "rgba(6, 182, 212, 0.12)",
      fill: true,
      tension: 0.35,
      pointRadius: 3,
      pointHoverRadius: 5,
    }],
  };
  const categoryData = {
    labels: analytics?.categories.map((category) => category.name) || [],
    datasets: [{
      data: analytics?.categories.map((category) => category.value) || [],
      backgroundColor: analytics?.categories.map((_, index) => CHART_COLORS[index % CHART_COLORS.length]) || [],
      borderWidth: 0,
      hoverOffset: 6,
    }],
  };
  const weekdayLabels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const weekdayData = {
    labels: weekdayLabels,
    datasets: [{
      label: "Spending",
      data: analytics?.weekday || [],
      backgroundColor: weekdayLabels.map((_, index) => index === 6 ? "#f59e0b" : "rgba(99, 102, 241, 0.72)"),
      borderRadius: 6,
    }],
  };
  const weekdayOptions = {
    ...baseOptions,
    plugins: { ...baseOptions.plugins, legend: { display: false } },
  };

  const summaryCards = analytics ? [
    { label: "Income", value: fmt(analytics.income), change: calculatePercentChange(analytics.income, analytics.previousIncome), color: "positive" },
    { label: "Expenses", value: fmt(analytics.expense), change: calculatePercentChange(analytics.expense, analytics.previousExpense), color: "negative", invert: true },
    { label: "Net balance", value: fmt(analytics.net), change: calculatePercentChange(analytics.net, analytics.previousNet), color: analytics.net >= 0 ? "positive" : "negative" },
    { label: "Savings rate", value: `${analytics.savingsRate.toFixed(1)}%`, change: analytics.savingsRate - analytics.previousSavingsRate, color: analytics.savingsRate >= 20 ? "positive" : "neutral", isRate: true },
  ] : [];

  const selectRange = (value) => {
    setRangeDays(value);
    setStartDate("");
    setEndDate("");
  };

  return (
    <main className="analytics-page">
      <header className="analytics-header">
        <div>
          <span className="analytics-eyebrow">FINANCIAL INSIGHTS</span>
          <h1>Analytics</h1>
          <p>Understand your cash flow, spending patterns, and savings over time.</p>
        </div>
        <div className="analytics-count">
          <strong>{analytics?.count ?? 0}</strong>
          <span>matching transactions</span>
        </div>
      </header>

      <section className="analytics-filter-panel" aria-label="Analytics date filters">
        <div className="analytics-range-options" role="group" aria-label="Preset date range">
          {DATE_RANGES.map((range) => (
            <button
              type="button"
              key={range.label}
              className={!hasCustomRange && rangeDays === range.value ? "selected" : ""}
              aria-pressed={!hasCustomRange && rangeDays === range.value}
              onClick={() => selectRange(range.value)}
            >
              {range.label}
            </button>
          ))}
        </div>
        <div className="analytics-custom-range">
          <label>
            <span>From</span>
            <input
              type="date"
              value={startDate}
              max={endDate || undefined}
              onChange={(event) => setStartDate(event.target.value)}
              aria-label="Start date"
            />
          </label>
          <label>
            <span>To</span>
            <input
              type="date"
              value={endDate}
              min={startDate || undefined}
              onChange={(event) => setEndDate(event.target.value)}
              aria-label="End date"
            />
          </label>
          {hasCustomRange && (
            <button type="button" className="analytics-clear-filter" onClick={() => selectRange(180)}>
              Clear dates
            </button>
          )}
        </div>
      </section>

      {invalidDateRange && (
        <p className="analytics-alert" role="alert">The start date must be on or before the end date.</p>
      )}
      {loading ? (
        <div className="analytics-loading" role="status">Loading your financial insights…</div>
      ) : error ? (
        <div className="analytics-error" role="alert">
          <p>{error}</p>
          <button type="button" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
        </div>
      ) : !invalidDateRange && analytics && (
        <>
          <section className="analytics-summary-grid" aria-label="Period summary">
            {summaryCards.map((card) => (
              <article className="analytics-summary-card" key={card.label}>
                <span className="analytics-summary-label">{card.label}</span>
                <strong className={`analytics-summary-value ${card.color}`}>{card.value}</strong>
                <span className={`analytics-summary-change ${card.change === 0 ? "neutral" : ((card.invert ? card.change <= 0 : card.change >= 0) ? "positive" : "negative")}`}>
                  {card.isRate
                    ? `${card.change >= 0 ? "+" : ""}${card.change.toFixed(1)} pts vs previous period`
                    : `${card.change >= 0 ? "+" : ""}${card.change.toFixed(1)}% vs previous period`}
                </span>
              </article>
            ))}
          </section>

          {transactions.length === 0 ? (
            <div className="analytics-empty">
              <h2>No transactions to analyze yet</h2>
              <p>Your income and expenses will appear here as soon as you add transactions.</p>
            </div>
          ) : (
            <>
              <section className="analytics-chart-grid analytics-chart-grid-primary" aria-label="Financial trends">
                <article className="analytics-chart-card analytics-chart-wide">
                  <div className="analytics-card-heading">
                    <div>
                      <h2>Monthly spending vs limit</h2>
                      <p>{budget > 0 ? `Expenses compared with your ${fmt(budget)} monthly budget` : "Set a monthly budget to compare spending against your limit."}</p>
                    </div>
                  </div>
                  {analytics.months.length ? (
                    <div className="analytics-chart-area"><Chart type="bar" data={monthlySpendingData} options={baseOptions} /></div>
                  ) : <p className="analytics-chart-empty">No monthly data in this date range.</p>}
                </article>
                <article className="analytics-chart-card">
                  <div className="analytics-card-heading">
                    <div><h2>Daily spending trend</h2><p>Expense totals by transaction date</p></div>
                  </div>
                  {analytics.dailyExpenses.length ? (
                    <div className="analytics-chart-area"><Line data={dailySpendingData} options={dailyOptions} /></div>
                  ) : <p className="analytics-chart-empty">No expenses in this date range.</p>}
                </article>
                <article className="analytics-chart-card">
                  <div className="analytics-card-heading">
                    <div><h2>Income vs expenses</h2><p>Monthly cash flow comparison</p></div>
                  </div>
                  {analytics.months.length ? (
                    <div className="analytics-chart-area"><Bar data={incomeExpenseData} options={baseOptions} /></div>
                  ) : <p className="analytics-chart-empty">No monthly data in this date range.</p>}
                </article>
                <article className="analytics-chart-card">
                  <div className="analytics-card-heading">
                    <div><h2>Savings rate trend</h2><p>Monthly income retained after expenses</p></div>
                  </div>
                  {analytics.months.length ? (
                    <div className="analytics-chart-area"><Line data={savingsData} options={savingsOptions} /></div>
                  ) : <p className="analytics-chart-empty">No monthly data in this date range.</p>}
                </article>
                <article className="analytics-chart-card">
                  <div className="analytics-card-heading">
                    <div><h2>Spending by category</h2><p>How expenses are distributed</p></div>
                  </div>
                  {analytics.categories.length ? (
                    <div className="analytics-chart-area analytics-doughnut-area"><Doughnut data={categoryData} options={{ ...baseOptions, scales: {}, cutout: "68%" }} /></div>
                  ) : <p className="analytics-chart-empty">No expenses in this date range.</p>}
                </article>
                <article className="analytics-chart-card">
                  <div className="analytics-card-heading">
                    <div><h2>Spending by weekday</h2><p>Expense totals grouped by day</p></div>
                  </div>
                  {analytics.weekday.some((value) => value > 0) ? (
                    <div className="analytics-chart-area"><Bar data={weekdayData} options={weekdayOptions} /></div>
                  ) : <p className="analytics-chart-empty">No expenses in this date range.</p>}
                </article>
              </section>

              <section className="analytics-chart-card analytics-expenses-card">
                <div className="analytics-card-heading">
                  <div><h2>Biggest expenses</h2><p>Your highest-value transactions in this period</p></div>
                </div>
                {analytics.topExpenses.length ? (
                  <div className="analytics-expense-list">
                    {analytics.topExpenses.map((transaction) => (
                      <div className="analytics-expense-row" key={transaction._id}>
                        <div className="analytics-expense-icon" aria-hidden="true">−</div>
                        <div className="analytics-expense-description">
                          <strong>{transaction.title || "Untitled transaction"}</strong>
                          <span>{transaction.category || "Uncategorized"} · {new Date(transaction.date).toLocaleDateString()}</span>
                        </div>
                        <strong className="analytics-expense-amount">−{fmt(transaction.amount)}</strong>
                      </div>
                    ))}
                  </div>
                ) : <p className="analytics-chart-empty">No expenses in this date range.</p>}
              </section>
            </>
          )}
        </>
      )}
    </main>
  );
}

export default Analytics;
