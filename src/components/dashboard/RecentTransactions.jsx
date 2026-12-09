import { Eye } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatCurrency } from '../../utils/formatCurrency';
import { Button } from '../common/Button';
import { DataTable } from '../common/DataTable';
import { StatusBadge } from '../common/StatusBadge';

export function RecentTransactions({ bills = [], onPreviewBill }) {
  const columns = [
    {
      key: 'invoiceNo',
      header: 'Invoice Number',
      render: (row) => <span className="font-mono fw-bold text-navy">{row.invoiceNo}</span>,
    },
    { key: 'date', header: 'Date' },
    { key: 'customerName', header: 'Customer' },
    {
      key: 'grandTotal',
      header: 'Amount',
      align: 'right',
      render: (row) => <span className="fw-semibold">{formatCurrency(row.grandTotal)}</span>,
    },
    {
      key: 'status',
      header: 'Payment Status',
      render: (row) => (
        <StatusBadge
          tone={row.status === 'Paid' ? 'green' : row.status === 'Cancelled' ? 'red' : 'amber'}
        >
          {row.status}
        </StatusBadge>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      align: 'right',
      render: (row) => (
        <Button variant="outlineNavy" size="sm" icon={Eye} onClick={() => onPreviewBill(row)}>
          Preview
        </Button>
      ),
    },
  ];

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Recent Transactions</h2>
          <p className="card-subtitle">Saved counter sales invoices</p>
        </div>
        <div className="chart-header-controls">
          <StatusBadge tone="green">LIVE BILLS</StatusBadge>
          <Link to="/billing">
            <Button variant="outlineNavy" size="sm">
              Open POS
            </Button>
          </Link>
        </div>
      </div>
      <DataTable
        columns={columns}
        data={bills}
        emptyMessage="No sales invoices recorded yet. Create your first bill in POS."
      />
    </div>
  );
}
