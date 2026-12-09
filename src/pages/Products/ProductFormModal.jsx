import { Save } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/common/Button';
import { Modal } from '../../components/common/Modal';
import {
  BUSINESS_INFO,
  INITIAL_SUPPLIERS,
  PRODUCT_CATEGORIES,
  PRODUCT_UNITS,
} from '../../utils/constants';
import { formatCurrency } from '../../utils/formatCurrency';

function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function buildInitialState(product) {
  if (!product) {
    return {
      name: '',
      partNumber: '',
      barcode: '',
      category: 'Electrical & Lighting',
      brand: '',
      supplier: INITIAL_SUPPLIERS[0].name,
      hsn: '',
      purchasePrice: '',
      mrp: '',
      sellingPrice: '',
      gstRate: String(BUSINESS_INFO.defaultGstRate),
      openingStock: '0',
      minStock: '5',
      unit: 'Pcs',
      requiresSerial: false,
      availableSerialsText: '',
      description: '',
      duplicatePartVerified: false,
    };
  }

  return {
    name: product.name || '',
    partNumber: product.partNumber || '',
    barcode: product.barcode || '',
    category: product.category || 'Electrical & Lighting',
    brand: product.brand || '',
    supplier: product.supplier || INITIAL_SUPPLIERS[0].name,
    hsn: product.hsn || '',
    purchasePrice:
      product.purchasePrice !== null && product.purchasePrice !== undefined
        ? String(product.purchasePrice)
        : '',
    mrp: product.mrp !== null && product.mrp !== undefined ? String(product.mrp) : '',
    sellingPrice:
      product.sellingPrice !== null && product.sellingPrice !== undefined
        ? String(product.sellingPrice)
        : '',
    gstRate: String(product.gstRate ?? BUSINESS_INFO.defaultGstRate),
    openingStock: String(product.stock ?? 0),
    minStock: String(product.minStock ?? 5),
    unit: product.unit || 'Pcs',
    requiresSerial: Boolean(product.requiresSerial),
    availableSerialsText: Array.isArray(product.availableSerials)
      ? product.availableSerials.join(', ')
      : '',
    description: product.description || '',
    duplicatePartVerified: !product.duplicatePart,
  };
}

export function ProductFormModal({ open, onClose, initialProduct = null, onSave }) {
  const isEdit = Boolean(initialProduct);
  const [form, setForm] = useState(() => buildInitialState(initialProduct));
  const [priceMode, setPriceMode] = useState('excl');
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const gstPct = Number(form.gstRate) || 0;
  const enteredPrice = Number(form.sellingPrice);
  const hasValidPrice =
    form.sellingPrice.trim() !== '' && Number.isFinite(enteredPrice) && enteredPrice > 0;
  const withoutGstPrice = hasValidPrice
    ? priceMode === 'incl' && gstPct > 0
      ? round2(enteredPrice / (1 + gstPct / 100))
      : round2(enteredPrice)
    : 0;
  const withGstPrice = hasValidPrice
    ? priceMode === 'incl'
      ? round2(enteredPrice)
      : round2(withoutGstPrice * (1 + gstPct / 100))
    : 0;
  const gstAmountPreview = hasValidPrice ? round2(withGstPrice - withoutGstPrice) : 0;

  const handlePriceModeChange = (nextMode) => {
    if (nextMode === priceMode) return;
    if (hasValidPrice) {
      updateField('sellingPrice', String(nextMode === 'incl' ? withGstPrice : withoutGstPrice));
    }
    setPriceMode(nextMode);
  };

  const updateField = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: '' }));
    }
  };

  const validate = () => {
    const nextErrors = {};

    if (!form.name.trim()) nextErrors.name = 'Product Name is required.';
    if (!form.partNumber.trim()) nextErrors.partNumber = 'Part Number is required.';
    if (!form.category.trim()) nextErrors.category = 'Category is required.';

    const selling = Number(form.sellingPrice);
    if (!form.sellingPrice.trim() || !Number.isFinite(selling) || selling <= 0) {
      nextErrors.sellingPrice = 'Enter a verified Selling Price greater than 0.';
    }

    if (form.purchasePrice.trim() !== '') {
      const purchase = Number(form.purchasePrice);
      if (!Number.isFinite(purchase) || purchase < 0) {
        nextErrors.purchasePrice = 'Purchase Price cannot be negative.';
      }
    }

    if (form.mrp.trim() !== '') {
      const mrpVal = Number(form.mrp);
      if (!Number.isFinite(mrpVal) || mrpVal < 0) {
        nextErrors.mrp = 'MRP cannot be negative.';
      }
    }

    const opening = Number(form.openingStock);
    if (!Number.isFinite(opening) || opening < 0) {
      nextErrors.openingStock = 'Stock must be 0 or greater.';
    }

    const minStk = Number(form.minStock);
    if (!Number.isFinite(minStk) || minStk < 0) {
      nextErrors.minStock = 'Minimum Stock must be 0 or greater.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;

    setSubmitting(true);
    try {
      await onSave({
        ...(initialProduct || {}),
        id: initialProduct?.id,
        name: form.name.trim(),
        partNumber: form.partNumber.trim(),
        barcode: form.barcode.trim(),
        category: form.category,
        brand: form.brand.trim(),
        supplier: form.supplier,
        hsn: form.hsn.trim(),
        purchasePrice: form.purchasePrice.trim() === '' ? null : Number(form.purchasePrice),
        mrp: form.mrp.trim() === '' ? null : Number(form.mrp),
        sellingPrice: withoutGstPrice,
        gstRate: Number(form.gstRate),
        stock: Number(form.openingStock) || 0,
        minStock: Number(form.minStock) || 0,
        unit: form.unit,
        requiresSerial: Boolean(form.requiresSerial),
        availableSerials: form.availableSerialsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        description: form.description.trim(),
        duplicatePartVerified: form.duplicatePartVerified,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const selectableCategories = PRODUCT_CATEGORIES.filter((c) => c !== 'All Categories');

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? `Edit & Verify Product — ${initialProduct.partNumber}` : 'Add New Product'}
      subtitle="Purchase rate, MRP, and shop selling price are stored separately (selling price is never auto-assumed)."
    >
      <form onSubmit={handleSubmit} noValidate className="stack-md">
        <div className="modal-form-grid">
          <div className="form-field">
            <label htmlFor="prd-name" className="form-label">
              Product Name *
            </label>
            <input
              id="prd-name"
              type="text"
              value={form.name}
              onChange={(e) => updateField('name', e.target.value)}
              placeholder="e.g. 12V Maintenance Free Battery"
              className={`form-control ${errors.name ? 'form-control-error' : ''}`}
            />
            {errors.name && <span className="form-error-text">{errors.name}</span>}
          </div>

          <div className="form-field">
            <label htmlFor="prd-part" className="form-label">
              Part Number / SKU *
            </label>
            <input
              id="prd-part"
              type="text"
              value={form.partNumber}
              onChange={(e) => updateField('partNumber', e.target.value)}
              placeholder="e.g. 2899W"
              className={`form-control font-mono ${errors.partNumber ? 'form-control-error' : ''}`}
            />
            {errors.partNumber && <span className="form-error-text">{errors.partNumber}</span>}
          </div>

          <div className="form-field">
            <label htmlFor="prd-barcode" className="form-label">
              Barcode
            </label>
            <input
              id="prd-barcode"
              type="text"
              value={form.barcode}
              onChange={(e) => updateField('barcode', e.target.value)}
              placeholder="Scan or enter barcode"
              className="form-control font-mono"
            />
          </div>

          <div className="form-field">
            <label htmlFor="prd-category" className="form-label">
              Category *
            </label>
            <select
              id="prd-category"
              value={form.category}
              onChange={(e) => updateField('category', e.target.value)}
              className={`form-control ${errors.category ? 'form-control-error' : ''}`}
            >
              {selectableCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            {errors.category && <span className="form-error-text">{errors.category}</span>}
          </div>

          <div className="form-field">
            <label htmlFor="prd-brand" className="form-label">
              Brand
            </label>
            <input
              id="prd-brand"
              type="text"
              value={form.brand}
              onChange={(e) => updateField('brand', e.target.value)}
              placeholder="e.g. MINDA / INEL / NRB / VRC"
              className="form-control"
            />
          </div>

          <div className="form-field">
            <label htmlFor="prd-supplier" className="form-label">
              Primary Supplier
            </label>
            <select
              id="prd-supplier"
              value={form.supplier}
              onChange={(e) => updateField('supplier', e.target.value)}
              className="form-control"
            >
              {INITIAL_SUPPLIERS.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name}
                </option>
              ))}
              <option value="Other">Other</option>
            </select>
          </div>

          <div className="form-field">
            <label htmlFor="prd-hsn" className="form-label">
              HSN Code
            </label>
            <input
              id="prd-hsn"
              type="text"
              value={form.hsn}
              onChange={(e) => updateField('hsn', e.target.value)}
              placeholder="e.g. 8512 or 8708"
              className="form-control font-mono"
            />
          </div>

          <div className="form-field">
            <label htmlFor="prd-gst" className="form-label">
              GST Rate (%)
            </label>
            <select
              id="prd-gst"
              value={form.gstRate}
              onChange={(e) => updateField('gstRate', e.target.value)}
              className="form-control"
            >
              {BUSINESS_INFO.supportedGstRates.map((rate) => (
                <option key={rate} value={String(rate)}>
                  {rate}% GST
                </option>
              ))}
            </select>
          </div>

          <div className="form-field">
            <label htmlFor="prd-purchase" className="form-label">
              Purchase Price (₹)
            </label>
            <input
              id="prd-purchase"
              type="number"
              min="0"
              step="0.01"
              value={form.purchasePrice}
              onChange={(e) => updateField('purchasePrice', e.target.value)}
              placeholder="From supplier bill"
              className={`form-control ${errors.purchasePrice ? 'form-control-error' : ''}`}
            />
            {errors.purchasePrice && (
              <span className="form-error-text">{errors.purchasePrice}</span>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="prd-mrp" className="form-label">
              MRP (₹)
            </label>
            <input
              id="prd-mrp"
              type="number"
              min="0"
              step="0.01"
              value={form.mrp}
              onChange={(e) => updateField('mrp', e.target.value)}
              placeholder="Printed MRP"
              className={`form-control ${errors.mrp ? 'form-control-error' : ''}`}
            />
            {errors.mrp && <span className="form-error-text">{errors.mrp}</span>}
          </div>

          <div className="form-field">
            <div className="products-selling-head">
              <label htmlFor="prd-selling" className="form-label">
                Shop Selling Price (₹) *
              </label>
              <div className="products-price-mode-toggle" role="group" aria-label="Selling price GST mode">
                <button
                  type="button"
                  className={`products-mode-btn ${priceMode === 'excl' ? 'is-active' : ''}`}
                  onClick={() => handlePriceModeChange('excl')}
                >
                  Without GST
                </button>
                <button
                  type="button"
                  className={`products-mode-btn ${priceMode === 'incl' ? 'is-active' : ''}`}
                  onClick={() => handlePriceModeChange('incl')}
                >
                  With GST
                </button>
              </div>
            </div>
            <input
              id="prd-selling"
              type="number"
              min="0"
              step="0.01"
              value={form.sellingPrice}
              onChange={(e) => updateField('sellingPrice', e.target.value)}
              placeholder={
                priceMode === 'incl'
                  ? 'Enter rate including GST'
                  : 'Enter base rate excluding GST'
              }
              className={`form-control ${errors.sellingPrice ? 'form-control-error' : ''}`}
            />
            {hasValidPrice && (
              <div className="products-gst-preview" aria-live="polite">
                <div className="products-gst-preview-cell">
                  <span className="products-gst-preview-label">Without GST</span>
                  <span className="products-gst-preview-val">{formatCurrency(withoutGstPrice)}</span>
                </div>
                <div className="products-gst-preview-cell">
                  <span className="products-gst-preview-label">GST ({gstPct}%)</span>
                  <span className="products-gst-preview-val">{formatCurrency(gstAmountPreview)}</span>
                </div>
                <div className="products-gst-preview-cell">
                  <span className="products-gst-preview-label">With GST</span>
                  <span className="products-gst-preview-val is-accent">
                    {formatCurrency(withGstPrice)}
                  </span>
                </div>
              </div>
            )}
            {errors.sellingPrice && (
              <span className="form-error-text">{errors.sellingPrice}</span>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="prd-opening" className="form-label">
              {isEdit ? 'Verified Current Stock' : 'Opening Stock'}
            </label>
            <input
              id="prd-opening"
              type="number"
              min="0"
              value={form.openingStock}
              onChange={(e) => updateField('openingStock', e.target.value)}
              className={`form-control ${errors.openingStock ? 'form-control-error' : ''}`}
            />
            {errors.openingStock && (
              <span className="form-error-text">{errors.openingStock}</span>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="prd-min-stock" className="form-label">
              Minimum Stock Alert
            </label>
            <input
              id="prd-min-stock"
              type="number"
              min="0"
              value={form.minStock}
              onChange={(e) => updateField('minStock', e.target.value)}
              className={`form-control ${errors.minStock ? 'form-control-error' : ''}`}
            />
            {errors.minStock && <span className="form-error-text">{errors.minStock}</span>}
          </div>

          <div className="form-field">
            <label htmlFor="prd-unit" className="form-label">
              Unit
            </label>
            <select
              id="prd-unit"
              value={form.unit}
              onChange={(e) => updateField('unit', e.target.value)}
              className="form-control"
            >
              {PRODUCT_UNITS.map((unit) => (
                <option key={unit} value={unit}>
                  {unit}
                </option>
              ))}
            </select>
          </div>

          <div className="form-field modal-form-full">
            <label htmlFor="prd-serials" className="form-label">
              Battery Serial ID(s) in Stock (Comma-separated, Optional)
            </label>
            <input
              id="prd-serials"
              type="text"
              value={form.availableSerialsText}
              onChange={(e) => updateField('availableSerialsText', e.target.value)}
              placeholder="e.g. A1F6B223532, A216G024854"
              className="form-control font-mono"
            />
          </div>

          <div className="form-field modal-form-full">
            <label className="products-checkbox-row">
              <input
                type="checkbox"
                checked={form.requiresSerial}
                onChange={(e) => updateField('requiresSerial', e.target.checked)}
              />
              <span>Require Battery Serial ID / Number prompt when adding to a sales bill</span>
            </label>
          </div>

          {initialProduct?.duplicatePart && (
            <div className="form-field modal-form-full">
              <label className="products-checkbox-row">
                <input
                  type="checkbox"
                  checked={form.duplicatePartVerified}
                  onChange={(e) => updateField('duplicatePartVerified', e.target.checked)}
                />
                <span>
                  Cross-checked duplicate part number ({initialProduct.partNumber}) against original
                  supplier bills
                </span>
              </label>
            </div>
          )}

          <div className="form-field modal-form-full">
            <label htmlFor="prd-desc" className="form-label">
              Description / Notes
            </label>
            <textarea
              id="prd-desc"
              rows={2}
              value={form.description}
              onChange={(e) => updateField('description', e.target.value)}
              placeholder="Optional vehicle compatibility or shelf notes..."
              className="form-textarea"
            />
          </div>
        </div>

        <div className="modal-form-actions">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="success" icon={Save} disabled={submitting}>
            {submitting ? 'Saving...' : isEdit ? 'Update Product' : 'Save Product'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
