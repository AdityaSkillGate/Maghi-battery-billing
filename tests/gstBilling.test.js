import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildGstSlabSummary,
  calculateInvoiceTotals,
  isBatterySerialItem,
} from '../src/services/billingService.js';
import { calculatePurchaseTotals } from '../src/services/purchaseService.js';
import { formatCurrency } from '../src/utils/formatCurrency.js';
import { numberToIndianWords } from '../src/utils/numberToWords.js';

test('calculateInvoiceTotals splits intra-state GST equally into CGST and SGST', () => {
  const result = calculateInvoiceTotals(
    [
      { id: '1', name: 'Amaron 4LB Battery', qty: 1, rate: 1000, discount: 0, gstRate: 28 },
      { id: '2', name: '12V Headlight Bulb', qty: 2, rate: 100, discount: 0, gstRate: 18 },
    ],
    false
  );

  // Item 1: 1000 + 280 GST; Item 2: 200 + 36 GST
  assert.equal(result.subtotal, 1200);
  assert.equal(result.totalTax, 316);
  assert.equal(result.cgst, 158);
  assert.equal(result.sgst, 158);
  assert.equal(result.igst, 0);
  assert.equal(result.grandTotal, 1516);
  assert.equal(result.roundOff, 0);
});

test('calculateInvoiceTotals applies full tax to IGST on interstate bills with discount and rounding', () => {
  const result = calculateInvoiceTotals(
    [{ id: '1', name: 'Clutch Plate Kit', qty: 2, rate: 250, discount: 25, gstRate: 18 }],
    true
  );

  // Taxable = 500 - 25 = 475; 18% of 475 = 85.50; Raw = 560.50 -> Rounded = 561
  assert.equal(result.subtotal, 475);
  assert.equal(result.totalTax, 85.5);
  assert.equal(result.cgst, 0);
  assert.equal(result.sgst, 0);
  assert.equal(result.igst, 85.5);
  assert.equal(result.grandTotal, 561);
  assert.equal(result.roundOff, 0.5);
});

test('calculatePurchaseTotals sums item taxable bases, GST taxes, and freight charges', () => {
  const result = calculatePurchaseTotals(
    [
      { id: 'p1', qty: 10, purchaseRate: 100, gstRate: 18 },
      { id: 'p2', qty: 2, purchaseRate: 500, gstRate: 28 },
    ],
    150
  );

  // Bases: 1000 + 1000 = 2000; Taxes: 180 + 280 = 460; Freight: 150 -> 2610
  assert.equal(result.subtotal, 2000);
  assert.equal(result.taxTotal, 460);
  assert.equal(result.freight, 150);
  assert.equal(result.grandTotal, 2610);
});

test('numberToIndianWords and formatCurrency produce valid Indian currency strings', () => {
  assert.equal(numberToIndianWords(0), 'Rupees Zero Only');
  assert.equal(numberToIndianWords(1516), 'Rupees One Thousand Five Hundred Sixteen Only');
  assert.equal(numberToIndianWords(100000), 'Rupees One Lakh Only');
  assert.equal(formatCurrency(1250), '₹1,250.00');
});

test('buildGstSlabSummary groups taxable and CGST/SGST totals by GST slab', () => {
  const { computedItems } = calculateInvoiceTotals(
    [
      { id: '1', name: '12V Lamp', qty: 2, rate: 100, discount: 0, gstRate: 18 },
      { id: '2', name: 'Battery', qty: 1, rate: 1000, discount: 0, gstRate: 28 },
    ],
    false
  );
  const slabs = buildGstSlabSummary(computedItems, false);
  assert.equal(slabs.length, 2);
  assert.equal(slabs[0].rateLabel, '18%');
  assert.equal(slabs[0].taxable, 200);
  assert.equal(slabs[0].cgst, 18);
  assert.equal(slabs[0].sgst, 18);
  assert.equal(slabs[1].rateLabel, '28%');
  assert.equal(slabs[1].totalTax, 280);
});

test('calculateInvoiceTotals preserves Battery Serial ID on serial-tracked items', () => {
  const battery = {
    id: 'JKB-001',
    name: 'KI88T Battery',
    partNumber: 'KI88T',
    category: 'Batteries & Terminals',
    requiresSerial: true,
    serialNumber: 'A1F6B223532',
    qty: 1,
    rate: 8200,
    discount: 0,
    gstRate: 18,
  };
  assert.equal(isBatterySerialItem(battery), true);
  const totals = calculateInvoiceTotals([battery], false);
  assert.equal(totals.computedItems[0].serialNumber, 'A1F6B223532');
  assert.equal(totals.computedItems[0].requiresSerial, true);
});
