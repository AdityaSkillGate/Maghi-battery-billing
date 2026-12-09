import { DEFAULT_CUSTOMERS } from '../utils/constants';
import { APPS_SCRIPT_ACTIONS, callAppsScript, getStoredBackendConfig } from './api';
import { executeWithOfflineSync } from './syncService';

const STORAGE_CUSTOMERS_KEY = 'maghi_customers_v1';
const CLEAN_CUSTOMERS_FLAG = 'maghi_clean_customers_v2';

function readLocalCustomers() {
  if (typeof window === 'undefined') return DEFAULT_CUSTOMERS;
  try {
    const raw = window.localStorage.getItem(STORAGE_CUSTOMERS_KEY);
    if (!raw) {
      window.localStorage.setItem(STORAGE_CUSTOMERS_KEY, JSON.stringify(DEFAULT_CUSTOMERS));
      window.localStorage.setItem(CLEAN_CUSTOMERS_FLAG, '1');
      return DEFAULT_CUSTOMERS;
    }
    const parsed = JSON.parse(raw);
    let list = Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_CUSTOMERS;
    if (window.localStorage.getItem(CLEAN_CUSTOMERS_FLAG) !== '1') {
      list = list.filter(
        (c) =>
          c &&
          !(c.id === 'CUST-001' && c.name === 'Murugan Auto Works') &&
          !(c.id === 'CUST-002' && c.name === 'Sankarankovil 3W Service Center')
      );
      if (list.length === 0) list = DEFAULT_CUSTOMERS;
      window.localStorage.setItem(STORAGE_CUSTOMERS_KEY, JSON.stringify(list));
      window.localStorage.setItem(CLEAN_CUSTOMERS_FLAG, '1');
    }
    return list;
  } catch {
    return DEFAULT_CUSTOMERS;
  }
}

function writeLocalCustomers(list) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_CUSTOMERS_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota issues
  }
}

export async function loadCustomers() {
  const { url } = getStoredBackendConfig();
  if (url) {
    const res = await callAppsScript(APPS_SCRIPT_ACTIONS.LIST_CUSTOMERS);
    if (res.ok && Array.isArray(res.data) && res.data.length > 0) {
      const normalized = res.data.map((c) => ({
        id: String(c.id),
        name: String(c.name || ''),
        phone: String(c.phone || '—'),
        gstin: String(c.gstin || '—'),
        address: String(c.address || '—'),
        state: c.stateCode ? `State (${c.stateCode})` : 'Tamil Nadu (33)',
        creditBalance: Number(c.creditBalance) || 0,
        totalPurchases: Number(c.totalPurchases) || 0,
      }));
      writeLocalCustomers(normalized);
      return { source: 'cloud', customers: normalized };
    }
  }
  return { source: 'local', customers: readLocalCustomers() };
}

export async function saveCustomer(customerData, currentList = []) {
  const isEdit = currentList.some((c) => c.id === customerData.id);
  const nextId = customerData.id || `CUST-${Date.now()}`;
  const saved = {
    ...customerData,
    id: nextId,
    creditBalance: Math.max(0, Number(customerData.creditBalance) || 0),
    totalPurchases: Number(customerData.totalPurchases) || 0,
    state: customerData.state || 'Tamil Nadu (33)',
  };

  const nextList = isEdit
    ? currentList.map((c) => (c.id === nextId ? saved : c))
    : [saved, ...currentList];

  writeLocalCustomers(nextList);

  const syncOutcome = await executeWithOfflineSync({
    storeName: 'Customers',
    record: saved,
    entityType: 'Customer',
    entityId: saved.id,
    action: APPS_SCRIPT_ACTIONS.UPSERT_CUSTOMER,
    label: `Customer ${saved.name}`,
    payload: {
      id: saved.id,
      name: saved.name,
      phone: saved.phone === '—' ? '' : saved.phone,
      gstin: saved.gstin === '—' ? '' : saved.gstin,
      address: saved.address,
      stateCode: '33',
      creditBalance: saved.creditBalance,
    },
  });

  const cloudMessage = syncOutcome.synced
    ? 'Saved and synced to Google Sheets.'
    : syncOutcome.queued
      ? 'Customer saved offline & queued for sync.'
      : 'Saved locally (Google Sheets not connected).';

  return { customer: saved, customers: nextList, cloudMessage };
}

export function updateLocalCustomerBalanceDelta(customerId, amountDelta, purchaseDelta = 0) {
  if (!customerId || customerId === 'CUST-WALKIN') return;
  const current = readLocalCustomers();
  const next = current.map((c) =>
    c.id === customerId
      ? {
          ...c,
          creditBalance: Math.max(0, (Number(c.creditBalance) || 0) + Number(amountDelta)),
          totalPurchases: Math.max(0, (Number(c.totalPurchases) || 0) + Number(purchaseDelta)),
        }
      : c
  );
  writeLocalCustomers(next);
}
