import { Plus, Save, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '../../components/common/Button';
import { Modal } from '../../components/common/Modal';
import { Select } from '../../components/common/Select';
import { calculatePurchaseTotals } from '../../services/purchaseService';
import { BUSINESS_INFO } from '../../utils/constants';
import { formatCurrency } from '../../utils/formatCurrency';

export function PurchaseEntryModal({ open, onClose, suppliers = [], products = [], onSubmit }) {
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id || '');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [invoiceDate, setInvoiceDate] = useState('2026-12-03');
  const [freightCharges, setFreightCharges] = useState('0');
  const [isHistorical, setIsHistorical] = useState(false);

  const [selectedProductId, setSelectedProductId] = useState(products[0]?.id || '');
  const [items, setItems] = useState([]);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const totals = useMemo(
    () => calculatePurchaseTotals(items, freightCharges),
    [items, freightCharges]
  );

  const handleAddLineItem = () => {
    const product = products.find((p) => p.id === selectedProductId);
    if (!product) return;

    setItems((prev) => {
      if (prev.some((it) => it.productId === product.id)) {
        return prev.map((it) =>
          it.productId === product.id ? { ...it, qty: it.qty + 1 } : it
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          partNumber: product.partNumber,
          name: product.name,
          qty: 1,
          purchaseRate: product.purchasePrice ?? 100,
          mrp: product.mrp ?? '',
          gstRate: product.gstRate ?? 18,
        },
      ];
    });
    if (errors.items) setErrors((e) => ({ ...e, items: '' }));
  };

  const updateItem = (productId, field, value) => {
    setItems((prev) =>
      prev.map((it) =>
        it.productId === productId
          ? { ...it, [field]: field === 'mrp' && value === '' ? '' : Math.max(0, Number(value) || 0) }
          : it
      )
    );
  };

  const removeItem = (productId) => {
    setItems((prev) => prev.filter((it) => it.productId !== productId));
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    const nextErrors = {};
    if (!invoiceNo.trim()) nextErrors.invoiceNo = 'Purchase invoice reference is required.';
    if (!supplierId) nextErrors.supplierId = 'Supplier is required.';
    if (items.length === 0) nextErrors.items = 'Add at least one item from the supplier bill.';

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    const sup = suppliers.find((s) => s.id === supplierId);
    setSaving(true);
    try {
      await onSubmit({
        supplierId,
        supplierName: sup?.name || 'Supplier',
        invoiceNo,
        invoiceDate,
        freightCharges: Number(freightCharges) || 0,
        isHistorical,
        items,
      });
      setInvoiceNo('');
      setFreightCharges('0');
      setItems([]);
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
      title="New Purchase Invoice Entry"
      subtitle="Records supplier bill items, purchase rate, MRP, GST, and freight. Automatically increases stock for new bills."
    >
      <form onSubmit={handleFormSubmit} noValidate className="stack-md">
        <div className="modal-form-grid">
          <Select
            id="pur-entry-supplier"
            label="Supplier *"
            value={supplierId}
            onChange={(e) => setSupplierId(e.target.value)}
            options={suppliers.map((s) => ({ value: s.id, label: s.name }))}
          />

          <div className="form-field">
            <label htmlFor="pur-entry-ref" className="form-label">
              Purchase Invoice Reference *
            </label>
            <input
              id="pur-entry-ref"
              type="text"
              value={invoiceNo}
              onChange={(e) => {
                setInvoiceNo(e.target.value);
                setErrors((err) => ({ ...err, invoiceNo: '' }));
              }}
              placeholder="e.g. VGP/26-27/1205"
              className={`form-control font-mono ${errors.invoiceNo ? 'form-control-error' : ''}`}
            />
            {errors.invoiceNo && <span className="form-error-text">{errors.invoiceNo}</span>}
          </div>

          <div className="form-field">
            <label htmlFor="pur-entry-date" className="form-label">
              Invoice Date *
            </label>
            <input
              id="pur-entry-date"
              type="date"
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
              className="form-control"
            />
          </div>

          <div className="form-field">
            <label htmlFor="pur-entry-freight" className="form-label">
              Freight &amp; Forwarding Charges (₹)
            </label>
            <input
              id="pur-entry-freight"
              type="number"
              min="0"
              step="0.01"
              value={freightCharges}
              onChange={(e) => setFreightCharges(e.target.value)}
              className="form-control"
            />
          </div>
        </div>

        <label className="products-checkbox-row">
          <input
            type="checkbox"
            checked={isHistorical}
            onChange={(e) => setIsHistorical(e.target.checked)}
          />
          <span>
            Historical bill only (save record without automatically increasing current stock)
          </span>
        </label>

        {/* Add Line Item Picker */}
        <div className="purchase-picker-row">
          <Select
            id="pur-product-picker"
            label="Add Product from Catalogue"
            value={selectedProductId}
            onChange={(e) => setSelectedProductId(e.target.value)}
            options={products.map((p) => ({
              value: p.id,
              label: `${p.name} (${p.partNumber})`,
            }))}
          />
          <Button
            variant="outlineNavy"
            icon={Plus}
            onClick={handleAddLineItem}
            disabled={products.length === 0}
          >
            Add Item
          </Button>
        </div>

        {errors.items && <span className="form-error-text">{errors.items}</span>}

        <div className="table-wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th>Product</th>
                <th className="text-right">Qty</th>
                <th className="text-right">Purchase Rate</th>
                <th className="text-right">MRP</th>
                <th className="text-right">GST %</th>
                <th className="text-right">Line Total</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {totals.computedItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center muted-text">
                    Select products above and click Add Item.
                  </td>
                </tr>
              ) : (
                totals.computedItems.map((it) => (
                  <tr key={it.productId}>
                    <td>
                      <div className="fw-semibold">{it.name}</div>
                      <div className="muted-text font-mono">{it.partNumber}</div>
                    </td>
                    <td className="text-right">
                      <input
                        type="number"
                        min="1"
                        value={it.qty}
                        onChange={(e) => updateItem(it.productId, 'qty', e.target.value)}
                        className="billing-cell-input"
                      />
                    </td>
                    <td className="text-right">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={it.purchaseRate}
                        onChange={(e) => updateItem(it.productId, 'purchaseRate', e.target.value)}
                        className="billing-cell-input"
                      />
                    </td>
                    <td className="text-right">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={it.mrp}
                        onChange={(e) => updateItem(it.productId, 'mrp', e.target.value)}
                        className="billing-cell-input"
                        placeholder="—"
                      />
                    </td>
                    <td className="text-right">
                      <select
                        value={it.gstRate}
                        onChange={(e) => updateItem(it.productId, 'gstRate', e.target.value)}
                        className="billing-gst-select"
                      >
                        {BUSINESS_INFO.supportedGstRates.map((rate) => (
                          <option key={rate} value={rate}>
                            {rate}%
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="text-right tabular-nums fw-bold text-navy">
                      {formatCurrency(it.lineTotal)}
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        onClick={() => removeItem(it.productId)}
                        className="btn-icon-only btn-icon-danger"
                        aria-label={`Remove ${it.name}`}
                      >
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="billing-summary-box">
          <div className="billing-summary-row">
            <span>Taxable Subtotal</span>
            <span className="tabular-nums">{formatCurrency(totals.subtotal)}</span>
          </div>
          <div className="billing-summary-row">
            <span>Input GST</span>
            <span className="tabular-nums">{formatCurrency(totals.taxTotal)}</span>
          </div>
          <div className="billing-summary-row">
            <span>Freight Charges</span>
            <span className="tabular-nums">{formatCurrency(totals.freight)}</span>
          </div>
          <div className="billing-grand-total">
            <span className="fw-bold text-navy">Bill Grand Total</span>
            <span className="billing-grand-amount">{formatCurrency(totals.grandTotal)}</span>
          </div>
        </div>

        <div className="modal-form-actions">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="success" icon={Save} disabled={saving}>
            {saving ? 'Saving...' : 'Save Purchase Bill'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
