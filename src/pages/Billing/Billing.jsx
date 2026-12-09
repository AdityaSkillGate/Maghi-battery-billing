import {
  Barcode,
  ChevronDown,
  ChevronUp,
  FileBarChart2,
  Minus,
  PauseCircle,
  PlayCircle,
  Plus,
  Printer,
  Save,
  ShoppingCart,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { InvoicePreviewModal } from '../../components/common/InvoicePreviewModal';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { Modal } from '../../components/common/Modal';
import { SearchBar } from '../../components/common/SearchBar';
import { StatusBadge } from '../../components/common/StatusBadge';
import { PageContainer } from '../../components/layout/PageContainer';
import { useAppContext } from '../../context/AppContext';
import { useDebounce } from '../../hooks/useDebounce';
import {
  calculateInvoiceTotals,
  createSaleInvoice,
  findProductByBarcodeOrPart,
  getNextInvoiceNumberPreview,
  isBatterySerialItem,
  loadSales,
} from '../../services/billingService';
import { loadCustomers, saveCustomer } from '../../services/customerService';
import { loadProducts } from '../../services/productService';
import { BUSINESS_INFO, PRODUCT_CATEGORIES } from '../../utils/constants';
import { formatCurrency } from '../../utils/formatCurrency';
import './Billing.css';

const STORAGE_HELD_BILLS_KEY = 'maghi_held_bills_v1';

function readHeldBills() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_HELD_BILLS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeHeldBills(list) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_HELD_BILLS_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

export default function Billing() {
  const { isOnline, shopSettings } = useAppContext();
  const searchRef = useRef(null);
  const barcodeRef = useRef(null);

  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [savedSales, setSavedSales] = useState([]);
  const [heldBills, setHeldBills] = useState(() => readHeldBills());
  const [loading, setLoading] = useState(true);

  const [nextInvoiceNo, setNextInvoiceNo] = useState(() => getNextInvoiceNumberPreview());
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [selectedCustomerId, setSelectedCustomerId] = useState('CUST-WALKIN');
  const [customerSearch, setCustomerSearch] = useState('');
  const [isInterstate, setIsInterstate] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [invoiceFormat, setInvoiceFormat] = useState(shopSettings.defaultInvoiceFormat || 'A4');

  const [barcodeInput, setBarcodeInput] = useState('');
  const [barcodeFeedback, setBarcodeFeedback] = useState('');
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All Categories');
  const [catalogueExpanded, setCatalogueExpanded] = useState(false);
  const debouncedQuery = useDebounce(query, 120);

  const [cart, setCart] = useState([]);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [previewInvoice, setPreviewInvoice] = useState(null);

  // Battery ID modal state
  const [pendingBatteryProduct, setPendingBatteryProduct] = useState(null);
  const [batteryIdInput, setBatteryIdInput] = useState('');
  const [batteryIdError, setBatteryIdError] = useState('');

  // Quick Add Customer modal state
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [newCustomer, setNewCustomer] = useState({
    name: '',
    phone: '',
    gstin: '',
    address: '',
  });
  const [customerErrors, setCustomerErrors] = useState({});

  // Held Bills modal state
  const [heldModalOpen, setHeldModalOpen] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([loadProducts(), loadCustomers(), loadSales()]).then(
      ([prodRes, custRes, salesRes]) => {
        if (!active) return;
        setProducts(prodRes.products);
        setCustomers(custRes.customers);
        setSavedSales(salesRes.sales);
        setLoading(false);
      }
    );
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const handleKey = (e) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'SELECT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        (c.name || '').toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q) ||
        (c.gstin || '').toLowerCase().includes(q) ||
        c.id === selectedCustomerId
    );
  }, [customers, customerSearch, selectedCustomerId]);

  const selectedCustomer =
    customers.find((c) => c.id === selectedCustomerId) ||
    customers[0] || {
      id: 'CUST-WALKIN',
      name: 'Walk-in Customer',
      address: 'Counter Cash / UPI Sale',
      phone: '',
      gstin: '',
    };

  const searchResults = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    const byCat =
      selectedCategory === 'All Categories'
        ? products
        : products.filter((p) => p.category === selectedCategory);

    if (!q) return byCat.slice(0, 18);
    return byCat
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.partNumber.toLowerCase().includes(q) ||
          (p.barcode && p.barcode.toLowerCase().includes(q)) ||
          (p.hsn && p.hsn.includes(q))
      )
      .slice(0, 18);
  }, [products, debouncedQuery, selectedCategory]);

  const showCatalogueDrawer =
    catalogueExpanded || query.trim().length > 0 || selectedCategory !== 'All Categories';

  const commitProductToCart = (product, serialNumber = '') => {
    setErrorMessage('');
    const requiresSerial = isBatterySerialItem(product);
    setCart((prev) => {
      const existing = prev.find((item) => item.id === product.id);
      if (existing) {
        const mergedSerial = serialNumber
          ? existing.serialNumber
            ? `${existing.serialNumber}, ${serialNumber}`
            : serialNumber
          : existing.serialNumber || '';
        return prev.map((item) =>
          item.id === product.id
            ? { ...item, qty: item.qty + 1, serialNumber: mergedSerial, requiresSerial }
            : item
        );
      }
      return [
        ...prev,
        {
          id: product.id,
          name: product.name,
          partNumber: product.partNumber,
          hsn: product.hsn || '',
          unit: product.unit || 'Pcs',
          mrp: product.mrp ?? null,
          purchasePrice: product.purchasePrice ?? null,
          requiresSerial,
          serialNumber,
          qty: 1,
          rate:
            product.sellingPrice !== null && product.sellingPrice !== undefined
              ? Number(product.sellingPrice)
              : 0,
          discount: 0,
          gstRate: product.gstRate ?? 18,
        },
      ];
    });
  };

  const addProduct = (product) => {
    if (isBatterySerialItem(product)) {
      const firstSerial =
        Array.isArray(product.availableSerials) && product.availableSerials.length > 0
          ? product.availableSerials[0]
          : '';
      setPendingBatteryProduct(product);
      setBatteryIdInput(firstSerial);
      setBatteryIdError('');
      return;
    }
    commitProductToCart(product);
  };

  const handleConfirmBatteryId = (e) => {
    e.preventDefault();
    const cleanId = batteryIdInput.trim();
    if (!cleanId) {
      setBatteryIdError('Enter the Battery ID / Serial Number before adding to bill.');
      return;
    }
    commitProductToCart(pendingBatteryProduct, cleanId);
    setPendingBatteryProduct(null);
    setBatteryIdInput('');
    setBatteryIdError('');
  };

  const handleBarcodeSubmit = (e) => {
    e.preventDefault();
    const raw = barcodeInput.trim();
    if (!raw) return;

    const exact = findProductByBarcodeOrPart(products, raw);
    if (exact) {
      addProduct(exact);
      setBarcodeFeedback(`Added: ${exact.name} (${exact.partNumber})`);
      setBarcodeInput('');
      return;
    }

    const q = raw.toLowerCase();
    const partialMatches = products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.partNumber.toLowerCase().includes(q) ||
        (p.hsn && p.hsn.includes(q))
    );
    if (partialMatches.length === 1) {
      addProduct(partialMatches[0]);
      setBarcodeFeedback(`Added: ${partialMatches[0].name} (${partialMatches[0].partNumber})`);
      setBarcodeInput('');
    } else if (partialMatches.length > 1) {
      setQuery(raw);
      setBarcodeFeedback(`Filtered ${partialMatches.length} matching products below.`);
    } else {
      setBarcodeFeedback(`No product matched "${raw}"`);
    }
  };

  const updateCartItem = (id, field, value) => {
    setErrorMessage('');
    setCart((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        if (field === 'serialNumber') {
          return { ...item, serialNumber: String(value || '') };
        }
        const parsed = Number(value);
        const safe = Number.isFinite(parsed) ? Math.max(field === 'qty' ? 1 : 0, parsed) : 0;
        return { ...item, [field]: safe };
      })
    );
  };

  const stepQuantity = (id, delta) => {
    setCart((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, qty: Math.max(1, item.qty + delta) } : item
      )
    );
  };

  const removeCartItem = (id) => {
    setCart((prev) => prev.filter((item) => item.id !== id));
  };

  const totals = useMemo(
    () => calculateInvoiceTotals(cart, isInterstate),
    [cart, isInterstate]
  );

  const totalUnits = useMemo(
    () => totals.computedItems.reduce((sum, it) => sum + (Number(it.qty) || 0), 0),
    [totals.computedItems]
  );

  const handleHoldBill = () => {
    if (cart.length === 0) {
      setErrorMessage('Add at least one item before holding a bill.');
      return;
    }
    const heldEntry = {
      id: `HOLD-${Date.now()}`,
      createdAt: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      customerId: selectedCustomer.id,
      customerName: selectedCustomer.name,
      isInterstate,
      paymentMethod,
      invoiceFormat,
      items: cart,
      grandTotal: totals.grandTotal,
    };
    const nextHeld = [heldEntry, ...heldBills];
    writeHeldBills(nextHeld);
    setHeldBills(nextHeld);
    setCart([]);
    setErrorMessage('');
    setStatusMessage(`Bill held for ${selectedCustomer.name} (${formatCurrency(totals.grandTotal)}).`);
  };

  const handleResumeHeldBill = (held) => {
    setCart(held.items || []);
    setSelectedCustomerId(held.customerId || 'CUST-WALKIN');
    setIsInterstate(Boolean(held.isInterstate));
    setPaymentMethod(held.paymentMethod || 'Cash');
    setInvoiceFormat(held.invoiceFormat || 'A4');

    const remaining = heldBills.filter((h) => h.id !== held.id);
    writeHeldBills(remaining);
    setHeldBills(remaining);
    setHeldModalOpen(false);
    setStatusMessage(`Resumed held bill for ${held.customerName}.`);
  };

  const handleDiscardHeldBill = (heldId) => {
    const remaining = heldBills.filter((h) => h.id !== heldId);
    writeHeldBills(remaining);
    setHeldBills(remaining);
  };

  const handleQuickAddCustomer = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!newCustomer.name.trim()) {
      errs.name = 'Customer name is required.';
    }
    if (Object.keys(errs).length > 0) {
      setCustomerErrors(errs);
      return;
    }

    setSavingCustomer(true);
    try {
      const res = await saveCustomer(
        {
          name: newCustomer.name.trim(),
          phone: newCustomer.phone.trim(),
          gstin: newCustomer.gstin.trim().toUpperCase(),
          address: newCustomer.address.trim() || 'Tamil Nadu',
          state: 'Tamil Nadu (33)',
          creditBalance: 0,
        },
        customers
      );
      setCustomers(res.customers);
      setSelectedCustomerId(res.customer.id);
      setCustomerSearch('');
      setNewCustomer({ name: '', phone: '', gstin: '', address: '' });
      setCustomerErrors({});
      setCustomerModalOpen(false);
      setStatusMessage(`Customer "${res.customer.name}" added & selected · ${res.cloudMessage}`);
    } finally {
      setSavingCustomer(false);
    }
  };

  const saveCurrentBill = async ({ openPrintModal = false } = {}) => {
    if (cart.length === 0) {
      setErrorMessage('Add at least one product to the cart before saving.');
      return;
    }
    const zeroPriceItem = cart.find((it) => !Number(it.rate) || Number(it.rate) <= 0);
    if (zeroPriceItem) {
      setErrorMessage(
        `Please enter a selling price (> ₹0) for "${zeroPriceItem.name}" before saving.`
      );
      return;
    }
    const missingSerialItem = cart.find(
      (it) => it.requiresSerial && !String(it.serialNumber || '').trim()
    );
    if (missingSerialItem) {
      setErrorMessage(
        `Enter the Battery ID / Serial Number for "${missingSerialItem.name}" before saving.`
      );
      return;
    }

    setSaving(true);
    setErrorMessage('');
    try {
      const res = await createSaleInvoice(
        {
          date: invoiceDate,
          customerId: selectedCustomer.id,
          customerName: selectedCustomer.name,
          customerAddress: selectedCustomer.address,
          customerPhone:
            selectedCustomer.phone && selectedCustomer.phone !== '—'
              ? selectedCustomer.phone
              : '',
          customerGstin:
            selectedCustomer.gstin && selectedCustomer.gstin !== '—'
              ? selectedCustomer.gstin
              : '',
          isInterstate,
          paymentMethod,
          items: cart,
        },
        savedSales
      );

      setSavedSales(res.sales);
      setNextInvoiceNo(res.nextInvoicePreview);
      setStatusMessage(res.cloudMessage);
      setCart([]);

      const refreshedProducts = await loadProducts();
      setProducts(refreshedProducts.products);

      if (openPrintModal) {
        setPreviewInvoice(res.invoice);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <PageContainer
      title="Fast POS Billing Counter"
      description="GST Tax Invoices, 80mm thermal receipts, instant barcode lookup, battery ID tracking & customer quick-add."
      badge={
        <StatusBadge tone={isOnline ? 'green' : 'amber'} dot>
          {isOnline ? 'POS Ready · Online' : 'POS Ready · Offline'}
        </StatusBadge>
      }
      actions={
        <>
          <div className="segmented-group" role="group" aria-label="Invoice Print Format">
            <button
              type="button"
              onClick={() => setInvoiceFormat('A4')}
              className={`segmented-btn ${invoiceFormat === 'A4' ? 'active' : ''}`}
            >
              GST Tax Invoice
            </button>
            <button
              type="button"
              onClick={() => setInvoiceFormat('80mm')}
              className={`segmented-btn ${invoiceFormat === '80mm' ? 'active' : ''}`}
            >
              80mm Cash Memo
            </button>
          </div>

          <Button
            variant="outlineNavy"
            size="sm"
            icon={PauseCircle}
            onClick={() => setHeldModalOpen(true)}
          >
            Held ({heldBills.length})
          </Button>

          <Link to="/reports">
            <Button variant="secondary" size="sm" icon={FileBarChart2}>
              Saved Invoices &amp; PDF
            </Button>
          </Link>
        </>
      }
    >
      {statusMessage && (
        <div className="products-action-banner" role="status">
          {statusMessage}
        </div>
      )}

      {loading ? (
        <LoadingSpinner label="Loading 54-item catalogue & customer accounts..." />
      ) : (
        <>
          {/* Top Unified Barcode, Search & Category Pill Toolbar */}
          <div className="card pos-toolbar-card">
            <div className="pos-search-filter-row">
              <div className="pos-inputs-cluster">
                <form onSubmit={handleBarcodeSubmit} className="pos-barcode-form">
                  <Barcode size={16} className="pos-barcode-icon" aria-hidden="true" />
                  <input
                    ref={barcodeRef}
                    id="billing-barcode-input"
                    type="text"
                    value={barcodeInput}
                    onChange={(e) => setBarcodeInput(e.target.value)}
                    placeholder="Scan Barcode / Part No (Enter)..."
                    className="pos-barcode-input"
                    aria-label="Scan barcode or enter part number"
                  />
                </form>

                <div className="pos-search-grow">
                  <SearchBar
                    inputRef={searchRef}
                    value={query}
                    onChange={setQuery}
                    placeholder="Search spare part, battery, part no, or HSN..."
                    shortcutHint="/"
                  />
                </div>

                <Button
                  size="sm"
                  variant="outlineNavy"
                  icon={showCatalogueDrawer ? ChevronUp : ChevronDown}
                  onClick={() => setCatalogueExpanded((prev) => !prev)}
                >
                  {showCatalogueDrawer ? 'Hide Items' : `Browse (${products.length})`}
                </Button>
              </div>

              <div className="pos-category-pills" role="group" aria-label="Filter by category">
                {PRODUCT_CATEGORIES.slice(0, 7).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`pos-cat-pill ${selectedCategory === cat ? 'active' : ''}`}
                  >
                    {cat === 'All Categories' ? 'All' : cat}
                  </button>
                ))}
              </div>
            </div>

            {barcodeFeedback && (
              <div className="billing-barcode-feedback text-navy">{barcodeFeedback}</div>
            )}

            {showCatalogueDrawer && (
              <div className="pos-catalogue-drawer">
                <div className="pos-catalogue-drawer-head">
                  <span className="fw-semibold text-navy">
                    Matching Items ({searchResults.length})
                    {selectedCategory !== 'All Categories' ? ` · ${selectedCategory}` : ''}
                  </span>
                  <button
                    type="button"
                    className="btn-icon-only"
                    onClick={() => {
                      setQuery('');
                      setSelectedCategory('All Categories');
                      setCatalogueExpanded(false);
                    }}
                    aria-label="Clear search filters"
                  >
                    Clear
                  </button>
                </div>

                <div className="pos-catalogue-grid">
                  {searchResults.length === 0 ? (
                    <div className="muted-text">No matching spare parts or batteries found.</div>
                  ) : (
                    searchResults.map((product) => (
                      <div key={product.id} className="pos-catalogue-item">
                        <div>
                          <div className="fw-semibold">{product.name}</div>
                          <div className="pos-catalogue-meta">
                            <span className="billing-part-tag">{product.partNumber}</span>
                            {product.hsn && <span>HSN {product.hsn}</span>}
                            <span>GST {product.gstRate}%</span>
                            <span
                              className={product.stock <= product.minStock ? 'text-amber' : 'text-green'}
                            >
                              Stock: {product.stock} {product.unit || 'Pcs'}
                            </span>
                            {isBatterySerialItem(product) && (
                              <StatusBadge tone="navy">Battery ID</StatusBadge>
                            )}
                          </div>
                        </div>
                        <Button
                          variant="outlineNavy"
                          size="sm"
                          icon={Plus}
                          onClick={() => addProduct(product)}
                        >
                          Add
                        </Button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Main Fast POS Workspace: Left Cart (8fr) + Right Sticky Bill Summary (4fr) */}
          <div className="pos-workspace-grid">
            {/* Left: Customer Selection Bar + Full-Height Cart Table */}
            <div className="card pos-cart-panel">
              <div className="pos-customer-bar">
                <div className="pos-customer-controls">
                  <SearchBar
                    value={customerSearch}
                    onChange={setCustomerSearch}
                    placeholder="Filter customer by Name or Mobile #..."
                  />
                  <select
                    id="billing-customer"
                    value={selectedCustomerId}
                    onChange={(e) => setSelectedCustomerId(e.target.value)}
                    className="pos-customer-select"
                    aria-label="Select billing customer"
                  >
                    {filteredCustomers.map((cust) => (
                      <option key={cust.id} value={cust.id}>
                        {cust.phone && cust.phone !== '—'
                          ? `${cust.name} (${cust.phone})`
                          : cust.name}
                      </option>
                    ))}
                  </select>
                  <Button
                    size="sm"
                    variant="outlineNavy"
                    icon={UserPlus}
                    onClick={() => {
                      setCustomerErrors({});
                      setCustomerModalOpen(true);
                    }}
                  >
                    + Add Customer
                  </Button>
                </div>

                <div className="pos-billto-chips">
                  <span className="pos-billto-pill">
                    <strong>BILL TO:</strong> {selectedCustomer.name}
                  </span>
                  {selectedCustomer.phone && selectedCustomer.phone !== '—' && (
                    <span className="pos-billto-pill font-mono">
                      Ph: {selectedCustomer.phone}
                    </span>
                  )}
                  {selectedCustomer.gstin && selectedCustomer.gstin !== '—' && (
                    <span className="pos-billto-pill font-mono">
                      GSTIN: {selectedCustomer.gstin}
                    </span>
                  )}
                </div>
              </div>

              <div className="table-wrapper pos-cart-table-wrap">
                <table className="data-table billing-cart-table">
                  <thead>
                    <tr>
                      <th>Item Description</th>
                      <th className="text-center">Qty</th>
                      <th className="text-right">Price (₹)</th>
                      <th className="text-right">Disc (₹)</th>
                      <th className="text-right">GST</th>
                      <th className="text-right">Total (₹)</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {totals.computedItems.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="pos-cart-empty-cell">
                          <div className="pos-cart-empty-box">
                            <ShoppingCart size={34} aria-hidden="true" />
                            <div className="fw-semibold text-navy">Cart is empty</div>
                            <div className="muted-text">
                              Scan a barcode or search spare parts / batteries above to add items
                            </div>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      totals.computedItems.map((item) => (
                        <tr key={item.id}>
                          <td>
                            <div className="fw-semibold">{item.name}</div>
                            <div className="muted-text font-mono">
                              {item.partNumber} {item.hsn ? `· HSN ${item.hsn}` : ''}
                            </div>
                            {(item.requiresSerial || item.serialNumber) && (
                              <div className="billing-serial-row">
                                <span className="billing-serial-label">Battery ID:</span>
                                <input
                                  type="text"
                                  value={item.serialNumber || ''}
                                  onChange={(e) =>
                                    updateCartItem(item.id, 'serialNumber', e.target.value)
                                  }
                                  placeholder="e.g. A1F6B223532"
                                  className={`billing-serial-input ${
                                    item.requiresSerial && !String(item.serialNumber || '').trim()
                                      ? 'form-control-error'
                                      : ''
                                  }`.trim()}
                                  aria-label={`Battery ID for ${item.name}`}
                                />
                              </div>
                            )}
                          </td>
                          <td className="text-center">
                            <div className="billing-qty-group">
                              <button
                                type="button"
                                onClick={() => stepQuantity(item.id, -1)}
                                className="billing-qty-btn"
                                aria-label={`Decrease quantity for ${item.name}`}
                              >
                                <Minus size={12} />
                              </button>
                              <input
                                type="number"
                                min="1"
                                value={item.qty}
                                onChange={(e) => updateCartItem(item.id, 'qty', e.target.value)}
                                className="billing-qty-input"
                                aria-label={`Quantity for ${item.name}`}
                              />
                              <button
                                type="button"
                                onClick={() => stepQuantity(item.id, 1)}
                                className="billing-qty-btn"
                                aria-label={`Increase quantity for ${item.name}`}
                              >
                                <Plus size={12} />
                              </button>
                            </div>
                          </td>
                          <td className="text-right">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={item.rate}
                              onChange={(e) => updateCartItem(item.id, 'rate', e.target.value)}
                              className={`billing-cell-input ${item.rate <= 0 ? 'form-control-error' : ''}`}
                              aria-label={`Unit price for ${item.name}`}
                            />
                            {(item.mrp || item.purchasePrice) && (
                              <div className="muted-text tabular-nums">
                                {item.mrp
                                  ? `MRP ${formatCurrency(item.mrp)}`
                                  : `Cost ${formatCurrency(item.purchasePrice)}`}
                              </div>
                            )}
                          </td>
                          <td className="text-right">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={item.discount}
                              onChange={(e) => updateCartItem(item.id, 'discount', e.target.value)}
                              className="billing-cell-input billing-discount-input"
                              aria-label={`Discount for ${item.name}`}
                            />
                          </td>
                          <td className="text-right">
                            <select
                              value={item.gstRate}
                              onChange={(e) => updateCartItem(item.id, 'gstRate', e.target.value)}
                              className="billing-gst-select"
                              aria-label={`GST rate for ${item.name}`}
                            >
                              {BUSINESS_INFO.supportedGstRates.map((rate) => (
                                <option key={rate} value={rate}>
                                  {rate}%
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="text-right tabular-nums fw-bold text-navy">
                            {formatCurrency(item.total)}
                          </td>
                          <td className="text-right">
                            <button
                              type="button"
                              onClick={() => removeCartItem(item.id)}
                              className="btn-icon-only btn-icon-danger"
                              aria-label={`Remove ${item.name}`}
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

              <div className="pos-cart-footer">
                <span>
                  Items: <strong>{cart.length}</strong> &nbsp;|&nbsp; Total Units:{' '}
                  <strong>{totalUnits}</strong>
                </span>
                <span className="font-mono">
                  Next Invoice: <strong>{nextInvoiceNo}</strong>
                </span>
              </div>
            </div>

            {/* Right: Bill Summary Card */}
            <div className="card pos-summary-panel">
              <div className="pos-summary-head">
                <h2 className="pos-summary-title">Bill Summary</h2>
                <StatusBadge tone="navy">
                  {invoiceFormat === '80mm' ? '80MM CASH MEMO' : 'GST TAX INVOICE'}
                </StatusBadge>
              </div>

              <div className="pos-meta-compact">
                <Input
                  id="billing-invoice-no"
                  label="Invoice #"
                  readOnly
                  value={nextInvoiceNo}
                  className="font-mono fw-bold"
                />
                <Input
                  id="billing-invoice-date"
                  label="Bill Date"
                  type="date"
                  value={invoiceDate}
                  onChange={(e) => setInvoiceDate(e.target.value)}
                />
              </div>

              <div className="stack-sm">
                <span className="form-label">Supply State / Tax Split</span>
                <div className="billing-toggle-row">
                  <button
                    type="button"
                    onClick={() => setIsInterstate(false)}
                    className={`billing-toggle-btn ${!isInterstate ? 'active' : ''}`}
                  >
                    TN (CGST+SGST)
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsInterstate(true)}
                    className={`billing-toggle-btn ${isInterstate ? 'active' : ''}`}
                  >
                    Interstate (IGST)
                  </button>
                </div>
              </div>

              <div className="stack-sm">
                <span className="form-label">Payment Mode</span>
                <div className="billing-payment-modes">
                  {['Cash', 'UPI', 'Card', 'Credit'].map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setPaymentMethod(mode)}
                      className={`billing-mode-btn ${paymentMethod === mode ? 'active' : ''}`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pos-breakdown-rows">
                <div className="billing-summary-row">
                  <span>Gross Subtotal (Taxable)</span>
                  <span className="tabular-nums fw-semibold">
                    {formatCurrency(totals.subtotal)}
                  </span>
                </div>
                {isInterstate ? (
                  <div className="billing-summary-row">
                    <span>IGST</span>
                    <span className="tabular-nums">{formatCurrency(totals.igst)}</span>
                  </div>
                ) : (
                  <>
                    <div className="billing-summary-row">
                      <span>CGST</span>
                      <span className="tabular-nums">{formatCurrency(totals.cgst)}</span>
                    </div>
                    <div className="billing-summary-row">
                      <span>SGST</span>
                      <span className="tabular-nums">{formatCurrency(totals.sgst)}</span>
                    </div>
                  </>
                )}
                <div className="billing-summary-row">
                  <span>Round Off</span>
                  <span className="tabular-nums">{formatCurrency(totals.roundOff)}</span>
                </div>
              </div>

              {errorMessage && (
                <div className="billing-ui-alert" role="alert">
                  {errorMessage}
                </div>
              )}

              <div className="pos-grand-hero">
                <div className="pos-grand-hero-label">Grand Total Payable</div>
                <div className="pos-grand-hero-amount">{formatCurrency(totals.grandTotal)}</div>
                {cart.length > 0 && (
                  <div className="pos-grand-hero-words">{totals.amountInWords}</div>
                )}
              </div>

              <div className="pos-checkout-actions">
                <Button
                  variant="secondary"
                  size="lg"
                  icon={PauseCircle}
                  disabled={saving || cart.length === 0}
                  onClick={handleHoldBill}
                >
                  Hold Bill
                </Button>
                <Button
                  variant="success"
                  size="lg"
                  icon={Printer}
                  disabled={saving}
                  onClick={() => saveCurrentBill({ openPrintModal: true })}
                >
                  {saving ? 'Saving...' : 'Pay / Print'}
                </Button>
              </div>

              <Button
                variant="outlineNavy"
                size="sm"
                fullWidth
                icon={Save}
                disabled={saving}
                onClick={() => saveCurrentBill({ openPrintModal: false })}
              >
                Save Only (No Print)
              </Button>
            </div>
          </div>
        </>
      )}

      {/* Battery ID / Serial Number Modal */}
      <Modal
        open={Boolean(pendingBatteryProduct)}
        onClose={() => setPendingBatteryProduct(null)}
        title={`Enter Battery ID — ${pendingBatteryProduct?.partNumber || ''}`}
        subtitle={`${pendingBatteryProduct?.name || ''} · Serial number is printed on the GST invoice for warranty`}
      >
        <form onSubmit={handleConfirmBatteryId} noValidate className="stack-md">
          {Array.isArray(pendingBatteryProduct?.availableSerials) &&
            pendingBatteryProduct.availableSerials.length > 0 && (
              <div className="stack-sm">
                <span className="form-label">In-Stock Battery Serial ID(s):</span>
                <div className="billing-serial-chips">
                  {pendingBatteryProduct.availableSerials.map((serial) => (
                    <Button
                      key={serial}
                      size="sm"
                      variant={batteryIdInput === serial ? 'primary' : 'outlineNavy'}
                      onClick={() => {
                        setBatteryIdInput(serial);
                        setBatteryIdError('');
                      }}
                    >
                      {pendingBatteryProduct.partNumber}-{serial}
                    </Button>
                  ))}
                </div>
              </div>
            )}

          <div className="form-field">
            <label htmlFor="battery-serial-modal-input" className="form-label">
              Battery ID / Serial Number *
            </label>
            <input
              id="battery-serial-modal-input"
              type="text"
              autoFocus
              value={batteryIdInput}
              onChange={(e) => {
                setBatteryIdInput(e.target.value);
                setBatteryIdError('');
              }}
              placeholder="e.g. A1F6B223532 or EKO60L-A216G024854"
              className={`form-control font-mono ${batteryIdError ? 'form-control-error' : ''}`}
            />
            {batteryIdError && <span className="form-error-text">{batteryIdError}</span>}
          </div>

          <div className="modal-form-actions">
            <Button variant="secondary" onClick={() => setPendingBatteryProduct(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="success" icon={Plus}>
              Add Battery to Bill
            </Button>
          </div>
        </form>
      </Modal>

      {/* Quick Add Customer Modal */}
      <Modal
        open={customerModalOpen}
        onClose={() => setCustomerModalOpen(false)}
        title="Add New Customer"
        subtitle="Creates a customer account, syncs to Google Sheets, and selects it for the current bill."
      >
        <form onSubmit={handleQuickAddCustomer} noValidate className="stack-md">
          <div className="modal-form-grid">
            <div className="form-field">
              <label htmlFor="pos-cust-name" className="form-label">
                Customer / Workshop Name *
              </label>
              <input
                id="pos-cust-name"
                type="text"
                autoFocus
                value={newCustomer.name}
                onChange={(e) => {
                  setNewCustomer((c) => ({ ...c, name: e.target.value }));
                  setCustomerErrors({});
                }}
                placeholder="e.g. Sri Murugan Auto Works"
                className={`form-control ${customerErrors.name ? 'form-control-error' : ''}`}
              />
              {customerErrors.name && (
                <span className="form-error-text">{customerErrors.name}</span>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="pos-cust-phone" className="form-label">
                Mobile Number
              </label>
              <input
                id="pos-cust-phone"
                type="text"
                value={newCustomer.phone}
                onChange={(e) => setNewCustomer((c) => ({ ...c, phone: e.target.value }))}
                placeholder="e.g. 9876543210"
                className="form-control font-mono"
              />
            </div>

            <div className="form-field">
              <label htmlFor="pos-cust-gstin" className="form-label">
                GSTIN (Optional)
              </label>
              <input
                id="pos-cust-gstin"
                type="text"
                value={newCustomer.gstin}
                onChange={(e) => setNewCustomer((c) => ({ ...c, gstin: e.target.value }))}
                placeholder="e.g. 33AAAAA0000A1Z5"
                className="form-control font-mono"
              />
            </div>

            <div className="form-field">
              <label htmlFor="pos-cust-address" className="form-label">
                City / Address
              </label>
              <input
                id="pos-cust-address"
                type="text"
                value={newCustomer.address}
                onChange={(e) => setNewCustomer((c) => ({ ...c, address: e.target.value }))}
                placeholder="Uthumalai / Sankaran Kovil"
                className="form-control"
              />
            </div>
          </div>

          <div className="modal-form-actions">
            <Button
              variant="secondary"
              onClick={() => setCustomerModalOpen(false)}
              disabled={savingCustomer}
            >
              Cancel
            </Button>
            <Button type="submit" variant="success" icon={Save} disabled={savingCustomer}>
              {savingCustomer ? 'Saving...' : 'Save & Select Customer'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Held Bills Drawer Modal */}
      <Modal
        open={heldModalOpen}
        onClose={() => setHeldModalOpen(false)}
        title={`Held Bills (${heldBills.length})`}
        subtitle="Resume a parked counter bill or remove completed holds."
      >
        <div className="stack-sm">
          {heldBills.length === 0 ? (
            <div className="muted-text">No bills are currently on hold.</div>
          ) : (
            heldBills.map((held) => (
              <div key={held.id} className="pos-held-row">
                <div>
                  <div className="fw-semibold text-navy">{held.customerName}</div>
                  <div className="muted-text">
                    {held.items?.length || 0} item(s) · Held at {held.createdAt} ·{' '}
                    <strong>{formatCurrency(held.grandTotal)}</strong>
                  </div>
                </div>
                <div className="page-header-actions">
                  <Button
                    size="sm"
                    variant="success"
                    icon={PlayCircle}
                    onClick={() => handleResumeHeldBill(held)}
                  >
                    Resume
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    icon={Trash2}
                    onClick={() => handleDiscardHeldBill(held.id)}
                  >
                    Discard
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </Modal>

      <InvoicePreviewModal
        key={previewInvoice?.id || invoiceFormat}
        open={Boolean(previewInvoice)}
        onClose={() => setPreviewInvoice(null)}
        invoice={previewInvoice}
        initialFormat={invoiceFormat}
      />
    </PageContainer>
  );
}
