import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
} from "chart.js";
import { Bar, Doughnut, Line } from "react-chartjs-2";
import { formatCurrency } from "../../utils/Currency";

ChartJS.register(
  ArcElement,
  BarElement,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Filler,
  Tooltip,
  Legend
);

const COLORS = ["#6366f1", "#10b981", "#f59e0b", "#f43f5e", "#06b6d4", "#8b5cf6", "#64748b"];

function TransactionAnalytics({ analytics, currency = "INR" }) {
  if (!analytics) return null;

  const daily = analytics.dailyExpenses || [];
  const weekly = analytics.weeklyExpenses || [];
  const monthly = analytics.monthlyTotals || [];
  const categories = analytics.categoryBreakdown || [];
  const methods = analytics.paymentMethodBreakdown || [];
  const formatTooltip = (context) => formatCurrency(context.raw || 0, currency);
  const axes = {
    x: { grid: { display: false }, ticks: { color: "#64748b" } },
    y: { beginAtZero: true, ticks: { color: "#64748b", callback: (value) => formatCurrency(value, currency) } },
  };

  const monthlyLabel = ({ _id }) =>
    new Date(_id.year, _id.month - 1, 1).toLocaleDateString(undefined, { month: "short", year: "2-digit" });
  const pieOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { position: "bottom", labels: { usePointStyle: true, padding: 16 } },
      tooltip: { callbacks: { label: (context) => `${context.label}: ${formatTooltip(context)}` } },
    },
  };

  return (
    <section className="tx-analytics" aria-labelledby="tx-analytics-title">
      <div className="tx-section-heading">
        <div>
          <p className="tx-eyebrow">YOUR MONEY, IN CONTEXT</p>
          <h2 id="tx-analytics-title">Spending insights</h2>
        </div>
        <span className="tx-section-caption">Based on the selected date range</span>
      </div>
      <div className="tx-chart-grid">
        <article className="tx-chart-card tx-chart-wide">
          <h3>Daily spending</h3>
          {daily.length ? (
            <div className="tx-chart-area">
              <Line
                data={{
                  labels: daily.map(({ _id }) => new Date(`${_id}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })),
                  datasets: [{
                    label: "Expenses",
                    data: daily.map(({ total }) => total),
                    borderColor: "#6366f1",
                    backgroundColor: "rgba(99, 102, 241, 0.12)",
                    fill: true,
                    tension: 0.35,
                  }],
                }}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: { legend: { display: false }, tooltip: { callbacks: { label: formatTooltip } } },
                  scales: axes,
                }}
              />
            </div>
          ) : <p className="tx-chart-empty">No expense activity for this range.</p>}
        </article>

        <article className="tx-chart-card">
          <h3>Weekly comparison</h3>
          {weekly.length ? (
            <div className="tx-chart-area">
              <Bar
                data={{
                  labels: weekly.map(({ _id }) => `W${_id.week}, ${String(_id.year).slice(-2)}`),
                  datasets: [{ label: "Expenses", data: weekly.map(({ total }) => total), backgroundColor: "#818cf8", borderRadius: 6 }],
                }}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: { legend: { display: false }, tooltip: { callbacks: { label: formatTooltip } } },
                  scales: axes,
                }}
              />
            </div>
          ) : <p className="tx-chart-empty">No weekly expense data.</p>}
        </article>

        <article className="tx-chart-card">
          <h3>Income vs expenses</h3>
          {monthly.length ? (
            <div className="tx-chart-area">
              <Bar
                data={{
                  labels: monthly.map(monthlyLabel),
                  datasets: [
                    { label: "Income", data: monthly.map(({ income }) => income), backgroundColor: "#10b981", borderRadius: 5 },
                    { label: "Expenses", data: monthly.map(({ expenses }) => expenses), backgroundColor: "#f43f5e", borderRadius: 5 },
                  ],
                }}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: { legend: { position: "bottom" }, tooltip: { callbacks: { label: formatTooltip } } },
                  scales: axes,
                }}
              />
            </div>
          ) : <p className="tx-chart-empty">No transactions for this range.</p>}
        </article>

        <article className="tx-chart-card">
          <h3>Expense categories</h3>
          {categories.length ? (
            <div className="tx-chart-area tx-chart-doughnut">
              <Doughnut
                data={{
                  labels: categories.map(({ _id }) => _id || "Uncategorized"),
                  datasets: [{ data: categories.map(({ total }) => total), backgroundColor: COLORS, borderWidth: 0 }],
                }}
                options={pieOptions}
              />
            </div>
          ) : <p className="tx-chart-empty">No categorized expenses for this range.</p>}
          {categories.length > 0 && (
            <p className="tx-chart-caption">Highest spend: {categories[0]._id} ({formatCurrency(categories[0].total, currency)})</p>
          )}
        </article>

        <article className="tx-chart-card">
          <h3>Payment method mix</h3>
          {methods.length ? (
            <div className="tx-chart-area tx-chart-doughnut">
              <Doughnut
                data={{
                  labels: methods.map(({ _id }) => (_id || "other").replaceAll("_", " ")),
                  datasets: [{ data: methods.map(({ total }) => total), backgroundColor: COLORS, borderWidth: 0 }],
                }}
                options={pieOptions}
              />
            </div>
          ) : <p className="tx-chart-empty">No payment method data for this range.</p>}
        </article>
      </div>
    </section>
  );
}

export default TransactionAnalytics;
