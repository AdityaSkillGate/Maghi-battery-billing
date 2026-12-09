import { ArrowDownLeft, ArrowUpRight, IndianRupee, Plus, Save } from 'lucide-react';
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
import { loadPayments, recordPaymentEntry } from '../../services/accountsService';
import { loadCustomers } from '../../services/customerService';
import { loadSuppliers } from '../../services/purchaseService';
import { formatCurrency } from '../../utils/formatCurrency';

const PAYMENT_METHODS = ['Cash', 'UPI', 'Bank Transfer', 'Card', 'Cheque'];

const todayIso = () => new Date().toISOString().slice(0, 10);

export default function Payments() {
  const [payments, setPayments] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dataSource, setDataSource] = useState('local');
  const [search, setSearch] = useState('');
  const [partyFilter, setPartyFilter] = useState('All Parties');
  const [methodFilter, setMethodFilter] = useState('All Methods');
  const [noticeMsg, setNoticeMsg] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    partyType: 'CUSTOMER',
    partyId: '',
    amount: '',
    method: 'Cash',
    referenceNo: '',
    date: todayIso(),
  });
  const [errors, setErrors] = useState({});

  useEffect(() => {
    let active = true;
    Promise.all([loadPayments(), loadCustomers(), loadSuppliers()])
      .then(([payRes, custRes, supRes]) => {
        if (!active) return;
        setPayments(payRes.payments || []);
        setDataSource(payRes.source || 'local');
        setCustomers(custRes.customers || []);
        setSuppliers(supRes.suppliers || []);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const openPaymentModal = (partyType) => {
    const list = partyType === 'CUSTOMER' ? customers : suppliers;
    const preferred =
      partyType === 'CUSTOMER'
        ? list.find((c) => Number(c.creditBalance) > 0) || list[0]
        : list.find((s) => Number(s.outstandingBalance) > 0) || list[0];

    const defaultDue =
      partyType === 'CUSTOMER'
        ? Number(preferred?.creditBalance || 0)
        : Number(preferred?.outstandingBalance || 0);

    setForm({
      partyType,
      partyId: preferred?.id || '',
      amount: defaultDue > 0 ? String(defaultDue) : '',
      method: 'Cash',
      referenceNo: '',
      date: todayIso(),
    });
    setErrors({});
    setModalOpen(true);
  };

  const handlePartyTypeChange = (nextType) => {
    const list = nextType === 'CUSTOMER' ? customers : suppliers;
    const first = list[0];
    setForm((prev) => ({
      ...prev,
      partyType: nextType,
      partyId: first?.id || '',
    }));
    setErrors({});
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const nextErrors = {};
    const partyList = form.partyType === 'CUSTOMER' ? customers : suppliers;
    const selectedParty = partyList.find((item) => item.id === form.partyId);

    if (!selectedParty) {
      nextErrors.partyId =
        form.partyType === 'CUSTOMER' ? 'Select a customer.' : 'Select a supplier.';
    }

    const amt = Number(form.amount);
    if (!String(form.amount).trim() || !Number.isFinite(amt) || amt <= 0) {
      nextErrors.amount = 'Enter a valid payment amount greater than zero.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSaving(true);
    try {
      const result = await recordPaymentEntry(
        {
          partyType: form.partyType,
          partyId: selectedParty.id,
          partyName: selectedParty.name,
          amount: amt,
          method: form.method,
          referenceNo: form.referenceNo.trim(),
          date: form.date || todayIso(),
        },
        payments
      );

      setPayments(result.payments);
      const [custRes, supRes] = await Promise.all([loadCustomers(), loadSuppliers()]);
      setCustomers(custRes.customers || []);
      setSuppliers(supRes.suppliers || []);

      const verb = form.partyType === 'CUSTOMER' ? 'Receipt recorded from' : 'Payment recorded to';
      setNoticeMsg(
        `${verb} ${selectedParty.name} (${formatCurrency(amt)})${
          result.cloudMessage ? ` · ${result.cloudMessage}` : ' · Synced.'
        }`
      );
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const totalReceivables = customers.reduce((sum, c) => sum + (Number(c.creditBalance) || 0), 0);
  const creditAccountCount = customers.filter((c) => (Number(c.creditBalance) || 0) > 0).length;

  const totalPayables = suppliers.reduce((sum, s) => sum + (Number(s.outstandingBalance) || 0), 0);
  const payableSupplierCount = suppliers.filter((s) => (Number(s.outstandingBalance) || 0) > 0).length;

  const totalReceiptAmount = payments
    .filter((p) => p.partyType === 'Customer Receipt')
    .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  const totalPayoutAmount = payments
    .filter((p) => p.partyType === 'Supplier Payment')
    .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

  const filtered = payments.filter((p) => {
    const matchParty = partyFilter === 'All Parties' || p.partyType === partyFilter;
    const matchMethod = methodFilter === 'All Methods' || p.method === methodFilter;
    const q = search.trim().toLowerCase();
    const matchQuery =
      !q ||
      (p.partyName || '').toLowerCase().includes(q) ||
      (p.referenceNo || '').toLowerCase().includes(q) ||
      (p.partyType || '').toLowerCase().includes(q);
    return matchParty && matchMethod && matchQuery;
  });

  const activePartyOptions = (form.partyType === 'CUSTOMER' ? customers : suppliers).map((item) => {
    const due =
      form.partyType === 'CUSTOMER'
        ? Number(item.creditBalance || 0)
        : Number(item.outstandingBalance || 0);
    return {
      value: item.id,
      label: due > 0 ? `${item.name} (Due: ${formatCurrency(due)})` : item.name,
    };
  });

  const columns = [
    { key: 'date', header: 'Date' },
    {
      key: 'partyName',
      header: 'Party',
      render: (row) => (
        <div>
          <div className="fw-semibold text-navy">{row.partyName}</div>
          <div className="muted-text">{row.partyType}</div>
        </div>
      ),
    },
    {
      key: 'method',
      header: 'Payment Method',
      render: (row) => (
        <StatusBadge tone={row.partyType === 'Customer Receipt' ? 'green' : 'amber'}>
          {row.method}
        </StatusBadge>
      ),
    },
    {
      key: 'referenceNo',
      header: 'Reference Number',
      render: (row) => <span className="font-mono">{row.referenceNo}</span>,
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      render: (row) => (
        <span className="fw-bold">{formatCurrency(row.amount)}</span>
      ),
    },
  ];

  return (
    <PageContainer
      title="Payments & Collections"
      description="Track customer credit collections and supplier payouts with automatic balance updates."
      badge={
        <StatusBadge tone={dataSource === 'cloud' ? 'green' : 'amber'}>
          {dataSource === 'cloud' ? 'LIVE SHEETS · Phase 7' : 'LOCAL PERSISTENCE · Phase 7'}
        </StatusBadge>
      }
      notice={
        dataSource === 'cloud'
          ? 'Connected to Google Sheets: Every customer receipt or supplier payment updates party balances and appends to Payments.'
          : 'Local Persistence Mode: Receipts and payouts update local customer/supplier balances immediately and sync once Apps Script is connected.'
      }
      actions={
        <>
          <Button
            variant="secondary"
            icon={ArrowUpRight}
            onClick={() => openPaymentModal('SUPPLIER')}
          >
            Pay Supplier
          </Button>
          <Button
            variant="success"
            icon={Plus}
            onClick={() => openPaymentModal('CUSTOMER')}
          >
            Record Receipt
          </Button>
        </>
      }
    >
      <div className="grid-3">
        <StatCard
          label="Customer Receivables"
          value={formatCurrency(totalReceivables)}
          subtext={`${creditAccountCount} credit customer${creditAccountCount === 1 ? '' : 's'} with due`}
          icon={ArrowDownLeft}
          tone="green"
        />
        <StatCard
          label="Supplier Payables"
          value={formatCurrency(totalPayables)}
          subtext={`${payableSupplierCount} supplier${payableSupplierCount === 1 ? '' : 's'} awaiting payout`}
          icon={ArrowUpRight}
          tone="amber"
        />
        <StatCard
          label="Payments Recorded"
          value={`${payments.length} Entries`}
          subtext={`In: ${formatCurrency(totalReceiptAmount, { compact: true })} · Out: ${formatCurrency(totalPayoutAmount, { compact: true })}`}
          icon={IndianRupee}
          tone="navy"
        />
      </div>

      <div className="card stack-md">
        {noticeMsg && (
          <div className="products-action-banner" role="status">
            {noticeMsg}
          </div>
        )}

        <div className="purchases-toolbar">
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Search by party name, type, or reference number..."
          />
          <Select
            id="payment-party-filter"
            value={partyFilter}
            onChange={(e) => setPartyFilter(e.target.value)}
            options={['All Parties', 'Customer Receipt', 'Supplier Payment']}
          />
          <Select
            id="payment-method-filter"
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value)}
            options={['All Methods', ...PAYMENT_METHODS]}
          />
        </div>

        {loading ? (
          <LoadingSpinner label="Loading payments ledger..." />
        ) : (
          <DataTable
            columns={columns}
            data={filtered}
            emptyMessage="No payment records match the current filters."
          />
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.partyType === 'CUSTOMER' ? 'Record Customer Receipt' : 'Record Supplier Payment'}
        subtitle="Automatically deducts the paid amount from the selected party balance."
      >
        <form onSubmit={handleSubmit} noValidate className="stack-md">
          <div className="modal-form-grid">
            <Select
              id="pay-party-type"
              label="Transaction Type *"
              value={form.partyType}
              onChange={(e) => handlePartyTypeChange(e.target.value)}
              options={[
                { value: 'CUSTOMER', label: 'Customer Receipt (Credit Collection)' },
                { value: 'SUPPLIER', label: 'Supplier Payment (Payout)' },
              ]}
            />

            <Select
              id="pay-party-id"
              label={form.partyType === 'CUSTOMER' ? 'Customer *' : 'Supplier *'}
              value={form.partyId}
              onChange={(e) => {
                setForm((f) => ({ ...f, partyId: e.target.value }));
                setErrors((err) => ({ ...err, partyId: '' }));
              }}
              options={
                activePartyOptions.length > 0
                  ? activePartyOptions
                  : [{ value: '', label: 'No parties available' }]
              }
            />

            <div className="form-field">
              <label htmlFor="pay-amount" className="form-label">
                Amount (₹) *
              </label>
              <input
                id="pay-amount"
                type="number"
                min="0"
                step="0.01"
                value={form.amount}
                onChange={(e) => {
                  setForm((f) => ({ ...f, amount: e.target.value }));
                  setErrors((err) => ({ ...err, amount: '' }));
                }}
                placeholder="0.00"
                className={`form-control ${errors.amount ? 'form-control-error' : ''}`}
              />
              {errors.amount && <span className="form-error-text">{errors.amount}</span>}
            </div>

            <Select
              id="pay-method"
              label="Payment Method *"
              value={form.method}
              onChange={(e) => setForm((f) => ({ ...f, method: e.target.value }))}
              options={PAYMENT_METHODS}
            />

            <div className="form-field">
              <label htmlFor="pay-date" className="form-label">
                Payment Date *
              </label>
              <input
                id="pay-date"
                type="date"
                value={form.date}
                onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
                className="form-control"
              />
            </div>

            <div className="form-field">
              <label htmlFor="pay-ref" className="form-label">
                Reference Number (Optional)
              </label>
              <input
                id="pay-ref"
                type="text"
                value={form.referenceNo}
                onChange={(e) => setForm((f) => ({ ...f, referenceNo: e.target.value }))}
                placeholder="Auto-generated if blank"
                className="form-control"
              />
            </div>
          </div>

          {errors.partyId && <span className="form-error-text">{errors.partyId}</span>}

          <div className="modal-form-actions">
            <Button variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" variant="success" icon={Save} disabled={saving}>
              {saving ? 'Saving...' : 'Save Payment Entry'}
            </Button>
          </div>
        </form>
      </Modal>
    </PageContainer>
  );
}
