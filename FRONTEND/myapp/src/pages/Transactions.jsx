import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FiArrowDownLeft,
  FiArrowUpRight,
  FiCalendar,
  FiChevronLeft,
  FiChevronRight,
  FiDownload,
  FiEdit2,
  FiFilter,
  FiPlus,
  FiSearch,
  FiTag,
  FiTrash2,
  FiUpload,
} from "react-icons/fi";
import API from "../api/axios";
import TransactionAnalytics from "../components/transactions/TransactionAnalytics";
import TransactionDetailsDrawer from "../components/transactions/TransactionDetailsDrawer";
import TransactionFormModal from "../components/transactions/TransactionFormModal";
import { formatCurrency } from "../utils/Currency";
import "./Transactions.css";

const CATEGORIES = ["Food", "Travel", "Bills", "Shopping", "Entertainment", "Healthcare", "Others"];
const PAYMENT_LABELS = {
  upi: "UPI",
  cash: "Cash",
  credit_card: "Credit card",
  debit_card: "Debit card",
  bank_transfer: "Bank transfer",
  other: "Other",
};
const PAYMENT_METHODS = Object.entries(PAYMENT_LABELS);
const STATUSES = ["completed", "pending", "failed", "cancelled"];

function localDateInput(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function currentMonthRange() {
  const today = new Date();
  return {
    from: localDateInput(new Date(today.getFullYear(), today.getMonth(), 1)),
    to: localDateInput(today),
  };
}

function dateKey(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return localDateInput(date);
}

function transactionFingerprint(transaction) {
  return [
    transaction.type,
    String(transaction.title || "").trim().toLowerCase(),
    Number(transaction.amount).toFixed(2),
    dateKey(transaction.date),
  ].join("|");
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  const input = text.replace(/^\uFEFF/, "");

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (character === '"') {
      if (quoted && input[index + 1] === '"') {
        field += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === "," && !quoted) {
      row.push(field.trim());
      field = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && input[index + 1] === "\n") index += 1;
      row.push(field.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      field = "";
    } else {
      field += character;
    }
  }
  if (quoted) throw new Error("The CSV contains an unclosed quoted field.");
  row.push(field.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

function suggestCategory(text) {
  const value = text.toLowerCase();
  if (/grocery|restaurant|food|cafe|market|swiggy|zomato/.test(value)) return "Food";
  if (/uber|taxi|flight|travel|train|bus|fuel|petrol/.test(value)) return "Travel";
  if (/electric|water|internet|mobile|rent|bill|utility/.test(value)) return "Bills";
  if (/shop|store|amazon|flipkart|clothing/.test(value)) return "Shopping";
  if (/movie|game|music|netflix|entertainment/.test(value)) return "Entertainment";
  if (/pharmacy|medical|health|hospital|clinic/.test(value)) return "Healthcare";
  return "Others";
}

function parseImportRows(text) {
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error("The CSV needs a header row and at least one transaction.");
  const headers = rows[0].map((header) => header.trim().toLowerCase().replace(/[\s_-]+/g, ""));
  const column = (values, aliases) => {
    const index = aliases.map((alias) => headers.indexOf(alias)).find((candidate) => candidate !== -1);
    return index === undefined ? "" : values[index] || "";
  };

  return rows.slice(1).map((values, index) => {
    const rawDate = column(values, ["date", "transactiondate", "posteddate"]);
    let date = new Date(rawDate);
    if (Number.isNaN(date.getTime())) {
      const match = rawDate.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
      if (match) date = new Date(Number(match[3]), Number(match[1]) - 1, Number(match[2]), 12);
    }
    const debit = column(values, ["debit", "withdrawal"]);
    const credit = column(values, ["credit", "deposit"]);
    const rawAmount = column(values, ["amount", "transactionamount"]) || credit || debit;
    const parsedAmount = Number(String(rawAmount).replace(/[₹$,\s]/g, ""));
    const rawType = column(values, ["type", "transactiontype"]).toLowerCase();
    const type = /income|credit|deposit|salary/.test(rawType) || (credit && !debit)
      ? "income"
      : "expense";
    const rawPayment = column(values, ["paymentmethod", "method", "payment"]).toLowerCase().replace(/[\s-]+/g, "_");
    const paymentMethod = ({
      upi: "upi",
      cash: "cash",
      creditcard: "credit_card",
      credit_card: "credit_card",
      debitcard: "debit_card",
      debit_card: "debit_card",
      banktransfer: "bank_transfer",
      bank_transfer: "bank_transfer",
    })[rawPayment] || "other";
    const title = column(values, ["title", "name", "description", "merchant", "details"]).trim();
    const merchant = column(values, ["merchant", "payee", "counterparty"]).trim();
    const rowDate = Number.isNaN(date.getTime()) ? "" : date.toISOString();

    return {
      rowNumber: index + 2,
      title,
      amount: Math.abs(parsedAmount),
      category: column(values, ["category"]).trim() || suggestCategory(`${title} ${merchant}`),
      type,
      date: rowDate,
      merchant,
      paymentMethod,
      status: STATUSES.includes(column(values, ["status"]).toLowerCase()) ? column(values, ["status"]).toLowerCase() : "completed",
      description: column(values, ["notes", "memo", "description"]).trim(),
      tags: [],
    };
  });
}

function csvEscape(value) {
  const text = value == null ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function readCurrency() {
  try {
    const savedUser = JSON.parse(localStorage.getItem("user") || "null");
    return savedUser?.currency || "INR";
  } catch (error) {
    console.error("Could not read the saved currency preference:", error);
    return "INR";
  }
}

function Transactions() {
  const initialRange = currentMonthRange();
  const [currency] = useState(readCurrency);
  const [filters, setFilters] = useState({
    ...initialRange,
    type: "",
    category: "",
    paymentMethod: "",
    status: "",
    minAmount: "",
    maxAmount: "",
    sort: "date_desc",
    pageSize: 10,
  });
  const [searchValue, setSearchValue] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [transactions, setTransactions] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 10, total: 0, pages: 0 });
  const [summary, setSummary] = useState({ totalIncome: 0, totalExpenses: 0, netBalance: 0, totalTransactions: 0 });
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState(null);
  const [detailsTransaction, setDetailsTransaction] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkCategory, setBulkCategory] = useState("");
  const [importPreview, setImportPreview] = useState(null);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const fileInput = useRef(null);
  const requestVersion = useRef(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchValue.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [searchValue]);

  const requestParams = useMemo(() => {
    const params = {
      page,
      pageSize: Number(filters.pageSize),
      sort: filters.sort,
    };
    if (search) params.search = search;
    ["from", "to", "type", "category", "paymentMethod", "status", "minAmount", "maxAmount"].forEach((key) => {
      if (filters[key] !== "") params[key] = filters[key];
    });
    return params;
  }, [filters, page, search]);

  const applyTransactionResponse = useCallback((data) => {
    if (!data.success || !Array.isArray(data.transactions)) {
      throw new Error("The server returned invalid transaction data.");
    }
    const lastPage = Math.max(data.pagination?.pages || 0, 1);
    if (page > lastPage) {
      setLoading(true);
      setPage(lastPage);
      return;
    }
    setTransactions(data.transactions);
    setPagination(data.pagination || {
      page: 1,
      pageSize: data.transactions.length,
      total: data.transactions.length,
      pages: 1,
    });
    setSummary(data.summary || {
      totalIncome: 0,
      totalExpenses: 0,
      netBalance: 0,
      totalTransactions: 0,
    });
    setAnalytics(data.analytics || null);
    setSelectedIds([]);
  }, [page]);

  const loadTransactions = useCallback(async () => {
    const version = ++requestVersion.current;
    setLoading(true);
    setError("");
    try {
      const response = await API.get("/transactions", { params: requestParams });
      if (version !== requestVersion.current) return;
      applyTransactionResponse(response.data);
    } catch (loadError) {
      if (version !== requestVersion.current) return;
      if (loadError.code === "ERR_CANCELED") return;
      console.error("Could not load transactions:", loadError);
      setError(loadError.response?.data?.message || loadError.message || "Could not load transactions.");
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [applyTransactionResponse, requestParams]);

  useEffect(() => {
    const version = ++requestVersion.current;
    API.get("/transactions", { params: requestParams })
      .then((response) => {
        if (version === requestVersion.current) applyTransactionResponse(response.data);
      })
      .catch((loadError) => {
        if (version !== requestVersion.current || loadError.code === "ERR_CANCELED") return;
        console.error("Could not load transactions:", loadError);
        setError(loadError.response?.data?.message || loadError.message || "Could not load transactions.");
      })
      .finally(() => {
        if (version === requestVersion.current) setLoading(false);
      });
    return () => {
      requestVersion.current += 1;
    };
  }, [applyTransactionResponse, requestParams]);

  const refreshTransactions = useCallback(async () => {
    setLoading(true);
    await loadTransactions();
  }, [loadTransactions]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(""), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const categories = useMemo(
    () => [...new Set([...CATEGORIES, ...transactions.map((transaction) => transaction.category).filter(Boolean)])],
    [transactions]
  );
  const allVisibleSelected = transactions.length > 0 && transactions.every((transaction) => selectedIds.includes(transaction._id));

  const updateFilter = (key, value) => {
    setLoading(true);
    setError("");
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  };

  const setDatePreset = (preset) => {
    setLoading(true);
    setError("");
    const today = new Date();
    if (preset === "month") {
      setFilters((current) => ({ ...current, ...currentMonthRange() }));
    } else if (preset === "30days") {
      const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29);
      setFilters((current) => ({ ...current, from: localDateInput(start), to: localDateInput(today) }));
    } else {
      setFilters((current) => ({ ...current, from: "", to: "" }));
    }
    setPage(1);
  };

  const handleSave = async (payload) => {
    setSaving(true);
    setError("");
    try {
      if (editingTransaction) {
        await API.patch(`/transactions/${editingTransaction._id}`, payload);
        setNotice("Transaction updated.");
      } else {
        await API.post("/transactions", payload);
        setNotice("Transaction added.");
      }
      setFormOpen(false);
      setEditingTransaction(null);
      setDetailsTransaction(null);
      if (page !== 1) setPage(1);
      else await refreshTransactions();
    } catch (saveError) {
      console.error("Could not save transaction:", saveError);
      setError(saveError.response?.data?.message || "Could not save this transaction.");
    } finally {
      setSaving(false);
    }
  };

  const deleteTransaction = async (transaction) => {
    if (!window.confirm(`Delete "${transaction.title}"? This cannot be undone.`)) return;
    setError("");
    try {
      await API.delete(`/transactions/${transaction._id}`);
      setDetailsTransaction(null);
      setSelectedIds((ids) => ids.filter((id) => id !== transaction._id));
      setNotice("Transaction deleted.");
      await refreshTransactions();
    } catch (deleteError) {
      console.error("Could not delete transaction:", deleteError);
      setError(deleteError.response?.data?.message || "Could not delete this transaction.");
    }
  };

  const deleteSelected = async () => {
    if (!selectedIds.length || !window.confirm(`Delete ${selectedIds.length} selected transactions? This cannot be undone.`)) return;
    setError("");
    try {
      const response = await API.delete("/transactions/bulk", { data: { ids: selectedIds } });
      setNotice(`${response.data.deletedCount} transaction${response.data.deletedCount === 1 ? "" : "s"} deleted.`);
      await refreshTransactions();
    } catch (deleteError) {
      console.error("Could not delete selected transactions:", deleteError);
      setError(deleteError.response?.data?.message || "Could not delete selected transactions.");
    }
  };

  const updateSelectedCategory = async () => {
    if (!selectedIds.length || !bulkCategory) return;
    setError("");
    try {
      const response = await API.patch("/transactions/bulk/category", {
        ids: selectedIds,
        category: bulkCategory,
      });
      setNotice(`${response.data.updatedCount} transaction${response.data.updatedCount === 1 ? "" : "s"} recategorized.`);
      setBulkCategory("");
      await refreshTransactions();
    } catch (updateError) {
      console.error("Could not update selected categories:", updateError);
      setError(updateError.response?.data?.message || "Could not update selected categories.");
    }
  };

  const exportCsv = async () => {
    setExporting(true);
    setError("");
    try {
      const params = { ...requestParams, page: 1, pageSize: 100 };
      const firstPage = await API.get("/transactions", { params });
      const rows = [...firstPage.data.transactions];
      const pages = firstPage.data.pagination?.pages || 1;
      for (let currentPage = 2; currentPage <= pages; currentPage += 1) {
        const response = await API.get("/transactions", { params: { ...params, page: currentPage } });
        rows.push(...response.data.transactions);
      }
      const columns = ["date", "title", "merchant", "type", "category", "paymentMethod", "status", "amount", "description", "tags", "source"];
      const csv = [
        columns.join(","),
        ...rows.map((transaction) => columns.map((column) => csvEscape(
          column === "tags" ? (transaction.tags || []).join("|") : transaction[column]
        )).join(",")),
      ].join("\r\n");
      const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `finance-flow-transactions-${localDateInput(new Date())}.csv`;
      link.click();
      URL.revokeObjectURL(url);
      setNotice(`${rows.length} transaction${rows.length === 1 ? "" : "s"} exported.`);
    } catch (exportError) {
      console.error("Could not export transactions:", exportError);
      setError(exportError.response?.data?.message || "Could not export transactions.");
    } finally {
      setExporting(false);
    }
  };

  const handleCsvFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv") || file.size > 2 * 1024 * 1024) {
      setError("Choose a CSV file no larger than 2 MB.");
      return;
    }

    setError("");
    try {
      const parsed = parseImportRows(await file.text());
      if (parsed.length > 100) throw new Error("Import up to 100 rows at a time.");
      const invalid = parsed.find((row) =>
        !row.title || !row.date || !Number.isFinite(row.amount) || row.amount <= 0
      );
      if (invalid) {
        throw new Error(`Row ${invalid.rowNumber} needs a title, valid date, and positive amount.`);
      }
      const fingerprints = new Set();
      for (const transaction of parsed) {
        const fingerprint = transactionFingerprint(transaction);
        transaction.duplicate = fingerprints.has(fingerprint);
        fingerprints.add(fingerprint);
      }
      setImportPreview(parsed);
    } catch (importError) {
      console.error("Could not prepare CSV import:", importError);
      setError(importError.response?.data?.message || importError.message || "Could not read this CSV file.");
    }
  };

  const importCsvRows = async () => {
    const accepted = importPreview.filter((transaction) => !transaction.duplicate);
    if (!accepted.length) {
      setNotice("All previewed rows are duplicates; nothing was imported.");
      setImportPreview(null);
      return;
    }
    setImporting(true);
    setError("");
    try {
      const payload = {
        transactions: accepted.map((transaction) => ({
          title: transaction.title,
          amount: transaction.amount,
          category: transaction.category,
          type: transaction.type,
          date: transaction.date,
          merchant: transaction.merchant,
          paymentMethod: transaction.paymentMethod,
          status: transaction.status,
          description: transaction.description,
          tags: transaction.tags,
        })),
      };
      if (new Blob([JSON.stringify(payload)]).size > 75 * 1024) {
        throw new Error("This import is too large to send safely. Split it into smaller CSV files.");
      }
      const response = await API.post("/transactions/import", payload);
      setImportPreview(null);
      setNotice(`${response.data.importedCount} imported; ${response.data.skippedDuplicates} duplicates skipped.`);
      await refreshTransactions();
    } catch (importError) {
      console.error("CSV import failed:", importError);
      setError(importError.response?.data?.message || "CSV import failed.");
    } finally {
      setImporting(false);
    }
  };

  const clearFilters = () => {
    setLoading(true);
    setError("");
    setFilters({
      from: "",
      to: "",
      type: "",
      category: "",
      paymentMethod: "",
      status: "",
      minAmount: "",
      maxAmount: "",
      sort: "date_desc",
      pageSize: 10,
    });
    setSearchValue("");
    setSearch("");
    setPage(1);
  };

  return (
    <main className="tx-page">
      <header className="tx-page-header">
        <div>
          <p className="tx-eyebrow">FINANCE WORKSPACE</p>
          <h1>Transactions</h1>
          <p className="tx-muted">Review, organize, and understand every transaction.</p>
        </div>
        <div className="tx-header-actions">
          <button type="button" className="tx-button tx-button-subtle" onClick={exportCsv} disabled={exporting}>
            <FiDownload /> {exporting ? "Exporting…" : "Export CSV"}
          </button>
          <button type="button" className="tx-button tx-button-subtle" onClick={() => fileInput.current?.click()}>
            <FiUpload /> Import CSV
          </button>
          <input ref={fileInput} className="tx-visually-hidden" type="file" accept=".csv,text/csv" onChange={handleCsvFile} />
          <button
            type="button"
            className="tx-button tx-button-primary"
            onClick={() => {
              setEditingTransaction(null);
              setFormOpen(true);
            }}
          >
            <FiPlus /> Add transaction
          </button>
        </div>
      </header>

      {notice && <div className="tx-notice" role="status">{notice}</div>}
      {error && <div className="tx-error" role="alert">{error}</div>}

      <section className="tx-summary-grid" aria-label="Transaction summary">
        <article className="tx-summary-card">
          <span className="tx-summary-icon tx-icon-income"><FiArrowDownLeft /></span>
          <span className="tx-summary-label">Total income</span>
          <strong>{loading ? "—" : formatCurrency(summary.totalIncome || 0, currency)}</strong>
          <small>{loading ? "Updating…" : "For selected dates"}</small>
        </article>
        <article className="tx-summary-card">
          <span className="tx-summary-icon tx-icon-expense"><FiArrowUpRight /></span>
          <span className="tx-summary-label">Total expenses</span>
          <strong>{loading ? "—" : formatCurrency(summary.totalExpenses || 0, currency)}</strong>
          <small>{loading ? "Updating…" : "For selected dates"}</small>
        </article>
        <article className="tx-summary-card">
          <span className={`tx-summary-icon ${summary.netBalance >= 0 ? "tx-icon-income" : "tx-icon-expense"}`}>
            {summary.netBalance >= 0 ? <FiArrowDownLeft /> : <FiArrowUpRight />}
          </span>
          <span className="tx-summary-label">Net balance</span>
          <strong className={!loading && summary.netBalance < 0 ? "tx-negative" : ""}>{loading ? "—" : formatCurrency(summary.netBalance || 0, currency)}</strong>
          <small>{loading ? "Updating…" : "Income less expenses"}</small>
        </article>
        <article className="tx-summary-card">
          <span className="tx-summary-icon tx-icon-neutral"><FiFilter /></span>
          <span className="tx-summary-label">Transactions</span>
          <strong>{loading ? "—" : Number(summary.totalTransactions || 0).toLocaleString()}</strong>
          <small>{loading ? "Updating…" : "For selected dates"}</small>
        </article>
      </section>

      <section className="tx-panel tx-controls-panel">
        <div className="tx-range-toolbar">
          <div className="tx-preset-group" aria-label="Date range presets">
            <button type="button" className={filters.from === currentMonthRange().from ? "is-selected" : ""} onClick={() => setDatePreset("month")}>
              <FiCalendar /> This month
            </button>
            <button type="button" onClick={() => setDatePreset("30days")}>Last 30 days</button>
            <button type="button" onClick={() => setDatePreset("all")}>All time</button>
          </div>
          <button type="button" className="tx-clear-button" onClick={clearFilters}>Clear filters</button>
        </div>

        <div className="tx-filter-grid">
          <label className="tx-search-field">
            <span>Search</span>
            <div className="tx-input-with-icon">
              <FiSearch />
              <input value={searchValue} onChange={(event) => {
                setSearchValue(event.target.value);
                setPage(1);
                setLoading(true);
                setError("");
              }} placeholder="Title or merchant" aria-label="Search title or merchant" />
            </div>
          </label>
          <label>
            <span>From</span>
            <input type="date" value={filters.from} max={filters.to || undefined} onChange={(event) => updateFilter("from", event.target.value)} />
          </label>
          <label>
            <span>To</span>
            <input type="date" value={filters.to} min={filters.from || undefined} onChange={(event) => updateFilter("to", event.target.value)} />
          </label>
          <label>
            <span>Type</span>
            <select value={filters.type} onChange={(event) => updateFilter("type", event.target.value)}>
              <option value="">All types</option><option value="expense">Expense</option><option value="income">Income</option>
            </select>
          </label>
          <label>
            <span>Category</span>
            <select value={filters.category} onChange={(event) => updateFilter("category", event.target.value)}>
              <option value="">All categories</option>
              {categories.map((category) => <option key={category} value={category}>{category}</option>)}
            </select>
          </label>
          <label>
            <span>Payment method</span>
            <select value={filters.paymentMethod} onChange={(event) => updateFilter("paymentMethod", event.target.value)}>
              <option value="">All methods</option>
              {PAYMENT_METHODS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label>
            <span>Status</span>
            <select value={filters.status} onChange={(event) => updateFilter("status", event.target.value)}>
              <option value="">All statuses</option>
              {STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
            </select>
          </label>
          <label>
            <span>Min amount</span>
            <input type="number" min="0" step="0.01" value={filters.minAmount} onChange={(event) => updateFilter("minAmount", event.target.value)} placeholder="₹0" />
          </label>
          <label>
            <span>Max amount</span>
            <input type="number" min="0" step="0.01" value={filters.maxAmount} onChange={(event) => updateFilter("maxAmount", event.target.value)} placeholder="No limit" />
          </label>
          <label>
            <span>Sort by</span>
            <select value={filters.sort} onChange={(event) => updateFilter("sort", event.target.value)}>
              <option value="date_desc">Newest first</option>
              <option value="date_asc">Oldest first</option>
              <option value="amount_desc">Highest amount</option>
              <option value="amount_asc">Lowest amount</option>
            </select>
          </label>
        </div>
      </section>

      <section className="tx-panel tx-list-panel">
        <div className="tx-list-heading">
          <div>
            <h2>All transactions</h2>
            <p>{loading ? "Updating results…" : `${pagination.total.toLocaleString()} matching records`}</p>
          </div>
          <label className="tx-page-size">
            Rows
            <select value={filters.pageSize} onChange={(event) => updateFilter("pageSize", event.target.value)}>
              {[10, 20, 50].map((size) => <option key={size} value={size}>{size}</option>)}
            </select>
          </label>
        </div>

        {selectedIds.length > 0 && (
          <div className="tx-bulk-toolbar">
            <span>{selectedIds.length} selected</span>
            <div>
              <select aria-label="Set selected category" value={bulkCategory} onChange={(event) => setBulkCategory(event.target.value)}>
                <option value="">Change category…</option>
                {categories.map((category) => <option key={category} value={category}>{category}</option>)}
              </select>
              <button type="button" className="tx-button tx-button-subtle" disabled={!bulkCategory} onClick={updateSelectedCategory}>Apply</button>
              <button type="button" className="tx-button tx-button-danger" onClick={deleteSelected}><FiTrash2 /> Delete selected</button>
            </div>
          </div>
        )}

        {loading ? (
          <div className="tx-skeleton-list" aria-label="Loading transactions">
            {Array.from({ length: 5 }, (_, index) => <div className="tx-skeleton-row" key={index} />)}
          </div>
        ) : transactions.length === 0 ? (
          <div className="tx-empty-state">
            <span><FiFilter /></span>
            <h3>{error ? "Transactions unavailable" : "No transactions found"}</h3>
            <p>{error ? "Check your connection and try again." : "Try changing the filters or add your first transaction."}</p>
            {error ? (
              <button type="button" className="tx-button tx-button-subtle" onClick={refreshTransactions}>Retry</button>
            ) : (
              <button type="button" className="tx-button tx-button-primary" onClick={() => {
                setEditingTransaction(null);
                setFormOpen(true);
              }}><FiPlus /> Add transaction</button>
            )}
          </div>
        ) : (
          <>
            <div className="tx-table-scroll">
              <table className="tx-table">
                <thead>
                  <tr>
                    <th><input type="checkbox" aria-label="Select all visible transactions" checked={allVisibleSelected} onChange={(event) => {
                      setSelectedIds(event.target.checked ? transactions.map((transaction) => transaction._id) : []);
                    }} /></th>
                    <th>Transaction</th><th>Category</th><th>Date</th><th>Payment</th><th>Status</th><th className="tx-amount-cell">Amount</th><th><span className="tx-visually-hidden">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.map((transaction) => (
                    <tr key={transaction._id} onClick={() => setDetailsTransaction(transaction)}>
                      <td onClick={(event) => event.stopPropagation()}>
                        <input type="checkbox" aria-label={`Select ${transaction.title}`} checked={selectedIds.includes(transaction._id)} onChange={(event) => {
                          setSelectedIds((ids) => event.target.checked
                            ? [...ids, transaction._id]
                            : ids.filter((id) => id !== transaction._id));
                        }} />
                      </td>
                      <td>
                        <div className="tx-name-cell">
                          <span className={`tx-type-icon ${transaction.type === "income" ? "is-income" : "is-expense"}`}>
                            {transaction.type === "income" ? <FiArrowDownLeft /> : <FiArrowUpRight />}
                          </span>
                          <span>
                            <strong>{transaction.title}</strong>
                            <small>{transaction.merchant || transaction.description || "—"}</small>
                          </span>
                        </div>
                      </td>
                      <td><span className="tx-category"><FiTag /> {transaction.category}</span></td>
                      <td>{new Date(transaction.date).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}</td>
                      <td>{PAYMENT_LABELS[transaction.paymentMethod] || "Other"}</td>
                      <td><span className={`tx-status tx-status-${transaction.status || "completed"}`}>{transaction.status || "completed"}</span></td>
                      <td className={`tx-amount-cell ${transaction.type === "income" ? "is-income-text" : "is-expense-text"}`}>
                        {transaction.type === "income" ? "+" : "−"}{formatCurrency(transaction.amount, currency)}
                      </td>
                      <td onClick={(event) => event.stopPropagation()}>
                        <div className="tx-row-actions">
                          <button type="button" title="Edit transaction" aria-label={`Edit ${transaction.title}`} onClick={() => {
                            setEditingTransaction(transaction);
                            setFormOpen(true);
                          }}><FiEdit2 /></button>
                          <button type="button" title="Delete transaction" aria-label={`Delete ${transaction.title}`} onClick={() => deleteTransaction(transaction)}><FiTrash2 /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="tx-mobile-list">
              {transactions.map((transaction) => (
                <article key={transaction._id} className="tx-mobile-card" onClick={() => setDetailsTransaction(transaction)}>
                  <div className="tx-mobile-card-top">
                    <label className="tx-mobile-select" onClick={(event) => event.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label={`Select ${transaction.title}`}
                        checked={selectedIds.includes(transaction._id)}
                        onChange={(event) => setSelectedIds((ids) => event.target.checked
                          ? [...ids, transaction._id]
                          : ids.filter((id) => id !== transaction._id))}
                      />
                    </label>
                    <span className={`tx-type-icon ${transaction.type === "income" ? "is-income" : "is-expense"}`}>
                      {transaction.type === "income" ? <FiArrowDownLeft /> : <FiArrowUpRight />}
                    </span>
                    <div className="tx-mobile-title"><strong>{transaction.title}</strong><small>{transaction.merchant || transaction.category}</small></div>
                    <strong className={transaction.type === "income" ? "is-income-text" : "is-expense-text"}>
                      {transaction.type === "income" ? "+" : "−"}{formatCurrency(transaction.amount, currency)}
                    </strong>
                  </div>
                  <div className="tx-mobile-card-bottom">
                    <span>{new Date(transaction.date).toLocaleDateString()}</span>
                    <span>{PAYMENT_LABELS[transaction.paymentMethod] || "Other"}</span>
                    <span className={`tx-status tx-status-${transaction.status || "completed"}`}>{transaction.status || "completed"}</span>
                  </div>
                  <div className="tx-mobile-actions">
                    <button type="button" onClick={(event) => {
                      event.stopPropagation();
                      setEditingTransaction(transaction);
                      setFormOpen(true);
                    }}><FiEdit2 /> Edit</button>
                    <button type="button" onClick={(event) => {
                      event.stopPropagation();
                      deleteTransaction(transaction);
                    }}><FiTrash2 /> Delete</button>
                  </div>
                </article>
              ))}
            </div>

            <div className="tx-pagination">
              <span>
                Showing {pagination.total ? (page - 1) * Number(filters.pageSize) + 1 : 0}–
                {Math.min(page * Number(filters.pageSize), pagination.total)} of {pagination.total}
              </span>
              <div>
                <button type="button" aria-label="Previous page" disabled={page <= 1 || loading} onClick={() => {
                  setLoading(true);
                  setPage((value) => Math.max(1, value - 1));
                }}><FiChevronLeft /></button>
                <span>Page {page} of {Math.max(pagination.pages, 1)}</span>
                <button type="button" aria-label="Next page" disabled={page >= pagination.pages || loading} onClick={() => {
                  setLoading(true);
                  setPage((value) => value + 1);
                }}><FiChevronRight /></button>
              </div>
            </div>
          </>
        )}
      </section>

      <TransactionAnalytics analytics={analytics} currency={currency} />

      <TransactionFormModal
        key={`${formOpen ? "open" : "closed"}-${editingTransaction?._id || "new"}`}
        open={formOpen}
        transaction={editingTransaction}
        categories={categories}
        saving={saving}
        onClose={() => {
          if (!saving) {
            setFormOpen(false);
            setEditingTransaction(null);
          }
        }}
        onSave={handleSave}
      />
      <TransactionDetailsDrawer
        transaction={detailsTransaction}
        currency={currency}
        onClose={() => setDetailsTransaction(null)}
        onEdit={(transaction) => {
          setDetailsTransaction(null);
          setEditingTransaction(transaction);
          setFormOpen(true);
        }}
        onDelete={deleteTransaction}
      />

      {importPreview && (
        <div className="tx-overlay" role="presentation">
          <section className="tx-modal tx-import-modal" role="dialog" aria-modal="true" aria-labelledby="tx-import-title">
            <div className="tx-modal-header">
              <div><p className="tx-eyebrow">CSV IMPORT PREVIEW</p><h2 id="tx-import-title">Review transactions</h2></div>
              <button type="button" className="tx-icon-button" onClick={() => setImportPreview(null)} disabled={importing} aria-label="Close preview">×</button>
            </div>
            <p className="tx-muted">Suggested categories are based on transaction text. Duplicate rows will be skipped.</p>
            <div className="tx-import-table-wrap">
              <table className="tx-table">
                <thead><tr><th>Title</th><th>Date</th><th>Category suggestion</th><th>Type</th><th>Amount</th><th>Check</th></tr></thead>
                <tbody>{importPreview.slice(0, 20).map((transaction) => (
                  <tr key={`${transaction.rowNumber}-${transaction.title}`}>
                    <td>{transaction.title}</td>
                    <td>{new Date(transaction.date).toLocaleDateString()}</td>
                    <td>{transaction.category}</td>
                    <td>{transaction.type}</td>
                    <td>{formatCurrency(transaction.amount, currency)}</td>
                    <td>{transaction.duplicate ? <span className="tx-status tx-status-pending">Duplicate</span> : "Ready"}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            {importPreview.length > 20 && <p className="tx-muted">Showing the first 20 of {importPreview.length} rows.</p>}
            <div className="tx-modal-actions">
              <button type="button" className="tx-button tx-button-subtle" onClick={() => setImportPreview(null)} disabled={importing}>Cancel</button>
              <button type="button" className="tx-button tx-button-primary" onClick={importCsvRows} disabled={importing}>
                {importing ? "Importing…" : `Import ${importPreview.filter((transaction) => !transaction.duplicate).length} rows`}
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

export default Transactions;
