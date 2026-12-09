import { Eye, FilePlus2, IndianRupee, RotateCcw, ShoppingBag } from 'lucide-react';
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
import { loadProducts } from '../../services/productService';
import {
  createPurchaseEntry,
  createPurchaseReturnEntry,
  loadPurchaseReturns,
  loadPurchases,
  loadSuppliers,
} from '../../services/purchaseService';
import { formatCurrency } from '../../utils/formatCurrency';
import { PurchaseEntryModal } from './PurchaseEntryModal';
import { PurchaseReturnModal } from './PurchaseReturnModal';
import './Purchases.css';

export default function Purchases() {
  const [purchases, setPurchases] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [returnsList, setReturnsList] = useState(() => loadPurchaseReturns());
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');

  const [entryOpen, setEntryOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [viewingPurchase, setViewingPurchase] = useState(null);
  const [noticeText, setNoticeText] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([loadPurchases(), loadSuppliers(), loadProducts()]).then(
      ([purRes, supRes, prodRes]) => {
        if (!active) return;
        setPurchases(purRes.purchases);
        setSuppliers(supRes.suppliers);
        setProducts(prodRes.products);
        setLoading(false);
      }
    );
    return () => {
      active = false;
    };
  }, []);

  const handleSavePurchase = async (payload) => {
    const res = await createPurchaseEntry(payload, purchases);
    setPurchases(res.purchases);
    setNoticeText(`${res.purchase.invoiceNo}: ${res.cloudMessage}`);
  };

  const handleSaveReturn = async (payload) => {
    const res = await createPurchaseReturnEntry(payload, returnsList);
    setReturnsList(res.returns);
    setNoticeText(`${res.returnRecord.productName}: ${res.cloudMessage}`);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return purchases.filter((bill) => {
      const matchSupplier = supplierFilter === 'ALL' || bill.supplierId === supplierFilter;
      const matchType =
        typeFilter === 'ALL'
          ? true
          : typeFilter === 'HISTORICAL'
            ? !bill.stockImported
            : bill.stockImported;
      const matchSearch =
        !q ||
        bill.invoiceNo.toLowerCase().includes(q) ||
        bill.supplierName.toLowerCase().includes(q);
      return matchSupplier && matchType && matchSearch;
    });
  }, [purchases, search, supplierFilter, typeFilter]);

  const totalPurchaseValue = purchases.reduce((sum, p) => sum + (Number(p.totalAmount) || 0), 0);
  const newBillsCount = purchases.filter((p) => p.stockImported).length;

  const purchaseColumns = [
    {
      key: 'invoiceNo',
      header: 'Purchase Invoice Ref',
      render: (row) => <span className="font-mono fw-bold text-navy">{row.invoiceNo}</span>,
    },
    { key: 'supplierName', header: 'Supplier' },
    { key: 'invoiceDate', header: 'Date' },
    { key: 'itemCount', header: 'Items', align: 'right' },
    {
      key: 'freightCharges',
      header: 'Freight',
      align: 'right',
      render: (row) =>
        row.freightCharges ? formatCurrency(row.freightCharges) : <span className="muted-text">—</span>,
    },
    {
      key: 'totalAmount',
      header: 'Amount',
      align: 'right',
      render: (row) => <span className="fw-bold">{formatCurrency(row.totalAmount)}</span>,
    },
    {
      key: 'stockImported',
      header: 'Stock Status',
      render: (row) => (
        <StatusBadge tone={row.stockImported ? 'green' : 'amber'}>
          {row.stockImported ? 'Stock Updated' : 'Historical · Check Stock'}
        </StatusBadge>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => (
        <Button
          variant="ghost"
          size="sm"
          icon={Eye}
          onClick={() => setViewingPurchase(row)}
        >
          View
        </Button>
      ),
    },
  ];

  const returnColumns = [
    { key: 'date', header: 'Date' },
    { key: 'supplierName', header: 'Supplier' },
    {
      key: 'referenceInvoiceNo',
      header: 'Ref Bill',
      render: (row) => <span className="font-mono">{row.referenceInvoiceNo}</span>,
    },
    {
      key: 'productName',
      header: 'Returned Product',
      render: (row) => (
        <div>
          <div className="fw-semibold">{row.productName}</div>
          <div className="muted-text font-mono">{row.partNumber}</div>
        </div>
      ),
    },
    { key: 'qty', header: 'Qty', align: 'right' },
    {
      key: 'amount',
      header: 'Value',
      align: 'right',
      render: (row) => formatCurrency(row.amount),
    },
    { key: 'reason', header: 'Reason' },
  ];

  return (
    <PageContainer
      title="Purchase Management"
      description="Record supplier purchase bills with line items, GST & freight, automatic stock inward, and purchase returns."
      badge={<StatusBadge tone="green">Phase 4 Active</StatusBadge>}
      notice="Initial Historical Bills Rule: The 3 initial invoices totaling ₹50,591 are preserved as historical references without auto-adding current stock. New purchase entries recorded here increase product stock automatically."
      actions={
        <>
          <Button variant="secondary" icon={RotateCcw} onClick={() => setReturnOpen(true)}>
            Purchase Return
          </Button>
          <Button variant="success" icon={FilePlus2} onClick={() => setEntryOpen(true)}>
            Add Purchase
          </Button>
        </>
      }
    >
      <div className="purchases-kpi-grid">
        <StatCard
          label="Total Recorded Bills"
          value={formatCurrency(totalPurchaseValue)}
          subtext={`${purchases.length} bills (includes ₹50,591 initial)`}
          icon={IndianRupee}
          tone="navy"
        />
        <StatCard
          label="New Live Purchase Bills"
          value={`${newBillsCount} Bills`}
          subtext="Stock inward active on new bills"
          icon={ShoppingBag}
          tone="green"
        />
        <StatCard
          label="Purchase Returns"
          value={`${returnsList.length} Returns`}
          subtext="Deducted from stock history"
          icon={RotateCcw}
          tone="amber"
        />
      </div>

      <div className="card">
        {noticeText && (
          <div className="products-action-banner" role="status">
            {noticeText}
          </div>
        )}

        <div className="purchases-toolbar">
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Search by purchase invoice reference or supplier..."
          />
          <Select
            id="purchase-supplier-filter"
            value={supplierFilter}
            onChange={(e) => setSupplierFilter(e.target.value)}
            options={[
              { value: 'ALL', label: 'All Suppliers' },
              ...suppliers.map((s) => ({ value: s.id, label: s.name })),
            ]}
          />
          <Select
            id="purchase-type-filter"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            options={[
              { value: 'ALL', label: 'All Bill Types' },
              { value: 'NEW', label: 'New Purchases (Stock In)' },
              { value: 'HISTORICAL', label: 'Historical Reference' },
            ]}
          />
        </div>

        {loading ? (
          <LoadingSpinner label="Loading purchases..." />
        ) : (
          <DataTable columns={purchaseColumns} data={filtered} />
        )}
      </div>

      {returnsList.length > 0 && (
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Purchase Return History</h2>
              <p className="card-subtitle">Items returned to suppliers with stock deduction</p>
            </div>
          </div>
          <DataTable columns={returnColumns} data={returnsList} />
        </div>
      )}

      <PurchaseEntryModal
        key={entryOpen ? `entry-${suppliers.length}-${products.length}` : 'entry-closed'}
        open={entryOpen}
        onClose={() => setEntryOpen(false)}
        suppliers={suppliers}
        products={products}
        onSubmit={handleSavePurchase}
      />

      <PurchaseReturnModal
        key={returnOpen ? `ret-${suppliers.length}-${products.length}` : 'ret-closed'}
        open={returnOpen}
        onClose={() => setReturnOpen(false)}
        suppliers={suppliers}
        products={products}
        purchases={purchases}
        onSubmit={handleSaveReturn}
      />

      <Modal
        open={Boolean(viewingPurchase)}
        onClose={() => setViewingPurchase(null)}
        title={`Purchase Bill — ${viewingPurchase?.invoiceNo || ''}`}
        subtitle={
          viewingPurchase
            ? `${viewingPurchase.supplierName} · Date: ${viewingPurchase.invoiceDate}`
            : ''
        }
      >
        {viewingPurchase && (
          <div className="stack-md">
            <div className="grid-3">
              <div className="card">
                <div className="muted-text">Bill Amount</div>
                <div className="fw-bold text-navy">{formatCurrency(viewingPurchase.totalAmount)}</div>
              </div>
              <div className="card">
                <div className="muted-text">Freight Charges</div>
                <div className="fw-bold">{formatCurrency(viewingPurchase.freightCharges || 0)}</div>
              </div>
              <div className="card">
                <div className="muted-text">Stock Mode</div>
                <StatusBadge tone={viewingPurchase.stockImported ? 'green' : 'amber'}>
                  {viewingPurchase.stockImported ? 'Stock Updated' : 'Historical Import'}
                </StatusBadge>
              </div>
            </div>

            {Array.isArray(viewingPurchase.items) && viewingPurchase.items.length > 0 ? (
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
                    </tr>
                  </thead>
                  <tbody>
                    {viewingPurchase.items.map((it, idx) => (
                      <tr key={it.productId || idx}>
                        <td>
                          <div className="fw-semibold">{it.name}</div>
                          <div className="muted-text font-mono">{it.partNumber}</div>
                        </td>
                        <td className="text-right tabular-nums">{it.qty}</td>
                        <td className="text-right tabular-nums">{formatCurrency(it.purchaseRate)}</td>
                        <td className="text-right tabular-nums">
                          {it.mrp ? formatCurrency(it.mrp) : '—'}
                        </td>
                        <td className="text-right tabular-nums">{it.gstRate}%</td>
                        <td className="text-right tabular-nums fw-bold">
                          {formatCurrency(it.lineTotal)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="muted-text">
                Historical summary bill from plan.md ({viewingPurchase.itemCount} line items indexed
                in Products catalogue).
              </p>
            )}
          </div>
        )}
      </Modal>
    </PageContainer>
  );
}
