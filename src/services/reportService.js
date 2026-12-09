import { jsPDF } from 'jspdf';
import { BUSINESS_INFO } from '../utils/constants';
import { formatCurrency } from '../utils/formatCurrency';
import { loadExpenses } from './accountsService';
import { loadSales } from './billingService';
import { loadCustomers } from './customerService';
import { loadProducts } from './productService';
import { loadPurchases } from './purchaseService';

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function normalizeIsoDate(raw) {
  const str = String(raw || '').trim();
  if (!str) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }
  const dmy = str.match(/^(\d{2})-(\d{2})-(\d{4})/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  }
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return '';
}

function isDateInRange(rawDate, startDate, endDate) {
  const iso = normalizeIsoDate(rawDate);
  if (!iso) return !startDate && !endDate;
  if (startDate && iso < startDate) return false;
  if (endDate && iso > endDate) return false;
  return true;
}

function shortDayLabel(isoDate) {
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

function formatPdfRs(amount) {
  const num = Number(amount) || 0;
  return `Rs. ${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export async function loadAnalyticsSnapshot() {
  const [prodRes, salesRes, purRes, custRes, expRes] = await Promise.all([
    loadProducts(),
    loadSales(),
    loadPurchases(),
    loadCustomers(),
    loadExpenses(),
  ]);

  const anyCloud = [prodRes, salesRes, purRes, custRes, expRes].some((r) => r.source === 'cloud');

  return {
    source: anyCloud ? 'cloud' : 'local',
    products: prodRes.products || [],
    sales: salesRes.sales || [],
    purchases: purRes.purchases || [],
    customers: custRes.customers || [],
    expenses: expRes.expenses || [],
  };
}

function buildProductLookup(products) {
  const byId = new Map();
  const byPart = new Map();
  products.forEach((p) => {
    if (p.id) byId.set(String(p.id), p);
    if (p.partNumber) byPart.set(String(p.partNumber).toLowerCase(), p);
  });
  return { byId, byPart };
}

function estimateSalesCogs(salesList, lookup) {
  let totalCost = 0;
  let fallbackLines = 0;

  salesList.forEach((inv) => {
    const items = Array.isArray(inv.items) ? inv.items : [];
    if (items.length === 0) {
      totalCost += (Number(inv.taxableAmount) || 0) * 0.8;
      fallbackLines += 1;
      return;
    }
    items.forEach((it) => {
      const qty = Number(it.qty) || 1;
      const prod =
        lookup.byId.get(String(it.productId || it.id || '')) ||
        lookup.byPart.get(String(it.partNumber || '').toLowerCase());
      const unitCost = Number(prod?.purchasePrice);
      if (Number.isFinite(unitCost) && unitCost > 0) {
        totalCost += unitCost * qty;
      } else {
        const lineTaxable =
          Number(it.taxable) ||
          Math.max(0, qty * (Number(it.rate) || 0) - (Number(it.discount) || 0));
        totalCost += lineTaxable * 0.8;
        fallbackLines += 1;
      }
    });
  });

  return {
    totalCost: round2(totalCost),
    usedFallback: fallbackLines > 0,
  };
}

export function buildDashboardMetrics(snapshot) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const activeSales = (snapshot.sales || []).filter((s) => s.status !== 'Cancelled');
  const purchases = snapshot.purchases || [];
  const products = snapshot.products || [];
  const customers = snapshot.customers || [];
  const expenses = snapshot.expenses || [];
  const lookup = buildProductLookup(products);

  const todaysSalesList = activeSales.filter((s) => normalizeIsoDate(s.date) === todayStr);
  const todaysSales = round2(todaysSalesList.reduce((sum, s) => sum + (Number(s.grandTotal) || 0), 0));
  const todaysTaxable = round2(
    todaysSalesList.reduce((sum, s) => sum + (Number(s.taxableAmount) || 0), 0)
  );
  const todaysPurchases = round2(
    purchases
      .filter((p) => normalizeIsoDate(p.invoiceDate || p.date) === todayStr)
      .reduce((sum, p) => sum + (Number(p.totalAmount ?? p.grandTotal) || 0), 0)
  );
  const todaysExpenses = round2(
    expenses
      .filter((e) => normalizeIsoDate(e.date) === todayStr)
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0)
  );

  const lowStockCount = products.filter(
    (p) => !p.isChargeItem && (Number(p.stock) || 0) <= (Number(p.minStock) || 0)
  ).length;
  const customerOutstanding = round2(
    customers.reduce((sum, c) => sum + (Number(c.creditBalance) || 0), 0)
  );

  const todaysCogs = estimateSalesCogs(todaysSalesList, lookup);
  const estimatedTodaysProfit = round2(todaysTaxable - todaysCogs.totalCost - todaysExpenses);

  // Weekly chart: last 7 calendar days
  const weeklyChart = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const dt = new Date();
    dt.setDate(dt.getDate() - offset);
    const iso = dt.toISOString().slice(0, 10);
    const daySales = round2(
      activeSales
        .filter((s) => normalizeIsoDate(s.date) === iso)
        .reduce((sum, s) => sum + (Number(s.grandTotal) || 0), 0)
    );
    const dayPurchases = round2(
      purchases
        .filter((p) => normalizeIsoDate(p.invoiceDate || p.date) === iso)
        .reduce((sum, p) => sum + (Number(p.totalAmount ?? p.grandTotal) || 0), 0)
    );
    weeklyChart.push({
      day: shortDayLabel(iso),
      sales: daySales,
      purchases: dayPurchases,
    });
  }

  // Monthly chart: 4 week buckets for the current month
  const currentMonthPrefix = todayStr.slice(0, 7);
  const buckets = [
    { label: 'Days 1–7', min: 1, max: 7, sales: 0, purchases: 0 },
    { label: 'Days 8–14', min: 8, max: 14, sales: 0, purchases: 0 },
    { label: 'Days 15–21', min: 15, max: 21, sales: 0, purchases: 0 },
    { label: 'Days 22–31', min: 22, max: 31, sales: 0, purchases: 0 },
  ];

  activeSales.forEach((s) => {
    const iso = normalizeIsoDate(s.date);
    if (!iso.startsWith(currentMonthPrefix)) return;
    const dayNum = Number(iso.slice(8, 10)) || 1;
    const bucket = buckets.find((b) => dayNum >= b.min && dayNum <= b.max);
    if (bucket) bucket.sales = round2(bucket.sales + (Number(s.grandTotal) || 0));
  });

  purchases.forEach((p) => {
    const iso = normalizeIsoDate(p.invoiceDate || p.date);
    if (!iso.startsWith(currentMonthPrefix)) return;
    const dayNum = Number(iso.slice(8, 10)) || 1;
    const bucket = buckets.find((b) => dayNum >= b.min && dayNum <= b.max);
    if (bucket) bucket.purchases = round2(bucket.purchases + (Number(p.totalAmount ?? p.grandTotal) || 0));
  });

  return {
    todaysSales,
    todaysInvoicesCount: todaysSalesList.length,
    todaysPurchases,
    todaysExpenses,
    totalProductsCount: products.length,
    lowStockCount,
    customerOutstanding,
    creditAccountsCount: customers.filter((c) => (Number(c.creditBalance) || 0) > 0).length,
    estimatedTodaysProfit,
    weeklyChart,
    monthlyChart: buckets.map(({ label, sales, purchases: pur }) => ({
      label,
      sales,
      purchases: pur,
    })),
  };
}

export function buildAnalyticsReports(snapshot, { startDate = '', endDate = '' } = {}) {
  const products = snapshot.products || [];
  const lookup = buildProductLookup(products);

  const activeSales = (snapshot.sales || []).filter(
    (s) => s.status !== 'Cancelled' && isDateInRange(s.date, startDate, endDate)
  );
  const filteredPurchases = (snapshot.purchases || []).filter((p) =>
    isDateInRange(p.invoiceDate || p.date, startDate, endDate)
  );
  const filteredExpenses = (snapshot.expenses || []).filter((e) =>
    isDateInRange(e.date, startDate, endDate)
  );

  // 1. SALES REPORT
  const salesTotal = round2(activeSales.reduce((s, inv) => s + (Number(inv.grandTotal) || 0), 0));
  const salesTaxable = round2(
    activeSales.reduce((s, inv) => s + (Number(inv.taxableAmount) || 0), 0)
  );
  const salesGst = round2(activeSales.reduce((s, inv) => s + (Number(inv.gstAmount) || 0), 0));

  const salesByMethod = {};
  activeSales.forEach((inv) => {
    const method = inv.paymentMethod || 'Cash';
    if (!salesByMethod[method]) {
      salesByMethod[method] = { method, count: 0, taxable: 0, gst: 0, total: 0 };
    }
    salesByMethod[method].count += 1;
    salesByMethod[method].taxable = round2(
      salesByMethod[method].taxable + (Number(inv.taxableAmount) || 0)
    );
    salesByMethod[method].gst = round2(salesByMethod[method].gst + (Number(inv.gstAmount) || 0));
    salesByMethod[method].total = round2(
      salesByMethod[method].total + (Number(inv.grandTotal) || 0)
    );
  });

  const salesDailyMap = {};
  activeSales.forEach((inv) => {
    const day = normalizeIsoDate(inv.date) || 'Unknown';
    if (!salesDailyMap[day]) {
      salesDailyMap[day] = { label: shortDayLabel(day), revenue: 0, gst: 0 };
    }
    salesDailyMap[day].revenue = round2(salesDailyMap[day].revenue + (Number(inv.grandTotal) || 0));
    salesDailyMap[day].gst = round2(salesDailyMap[day].gst + (Number(inv.gstAmount) || 0));
  });

  const salesReport = {
    headlineValue: formatCurrency(salesTotal),
    summaryCards: [
      {
        label: 'Total Sales Value',
        value: formatCurrency(salesTotal),
        subtext: `${activeSales.length} tax invoice${activeSales.length === 1 ? '' : 's'}`,
        tone: 'green',
      },
      {
        label: 'Taxable Turnover',
        value: formatCurrency(salesTaxable),
        subtext: 'Net value before GST',
        tone: 'navy',
      },
      {
        label: 'Output GST Collected',
        value: formatCurrency(salesGst),
        subtext: 'CGST + SGST + IGST',
        tone: 'amber',
      },
    ],
    chartTitle: 'Daily Sales & GST Collection',
    chartSubtitle: 'Invoice revenue and GST output across active dates',
    chartData: Object.values(salesDailyMap),
    chartSeries: [
      { dataKey: 'revenue', name: 'Sales Value (₹)', fill: '#172C45' },
      { dataKey: 'gst', name: 'Output GST (₹)', fill: '#16A36A' },
    ],
    rows: (snapshot.sales || [])
      .filter((inv) => isDateInRange(inv.date, startDate, endDate))
      .map((inv) => ({
        id: inv.id || inv.invoiceNo,
        date: normalizeIsoDate(inv.date) || inv.date,
        invoiceNo: inv.invoiceNo,
        customerName: inv.customerName || 'Walk-in Customer',
        paymentMethod: inv.paymentMethod || 'Cash',
        status: inv.status || 'Paid',
        syncStatus: inv.syncStatus || 'Local Saved',
        taxableAmount: round2(inv.taxableAmount),
        gstAmount: round2(inv.gstAmount),
        grandTotal: round2(inv.grandTotal),
        rawInvoice: inv,
      })),
    paymentMix: Object.values(salesByMethod),
  };

  // 2. PURCHASE REPORT
  const purchaseTotal = round2(
    filteredPurchases.reduce((s, p) => s + (Number(p.totalAmount ?? p.grandTotal) || 0), 0)
  );
  const inputGstTotal = round2(
    filteredPurchases.reduce((s, p) => s + (Number(p.taxTotal) || 0), 0)
  );
  const supplierAgg = {};
  filteredPurchases.forEach((p) => {
    const sup = p.supplierName || 'Unknown Supplier';
    if (!supplierAgg[sup]) {
      supplierAgg[sup] = { label: sup, purchases: 0, bills: 0 };
    }
    supplierAgg[sup].purchases = round2(
      supplierAgg[sup].purchases + (Number(p.totalAmount ?? p.grandTotal) || 0)
    );
    supplierAgg[sup].bills += 1;
  });

  const purchaseReport = {
    headlineValue: formatCurrency(purchaseTotal),
    summaryCards: [
      {
        label: 'Total Purchase Value',
        value: formatCurrency(purchaseTotal),
        subtext: `${filteredPurchases.length} supplier bill${filteredPurchases.length === 1 ? '' : 's'}`,
        tone: 'navy',
      },
      {
        label: 'Input GST Credit',
        value: formatCurrency(inputGstTotal),
        subtext: 'Recorded purchase invoice GST',
        tone: 'green',
      },
      {
        label: 'Active Suppliers Billed',
        value: `${Object.keys(supplierAgg).length} Suppliers`,
        subtext: 'Across selected date range',
        tone: 'amber',
      },
    ],
    chartTitle: 'Supplier-wise Purchase Volume',
    chartSubtitle: 'Total inward billing grouped by wholesale distributor',
    chartData: Object.values(supplierAgg),
    chartSeries: [{ dataKey: 'purchases', name: 'Purchase Total (₹)', fill: '#172C45' }],
    rows: filteredPurchases.map((p) => ({
      id: p.id || p.invoiceNo,
      date: normalizeIsoDate(p.invoiceDate || p.date) || p.invoiceDate || '—',
      invoiceNo: p.invoiceNo,
      supplierName: p.supplierName || '—',
      itemCount: Number(p.itemCount) || (Array.isArray(p.items) ? p.items.length : 0),
      taxTotal: round2(p.taxTotal),
      totalAmount: round2(p.totalAmount ?? p.grandTotal),
      paymentStatus: p.paymentStatus || 'Recorded',
    })),
  };

  // 3. STOCK VALUATION REPORT
  let totalStockCost = 0;
  let totalStockRetail = 0;
  let totalUnits = 0;
  const catValuation = {};

  const stockRows = products.map((p) => {
    const qty = Number(p.stock) || 0;
    const costUnit = Number(p.purchasePrice) || 0;
    const sellUnit = Number(p.sellingPrice) || Number(p.mrp) || costUnit;
    const costValue = round2(qty * costUnit);
    const retailValue = round2(qty * sellUnit);
    totalStockCost = round2(totalStockCost + costValue);
    totalStockRetail = round2(totalStockRetail + retailValue);
    totalUnits += qty;

    const cat = p.category || 'Other / Charges';
    if (!catValuation[cat]) {
      catValuation[cat] = { label: cat, costValue: 0, retailValue: 0 };
    }
    catValuation[cat].costValue = round2(catValuation[cat].costValue + costValue);
    catValuation[cat].retailValue = round2(catValuation[cat].retailValue + retailValue);

    return {
      id: p.id,
      partNumber: p.partNumber || '—',
      name: p.name,
      category: cat,
      stock: qty,
      minStock: Number(p.minStock) || 0,
      purchasePrice: round2(costUnit),
      sellingPrice: round2(sellUnit),
      costValue,
      retailValue,
      status: qty === 0 ? 'Out of Stock' : qty <= (Number(p.minStock) || 0) ? 'Low Stock' : 'In Stock',
    };
  });

  const lowOrOutCount = stockRows.filter((r) => r.status !== 'In Stock').length;

  const stockReport = {
    headlineValue: formatCurrency(totalStockCost),
    summaryCards: [
      {
        label: 'Stock Valuation (Cost)',
        value: formatCurrency(totalStockCost),
        subtext: `${totalUnits} total units across ${products.length} SKUs`,
        tone: 'navy',
      },
      {
        label: 'Potential Retail Value',
        value: formatCurrency(totalStockRetail),
        subtext: 'Based on selling price / MRP',
        tone: 'green',
      },
      {
        label: 'Low / Out of Stock',
        value: `${lowOrOutCount} SKUs`,
        subtext: 'Requires reorder attention',
        tone: 'amber',
      },
    ],
    chartTitle: 'Category-wise Inventory Valuation',
    chartSubtitle: 'Cost value vs potential retail value per spare-part category',
    chartData: Object.values(catValuation).slice(0, 8),
    chartSeries: [
      { dataKey: 'costValue', name: 'Cost Value (₹)', fill: '#172C45' },
      { dataKey: 'retailValue', name: 'Retail Value (₹)', fill: '#16A36A' },
    ],
    rows: stockRows,
  };

  // 4. GST SUMMARY REPORT
  const slabMap = {};
  activeSales.forEach((inv) => {
    const items = Array.isArray(inv.items) ? inv.items : [];
    const interstate = Boolean(inv.isInterstate);
    if (items.length === 0) {
      const key = '18% GST';
      if (!slabMap[key]) {
        slabMap[key] = {
          id: key,
          slab: key,
          hsnList: 'Mixed',
          taxable: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalTax: 0,
        };
      }
      slabMap[key].taxable = round2(slabMap[key].taxable + (Number(inv.taxableAmount) || 0));
      slabMap[key].cgst = round2(slabMap[key].cgst + (Number(inv.cgst) || 0));
      slabMap[key].sgst = round2(slabMap[key].sgst + (Number(inv.sgst) || 0));
      slabMap[key].igst = round2(slabMap[key].igst + (Number(inv.igst) || 0));
      slabMap[key].totalTax = round2(slabMap[key].totalTax + (Number(inv.gstAmount) || 0));
      return;
    }

    items.forEach((it) => {
      const rate = Number(it.gstRate) || 0;
      const key = `${rate}% GST`;
      if (!slabMap[key]) {
        slabMap[key] = {
          id: key,
          slab: key,
          hsnSet: new Set(),
          taxable: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalTax: 0,
        };
      }
      if (it.hsn) slabMap[key].hsnSet.add(String(it.hsn));
      const qty = Number(it.qty) || 1;
      const unitRate = Number(it.rate) || 0;
      const disc = Number(it.discount) || 0;
      const taxable =
        Number(it.taxable) || Math.max(0, qty * unitRate - disc);
      const gst = Number(it.gst) || round2((taxable * rate) / 100);
      const half = round2(gst / 2);

      slabMap[key].taxable = round2(slabMap[key].taxable + taxable);
      if (interstate) {
        slabMap[key].igst = round2(slabMap[key].igst + gst);
      } else {
        slabMap[key].cgst = round2(slabMap[key].cgst + half);
        slabMap[key].sgst = round2(slabMap[key].sgst + (gst - half));
      }
      slabMap[key].totalTax = round2(slabMap[key].totalTax + gst);
    });
  });

  const gstRows = Object.values(slabMap).map((row) => ({
    id: row.id,
    slab: row.slab,
    hsnList: row.hsnSet ? Array.from(row.hsnSet).join(', ') || '—' : row.hsnList || '—',
    taxable: row.taxable,
    cgst: row.cgst,
    sgst: row.sgst,
    igst: row.igst,
    totalTax: row.totalTax,
  }));

  const netGstPayable = round2(salesGst - inputGstTotal);

  const gstReport = {
    headlineValue: formatCurrency(salesGst),
    summaryCards: [
      {
        label: 'Output GST (Sales)',
        value: formatCurrency(salesGst),
        subtext: `On ${formatCurrency(salesTaxable)} taxable turnover`,
        tone: 'navy',
      },
      {
        label: 'Input GST Credit (Purchases)',
        value: formatCurrency(inputGstTotal),
        subtext: `${filteredPurchases.length} purchase bill(s)`,
        tone: 'green',
      },
      {
        label: 'Net GST Position',
        value: formatCurrency(netGstPayable),
        subtext: netGstPayable >= 0 ? 'Estimated net tax payable' : 'Net ITC credit carried',
        tone: 'amber',
      },
    ],
    chartTitle: 'GST Output by Tax Slab',
    chartSubtitle: 'Taxable turnover vs GST collected per GST rate slab',
    chartData: gstRows.map((r) => ({
      label: r.slab,
      taxable: r.taxable,
      totalTax: r.totalTax,
    })),
    chartSeries: [
      { dataKey: 'taxable', name: 'Taxable Value (₹)', fill: '#172C45' },
      { dataKey: 'totalTax', name: 'GST Tax (₹)', fill: '#D97706' },
    ],
    rows: gstRows,
  };

  // 5. PROFIT & LOSS REPORT
  const cogsResult = estimateSalesCogs(activeSales, lookup);
  const grossProfit = round2(salesTaxable - cogsResult.totalCost);
  const totalExpenses = round2(
    filteredExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0)
  );
  const netProfit = round2(grossProfit - totalExpenses);

  const expByCat = {};
  filteredExpenses.forEach((e) => {
    const cat = e.category || 'Miscellaneous';
    if (!expByCat[cat]) {
      expByCat[cat] = { label: cat, amount: 0, count: 0 };
    }
    expByCat[cat].amount = round2(expByCat[cat].amount + (Number(e.amount) || 0));
    expByCat[cat].count += 1;
  });

  const profitRows = [
    {
      id: 'pl-sales',
      particular: 'Net Sales Revenue (Taxable Value Excl. GST)',
      basis: `${activeSales.length} tax invoices`,
      amount: salesTaxable,
    },
    {
      id: 'pl-cogs',
      particular: 'Less: Cost of Goods Sold (COGS)',
      basis: cogsResult.usedFallback ? 'Purchase cost + 20% margin fallback' : 'Exact purchase costs',
      amount: -cogsResult.totalCost,
    },
    {
      id: 'pl-gross',
      particular: 'Gross Trading Margin',
      basis:
        salesTaxable > 0 ? `${round2((grossProfit / salesTaxable) * 100)}% gross margin` : 'No sales in period',
      amount: grossProfit,
    },
    ...Object.values(expByCat).map((catRow, idx) => ({
      id: `pl-exp-${idx}`,
      particular: `Less Expense: ${catRow.label}`,
      basis: `${catRow.count} voucher${catRow.count === 1 ? '' : 's'}`,
      amount: -catRow.amount,
    })),
    {
      id: 'pl-net',
      particular: 'Estimated Net Operating Profit',
      basis: 'Gross Margin minus Shop Expenses',
      amount: netProfit,
    },
  ];

  const profitReport = {
    headlineValue: formatCurrency(netProfit),
    summaryCards: [
      {
        label: 'Gross Margin',
        value: formatCurrency(grossProfit),
        subtext: `Sales (${formatCurrency(salesTaxable)}) − COGS (${formatCurrency(cogsResult.totalCost)})`,
        tone: 'navy',
      },
      {
        label: 'Operating Expenses',
        value: formatCurrency(totalExpenses),
        subtext: `${filteredExpenses.length} expense voucher(s)`,
        tone: 'amber',
      },
      {
        label: 'Estimated Net Profit',
        value: formatCurrency(netProfit),
        subtext: cogsResult.usedFallback ? 'Includes catalog margin estimates' : 'Based on cost prices',
        tone: 'green',
      },
    ],
    chartTitle: 'Profit & Overhead Breakdown',
    chartSubtitle: 'Comparison of revenue, cost of goods, expenses, and net profit',
    chartData: [
      { label: 'Net Sales', value: salesTaxable },
      { label: 'Est. COGS', value: cogsResult.totalCost },
      { label: 'Expenses', value: totalExpenses },
      { label: 'Net Profit', value: netProfit },
    ],
    chartSeries: [{ dataKey: 'value', name: 'Amount (₹)', fill: '#16A36A' }],
    rows: profitRows,
  };

  return {
    sales: salesReport,
    purchase: purchaseReport,
    stock: stockReport,
    gst: gstReport,
    profit: profitReport,
  };
}

function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportReportCsv(filename, columns = [], rows = []) {
  const exportCols = columns.filter((col) => col.exportable !== false);
  const headers = exportCols.map((col) => escapeCsvCell(col.header)).join(',');
  const lines = rows.map((row) =>
    exportCols
      .map((col) => {
        const val = typeof col.exportValue === 'function' ? col.exportValue(row) : row[col.key];
        return escapeCsvCell(val);
      })
      .join(',')
  );

  const csvContent = `\uFEFF${[headers, ...lines].join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportReportPdf({
  filename,
  title,
  subtitle,
  periodLabel,
  summaryCards = [],
  columns = [],
  rows = [],
}) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const usableWidth = pageWidth - margin * 2;
  let y = 16;

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(23, 44, 69);
  doc.text(BUSINESS_INFO.name, margin, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(67, 83, 104);
  y += 5;
  doc.text(`GSTIN: ${BUSINESS_INFO.gstin}   |   Phone: ${BUSINESS_INFO.phone}`, margin, y);

  y += 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(22, 163, 106);
  doc.text(title, margin, y);

  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(67, 83, 104);
  doc.text(`${subtitle} (${periodLabel})`, margin, y, { maxWidth: usableWidth });

  y += 7;
  doc.setDrawColor(23, 44, 69);
  doc.setLineWidth(0.4);
  doc.line(margin, y, pageWidth - margin, y);
  y += 6;

  // Summary strip
  if (summaryCards.length > 0) {
    const cardW = usableWidth / summaryCards.length;
    summaryCards.forEach((card, idx) => {
      const x = margin + idx * cardW;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(String(card.label), x, y);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(23, 44, 69);
      const safeVal = String(card.value).replace(/₹/g, 'Rs. ');
      doc.text(safeVal, x, y + 5);
    });
    y += 12;
  }

  // Table header
  const exportCols = columns.filter((col) => col.exportable !== false);
  const colWidth = usableWidth / Math.max(1, exportCols.length);
  const drawTableHeader = () => {
    doc.setFillColor(23, 44, 69);
    doc.rect(margin, y, usableWidth, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    exportCols.forEach((col, idx) => {
      doc.text(String(col.header), margin + idx * colWidth + 2, y + 4.8, {
        maxWidth: colWidth - 4,
      });
    });
    y += 8;
  };

  drawTableHeader();

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(30, 41, 59);

  if (rows.length === 0) {
    doc.text('No records available for the selected filter period.', margin + 2, y + 4);
  } else {
    rows.forEach((row, rowIndex) => {
      if (y > pageHeight - 20) {
        doc.addPage();
        y = 16;
        drawTableHeader();
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(30, 41, 59);
      }

      if (rowIndex % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y - 1, usableWidth, 6.5, 'F');
      }

      exportCols.forEach((col, idx) => {
        const raw =
          typeof col.pdfValue === 'function'
            ? col.pdfValue(row)
            : typeof col.exportValue === 'function'
              ? col.exportValue(row)
              : row[col.key];
        const safeText = String(raw ?? '—').replace(/₹/g, 'Rs. ');
        doc.text(safeText.slice(0, 38), margin + idx * colWidth + 2, y + 3.5, {
          maxWidth: colWidth - 4,
        });
      });

      y += 6.5;
    });
  }

  doc.setFontSize(7.5);
  doc.setTextColor(120, 130, 145);
  doc.text(
    `Generated on ${new Date().toLocaleString('en-IN')} · ${BUSINESS_INFO.name}`,
    margin,
    pageHeight - 10
  );

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

export { formatPdfRs };
