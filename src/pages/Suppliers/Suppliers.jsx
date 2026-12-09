import { BookOpen, Edit3, IndianRupee, Plus, Save, Truck, Wallet } from 'lucide-react';
import { useEffect, useState } from 'react';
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
  buildSupplierLedger,
  loadPayments,
  recordPaymentEntry,
} from '../../services/accountsService';
import { loadSuppliers, saveSupplier } from '../../services/purchaseService';
import { formatCurrency } from '../../utils/formatCurrency';

function makeInitialSupplierForm(supplier) {
  if (!supplier) {
    return {
      name: '',
      phone: '',
      gstin: '',
      address: '',
      category: '',
      outstandingBalance: '0',
    };
  }
  return {
    name: supplier.name || '',
    phone: supplier.phone || '',
    gstin: supplier.gstin || '',
    address: supplier.address || '',
    category: supplier.category || '',
    outstandingBalance: String(supplier.outstandingBalance ?? 0),
  };
}

export default function Suppliers() {
  const [suppliers, setSuppliers] = useState([]);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 150);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState(null);
  const [form, setForm] = useState(() => makeInitialSupplierForm(null));
  const [errors, setErrors] = useState({});
  const [bannerMsg, setBannerMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const [payOpen, setPayOpen] = useState(false);
  const [payForm, setPayForm] = useState({
    supplierId: '',
    amount: '',
    method: 'Bank Transfer',
    referenceNo: '',
    date: '2026-12-03',
  });
  const [payError, setPayError] = useState('');
  const [ledgerSupplier, setLedgerSupplier] = useState(null);

  useEffect(() => {
    let active = true;
    Promise.all([loadSuppliers(), loadPayments()]).then(([supRes, payRes]) => {
      if (!active) return;
      setSuppliers(supRes.suppliers);
      setPayments(payRes.payments);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const filtered = suppliers.filter(
    (s) =>
      s.name.toLowerCase().includes(debouncedSearch.toLowerCase()) ||
      s.phone.toLowerCase().includes(debouncedSearch.toLowerCase()) ||
      s.gstin.toLowerCase().includes(debouncedSearch.toLowerCase()) ||
      (s.address && s.address.toLowerCase().includes(debouncedSearch.toLowerCase()))
  );

  const openAddModal = () => {
    setEditingSupplier(null);
    setForm(makeInitialSupplierForm(null));
    setErrors({});
    setModalOpen(true);
  };

  const openEditModal = (supplier) => {
    setEditingSupplier(supplier);
    setForm(makeInitialSupplierForm(supplier));
    setErrors({});
    setModalOpen(true);
  };

  const openPayModal = (supplierId) => {
    const target =
      suppliers.find((s) => s.id === supplierId) ||
      suppliers.find((s) => Number(s.outstandingBalance) > 0) ||
      suppliers[0];
    setPayForm({
      supplierId: target?.id || '',
      amount: target?.outstandingBalance ? String(target.outstandingBalance) : '',
      method: 'Bank Transfer',
      referenceNo: '',
      date: '2026-12-03',
    });
    setPayError('');
    setPayOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const nextErrors = {};
    if (!form.name.trim()) nextErrors.name = 'Company name is required.';
    if (!form.phone.trim()) nextErrors.phone = 'Contact phone is required.';

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSaving(true);
    try {
      const res = await saveSupplier(
        {
          ...(editingSupplier || {}),
          id: editingSupplier?.id,
          name: form.name.trim(),
          phone: form.phone.trim(),
          gstin: form.gstin.trim() || '—',
          address: form.address.trim() || 'Tamil Nadu',
          category: form.category.trim() || 'Spare Parts & Batteries',
          outstandingBalance: Math.max(0, Number(form.outstandingBalance) || 0),
          status: editingSupplier?.status || 'Active',
        },
        suppliers
      );
      setSuppliers(res.suppliers);
      setBannerMsg(`${res.supplier.name}: ${res.cloudMessage}`);
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handlePaySubmit = async (e) => {
    e.preventDefault();
    const amt = Number(payForm.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setPayError('Enter a valid payment amount greater than 0.');
      return;
    }
    const sup = suppliers.find((s) => s.id === payForm.supplierId);
    if (!sup) {
      setPayError('Select a supplier.');
      return;
    }

    setSaving(true);
    try {
      const res = await recordPaymentEntry(
        {
          partyType: 'SUPPLIER',
          partyId: sup.id,
          partyName: sup.name,
          amount: amt,
          method: payForm.method,
          referenceNo: payForm.referenceNo,
          date: payForm.date,
        },
        payments
      );
      setPayments(res.payments);
      const refreshed = await loadSuppliers();
      setSuppliers(refreshed.suppliers);
      setBannerMsg(`Paid ${formatCurrency(amt)} to ${sup.name}. ${res.cloudMessage}`);
      setPayOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const totalHistorical = suppliers.reduce(
    (sum, s) => sum + (Number(s.historicalInvoiceTotal) || 0),
    0
  );
  const totalPayables = suppliers.reduce(
    (sum, s) => sum + (Number(s.outstandingBalance) || 0),
    0
  );

  const ledgerData = ledgerSupplier ? buildSupplierLedger(ledgerSupplier) : null;

  const columns = [
    {
      key: 'name',
      header: 'Company Name',
      render: (row) => (
        <div>
          <div className="fw-semibold text-navy">{row.name}</div>
          <div className="muted-text">{row.category}</div>
        </div>
      ),
    },
    {
      key: 'phone',
      header: 'Contact Information',
      render: (row) => <span className="font-mono">{row.phone}</span>,
    },
    {
      key: 'gstin',
      header: 'GSTIN',
      render: (row) => <span className="font-mono">{row.gstin}</span>,
    },
    { key: 'address', header: 'Address' },
    {
      key: 'outstandingBalance',
      header: 'Payable Balance',
      align: 'right',
      render: (row) => (
        <StatusBadge tone={row.outstandingBalance > 0 ? 'amber' : 'green'}>
          {formatCurrency(row.outstandingBalance)}
        </StatusBadge>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="products-row-actions">
          <Button
            variant="ghost"
            size="sm"
            icon={BookOpen}
            onClick={() => setLedgerSupplier(row)}
          >
            Ledger
          </Button>
          <Button variant="outlineNavy" size="sm" onClick={() => openPayModal(row.id)}>
            Pay
          </Button>
          <button
            type="button"
            className="btn-icon-only"
            onClick={() => openEditModal(row)}
            aria-label={`Edit ${row.name}`}
            title="Edit supplier"
          >
            <Edit3 size={15} />
          </button>
        </div>
      ),
    },
  ];

  const ledgerColumns = [
    { key: 'date', header: 'Date' },
    { key: 'type', header: 'Transaction Type' },
    {
      key: 'reference',
      header: 'Reference',
      render: (row) => <span className="font-mono">{row.reference}</span>,
    },
    {
      key: 'debit',
      header: 'Bill Amount (Dr)',
      align: 'right',
      render: (row) => (row.debit > 0 ? formatCurrency(row.debit) : '—'),
    },
    {
      key: 'credit',
      header: 'Paid (Cr)',
      align: 'right',
      render: (row) => (row.credit > 0 ? formatCurrency(row.credit) : '—'),
    },
  ];

  return (
    <PageContainer
      title="Suppliers & Ledger"
      description="Manage wholesale suppliers, GSTINs, supplier ledgers, and payable settlements."
      badge={<StatusBadge tone="green">Phase 7 Active</StatusBadge>}
      actions={
        <>
          <Button variant="secondary" icon={Wallet} onClick={() => openPayModal('')}>
            Pay Supplier
          </Button>
          <Button variant="success" icon={Plus} onClick={openAddModal}>
            Add Supplier
          </Button>
        </>
      }
    >
      <div className="grid-3">
        <StatCard
          label="Registered Suppliers"
          value={suppliers.length}
          subtext="Includes 3 initial invoice suppliers"
          icon={Truck}
          tone="navy"
        />
        <StatCard
          label="Initial Historical Bills"
          value={formatCurrency(totalHistorical)}
          subtext="VGP + Annamalai + Chellam"
          icon={IndianRupee}
          tone="green"
        />
        <StatCard
          label="Current Payables"
          value={formatCurrency(totalPayables)}
          subtext="Supplier outstanding balance"
          icon={IndianRupee}
          tone="amber"
        />
      </div>

      <div className="card stack-md">
        {bannerMsg && (
          <div className="products-action-banner" role="status">
            {bannerMsg}
          </div>
        )}

        <SearchBar
          value={search}
          onChange={setSearch}
          placeholder="Search supplier by company name, contact, GSTIN, or address..."
        />

        {loading ? (
          <LoadingSpinner label="Loading suppliers..." />
        ) : (
          <DataTable columns={columns} data={filtered} />
        )}
      </div>

      {/* Add / Edit Supplier Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingSupplier ? `Edit Supplier — ${editingSupplier.name}` : 'Add Supplier'}
        subtitle="Saves locally and syncs to Google Sheets when connected."
      >
        <form onSubmit={handleSubmit} noValidate className="stack-md">
          <div className="modal-form-grid">
            <div className="form-field">
              <label htmlFor="sup-name" className="form-label">
                Company Name *
              </label>
              <input
                id="sup-name"
                type="text"
                value={form.name}
                onChange={(e) => {
                  setForm((f) => ({ ...f, name: e.target.value }));
                  setErrors((err) => ({ ...err, name: '' }));
                }}
                placeholder="e.g. Madurai Auto Electricals"
                className={`form-control ${errors.name ? 'form-control-error' : ''}`}
              />
              {errors.name && <span className="form-error-text">{errors.name}</span>}
            </div>

            <div className="form-field">
              <label htmlFor="sup-phone" className="form-label">
                Contact Information (Phone) *
              </label>
              <input
                id="sup-phone"
                type="text"
                value={form.phone}
                onChange={(e) => {
                  setForm((f) => ({ ...f, phone: e.target.value }));
                  setErrors((err) => ({ ...err, phone: '' }));
                }}
                placeholder="e.g. 98400 12345"
                className={`form-control ${errors.phone ? 'form-control-error' : ''}`}
              />
              {errors.phone && <span className="form-error-text">{errors.phone}</span>}
            </div>

            <div className="form-field">
              <label htmlFor="sup-gstin" className="form-label">
                GSTIN
              </label>
              <input
                id="sup-gstin"
                type="text"
                value={form.gstin}
                onChange={(e) => setForm((f) => ({ ...f, gstin: e.target.value }))}
                placeholder="15-digit supplier GSTIN"
                className="form-control font-mono"
              />
            </div>

            <div className="form-field">
              <label htmlFor="sup-category" className="form-label">
                Supply Category
              </label>
              <input
                id="sup-category"
                type="text"
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                placeholder="e.g. Batteries, Relays & Cables"
                className="form-control"
              />
            </div>

            <div className="form-field">
              <label htmlFor="sup-balance" className="form-label">
                Payable Balance (₹)
              </label>
              <input
                id="sup-balance"
                type="number"
                min="0"
                step="0.01"
                value={form.outstandingBalance}
                onChange={(e) =>
                  setForm((f) => ({ ...f, outstandingBalance: e.target.value }))
                }
                className="form-control"
              />
            </div>

            <div className="form-field modal-form-full">
              <label htmlFor="sup-address" className="form-label">
                Address
              </label>
              <textarea
                id="sup-address"
                rows={2}
                value={form.address}
                onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                placeholder="Supplier billing address..."
                className="form-textarea"
              />
            </div>
          </div>

          <div className="modal-form-actions">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="success" icon={Save} disabled={saving}>
              {saving ? 'Saving...' : editingSupplier ? 'Update Supplier' : 'Save Supplier'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Pay Supplier Modal */}
      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title="Record Supplier Payment"
        subtitle="Logs supplier payout and reduces supplier payable balance."
      >
        <form onSubmit={handlePaySubmit} noValidate className="stack-md">
          <div className="modal-form-grid">
            <Select
              id="pay-sup-select"
              label="Supplier"
              value={payForm.supplierId}
              onChange={(e) => setPayForm((f) => ({ ...f, supplierId: e.target.value }))}
              options={suppliers.map((s) => ({
                value: s.id,
                label: `${s.name} (Payable: ${formatCurrency(s.outstandingBalance)})`,
              }))}
            />

            <div className="form-field">
              <label htmlFor="pay-sup-amt" className="form-label">
                Amount Paid (₹) *
              </label>
              <input
                id="pay-sup-amt"
                type="number"
                min="0"
                step="0.01"
                value={payForm.amount}
                onChange={(e) => {
                  setPayForm((f) => ({ ...f, amount: e.target.value }));
                  setPayError('');
                }}
                className={`form-control ${payError ? 'form-control-error' : ''}`}
              />
              {payError && <span className="form-error-text">{payError}</span>}
            </div>

            <Select
              id="pay-sup-method"
              label="Payment Method"
              value={payForm.method}
              onChange={(e) => setPayForm((f) => ({ ...f, method: e.target.value }))}
              options={['Bank Transfer', 'UPI', 'Cash', 'Cheque']}
            />

            <div className="form-field">
              <label htmlFor="pay-sup-ref" className="form-label">
                Reference / UTR No
              </label>
              <input
                id="pay-sup-ref"
                type="text"
                value={payForm.referenceNo}
                onChange={(e) => setPayForm((f) => ({ ...f, referenceNo: e.target.value }))}
                placeholder="NEFT / UPI Reference"
                className="form-control font-mono"
              />
            </div>
          </div>

          <div className="modal-form-actions">
            <Button variant="secondary" onClick={() => setPayOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="success" icon={Wallet} disabled={saving}>
              {saving ? 'Recording...' : 'Record Supplier Payment'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Supplier Ledger Modal */}
      <Modal
        open={Boolean(ledgerSupplier)}
        onClose={() => setLedgerSupplier(null)}
        title={`Supplier Ledger — ${ledgerSupplier?.name || ''}`}
        subtitle={
          ledgerSupplier
            ? `Contact: ${ledgerSupplier.phone} · Payable Balance: ${formatCurrency(ledgerSupplier.outstandingBalance)}`
            : ''
        }
      >
        {ledgerData && (
          <DataTable
            columns={ledgerColumns}
            data={ledgerData.entries}
            emptyTitle="No ledger entries yet"
            emptySubtitle="Purchase bills and supplier payouts will appear here."
          />
        )}
      </Modal>
    </PageContainer>
  );
}
