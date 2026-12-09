import { BUSINESS_INFO } from '../utils/constants';
import { formatCurrency } from '../utils/formatCurrency';
import { numberToIndianWords } from '../utils/numberToWords';
import { APPS_SCRIPT_ACTIONS, callAppsScript, getStoredBackendConfig } from './api';
import { updateLocalCustomerBalanceDelta } from './customerService';
import { applySaleItemsStockDelta } from './productService';
import { recordLocalStockMovements } from './stockService';
import { executeWithOfflineSync } from './syncService';

const STORAGE_SALES_KEY = 'maghi_sales_invoices_v1';
const STORAGE_INVOICE_SEQ_KEY = 'maghi_next_invoice_seq_v1';

function generateUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `uuid-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function readLocalSales() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_SALES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalSales(sales) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_SALES_KEY, JSON.stringify(sales));
  } catch {
    // Ignore storage quota restrictions
  }
}

export function getNextInvoiceNumberPreview() {
  if (typeof window === 'undefined') return `${BUSINESS_INFO.invoicePrefix}00001`;
  const seq = parseInt(window.localStorage.getItem(STORAGE_INVOICE_SEQ_KEY) || '1', 10) || 1;
  return `${BUSINESS_INFO.invoicePrefix}${String(seq).padStart(5, '0')}`;
}

function allocateLocalInvoiceNumber() {
  if (typeof window === 'undefined') return `${BUSINESS_INFO.invoicePrefix}00001`;
  const seq = parseInt(window.localStorage.getItem(STORAGE_INVOICE_SEQ_KEY) || '1', 10) || 1;
  window.localStorage.setItem(STORAGE_INVOICE_SEQ_KEY, String(seq + 1));
  return `${BUSINESS_INFO.invoicePrefix}${String(seq).padStart(5, '0')}`;
}

/**
 * Identifies battery products that require a Battery Serial ID / Number during billing.
 */
export function isBatterySerialItem(product) {
  if (!product) return false;
  if (product.requiresSerial) return true;
  const name = String(product.name || '');
  return (
    product.category === 'Batteries & Terminals' &&
    /battery/i.test(name) &&
    !/terminal/i.test(name)
  );
}

/**
 * Pure item-wise GST & total calculator (plan.md Rule 7).
 */
export function calculateInvoiceTotals(cart = [], isInterstate = false) {
  const computedItems = cart.map((item) => {
    const qty = Math.max(1, Number(item.qty) || 1);
    const rate = Math.max(0, Number(item.rate) || 0);
    const discount = Math.max(0, Number(item.discount) || 0);
    const gstRate = Number(item.gstRate) || 0;

    const lineTaxable = Math.max(0, qty * rate - discount);
    const lineGst = Math.round(((lineTaxable * gstRate) / 100) * 100) / 100;
    const total = Math.round((lineTaxable + lineGst) * 100) / 100;
    const lineCgst = isInterstate ? 0 : Math.round((lineGst / 2) * 100) / 100;
    const lineSgst = isInterstate ? 0 : Math.round((lineGst - lineCgst) * 100) / 100;
    const lineIgst = isInterstate ? lineGst : 0;

    return {
      ...item,
      unit: item.unit || 'Pcs',
      mrp: item.mrp !== null && item.mrp !== undefined && item.mrp !== '' ? Number(item.mrp) : null,
      serialNumber: String(item.serialNumber || '').trim(),
      requiresSerial: Boolean(item.requiresSerial),
      qty,
      rate,
      discount,
      gstRate,
      taxable: lineTaxable,
      gst: lineGst,
      cgst: lineCgst,
      sgst: lineSgst,
      igst: lineIgst,
      total,
    };
  });

  const subtotal = Math.round(computedItems.reduce((sum, item) => sum + item.taxable, 0) * 100) / 100;
  const totalTax = Math.round(computedItems.reduce((sum, item) => sum + item.gst, 0) * 100) / 100;
  const cgst = isInterstate ? 0 : Math.round((totalTax / 2) * 100) / 100;
  const sgst = isInterstate ? 0 : Math.round((totalTax - cgst) * 100) / 100;
  const igst = isInterstate ? totalTax : 0;
  const rawGrand = subtotal + totalTax;
  const grandTotal = Math.round(rawGrand);
  const roundOff = Math.round((grandTotal - rawGrand) * 100) / 100;

  return {
    computedItems,
    subtotal,
    totalTax,
    cgst,
    sgst,
    igst,
    roundOff,
    grandTotal,
    amountInWords: numberToIndianWords(grandTotal),
  };
}

/**
 * Groups invoice items by GST rate slab for the Tax Summary footer table.
 */
export function buildGstSlabSummary(items = [], isInterstate = false) {
  const map = new Map();
  items.forEach((it) => {
    const gstRate = Number(it.gstRate) || 0;
    const qty = Math.max(1, Number(it.qty) || 1);
    const rate = Math.max(0, Number(it.rate ?? it.unitPrice) || 0);
    const discount = Math.max(0, Number(it.discount) || 0);
    const taxable =
      it.taxable !== undefined ? Number(it.taxable) || 0 : Math.max(0, qty * rate - discount);
    const gst =
      it.gst !== undefined
        ? Number(it.gst) || 0
        : Math.round(((taxable * gstRate) / 100) * 100) / 100;
    const cgst = isInterstate
      ? 0
      : it.cgst !== undefined
        ? Number(it.cgst) || 0
        : Math.round((gst / 2) * 100) / 100;
    const sgst = isInterstate
      ? 0
      : it.sgst !== undefined
        ? Number(it.sgst) || 0
        : Math.round((gst - cgst) * 100) / 100;
    const igst = isInterstate ? (it.igst !== undefined ? Number(it.igst) || 0 : gst) : 0;

    if (!map.has(gstRate)) {
      map.set(gstRate, {
        gstRate,
        rateLabel: `${gstRate}%`,
        taxable: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        totalTax: 0,
      });
    }
    const row = map.get(gstRate);
    row.taxable = Math.round((row.taxable + taxable) * 100) / 100;
    row.cgst = Math.round((row.cgst + cgst) * 100) / 100;
    row.sgst = Math.round((row.sgst + sgst) * 100) / 100;
    row.igst = Math.round((row.igst + igst) * 100) / 100;
    row.totalTax = Math.round((row.totalTax + gst) * 100) / 100;
  });

  return Array.from(map.values()).sort((a, b) => a.gstRate - b.gstRate);
}

/**
 * Keyboard-wedge barcode lookup helper against product list.
 */
export function findProductByBarcodeOrPart(products = [], rawCode = '') {
  const code = rawCode.trim().toLowerCase();
  if (!code) return null;
  return (
    products.find(
      (p) =>
        (p.barcode && p.barcode.toLowerCase() === code) ||
        (p.partNumber && p.partNumber.toLowerCase() === code)
    ) || null
  );
}

export async function loadSales() {
  const { url } = getStoredBackendConfig();
  if (url) {
    const res = await callAppsScript(APPS_SCRIPT_ACTIONS.LIST_SALES);
    if (res.ok && Array.isArray(res.data) && res.data.length > 0) {
      const normalized = res.data.map((s) => ({
        id: String(s.id),
        invoiceNo: String(s.invoiceNo),
        date: String(s.date).slice(0, 10),
        customerId: String(s.customerId || 'CUST-WALKIN'),
        customerName: String(s.customerName || 'Walk-in Customer'),
        customerAddress: 'Tamil Nadu',
        placeOfSupply: s.isInterstate ? 'Inter-state (IGST)' : 'Tamil Nadu (33)',
        isInterstate: Boolean(s.isInterstate),
        taxableAmount: Number(s.subtotal) || 0,
        gstAmount: (Number(s.cgst) || 0) + (Number(s.sgst) || 0) + (Number(s.igst) || 0),
        roundOff: Number(s.roundOff) || 0,
        grandTotal: Number(s.grandTotal) || 0,
        amountInWords: numberToIndianWords(Number(s.grandTotal) || 0),
        paymentMethod: String(s.paymentMethod || 'Cash'),
        paymentStatus: String(s.status || 'Paid'),
        status: String(s.status || 'Paid'),
        syncStatus: 'Synced',
        items: (s.items || []).map((it) => ({
          id: it.productId || it.id,
          productId: it.productId,
          name: it.name,
          partNumber: it.partNumber,
          hsn: it.hsn,
          qty: Number(it.qty) || 1,
          unit: it.unit || 'Pcs',
          mrp: it.mrp ?? null,
          serialNumber: String(it.serialNumber || ''),
          rate: Number(it.unitPrice) || 0,
          discount: Number(it.discount) || 0,
          gstRate: Number(it.gstRate) || 18,
          total: Number(it.lineTotal) || 0,
        })),
      }));
      writeLocalSales(normalized);
      return { source: 'cloud', sales: normalized };
    }
  }
  return { source: 'local', sales: readLocalSales() };
}

export function getSavedSalesSync() {
  return readLocalSales();
}

export async function createSaleInvoice(payload, currentSales = []) {
  const clientUuid = generateUuid();
  const totals = calculateInvoiceTotals(payload.items || [], payload.isInterstate);
  const invoiceNo = allocateLocalInvoiceNumber();
  const paymentMethod = payload.paymentMethod || 'Cash';
  const status = paymentMethod === 'Credit' ? 'Credit' : 'Paid';

  const invoiceRecord = {
    id: clientUuid,
    invoiceNo,
    date: payload.date,
    customerId: payload.customerId,
    customerName: payload.customerName,
    customerAddress: payload.customerAddress || 'Tamil Nadu',
    customerPhone: payload.customerPhone || '',
    customerGstin: payload.customerGstin || '',
    placeOfSupply: payload.isInterstate
      ? 'Inter-state (IGST)'
      : `${BUSINESS_INFO.state} (${BUSINESS_INFO.stateCode})`,
    isInterstate: Boolean(payload.isInterstate),
    taxableAmount: totals.subtotal,
    gstAmount: totals.totalTax,
    cgst: totals.cgst,
    sgst: totals.sgst,
    igst: totals.igst,
    roundOff: totals.roundOff,
    grandTotal: totals.grandTotal,
    amountInWords: totals.amountInWords,
    paymentMethod,
    paymentStatus: status === 'Credit' ? 'Credit Due' : 'Paid',
    status,
    syncStatus: 'Local Saved',
    items: totals.computedItems.map((it) => ({
      ...it,
      productId: it.id,
      unitPrice: it.rate,
    })),
    createdAt: new Date().toISOString(),
  };

  // Single stock deduction, movement audit trail & customer balance update
  applySaleItemsStockDelta(invoiceRecord.items, -1);
  recordLocalStockMovements(
    invoiceRecord.items.map((it) => ({
      date: invoiceRecord.date,
      productId: it.productId,
      productName: it.name,
      partNumber: it.partNumber,
      type: 'SALE_OUT',
      qtyChange: -Number(it.qty),
      referenceId: invoiceRecord.invoiceNo,
      note: `Sales invoice (${invoiceRecord.customerName})`,
    }))
  );
  updateLocalCustomerBalanceDelta(
    invoiceRecord.customerId,
    paymentMethod === 'Credit' ? invoiceRecord.grandTotal : 0,
    invoiceRecord.grandTotal
  );

  let nextSales = [invoiceRecord, ...currentSales];
  writeLocalSales(nextSales);

  const syncOutcome = await executeWithOfflineSync({
    storeName: 'Sales',
    record: invoiceRecord,
    entityType: 'Sale',
    entityId: clientUuid,
    action: APPS_SCRIPT_ACTIONS.CREATE_SALE,
    clientRequestId: clientUuid,
    label: `Sale Invoice ${invoiceNo} (${invoiceRecord.customerName})`,
    payload: {
      id: clientUuid,
      date: invoiceRecord.date,
      customerId: invoiceRecord.customerId,
      customerName: invoiceRecord.customerName,
      isInterstate: invoiceRecord.isInterstate,
      paymentMethod: invoiceRecord.paymentMethod,
      items: invoiceRecord.items.map((it) => ({
        productId: it.productId,
        partNumber: it.partNumber,
        name: it.name,
        hsn: it.hsn,
        serialNumber: it.serialNumber || '',
        qty: it.qty,
        unitPrice: it.rate,
        discount: it.discount,
        gstRate: it.gstRate,
      })),
    },
  });

  if (syncOutcome.synced) {
    invoiceRecord.syncStatus = 'Synced';
    if (syncOutcome.data?.sale?.invoiceNo) {
      invoiceRecord.invoiceNo = syncOutcome.data.sale.invoiceNo;
      const seqMatch = String(invoiceRecord.invoiceNo).match(/(\d+)$/);
      if (seqMatch && typeof window !== 'undefined') {
        const nextCloudSeq = parseInt(seqMatch[1], 10) + 1;
        const curSeq = parseInt(window.localStorage.getItem(STORAGE_INVOICE_SEQ_KEY) || '1', 10) || 1;
        if (nextCloudSeq > curSeq) {
          window.localStorage.setItem(STORAGE_INVOICE_SEQ_KEY, String(nextCloudSeq));
        }
      }
    }
    nextSales = [invoiceRecord, ...currentSales];
    writeLocalSales(nextSales);
    return {
      invoice: invoiceRecord,
      sales: nextSales,
      nextInvoicePreview: getNextInvoiceNumberPreview(),
      cloudMessage: `Invoice ${invoiceRecord.invoiceNo} saved and synced to Google Sheets.`,
    };
  }

  if (syncOutcome.queued) {
    invoiceRecord.syncStatus = 'Sync Pending';
    nextSales = [invoiceRecord, ...currentSales];
    writeLocalSales(nextSales);
  }

  return {
    invoice: invoiceRecord,
    sales: nextSales,
    nextInvoicePreview: getNextInvoiceNumberPreview(),
    cloudMessage: syncOutcome.queued
      ? `Invoice ${invoiceNo} saved in IndexedDB & queued for sync (${syncOutcome.error}).`
      : `Invoice ${invoiceNo} saved locally & stock updated.`,
  };
}

export async function cancelSaleInvoice(saleId, reason, currentSales = []) {
  const target = currentSales.find((s) => s.id === saleId);
  if (!target || target.status === 'Cancelled') {
    return { sales: currentSales, message: 'Invoice already cancelled.' };
  }

  // Reversal stock, movement audit trail & customer balance entries
  applySaleItemsStockDelta(target.items || [], 1);
  recordLocalStockMovements(
    (target.items || []).map((it) => ({
      date: new Date().toISOString().slice(0, 10),
      productId: it.productId || it.id,
      productName: it.name,
      partNumber: it.partNumber,
      type: 'REVERSAL',
      qtyChange: Number(it.qty) || 0,
      referenceId: target.invoiceNo,
      note: reason || 'Cancelled sales invoice reversal',
    }))
  );
  if (target.paymentMethod === 'Credit') {
    updateLocalCustomerBalanceDelta(target.customerId, -target.grandTotal, -target.grandTotal);
  }

  const nextSales = currentSales.map((s) =>
    s.id === saleId
      ? { ...s, status: 'Cancelled', paymentStatus: 'Cancelled' }
      : s
  );
  writeLocalSales(nextSales);

  const cancelledRecord = nextSales.find((s) => s.id === saleId);
  const syncOutcome = await executeWithOfflineSync({
    storeName: 'Sales',
    record: cancelledRecord,
    entityType: 'SaleCancel',
    entityId: saleId,
    action: APPS_SCRIPT_ACTIONS.CANCEL_SALE,
    label: `Cancel Invoice ${target.invoiceNo}`,
    payload: {
      id: saleId,
      reason: reason || 'Cancelled from counter',
    },
  });

  const message = syncOutcome.synced
    ? `Invoice ${target.invoiceNo} cancelled in Google Sheets with stock reversal.`
    : syncOutcome.queued
      ? `Invoice ${target.invoiceNo} cancelled offline & queued for sync.`
      : `Invoice ${target.invoiceNo} cancelled and stock reversed locally.`;

  return { sales: nextSales, message };
}

export function buildWhatsAppInvoiceUrl(invoice, customerPhone = '') {
  if (!invoice) return 'https://wa.me/';
  const cleanPhone = String(customerPhone || invoice.customerPhone || '').replace(/\D/g, '');
  const phoneWithCode =
    cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone.length > 10 ? cleanPhone : '';

  const lines = [
    `*${BUSINESS_INFO.name}*`,
    `GSTIN: ${BUSINESS_INFO.gstin}`,
    `Invoice: *${invoice.invoiceNo}* | Date: ${invoice.date}`,
    `Customer: ${invoice.customerName}`,
    '',
    ...(invoice.items || []).map(
      (it, idx) =>
        `${idx + 1}. ${it.name}${it.serialNumber ? ` [Battery ID: ${it.serialNumber}]` : ''} (${it.qty} x ${formatCurrency(it.rate)}) = ${formatCurrency(it.total)}`
    ),
    '',
    `Subtotal: ${formatCurrency(invoice.taxableAmount)}`,
    `GST: ${formatCurrency(invoice.gstAmount)}`,
    `*Grand Total: ${formatCurrency(invoice.grandTotal)}*`,
    `Status: ${invoice.paymentStatus} (${invoice.paymentMethod})`,
    `Thank you! Ph: ${BUSINESS_INFO.phone}`,
  ];

  const text = encodeURIComponent(lines.join('\n'));
  return phoneWithCode ? `https://wa.me/${phoneWithCode}?text=${text}` : `https://wa.me/?text=${text}`;
}
