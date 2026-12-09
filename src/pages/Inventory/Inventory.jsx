import {
  AlertTriangle,
  Boxes,
  ClipboardCheck,
  Download,
  IndianRupee,
  Save,
  SlidersHorizontal,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '../../components/common/Button';
import { DataTable } from '../../components/common/DataTable';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { Modal } from '../../components/common/Modal';
import { SearchBar } from '../../components/common/SearchBar';
import { Select } from '../../components/common/Select';
import { StatCard } from '../../components/common/StatCard';
import { StatusBadge } from '../../components/common/StatusBadge';
import { PageContainer } from '../../components/layout/PageContainer';
import { useDebounce } from '../../hooks/useDebounce';
import {
  adjustProductStock,
  computeInventoryStats,
  exportStockReportCsv,
  loadInventoryData,
} from '../../services/stockService';
import { PRODUCT_CATEGORIES } from '../../utils/constants';
import { formatCurrency } from '../../utils/formatCurrency';

export default function Inventory() {
  const [products, setProducts] = useState([]);
  const [movements, setMovements] = useState([]);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState('stock');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 150);
  const [categoryFilter, setCategoryFilter] = useState('All Categories');
  const [healthFilter, setHealthFilter] = useState('All Stock');
  const [movementTypeFilter, setMovementTypeFilter] = useState('ALL');

  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjForm, setAdjForm] = useState({
    productId: '',
    mode: 'ADD',
    qty: '1',
    note: '',
  });
  const [adjError, setAdjError] = useState('');
  const [saving, setSaving] = useState(false);
  const [bannerMsg, setBannerMsg] = useState('');

  useEffect(() => {
    let active = true;
    loadInventoryData().then((res) => {
      if (!active) return;
      setProducts(res.products);
      setMovements(res.movements);
      const firstPhysical = res.products.find((p) => !p.isChargeItem) || res.products[0];
      if (firstPhysical) {
        setAdjForm((f) => ({ ...f, productId: firstPhysical.id }));
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const physicalProducts = useMemo(
    () => products.filter((p) => !p.isChargeItem),
    [products]
  );

  const stats = useMemo(() => computeInventoryStats(products), [products]);

  const lowStockItems = useMemo(
    () => physicalProducts.filter((p) => (Number(p.stock) || 0) <= (Number(p.minStock) || 0)),
    [physicalProducts]
  );

  const filteredStock = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return physicalProducts.filter((p) => {
      const stock = Number(p.stock) || 0;
      const min = Number(p.minStock) || 0;
      const matchCat = categoryFilter === 'All Categories' || p.category === categoryFilter;
      const matchHealth =
        healthFilter === 'All Stock'
          ? true
          : healthFilter === 'Out of Stock'
            ? stock === 0
            : healthFilter === 'Low Stock'
              ? stock <= min
              : stock > min;
      const matchQuery =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.partNumber.toLowerCase().includes(q) ||
        (p.supplier && p.supplier.toLowerCase().includes(q));
      return matchCat && matchHealth && matchQuery;
    });
  }, [physicalProducts, debouncedSearch, categoryFilter, healthFilter]);

  const filteredMovements = useMemo(() => {
    return movements.filter(
      (m) => movementTypeFilter === 'ALL' || m.type === movementTypeFilter
    );
  }, [movements, movementTypeFilter]);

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

    setSaving(true);
    try {
      const res = await adjustProductStock(adjForm);
      setProducts(res.products);
      setMovements(res.movements);
      setBannerMsg(res.cloudMessage);
      setAdjustOpen(false);
    } catch (err) {
      setAdjError(err.message || 'Could not adjust stock.');
    } finally {
      setSaving(false);
    }
  };

  const stockColumns = [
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
          <div className="fw-semibold">{row.name}</div>
          <div className="muted-text">{row.supplier || '—'}</div>
        </div>
      ),
    },
    { key: 'category', header: 'Category' },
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
        ) : row.stock <= row.minStock ? (
          <StatusBadge tone="amber">Low Stock</StatusBadge>
        ) : (
          <StatusBadge tone="green">Healthy</StatusBadge>
        ),
    },
    {
      key: 'actions',
      header: 'Adjust',
      align: 'right',
      render: (row) => (
        <Button
          variant="outlineNavy"
          size="sm"
          onClick={() => openAdjustForProduct(row.id, row.stock === 0 ? 'OPENING' : 'ADD')}
        >
          {row.stock === 0 ? 'Set Opening' : 'Adjust'}
        </Button>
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
      title="Inventory & Stock Control"
      description="Physical opening stock verification, low-stock alerts, stock movements audit log, and manual adjustments."
      badge={<StatusBadge tone="green">Phase 6 Active</StatusBadge>}
      notice="Physical Verification Rule: Initial invoice products begin at 0 stock. Use 'Set Opening' after physically verifying shop shelf stock. Every sale, purchase, cancellation, and return appends a Stock_Movements record."
      actions={
        <>
          <Button
            variant="secondary"
            icon={Download}
            onClick={() => exportStockReportCsv(physicalProducts)}
          >
            Export Stock CSV
          </Button>
          <Button
            variant="secondary"
            icon={ClipboardCheck}
            onClick={() => openAdjustForProduct(physicalProducts[0]?.id, 'OPENING')}
          >
            Set Opening Stock
          </Button>
          <Button
            variant="primary"
            icon={SlidersHorizontal}
            onClick={() => openAdjustForProduct(physicalProducts[0]?.id, 'ADD')}
          >
            Stock Adjustment
          </Button>
        </>
      }
    >
      <div className="products-kpi-grid">
        <StatCard
          label="Tracked Physical SKUs"
          value={stats.totalSkus}
          subtext={`${stats.outOfStock} currently at 0 stock`}
          icon={Boxes}
          tone="navy"
        />
        <StatCard
          label="Total Units On Hand"
          value={stats.totalUnits}
          subtext="Across verified shop stock"
          icon={ClipboardCheck}
          tone="green"
        />
        <StatCard
          label="Low-Stock Alerts"
          value={stats.lowStock}
          subtext="At or below minimum alert"
          icon={AlertTriangle}
          tone="amber"
          badgeText={stats.lowStock > 0 ? 'Reorder Check' : 'Clear'}
          badgeTone={stats.lowStock > 0 ? 'amber' : 'green'}
        />
        <StatCard
          label="Est. Stock Value"
          value={formatCurrency(stats.stockValue)}
          subtext="Based on entered rates"
          icon={IndianRupee}
          tone="navy"
        />
      </div>

      <div className="segmented-group" role="tablist" aria-label="Inventory sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'stock'}
          onClick={() => setActiveTab('stock')}
          className={`segmented-btn ${activeTab === 'stock' ? 'active' : ''}`}
        >
          Current Stock ({physicalProducts.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'low'}
          onClick={() => setActiveTab('low')}
          className={`segmented-btn ${activeTab === 'low' ? 'active' : ''}`}
        >
          Low Stock Alerts ({lowStockItems.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'movements'}
          onClick={() => setActiveTab('movements')}
          className={`segmented-btn ${activeTab === 'movements' ? 'active' : ''}`}
        >
          Stock Movements ({movements.length})
        </button>
      </div>

      <div className="card stack-md">
        {bannerMsg && (
          <div className="products-action-banner" role="status">
            {bannerMsg}
          </div>
        )}

        {loading ? (
          <LoadingSpinner label="Loading inventory & stock movements..." />
        ) : activeTab === 'movements' ? (
          <>
            <div className="purchases-toolbar">
              <div className="fw-semibold text-navy">Stock Movement Audit History</div>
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
              emptySubtitle="Set opening stock, record a purchase, or complete a sale to generate movements."
            />
          </>
        ) : activeTab === 'low' ? (
          <DataTable
            columns={stockColumns}
            data={lowStockItems}
            emptyTitle="No low stock items"
            emptySubtitle="All tracked SKUs are above their minimum alert level."
          />
        ) : (
          <>
            <div className="purchases-toolbar">
              <SearchBar
                value={search}
                onChange={setSearch}
                placeholder="Search stock by item name, part number, or supplier..."
              />
              <Select
                id="inv-category-filter"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                options={PRODUCT_CATEGORIES}
              />
              <Select
                id="inv-health-filter"
                value={healthFilter}
                onChange={(e) => setHealthFilter(e.target.value)}
                options={['All Stock', 'Healthy', 'Low Stock', 'Out of Stock']}
              />
            </div>

            <DataTable columns={stockColumns} data={filteredStock} />
          </>
        )}
      </div>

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
            <Button type="submit" variant="success" icon={Save} disabled={saving}>
              {saving ? 'Saving...' : 'Save Stock Update'}
            </Button>
          </div>
        </form>
      </Modal>
    </PageContainer>
  );
}
