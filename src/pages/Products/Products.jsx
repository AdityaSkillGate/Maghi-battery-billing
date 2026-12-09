import {
  AlertTriangle,
  Boxes,
  Clock,
  CloudUpload,
  Download,
  Edit3,
  IndianRupee,
  Plus,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '../../components/common/Button';
import { DataTable } from '../../components/common/DataTable';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { Modal } from '../../components/common/Modal';
import { SearchBar } from '../../components/common/SearchBar';
import { Select } from '../../components/common/Select';
import { StatCard } from '../../components/common/StatCard';
import { StatusBadge } from '../../components/common/StatusBadge';
import { PageContainer } from '../../components/layout/PageContainer';
import { useAppContext } from '../../context/AppContext';
import { useDebounce } from '../../hooks/useDebounce';
import {
  computeProductStats,
  exportProductsToCsv,
  removeProduct,
  resetToInitialInvoiceCatalogue,
  saveProduct,
  syncCatalogueToCloud,
} from '../../services/productService';
import {
  adjustProductStock,
  computeInventoryStats,
  exportStockReportCsv,
  loadInventoryData,
  loadStockMovements,
} from '../../services/stockService';
import { INITIAL_SUPPLIERS, PRODUCT_CATEGORIES } from '../../utils/constants';
import { formatCurrency } from '../../utils/formatCurrency';
import { ImportProductsModal } from './ImportProductsModal';
import { ProductFormModal } from './ProductFormModal';
import './Products.css';

export default function Products() {
  const { backendStatus } = useAppContext();
  const [searchParams, setSearchParams] = useSearchParams();
  const search = searchParams.get('q') || '';
  const rawTab = searchParams.get('tab') || 'catalogue';
  const activeTab = rawTab === 'low' || rawTab === 'movements' ? rawTab : 'catalogue';
  const debouncedSearch = useDebounce(search, 150);

  const [products, setProducts] = useState([]);
  const [movements, setMovements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState('All Categories');
  const [supplierFilter, setSupplierFilter] = useState('All Suppliers');
  const [statusFilter, setStatusFilter] = useState('All Status');
  const [movementTypeFilter, setMovementTypeFilter] = useState('ALL');

  const [editingProduct, setEditingProduct] = useState(null);
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [actionMessage, setActionMessage] = useState('');
  const [syncing, setSyncing] = useState(false);

  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjForm, setAdjForm] = useState({
    productId: '',
    mode: 'ADD',
    qty: '1',
    note: '',
  });
  const [adjError, setAdjError] = useState('');
  const [adjSaving, setAdjSaving] = useState(false);

  useEffect(() => {
    let active = true;
    loadInventoryData().then((res) => {
      if (!active) return;
      setProducts(res.products);
      setMovements(res.movements);
      const firstPhysical = res.products.find((p) => !p.isChargeItem) || res.products[0];
      if (firstPhysical) {
        setAdjForm((prev) => ({ ...prev, productId: firstPhysical.id }));
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const updateQueryParams = (nextQ, nextTab) => {
    const next = {};
    if (nextQ) next.q = nextQ;
    if (nextTab && nextTab !== 'catalogue') next.tab = nextTab;
    setSearchParams(next, { replace: true });
  };

  const handleSearchChange = (value) => {
    updateQueryParams(value, activeTab);
  };

  const handleTabChange = (nextTab) => {
    updateQueryParams(search, nextTab);
  };

  const refreshMovementsOnly = async () => {
    try {
      const movRes = await loadStockMovements();
      setMovements(movRes.movements);
    } catch {
      // Retain loaded movements if refresh fails
    }
  };

  const handleOpenAdd = () => {
    setEditingProduct(null);
    setFormModalOpen(true);
  };

  const handleOpenEdit = (row) => {
    setEditingProduct(row);
    setFormModalOpen(true);
  };

  const handleSaveProduct = async (productData) => {
    const res = await saveProduct(productData, products);
    setProducts(res.products);
    setActionMessage(
      `${res.item.name} (${res.item.partNumber}) saved. ${res.cloudResult.message}`
    );
    await refreshMovementsOnly();
  };

  const handleDeleteProduct = async (row) => {
    const res = await removeProduct(row.id, products);
    setProducts(res.products);
    setActionMessage(`Removed "${row.name}" from catalogue.`);
  };

  const handleImportCsvRows = async (rows) => {
    const merged = [...rows, ...products];
    setProducts(merged);
    if (backendStatus === 'connected') {
      const res = await syncCatalogueToCloud(rows);
      setActionMessage(
        res.ok
          ? `Imported ${rows.length} CSV rows and synced ${res.data?.imported ?? 0} new rows to Google Sheets.`
          : `Imported ${rows.length} CSV rows locally; cloud sync error: ${res.error}`
      );
    } else {
      setActionMessage(
        `Imported ${rows.length} CSV products into local catalogue (connect Google Sheets in Settings to sync).`
      );
    }
  };

  const handleSyncToGoogleSheets = async () => {
    if (backendStatus !== 'connected') {
      setActionMessage(
        'Connect your Google Apps Script URL in Settings before syncing to Google Sheets.'
      );
      return;
    }
    setSyncing(true);
    const res = await syncCatalogueToCloud(products);
    setSyncing(false);
    if (res.ok) {
      setActionMessage(
        `Google Sheets sync complete: ${res.data?.imported ?? 0} imported, ${res.data?.skipped ?? 0} already present.`
      );
    } else {
      setActionMessage(`Sync failed: ${res.error}`);
    }
  };

  const handleResetCatalogue = () => {
    const restored = resetToInitialInvoiceCatalogue();
    setProducts(restored);
    setActionMessage('Reloaded all 54 verified items from the 4 supplied shop invoices.');
  };

  const physicalProducts = useMemo(
    () => products.filter((p) => !p.isChargeItem),
    [products]
  );

  const openAdjustForProduct = (productId, mode = 'ADD') => {
    setAdjForm({
      productId: productId || physicalProducts[0]?.id || '',
      mode,
      qty: '1',
      note: '',
    });
    setAdjError('');
    setAdjustOpen(true);
  };

  const handleAdjustSubmit = async (e) => {
    e.preventDefault();
    const qtyNum = Number(adjForm.qty);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      setAdjError('Quantity must be greater than 0.');
      return;
    }

    setAdjSaving(true);
    try {
      const res = await adjustProductStock(adjForm);
      setProducts(res.products);
      setMovements(res.movements);
      setActionMessage(res.cloudMessage);
      setAdjustOpen(false);
    } catch (err) {
      setAdjError(err.message || 'Could not adjust stock.');
    } finally {
      setAdjSaving(false);
    }
  };

  const stats = useMemo(() => computeProductStats(products), [products]);
  const invStats = useMemo(() => computeInventoryStats(products), [products]);

  const lowStockItems = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return physicalProducts.filter((p) => {
      const isLow = (Number(p.stock) || 0) <= (Number(p.minStock) || 0);
      if (!isLow) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.partNumber.toLowerCase().includes(q) ||
        (p.supplier && p.supplier.toLowerCase().includes(q))
      );
    });
  }, [physicalProducts, debouncedSearch]);

  const allLowStockCount = useMemo(
    () =>
      physicalProducts.filter((p) => (Number(p.stock) || 0) <= (Number(p.minStock) || 0)).length,
    [physicalProducts]
  );

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return products.filter((p) => {
      const matchesCat = category === 'All Categories' || p.category === category;
      const matchesSupplier = supplierFilter === 'All Suppliers' || p.supplier === supplierFilter;
      const stockNum = Number(p.stock) || 0;
      const minNum = Number(p.minStock) || 0;
      const matchesStatus =
        statusFilter === 'All Status'
          ? true
          : statusFilter === 'Duplicate Part Check'
            ? Boolean(p.duplicatePart)
            : statusFilter === 'Out of Stock'
              ? !p.isChargeItem && stockNum === 0
              : statusFilter === 'Low Stock'
                ? !p.isChargeItem && stockNum <= minNum
                : p.status === statusFilter;
      const matchesText =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.partNumber.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q)) ||
        (p.hsn && p.hsn.includes(q)) ||
        (p.supplier && p.supplier.toLowerCase().includes(q));
      return matchesCat && matchesSupplier && matchesStatus && matchesText;
    });
  }, [products, debouncedSearch, category, supplierFilter, statusFilter]);

  const filteredMovements = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return movements.filter((m) => {
      const matchesType = movementTypeFilter === 'ALL' || m.type === movementTypeFilter;
      const matchesText =
        !q ||
        String(m.productName || '').toLowerCase().includes(q) ||
        String(m.partNumber || '').toLowerCase().includes(q) ||
        String(m.referenceId || '').toLowerCase().includes(q) ||
        String(m.note || '').toLowerCase().includes(q);
      return matchesType && matchesText;
    });
  }, [movements, movementTypeFilter, debouncedSearch]);

  const renderSellingPriceCell = (row) => {
    if (row.sellingPrice === null || row.sellingPrice === undefined) {
      return <StatusBadge tone="amber">Set Price</StatusBadge>;
    }
    const base = Number(row.sellingPrice) || 0;
    const gst = Number(row.gstRate) || 0;
    const withGst = Math.round(base * (1 + gst / 100) * 100) / 100;
    return (
      <div className="products-table-price-stack">
        <span className="fw-bold text-navy">{formatCurrency(base)}</span>
        <span className="products-table-price-sub">
          {gst > 0 ? `With GST: ${formatCurrency(withGst)}` : '0% GST'}
        </span>
      </div>
    );
  };

  const columns = [
    {
      key: 'name',
      header: 'Product Name',
      render: (row) => (
        <div>
          <div className="fw-semibold text-navy">{row.name}</div>
          <div className="muted-text">
            {row.supplier || 'Manual Entry'}
            {row.brand ? ` · ${row.brand}` : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'partNumber',
      header: 'Part Number',
      render: (row) => (
        <div className="stack-sm">
          <span className="font-mono fw-semibold">{row.partNumber}</span>
          {row.duplicatePart && <StatusBadge tone="red">Duplicate Part</StatusBadge>}
        </div>
      ),
    },
    {
      key: 'barcode',
      header: 'Barcode',
      render: (row) => <span className="font-mono muted-text">{row.barcode || '—'}</span>,
    },
    { key: 'category', header: 'Category' },
    {
      key: 'hsn',
      header: 'HSN Code',
      render: (row) => <span className="font-mono">{row.hsn || '—'}</span>,
    },
    {
      key: 'purchasePrice',
      header: 'Purchase Price',
      align: 'right',
      render: (row) =>
        row.purchasePrice !== null && row.purchasePrice !== undefined ? (
          formatCurrency(row.purchasePrice)
        ) : (
          <span className="muted-text">Pending</span>
        ),
    },
    {
      key: 'mrp',
      header: 'MRP',
      align: 'right',
      render: (row) =>
        row.mrp !== null && row.mrp !== undefined ? (
          formatCurrency(row.mrp)
        ) : (
          <span className="muted-text">—</span>
        ),
    },
    {
      key: 'sellingPrice',
      header: 'Selling Price',
      align: 'right',
      render: renderSellingPriceCell,
    },
    {
      key: 'gstRate',
      header: 'GST',
      align: 'right',
      render: (row) => <StatusBadge tone="navy">{row.gstRate}%</StatusBadge>,
    },
    {
      key: 'stock',
      header: 'Stock',
      align: 'right',
      render: (row) => (
        <div className="products-table-price-stack">
          <span className="fw-semibold tabular-nums">
            {row.stock} {row.unit || 'Pcs'}
          </span>
          {!row.isChargeItem && (
            <span className="products-table-price-sub">Min {row.minStock ?? 0}</span>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <StatusBadge
          tone={
            row.status === 'Active'
              ? 'green'
              : row.status === 'Low Stock'
                ? 'red'
                : 'amber'
          }
        >
          {row.status}
        </StatusBadge>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="products-row-actions">
          {!row.isChargeItem && (
            <button
              type="button"
              className="btn-icon-only"
              title="Adjust or Set Opening Stock"
              onClick={() => openAdjustForProduct(row.id, row.stock === 0 ? 'OPENING' : 'ADD')}
              aria-label={`Adjust stock for ${row.name}`}
            >
              <SlidersHorizontal size={15} />
            </button>
          )}
          <button
            type="button"
            className="btn-icon-only"
            title="Edit & Verify Price / Stock"
            onClick={() => handleOpenEdit(row)}
            aria-label={`Edit ${row.name}`}
          >
            <Edit3 size={15} />
          </button>
          <button
            type="button"
            className="btn-icon-only btn-icon-danger"
            title="Delete product"
            onClick={() => handleDeleteProduct(row)}
            aria-label={`Delete ${row.name}`}
          >
            <Trash2 size={15} />
          </button>
        </div>
      ),
    },
  ];

  const lowStockColumns = [
    {
      key: 'partNumber',
      header: 'Part No',
      render: (row) => <span className="font-mono fw-bold text-navy">{row.partNumber}</span>,
    },
    {
      key: 'name',
      header: 'Item Name',
      render: (row) => (
        <div>
          <div className="fw-semibold text-navy">{row.name}</div>
          <div className="muted-text">{row.supplier || '—'}</div>
        </div>
      ),
    },
    { key: 'category', header: 'Category' },
    {
      key: 'sellingPrice',
      header: 'Selling Price',
      align: 'right',
      render: renderSellingPriceCell,
    },
    {
      key: 'stock',
      header: 'Available Stock',
      align: 'right',
      render: (row) => (
        <span className="fw-bold tabular-nums">
          {row.stock} {row.unit || 'Pcs'}
        </span>
      ),
    },
    {
      key: 'minStock',
      header: 'Min Alert',
      align: 'right',
      render: (row) => <span className="muted-text tabular-nums">{row.minStock}</span>,
    },
    {
      key: 'health',
      header: 'Status',
      render: (row) =>
        row.stock === 0 ? (
          <StatusBadge tone="red">Out of Stock</StatusBadge>
        ) : (
          <StatusBadge tone="amber">Low Stock</StatusBadge>
        ),
    },
    {
      key: 'adjustAction',
      header: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="products-stock-actions">
          <Button
            variant="outlineNavy"
            size="sm"
            onClick={() => openAdjustForProduct(row.id, row.stock === 0 ? 'OPENING' : 'ADD')}
          >
            {row.stock === 0 ? 'Set Opening' : 'Adjust'}
          </Button>
          <button
            type="button"
            className="btn-icon-only"
            title="Edit Product"
            onClick={() => handleOpenEdit(row)}
            aria-label={`Edit ${row.name}`}
          >
            <Edit3 size={15} />
          </button>
        </div>
      ),
    },
  ];

  const movementColumns = [
    { key: 'date', header: 'Date' },
    {
      key: 'productName',
      header: 'Product',
      render: (row) => (
        <div>
          <div className="fw-semibold">{row.productName}</div>
          <div className="muted-text font-mono">{row.partNumber}</div>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Movement Type',
      render: (row) => (
        <StatusBadge
          tone={
            row.type === 'PURCHASE_IN' || row.type === 'OPENING' || row.type === 'REVERSAL'
              ? 'green'
              : row.type === 'SALE_OUT' || row.type === 'RETURN'
                ? 'amber'
                : 'navy'
          }
        >
          {row.type}
        </StatusBadge>
      ),
    },
    {
      key: 'qtyChange',
      header: 'Qty Change',
      align: 'right',
      render: (row) => (
        <span className="font-mono fw-bold">
          {row.qtyChange > 0 && row.type !== 'OPENING' ? `+${row.qtyChange}` : row.qtyChange}
        </span>
      ),
    },
    {
      key: 'referenceId',
      header: 'Reference',
      render: (row) => <span className="font-mono">{row.referenceId}</span>,
    },
    { key: 'note', header: 'Note' },
  ];

  return (
    <PageContainer
      title="Products & Inventory"
      description="Unified product catalogue, Without/With GST counter pricing, shelf stock levels, low-stock alerts, and stock movement logs."
      badge={<StatusBadge tone="green">Unified Stock &amp; Catalogue</StatusBadge>}
      notice="54 Supplier Invoice Items Loaded: Manage pricing (Excl./Incl. GST), HSN codes, battery serial IDs, opening counts, and Stock_Movements logs in one place."
      actions={
        <>
          <Button variant="ghost" size="sm" icon={RotateCcw} onClick={handleResetCatalogue}>
            Reset 54 Items
          </Button>
          <Button
            variant="outlineNavy"
            icon={CloudUpload}
            disabled={syncing}
            onClick={handleSyncToGoogleSheets}
          >
            {syncing ? 'Syncing...' : 'Sync Sheets'}
          </Button>
          <Button variant="secondary" icon={Upload} onClick={() => setImportModalOpen(true)}>
            Import CSV
          </Button>
          <Button
            variant="secondary"
            icon={Download}
            onClick={() =>
              activeTab === 'low' || activeTab === 'movements'
                ? exportStockReportCsv(physicalProducts)
                : exportProductsToCsv(filtered)
            }
          >
            {activeTab === 'catalogue' ? 'Export Products' : 'Export Stock CSV'}
          </Button>
          <Button
            variant="outlineNavy"
            icon={SlidersHorizontal}
            onClick={() => openAdjustForProduct(physicalProducts[0]?.id, 'ADD')}
          >
            Adjust Stock
          </Button>
          <Button variant="success" icon={Plus} onClick={handleOpenAdd}>
            Add Product
          </Button>
        </>
      }
    >
      <div className="products-kpi-grid">
        <StatCard
          label="Catalogue & Physical SKUs"
          value={`${stats.total} SKUs`}
          subtext={`${invStats.totalUnits} units across ${invStats.totalSkus} physical SKUs`}
          icon={Boxes}
          tone="navy"
        />
        <StatCard
          label="Pending Verification"
          value={`${stats.pendingVerification} Items`}
          subtext={`${stats.duplicateAlerts} duplicate part checks flagged`}
          icon={Clock}
          tone="amber"
        />
        <StatCard
          label="Low-Stock Alerts"
          value={`${invStats.lowStock} Items`}
          subtext={`${invStats.outOfStock} out of stock · min alert check`}
          icon={AlertTriangle}
          tone="amber"
          badgeText={invStats.lowStock > 0 ? 'Reorder' : 'Healthy'}
          badgeTone={invStats.lowStock > 0 ? 'amber' : 'green'}
        />
        <StatCard
          label="Est. Stock Value"
          value={formatCurrency(invStats.stockValue)}
          subtext={`${stats.verifiedActive} verified active SKUs`}
          icon={IndianRupee}
          tone="green"
        />
      </div>

      <div className="segmented-group" role="tablist" aria-label="Products and inventory sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'catalogue'}
          onClick={() => handleTabChange('catalogue')}
          className={`segmented-btn ${activeTab === 'catalogue' ? 'active' : ''}`}
        >
          Catalogue &amp; Stock ({products.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'low'}
          onClick={() => handleTabChange('low')}
          className={`segmented-btn ${activeTab === 'low' ? 'active' : ''}`}
        >
          Low Stock Alerts ({allLowStockCount})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'movements'}
          onClick={() => handleTabChange('movements')}
          className={`segmented-btn ${activeTab === 'movements' ? 'active' : ''}`}
        >
          Stock Movements ({movements.length})
        </button>
      </div>

      <div className="card">
        {actionMessage && (
          <div className="products-action-banner" role="status">
            {actionMessage}
          </div>
        )}

        {loading ? (
          <LoadingSpinner label="Loading products & stock inventory..." />
        ) : activeTab === 'low' ? (
          <>
            <div className="products-tab-toolbar">
              <SearchBar
                value={search}
                onChange={handleSearchChange}
                placeholder="Search low-stock items by name, part no, or supplier..."
              />
              <Button
                variant="secondary"
                icon={Download}
                onClick={() => exportStockReportCsv(physicalProducts)}
              >
                Export Stock CSV
              </Button>
            </div>
            <DataTable
              columns={lowStockColumns}
              data={lowStockItems}
              emptyTitle="No low stock items"
              emptySubtitle="All tracked SKUs are above their minimum alert level."
            />
          </>
        ) : activeTab === 'movements' ? (
          <>
            <div className="products-tab-toolbar">
              <SearchBar
                value={search}
                onChange={handleSearchChange}
                placeholder="Search movements by product, part no, reference, or note..."
              />
              <Select
                id="mov-type-filter"
                value={movementTypeFilter}
                onChange={(e) => setMovementTypeFilter(e.target.value)}
                options={[
                  { value: 'ALL', label: 'All Movement Types' },
                  'OPENING',
                  'PURCHASE_IN',
                  'SALE_OUT',
                  'REVERSAL',
                  'RETURN',
                  'ADJUSTMENT',
                ]}
              />
            </div>
            <DataTable
              columns={movementColumns}
              data={filteredMovements}
              emptyTitle="No stock movements recorded yet"
              emptySubtitle="Set opening stock, adjust shelf stock, or complete a sale to generate movements."
            />
          </>
        ) : (
          <>
            <div className="products-toolbar">
              <SearchBar
                value={search}
                onChange={handleSearchChange}
                placeholder="Search by product name, part number, barcode, HSN, or supplier..."
              />
              <Select
                id="products-category-filter"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                options={PRODUCT_CATEGORIES}
              />
              <Select
                id="products-supplier-filter"
                value={supplierFilter}
                onChange={(e) => setSupplierFilter(e.target.value)}
                options={['All Suppliers', ...INITIAL_SUPPLIERS.map((s) => s.name)]}
              />
              <Select
                id="products-status-filter"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                options={[
                  'All Status',
                  'Pending Verification',
                  'Active',
                  'Low Stock',
                  'Out of Stock',
                  'Duplicate Part Check',
                ]}
              />
            </div>

            <DataTable
              columns={columns}
              data={filtered}
              emptyTitle="No matching products"
              emptySubtitle="Try clearing filters or click Add Product to create a new SKU."
            />
          </>
        )}
      </div>

      <ProductFormModal
        key={editingProduct?.id || (formModalOpen ? 'new' : 'closed')}
        open={formModalOpen}
        onClose={() => setFormModalOpen(false)}
        initialProduct={editingProduct}
        onSave={handleSaveProduct}
      />

      <ImportProductsModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onImport={handleImportCsvRows}
      />

      <Modal
        open={adjustOpen}
        onClose={() => setAdjustOpen(false)}
        title="Stock Adjustment / Opening Count"
        subtitle="Updates current stock, logs a Stock_Movements entry, and syncs to Google Sheets when connected."
      >
        <form onSubmit={handleAdjustSubmit} noValidate className="stack-md">
          <div className="modal-form-grid">
            <Select
              id="adj-product"
              label="Select Product"
              value={adjForm.productId}
              onChange={(e) => setAdjForm((f) => ({ ...f, productId: e.target.value }))}
              options={physicalProducts.map((p) => ({
                value: p.id,
                label: `${p.name} (${p.partNumber}) [Cur: ${p.stock}]`,
              }))}
            />

            <Select
              id="adj-type"
              label="Adjustment Mode"
              value={adjForm.mode}
              onChange={(e) => setAdjForm((f) => ({ ...f, mode: e.target.value }))}
              options={[
                { value: 'OPENING', label: 'Set Opening Stock Count (=)' },
                { value: 'ADD', label: 'Add Stock (+)' },
                { value: 'DEDUCT', label: 'Deduct Stock (-)' },
              ]}
            />

            <div className="form-field">
              <label htmlFor="adj-qty" className="form-label">
                Quantity *
              </label>
              <input
                id="adj-qty"
                type="number"
                min="1"
                value={adjForm.qty}
                onChange={(e) => {
                  setAdjForm((f) => ({ ...f, qty: e.target.value }));
                  setAdjError('');
                }}
                className={`form-control ${adjError ? 'form-control-error' : ''}`}
              />
              {adjError && <span className="form-error-text">{adjError}</span>}
            </div>

            <div className="form-field">
              <label htmlFor="adj-reason" className="form-label">
                Reason / Reference Note
              </label>
              <input
                id="adj-reason"
                type="text"
                value={adjForm.note}
                onChange={(e) => setAdjForm((f) => ({ ...f, note: e.target.value }))}
                placeholder="e.g. Physical shelf verification"
                className="form-control"
              />
            </div>
          </div>

          <div className="modal-form-actions">
            <Button variant="secondary" onClick={() => setAdjustOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="success" icon={Save} disabled={adjSaving}>
              {adjSaving ? 'Saving...' : 'Save Stock Update'}
            </Button>
          </div>
        </form>
      </Modal>
    </PageContainer>
  );
}
