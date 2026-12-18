import { useState } from "react";
import { formatCurrency } from "../../utils/Currency";

const PAYMENT_LABELS = {
  upi: "UPI",
  cash: "Cash",
  credit_card: "Credit card",
  debit_card: "Debit card",
  bank_transfer: "Bank transfer",
  other: "Other",
};

function TransactionDetailsDrawer({ transaction, currency = "INR", onClose, onEdit, onDelete }) {
  const [copyMessage, setCopyMessage] = useState("");
  if (!transaction) return null;

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(transaction._id);
      setCopyMessage("Transaction ID copied.");
    } catch (error) {
      console.error("Could not copy transaction ID:", error);
      setCopyMessage("Copy is not available in this browser.");
    }
  };

  const date = new Date(transaction.date);
  const createdAt = transaction.createdAt ? new Date(transaction.createdAt) : null;
  const updatedAt = transaction.updatedAt ? new Date(transaction.updatedAt) : null;

  return (
    <div className="tx-overlay tx-drawer-overlay" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <aside className="tx-drawer" role="dialog" aria-modal="true" aria-labelledby="tx-detail-title">
        <div className="tx-modal-header">
          <div>
            <p className="tx-eyebrow">TRANSACTION DETAILS</p>
            <h2 id="tx-detail-title">{transaction.title}</h2>
          </div>
          <button type="button" className="tx-icon-button" onClick={onClose} aria-label="Close details">×</button>
        </div>

        <div className={`tx-detail-amount ${transaction.type === "income" ? "is-income" : "is-expense"}`}>
          {transaction.type === "income" ? "+" : "−"}{formatCurrency(transaction.amount, currency)}
          <span className={`tx-status tx-status-${transaction.status || "completed"}`}>
            {transaction.status || "completed"}
          </span>
        </div>

        <dl className="tx-detail-list">
          <div><dt>Transaction ID</dt><dd className="tx-id-value">{transaction._id || "Unavailable"}</dd></div>
          <div><dt>Type</dt><dd>{transaction.type}</dd></div>
          <div><dt>Category</dt><dd>{transaction.category}</dd></div>
          <div><dt>Merchant</dt><dd>{transaction.merchant || "Not specified"}</dd></div>
          <div><dt>Date</dt><dd>{Number.isNaN(date.getTime()) ? "Invalid date" : date.toLocaleString()}</dd></div>
          <div><dt>Payment method</dt><dd>{PAYMENT_LABELS[transaction.paymentMethod] || "Other"}</dd></div>
          <div><dt>Source</dt><dd>{transaction.source || "manual"}</dd></div>
          <div><dt>Notes</dt><dd>{transaction.description || "No notes"}</dd></div>
          <div><dt>Tags</dt><dd>{transaction.tags?.length ? transaction.tags.join(", ") : "No tags"}</dd></div>
          <div><dt>Created</dt><dd>{createdAt && !Number.isNaN(createdAt.getTime()) ? createdAt.toLocaleString() : "Unavailable"}</dd></div>
          <div><dt>Last updated</dt><dd>{updatedAt && !Number.isNaN(updatedAt.getTime()) ? updatedAt.toLocaleString() : "Unavailable"}</dd></div>
        </dl>

        {copyMessage && <p className="tx-copy-message" role="status">{copyMessage}</p>}
        <div className="tx-modal-actions">
          <button type="button" className="tx-button tx-button-subtle" onClick={copyId}>Copy ID</button>
          <button type="button" className="tx-button tx-button-subtle" onClick={() => onEdit(transaction)}>Edit</button>
          <button type="button" className="tx-button tx-button-danger" onClick={() => onDelete(transaction)}>Delete</button>
        </div>
      </aside>
    </div>
  );
}

export default TransactionDetailsDrawer;
