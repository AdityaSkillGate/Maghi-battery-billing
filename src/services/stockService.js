import { APPS_SCRIPT_ACTIONS, callAppsScript, getStoredBackendConfig } from './api';
import {
  applyReturnStockDeltaToLocalProducts,
  loadProducts,
  readLocalProductsSync,
  writeLocalProductsSync,
} from './productService';
import { executeWithOfflineSync } from './syncService';

const STORAGE_MOVEMENTS_KEY = 'maghi_stock_movements_v1';
const CLEAN_MOVEMENTS_FLAG = 'maghi_clean_movements_v2';

function readLocalMovements() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_MOVEMENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    let list = Array.isArray(parsed) ? parsed : [];
    if (window.localStorage.getItem(CLEAN_MOVEMENTS_FLAG) !== '1') {
      list = list.filter(
        (m) =>
          m &&
          !String(m.productName || '').includes('[DEMO]') &&
          !String(m.partNumber || '').startsWith('DEMO-') &&
          !String(m.referenceId || '').includes('(Demo)')
      );
      window.localStorage.setItem(STORAGE_MOVEMENTS_KEY, JSON.stringify(list));
      window.localStorage.setItem(CLEAN_MOVEMENTS_FLAG, '1');
    }
    return list;
  } catch {
    return [];
  }
}

function writeLocalMovements(list) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_MOVEMENTS_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage restrictions
  }
}

export function recordLocalStockMovements(entries = []) {
  if (!entries || entries.length === 0) return readLocalMovements();
  const current = readLocalMovements();
  const formatted = entries.map((e) => ({
    id: e.id || `MOV-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
    date: e.date || new Date().toISOString().slice(0, 10),
    productId: e.productId,
    productName: e.productName || '',
    partNumber: e.partNumber || '',
    type: e.type || 'ADJUSTMENT',
    qtyChange: Number(e.qtyChange) || 0,
    referenceId: e.referenceId || '—',
    note: e.note || '',
    timestamp: e.timestamp || new Date().toISOString(),
  }));

  const next = [...formatted, ...current];
  writeLocalMovements(next);
  return next;
}

export async function loadStockMovements() {
  const { url } = getStoredBackendConfig();
  if (url) {
    const res = await callAppsScript(APPS_SCRIPT_ACTIONS.LIST_STOCK_MOVEMENTS);
    if (res.ok && Array.isArray(res.data)) {
      const products = readLocalProductsSync();
      const prodMap = {};
      products.forEach((p) => {
        prodMap[p.id] = p;
      });
      const normalized = res.data.map((m) => ({
        id: String(m.id),
        date: String(m.timestamp || '').slice(0, 10),
        productId: String(m.productId),
        productName: prodMap[m.productId]?.name || String(m.productId),
        partNumber: prodMap[m.productId]?.partNumber || '—',
        type: String(m.type || 'ADJUSTMENT'),
        qtyChange: Number(m.qtyChange) || 0,
        referenceId: String(m.referenceId || '—'),
        note: String(m.note || ''),
        timestamp: String(m.timestamp || ''),
      }));
      writeLocalMovements(normalized);
      return { source: 'cloud', movements: normalized };
    }
  }
  return { source: 'local', movements: readLocalMovements() };
}

export async function loadInventoryData() {
  const [prodRes, movRes] = await Promise.all([loadProducts(), loadStockMovements()]);
  return {
    products: prodRes.products,
    movements: movRes.movements,
    source: prodRes.source,
  };
}

export async function adjustProductStock({ productId, mode, qty, note }) {
  const products = readLocalProductsSync();
  const target = products.find((p) => p.id === productId);
  if (!target) {
    throw new Error('Selected product was not found.');
  }

  const numericQty = Number(qty);
  if (!Number.isFinite(numericQty) || numericQty <= 0) {
    throw new Error('Quantity must be greater than 0.');
  }

  let delta = numericQty;
  let updatedProducts;

  if (mode === 'OPENING') {
    delta = numericQty - (Number(target.stock) || 0);
    updatedProducts = products.map((p) => {
      if (p.id !== productId) return p;
      const minStock = Number(p.minStock) || 0;
      const nextStatus =
        p.sellingPrice === null
          ? 'Pending Verification'
          : numericQty <= minStock
            ? 'Low Stock'
            : 'Active';
      return { ...p, stock: numericQty, status: nextStatus };
    });
    writeLocalProductsSync(updatedProducts);
  } else {
    delta = mode === 'DEDUCT' ? -numericQty : numericQty;
    updatedProducts = applyReturnStockDeltaToLocalProducts(productId, delta);
  }

  const movementType = mode === 'OPENING' ? 'OPENING' : 'ADJUSTMENT';
  const nextMovements = recordLocalStockMovements([
    {
      productId: target.id,
      productName: target.name,
      partNumber: target.partNumber,
      type: movementType,
      qtyChange: mode === 'OPENING' ? numericQty : delta,
      referenceId: mode === 'OPENING' ? 'PHYSICAL_COUNT' : 'MANUAL_ADJ',
      note: note?.trim() || (mode === 'OPENING' ? 'Physical opening stock count' : 'Manual stock adjustment'),
    },
  ]);

  const latestMovement = nextMovements[0];
  const syncOutcome = await executeWithOfflineSync({
    storeName: 'Stock_Movements',
    record: latestMovement,
    entityType: 'StockAdjustment',
    entityId: `${productId}-${mode}-${Date.now()}`,
    action: APPS_SCRIPT_ACTIONS.ADJUST_STOCK,
    label: `Stock ${mode}: ${target.name}`,
    payload: {
      productId,
      mode,
      qty: numericQty,
      note: note?.trim() || '',
    },
  });

  const cloudMessage = syncOutcome.synced
    ? 'Stock updated and synced to Google Sheets.'
    : syncOutcome.queued
      ? 'Stock updated offline & queued for sync.'
      : 'Stock updated locally.';

  return {
    products: updatedProducts,
    movements: nextMovements,
    cloudMessage,
  };
}

export function getLowStockProductsSync() {
  return readLocalProductsSync().filter(
    (p) => !p.isChargeItem && (Number(p.stock) || 0) <= (Number(p.minStock) || 0)
  );
}

export function computeInventoryStats(products = []) {
  const physicalProducts = products.filter((p) => !p.isChargeItem);
  const totalUnits = physicalProducts.reduce((sum, p) => sum + (Number(p.stock) || 0), 0);
  const lowStock = physicalProducts.filter(
    (p) => (Number(p.stock) || 0) <= (Number(p.minStock) || 0)
  ).length;
  const outOfStock = physicalProducts.filter((p) => (Number(p.stock) || 0) === 0).length;
  const stockValue = physicalProducts.reduce((sum, p) => {
    const qty = Number(p.stock) || 0;
    const rate = Number(p.purchasePrice ?? p.sellingPrice) || 0;
    return sum + qty * rate;
  }, 0);

  return {
    totalSkus: physicalProducts.length,
    totalUnits,
    lowStock,
    outOfStock,
    stockValue,
  };
}

export function exportStockReportCsv(products = []) {
  const headers = [
    'partNumber',
    'name',
    'category',
    'supplier',
    'stock',
    'minStock',
    'unit',
    'purchasePrice',
    'sellingPrice',
    'status',
  ];
  const lines = [headers.join(',')];
  products.forEach((p) => {
    lines.push(
      headers
        .map((h) => {
          const val = p[h] === null || p[h] === undefined ? '' : String(p[h]);
          return val.includes(',') ? `"${val.replace(/"/g, '""')}"` : val;
        })
        .join(',')
    );
  });

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', 'maghi-stock-report.csv');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
