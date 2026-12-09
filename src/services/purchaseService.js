import { HISTORICAL_PURCHASE_BILLS, INITIAL_SUPPLIERS } from '../utils/constants';
import { APPS_SCRIPT_ACTIONS, callAppsScript, getStoredBackendConfig } from './api';
import {
  applyPurchaseItemsToLocalProducts,
  applyReturnStockDeltaToLocalProducts,
} from './productService';
import { recordLocalStockMovements } from './stockService';
import { executeWithOfflineSync } from './syncService';

const STORAGE_SUPPLIERS_KEY = 'maghi_suppliers_v1';
const STORAGE_PURCHASES_KEY = 'maghi_purchases_v1';
const STORAGE_RETURNS_KEY = 'maghi_purchase_returns_v1';
const CLEAN_PURCHASES_FLAG = 'maghi_clean_purchases_v3';

function migrateSuppliersAndPurchasesIfNeeded() {
  if (typeof window === 'undefined') return;
  if (window.localStorage.getItem(CLEAN_PURCHASES_FLAG) === '1') return;

  try {
    const rawSup = window.localStorage.getItem(STORAGE_SUPPLIERS_KEY);
    if (rawSup) {
      const supList = JSON.parse(rawSup);
      if (Array.isArray(supList)) {
        const verifiedMap = new Map(INITIAL_SUPPLIERS.map((s) => [s.id, s]));
        const nextSup = supList.map((s) => {
          const verified = verifiedMap.get(s.id);
          return verified
            ? { ...verified, outstandingBalance: Number(s.outstandingBalance) || 0 }
            : s;
        });
        const existingSupIds = new Set(nextSup.map((s) => s.id));
        INITIAL_SUPPLIERS.forEach((sup) => {
          if (!existingSupIds.has(sup.id)) {
            nextSup.push(sup);
          }
        });
        window.localStorage.setItem(STORAGE_SUPPLIERS_KEY, JSON.stringify(nextSup));
      }
    }

    const rawPur = window.localStorage.getItem(STORAGE_PURCHASES_KEY);
    if (rawPur) {
      const purList = JSON.parse(rawPur);
      if (Array.isArray(purList)) {
        const verifiedPurMap = new Map(HISTORICAL_PURCHASE_BILLS.map((p) => [p.id, p]));
        const nextPur = purList.map((p) => verifiedPurMap.get(p.id) || p);
        const existingPurIds = new Set(nextPur.map((p) => p.id));
        HISTORICAL_PURCHASE_BILLS.forEach((bill) => {
          if (!existingPurIds.has(bill.id)) {
            nextPur.push(bill);
          }
        });
        window.localStorage.setItem(STORAGE_PURCHASES_KEY, JSON.stringify(nextPur));
      }
    }
    window.localStorage.setItem(CLEAN_PURCHASES_FLAG, '1');
  } catch {
    // Ignore storage migration errors
  }
}

function readJson(key, fallback) {
  if (typeof window === 'undefined') return fallback;
  migrateSuppliersAndPurchasesIfNeeded();
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      window.localStorage.setItem(key, JSON.stringify(fallback));
      return fallback;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore restricted storage quota errors
  }
}

export function calculatePurchaseTotals(items = [], freightCharges = 0) {
  const computedItems = items.map((it) => {
    const qty = Math.max(0, Number(it.qty) || 0);
    const rate = Math.max(0, Number(it.purchaseRate) || 0);
    const gstRate = Number(it.gstRate) || 0;
    const base = qty * rate;
    const tax = (base * gstRate) / 100;
    return {
      ...it,
      qty,
      purchaseRate: rate,
      gstRate,
      base,
      tax,
      lineTotal: Math.round((base + tax) * 100) / 100,
    };
  });

  const subtotal = computedItems.reduce((s, it) => s + it.base, 0);
  const taxTotal = computedItems.reduce((s, it) => s + it.tax, 0);
  const freight = Math.max(0, Number(freightCharges) || 0);
  const grandTotal = Math.round((subtotal + taxTotal + freight) * 100) / 100;

  return {
    computedItems,
    subtotal,
    taxTotal,
    freight,
    grandTotal,
  };
}

export async function loadSuppliers() {
  const { url } = getStoredBackendConfig();
  if (url) {
    const res = await callAppsScript(APPS_SCRIPT_ACTIONS.LIST_SUPPLIERS);
    if (res.ok && Array.isArray(res.data) && res.data.length > 0) {
      const normalized = res.data.map((s) => ({
        id: String(s.id),
        name: String(s.companyName || s.name || ''),
        category: String(s.category || 'Spare Parts & Batteries'),
        gstin: String(s.gstin || '—'),
        phone: String(s.contact || s.phone || '—'),
        address: String(s.address || 'Tamil Nadu'),
        historicalInvoiceTotal: Number(s.historicalInvoiceTotal) || 0,
        outstandingBalance: Number(s.openingBalance ?? s.outstandingBalance) || 0,
        status: String(s.status || 'Active'),
      }));
      writeJson(STORAGE_SUPPLIERS_KEY, normalized);
      return { source: 'cloud', suppliers: normalized };
    }
  }
  return { source: 'local', suppliers: readJson(STORAGE_SUPPLIERS_KEY, INITIAL_SUPPLIERS) };
}

export async function saveSupplier(supplierData, currentList = []) {
  const isEdit = currentList.some((s) => s.id === supplierData.id);
  const nextId = supplierData.id || `SUP-${Date.now()}`;
  const saved = {
    ...supplierData,
    id: nextId,
    historicalInvoiceTotal: Number(supplierData.historicalInvoiceTotal) || 0,
    outstandingBalance: Number(supplierData.outstandingBalance) || 0,
    status: supplierData.status || 'Active',
  };

  const nextList = isEdit
    ? currentList.map((s) => (s.id === nextId ? saved : s))
    : [saved, ...currentList];

  writeJson(STORAGE_SUPPLIERS_KEY, nextList);

  const syncOutcome = await executeWithOfflineSync({
    storeName: 'Suppliers',
    record: saved,
    entityType: 'Supplier',
    entityId: saved.id,
    action: APPS_SCRIPT_ACTIONS.UPSERT_SUPPLIER,
    label: `Supplier ${saved.name}`,
    payload: {
      id: saved.id,
      companyName: saved.name,
      contact: saved.phone,
      gstin: saved.gstin,
      address: saved.address,
      openingBalance: saved.outstandingBalance,
      status: saved.status,
    },
  });

  const cloudMessage = syncOutcome.synced
    ? 'Saved and synced to Google Sheets.'
    : syncOutcome.queued
      ? `Saved offline & queued for sync (${syncOutcome.error}).`
      : 'Saved locally (Google Sheets not connected).';

  return { supplier: saved, suppliers: nextList, cloudMessage };
}

export async function loadPurchases() {
  const { url } = getStoredBackendConfig();
  if (url) {
    const res = await callAppsScript(APPS_SCRIPT_ACTIONS.LIST_PURCHASES);
    if (res.ok && Array.isArray(res.data) && res.data.length > 0) {
      const normalized = res.data.map((p) => ({
        id: String(p.id),
        invoiceNo: String(p.invoiceRef || p.invoiceNo || ''),
        supplierId: String(p.supplierId || ''),
        supplierName: String(p.supplierName || ''),
        invoiceDate: String(p.date || p.invoiceDate || ''),
        freightCharges: Number(p.freightCharges) || 0,
        taxTotal: Number(p.taxTotal) || 0,
        itemCount: Array.isArray(p.items) ? p.items.length : Number(p.itemCount) || 0,
        items: Array.isArray(p.items) ? p.items : [],
        totalAmount: Number(p.grandTotal ?? p.totalAmount) || 0,
        paymentStatus: String(p.status || 'Recorded'),
        stockImported: !p.isHistorical,
        isHistorical: Boolean(p.isHistorical),
      }));
      writeJson(STORAGE_PURCHASES_KEY, normalized);
      return { source: 'cloud', purchases: normalized };
    }
  }
  return {
    source: 'local',
    purchases: readJson(STORAGE_PURCHASES_KEY, HISTORICAL_PURCHASE_BILLS),
  };
}

export function loadPurchaseReturns() {
  return readJson(STORAGE_RETURNS_KEY, []);
}

export async function createPurchaseEntry(payload, currentPurchases = []) {
  const purchaseId = `PUR-${Date.now()}`;
  const totals = calculatePurchaseTotals(payload.items || [], payload.freightCharges || 0);
  const isHistorical = Boolean(payload.isHistorical);
  const finalAmount =
    payload.manualTotalAmount && totals.computedItems.length === 0
      ? Number(payload.manualTotalAmount)
      : totals.grandTotal;

  const newRecord = {
    id: purchaseId,
    invoiceNo: payload.invoiceNo.trim(),
    supplierId: payload.supplierId,
    supplierName: payload.supplierName,
    invoiceDate: payload.invoiceDate,
    freightCharges: totals.freight,
    taxTotal: totals.taxTotal,
    itemCount: totals.computedItems.length || Number(payload.itemCount) || 1,
    items: totals.computedItems,
    totalAmount: finalAmount,
    paymentStatus: isHistorical ? 'Historical Import' : 'Recorded',
    stockImported: !isHistorical,
    isHistorical,
  };

  const nextList = [newRecord, ...currentPurchases];
  writeJson(STORAGE_PURCHASES_KEY, nextList);

  if (!isHistorical && totals.computedItems.length > 0) {
    applyPurchaseItemsToLocalProducts(totals.computedItems);
    recordLocalStockMovements(
      totals.computedItems.map((it) => ({
        date: newRecord.invoiceDate,
        productId: it.productId,
        productName: it.name,
        partNumber: it.partNumber,
        type: 'PURCHASE_IN',
        qtyChange: Number(it.qty) || 0,
        referenceId: newRecord.invoiceNo,
        note: `Purchase inward (${newRecord.supplierName})`,
      }))
    );
  }

  const syncOutcome = await executeWithOfflineSync({
    storeName: 'Purchases',
    record: newRecord,
    entityType: 'Purchase',
    entityId: newRecord.id,
    action: APPS_SCRIPT_ACTIONS.CREATE_PURCHASE,
    label: `Purchase ${newRecord.invoiceNo} (${newRecord.supplierName})`,
    payload: {
      id: newRecord.id,
      invoiceRef: newRecord.invoiceNo,
      supplierId: newRecord.supplierId,
      supplierName: newRecord.supplierName,
      date: newRecord.invoiceDate,
      freightCharges: newRecord.freightCharges,
      taxTotal: newRecord.taxTotal,
      grandTotal: newRecord.totalAmount,
      isHistorical,
      items: totals.computedItems,
    },
  });

  const cloudMessage = syncOutcome.synced
    ? isHistorical
      ? 'Historical purchase synced to Google Sheets (stock unchanged).'
      : 'Purchase bill synced to Google Sheets and stock updated.'
    : syncOutcome.queued
      ? `Purchase bill saved in IndexedDB & queued for sync.`
      : isHistorical
        ? 'Saved locally as historical reference (stock unchanged).'
        : 'Saved locally and product stock increased.';

  return { purchase: newRecord, purchases: nextList, cloudMessage };
}

export async function createPurchaseReturnEntry(payload, currentReturns = []) {
  const returnId = `RET-${Date.now()}`;
  const qty = Math.max(1, Number(payload.qty) || 1);
  const amount = Math.max(0, Number(payload.amount) || 0);

  const returnRecord = {
    id: returnId,
    date: payload.date,
    supplierName: payload.supplierName,
    referenceInvoiceNo: payload.referenceInvoiceNo || '—',
    productId: payload.productId,
    productName: payload.productName,
    partNumber: payload.partNumber,
    qty,
    amount,
    reason: payload.reason.trim(),
  };

  const nextReturns = [returnRecord, ...currentReturns];
  writeJson(STORAGE_RETURNS_KEY, nextReturns);
  applyReturnStockDeltaToLocalProducts(payload.productId, -qty);
  recordLocalStockMovements([
    {
      date: payload.date,
      productId: payload.productId,
      productName: payload.productName,
      partNumber: payload.partNumber,
      type: 'RETURN',
      qtyChange: -qty,
      referenceId: returnRecord.referenceInvoiceNo,
      note: `Purchase return: ${payload.reason.trim()}`,
    },
  ]);

  const syncOutcome = await executeWithOfflineSync({
    storeName: 'Returns',
    record: returnRecord,
    entityType: 'PurchaseReturn',
    entityId: returnId,
    action: APPS_SCRIPT_ACTIONS.RETURN_PURCHASE,
    label: `Return ${returnRecord.productName} (-${qty})`,
    payload: {
      id: returnId,
      referenceInvoiceId: payload.referenceInvoiceId || '',
      productId: payload.productId,
      qty,
      amount,
      date: payload.date,
      reason: payload.reason,
    },
  });

  const cloudMessage = syncOutcome.synced
    ? 'Purchase return synced to Google Sheets and stock reduced.'
    : syncOutcome.queued
      ? 'Purchase return saved offline & queued for sync.'
      : 'Purchase return saved locally and stock reduced.';

  return { returnRecord, returns: nextReturns, cloudMessage };
}

export function updateLocalSupplierBalanceDelta(supplierId, amountDelta) {
  if (!supplierId) return;
  const current = readJson(STORAGE_SUPPLIERS_KEY, INITIAL_SUPPLIERS);
  const next = current.map((s) =>
    s.id === supplierId
      ? {
          ...s,
          outstandingBalance: Math.max(
            0,
            (Number(s.outstandingBalance) || 0) + Number(amountDelta)
          ),
        }
      : s
  );
  writeJson(STORAGE_SUPPLIERS_KEY, next);
}

export function getSavedPurchasesSync() {
  return readJson(STORAGE_PURCHASES_KEY, HISTORICAL_PURCHASE_BILLS);
}
