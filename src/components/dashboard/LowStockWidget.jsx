import { Link } from 'react-router-dom';
import { Button } from '../common/Button';
import { DataTable } from '../common/DataTable';
import { StatusBadge } from '../common/StatusBadge';

export function LowStockWidget({ items = [] }) {
  const columns = [
    {
      key: 'name',
      header: 'Product Name',
      render: (row) => <span className="fw-semibold text-navy">{row.name}</span>,
    },
    {
      key: 'partNumber',
      header: 'Part Number',
      render: (row) => <span className="font-mono">{row.partNumber}</span>,
    },
    {
      key: 'stock',
      header: 'Available Stock',
      align: 'right',
      render: (row) => <span className="fw-bold tabular-nums">{row.stock}</span>,
    },
    {
      key: 'minStock',
      header: 'Minimum Stock',
      align: 'right',
      render: (row) => <span className="muted-text tabular-nums">{row.minStock}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <StatusBadge tone={row.stock <= 2 ? 'red' : 'amber'}>
          {row.stock <= 2 ? 'Critical' : 'Low Stock'}
        </StatusBadge>
      ),
    },
  ];

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Low Stock Products</h2>
          <p className="card-subtitle">Items at or below minimum stock alert</p>
        </div>
        <div className="chart-header-controls">
          <StatusBadge tone={items.length > 0 ? 'amber' : 'green'}>
            {items.length > 0 ? 'Reorder Check' : 'Healthy'}
          </StatusBadge>
          <Link to="/products?tab=low">
            <Button variant="outlineNavy" size="sm">
              View All
            </Button>
          </Link>
        </div>
      </div>
      <DataTable
        columns={columns}
        data={items}
        emptyTitle="No low stock products"
        emptySubtitle="All tracked items are currently above minimum stock."
      />
    </div>
  );
}
