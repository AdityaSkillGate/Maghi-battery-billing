import { APPS_SCRIPT_ACTIONS, callAppsScript, getStoredBackendConfig } from './api';
import {
  appendSyncLog,
  clearSyncedQueueItems,
  deleteSyncQueueItem,
  enqueueSyncItem,
  getAllSyncQueueItems,
  getPendingSyncItems,
  putStoreRecords,
  readStoreRecords,
  saveLocalTransaction,
  updateSyncQueueItem,
} from './database';

/**
 * Offline Synchronization & Explicit Retry Queue Engine (Phase 9).
 *
 * Manages Dexie IndexedDB `Sync_Queue` persistence, UUID deduplication / conflict
 * resolution, exponential backoff retries, and window `online` auto-sync triggers.
 *
 * Security Note: Offline business data resides in IndexedDB (`MaghiSparesOfflineDB`),
 * never in Service Worker HTTP CacheStorage.
 */

export const SYNC_ITEM_STATUS = {
  PENDING: 'pending',
  SYNCING: 'syncing',
  SYNCED: 'synced',
  FAILED: 'failed',
};

export const RETRY_POLICY = {
  maxRetries: 5,
  baseDelayMs: 5000,
  backoffMultiplier: 2,
};

const STORAGE_LAST_SYNC_KEY = 'maghi_last_synced_at_v1';
let isSyncRunning = false;

function notifySyncChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('maghi:sync-changed'));
  }
}

export function isNavigatorOnline() {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine;
}

export function createSyncQueueItem({ entityType, entityId, action, payload, label = '' }) {
  const now = new Date().toISOString();
  return {
    entityType,
    entityId: String(entityId || ''),
    action,
    payload,
    label: label || `${entityType} (${entityId || action})`,
    status: SYNC_ITEM_STATUS.PENDING,
    retryCount: 0,
    maxRetries: RETRY_POLICY.maxRetries,
    nextRetryAt: now,
    lastError: null,
    createdAt: now,
    updatedAt: now,
  };
}

export function computeNextRetryAt(retryCount) {
  const delayMs =
    RETRY_POLICY.baseDelayMs * Math.pow(RETRY_POLICY.backoffMultiplier, Math.max(0, retryCount));
  return new Date(Date.now() + delayMs).toISOString();
}

export async function enqueueOfflineMutation(mutation) {
  const existing = await getPendingSyncItems();
  const duplicate = existing.find(
    (item) =>
      item.entityType === mutation.entityType &&
      String(item.entityId) === String(mutation.entityId) &&
      item.action === mutation.action
  );

  if (duplicate && duplicate.queueId !== undefined) {
    await updateSyncQueueItem(duplicate.queueId, {
      payload: mutation.payload,
      status: SYNC_ITEM_STATUS.PENDING,
      nextRetryAt: new Date().toISOString(),
    });
    notifySyncChanged();
    return { queued: true, deduplicated: true, item: duplicate };
  }

  const entry = createSyncQueueItem(mutation);
  const saved = await enqueueSyncItem(entry);
  notifySyncChanged();
  return { queued: Boolean(saved), deduplicated: false, item: saved || entry };
}

/**
 * Mirrors a locally created/updated record into IndexedDB and handles online/offline
 * Apps Script synchronization + automatic retry queue enrollment.
 */
export async function executeWithOfflineSync({
  storeName,
  record,
  entityType,
  entityId,
  action,
  payload,
  clientRequestId = null,
  label = '',
}) {
  if (storeName && record) {
    await saveLocalTransaction(storeName, record);
  }

  const { url } = getStoredBackendConfig();
  const online = isNavigatorOnline();

  if (!online) {
    await enqueueOfflineMutation({ entityType, entityId, action, payload, label });
    return {
      synced: false,
      queued: true,
      offline: true,
      error: 'Offline mode: saved to IndexedDB & queued for sync.',
    };
  }

  if (!url) {
    return {
      synced: false,
      queued: false,
      offline: false,
      error: 'Saved locally (Google Sheets Web App URL not configured).',
    };
  }

  const res = await callAppsScript(action, payload, { clientRequestId });
  if (res.ok) {
    if (storeName && record) {
      await putStoreRecords(storeName, { ...record, syncStatus: 'Synced' });
    }
    await appendSyncLog({
      entityType,
      entityId,
      status: 'SYNCED',
      note: action,
    });
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_LAST_SYNC_KEY, new Date().toISOString());
    }
    notifySyncChanged();
    return { synced: true, queued: false, offline: false, data: res.data };
  }

  // Transient network/timeout or backend error -> enqueue for automatic retry
  await enqueueOfflineMutation({ entityType, entityId, action, payload, label });
  return {
    synced: false,
    queued: true,
    offline: false,
    error: res.error || 'Queued for retry sync.',
  };
}

function isDuplicateConflictError(errMsg) {
  const msg = String(errMsg || '').toLowerCase();
  return (
    msg.includes('duplicate') ||
    msg.includes('already exists') ||
    msg.includes('already recorded') ||
    msg.includes('idempotent')
  );
}

async function markSaleSyncedLocally(saleId) {
  if (!saleId) return;
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem('maghi_sales_invoices_v1');
      if (raw) {
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
          const updated = list.map((s) =>
            String(s.id) === String(saleId) ? { ...s, syncStatus: 'Synced' } : s
          );
          window.localStorage.setItem('maghi_sales_invoices_v1', JSON.stringify(updated));
        }
      }
    } catch {
      // Ignore storage errors
    }
  }

  const rows = await readStoreRecords('Sales');
  const match = rows.find((r) => String(r.id) === String(saleId));
  if (match) {
    await putStoreRecords('Sales', { ...match, syncStatus: 'Synced' });
  }
}

export async function processSyncQueue({ force = false } = {}) {
  if (isSyncRunning) {
    return { processed: 0, succeeded: 0, failed: 0, busy: true };
  }

  const { url } = getStoredBackendConfig();
  if (!isNavigatorOnline() || !url) {
    return {
      processed: 0,
      succeeded: 0,
      failed: 0,
      message: !isNavigatorOnline()
        ? 'Device is offline. Queued items will sync automatically when online.'
        : 'Configure Google Apps Script Web App URL in Settings before syncing.',
    };
  }

  const pending = await getPendingSyncItems();
  const nowIso = new Date().toISOString();
  const dueItems = force
    ? pending
    : pending.filter((item) => !item.nextRetryAt || item.nextRetryAt <= nowIso);

  if (dueItems.length === 0) {
    return { processed: 0, succeeded: 0, failed: 0, message: 'All queued changes are up to date.' };
  }

  isSyncRunning = true;
  notifySyncChanged();

  let succeeded = 0;
  let failed = 0;
  let conflictsResolved = 0;

  try {
    await Promise.all(
      dueItems.map((item) => updateSyncQueueItem(item.queueId, { status: SYNC_ITEM_STATUS.SYNCING }))
    );

    const res = await callAppsScript(APPS_SCRIPT_ACTIONS.SYNC_BATCH, {
      items: dueItems.map((item) => ({
        entityType: item.entityType,
        entityId: item.entityId,
        action: item.action,
        payload: item.payload,
      })),
    });

    if (!res.ok) {
      await Promise.all(
        dueItems.map((item) => {
          const nextRetryCount = (Number(item.retryCount) || 0) + 1;
          const exhausted = nextRetryCount >= (item.maxRetries || RETRY_POLICY.maxRetries);
          return updateSyncQueueItem(item.queueId, {
            status: exhausted ? SYNC_ITEM_STATUS.FAILED : SYNC_ITEM_STATUS.PENDING,
            retryCount: nextRetryCount,
            nextRetryAt: computeNextRetryAt(nextRetryCount),
            lastError: res.error || 'Batch sync request failed',
          });
        })
      );
      failed = dueItems.length;
      return {
        processed: dueItems.length,
        succeeded: 0,
        failed,
        message: res.error || 'Sync failed; scheduled automatic retry.',
      };
    }

    const batchResults = Array.isArray(res.data?.results) ? res.data.results : [];

    for (let i = 0; i < dueItems.length; i += 1) {
      const queueItem = dueItems[i];
      const itemRes =
        batchResults.find((r) => String(r.entityId) === String(queueItem.entityId)) ||
        batchResults[i];

      if (itemRes?.ok) {
        succeeded += 1;
        await updateSyncQueueItem(queueItem.queueId, {
          status: SYNC_ITEM_STATUS.SYNCED,
          lastError: null,
        });
        await appendSyncLog({
          entityType: queueItem.entityType,
          entityId: queueItem.entityId,
          status: 'SYNCED',
          note: queueItem.action,
        });
        if (queueItem.entityType === 'Sale') {
          await markSaleSyncedLocally(queueItem.entityId);
        }
      } else if (isDuplicateConflictError(itemRes?.error)) {
        conflictsResolved += 1;
        succeeded += 1;
        await updateSyncQueueItem(queueItem.queueId, {
          status: SYNC_ITEM_STATUS.SYNCED,
          lastError: 'Conflict resolved (already in Google Sheets)',
        });
        await appendSyncLog({
          entityType: queueItem.entityType,
          entityId: queueItem.entityId,
          status: 'CONFLICT_RESOLVED',
          note: itemRes?.error || 'UUID duplicate ignored',
        });
        if (queueItem.entityType === 'Sale') {
          await markSaleSyncedLocally(queueItem.entityId);
        }
      } else {
        failed += 1;
        const nextRetryCount = (Number(queueItem.retryCount) || 0) + 1;
        const exhausted = nextRetryCount >= (queueItem.maxRetries || RETRY_POLICY.maxRetries);
        await updateSyncQueueItem(queueItem.queueId, {
          status: exhausted ? SYNC_ITEM_STATUS.FAILED : SYNC_ITEM_STATUS.PENDING,
          retryCount: nextRetryCount,
          nextRetryAt: computeNextRetryAt(nextRetryCount),
          lastError: itemRes?.error || 'Sync item error',
        });
      }
    }

    if (succeeded > 0 && typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_LAST_SYNC_KEY, new Date().toISOString());
    }

    return {
      processed: dueItems.length,
      succeeded,
      failed,
      conflictsResolved,
      message:
        failed === 0
          ? `Synced ${succeeded} offline transaction(s) to Google Sheets.`
          : `Synced ${succeeded}, failed ${failed} (queued for retry).`,
    };
  } finally {
    isSyncRunning = false;
    notifySyncChanged();
  }
}

export function registerReconnectSyncListener(onReconnect) {
  if (typeof window === 'undefined' || typeof onReconnect !== 'function') {
    return () => {};
  }
  const handler = () => {
    onReconnect();
  };
  window.addEventListener('online', handler);
  return () => window.removeEventListener('online', handler);
}

export async function getSyncSummary() {
  const items = await getAllSyncQueueItems();
  const pendingCount = items.filter(
    (i) => i.status === SYNC_ITEM_STATUS.PENDING || i.status === SYNC_ITEM_STATUS.SYNCING
  ).length;
  const failedCount = items.filter((i) => i.status === SYNC_ITEM_STATUS.FAILED).length;
  const syncedCount = items.filter((i) => i.status === SYNC_ITEM_STATUS.SYNCED).length;
  const lastSyncedAt =
    typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_LAST_SYNC_KEY) : null;

  return {
    pendingCount,
    failedCount,
    syncedCount,
    totalCount: items.length,
    isSyncing: isSyncRunning,
    lastSyncedAt,
    retryPolicy: RETRY_POLICY,
    items,
  };
}

export async function retrySyncQueueItem(queueId) {
  await updateSyncQueueItem(queueId, {
    status: SYNC_ITEM_STATUS.PENDING,
    retryCount: 0,
    nextRetryAt: new Date().toISOString(),
  });
  return processSyncQueue({ force: true });
}

export async function removeSyncQueueItem(queueId) {
  await deleteSyncQueueItem(queueId);
  notifySyncChanged();
}

export async function clearCompletedSyncQueue() {
  const count = await clearSyncedQueueItems();
  notifySyncChanged();
  return count;
}
