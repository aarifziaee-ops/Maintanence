import jsPDF from 'jspdf';
import autoTable, { CellHookData, UserOptions } from 'jspdf-autotable';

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
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
};

export const formatPdfShortDate = (dateStr: string): string => {
  if (!dateStr) return '-';
  const d = new Date(dateStr);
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
