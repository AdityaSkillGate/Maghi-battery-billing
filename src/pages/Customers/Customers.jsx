import { BookOpen, Edit3, Plus, Save, Wallet } from 'lucide-react';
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
  buildCustomerLedger,
  loadPayments,
  recordPaymentEntry,
} from '../../services/accountsService';
import { loadCustomers, saveCustomer } from '../../services/customerService';
import { formatCurrency } from '../../utils/formatCurrency';

function buildCustomerForm(cust) {
  if (!cust) {
    return { name: '', phone: '', address: '', gstin: '', creditBalance: '0' };
  }
  return {
    name: cust.name || '',
    phone: cust.phone === '—' ? '' : cust.phone || '',
    address: cust.address === '—' ? '' : cust.address || '',
    gstin: cust.gstin === '—' ? '' : cust.gstin || '',
    creditBalance: String(cust.creditBalance ?? 0),
  };
}

export default function Customers() {
  const [customers, setCustomers] = useState([]);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 150);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(null);
  const [form, setForm] = useState(() => buildCustomerForm(null));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const [collectOpen, setCollectOpen] = useState(false);
  const [collectForm, setCollectForm] = useState({
    customerId: '',
    amount: '',
    method: 'Cash',
    referenceNo: '',
    date: '2026-12-03',
  });
  const [collectError, setCollectError] = useState('');

  const [ledgerCustomer, setLedgerCustomer] = useState(null);
  const [bannerMsg, setBannerMsg] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([loadCustomers(), loadPayments()]).then(([custRes, payRes]) => {
      if (!active) return;
      setCustomers(custRes.customers);
      setPayments(payRes.payments);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const filtered = customers.filter(
    (c) =>
      c.name.toLowerCase().includes(debouncedSearch.toLowerCase()) ||
      c.phone.toLowerCase().includes(debouncedSearch.toLowerCase()) ||
      c.gstin.toLowerCase().includes(debouncedSearch.toLowerCase()) ||
      c.address.toLowerCase().includes(debouncedSearch.toLowerCase())
  );

  const totalOutstanding = customers.reduce(
    (sum, c) => sum + (Number(c.creditBalance) || 0),
    0
  );
  const creditAccountsCount = customers.filter((c) => Number(c.creditBalance) > 0).length;

  const openAddModal = () => {
    setEditingCustomer(null);
    setForm(buildCustomerForm(null));
    setErrors({});
    setModalOpen(true);
  };

  const openEditModal = (cust) => {
    setEditingCustomer(cust);
    setForm(buildCustomerForm(cust));
    setErrors({});
    setModalOpen(true);
  };

  const openCollectModal = (customerId) => {
    const firstWithCredit =
      customers.find((c) => c.id === customerId) ||
      customers.find((c) => Number(c.creditBalance) > 0) ||
      customers[0];
    setCollectForm({
      customerId: firstWithCredit?.id || '',
      amount: firstWithCredit?.creditBalance ? String(firstWithCredit.creditBalance) : '',
      method: 'Cash',
      referenceNo: '',
      date: '2026-12-03',
    });
    setCollectError('');
    setCollectOpen(true);
  };

  const handleSubmitCustomer = async (e) => {
    e.preventDefault();
    const nextErrors = {};
    if (!form.name.trim()) nextErrors.name = 'Customer name is required.';
    if (!form.phone.trim()) nextErrors.phone = 'Phone number is required.';
    const balance = Number(form.creditBalance);
    if (!Number.isFinite(balance) || balance < 0) {
      nextErrors.creditBalance = 'Outstanding balance cannot be negative.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSaving(true);
    try {
      const res = await saveCustomer(
        {
          ...(editingCustomer || {}),
          id: editingCustomer?.id,
          name: form.name.trim(),
          phone: form.phone.trim(),
          address: form.address.trim() || '—',
          gstin: form.gstin.trim() || '—',
          creditBalance: balance,
        },
        customers
      );
      setCustomers(res.customers);
      setBannerMsg(`${res.customer.name}: ${res.cloudMessage}`);
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleCollectSubmit = async (e) => {
    e.preventDefault();
    const amt = Number(collectForm.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setCollectError('Enter a valid collection amount greater than 0.');
      return;
    }
    const cust = customers.find((c) => c.id === collectForm.customerId);
    if (!cust) {
      setCollectError('Select a customer account.');
      return;
    }

    setSaving(true);
    try {
      const res = await recordPaymentEntry(
        {
          partyType: 'CUSTOMER',
          partyId: cust.id,
          partyName: cust.name,
          amount: amt,
          method: collectForm.method,
          referenceNo: collectForm.referenceNo,
          date: collectForm.date,
        },
        payments
      );
      setPayments(res.payments);
      const refreshedCustomers = await loadCustomers();
      setCustomers(refreshedCustomers.customers);
      setBannerMsg(`Collected ${formatCurrency(amt)} from ${cust.name}. ${res.cloudMessage}`);
      setCollectOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const ledgerData = ledgerCustomer ? buildCustomerLedger(ledgerCustomer.id) : null;

  const columns = [
    {
      key: 'name',
      header: 'Customer / Workshop',
      render: (row) => (
        <div>
          <div className="fw-semibold text-navy">{row.name}</div>
          <div className="muted-text">{row.address}</div>
        </div>
      ),
    },
    { key: 'phone', header: 'Phone Number' },
    {
      key: 'gstin',
      header: 'GSTIN',
      render: (row) => <span className="font-mono">{row.gstin}</span>,
    },
    {
      key: 'totalPurchases',
      header: 'Total Billed',
      align: 'right',
      render: (row) => <span className="tabular-nums">{formatCurrency(row.totalPurchases)}</span>,
    },
    {
      key: 'creditBalance',
      header: 'Outstanding Balance',
      align: 'right',
      render: (row) => (
        <StatusBadge tone={row.creditBalance > 0 ? 'amber' : 'green'}>
          {formatCurrency(row.creditBalance)}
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
            onClick={() => setLedgerCustomer(row)}
          >
            Ledger
          </Button>
          {row.creditBalance > 0 && (
            <Button
              variant="outlineNavy"
              size="sm"
              onClick={() => openCollectModal(row.id)}
            >
              Collect
            </Button>
          )}
          <button
            type="button"
            className="btn-icon-only"
            onClick={() => openEditModal(row)}
            title="Edit customer"
            aria-label={`Edit ${row.name}`}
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
      header: 'Credit Billed (Dr)',
      align: 'right',
      render: (row) => (row.debit > 0 ? formatCurrency(row.debit) : '—'),
    },
    {
      key: 'credit',
      header: 'Paid / Collected (Cr)',
      align: 'right',
      render: (row) => (row.credit > 0 ? formatCurrency(row.credit) : '—'),
    },
  ];

  return (
    <PageContainer
      title="Customers & Credit Ledger"
      description="Manage customer accounts, credit sales balances, payment collections, and full customer ledgers."
      badge={<StatusBadge tone="green">Phase 7 Active</StatusBadge>}
      actions={
        <>
          <Button variant="secondary" icon={Wallet} onClick={() => openCollectModal('')}>
            Collect Payment
          </Button>
          <Button variant="success" icon={Plus} onClick={openAddModal}>
            Add Customer
          </Button>
        </>
      }
    >
      <div className="grid-3">
        <StatCard
          label="Customer Accounts"
          value={customers.length}
          subtext="Walk-in + registered workshops"
          tone="navy"
        />
        <StatCard
          label="Total Outstanding Balance"
          value={formatCurrency(totalOutstanding)}
          subtext={`${creditAccountsCount} accounts with credit due`}
          tone="amber"
        />
        <StatCard
          label="Recorded Receipts"
          value={`${payments.filter((p) => p.partyType === 'Customer Receipt').length} Receipts`}
          subtext="Customer ledger synchronized"
          tone="green"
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
          placeholder="Search customer by name, phone number, address, or GSTIN..."
        />

        {loading ? (
          <LoadingSpinner label="Loading customer accounts..." />
        ) : (
          <DataTable columns={columns} data={filtered} />
        )}
      </div>

      {/* Add / Edit Customer Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingCustomer ? `Edit Customer — ${editingCustomer.name}` : 'Add Customer'}
        subtitle="Saves locally and syncs to Google Sheets when connected."
      >
        <form onSubmit={handleSubmitCustomer} noValidate className="stack-md">
          <div className="modal-form-grid">
            <div className="form-field">
              <label htmlFor="cust-name" className="form-label">
                Customer Name *
              </label>
              <input
                id="cust-name"
                type="text"
                value={form.name}
                onChange={(e) => {
                  setForm((f) => ({ ...f, name: e.target.value }));
                  setErrors((err) => ({ ...err, name: '' }));
                }}
                placeholder="e.g. Sri Murugan Auto Garage"
                className={`form-control ${errors.name ? 'form-control-error' : ''}`}
              />
              {errors.name && <span className="form-error-text">{errors.name}</span>}
            </div>

            <div className="form-field">
              <label htmlFor="cust-phone" className="form-label">
                Phone Number *
              </label>
              <input
                id="cust-phone"
                type="text"
                value={form.phone}
                onChange={(e) => {
                  setForm((f) => ({ ...f, phone: e.target.value }));
                  setErrors((err) => ({ ...err, phone: '' }));
                }}
                placeholder="e.g. 98421 00000"
                className={`form-control ${errors.phone ? 'form-control-error' : ''}`}
              />
              {errors.phone && <span className="form-error-text">{errors.phone}</span>}
            </div>

            <div className="form-field">
              <label htmlFor="cust-gstin" className="form-label">
                GSTIN
              </label>
              <input
                id="cust-gstin"
                type="text"
                value={form.gstin}
                onChange={(e) => setForm((f) => ({ ...f, gstin: e.target.value }))}
                placeholder="Optional 15-digit GSTIN"
                className="form-control font-mono"
              />
            </div>

            <div className="form-field">
              <label htmlFor="cust-balance" className="form-label">
                Outstanding Balance (₹)
              </label>
              <input
                id="cust-balance"
                type="number"
                min="0"
                step="0.01"
                value={form.creditBalance}
                onChange={(e) => {
                  setForm((f) => ({ ...f, creditBalance: e.target.value }));
                  setErrors((err) => ({ ...err, creditBalance: '' }));
                }}
                className={`form-control ${errors.creditBalance ? 'form-control-error' : ''}`}
              />
              {errors.creditBalance && (
                <span className="form-error-text">{errors.creditBalance}</span>
              )}
            </div>

            <div className="form-field modal-form-full">
              <label htmlFor="cust-address" className="form-label">
                Address
              </label>
              <textarea
                id="cust-address"
                rows={2}
                value={form.address}
                onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                placeholder="Shop / workshop address..."
                className="form-textarea"
              />
            </div>
          </div>

          <div className="modal-form-actions">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="success" icon={Save} disabled={saving}>
              {saving ? 'Saving...' : editingCustomer ? 'Update Customer' : 'Save Customer'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Collect Payment Modal */}
      <Modal
        open={collectOpen}
        onClose={() => setCollectOpen(false)}
        title="Collect Customer Credit Payment"
        subtitle="Logs payment receipt and reduces the customer's outstanding balance."
      >
        <form onSubmit={handleCollectSubmit} noValidate className="stack-md">
          <div className="modal-form-grid">
            <Select
              id="collect-cust"
              label="Customer Account"
              value={collectForm.customerId}
              onChange={(e) => setCollectForm((f) => ({ ...f, customerId: e.target.value }))}
              options={customers.map((c) => ({
                value: c.id,
                label: `${c.name} (Due: ${formatCurrency(c.creditBalance)})`,
              }))}
            />

            <div className="form-field">
              <label htmlFor="collect-amt" className="form-label">
                Amount Received (₹) *
              </label>
              <input
                id="collect-amt"
                type="number"
                min="0"
                step="0.01"
                value={collectForm.amount}
                onChange={(e) => {
                  setCollectForm((f) => ({ ...f, amount: e.target.value }));
                  setCollectError('');
                }}
                className={`form-control ${collectError ? 'form-control-error' : ''}`}
              />
              {collectError && <span className="form-error-text">{collectError}</span>}
            </div>

            <Select
              id="collect-method"
              label="Payment Method"
              value={collectForm.method}
              onChange={(e) => setCollectForm((f) => ({ ...f, method: e.target.value }))}
              options={['Cash', 'UPI', 'Bank Transfer', 'Card']}
            />

            <div className="form-field">
              <label htmlFor="collect-ref" className="form-label">
                Reference / UPI ID
              </label>
              <input
                id="collect-ref"
                type="text"
                value={collectForm.referenceNo}
                onChange={(e) => setCollectForm((f) => ({ ...f, referenceNo: e.target.value }))}
                placeholder="Receipt / UTR number"
                className="form-control font-mono"
              />
            </div>
          </div>

          <div className="modal-form-actions">
            <Button variant="secondary" onClick={() => setCollectOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="success" icon={Wallet} disabled={saving}>
              {saving ? 'Recording...' : 'Record Receipt'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Customer Ledger Modal */}
      <Modal
        open={Boolean(ledgerCustomer)}
        onClose={() => setLedgerCustomer(null)}
        title={`Customer Ledger — ${ledgerCustomer?.name || ''}`}
        subtitle={
          ledgerCustomer
            ? `Phone: ${ledgerCustomer.phone} · Outstanding Balance: ${formatCurrency(ledgerCustomer.creditBalance)}`
            : ''
        }
      >
        {ledgerData && (
          <DataTable
            columns={ledgerColumns}
            data={ledgerData.entries}
            emptyTitle="No ledger transactions yet"
            emptySubtitle="Sales invoices and payment receipts for this customer will appear here."
          />
        )}
      </Modal>
    </PageContainer>
  );
}
