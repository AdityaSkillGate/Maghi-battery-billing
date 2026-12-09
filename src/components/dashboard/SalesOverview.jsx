import {
  AlertTriangle,
  Boxes,
  ClipboardCheck,
  Clock,
  IndianRupee,
  TrendingUp,
} from 'lucide-react';
import { formatCurrency } from '../../utils/formatCurrency';
import { StatCard } from '../common/StatCard';

export function SalesOverview({
  todaysSales = 0,
  todaysInvoicesCount = 0,
  totalUnitsOnHand = 0,
  totalProductsCount = 54,
  lowStockCount = 0,
  customerOutstanding = 0,
  creditAccountsCount = 0,
  estimatedTodaysProfit = 0,
}) {
  return (
    <div className="dashboard-kpi-grid">
      <StatCard
        label="Today's Sales"
        value={formatCurrency(todaysSales)}
        subtext={`${todaysInvoicesCount} counter bill${todaysInvoicesCount === 1 ? '' : 's'} today`}
        icon={IndianRupee}
        tone="navy"
      />
      <StatCard
        label="Stock Units On Hand"
        value={`${totalUnitsOnHand} Units`}
        subtext="Physical inventory across shop shelves"
        icon={ClipboardCheck}
        tone="sky"
      />
      <StatCard
        label="Total Products"
        value={`${totalProductsCount} SKUs`}
        subtext="Active catalogue items"
        icon={Boxes}
        tone="navy"
      />
      <StatCard
        label="Low Stock Products"
        value={`${lowStockCount} Items`}
        subtext="At or below minimum stock alert"
        icon={AlertTriangle}
        tone="amber"
        badgeText={lowStockCount > 0 ? 'Attention' : 'Healthy'}
        badgeTone={lowStockCount > 0 ? 'amber' : 'green'}
      />
      <StatCard
        label="Customer Outstanding"
        value={formatCurrency(customerOutstanding)}
        subtext={`${creditAccountsCount} credit account${creditAccountsCount === 1 ? '' : 's'} due`}
        icon={Clock}
        tone="amber"
      />
      <StatCard
        label="Estimated Today's Profit"
        value={formatCurrency(estimatedTodaysProfit)}
        subtext="Taxable sales minus cost of goods"
        icon={TrendingUp}
        tone="green"
      />
    </div>
  );
}
