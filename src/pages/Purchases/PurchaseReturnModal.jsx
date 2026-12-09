import { RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/common/Button';
import { Modal } from '../../components/common/Modal';
import { Select } from '../../components/common/Select';

export function PurchaseReturnModal({
  open,
  onClose,
  suppliers = [],
  products = [],
  purchases = [],
  onSubmit,
}) {
  const [supplierName, setSupplierName] = useState(suppliers[0]?.name || '');
  const [referenceInvoiceNo, setReferenceInvoiceNo] = useState(purchases[0]?.invoiceNo || '');
  const [productId, setProductId] = useState(products[0]?.id || '');
  const [qty, setQty] = useState('1');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState('2026-12-03');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const nextErrors = {};
    const qtyNum = Number(qty);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      nextErrors.qty = 'Return quantity must be greater than 0.';
    }
    if (!reason.trim()) {
      nextErrors.reason = 'Reason for return is required.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    const prod = products.find((p) => p.id === productId);
    const pur = purchases.find((p) => p.invoiceNo === referenceInvoiceNo);

    setSaving(true);
    try {
      await onSubmit({
        supplierName,
        referenceInvoiceId: pur?.id || '',
        referenceInvoiceNo,
        productId,
        productName: prod?.name || 'Product',
        partNumber: prod?.partNumber || '',
        qty: qtyNum,
        amount: Number(amount) || 0,
        date,
        reason,
      });
      setReason('');
      setQty('1');
      setAmount('');
      setErrors({});
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record Purchase Return"
      subtitle="Deducts returned quantity from current stock and logs a RETURN entry in Stock_Movements."
    >
      <form onSubmit={handleSubmit} noValidate className="stack-md">
        <div className="modal-form-grid">
          <Select
            id="ret-supplier"
            label="Supplier"
            value={supplierName}
            onChange={(e) => setSupplierName(e.target.value)}
            options={suppliers.map((s) => s.name)}
          />

          <Select
            id="ret-bill-ref"
            label="Reference Purchase Bill"
            value={referenceInvoiceNo}
            onChange={(e) => setReferenceInvoiceNo(e.target.value)}
            options={[
              ...purchases.map((p) => p.invoiceNo),
              'Direct / Unlinked Return',
            ]}
          />

          <Select
            id="ret-product"
            label="Product Returned"
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
            options={products.map((p) => ({
              value: p.id,
              label: `${p.name} (${p.partNumber})`,
            }))}
          />

          <div className="form-field">
            <label htmlFor="ret-date" className="form-label">
              Return Date
            </label>
            <input
              id="ret-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="form-control"
            />
          </div>

          <div className="form-field">
            <label htmlFor="ret-qty" className="form-label">
              Return Quantity *
            </label>
            <input
              id="ret-qty"
              type="number"
              min="1"
              value={qty}
              onChange={(e) => {
                setQty(e.target.value);
                setErrors((err) => ({ ...err, qty: '' }));
              }}
              className={`form-control ${errors.qty ? 'form-control-error' : ''}`}
            />
            {errors.qty && <span className="form-error-text">{errors.qty}</span>}
          </div>

          <div className="form-field">
            <label htmlFor="ret-amt" className="form-label">
              Debit Note / Refund Value (₹)
            </label>
            <input
              id="ret-amt"
              type="number"
              min="0"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              className="form-control"
            />
          </div>

          <div className="form-field modal-form-full">
            <label htmlFor="ret-reason" className="form-label">
              Reason *
            </label>
            <input
              id="ret-reason"
              type="text"
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setErrors((err) => ({ ...err, reason: '' }));
              }}
              placeholder="e.g. Defective relay / wrong part number supplied"
              className={`form-control ${errors.reason ? 'form-control-error' : ''}`}
            />
            {errors.reason && <span className="form-error-text">{errors.reason}</span>}
          </div>
        </div>

        <div className="modal-form-actions">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" icon={RotateCcw} disabled={saving}>
            {saving ? 'Recording...' : 'Record Purchase Return'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
