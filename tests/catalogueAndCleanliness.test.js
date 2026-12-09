import assert from 'node:assert/strict';
import test from 'node:test';
import { INITIAL_INVOICE_CATALOGUE } from '../src/data/initialInvoiceCatalogue.js';
import { isBatterySerialItem } from '../src/services/billingService.js';
import { buildAnalyticsReports, buildDashboardMetrics } from '../src/services/reportService.js';
import {
  DEFAULT_CUSTOMERS,
  HISTORICAL_PURCHASE_BILLS,
  INITIAL_SUPPLIERS,
} from '../src/utils/constants.js';

test('INITIAL_INVOICE_CATALOGUE contains all 54 verified items including JK Batteries', () => {
  assert.equal(INITIAL_INVOICE_CATALOGUE.length, 54);
  assert.equal(INITIAL_SUPPLIERS.length, 4);
  assert.equal(HISTORICAL_PURCHASE_BILLS.length, 4);

  const ids = new Set(INITIAL_INVOICE_CATALOGUE.map((p) => p.id));
  assert.equal(ids.size, 54, 'All 54 product IDs must be unique');

  const vgpPhysicalQty = INITIAL_INVOICE_CATALOGUE.filter(
    (p) => p.supplier === 'Sri VGP Trading Company' && !p.isChargeItem
  ).reduce((s, p) => s + p.stock, 0);
  const saaQty = INITIAL_INVOICE_CATALOGUE.filter(
    (p) => p.supplier === 'Sree Annamalai Agencies' && !p.isChargeItem
  ).reduce((s, p) => s + p.stock, 0);
  const sctwQty = INITIAL_INVOICE_CATALOGUE.filter(
    (p) => p.supplier === 'Sri Chellam Two Wheelers' && !p.isChargeItem
  ).reduce((s, p) => s + p.stock, 0);
  const jkbQty = INITIAL_INVOICE_CATALOGUE.filter(
    (p) => p.supplier === 'JK Batteries' && !p.isChargeItem
  ).reduce((s, p) => s + p.stock, 0);

  assert.equal(vgpPhysicalQty, 102);
  assert.equal(saaQty, 141);
  assert.equal(sctwQty, 117);
  assert.equal(jkbQty, 2);

  const ki88t = INITIAL_INVOICE_CATALOGUE.find((p) => p.partNumber === 'KI88T');
  assert.equal(ki88t?.hsn, '85071000');
  assert.equal(ki88t?.purchasePrice, 7565.23);
  assert.equal(ki88t?.gstRate, 18);
  assert.deepEqual(ki88t?.availableSerials, ['A1F6B223532']);
  assert.equal(isBatterySerialItem(ki88t), true);

  const eko60l = INITIAL_INVOICE_CATALOGUE.find((p) => p.partNumber === 'EKO60L');
  assert.equal(eko60l?.hsn, '85071000');
  assert.equal(eko60l?.purchasePrice, 5548.75);
  assert.deepEqual(eko60l?.availableSerials, ['A216G024854']);
  assert.equal(isBatterySerialItem(eko60l), true);

  const terminal = INITIAL_INVOICE_CATALOGUE.find((p) => p.partNumber === '2117 N');
  assert.equal(isBatterySerialItem(terminal), false);
});

test('Zero demo items remain in catalogue, customers, suppliers, or historical bills', () => {
  const serializeAll = JSON.stringify({
    INITIAL_INVOICE_CATALOGUE,
    DEFAULT_CUSTOMERS,
    INITIAL_SUPPLIERS,
    HISTORICAL_PURCHASE_BILLS,
  });
  assert.equal(serializeAll.includes('[DEMO]'), false);
  assert.equal(serializeAll.includes('DEMO-'), false);

  assert.equal(DEFAULT_CUSTOMERS.length, 1);
  assert.equal(DEFAULT_CUSTOMERS[0].id, 'CUST-WALKIN');
  assert.equal(DEFAULT_CUSTOMERS[0].creditBalance, 0);
});

test('Dashboard and Analytics compute clean totals with no fake demo expenses or dues', () => {
  const snapshot = {
    source: 'local',
    products: INITIAL_INVOICE_CATALOGUE,
    sales: [],
    purchases: HISTORICAL_PURCHASE_BILLS,
    customers: DEFAULT_CUSTOMERS,
    expenses: [],
  };

  const dashboard = buildDashboardMetrics(snapshot);
  assert.equal(dashboard.totalProductsCount, 54);
  assert.equal(dashboard.lowStockCount, 0);
  assert.equal(dashboard.customerOutstanding, 0);
  assert.equal(dashboard.estimatedTodaysProfit, 0);

  const reports = buildAnalyticsReports(snapshot);
  assert.equal(reports.stock.rows.length, 54);
  assert.equal(reports.purchase.rows.length, 4);
  assert.equal(reports.sales.rows.length, 0);
});
