import Dexie from 'dexie';

/**
 * Offline IndexedDB Database Engine (Dexie.js — Phase 9).
 *
 * Mirrors all 17 Google Sheets tabs defined in plan.md plus an explicit retry queue
 * (`Sync_Queue`) for offline-first billing, purchases, payments, expenses, and inventory updates.
 *
 * Security Note: Sensitive shop/customer/invoice records live exclusively in structured IndexedDB
 * tables here — never in Service Worker CacheStorage.
 */

export const GOOGLE_SHEET_TABS = [
  'Shop_Settings',
  'Products',
  'Categories',
  'Suppliers',
  'Customers',
  'Purchases',
  'Purchase_Items',
  'Sales',
  'Sale_Items',
  'Stock',
  'Stock_Movements',
  'Payments',
  'Expenses',
  'Returns',
  'Users',
  'Sync_Log',
  'Audit_Log',
];

export const LOCAL_DB_STORES = [...GOOGLE_SHEET_TABS, 'Sync_Queue'];

export const DEXIE_SCHEMA_V1 = {
  Shop_Settings: '&key',
  Products: '&id, partNumber, name, category, hsn, supplierId',
  Categories: '&id, name',
  Suppliers: '&id, name, phone',
  Customers: '&id, name, phone, gstin',
  Purchases: '&id, invoiceNo, supplierId, invoiceDate, syncStatus',
  Purchase_Items: '&id, purchaseId, productId',
  Sales: '&id, invoiceNo, customerId, date, status, syncStatus',
  Sale_Items: '&id, saleId, productId',
  Stock: '&productId, updatedAt',
  Stock_Movements: '&id, productId, referenceId, type, createdAt, syncStatus',
  Payments: '&id, partyType, partyId, date, syncStatus',
  Expenses: '&id, category, date, syncStatus',
  Returns: '&id, returnType, referenceId, date, syncStatus',
  Users: '&id, username, role',
  Sync_Log: '++logId, entityType, entityId, status, syncedAt',
  Audit_Log: '++auditId, userId, action, timestamp',
  Sync_Queue: '++queueId, entityType, entityId, status, nextRetryAt, createdAt',
};

const STORAGE_TO_STORE_MAP = [
  { storageKey: 'maghi_products_catalogue_v1', storeName: 'Products', idField: 'id' },
  { storageKey: 'maghi_suppliers_v1', storeName: 'Suppliers', idField: 'id' },
  { storageKey: 'maghi_customers_v1', storeName: 'Customers', idField: 'id' },
  { storageKey: 'maghi_purchases_v1', storeName: 'Purchases', idField: 'id' },
  { storageKey: 'maghi_sales_invoices_v1', storeName: 'Sales', idField: 'id' },
  { storageKey: 'maghi_stock_movements_v1', storeName: 'Stock_Movements', idField: 'id' },
  { storageKey: 'maghi_payments_v1', storeName: 'Payments', idField: 'id' },
  { storageKey: 'maghi_expenses_v1', storeName: 'Expenses', idField: 'id' },
];

let dbInstance = null;
let initializedFlag = false;

export function getDb() {
  if (typeof indexedDB === 'undefined') return null;
  if (!dbInstance) {
    dbInstance = new Dexie('MaghiSparesOfflineDB');
    dbInstance.version(1).stores(DEXIE_SCHEMA_V1);
  }
  return dbInstance;
}

export function getDatabaseStatus() {
  const db = dbInstance;
  return {
    engine: 'Dexie.js (IndexedDB)',
    sheetTabsCount: GOOGLE_SHEET_TABS.length,
    storesCount: LOCAL_DB_STORES.length,
    initialized: Boolean(initializedFlag || db?.isOpen()),
  };
}

function safeReadLocalJson(storageKey) {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function putStoreRecords(storeName, records) {
  const db = getDb();
  if (!db || !db.table(storeName)) return false;
  const list = Array.isArray(records) ? records : [records];
  const valid = list.filter((item) => item && typeof item === 'object');
  if (valid.length === 0) return true;
  await db.table(storeName).bulkPut(valid);
  return true;
}

export async function readStoreRecords(storeName) {
  const db = getDb();
  if (!db || !db.table(storeName)) return [];
  return db.table(storeName).toArray();
}

export async function initLocalDatabase() {
  const db = getDb();
  if (!db) {
    return {
      ready: false,
      phase: 9,
      message: 'IndexedDB is unavailable in this environment.',
    };
  }

  try {
    if (!db.isOpen()) {
      await db.open();
    }
    initializedFlag = true;

    // Seed IndexedDB tables from localStorage snapshots where tables are empty
    await Promise.all(
      STORAGE_TO_STORE_MAP.map(async ({ storageKey, storeName, idField }) => {
        const table = db.table(storeName);
        const existingCount = await table.count();
        if (existingCount > 0) return;
        const rows = safeReadLocalJson(storageKey);
        const normalized = rows
          .filter((r) => r && r[idField])
          .map((r) => ({ ...r, [idField]: String(r[idField]) }));
        if (normalized.length > 0) {
          await table.bulkPut(normalized);
        }
      })
    );

    return {
      ready: true,
      phase: 9,
      storesCount: LOCAL_DB_STORES.length,
      message: 'Dexie IndexedDB initialized cleanly across 18 stores.',
    };
  } catch (err) {
    return {
      ready: false,
      phase: 9,
      message: err?.message || 'Failed to initialize IndexedDB.',
    };
  }
}

export async function saveLocalTransaction(storeName, record) {
  const db = getDb();
  if (!db || !record) {
    return {
      saved: false,
      phase: 9,
      storeName,
      clientUuid: record?.id || null,
      message: 'IndexedDB store unavailable.',
    };
  }

  try {
    if (!db.isOpen()) await db.open();
    const id = String(record.id || `LOCAL-${Date.now()}`);
    await db.table(storeName).put({ ...record, id });
    return {
      saved: true,
      phase: 9,
      storeName,
      clientUuid: id,
      message: `Saved ${id} to IndexedDB (${storeName}).`,
    };
  } catch (err) {
    return {
      saved: false,
      phase: 9,
      storeName,
      clientUuid: record?.id || null,
      message: err?.message || 'IndexedDB write failed.',
    };
  }
}

export async function enqueueSyncItem(item) {
  const db = getDb();
  if (!db) return null;
  if (!db.isOpen()) await db.open();
  const queueId = await db.Sync_Queue.add(item);
  return { ...item, queueId };
}

export async function getPendingSyncItems() {
  const db = getDb();
  if (!db) return [];
  if (!db.isOpen()) await db.open();
  const rows = await db.Sync_Queue.orderBy('createdAt').toArray();
  return rows.filter((item) => item.status === 'pending' || item.status === 'failed');
}

export async function getAllSyncQueueItems() {
  const db = getDb();
  if (!db) return [];
  if (!db.isOpen()) await db.open();
  return db.Sync_Queue.orderBy('createdAt').reverse().toArray();
}

export async function updateSyncQueueItem(queueId, patch) {
  const db = getDb();
  if (!db || queueId === undefined || queueId === null) return;
  if (!db.isOpen()) await db.open();
  await db.Sync_Queue.update(queueId, {
    ...patch,
    updatedAt: new Date().toISOString(),
  });
}

export async function deleteSyncQueueItem(queueId) {
  const db = getDb();
  if (!db || queueId === undefined || queueId === null) return;
  if (!db.isOpen()) await db.open();
  await db.Sync_Queue.delete(queueId);
}

export async function clearSyncedQueueItems() {
  const db = getDb();
  if (!db) return 0;
  if (!db.isOpen()) await db.open();
  const syncedRows = await db.Sync_Queue.where('status').equals('synced').toArray();
  if (syncedRows.length === 0) return 0;
  await db.Sync_Queue.bulkDelete(syncedRows.map((r) => r.queueId));
  return syncedRows.length;
}

export async function appendSyncLog(entry) {
  const db = getDb();
  if (!db) return;
  if (!db.isOpen()) await db.open();
  await db.Sync_Log.add({
    entityType: String(entry.entityType || ''),
    entityId: String(entry.entityId || ''),
    status: String(entry.status || 'SYNCED'),
    syncedAt: entry.syncedAt || new Date().toISOString(),
    note: String(entry.note || ''),
  });
}
