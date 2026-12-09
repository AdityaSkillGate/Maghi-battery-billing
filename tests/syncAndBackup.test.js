import assert from 'node:assert/strict';
import test from 'node:test';
import { validateBackupPayload } from '../src/services/backupService.js';
import { normalizeIsoDate } from '../src/services/reportService.js';
import { computeNextRetryAt, createSyncQueueItem, SYNC_ITEM_STATUS } from '../src/services/syncService.js';

test('normalizeIsoDate converts DD-MM-YYYY historical invoices and ISO strings cleanly', () => {
  assert.equal(normalizeIsoDate('26-11-2026'), '2026-11-26');
  assert.equal(normalizeIsoDate('2026-12-03T10:15:00Z'), '2026-12-03');
  assert.equal(normalizeIsoDate(''), '');
});

test('createSyncQueueItem initializes pending retry metadata and backoff increases exponentially', () => {
  const item = createSyncQueueItem({
    entityType: 'Sale',
    entityId: 'uuid-123',
    action: 'sales.create',
    payload: { id: 'uuid-123' },
  });

  assert.equal(item.status, SYNC_ITEM_STATUS.PENDING);
  assert.equal(item.retryCount, 0);
  assert.equal(item.entityId, 'uuid-123');

  const retry0 = Date.parse(computeNextRetryAt(0));
  const retry2 = Date.parse(computeNextRetryAt(2));
  assert.ok(retry2 > retry0, 'Backoff delay for retryCount 2 should exceed retryCount 0');
});

test('validateBackupPayload rejects malformed JSON and accepts valid Maghi Spares backup', () => {
  assert.equal(validateBackupPayload(null).valid, false);
  assert.equal(validateBackupPayload({}).valid, false);
  assert.equal(validateBackupPayload({ data: {} }).valid, false);
  assert.equal(
    validateBackupPayload({
      appName: 'MAGHI SPARES AND BATTERIES',
      data: { products: [], sales: [] },
    }).valid,
    true
  );
});
