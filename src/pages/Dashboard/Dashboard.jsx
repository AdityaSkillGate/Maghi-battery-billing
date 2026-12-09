import { AlertCircle, BarChart3, PlusCircle, Settings as SettingsIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/common/Button';
import { InvoicePreviewModal } from '../../components/common/InvoicePreviewModal';
import { StatusBadge } from '../../components/common/StatusBadge';
import { LowStockWidget } from '../../components/dashboard/LowStockWidget';
import { QuickActions } from '../../components/dashboard/QuickActions';
import { RecentTransactions } from '../../components/dashboard/RecentTransactions';
import { SalesChart } from '../../components/dashboard/SalesChart';
import { SalesOverview } from '../../components/dashboard/SalesOverview';
import { PageContainer } from '../../components/layout/PageContainer';
import { useAppContext } from '../../context/AppContext';
import { getSavedSalesSync } from '../../services/billingService';
import { readLocalProductsSync } from '../../services/productService';
import { buildDashboardMetrics, loadAnalyticsSnapshot } from '../../services/reportService';
import { getLowStockProductsSync } from '../../services/stockService';
import './Dashboard.css';

export default function Dashboard() {
  const { backendStatus, backendDetails } = useAppContext();
  const [previewInvoice, setPreviewInvoice] = useState(null);
  const [snapshot, setSnapshot] = useState(() => ({
    source: 'local',
    products: readLocalProductsSync(),
    sales: getSavedSalesSync(),
    purchases: [],
    customers: [],
    expenses: [],
  }));

  useEffect(() => {
    let active = true;
    loadAnalyticsSnapshot()
      .then((snap) => {
        if (!active) return;
        setSnapshot(snap);
      })
      .catch(() => {
        // Retain initial local snapshot on transient errors
      });
    return () => {
      active = false;
    };
  }, []);

  const metrics = buildDashboardMetrics(snapshot);
  const liveSales = (snapshot.sales || []).filter((s) => s.status !== 'Cancelled');
  const recentBillsToDisplay = liveSales.slice(0, 5);
  const lowStockItems =
    (snapshot.products || []).length > 0
      ? snapshot.products.filter(
          (p) => !p.isChargeItem && (Number(p.stock) || 0) <= (Number(p.minStock) || 0)
        )
      : getLowStockProductsSync();
  const totalUnitsOnHand = (snapshot.products || []).reduce(
    (sum, p) => sum + (p.isChargeItem ? 0 : Number(p.stock) || 0),
    0
  );

  const handleOpenPreview = (row) => {
    setPreviewInvoice(row);
  };

  return (
    <PageContainer
      title="Business Dashboard"
      description="Daily shop overview, revenue analytics, low-stock monitoring, and quick POS shortcuts."
      badge={
        <StatusBadge tone={snapshot.source === 'cloud' ? 'green' : 'navy'} dot>
          {snapshot.source === 'cloud' ? 'LIVE CLOUD ANALYTICS' : 'LIVE LOCAL ANALYTICS'}
        </StatusBadge>
      }
      actions={
        <>
          <Link to="/reports">
            <Button variant="secondary" icon={BarChart3}>
              Open Reports
            </Button>
          </Link>
          <Link to="/billing">
            <Button variant="success" icon={PlusCircle}>
              Create New Bill
            </Button>
          </Link>
        </>
      }
    >
      <div className="demo-banner" role="note">
        <div className="demo-banner-left">
          <AlertCircle size={17} aria-hidden="true" />
          <div>
            {backendStatus === 'connected' ? (
              <>
                <strong>GOOGLE SHEETS CONNECTED:</strong>{' '}
                {backendDetails?.spreadsheetName || 'Cloud Workbook'} is online (
                {backendDetails?.existingSheetsCount || 17} sheets) with live dashboard metrics.
              </>
            ) : (
              <>
                <strong>LIVE LOCAL MODE:</strong> Dashboard metrics calculate live from your local
                shop data. Connect your Apps Script URL in Settings to sync with Google Sheets.
              </>
            )}
          </div>
        </div>
        <div className="chart-header-controls">
          <StatusBadge
            tone={
              backendStatus === 'connected'
                ? 'green'
                : backendStatus === 'error'
                  ? 'red'
                  : 'amber'
            }
          >
            {backendStatus === 'connected'
              ? 'Backend Connected'
              : backendStatus === 'checking'
                ? 'Checking Backend...'
                : backendStatus === 'error'
                  ? 'Backend Error'
                  : 'Backend Not Connected'}
          </StatusBadge>
          {backendStatus !== 'connected' && (
            <Link to="/settings">
              <Button variant="outlineNavy" size="sm" icon={SettingsIcon}>
                Connect Backend
              </Button>
            </Link>
          )}
        </div>
      </div>

      <SalesOverview
        todaysSales={metrics.todaysSales}
        todaysInvoicesCount={metrics.todaysInvoicesCount}
        totalUnitsOnHand={totalUnitsOnHand}
        totalProductsCount={metrics.totalProductsCount}
        lowStockCount={metrics.lowStockCount}
        customerOutstanding={metrics.customerOutstanding}
        creditAccountsCount={metrics.creditAccountsCount}
        estimatedTodaysProfit={metrics.estimatedTodaysProfit}
      />

      <QuickActions />

      <SalesChart
        weeklyData={metrics.weeklyChart}
        monthlyData={metrics.monthlyChart}
        isLive={snapshot.source === 'cloud'}
      />

      <div className="dashboard-tables-grid">
        <RecentTransactions
          bills={recentBillsToDisplay}
          onPreviewBill={handleOpenPreview}
        />
        <LowStockWidget items={lowStockItems.slice(0, 5)} />
      </div>

      <InvoicePreviewModal
        open={Boolean(previewInvoice)}
        onClose={() => setPreviewInvoice(null)}
        invoice={previewInvoice}
      />
    </PageContainer>
  );
}
