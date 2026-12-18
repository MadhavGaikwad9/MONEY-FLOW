import { useState, useEffect, useMemo } from "react";
import API from "../api/axios";
import AISuggestion from "../components/aiSuggestion";
import Notification from "../components/Notification";
import { formatCurrency } from "../utils/Currency";
import {
  calculateFinanceAnalytics,
  calculatePercentChange,
} from "../utils/financeAnalytics";

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */
const RANGES = [
  { label: "7D", days: 7 },
  { label: "30D", days: 30 },
  { label: "90D", days: 90 },
  { label: "All", days: 0 },
];
const GREEN = "#22c55e";
const RED = "#ef4444";

/* ------------------------------------------------------------------ */
/*  Small SVG chart components (no extra dependencies)                 */
/* ------------------------------------------------------------------ */
function Sparkline({ data, color }) {
  const w = 110, h = 34;
  const max = Math.max(...data), min = Math.min(...data);
  const span = max - min || 1;
  const pts = data.map((v, i) => [(i / (data.length - 1 || 1)) * w, h - 4 - ((v - min) / span) * (h - 8)]);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="110" height="34" aria-hidden="true">
      <path d={`${line} L${w},${h} L0,${h} Z`} fill={color} opacity="0.12" />
      <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Delta({ value, invert = false }) {
  if (!isFinite(value) || Math.abs(value) < 0.05) return <span style={{ color: "var(--text-muted)", fontSize: 11 }}>no change</span>;
  const good = invert ? value < 0 : value > 0;
  return (
    <span style={{ color: good ? GREEN : RED, fontSize: 11, fontWeight: 700 }}>
      {value > 0 ? "▲" : "▼"} {Math.abs(value).toFixed(1)}% vs previous
    </span>
  );
}

/* ------------------------------------------------------------------ */
/*  Dashboard                                                          */
/* ------------------------------------------------------------------ */
function Dashboard({ user }) {
  const [transactions, setTransactions] = useState([]);
  const [range, setRange] = useState(30);

  const currency = user?.currency || "INR";
  const fmt = (n) => formatCurrency(n, currency);

  useEffect(() => {
    let active = true;
    const fetchTransactions = async () => {
      try {
        const res = await API.get("/transactions");
        if (active && res.data.success) setTransactions(res.data.transactions);
      } catch (err) {
        console.error("Error loading transactions:", err);
      }
    };

    fetchTransactions();
    return () => {
      active = false;
    };
  }, []);

  /* --------------------------- Analytics -------------------------- */
  const analytics = useMemo(
    () => calculateFinanceAnalytics(transactions, { rangeDays: range, monthlyFullWindow: true }),
    [transactions, range]
  );

  const budget = Number(user?.monthlyBudget) || 0;
  const budgetUsed = budget > 0 ? (analytics.monthSpent / budget) * 100 : 0;
  const healthScore = Math.max(0, Math.min(100, Math.round(
    Math.min(analytics.savingsRate / 20, 1) * 50 +
    (budget > 0 ? Math.max(0, 1 - Math.max(budgetUsed - 60, 0) / 40) * 30 : 20) +
    (analytics.net >= 0 ? 20 : 0)
  )));
  const healthColor = healthScore >= 70 ? GREEN : healthScore >= 40 ? "#f59e0b" : RED;
  const healthLabel = healthScore >= 70 ? "Healthy" : healthScore >= 40 ? "Needs attention" : "At risk";

  const kpis = [
    { label: "Net balance", value: fmt(analytics.net), color: analytics.net >= 0 ? GREEN : RED, spark: analytics.months.map((m) => m.net), delta: calculatePercentChange(analytics.net, analytics.previousNet) },
    { label: "Income", value: fmt(analytics.income), color: GREEN, spark: analytics.months.map((m) => m.income), delta: calculatePercentChange(analytics.income, analytics.previousIncome) },
    { label: "Spending", value: fmt(analytics.expense), color: RED, spark: analytics.months.map((m) => m.expense), delta: calculatePercentChange(analytics.expense, analytics.previousExpense), invert: true },
    { label: "Savings rate", value: `${analytics.savingsRate.toFixed(1)}%`, color: analytics.savingsRate >= 20 ? GREEN : analytics.savingsRate > 0 ? "#f59e0b" : RED, spark: analytics.months.map((m) => m.rate), delta: analytics.savingsRate - analytics.previousSavingsRate, note: "Target: 20%" },
  ];

  /* ----------------------------- UI ------------------------------- */
  return (
    <div id="dashboard" style={styles.dashboardContainer}>
      <style>{`
        .fx-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:18px}
        .fx-range button{border:1px solid var(--input-border);background:transparent;color:var(--text-muted);padding:6px 14px;font-size:12px;font-weight:700;cursor:pointer}
        .fx-range button:first-child{border-radius:8px 0 0 8px}
        .fx-range button:last-child{border-radius:0 8px 8px 0}
        .fx-range button[aria-pressed="true"]{background:var(--primary);color:#fff;border-color:var(--primary)}
      .fx-range button:focus-visible{outline:2px solid var(--primary);outline-offset:2px}
      `}</style>

      <Notification userId={user?._id || user?.id} />

      {/* Header + range selector */}
      <div style={styles.pageHeader}>
        <div>
          <h1 style={styles.pageTitle}>Welcome back{user?.name ? `, ${user.name.split(" ")[0]}` : ""}</h1>
          <span style={styles.subText}>
            {analytics.count} transaction{analytics.count === 1 ? "" : "s"} in the selected period
          </span>
        </div>
        <div className="fx-range" role="group" aria-label="Date range">
          {RANGES.map((r) => (
            <button key={r.label} aria-pressed={range === r.days} onClick={() => setRange(r.days)}>{r.label}</button>
          ))}
        </div>
      </div>

      {/* KPI cards with sparklines */}
      <div className="fx-kpis">
        {kpis.map((k) => (
          <div key={k.label} className="glass-panel animate-fade-in" style={styles.statCard}>
            <span style={styles.statLabel}>{k.label}</span>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 8 }}>
              <h2 style={{ ...styles.statVal, color: k.color }}>{k.value}</h2>
              <Sparkline data={k.spark} color={k.color} />
            </div>
            {k.note ? <span style={styles.statSub}>{k.note}</span> : <Delta value={k.delta} invert={k.invert} />}
          </div>
        ))}
      </div>

      {/* Insight strip */}
      <div className="fx-kpis">
        <div className="glass-panel" style={styles.insightCard}>
          <div style={{ ...styles.scoreRing, borderColor: healthColor, color: healthColor }}>{healthScore}</div>
          <div>
            <div style={styles.insightTitle}>Financial health: {healthLabel}</div>
            <div style={styles.subText}>Based on savings rate, budget use and cash flow</div>
          </div>
        </div>
        <div className="glass-panel" style={styles.insightCard}>
          <div>
            <div style={styles.subText}>Average daily spend</div>
            <div style={styles.insightBig}>{fmt(analytics.avgDaily)}</div>
          </div>
        </div>
        <div className="glass-panel" style={styles.insightCard}>
          <div>
            <div style={styles.subText}>Projected spend this month</div>
            <div style={{ ...styles.insightBig, color: budget > 0 && analytics.projected > budget ? RED : "var(--text-main)" }}>{fmt(analytics.projected)}</div>
            {budget > 0 && (
              <div style={styles.subText}>
                {analytics.projected > budget ? `${fmt(analytics.projected - budget)} over your limit` : `${fmt(budget - analytics.projected)} under your limit`}
              </div>
            )}
          </div>
        </div>
        <div className="glass-panel" style={styles.insightCard}>
          <div>
            <div style={styles.subText}>Top spending category</div>
            <div style={styles.insightBig}>{analytics.categories[0]?.name || "—"}</div>
            {analytics.categories[0] && <div style={styles.subText}>{fmt(analytics.categories[0].value)} this period</div>}
          </div>
        </div>
      </div>

      <AISuggestion />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Styles                                                             */
/* ------------------------------------------------------------------ */
const styles = {
  dashboardContainer: { maxWidth: "1280px", margin: "0 auto", padding: "24px 16px", display: "flex", flexDirection: "column", gap: "24px" },
  pageHeader: { display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 },
  pageTitle: { fontSize: "24px", fontWeight: 800, color: "var(--text-main)", margin: 0 },
  statCard: { padding: "20px", borderRadius: "16px", display: "flex", flexDirection: "column", gap: "8px" },
  statLabel: { fontSize: "12px", color: "var(--text-muted)", fontWeight: "600" },
  statVal: { fontSize: "24px", fontWeight: "800", margin: 0 },
  statSub: { fontSize: "11px", color: "var(--text-muted)" },
  insightCard: { padding: "16px 20px", borderRadius: "14px", display: "flex", alignItems: "center", gap: 14 },
  insightTitle: { fontSize: 14, fontWeight: 700, color: "var(--text-main)" },
  insightBig: { fontSize: 20, fontWeight: 800, color: "var(--text-main)", marginTop: 2 },
  scoreRing: { width: 52, height: 52, borderRadius: "50%", border: "5px solid", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 17, flexShrink: 0 },
  subText: { fontSize: "12px", color: "var(--text-muted)" },
};

export default Dashboard;