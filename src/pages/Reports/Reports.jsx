import {
  Ban,
  BarChart3,
  Boxes,
  Calendar,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Receipt,
  RefreshCw,
  Share2,
  TrendingUp,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Button } from '../../components/common/Button';
import { DataTable } from '../../components/common/DataTable';
import { InvoicePreviewModal } from '../../components/common/InvoicePreviewModal';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { StatCard } from '../../components/common/StatCard';
import { StatusBadge } from '../../components/common/StatusBadge';
import { PageContainer } from '../../components/layout/PageContainer';
import { buildWhatsAppInvoiceUrl, cancelSaleInvoice } from '../../services/billingService';
import { downloadInvoicePdf } from '../../services/invoicePdfService';
import {
  buildAnalyticsReports,
  exportReportCsv,
  exportReportPdf,
  formatPdfRs,
  loadAnalyticsSnapshot,
} from '../../services/reportService';
import { formatCurrency } from '../../utils/formatCurrency';

const REPORT_TYPES = [
  {
    id: 'sales',
    title: 'Sales Reports',
    description: 'Tax invoices, taxable turnover, and Cash/UPI/Credit split.',
    icon: BarChart3,
  },
  {
    id: 'stock',
    title: 'Stock Reports',
    description: 'Current stock quantities, cost valuation, and reorder alerts.',
    icon: Boxes,
  },
  {
    id: 'gst',
    title: 'GST Reports',
    description: 'Slab-wise & HSN summary with CGST, SGST, IGST & ITC.',
    icon: Receipt,
  },
  {
    id: 'profit',
    title: 'Profit Reports',
    description: 'Gross trading margin minus item cost.',
    icon: TrendingUp,
  },
];

function getPresetRange(presetId) {
  const today = new Date();
  const toIso = (d) => d.toISOString().slice(0, 10);
  const end = toIso(today);

  if (presetId === 'today') {
    return { startDate: end, endDate: end };
  }
  if (presetId === '7d') {
    const start = new Date(today);
    start.setDate(start.getDate() - 6);
    return { startDate: toIso(start), endDate: end };
  }
  if (presetId === 'month') {
    const start = new Date(today.getFullYear(), today.getMonth(), 1);
    return { startDate: toIso(start), endDate: end };
  }
  return { startDate: '', endDate: '' };
}

function getColumnsForReport(reportId, { onPreview, onCancel } = {}) {
  switch (reportId) {
    case 'sales':
      return [
        { key: 'date', header: 'Date' },
        {
          key: 'invoiceNo',
          header: 'Invoice No',
          render: (row) => <span className="font-mono fw-semibold">{row.invoiceNo}</span>,
        },
        { key: 'customerName', header: 'Customer' },
        {
          key: 'paymentMethod',
          header: 'Method',
          render: (row) => <StatusBadge tone="navy">{row.paymentMethod}</StatusBadge>,
        },
        {
          key: 'status',
          header: 'Status',
          render: (row) => (
            <StatusBadge
              tone={
                row.status === 'Paid' ? 'green' : row.status === 'Cancelled' ? 'red' : 'amber'
              }
            >
              {row.status || 'Paid'}
            </StatusBadge>
          ),
        },
        {
          key: 'taxableAmount',
          header: 'Taxable',
          align: 'right',
          render: (row) => formatCurrency(row.taxableAmount),
          pdfValue: (row) => formatPdfRs(row.taxableAmount),
        },
        {
          key: 'gstAmount',
          header: 'GST',
          align: 'right',
          render: (row) => formatCurrency(row.gstAmount),
          pdfValue: (row) => formatPdfRs(row.gstAmount),
        },
        {
          key: 'grandTotal',
          header: 'Grand Total',
          align: 'right',
          render: (row) => <span className="fw-bold">{formatCurrency(row.grandTotal)}</span>,
          pdfValue: (row) => formatPdfRs(row.grandTotal),
        },
        {
          key: 'actions',
          header: 'Invoice PDF / Print',
          align: 'right',
          exportable: false,
          render: (row) => {
            const inv = row.rawInvoice || row;
            return (
              <div className="products-row-actions">
                <button
                  type="button"
                  className="btn-icon-only"
                  title="Preview / Print Invoice"
                  onClick={() => onPreview?.(inv)}
                  aria-label={`Preview ${row.invoiceNo}`}
                >
                  <Eye size={15} />
                </button>
                <button
                  type="button"
                  className="btn-icon-only"
                  title="Download Tax Invoice PDF"
                  onClick={() => downloadInvoicePdf(inv)}
                  aria-label={`Download PDF for ${row.invoiceNo}`}
                >
                  <Download size={15} />
                </button>
                <button
                  type="button"
                  className="btn-icon-only"
                  title="Share on WhatsApp"
                  onClick={() =>
                    window.open(buildWhatsAppInvoiceUrl(inv), '_blank', 'noopener,noreferrer')
                  }
                  aria-label={`Share ${row.invoiceNo} on WhatsApp`}
                >
                  <Share2 size={15} />
                </button>
                {row.status !== 'Cancelled' && (
                  <button
                    type="button"
                    className="btn-icon-only btn-icon-danger"
                    title="Cancel Invoice & Reverse Stock"
                    onClick={() => onCancel?.(inv)}
                    aria-label={`Cancel ${row.invoiceNo}`}
                  >
                    <Ban size={15} />
                  </button>
                )}
              </div>
            );
          },
        },
      ];

    case 'purchase':
      return [
        { key: 'date', header: 'Invoice Date' },
        {
          key: 'invoiceNo',
          header: 'Bill No',
          render: (row) => <span className="font-mono fw-semibold">{row.invoiceNo}</span>,
        },
        { key: 'supplierName', header: 'Supplier' },
        { key: 'itemCount', header: 'Items', align: 'right' },
        {
          key: 'taxTotal',
          header: 'Input GST',
          align: 'right',
          render: (row) => formatCurrency(row.taxTotal),
          pdfValue: (row) => formatPdfRs(row.taxTotal),
        },
        {
          key: 'totalAmount',
          header: 'Total Value',
          align: 'right',
          render: (row) => <span className="fw-bold">{formatCurrency(row.totalAmount)}</span>,
          pdfValue: (row) => formatPdfRs(row.totalAmount),
        },
      ];

    case 'stock':
      return [
        {
          key: 'partNumber',
          header: 'Part No',
          render: (row) => <span className="font-mono">{row.partNumber}</span>,
        },
        { key: 'name', header: 'Product Name' },
        { key: 'category', header: 'Category' },
        { key: 'stock', header: 'Qty', align: 'right' },
        {
          key: 'costValue',
          header: 'Cost Value',
          align: 'right',
          render: (row) => formatCurrency(row.costValue),
          pdfValue: (row) => formatPdfRs(row.costValue),
        },
        {
          key: 'retailValue',
          header: 'Retail Value',
          align: 'right',
          render: (row) => <span className="fw-bold">{formatCurrency(row.retailValue)}</span>,
          pdfValue: (row) => formatPdfRs(row.retailValue),
        },
        {
          key: 'status',
          header: 'Status',
          render: (row) => (
            <StatusBadge
              tone={
                row.status === 'Out of Stock'
                  ? 'red'
                  : row.status === 'Low Stock'
                    ? 'amber'
                    : 'green'
              }
            >
              {row.status}
            </StatusBadge>
          ),
        },
      ];

    case 'gst':
      return [
        {
          key: 'slab',
          header: 'GST Slab',
          render: (row) => <StatusBadge tone="navy">{row.slab}</StatusBadge>,
        },
        { key: 'hsnList', header: 'HSN Codes' },
        {
          key: 'taxable',
          header: 'Taxable Value',
          align: 'right',
          render: (row) => formatCurrency(row.taxable),
          pdfValue: (row) => formatPdfRs(row.taxable),
        },
        {
          key: 'cgst',
          header: 'CGST',
          align: 'right',
          render: (row) => formatCurrency(row.cgst),
          pdfValue: (row) => formatPdfRs(row.cgst),
        },
        {
          key: 'sgst',
          header: 'SGST',
          align: 'right',
          render: (row) => formatCurrency(row.sgst),
          pdfValue: (row) => formatPdfRs(row.sgst),
        },
        {
          key: 'igst',
          header: 'IGST',
          align: 'right',
          render: (row) => formatCurrency(row.igst),
          pdfValue: (row) => formatPdfRs(row.igst),
        },
        {
          key: 'totalTax',
          header: 'Total GST',
          align: 'right',
          render: (row) => <span className="fw-bold">{formatCurrency(row.totalTax)}</span>,
          pdfValue: (row) => formatPdfRs(row.totalTax),
        },
      ];

    case 'profit':
    default:
      return [
        {
          key: 'particular',
          header: 'Profit & Loss Line Item',
          render: (row) => <span className="fw-semibold text-navy">{row.particular}</span>,
        },
        { key: 'basis', header: 'Basis / Count' },
        {
          key: 'amount',
          header: 'Amount',
          align: 'right',
          render: (row) => <span className="fw-bold">{formatCurrency(row.amount)}</span>,
          pdfValue: (row) => formatPdfRs(row.amount),
        },
      ];
  }
}

export default function Reports() {
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeReport, setActiveReport] = useState('sales');
  const [preset, setPreset] = useState('all');
  const [dateRange, setDateRange] = useState({ startDate: '', endDate: '' });
  const [exportNotice, setExportNotice] = useState('');
  const [previewInvoice, setPreviewInvoice] = useState(null);

  useEffect(() => {
    let active = true;
    loadAnalyticsSnapshot()
      .then((snap) => {
        if (!active) return;
        setSnapshot(snap);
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

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const snap = await loadAnalyticsSnapshot();
      setSnapshot(snap);
      setExportNotice('Analytics data refreshed from latest sales, purchases, stock & expenses.');
    } finally {
      setRefreshing(false);
    }
  };

  const applyPreset = (presetId) => {
    setPreset(presetId);
    setDateRange(getPresetRange(presetId));
  };

  const reports = snapshot
    ? buildAnalyticsReports(snapshot, dateRange)
    : buildAnalyticsReports(
        { source: 'local', products: [], sales: [], purchases: [], customers: [], expenses: [] },
        dateRange
      );

  const handleCancelInvoice = async (inv) => {
    if (!inv || !snapshot) return;
    const res = await cancelSaleInvoice(inv.id, 'Cancelled from Reports', snapshot.sales || []);
    setExportNotice(res.message);
    const nextSnap = await loadAnalyticsSnapshot();
    setSnapshot(nextSnap);
  };

  const selectedMeta = REPORT_TYPES.find((r) => r.id === activeReport) || REPORT_TYPES[0];
  const currentReport = reports[activeReport] || reports.sales;
  const columns = getColumnsForReport(activeReport, {
    onPreview: (inv) => setPreviewInvoice(inv),
    onCancel: handleCancelInvoice,
  });

  const periodLabel =
    dateRange.startDate || dateRange.endDate
      ? `${dateRange.startDate || 'Start'} to ${dateRange.endDate || 'Today'}`
      : 'All Time';

  const handleExportCsv = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    exportReportCsv(`maghi_${activeReport}_report_${stamp}.csv`, columns, currentReport.rows);
    setExportNotice(
      `Exported ${selectedMeta.title} (${currentReport.rows.length} rows) as Excel-compatible CSV.`
    );
  };

  const handleExportPdf = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    exportReportPdf({
      filename: `maghi_${activeReport}_report_${stamp}.pdf`,
      title: selectedMeta.title,
      subtitle: selectedMeta.description,
      periodLabel,
      summaryCards: currentReport.summaryCards,
      columns,
      rows: currentReport.rows,
    });
    setExportNotice(`Downloaded ${selectedMeta.title} PDF (${periodLabel}).`);
  };

  const dataSource = snapshot?.source || 'local';

  return (
    <PageContainer
      title="Reports & Business Analytics"
      description="Live Sales, Purchase, Stock Valuation, GST Summary, and Profit & Loss reports with CSV (Excel) and PDF export."
      badge={
        <StatusBadge tone={dataSource === 'cloud' ? 'green' : 'amber'}>
          {dataSource === 'cloud' ? 'LIVE SHEETS · Phase 8' : 'LIVE LOCAL DATA · Phase 8'}
        </StatusBadge>
      }
      notice={
        dataSource === 'cloud'
          ? 'Connected to Google Sheets: Reports aggregate real invoices, supplier bills, inventory valuation, GST slabs, and expenses.'
          : 'Live Browser Storage Mode: Reports compute real totals from your saved sales, purchases, inventory, and shop expenses.'
      }
      actions={
        <>
          <Button
            variant="outlineNavy"
            icon={RefreshCw}
            onClick={handleRefresh}
            disabled={refreshing || loading}
          >
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </Button>
          <Button
            variant="secondary"
            icon={FileSpreadsheet}
            onClick={handleExportCsv}
            disabled={loading}
          >
            Export CSV (Excel)
          </Button>
          <Button variant="success" icon={FileText} onClick={handleExportPdf} disabled={loading}>
            Export PDF
          </Button>
        </>
      }
    >
      <div className="card reports-filter-bar">
        <div className="stack-sm">
          <div className="fw-semibold text-navy">
            <Calendar size={15} aria-hidden="true" /> Reporting Period: {periodLabel}
          </div>
          <div className="reports-preset-group" role="group" aria-label="Date range presets">
            {[
              { id: 'today', label: 'Today' },
              { id: '7d', label: 'Last 7 Days' },
              { id: 'month', label: 'This Month' },
              { id: 'all', label: 'All Time' },
            ].map((item) => (
              <Button
                key={item.id}
                size="sm"
                variant={preset === item.id ? 'primary' : 'outlineNavy'}
                onClick={() => applyPreset(item.id)}
              >
                {item.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="reports-date-inputs">
          <div className="form-field">
            <label htmlFor="rep-start" className="form-label">
              From Date
            </label>
            <input
              id="rep-start"
              type="date"
              value={dateRange.startDate}
              onChange={(e) => {
                setPreset('custom');
                setDateRange((prev) => ({ ...prev, startDate: e.target.value }));
              }}
              className="form-control"
            />
          </div>
          <div className="form-field">
            <label htmlFor="rep-end" className="form-label">
              To Date
            </label>
            <input
              id="rep-end"
              type="date"
              value={dateRange.endDate}
              onChange={(e) => {
                setPreset('custom');
                setDateRange((prev) => ({ ...prev, endDate: e.target.value }));
              }}
              className="form-control"
            />
          </div>
        </div>
      </div>

      <div className="grid-5">
        {REPORT_TYPES.map((rep) => {
          const Icon = rep.icon;
          const isSelected = rep.id === activeReport;
          const repData = reports[rep.id];
          return (
            <div
              key={rep.id}
              className={`card report-card ${isSelected ? 'report-card-active' : ''}`}
            >
              <div className="stack-sm">
                <div className="report-icon">
                  <Icon size={20} aria-hidden="true" />
                </div>
                <h3 className="card-title">{rep.title}</h3>
                <div className="report-headline-value">{repData?.headlineValue || '₹0.00'}</div>
                <p className="muted-text">{rep.description}</p>
              </div>
              <Button
                variant={isSelected ? 'primary' : 'outlineNavy'}
                size="sm"
                fullWidth
                icon={Download}
                onClick={() => setActiveReport(rep.id)}
              >
                {isSelected ? 'Viewing Report' : 'Open Report'}
              </Button>
            </div>
          );
        })}
      </div>

      <div className="grid-3">
        {currentReport.summaryCards.map((card) => (
          <StatCard
            key={card.label}
            label={card.label}
            value={card.value}
            subtext={card.subtext}
            icon={selectedMeta.icon}
            tone={card.tone || 'navy'}
          />
        ))}
      </div>

      <div className="card stack-md">
        <div className="card-header">
          <div>
            <h2 className="card-title">{currentReport.chartTitle}</h2>
            <p className="card-subtitle">{currentReport.chartSubtitle}</p>
          </div>
          <StatusBadge tone="navy">{periodLabel}</StatusBadge>
        </div>

        {loading ? (
          <LoadingSpinner label="Calculating analytics chart..." />
        ) : currentReport.chartData.length > 0 ? (
          <div className="reports-chart-wrap">
            <ResponsiveContainer width="100%" height={270}>
              <BarChart data={currentReport.chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E4E9F0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#718096' }} />
                <YAxis tick={{ fontSize: 12, fill: '#718096' }} />
                <Tooltip formatter={(value) => formatCurrency(value)} />
                <Legend />
                {currentReport.chartSeries.map((series) => (
                  <Bar
                    key={series.dataKey}
                    dataKey={series.dataKey}
                    name={series.name}
                    fill={series.fill}
                    radius={[6, 6, 0, 0]}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="muted-text">
            No chart activity found for the selected date range ({periodLabel}). Create a bill or
            select &ldquo;All Time&rdquo; to inspect records.
          </div>
        )}
      </div>

      <div className="card stack-md">
        {exportNotice && (
          <div className="products-action-banner" role="status">
            {exportNotice}
          </div>
        )}

        <div className="card-header">
          <div>
            <h2 className="card-title">{selectedMeta.title} — Detailed Register</h2>
            <p className="card-subtitle">
              {currentReport.rows.length} row{currentReport.rows.length === 1 ? '' : 's'} ·{' '}
              {periodLabel}
            </p>
          </div>
          <StatusBadge tone={dataSource === 'cloud' ? 'green' : 'navy'}>
            {dataSource === 'cloud' ? 'Cloud Synced' : 'Live Computed'}
          </StatusBadge>
        </div>

        {loading ? (
          <LoadingSpinner label="Loading report table..." />
        ) : (
          <DataTable
            columns={columns}
            data={currentReport.rows}
            emptyMessage={`No ${selectedMeta.title.toLowerCase()} records found for ${periodLabel}.`}
          />
        )}
      </div>

      <InvoicePreviewModal
        key={previewInvoice?.id || 'report-preview'}
        open={Boolean(previewInvoice)}
        onClose={() => setPreviewInvoice(null)}
        invoice={previewInvoice}
      />
    </PageContainer>
  );
}
