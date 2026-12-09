import { Download, FileText, Printer, Receipt, Share2 } from 'lucide-react';
import { useState } from 'react';
import { buildGstSlabSummary, buildWhatsAppInvoiceUrl } from '../../services/billingService';
import { downloadInvoicePdf } from '../../services/invoicePdfService';
import { BUSINESS_INFO } from '../../utils/constants';
import { formatCurrency } from '../../utils/formatCurrency';
import { numberToIndianWords } from '../../utils/numberToWords';
import { Button } from './Button';
import { Modal } from './Modal';

function fmtPlain(amount) {
  return (Number(amount) || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function InvoicePreviewModal({ open, onClose, invoice, initialFormat = 'A4' }) {
  const [format, setFormat] = useState(initialFormat);

  if (!invoice) return null;

  const items = Array.isArray(invoice.items) ? invoice.items : [];
  const totalUnits = items.reduce((sum, it) => sum + (Number(it.qty) || 0), 0);
  const slabSummary = buildGstSlabSummary(items, invoice.isInterstate);
  const amountWords = invoice.amountInWords || numberToIndianWords(invoice.grandTotal);
  const whatsappUrl = buildWhatsAppInvoiceUrl(invoice);

  return (
    <Modal
      open={open}
      onClose={onClose}
      size={format === 'A4' ? 'wide' : 'default'}
      title={`Tax Invoice — ${invoice.invoiceNo}`}
      subtitle="Print A4 Tax Invoice or 80mm Thermal Receipt, Download PDF, or Share on WhatsApp"
    >
      <div className="invoice-toolbar no-print">
        <div className="segmented-group">
          <button
            type="button"
            onClick={() => setFormat('A4')}
            className={`segmented-btn ${format === 'A4' ? 'active' : ''}`}
          >
            <FileText size={14} />
            <span>A4 Tax Invoice</span>
          </button>
          <button
            type="button"
            onClick={() => setFormat('80mm')}
            className={`segmented-btn ${format === '80mm' ? 'active' : ''}`}
          >
            <Receipt size={14} />
            <span>80mm Thermal</span>
          </button>
        </div>

        <div className="page-header-actions">
          <Button
            variant="secondary"
            size="sm"
            icon={Download}
            onClick={() => downloadInvoicePdf(invoice)}
          >
            Download PDF
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={Share2}
            onClick={() => window.open(whatsappUrl, '_blank', 'noopener,noreferrer')}
          >
            WhatsApp
          </Button>
          <Button variant="primary" size="sm" icon={Printer} onClick={() => window.print()}>
            Print
          </Button>
        </div>
      </div>

      {format === 'A4' ? (
        <div className="invoice-a4">
          {/* Top Centered Seller Banner */}
          <div className="invoice-classic-banner">
            <div className="invoice-classic-type">TAX INVOICE</div>
            <div className="invoice-classic-shop">{BUSINESS_INFO.name}</div>
            <div className="invoice-classic-address">{BUSINESS_INFO.fullAddress}</div>
            <div className="invoice-classic-gst font-mono">
              GSTIN : {BUSINESS_INFO.gstin}
            </div>
            <div className="invoice-classic-address">Tel. : {BUSINESS_INFO.phone}</div>
          </div>

          {/* Two-Column Party Details & Invoice Meta */}
          <div className="invoice-classic-party-grid">
            <div className="invoice-classic-party-col">
              <div className="fw-bold">Party Details :</div>
              <div className="fw-bold">{invoice.customerName}</div>
              <div>{invoice.customerAddress || 'Uthumalai – 627860, Tamil Nadu'}</div>
              <div className="invoice-classic-kv">
                <span>Party Mobile No</span>
                <span>:</span>
                <span>{invoice.customerPhone || '—'}</span>
              </div>
              <div className="invoice-classic-kv">
                <span>GSTIN / UIN</span>
                <span>:</span>
                <span className="font-mono">{invoice.customerGstin || '—'}</span>
              </div>
            </div>

            <div className="invoice-classic-party-col">
              <div className="invoice-classic-kv">
                <span>Invoice No.</span>
                <span>:</span>
                <span className="fw-bold font-mono">{invoice.invoiceNo}</span>
              </div>
              <div className="invoice-classic-kv">
                <span>Dated</span>
                <span>:</span>
                <span className="fw-bold">{invoice.date}</span>
              </div>
              <div className="invoice-classic-kv">
                <span>Place of Supply</span>
                <span>:</span>
                <span>{invoice.placeOfSupply || 'Tamil Nadu (33)'}</span>
              </div>
              <div className="invoice-classic-kv">
                <span>Reverse Charge</span>
                <span>:</span>
                <span>N</span>
              </div>
              <div className="invoice-classic-kv">
                <span>Payment Mode</span>
                <span>:</span>
                <span>
                  {invoice.paymentMethod || 'Cash'} ({invoice.paymentStatus || 'Paid'})
                </span>
              </div>
              <div className="invoice-classic-kv">
                <span>Station</span>
                <span>:</span>
                <span>UTHUMALAI</span>
              </div>
            </div>
          </div>

          {/* 12/10-Column Detailed GST Goods Table */}
          <div className="invoice-classic-table-wrap">
            <table className="invoice-a4-table">
              <thead>
                <tr>
                  <th>S.N.</th>
                  <th>Description of Goods</th>
                  <th>PART NO</th>
                  <th>HSN/SAC</th>
                  <th className="text-right">Qty.</th>
                  <th>Unit</th>
                  <th className="text-right">MRP</th>
                  <th className="text-right">Before Tax</th>
                  {invoice.isInterstate ? (
                    <>
                      <th className="text-right">IGST Rate</th>
                      <th className="text-right">IGST Amt</th>
                    </>
                  ) : (
                    <>
                      <th className="text-right">CGST Rate</th>
                      <th className="text-right">CGST Amt</th>
                      <th className="text-right">SGST Rate</th>
                      <th className="text-right">SGST Amt</th>
                    </>
                  )}
                  <th className="text-right">Amount(₹)</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, idx) => {
                  const qty = Number(item.qty) || 1;
                  const unitRate = Number(item.rate ?? item.unitPrice) || 0;
                  const disc = Number(item.discount) || 0;
                  const gstRate = Number(item.gstRate) || 0;
                  const beforeTax =
                    item.taxable !== undefined
                      ? Number(item.taxable) || 0
                      : Math.max(0, qty * unitRate - disc);
                  const lineGst =
                    item.gst !== undefined
                      ? Number(item.gst) || 0
                      : Math.round(((beforeTax * gstRate) / 100) * 100) / 100;
                  const cgstAmt =
                    item.cgst !== undefined
                      ? Number(item.cgst) || 0
                      : Math.round((lineGst / 2) * 100) / 100;
                  const sgstAmt =
                    item.sgst !== undefined
                      ? Number(item.sgst) || 0
                      : Math.round((lineGst - cgstAmt) * 100) / 100;
                  const lineTotal = Number(item.total ?? item.lineTotal) || beforeTax + lineGst;
                  const halfRate = (gstRate / 2).toFixed(2);

                  return (
                    <tr key={item.id || idx}>
                      <td className="tabular-nums">{idx + 1}.</td>
                      <td>
                        <div className="fw-semibold">{item.name}</div>
                        {item.serialNumber && (
                          <div className="muted-text font-mono">
                            Battery ID: {item.serialNumber}
                          </div>
                        )}
                      </td>
                      <td className="font-mono">{item.partNumber || '—'}</td>
                      <td className="font-mono">{item.hsn || '—'}</td>
                      <td className="text-right tabular-nums">{qty}</td>
                      <td>{item.unit || 'Pcs'}</td>
                      <td className="text-right tabular-nums">
                        {item.mrp ? fmtPlain(item.mrp) : fmtPlain(unitRate)}
                      </td>
                      <td className="text-right tabular-nums">{fmtPlain(beforeTax)}</td>
                      {invoice.isInterstate ? (
                        <>
                          <td className="text-right tabular-nums">{gstRate.toFixed(2)}%</td>
                          <td className="text-right tabular-nums">{fmtPlain(lineGst)}</td>
                        </>
                      ) : (
                        <>
                          <td className="text-right tabular-nums">{halfRate}%</td>
                          <td className="text-right tabular-nums">{fmtPlain(cgstAmt)}</td>
                          <td className="text-right tabular-nums">{halfRate}%</td>
                          <td className="text-right tabular-nums">{fmtPlain(sgstAmt)}</td>
                        </>
                      )}
                      <td className="text-right tabular-nums fw-bold">{fmtPlain(lineTotal)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Grand Total Bar */}
          <div className="invoice-classic-grand-strip">
            <span>
              Grand Total &nbsp;&nbsp; {totalUnits} Unit
              {Number(invoice.roundOff || 0) !== 0
                ? ` · Round Off: ${formatCurrency(invoice.roundOff)}`
                : ''}
            </span>
            <span className="tabular-nums">{formatCurrency(invoice.grandTotal)}</span>
          </div>

          {/* Slab-wise Tax Summary */}
          <div className="invoice-classic-slab-section">
            <table className="invoice-slab-table">
              <thead>
                <tr>
                  <th>Tax Rate</th>
                  <th className="text-right">Taxable Amt.</th>
                  {invoice.isInterstate ? (
                    <th className="text-right">IGST Amt.</th>
                  ) : (
                    <>
                      <th className="text-right">CGST Amt.</th>
                      <th className="text-right">SGST Amt.</th>
                    </>
                  )}
                  <th className="text-right">Total Tax</th>
                </tr>
              </thead>
              <tbody>
                {slabSummary.map((slab) => (
                  <tr key={slab.gstRate}>
                    <td className="fw-semibold">{slab.rateLabel}</td>
                    <td className="text-right tabular-nums">{fmtPlain(slab.taxable)}</td>
                    {invoice.isInterstate ? (
                      <td className="text-right tabular-nums">{fmtPlain(slab.igst)}</td>
                    ) : (
                      <>
                        <td className="text-right tabular-nums">{fmtPlain(slab.cgst)}</td>
                        <td className="text-right tabular-nums">{fmtPlain(slab.sgst)}</td>
                      </>
                    )}
                    <td className="text-right tabular-nums fw-semibold">
                      {fmtPlain(slab.totalTax)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Amount in Words */}
          <div className="invoice-classic-words">{amountWords}</div>

          {/* Payment Reference / Bank Strip */}
          <div className="invoice-classic-bank-strip">
            <strong>Payment Info :</strong> {invoice.paymentMethod || 'Cash'} ·{' '}
            {invoice.paymentStatus || 'Paid'} · GSTIN {BUSINESS_INFO.gstin} · Ph:{' '}
            {BUSINESS_INFO.phone}
          </div>

          {/* Footer 3-Column Terms & Signature */}
          <div className="invoice-classic-footer-grid">
            <div className="invoice-classic-footer-cell">
              <div>
                <div className="fw-bold">Terms &amp; Conditions</div>
                <div>E. &amp; O.E.</div>
                <div>1. Goods once sold will not be taken back.</div>
                <div>2. No claim for electrical / breakable parts once fitted.</div>
                <div>3. Subject to &lsquo;Sankaran Kovil&rsquo; Jurisdiction only.</div>
              </div>
            </div>

            <div className="invoice-classic-footer-cell">
              <div className="fw-bold">Invoice Verification</div>
              <div>
                <div className="font-mono fw-semibold">{invoice.invoiceNo}</div>
                <div>Date: {invoice.date}</div>
                <div>Status: {invoice.paymentStatus || 'Paid'}</div>
              </div>
            </div>

            <div className="invoice-classic-footer-cell">
              <div>Receiver&apos;s Signature :</div>
              <div className="text-right">
                <div className="fw-bold">For {BUSINESS_INFO.name}</div>
                <div>Authorised Signatory</div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="invoice-thermal">
          <div className="text-center">
            <div className="fw-bold">{BUSINESS_INFO.name}</div>
            <div>
              {BUSINESS_INFO.addressLine1} {BUSINESS_INFO.addressLine2}
            </div>
            <div>Ph: {BUSINESS_INFO.phone}</div>
            <div>GSTIN: {BUSINESS_INFO.gstin}</div>
            <div className="fw-bold">TAX INVOICE (80mm)</div>
          </div>

          <div className="thermal-divider invoice-row">
            <span>Inv: {invoice.invoiceNo}</span>
            <span>Dt: {invoice.date}</span>
          </div>
          <div>Cust: {invoice.customerName}</div>

          <div className="thermal-divider stack-sm">
            {items.map((item, idx) => (
              <div key={item.id || idx}>
                <div className="fw-semibold">{item.name}</div>
                {item.serialNumber && (
                  <div className="muted-text">Battery ID: {item.serialNumber}</div>
                )}
                <div className="invoice-row">
                  <span>
                    {item.qty} {item.unit || 'Pcs'} x {formatCurrency(item.rate)} ({item.gstRate}%)
                  </span>
                  <span>{formatCurrency(item.total)}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="thermal-divider stack-sm">
            <div className="invoice-row">
              <span>Taxable</span>
              <span>{formatCurrency(invoice.taxableAmount)}</span>
            </div>
            <div className="invoice-row">
              <span>{invoice.isInterstate ? 'IGST' : 'CGST + SGST'}</span>
              <span>{formatCurrency(invoice.gstAmount)}</span>
            </div>
            <div className="invoice-row fw-bold">
              <span>GRAND TOTAL</span>
              <span>{formatCurrency(invoice.grandTotal)}</span>
            </div>
            <div className="invoice-row">
              <span>Status: {invoice.paymentStatus}</span>
              <span>Mode: {invoice.paymentMethod}</span>
            </div>
          </div>

          <div className="thermal-divider text-center">Thank you! Visit Again.</div>
        </div>
      )}
    </Modal>
  );
}
