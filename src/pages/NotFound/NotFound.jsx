import { ArrowLeft, ReceiptIndianRupee } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/common/Button';
import { StatusBadge } from '../../components/common/StatusBadge';

export default function NotFound() {
  return (
    <div className="card not-found-box stack-md">
      <div>
        <StatusBadge tone="red">404 · Route Not Found</StatusBadge>
      </div>
      <h1 className="page-header-title">Page Not Found</h1>
      <p className="muted-text">
        The requested URL does not match any module in MAGHI SPARES AND BATTERIES.
      </p>
      <div className="page-header-actions">
        <Link to="/dashboard">
          <Button variant="primary" icon={ArrowLeft}>
            Return to Dashboard
          </Button>
        </Link>
        <Link to="/billing">
          <Button variant="success" icon={ReceiptIndianRupee}>
            Go to Billing / New Sale
          </Button>
        </Link>
      </div>
    </div>
  );
}
