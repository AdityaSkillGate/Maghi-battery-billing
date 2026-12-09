import { Boxes, PackagePlus, PlusCircle, UserPlus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '../common/Button';

export function QuickActions() {
  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Quick Actions</h2>
          <p className="card-subtitle">One-click counter shortcuts for daily operations</p>
        </div>
      </div>

      <div className="quick-actions-grid">
        <Link to="/billing">
          <Button variant="success" size="lg" fullWidth icon={PlusCircle}>
            Create New Bill
          </Button>
        </Link>
        <Link to="/products">
          <Button variant="primary" size="lg" fullWidth icon={PackagePlus}>
            Products &amp; Stock
          </Button>
        </Link>
        <Link to="/products?tab=low">
          <Button variant="outlineNavy" size="lg" fullWidth icon={Boxes}>
            Low Stock Alerts
          </Button>
        </Link>
        <Link to="/customers">
          <Button variant="secondary" size="lg" fullWidth icon={UserPlus}>
            Add Customer
          </Button>
        </Link>
      </div>
    </div>
  );
}
