import { IndianRupee, Layers, Plus, Receipt, Save } from 'lucide-react';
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
import { createExpenseEntry, loadExpenses } from '../../services/accountsService';
import { formatCurrency } from '../../utils/formatCurrency';

const EXPENSE_CATEGORIES = [
  'Freight & Forwarding Charges',
  'Packing Charges',
  'Shop Rent & Utilities',
  'Printer Paper & Stationery',
  'Staff Salary & Refreshments',
  'Miscellaneous',
];

const EXPENSE_METHODS = ['Cash', 'UPI', 'Bank Transfer', 'Card'];

const todayIso = () => new Date().toISOString().slice(0, 10);

export default function Expenses() {
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dataSource, setDataSource] = useState('local');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All Categories');
  const [noticeMsg, setNoticeMsg] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    category: EXPENSE_CATEGORIES[0],
    description: '',
    amount: '',
    date: todayIso(),
    method: 'Cash',
  });
  const [errors, setErrors] = useState({});

  useEffect(() => {
    let active = true;
    loadExpenses()
      .then((res) => {
        if (!active) return;
        setExpenses(res.expenses || []);
        setDataSource(res.source || 'local');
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

  const openModal = () => {
    setForm({
      category: EXPENSE_CATEGORIES[0],
      description: '',
      amount: '',
      date: todayIso(),
      method: 'Cash',
    });
    setErrors({});
    setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const nextErrors = {};
    if (!form.description.trim()) {
      nextErrors.description = 'Description is required.';
    }
    const amt = Number(form.amount);
    if (!String(form.amount).trim() || !Number.isFinite(amt) || amt <= 0) {
      nextErrors.amount = 'Enter a valid expense amount.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSaving(true);
    try {
      const result = await createExpenseEntry(
        {
          category: form.category,
          description: form.description.trim(),
          amount: amt,
          date: form.date || todayIso(),
          method: form.method,
        },
        expenses
      );
      setExpenses(result.expenses);
      setNoticeMsg(
        `Expense added: ${result.expense.category} (${formatCurrency(amt)})${
          result.cloudMessage ? ` · ${result.cloudMessage}` : ' · Saved.'
        }`
      );
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const filtered = expenses.filter((exp) => {
    const matchCategory = categoryFilter === 'All Categories' || exp.category === categoryFilter;
    const q = search.trim().toLowerCase();
    const matchQuery =
      !q ||
      (exp.description || '').toLowerCase().includes(q) ||
      (exp.category || '').toLowerCase().includes(q) ||
      (exp.method || '').toLowerCase().includes(q);
    return matchCategory && matchQuery;
  });

  const totalExpenses = expenses.reduce((sum, exp) => sum + (Number(exp.amount) || 0), 0);
  const filteredTotal = filtered.reduce((sum, exp) => sum + (Number(exp.amount) || 0), 0);
  const uniqueCategories = new Set(expenses.map((exp) => exp.category).filter(Boolean)).size;

  const columns = [
    { key: 'date', header: 'Date' },
    {
      key: 'category',
      header: 'Expense Category',
      render: (row) => <StatusBadge tone="navy">{row.category}</StatusBadge>,
    },
    { key: 'description', header: 'Description' },
    {
      key: 'method',
      header: 'Method',
      render: (row) => <StatusBadge tone="green">{row.method || 'Cash'}</StatusBadge>,
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      render: (row) => <span className="fw-bold">{formatCurrency(row.amount)}</span>,
    },
  ];

  return (
    <PageContainer
      title="Shop Expenses"
      description="Track daily operating expenses across freight, packing, rent, utilities, and staff costs."
      badge={
        <StatusBadge tone={dataSource === 'cloud' ? 'green' : 'amber'}>
          {dataSource === 'cloud' ? 'LIVE SHEETS · Phase 7' : 'LOCAL PERSISTENCE · Phase 7'}
        </StatusBadge>
      }
      notice={
        dataSource === 'cloud'
          ? 'Connected to Google Sheets: Every expense entry persists directly to your Expenses sheet for Profit & Loss accounting.'
          : 'Local Persistence Mode: Expense entries are saved locally now and ready to sync when Google Apps Script is connected.'
      }
      actions={
        <Button variant="success" icon={Plus} onClick={openModal}>
          Add Expense
        </Button>
      }
    >
      <div className="grid-3">
        <StatCard
          label="Total Expenses"
          value={formatCurrency(totalExpenses)}
          subtext={`${expenses.length} recorded voucher${expenses.length === 1 ? '' : 's'}`}
          icon={IndianRupee}
          tone="amber"
        />
        <StatCard
          label="Filtered View Total"
          value={formatCurrency(filteredTotal)}
          subtext={`${filtered.length} matching entr${filtered.length === 1 ? 'y' : 'ies'}`}
          icon={Receipt}
          tone="navy"
        />
        <StatCard
          label="Categories Used"
          value={`${uniqueCategories} Categories`}
          subtext="Operating overhead breakdown"
          icon={Layers}
          tone="green"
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
            placeholder="Search description, category, or method..."
          />
          <Select
            id="expense-category-filter"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            options={['All Categories', ...EXPENSE_CATEGORIES]}
          />
        </div>

        {loading ? (
          <LoadingSpinner label="Loading shop expenses..." />
        ) : (
          <DataTable
            columns={columns}
            data={filtered}
            emptyMessage="No expenses match the selected category or search query."
          />
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add Shop Expense"
        subtitle="Record an operating expense voucher with category, payment method, and date."
      >
        <form onSubmit={handleSubmit} noValidate className="stack-md">
          <div className="modal-form-grid">
            <Select
              id="exp-cat"
              label="Expense Category *"
              value={form.category}
              onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
              options={EXPENSE_CATEGORIES}
            />

            <Select
              id="exp-method"
              label="Payment Method *"
              value={form.method}
              onChange={(e) => setForm((f) => ({ ...f, method: e.target.value }))}
              options={EXPENSE_METHODS}
            />

            <div className="form-field">
              <label htmlFor="exp-date" className="form-label">
                Date *
              </label>
              <input
                id="exp-date"
                type="date"
                value={form.date}
                onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
                className="form-control"
              />
            </div>

            <div className="form-field">
              <label htmlFor="exp-amt" className="form-label">
                Amount (₹) *
              </label>
              <input
                id="exp-amt"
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

            <div className="form-field modal-form-full">
              <label htmlFor="exp-desc" className="form-label">
                Description *
              </label>
              <input
                id="exp-desc"
                type="text"
                value={form.description}
                onChange={(e) => {
                  setForm((f) => ({ ...f, description: e.target.value }));
                  setErrors((err) => ({ ...err, description: '' }));
                }}
                placeholder="e.g. Lorry parcel freight charges"
                className={`form-control ${errors.description ? 'form-control-error' : ''}`}
              />
              {errors.description && <span className="form-error-text">{errors.description}</span>}
            </div>
          </div>

          <div className="modal-form-actions">
            <Button variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" variant="success" icon={Save} disabled={saving}>
              {saving ? 'Saving...' : 'Save Expense'}
            </Button>
          </div>
        </form>
      </Modal>
    </PageContainer>
  );
}
