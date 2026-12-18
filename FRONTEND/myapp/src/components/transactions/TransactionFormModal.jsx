import { useState } from "react";

const PAYMENT_METHODS = [
  ["upi", "UPI"],
  ["cash", "Cash"],
  ["credit_card", "Credit card"],
  ["debit_card", "Debit card"],
  ["bank_transfer", "Bank transfer"],
  ["other", "Other"],
];

const STATUSES = ["completed", "pending", "failed", "cancelled"];

function dateInputValue(value) {
  if (!value) return new Date().toISOString().slice(0, 10);
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

function getInitialForm(transaction, categories) {
  return {
    title: transaction?.title || "",
    amount: transaction?.amount ?? "",
    category: transaction?.category || categories[0] || "Other",
    type: transaction?.type || "expense",
    date: dateInputValue(transaction?.date),
    merchant: transaction?.merchant || "",
    paymentMethod: transaction?.paymentMethod || "other",
    status: transaction?.status || "completed",
    description: transaction?.description || "",
    tags: (transaction?.tags || []).join(", "),
  };
}

function TransactionFormModal({
  open,
  transaction,
  categories,
  saving,
  onClose,
  onSave,
}) {
  const [form, setForm] = useState(() => getInitialForm(transaction, categories));
  const [validationError, setValidationError] = useState("");

  if (!open) return null;

  const updateField = (event) => {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const amount = Number(form.amount);
    if (!form.title.trim() || !form.category.trim() || !form.date || !Number.isFinite(amount) || amount <= 0) {
      setValidationError("Enter a title, category, valid date, and amount greater than zero.");
      return;
    }

    const tags = form.tags
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean);
    if (tags.length > 12 || tags.some((tag) => tag.length > 40)) {
      setValidationError("Use up to 12 tags, with each tag no longer than 40 characters.");
      return;
    }

    onSave({
      ...form,
      amount,
      date: new Date(`${form.date}T12:00:00`).toISOString(),
      tags,
    });
  };

  return (
    <div
      className="tx-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <section className="tx-modal" role="dialog" aria-modal="true" aria-labelledby="tx-form-title">
        <div className="tx-modal-header">
          <div>
            <p className="tx-eyebrow">{transaction ? "UPDATE RECORD" : "NEW RECORD"}</p>
            <h2 id="tx-form-title">{transaction ? "Edit transaction" : "Add transaction"}</h2>
          </div>
          <button type="button" className="tx-icon-button" onClick={onClose} disabled={saving} aria-label="Close dialog">
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="tx-form-grid">
            <label>
              <span>Transaction type</span>
              <select name="type" value={form.type || "expense"} onChange={updateField}>
                <option value="expense">Expense</option>
                <option value="income">Income</option>
              </select>
            </label>
            <label>
              <span>Amount (INR)</span>
              <input name="amount" type="number" min="0.01" step="0.01" value={form.amount ?? ""} onChange={updateField} required />
            </label>
            <label>
              <span>Title</span>
              <input name="title" value={form.title || ""} onChange={updateField} maxLength="120" required />
            </label>
            <label>
              <span>Category</span>
              <input name="category" list="tx-categories" value={form.category || ""} onChange={updateField} maxLength="60" required />
              <datalist id="tx-categories">
                {categories.map((category) => <option key={category} value={category} />)}
              </datalist>
            </label>
            <label>
              <span>Merchant</span>
              <input name="merchant" value={form.merchant || ""} onChange={updateField} maxLength="100" />
            </label>
            <label>
              <span>Date</span>
              <input name="date" type="date" value={form.date || ""} onChange={updateField} required />
            </label>
            <label>
              <span>Payment method</span>
              <select name="paymentMethod" value={form.paymentMethod || "other"} onChange={updateField}>
                {PAYMENT_METHODS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label>
              <span>Status</span>
              <select name="status" value={form.status || "completed"} onChange={updateField}>
                {STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
              </select>
            </label>
            <label className="tx-form-wide">
              <span>Notes</span>
              <textarea name="description" rows="3" value={form.description || ""} onChange={updateField} maxLength="1000" />
            </label>
            <label className="tx-form-wide">
              <span>Tags <small>comma separated</small></span>
              <input name="tags" value={form.tags || ""} onChange={updateField} placeholder="essential, monthly" />
            </label>
          </div>
          {validationError && <p className="tx-form-error" role="alert">{validationError}</p>}
          <div className="tx-modal-actions">
            <button type="button" className="tx-button tx-button-subtle" onClick={onClose} disabled={saving}>Cancel</button>
            <button type="submit" className="tx-button tx-button-primary" disabled={saving}>
              {saving ? "Saving…" : transaction ? "Save changes" : "Add transaction"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export default TransactionFormModal;
