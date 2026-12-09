import { APPS_SCRIPT_ACTIONS, callAppsScript, getStoredBackendConfig } from './api';
import { getSavedSalesSync } from './billingService';
import { updateLocalCustomerBalanceDelta } from './customerService';
import { getSavedPurchasesSync, updateLocalSupplierBalanceDelta } from './purchaseService';
import { executeWithOfflineSync } from './syncService';

const STORAGE_PAYMENTS_KEY = 'maghi_payments_v1';
const STORAGE_EXPENSES_KEY = 'maghi_expenses_v1';
const CLEAN_ACCOUNTS_FLAG = 'maghi_clean_accounts_v2';

function readJson(key, fallback = []) {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      window.localStorage.setItem(key, JSON.stringify(fallback));
      return fallback;
    }
    const parsed = JSON.parse(raw);
    let list = Array.isArray(parsed) ? parsed : fallback;
    if (window.localStorage.getItem(CLEAN_ACCOUNTS_FLAG) !== '1') {
      const cleanPayments = (arr) =>
        arr.filter(
          (p) =>
            p &&
            !String(p.referenceNo || '').includes('RCPT-DEMO-101') &&
            !(
              (p.id === 'PAY-001' || p.id === 'PAY-002' || p.id === 'PAY-003') &&
              (p.referenceNo === 'UPI-4336109821' || p.referenceNo === 'NEFT-88291044')
            )
        );
      const cleanExpenses = (arr) =>
        arr.filter(
          (e) =>
            e &&
            !String(e.description || '').includes('[DEMO]') &&
            !(e.id === 'EXP-001' || e.id === 'EXP-002' || e.id === 'EXP-003')
        );

      const rawPay = window.localStorage.getItem(STORAGE_PAYMENTS_KEY);
      if (rawPay) {
        const payArr = JSON.parse(rawPay);
        if (Array.isArray(payArr)) {
          window.localStorage.setItem(STORAGE_PAYMENTS_KEY, JSON.stringify(cleanPayments(payArr)));
        }
      }
      const rawExp = window.localStorage.getItem(STORAGE_EXPENSES_KEY);
      if (rawExp) {
        const expArr = JSON.parse(rawExp);
        if (Array.isArray(expArr)) {
          window.localStorage.setItem(STORAGE_EXPENSES_KEY, JSON.stringify(cleanExpenses(expArr)));
        }
      }
      window.localStorage.setItem(CLEAN_ACCOUNTS_FLAG, '1');
      list = key === STORAGE_PAYMENTS_KEY ? cleanPayments(list) : cleanExpenses(list);
    }
    return list;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota issues
  }
}

export async function loadPayments() {
  const { url } = getStoredBackendConfig();
  if (url) {
    const res = await callAppsScript(APPS_SCRIPT_ACTIONS.LIST_PAYMENTS);
    if (res.ok && Array.isArray(res.data) && res.data.length > 0) {
      const normalized = res.data.map((p) => ({
        id: String(p.id),
        date: String(p.date || '').slice(0, 10),
        partyId: String(p.partyId || ''),
        partyName: String(p.partyName || ''),
        partyType: p.partyType === 'SUPPLIER' ? 'Supplier Payment' : 'Customer Receipt',
        method: String(p.method || 'Cash'),
        referenceNo: String(p.referenceNo || '—'),
        amount: Number(p.amount) || 0,
      }));
      writeJson(STORAGE_PAYMENTS_KEY, normalized);
      return { source: 'cloud', payments: normalized };
    }
  }
  return { source: 'local', payments: readJson(STORAGE_PAYMENTS_KEY, []) };
}

export async function recordPaymentEntry(payload, currentPayments = []) {
  const amount = Math.max(0, Number(payload.amount) || 0);
  if (amount <= 0) {
    throw new Error('Payment amount must be greater than 0.');
  }

  const partyType = payload.partyType === 'SUPPLIER' ? 'SUPPLIER' : 'CUSTOMER';
  const record = {
    id: `PAY-${Date.now()}`,
    date: payload.date || new Date().toISOString().slice(0, 10),
    partyId: payload.partyId,
    partyName: payload.partyName,
    partyType: partyType === 'SUPPLIER' ? 'Supplier Payment' : 'Customer Receipt',
    method: payload.method || 'Cash',
    referenceNo: payload.referenceNo?.trim() || `REF-${Date.now().toString().slice(-6)}`,
    amount,
  };

  const nextPayments = [record, ...currentPayments];
  writeJson(STORAGE_PAYMENTS_KEY, nextPayments);

  if (partyType === 'CUSTOMER') {
    updateLocalCustomerBalanceDelta(payload.partyId, -amount, 0);
  } else {
    updateLocalSupplierBalanceDelta(payload.partyId, -amount);
  }

  const syncOutcome = await executeWithOfflineSync({
    storeName: 'Payments',
    record,
    entityType: 'Payment',
    entityId: record.id,
    action: APPS_SCRIPT_ACTIONS.RECORD_PAYMENT,
    label: `${record.partyType}: ${record.partyName}`,
    payload: {
      id: record.id,
      partyType,
      partyId: record.partyId,
      partyName: record.partyName,
      method: record.method,
      referenceNo: record.referenceNo,
      amount,
      date: record.date,
    },
  });

  const cloudMessage = syncOutcome.synced
    ? 'Payment synced to Google Sheets and balance updated.'
    : syncOutcome.queued
      ? 'Payment saved offline in IndexedDB & queued for sync.'
      : 'Payment recorded locally and balance updated.';

  return { payment: record, payments: nextPayments, cloudMessage };
}

export async function loadExpenses() {
  const { url } = getStoredBackendConfig();
  if (url) {
    const res = await callAppsScript(APPS_SCRIPT_ACTIONS.LIST_EXPENSES);
    if (res.ok && Array.isArray(res.data) && res.data.length > 0) {
      const normalized = res.data.map((e) => ({
        id: String(e.id),
        date: String(e.date || '').slice(0, 10),
        category: String(e.category || ''),
        description: String(e.description || ''),
        amount: Number(e.amount) || 0,
        method: String(e.paymentMethod || 'Cash'),
      }));
      writeJson(STORAGE_EXPENSES_KEY, normalized);
      return { source: 'cloud', expenses: normalized };
    }
  }
  return { source: 'local', expenses: readJson(STORAGE_EXPENSES_KEY, []) };
}

export async function createExpenseEntry(payload, currentExpenses = []) {
  const amount = Math.max(0, Number(payload.amount) || 0);
  if (amount <= 0) {
    throw new Error('Expense amount must be greater than 0.');
  }

  const record = {
    id: `EXP-${Date.now()}`,
    date: payload.date || new Date().toISOString().slice(0, 10),
    category: payload.category,
    description: payload.description.trim(),
    amount,
    method: payload.method || 'Cash',
  };

  const nextExpenses = [record, ...currentExpenses];
  writeJson(STORAGE_EXPENSES_KEY, nextExpenses);

  const syncOutcome = await executeWithOfflineSync({
    storeName: 'Expenses',
    record,
    entityType: 'Expense',
    entityId: record.id,
    action: APPS_SCRIPT_ACTIONS.CREATE_EXPENSE,
    label: `Expense: ${record.category}`,
    payload: {
      id: record.id,
      category: record.category,
      description: record.description,
      amount: record.amount,
      date: record.date,
      paymentMethod: record.method,
    },
  });

  const cloudMessage = syncOutcome.synced
    ? 'Expense synced to Google Sheets.'
    : syncOutcome.queued
      ? 'Expense saved offline in IndexedDB & queued for sync.'
      : 'Expense saved locally.';

  return { expense: record, expenses: nextExpenses, cloudMessage };
}

export function buildCustomerLedger(customerId) {
  const sales = getSavedSalesSync().filter(
    (s) => s.customerId === customerId && s.status !== 'Cancelled'
  );
  const payments = readJson(STORAGE_PAYMENTS_KEY, []).filter(
    (p) => p.partyType === 'Customer Receipt' && (p.partyId === customerId || p.partyName === customerId)
  );

  const entries = [
    ...sales.map((s) => ({
      id: `LED-S-${s.id}`,
      date: s.date,
      type: s.paymentMethod === 'Credit' ? 'Credit Sale' : `Sale (${s.paymentMethod})`,
      reference: s.invoiceNo,
      debit: s.paymentMethod === 'Credit' ? s.grandTotal : 0,
      credit: s.paymentMethod === 'Credit' ? 0 : s.grandTotal,
      amount: s.grandTotal,
    })),
    ...payments.map((p) => ({
      id: `LED-P-${p.id}`,
      date: p.date,
      type: `Payment Received (${p.method})`,
      reference: p.referenceNo,
      debit: 0,
      credit: p.amount,
      amount: p.amount,
    })),
  ].sort((a, b) => String(b.date).localeCompare(String(a.date)));

  return { salesCount: sales.length, paymentsCount: payments.length, entries };
}

export function buildSupplierLedger(supplier) {
  const purchases = getSavedPurchasesSync().filter(
    (p) => p.supplierId === supplier.id || p.supplierName === supplier.name
  );
  const payments = readJson(STORAGE_PAYMENTS_KEY, []).filter(
    (p) =>
      p.partyType === 'Supplier Payment' &&
      (p.partyId === supplier.id || p.partyName === supplier.name)
  );

  const entries = [
    ...purchases.map((p) => ({
      id: `LED-PUR-${p.id}`,
      date: p.invoiceDate,
      type: p.stockImported ? 'Purchase Bill' : 'Historical Bill',
      reference: p.invoiceNo,
      debit: p.totalAmount,
      credit: 0,
      amount: p.totalAmount,
    })),
    ...payments.map((p) => ({
      id: `LED-PAY-${p.id}`,
      date: p.date,
      type: `Supplier Payout (${p.method})`,
      reference: p.referenceNo,
      debit: 0,
      credit: p.amount,
      amount: p.amount,
    })),
  ].sort((a, b) => String(b.date).localeCompare(String(a.date)));

  return { purchasesCount: purchases.length, paymentsCount: payments.length, entries };
}
