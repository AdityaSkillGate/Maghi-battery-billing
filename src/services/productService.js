import { INITIAL_INVOICE_CATALOGUE } from '../data/initialInvoiceCatalogue';
import { APPS_SCRIPT_ACTIONS, callAppsScript, getStoredBackendConfig } from './api';

const STORAGE_PRODUCTS_KEY = 'maghi_products_catalogue_v1';
const MIGRATED_CATALOGUE_FLAG = 'maghi_catalogue_v3_migrated';

function migrateCatalogueItems(existingItems = []) {
  const cleanExisting = existingItems.filter(
    (it) =>
      it &&
      !String(it.id || '').startsWith('DEMO-') &&
      !String(it.name || '').includes('[DEMO]')
  );
  const existingMap = new Map(cleanExisting.map((it) => [String(it.id), it]));
  const verifiedIds = new Set(INITIAL_INVOICE_CATALOGUE.map((it) => String(it.id)));

  const mergedCore = INITIAL_INVOICE_CATALOGUE.map((v) => {
    const old = existingMap.get(String(v.id));
    if (!old) return v;
    const preservedSelling = old.sellingPrice ?? v.sellingPrice;
    const resolvedStock = Number(old.stock) > 0 ? Number(old.stock) : v.stock;
    const resolvedMin = v.minStock;
    const resolvedSerials =
      Array.isArray(old.availableSerials) && old.availableSerials.length > 0
        ? old.availableSerials
        : v.availableSerials || [];
    const resolvedStatus = v.isChargeItem
      ? 'Active'
      : preservedSelling === null
        ? 'Pending Verification'
        : resolvedStock <= resolvedMin
          ? 'Low Stock'
          : 'Active';

    return {
      ...v,
      barcode: old.barcode || v.barcode,
      sellingPrice: preservedSelling,
      stock: resolvedStock,
      requiresSerial: Boolean(old.requiresSerial || v.requiresSerial),
      availableSerials: resolvedSerials,
      status: resolvedStatus,
    };
  });

  const customExtras = cleanExisting.filter((it) => !verifiedIds.has(String(it.id)));
  return [...mergedCore, ...customExtras];
}

function readLocalProducts() {
  if (typeof window === 'undefined') return INITIAL_INVOICE_CATALOGUE;
  try {
    const raw = window.localStorage.getItem(STORAGE_PRODUCTS_KEY);
    if (!raw) {
      window.localStorage.setItem(
        STORAGE_PRODUCTS_KEY,
        JSON.stringify(INITIAL_INVOICE_CATALOGUE)
      );
      window.localStorage.setItem(MIGRATED_CATALOGUE_FLAG, '1');
      return INITIAL_INVOICE_CATALOGUE;
    }
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) && parsed.length > 0 ? parsed : INITIAL_INVOICE_CATALOGUE;
    if (window.localStorage.getItem(MIGRATED_CATALOGUE_FLAG) !== '1') {
      const migrated = migrateCatalogueItems(list);
      window.localStorage.setItem(STORAGE_PRODUCTS_KEY, JSON.stringify(migrated));
      window.localStorage.setItem(MIGRATED_CATALOGUE_FLAG, '1');
      return migrated;
    }
    return list;
  } catch {
    return INITIAL_INVOICE_CATALOGUE;
  }
}

export function readLocalProductsSync() {
  return readLocalProducts();
}

export function writeLocalProductsSync(items) {
  writeLocalProducts(items);
}

function writeLocalProducts(items) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_PRODUCTS_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota issues in restricted environments
  }
}

function normalizeCloudProduct(item) {
  const stock = Number(item.currentStock ?? item.stock) || 0;
  const minStock = Number(item.minStock) || 0;
  const sellingPrice =
    item.sellingPrice !== '' && item.sellingPrice !== null && item.sellingPrice !== undefined
      ? Number(item.sellingPrice)
      : null;

  return {
    id: String(item.id),
    name: String(item.name || ''),
    partNumber: String(item.partNumber || ''),
    barcode: String(item.barcode || ''),
    category: String(item.categoryId || item.category || 'Other / Charges'),
    brand: String(item.brand || ''),
    supplier: String(item.supplier || ''),
    hsn: String(item.hsn || ''),
    purchasePrice:
      item.purchasePrice !== '' && item.purchasePrice !== null && item.purchasePrice !== undefined
        ? Number(item.purchasePrice)
        : null,
    mrp:
      item.mrp !== '' && item.mrp !== null && item.mrp !== undefined ? Number(item.mrp) : null,
    sellingPrice,
    gstRate: item.gstRate !== '' && item.gstRate !== undefined ? Number(item.gstRate) : 18,
    stock,
    minStock,
    unit: String(item.unit || 'Pcs'),
    status: item.status || (sellingPrice === null ? 'Pending Verification' : stock <= minStock ? 'Low Stock' : 'Active'),
    description: String(item.description || ''),
    requiresSerial: Boolean(item.requiresSerial),
    availableSerials: Array.isArray(item.availableSerials) ? item.availableSerials : [],
    duplicatePart: Boolean(item.duplicatePart),
  };
}

/**
 * Loads products from Google Sheets when configured & online, falling back cleanly
 * to the local 54-item verified invoice catalogue stored in browser localStorage.
 */
export async function loadProducts() {
  const { url } = getStoredBackendConfig();
  if (url) {
    const res = await callAppsScript(APPS_SCRIPT_ACTIONS.LIST_PRODUCTS);
    if (res.ok && Array.isArray(res.data) && res.data.length > 0) {
      const normalized = res.data.map(normalizeCloudProduct);
      writeLocalProducts(normalized);
      return { source: 'cloud', products: normalized };
    }
  }
  return { source: 'local', products: readLocalProducts() };
}

export async function saveProduct(productData, currentList = []) {
  const isEdit = currentList.some((p) => p.id === productData.id);
  const nextId = productData.id || `PRD-${Date.now()}`;
  const stockQty = Number(productData.stock ?? productData.openingStock) || 0;
  const minQty = Number(productData.minStock) || 0;
  const sellingVal =
    productData.sellingPrice !== null &&
    productData.sellingPrice !== '' &&
    productData.sellingPrice !== undefined
      ? Number(productData.sellingPrice)
      : null;

  const computedStatus =
    sellingVal === null
      ? 'Pending Verification'
      : stockQty <= minQty
        ? 'Low Stock'
        : 'Active';

  const savedItem = {
    ...productData,
    id: nextId,
    stock: stockQty,
    minStock: minQty,
    sellingPrice: sellingVal,
    status: computedStatus,
    duplicatePart: productData.duplicatePartVerified ? false : Boolean(productData.duplicatePart),
  };

  const nextList = isEdit
    ? currentList.map((item) => (item.id === nextId ? savedItem : item))
    : [savedItem, ...currentList];

  writeLocalProducts(nextList);

  const { url } = getStoredBackendConfig();
  let cloudResult = { synced: false, message: 'Saved locally (Google Sheets not connected).' };

  if (url && sellingVal !== null && sellingVal > 0) {
    const res = await callAppsScript(APPS_SCRIPT_ACTIONS.UPSERT_PRODUCT, {
      ...savedItem,
      categoryId: savedItem.category,
      openingStock: stockQty,
    });
    if (res.ok) {
      cloudResult = { synced: true, message: 'Saved and synced to Google Sheets.' };
    } else {
      cloudResult = {
        synced: false,
        message: `Saved locally; cloud sync error: ${res.error}`,
      };
    }
  }

  return { item: savedItem, products: nextList, cloudResult };
}

export async function removeProduct(productId, currentList = []) {
  const nextList = currentList.filter((item) => item.id !== productId);
  writeLocalProducts(nextList);

  const { url } = getStoredBackendConfig();
  let cloudResult = { synced: false };

  if (url) {
    const res = await callAppsScript(APPS_SCRIPT_ACTIONS.DELETE_PRODUCT, { id: productId });
    cloudResult = { synced: res.ok, error: res.error };
  }

  return { products: nextList, cloudResult };
}

export async function syncCatalogueToCloud(products = []) {
  return callAppsScript(APPS_SCRIPT_ACTIONS.BATCH_IMPORT_PRODUCTS, {
    items: products,
  });
}

export function resetToInitialInvoiceCatalogue() {
  writeLocalProducts(INITIAL_INVOICE_CATALOGUE);
  return INITIAL_INVOICE_CATALOGUE;
}

/**
 * Updates local stock (and purchasePrice/mrp on inward) without ever overwriting sellingPrice.
 */
export function applyPurchaseItemsToLocalProducts(items = []) {
  const current = readLocalProducts();
  const updated = current.map((product) => {
    const matched = items.find((it) => it.productId === product.id);
    if (!matched) return product;
    const nextStock = Math.max(0, (Number(product.stock) || 0) + (Number(matched.qty) || 0));
    const nextPurchase =
      matched.purchaseRate !== undefined && matched.purchaseRate !== ''
        ? Number(matched.purchaseRate)
        : product.purchasePrice;
    const nextMrp =
      matched.mrp !== undefined && matched.mrp !== '' ? Number(matched.mrp) : product.mrp;
    const minStock = Number(product.minStock) || 0;
    const nextStatus =
      product.sellingPrice === null
        ? 'Pending Verification'
        : nextStock <= minStock
          ? 'Low Stock'
          : 'Active';

    return {
      ...product,
      stock: nextStock,
      purchasePrice: nextPurchase,
      mrp: nextMrp,
      status: nextStatus,
    };
  });
  writeLocalProducts(updated);
  return updated;
}

export function applyReturnStockDeltaToLocalProducts(productId, qtyDelta) {
  const current = readLocalProducts();
  const updated = current.map((product) => {
    if (product.id !== productId) return product;
    const nextStock = Math.max(0, (Number(product.stock) || 0) + Number(qtyDelta));
    const minStock = Number(product.minStock) || 0;
    const nextStatus =
      product.sellingPrice === null
        ? 'Pending Verification'
        : nextStock <= minStock
          ? 'Low Stock'
          : 'Active';
    return { ...product, stock: nextStock, status: nextStatus };
  });
  writeLocalProducts(updated);
  return updated;
}

/**
 * Applies multi-item stock delta for a completed or cancelled sale invoice.
 * Pass sign = -1 on sale completion, sign = +1 on invoice cancellation reversal.
 */
export function applySaleItemsStockDelta(items = [], sign = -1) {
  const current = readLocalProducts();
  const deltaById = {};
  const serialsById = {};
  items.forEach((it) => {
    const pid = it.productId || it.id;
    if (!pid) return;
    deltaById[pid] = (deltaById[pid] || 0) + sign * (Number(it.qty) || 0);
    if (it.serialNumber) {
      const tokens = String(it.serialNumber)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (tokens.length > 0) {
        serialsById[pid] = [...(serialsById[pid] || []), ...tokens];
      }
    }
  });

  const updated = current.map((product) => {
    if (!Object.prototype.hasOwnProperty.call(deltaById, product.id)) return product;
    const nextStock = Math.max(0, (Number(product.stock) || 0) + deltaById[product.id]);
    const minStock = Number(product.minStock) || 0;
    const touchedSerials = serialsById[product.id] || [];
    let nextSerials = Array.isArray(product.availableSerials) ? [...product.availableSerials] : [];
    if (touchedSerials.length > 0) {
      if (sign < 0) {
        const soldSet = new Set(touchedSerials.map((s) => s.toLowerCase()));
        nextSerials = nextSerials.filter((s) => !soldSet.has(String(s).toLowerCase()));
      } else {
        const existingSet = new Set(nextSerials.map((s) => s.toLowerCase()));
        touchedSerials.forEach((s) => {
          if (!existingSet.has(s.toLowerCase())) nextSerials.push(s);
        });
      }
    }

    const nextStatus =
      product.sellingPrice === null
        ? 'Pending Verification'
        : nextStock <= minStock
          ? 'Low Stock'
          : 'Active';
    return {
      ...product,
      stock: nextStock,
      availableSerials: nextSerials,
      status: nextStatus,
    };
  });

  writeLocalProducts(updated);
  return updated;
}

export function computeProductStats(products = []) {
  return {
    total: products.length,
    pendingVerification: products.filter((p) => p.status === 'Pending Verification').length,
    duplicateAlerts: products.filter((p) => p.duplicatePart).length,
    verifiedActive: products.filter((p) => p.status === 'Active').length,
  };
}

function escapeCsvCell(value) {
  const str = value === null || value === undefined ? '' : String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportProductsToCsv(products = []) {
  const headers = [
    'id',
    'name',
    'partNumber',
    'barcode',
    'category',
    'brand',
    'supplier',
    'hsn',
    'purchasePrice',
    'mrp',
    'sellingPrice',
    'gstRate',
    'stock',
    'minStock',
    'unit',
    'status',
  ];

  const lines = [headers.join(',')];
  products.forEach((p) => {
    lines.push(headers.map((h) => escapeCsvCell(p[h])).join(','));
  });

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', 'maghi-spares-products.csv');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Parses a simple CSV into product objects.
 * Never auto-assumes sellingPrice from purchasePrice.
 */
export function parseProductsCsv(csvText) {
  const lines = String(csvText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    throw new Error('CSV must include a header row and at least one product row.');
  }

  const splitRow = (line) => {
    const cells = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  };

  const headers = splitRow(lines[0]).map((h) => h.toLowerCase());
  const nameIdx = headers.findIndex((h) => h === 'name' || h === 'product name' || h === 'productname');
  const partIdx = headers.findIndex((h) => h === 'partnumber' || h === 'part number' || h === 'sku');

  if (nameIdx === -1 || partIdx === -1) {
    throw new Error('CSV header must include "name" (Product Name) and "partNumber" (Part Number).');
  }

  const getCol = (cols, candidates) => {
    const idx = headers.findIndex((h) => candidates.includes(h));
    return idx >= 0 ? cols[idx] || '' : '';
  };

  const imported = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitRow(lines[i]);
    const name = cols[nameIdx] || '';
    const partNumber = cols[partIdx] || '';
    if (!name || !partNumber) continue;

    const sellingRaw = getCol(cols, ['sellingprice', 'selling price']);
    const purchaseRaw = getCol(cols, ['purchaseprice', 'purchase price']);
    const mrpRaw = getCol(cols, ['mrp']);
    const gstRaw = getCol(cols, ['gstrate', 'gst', 'gst%']);
    const stockRaw = getCol(cols, ['stock', 'openingstock', 'opening stock']);
    const minRaw = getCol(cols, ['minstock', 'minimum stock']);

    const sellingPrice = sellingRaw !== '' && Number(sellingRaw) > 0 ? Number(sellingRaw) : null;
    const stock = stockRaw !== '' ? Math.max(0, Number(stockRaw) || 0) : 0;
    const minStock = minRaw !== '' ? Math.max(0, Number(minRaw) || 0) : 5;

    imported.push({
      id: getCol(cols, ['id']) || `CSV-${Date.now()}-${i}`,
      name,
      partNumber,
      barcode: getCol(cols, ['barcode']),
      category: getCol(cols, ['category']) || 'Other / Charges',
      brand: getCol(cols, ['brand']),
      supplier: getCol(cols, ['supplier']),
      hsn: getCol(cols, ['hsn', 'hsncode', 'hsn code']),
      purchasePrice: purchaseRaw !== '' ? Number(purchaseRaw) : null,
      mrp: mrpRaw !== '' ? Number(mrpRaw) : null,
      sellingPrice,
      gstRate: gstRaw !== '' ? Number(gstRaw) : 18,
      stock,
      minStock,
      unit: getCol(cols, ['unit']) || 'Pcs',
      status: sellingPrice === null ? 'Pending Verification' : stock <= minStock ? 'Low Stock' : 'Active',
      duplicatePart: false,
      description: 'Imported via CSV',
    });
  }

  return imported;
}
