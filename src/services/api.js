/**
 * Google Apps Script Web App API Client (Phase 2).
 *
 * Reads the Web App URL from VITE_APPS_SCRIPT_URL or browser localStorage
 * (configured via Settings > Google Apps Script Backend Connection).
 * Never hardcode API tokens or spreadsheet IDs in source code.
 */

const STORAGE_URL_KEY = 'maghi_apps_script_url';
const STORAGE_TOKEN_KEY = 'maghi_apps_script_token';

export const APPS_SCRIPT_ACTIONS = {
  PING: 'system.ping',
  INIT_DATABASE: 'system.initDatabase',
  GET_SETTINGS: 'settings.get',
  UPDATE_SETTINGS: 'settings.update',
  LIST_PRODUCTS: 'products.list',
  UPSERT_PRODUCT: 'products.upsert',
  BATCH_IMPORT_PRODUCTS: 'products.batchImport',
  DELETE_PRODUCT: 'products.delete',
  LIST_CATEGORIES: 'categories.list',
  LIST_SUPPLIERS: 'suppliers.list',
  UPSERT_SUPPLIER: 'suppliers.upsert',
  LIST_PURCHASES: 'purchases.list',
  CREATE_PURCHASE: 'purchases.create',
  RETURN_PURCHASE: 'purchases.return',
  LIST_SALES: 'sales.list',
  CREATE_SALE: 'sales.create',
  CANCEL_SALE: 'sales.cancel',
  LIST_STOCK: 'stock.list',
  LIST_STOCK_MOVEMENTS: 'stock.movements',
  ADJUST_STOCK: 'stock.adjust',
  LIST_CUSTOMERS: 'customers.list',
  UPSERT_CUSTOMER: 'customers.upsert',
  LIST_PAYMENTS: 'payments.list',
  RECORD_PAYMENT: 'payments.record',
  LIST_EXPENSES: 'expenses.list',
  CREATE_EXPENSE: 'expenses.create',
  DASHBOARD_SUMMARY: 'reports.dashboard',
  ANALYTICS_SUMMARY: 'reports.summary',
  SYNC_BATCH: 'sync.batch',
};

export const API_CONFIG = {
  timeoutMs: 15000,
};

export function getStoredBackendConfig() {
  const envUrl = import.meta?.env?.VITE_APPS_SCRIPT_URL || '';
  if (typeof window === 'undefined') {
    return { url: envUrl, token: '' };
  }
  const savedUrl = window.localStorage.getItem(STORAGE_URL_KEY) || '';
  const savedToken = window.localStorage.getItem(STORAGE_TOKEN_KEY) || '';
  return {
    url: savedUrl || envUrl,
    token: savedToken,
  };
}

export function saveStoredBackendConfig(url, token = '') {
  if (typeof window === 'undefined') return;
  const cleanUrl = (url || '').trim();
  const cleanToken = (token || '').trim();

  if (cleanUrl) {
    window.localStorage.setItem(STORAGE_URL_KEY, cleanUrl);
  } else {
    window.localStorage.removeItem(STORAGE_URL_KEY);
  }

  if (cleanToken) {
    window.localStorage.setItem(STORAGE_TOKEN_KEY, cleanToken);
  } else {
    window.localStorage.removeItem(STORAGE_TOKEN_KEY);
  }
}

export async function callAppsScript(action, payload = {}, options = {}) {
  const stored = getStoredBackendConfig();
  const targetUrl = (options.overrideUrl ?? stored.url ?? '').trim();
  const token = (options.overrideToken ?? stored.token ?? '').trim();

  if (!targetUrl) {
    return {
      ok: false,
      status: 'unconfigured',
      action,
      data: null,
      error: 'Google Apps Script Web App URL is not configured yet.',
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(
    () => controller.abort(),
    options.timeoutMs || API_CONFIG.timeoutMs
  );

  try {
    const response = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        action,
        token: token || undefined,
        payload,
        clientRequestId: options.clientRequestId || null,
        timestamp: new Date().toISOString(),
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        ok: false,
        status: 'http_error',
        action,
        data: null,
        error: `Apps Script HTTP ${response.status}`,
      };
    }

    const result = await response.json();
    return {
      ok: Boolean(result?.ok),
      status: result?.ok ? 'success' : 'api_error',
      action,
      data: result?.data ?? null,
      error: result?.error ?? null,
    };
  } catch (err) {
    return {
      ok: false,
      status: err.name === 'AbortError' ? 'timeout' : 'network_error',
      action,
      data: null,
      error: err.message || 'Network request failed',
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function pingBackend(options = {}) {
  return callAppsScript(APPS_SCRIPT_ACTIONS.PING, {}, options);
}

export async function initializeCloudDatabase(options = {}) {
  return callAppsScript(APPS_SCRIPT_ACTIONS.INIT_DATABASE, {}, options);
}
