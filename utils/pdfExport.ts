import jsPDF from 'jspdf';
import autoTable, { CellHookData, UserOptions } from 'jspdf-autotable';
import { amountToWords, parseLocalDate } from './helpers';
import { WHITE_LOGO_DATA_URL } from './logoAssets';

export interface PdfSummaryItem {
  label: string;
  value: string;
}

export interface PdfColumn {
  header: string;
  align?: 'left' | 'right' | 'center';
  width?: number; // mm
}

export interface PdfTableSection {
  sectionTitle?: string;
  columns: PdfColumn[];
  rows: (string | number)[][];
  foot?: (string | number)[][];
}

export interface PdfDocumentOptions {
  filename: string;
  title: string;
  subtitle?: string;
  orientation?: 'portrait' | 'landscape';
  infoGrid?: PdfSummaryItem[];
  summary?: PdfSummaryItem[];
  sections: PdfTableSection[];
  callout?: { label: string; value: string };
}

export const formatPdfCurrency = (amount: number): string => {
  const num = Number(amount) || 0;
  const formatted = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 0,
  }).format(Math.round(Math.abs(num)));
  return `${num < 0 ? '-' : ''}Rs. ${formatted}`;
};

export const formatPdfDate = (dateStr: string): string => {
  if (!dateStr) return '-';
  const d = parseLocalDate(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
};

export const formatPdfShortDate = (dateStr: string): string => {
  if (!dateStr) return '-';
  const d = parseLocalDate(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = String(d.getFullYear()).slice(-2);
  return `${dd}-${mm}-${yy}`;
};

export const exportVectorPDF = (options: PdfDocumentOptions): void => {
  const orientation = options.orientation || 'portrait';
  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2;
  let cursorY = 14;

  // --- PAGE 1 LETTERHEAD ---
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.7);
  doc.line(marginX, cursorY - 4, pageWidth - marginX, cursorY - 4);

  try {
    doc.addImage(WHITE_LOGO_DATA_URL, 'PNG', marginX, cursorY - 2, 13, 13);
  } catch (_) {}

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text('CONTINENTAL HEIGHTS B WING', pageWidth / 2, cursorY + 2, { align: 'center' });

  cursorY += 7;
  doc.setFontSize(11);
  doc.setTextColor(30, 41, 59);
  doc.text(options.title.toUpperCase(), pageWidth / 2, cursorY + 1, { align: 'center' });

  if (options.subtitle) {
    cursorY += 5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text(options.subtitle, pageWidth / 2, cursorY + 1, { align: 'center' });
  }

  cursorY += 4;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.4);
  doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
  cursorY += 5;

  // --- OPTIONAL DETAILS GRID (e.g. Flat Statement Profile) ---
  if (options.infoGrid && options.infoGrid.length > 0) {
    const cols = 2;
    const rowsCount = Math.ceil(options.infoGrid.length / cols);
    const cellW = contentWidth / cols;
    const rowH = 11.5;
    const boxTotalH = rowsCount * rowH + 2;

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.rect(marginX, cursorY, contentWidth, boxTotalH, 'FD');

    options.infoGrid.forEach((item, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      const x = marginX + c * cellW + 3.5;
      const y = cursorY + 4.5 + r * rowH;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text(item.label.toUpperCase(), x, y);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(15, 23, 42);
      const truncated = doc.splitTextToSize(item.value || '-', cellW - 7)[0] || '-';
      doc.text(truncated, x, y + 4.2);
    });

    cursorY += boxTotalH + 4;
  }

  // --- SUMMARY KPI BOXES ---
  if (options.summary && options.summary.length > 0) {
    const gap = 3;
    const count = options.summary.length;
    const boxWidth = (contentWidth - gap * (count - 1)) / count;
    const boxHeight = 13;

    options.summary.forEach((item, idx) => {
      const x = marginX + idx * (boxWidth + gap);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.25);
      doc.rect(x, cursorY, boxWidth, boxHeight, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text(item.label.toUpperCase(), x + boxWidth / 2, cursorY + 4.5, { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text(item.value, x + boxWidth / 2, cursorY + 10, { align: 'center' });
    });

    cursorY += boxHeight + 5;
  }

  // --- SECTIONS / TABLES ---
  options.sections.forEach((section, sIdx) => {
    if (section.sectionTitle) {
      if (cursorY > pageHeight - 30) {
        doc.addPage();
        cursorY = 20;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text(section.sectionTitle.toUpperCase(), marginX, cursorY);
      cursorY += 2.5;
    }

    const columnStyles: Record<number, any> = {};
    section.columns.forEach((col, cIdx) => {
      columnStyles[cIdx] = {
        halign: col.align || 'left',
        ...(col.width ? { cellWidth: col.width } : {}),
      };
    });

    const tableOptions: UserOptions = {
      startY: cursorY,
      margin: { top: 18, bottom: 18, left: marginX, right: marginX },
      head: [section.columns.map(c => c.header)],
      body: section.rows.length > 0 ? section.rows : [['No records found.']],
      ...(section.foot && section.foot.length > 0 ? { foot: section.foot } : {}),
      showHead: 'everyPage',
      showFoot: 'lastPage',
      theme: 'grid',
      rowPageBreak: 'avoid',
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        textColor: [15, 23, 42],
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
        cellPadding: { top: 2.2, right: 2.5, bottom: 2.2, left: 2.5 },
        overflow: 'linebreak',
        valign: 'middle',
      },
      headStyles: {
        fillColor: [30, 41, 59],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8,
        lineColor: [30, 41, 59],
      },
      footStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        fontSize: 8.5,
        lineColor: [148, 163, 184],
        lineWidth: 0.3,
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      columnStyles,
      didParseCell: (data: CellHookData) => {
        if (section.rows.length === 0 && data.section === 'body') {
          data.cell.colSpan = section.columns.length;
          data.cell.styles.halign = 'center';
          data.cell.styles.fontStyle = 'italic';
          data.cell.styles.textColor = [100, 116, 139];
        }
        // Align head & foot cells to match column alignment
        const colAlign = section.columns[data.column.index]?.align;
        if (colAlign && (data.section === 'head' || data.section === 'foot')) {
          data.cell.styles.halign = colAlign;
        }
      },
    };

    autoTable(doc, tableOptions);
    cursorY = ((doc as any).lastAutoTable?.finalY || cursorY) + (sIdx < options.sections.length - 1 ? 7 : 5);
  });

  // --- OPTIONAL CALLOUT BOX (e.g. Audit Surplus/Deficit) ---
  if (options.callout) {
    if (cursorY > pageHeight - 30) {
      doc.addPage();
      cursorY = 20;
    }
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.35);
    doc.rect(marginX, cursorY, contentWidth, 11, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(options.callout.label.toUpperCase(), marginX + 4, cursorY + 7);
    doc.setFontSize(11);
    doc.text(options.callout.value, pageWidth - marginX - 4, cursorY + 7, { align: 'right' });
    cursorY += 16;
  }

  // --- RUNNING HEADERS (PAGES 2+) & FOOTERS (ALL PAGES) ---
  const totalPages = doc.getNumberOfPages();
  const generatedAt = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);

    if (i > 1) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `CONTINENTAL HEIGHTS B WING  |  ${options.title.toUpperCase()}`,
        marginX,
        10
      );
      if (options.subtitle) {
        doc.setFont('helvetica', 'normal');
        doc.text(options.subtitle, pageWidth - marginX, 10, { align: 'right' });
      }
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.25);
      doc.line(marginX, 12.5, pageWidth - marginX, 12.5);
    }

    // Bottom footer rule & text
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Generated on ${generatedAt}  |  Continental Heights B Wing Manager`,
      marginX,
      pageHeight - 8.5
    );
    doc.setFont('helvetica', 'bold');
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - marginX, pageHeight - 8.5, {
      align: 'right',
    });
  }

  doc.save(options.filename);
};

export interface ReceiptPdfInput {
  receiptNo: number;
  date: string;
  amount: number;
  name: string;
  flat: string;
  mobile?: string;
  paymentMode: 'CASH' | 'BANK';
  isDuplicate?: boolean;
  remarks?: string;
  invoiceIds?: string;
  breakdownText?: string;
}

export const exportReceiptPDF = (data: ReceiptPdfInput): void => {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a5',
    compress: true,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2;
  let y = 14;

  // Top blue accent bar
  doc.setFillColor(37, 99, 235);
  doc.rect(0, 0, pageWidth, 4, 'F');

  try {
    doc.addImage(WHITE_LOGO_DATA_URL, 'PNG', marginX, y - 4, 13, 13);
  } catch (_) {}

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text('CONTINENTAL HEIGHTS B WING', pageWidth / 2, y, { align: 'center' });

  y += 5;
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text('OFFICIAL MAINTENANCE & PARKING RECEIPT', pageWidth / 2, y, { align: 'center' });

  if (data.isDuplicate) {
    y += 4;
    doc.setFontSize(8);
    doc.setTextColor(180, 83, 9);
    doc.text('[ DUPLICATE COPY ]', pageWidth / 2, y, { align: 'center' });
  }

  y += 4;
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.4);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 6;

  // Amount highlight box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(marginX, y, contentWidth, 24, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('AMOUNT RECEIVED', pageWidth / 2, y + 6, { align: 'center' });

  doc.setFontSize(17);
  doc.setTextColor(15, 23, 42);
  doc.text(formatPdfCurrency(data.amount), pageWidth / 2, y + 14.5, { align: 'center' });

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  const words = amountToWords(data.amount) || `${formatPdfCurrency(data.amount)} Only`;
  doc.text(words, pageWidth / 2, y + 20.5, { align: 'center', maxWidth: contentWidth - 8 });

  y += 30;

  const drawRow = (label: string, value: string) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(100, 116, 139);
    doc.text(label, marginX, y);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    const wrapped = doc.splitTextToSize(value || '-', contentWidth * 0.62);
    doc.text(wrapped, pageWidth - marginX, y, { align: 'right' });

    const rowHeight = Math.max(7.5, wrapped.length * 4.5 + 3);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(marginX, y + rowHeight - 2.5, pageWidth - marginX, y + rowHeight - 2.5);
    y += rowHeight;
  };

  drawRow('Receipt No', `#${data.receiptNo}`);
  drawRow('Date', data.date);
  if (data.invoiceIds) {
    drawRow('Against Invoice', data.invoiceIds);
  }
  drawRow('Flat No', data.flat);
  drawRow('Received From', data.name);
  drawRow('Payment Period', data.remarks || 'Maintenance');
  drawRow('Payment Mode', data.paymentMode === 'BANK' ? 'Bank Transfer / UPI' : 'Cash');

  // Charges Breakup if provided
  const lines = (data.breakdownText || '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length > 0) {
    y += 2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text('CHARGES BREAKUP', marginX, y);
    y += 4.5;
    lines.forEach((line) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(30, 41, 59);
      doc.text(`• ${line}`, marginX + 2, y, { maxWidth: contentWidth - 4 });
      y += 4.5;
    });
  }

  // PAID badge
  y += 6;
  doc.setFillColor(240, 253, 244);
  doc.setDrawColor(21, 128, 61);
  doc.setLineWidth(0.6);
  doc.roundedRect(pageWidth - marginX - 30, y, 30, 10, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(21, 128, 61);
  doc.text('PAID', pageWidth - marginX - 15, y + 6.8, { align: 'center' });

  // Signature Footer
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.line(marginX, pageHeight - 18, pageWidth - marginX, pageHeight - 18);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('Authorized Signature', pageWidth - marginX, pageHeight - 12, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.text('Computer Generated Receipt • Continental Heights B Wing', marginX, pageHeight - 12);

  const safeFlat = (data.flat || '').replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`Receipt_${data.receiptNo}_${safeFlat}.pdf`);
};

export interface IndividualDemandPdfInput {
  invoiceNo?: string;
  monthStr: string;
  monthLabel: string;
  issueDate?: string;
  dueDate?: string;
  flatNumber: string;
  ownerName: string;
  isRented?: boolean;
  maintenanceAmount: number;
  parking2WAmount: number;
  paidAmount: number;
  previousArrears: number;
  breakdown: { monthName: string; amount: number; year: number }[];
  totalPayable: number;
  notes?: string;
}

export const exportIndividualDemandPDF = (item: IndividualDemandPdfInput): void => {
  const grossCurrent = item.maintenanceAmount + item.parking2WAmount;
  const currentDue = Math.max(0, grossCurrent - item.paidAmount);

  const rows: (string | number)[][] = [
    [
      `Monthly Maintenance (${item.isRented ? 'Rented Flat' : 'Owner Staying'})`,
      formatPdfCurrency(item.maintenanceAmount),
    ],
  ];
  if (item.parking2WAmount > 0) {
    rows.push(['2-Wheeler Parking Charge', formatPdfCurrency(item.parking2WAmount)]);
  }
  if (item.paidAmount > 0) {
    rows.push([`Less: Advance / Already Paid for ${item.monthLabel}`, `- ${formatPdfCurrency(item.paidAmount)}`]);
  }
  if (item.previousArrears > 0) {
    const arrearsNote = item.breakdown.length > 0
      ? `Previous Pending Arrears (${item.breakdown.map((b) => `${b.monthName} ${b.year}: ${formatPdfCurrency(b.amount)}`).join(', ')})`
      : 'Previous Pending Arrears';
    rows.push([arrearsNote, formatPdfCurrency(item.previousArrears)]);
  }

  const infoGrid: PdfSummaryItem[] = [
    { label: 'Flat Number', value: item.flatNumber },
    { label: 'Invoice / Demand No', value: item.invoiceNo || `DEMAND-${item.monthStr}` },
    { label: 'Member Name', value: item.ownerName || '-' },
    { label: 'Occupancy Rate', value: item.isRented ? 'Rented (Rs. 2,800/mo)' : 'Owner (Rs. 2,500/mo)' },
    { label: 'Bill Issue Date', value: item.issueDate ? formatPdfDate(item.issueDate) : `01 ${item.monthLabel}` },
    { label: 'Payment Due Date', value: item.dueDate ? formatPdfDate(item.dueDate) : `10 ${item.monthLabel}` },
  ];

  const safeFlat = item.flatNumber.replace(/[^a-zA-Z0-9_-]/g, '_');
  exportVectorPDF({
    filename: `Demand_${item.monthStr}_${safeFlat}.pdf`,
    title: 'Monthly Maintenance & Parking Demand Note',
    subtitle: `Billing Period: ${item.monthLabel}`,
    infoGrid,
    summary: [
      { label: 'Net Current Month', value: formatPdfCurrency(currentDue) },
      { label: 'Previous Arrears', value: formatPdfCurrency(item.previousArrears) },
      { label: 'Total Payable', value: formatPdfCurrency(item.totalPayable) },
    ],
    sections: [
      {
        sectionTitle: 'Charge Details',
        columns: [
          { header: 'Description' },
          { header: 'Amount', width: 42, align: 'right' },
        ],
        rows,
        foot: [['TOTAL PAYABLE BY 10TH OF MONTH', formatPdfCurrency(item.totalPayable)]],
      },
    ],
    callout: item.notes
      ? { label: 'Note', value: item.notes }
      : { label: 'Office Timings: 8:00 PM to 10:00 PM', value: item.totalPayable <= 0 ? 'NO DUES' : `DUE: ${formatPdfCurrency(item.totalPayable)}` },
  });
};

export interface ConsolidatedDemandRow {
  flatNumber: string;
  ownerName: string;
  invoiceNo?: string;
  isRented?: boolean;
  maintenanceAmount: number;
  parking2WAmount: number;
  paidAmount: number;
  previousArrears: number;
  currentDue: number;
  totalPayable: number;
  statusLabel: string;
}

export const exportConsolidatedDemandPDF = (options: {
  monthStr: string;
  monthLabel: string;
  rows: ConsolidatedDemandRow[];
}): void => {
  const totalMaint = options.rows.reduce((s, r) => s + r.maintenanceAmount, 0);
  const totalPark = options.rows.reduce((s, r) => s + r.parking2WAmount, 0);
  const totalPaid = options.rows.reduce((s, r) => s + r.paidAmount, 0);
  const totalArrears = options.rows.reduce((s, r) => s + r.previousArrears, 0);
  const totalCurrent = options.rows.reduce((s, r) => s + r.currentDue, 0);
  const grandTotal = options.rows.reduce((s, r) => s + r.totalPayable, 0);

  exportVectorPDF({
    filename: `All_Flats_Demand_${options.monthStr}.pdf`,
    title: 'Monthly Demand Notice & Consolidated Invoices',
    subtitle: `Billing Month: ${options.monthLabel}  |  Generated on 1st of Month  |  Due by 10th`,
    orientation: 'landscape',
    summary: [
      { label: 'Maintenance + 2W Park', value: formatPdfCurrency(totalMaint + totalPark) },
      { label: 'Pre-Paid / Credits', value: formatPdfCurrency(totalPaid) },
      { label: 'Previous Arrears', value: formatPdfCurrency(totalArrears) },
      { label: 'Total Receivable', value: formatPdfCurrency(grandTotal) },
    ],
    sections: [
      {
        columns: [
          { header: 'Flat', width: 20 },
          { header: 'Invoice No.', width: 32 },
          { header: 'Owner / Member' },
          { header: 'Maint.', width: 24, align: 'right' },
          { header: '2W Park', width: 22, align: 'right' },
          { header: 'Paid/Cr', width: 24, align: 'right' },
          { header: 'Arrears', width: 24, align: 'right' },
          { header: 'Net Cur.', width: 24, align: 'right' },
          { header: 'Total Due', width: 28, align: 'right' },
          { header: 'Status', width: 22, align: 'center' },
        ],
        rows: options.rows.map((r) => [
          r.flatNumber,
          r.invoiceNo || '-',
          `${r.ownerName || '-'}${r.isRented ? ' (R)' : ''}`,
          formatPdfCurrency(r.maintenanceAmount),
          r.parking2WAmount > 0 ? formatPdfCurrency(r.parking2WAmount) : '-',
          r.paidAmount > 0 ? formatPdfCurrency(r.paidAmount) : '-',
          r.previousArrears > 0 ? formatPdfCurrency(r.previousArrears) : '-',
          r.currentDue > 0 ? formatPdfCurrency(r.currentDue) : '-',
          formatPdfCurrency(r.totalPayable),
          r.statusLabel,
        ]),
        foot: [
          [
            '',
            `${options.rows.length} Flats`,
            'GRAND TOTAL',
            formatPdfCurrency(totalMaint),
            formatPdfCurrency(totalPark),
            formatPdfCurrency(totalPaid),
            formatPdfCurrency(totalArrears),
            formatPdfCurrency(totalCurrent),
            formatPdfCurrency(grandTotal),
            '',
          ],
        ],
      },
    ],
  });
};
