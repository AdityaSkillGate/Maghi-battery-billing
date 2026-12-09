import { getDb, initLocalDatabase, putStoreRecords } from './database';

/**
 * Backup, Restore & Counter Security Utilities (Phase 10).
 *
 * Security Rule: Credentials (`maghi_apps_script_token`) are NEVER exported inside
 * downloadable backup JSON files.
 */

const BACKUP_VERSION = 1;
const PIN_HASH_KEY = 'maghi_operator_pin_hash_v1';

const BACKUP_ARRAY_KEYS = [
  { storageKey: 'maghi_products_catalogue_v1', storeName: 'Products', section: 'products' },
  { storageKey: 'maghi_suppliers_v1', storeName: 'Suppliers', section: 'suppliers' },
  { storageKey: 'maghi_customers_v1', storeName: 'Customers', section: 'customers' },
  { storageKey: 'maghi_purchases_v1', storeName: 'Purchases', section: 'purchases' },
  { storageKey: 'maghi_purchase_returns_v1', storeName: 'Returns', section: 'returns' },
  { storageKey: 'maghi_sales_invoices_v1', storeName: 'Sales', section: 'sales' },
  { storageKey: 'maghi_stock_movements_v1', storeName: 'Stock_Movements', section: 'stockMovements' },
  { storageKey: 'maghi_payments_v1', storeName: 'Payments', section: 'payments' },
  { storageKey: 'maghi_expenses_v1', storeName: 'Expenses', section: 'expenses' },
];

function safeReadArray(key) {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function createBackupSnapshot() {
  const data = {};
  const counts = {};

  BACKUP_ARRAY_KEYS.forEach(({ storageKey, section }) => {
    const arr = safeReadArray(storageKey);
    data[section] = arr;
    counts[section] = arr.length;
  });

  const nextInvoiceSeq =
    typeof window !== 'undefined'
      ? parseInt(window.localStorage.getItem('maghi_next_invoice_seq_v1') || '1', 10) || 1
      : 1;

  return {
    appName: 'MAGHI SPARES AND BATTERIES',
    gstin: '33GEVPS0492K1ZO',
    backupVersion: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    nextInvoiceSeq,
    counts,
    data,
  };
}

export function downloadBackupJson() {
  const snapshot = createBackupSnapshot();
  const stamp = new Date().toISOString().slice(0, 10);
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
    type: 'application/json;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `maghi-spares-backup-${stamp}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return snapshot;
}

export function validateBackupPayload(parsed) {
  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, error: 'Backup file is not a valid JSON object.' };
  }
  if (!parsed.data || typeof parsed.data !== 'object') {
    return { valid: false, error: 'Backup JSON is missing the "data" section.' };
  }
  const hasKnownSection = BACKUP_ARRAY_KEYS.some(({ section }) =>
    Array.isArray(parsed.data[section])
  );
  if (!hasKnownSection) {
    return { valid: false, error: 'No recognizable shop tables found in backup JSON.' };
  }
  return { valid: true };
}

export async function restoreBackupSnapshot(parsed) {
  const check = validateBackupPayload(parsed);
  if (!check.valid) {
    throw new Error(check.error);
  }

  await initLocalDatabase();
  const db = getDb();
  const restoredCounts = {};

  for (const { storageKey, storeName, section } of BACKUP_ARRAY_KEYS) {
    const incoming = parsed.data[section];
    if (!Array.isArray(incoming)) continue;

    if (typeof window !== 'undefined') {
      window.localStorage.setItem(storageKey, JSON.stringify(incoming));
    }

    if (db && db.table(storeName)) {
      await db.table(storeName).clear();
      if (incoming.length > 0) {
        const normalized = incoming
          .filter((item) => item && typeof item === 'object')
          .map((item, idx) => ({ ...item, id: String(item.id || `${storeName}-${idx}`) }));
        await putStoreRecords(storeName, normalized);
      }
    }

    restoredCounts[section] = incoming.length;
  }

  if (
    typeof window !== 'undefined' &&
    Number.isFinite(Number(parsed.nextInvoiceSeq)) &&
    Number(parsed.nextInvoiceSeq) >= 1
  ) {
    window.localStorage.setItem('maghi_next_invoice_seq_v1', String(parsed.nextInvoiceSeq));
  }

  return {
    restoredAt: new Date().toISOString(),
    restoredCounts,
  };
}

/**
 * Lightweight salted SHA-256 PIN digest for optional shop counter lock screen.
 */
async function digestPin(pin) {
  const clean = String(pin || '').trim();
  const salted = `MAGHI_33GEVPS0492K1ZO::${clean}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(salted);
    const hashBuf = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return salted;
}

export function isPinLockEnabled() {
  if (typeof window === 'undefined') return false;
  return Boolean(window.localStorage.getItem(PIN_HASH_KEY));
}

export async function setCounterPin(pin) {
  const clean = String(pin || '').trim();
  if (!/^\d{4,6}$/.test(clean)) {
    throw new Error('Counter PIN must be 4 to 6 digits.');
  }
  const digest = await digestPin(clean);
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(PIN_HASH_KEY, digest);
  }
  return true;
}

export function clearCounterPin() {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(PIN_HASH_KEY);
  }
}

export async function verifyCounterPin(pin) {
  if (typeof window === 'undefined') return true;
  const savedHash = window.localStorage.getItem(PIN_HASH_KEY);
  if (!savedHash) return true;
  const attempt = await digestPin(pin);
  return attempt === savedHash;
}
