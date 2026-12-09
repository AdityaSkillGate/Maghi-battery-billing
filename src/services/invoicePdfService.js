import { jsPDF } from 'jspdf';
import { BUSINESS_INFO } from '../utils/constants';
import { numberToIndianWords } from '../utils/numberToWords';
import { buildGstSlabSummary } from './billingService';

function fmtPlain(amount) {
  return (Number(amount) || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Generates and downloads an A4 GST Tax Invoice PDF matching the classic bordered
 * Indian wholesale/retail Tax Invoice format.
 */
export function downloadInvoicePdf(invoice) {
  if (!invoice) return;

  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 10;
  const usableW = pageWidth - margin * 2;
  const items = Array.isArray(invoice.items) ? invoice.items : [];
  const totalUnits = items.reduce((s, it) => s + (Number(it.qty) || 0), 0);
  const slabSummary = buildGstSlabSummary(items, invoice.isInterstate);

  let y = 12;

  const drawBoxLine = (yPos) => {
    doc.setDrawColor(30, 41, 59);
    doc.setLineWidth(0.3);
    doc.line(margin, yPos, margin + usableW, yPos);
  };

  // Top Seller Centered Header
  doc.setDrawColor(30, 41, 59);
  doc.setLineWidth(0.35);
  doc.line(margin, y, margin + usableW, y);
  y += 5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('TAX INVOICE', pageWidth / 2, y, { align: 'center' });

  y += 5.5;
  doc.setFontSize(14);
  doc.text(BUSINESS_INFO.name, pageWidth / 2, y, { align: 'center' });

  y += 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(BUSINESS_INFO.fullAddress, pageWidth / 2, y, {
    align: 'center',
    maxWidth: usableW - 10,
  });

  y += 4.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(`GSTIN : ${BUSINESS_INFO.gstin}   |   Tel. : ${BUSINESS_INFO.phone}`, pageWidth / 2, y, {
    align: 'center',
  });

  y += 3;
  drawBoxLine(y);

  // Party & Invoice Meta Grid
  const metaTopY = y;
  const splitX = margin + usableW * 0.54;
  y += 4.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Party Details :', margin + 2, y);
  doc.setFont('helvetica', 'normal');
  doc.text(`Invoice No. : ${invoice.invoiceNo}`, splitX + 3, y);

  y += 4.2;
  doc.setFont('helvetica', 'bold');
  doc.text(String(invoice.customerName || 'Walk-in Customer').slice(0, 42), margin + 2, y);
  doc.setFont('helvetica', 'normal');
  doc.text(`Dated : ${invoice.date}`, splitX + 3, y);

  y += 4.2;
  doc.text(String(invoice.customerAddress || 'Uthumalai – 627860, Tamil Nadu').slice(0, 48), margin + 2, y);
  doc.text(`Place of Supply : ${invoice.placeOfSupply || 'Tamil Nadu (33)'}`, splitX + 3, y);

  y += 4.2;
  doc.text(`Party Mobile No : ${invoice.customerPhone || '—'}`, margin + 2, y);
  doc.text(`Reverse Charge : N`, splitX + 3, y);

  y += 4.2;
  doc.text(`GSTIN / UIN : ${invoice.customerGstin || '—'}`, margin + 2, y);
  doc.text(
    `Payment : ${invoice.paymentMethod || 'Cash'} (${invoice.paymentStatus || 'Paid'})`,
    splitX + 3,
    y
  );

  y += 3;
  const metaBottomY = y;
  doc.line(splitX, metaTopY, splitX, metaBottomY);
  drawBoxLine(metaBottomY);

  // Column x-positions inside 190mm (margin 10 to 200)
  const drawItemsHeader = (startY) => {
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, startY, usableW, 6.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(15, 23, 42);
    doc.text('S.N', margin + 1.5, startY + 4.3);
    doc.text('Description of Goods', margin + 9, startY + 4.3);
    doc.text('PART NO', margin + 62, startY + 4.3);
    doc.text('HSN/SAC', margin + 84, startY + 4.3);
    doc.text('Qty', margin + 106, startY + 4.3, { align: 'right' });
    doc.text('Unit', margin + 108, startY + 4.3);
    doc.text('MRP', margin + 127, startY + 4.3, { align: 'right' });
    doc.text('Taxable', margin + 144, startY + 4.3, { align: 'right' });
    if (invoice.isInterstate) {
      doc.text('IGST%', margin + 157, startY + 4.3, { align: 'right' });
      doc.text('IGST', margin + 172, startY + 4.3, { align: 'right' });
    } else {
      doc.text('CGST%', margin + 154, startY + 4.3, { align: 'right' });
      doc.text('CGST', margin + 165, startY + 4.3, { align: 'right' });
      doc.text('SGST', margin + 177, startY + 4.3, { align: 'right' });
    }
    doc.text('Amount', margin + usableW - 1.5, startY + 4.3, { align: 'right' });
    return startY + 9.5;
  };

  y = drawItemsHeader(y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);

  items.forEach((item, idx) => {
    if (y > pageHeight - 62) {
      doc.addPage();
      y = drawItemsHeader(14);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
    }

    const qty = Number(item.qty) || 1;
    const unitRate = Number(item.rate ?? item.unitPrice) || 0;
    const disc = Number(item.discount) || 0;
    const gstRate = Number(item.gstRate) || 0;
    const beforeTax =
      item.taxable !== undefined ? Number(item.taxable) || 0 : Math.max(0, qty * unitRate - disc);
    const lineGst =
      item.gst !== undefined
        ? Number(item.gst) || 0
        : Math.round(((beforeTax * gstRate) / 100) * 100) / 100;
    const cgstAmt =
      item.cgst !== undefined ? Number(item.cgst) || 0 : Math.round((lineGst / 2) * 100) / 100;
    const sgstAmt =
      item.sgst !== undefined ? Number(item.sgst) || 0 : Math.round((lineGst - cgstAmt) * 100) / 100;
    const lineTotal = Number(item.total ?? item.lineTotal) || beforeTax + lineGst;

    doc.text(`${idx + 1}.`, margin + 1.5, y);
    doc.text(String(item.name || '').slice(0, 30), margin + 9, y);
    doc.text(String(item.partNumber || '—').slice(0, 14), margin + 62, y);
    doc.text(String(item.hsn || '—').slice(0, 10), margin + 84, y);
    doc.text(String(qty), margin + 106, y, { align: 'right' });
    doc.text(String(item.unit || 'Pcs'), margin + 108, y);
    doc.text(fmtPlain(item.mrp || unitRate), margin + 127, y, { align: 'right' });
    doc.text(fmtPlain(beforeTax), margin + 144, y, { align: 'right' });
    if (invoice.isInterstate) {
      doc.text(`${gstRate}%`, margin + 157, y, { align: 'right' });
      doc.text(fmtPlain(lineGst), margin + 172, y, { align: 'right' });
    } else {
      doc.text(`${(gstRate / 2).toFixed(1)}%`, margin + 154, y, { align: 'right' });
      doc.text(fmtPlain(cgstAmt), margin + 165, y, { align: 'right' });
      doc.text(fmtPlain(sgstAmt), margin + 177, y, { align: 'right' });
    }
    doc.setFont('helvetica', 'bold');
    doc.text(fmtPlain(lineTotal), margin + usableW - 1.5, y, { align: 'right' });
    doc.setFont('helvetica', 'normal');

    if (item.serialNumber) {
      y += 3.6;
      doc.setFontSize(6.8);
      doc.setTextColor(71, 85, 105);
      doc.text(`Battery ID: ${String(item.serialNumber).slice(0, 34)}`, margin + 9, y);
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
    }

    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y + 1.8, margin + usableW, y + 1.8);
    y += 5.5;
  });

  // Grand Total Strip
  drawBoxLine(y - 2);
  y += 2.5;
  doc.setFillColor(248, 250, 252);
  doc.rect(margin, y - 4, usableW, 6.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(`Grand Total    ${totalUnits} Unit`, margin + 52, y + 0.3);
  doc.text(`Rs. ${fmtPlain(invoice.grandTotal)}`, margin + usableW - 2, y + 0.3, {
    align: 'right',
  });
  y += 5;

  // Tax Rate Summary Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('Tax Rate', margin + 2, y + 3);
  doc.text('Taxable Amt.', margin + 38, y + 3, { align: 'right' });
  if (invoice.isInterstate) {
    doc.text('IGST Amt.', margin + 66, y + 3, { align: 'right' });
  } else {
    doc.text('CGST Amt.', margin + 60, y + 3, { align: 'right' });
    doc.text('SGST Amt.', margin + 82, y + 3, { align: 'right' });
  }
  doc.text('Total Tax', margin + 106, y + 3, { align: 'right' });
  y += 4.5;
  drawBoxLine(y);
  y += 3.5;

  doc.setFont('helvetica', 'normal');
  slabSummary.forEach((slab) => {
    doc.text(slab.rateLabel, margin + 2, y);
    doc.text(fmtPlain(slab.taxable), margin + 38, y, { align: 'right' });
    if (invoice.isInterstate) {
      doc.text(fmtPlain(slab.igst), margin + 66, y, { align: 'right' });
    } else {
      doc.text(fmtPlain(slab.cgst), margin + 60, y, { align: 'right' });
      doc.text(fmtPlain(slab.sgst), margin + 82, y, { align: 'right' });
    }
    doc.text(fmtPlain(slab.totalTax), margin + 106, y, { align: 'right' });
    y += 4;
  });

  drawBoxLine(y);
  y += 4.5;

  // Amount in Words + Payment Strip
  const words = invoice.amountInWords || numberToIndianWords(invoice.grandTotal);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(words, margin + 2, y, { maxWidth: usableW - 4 });
  y += 4.5;
  drawBoxLine(y);
  y += 4.2;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.text(
    `Payment Mode : ${invoice.paymentMethod || 'Cash'} (${invoice.paymentStatus || 'Paid'})   |   GSTIN : ${BUSINESS_INFO.gstin}   |   Tel : ${BUSINESS_INFO.phone}`,
    margin + 2,
    y
  );
  y += 3;
  drawBoxLine(y);

  // Footer Terms & Signature
  const footerTop = y;
  y += 4.2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('Terms & Conditions', margin + 2, y);
  doc.text("Receiver's Signature :", margin + 96, y);
  doc.text(`For ${BUSINESS_INFO.name}`, margin + usableW - 2, y, { align: 'right' });

  y += 3.8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.text('E. & O.E.', margin + 2, y);
  y += 3.3;
  doc.text('1. Goods once sold will not be taken back.', margin + 2, y);
  y += 3.3;
  doc.text("2. Subject to 'Sankaran Kovil' Jurisdiction only.", margin + 2, y);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.text('Authorised Signatory', margin + usableW - 2, y + 3, { align: 'right' });

  const footerBottom = y + 6;
  drawBoxLine(footerBottom);
  doc.line(margin, 12, margin, footerBottom);
  doc.line(margin + usableW, 12, margin + usableW, footerBottom);
  doc.line(margin + 93, footerTop, margin + 93, footerBottom);

  doc.save(`${String(invoice.invoiceNo || 'invoice').replace(/[^a-zA-Z0-9-_]/g, '_')}.pdf`);
}
