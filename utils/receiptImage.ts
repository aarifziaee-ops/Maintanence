import { amountToWords, formatCurrency } from './helpers';
import { WHITE_LOGO_DATA_URL } from './logoAssets';

let cachedLogoImg: HTMLImageElement | null = null;
const ensureLogoImage = (): Promise<HTMLImageElement | null> => {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return Promise.resolve(null);
  if (cachedLogoImg && cachedLogoImg.complete && cachedLogoImg.naturalWidth > 0) {
    return Promise.resolve(cachedLogoImg);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      cachedLogoImg = img;
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = WHITE_LOGO_DATA_URL;
  });
};
if (typeof window !== 'undefined') {
  ensureLogoImage();
}

export interface ReceiptData {
  receiptNo: number;
  date: string;
  amount: number;
  name: string;
  flat: string;
  mobile: string;
  paymentMode: 'CASH' | 'BANK';
  isDuplicate?: boolean;
  remarks?: string;
  rawDate?: string;
  invoiceIds?: string;
  breakdownText?: string;
}

/**
 * Creates a pixel-perfect high-DPI HTML5 canvas of the exact society maintenance receipt.
 * This guarantees 100% consistent, crisp, pure-white styling regardless of dark mode or browser quirks.
 */
export const drawReceiptToCanvas = (data: ReceiptData): HTMLCanvasElement => {
  const canvas = document.createElement('canvas');
  const scale = 2; // High-resolution retina scale
  const width = 420;
  const minHeight = 580;

  // Measure text and calculate height dynamically
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const hasExtraRemarks = data.remarks && data.remarks.trim() !== '' && !data.remarks.toLowerCase().includes('payment for');
  const breakdownLines = (data.breakdownText || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const extraHeight =
    (hasExtraRemarks ? 28 : 0) +
    (data.invoiceIds ? 28 : 0) +
    (breakdownLines.length > 0 ? 18 + breakdownLines.length * 16 : 0);
  const totalHeight = minHeight + extraHeight;

  canvas.width = width * scale;
  canvas.height = totalHeight * scale;
  ctx.scale(scale, scale);

  // 1. Background (Pure White Paper)
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, totalHeight);

  // Subtle outer border
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.strokeRect(0, 0, width, totalHeight);

  // 2. Top Blue Accent Bar
  ctx.fillStyle = '#2563eb';
  ctx.fillRect(0, 0, width, 6);

  // Watermark if Duplicate
  if (data.isDuplicate) {
    ctx.save();
    ctx.translate(width / 2, totalHeight / 2);
    ctx.rotate((-18 * Math.PI) / 180);
    ctx.font = '900 48px sans-serif';
    ctx.fillStyle = 'rgba(15, 23, 42, 0.06)';
    ctx.textAlign = 'center';
    ctx.fillText('DUPLICATE', 0, 0);
    ctx.restore();
  }

  // 3. Header Section
  if (cachedLogoImg && cachedLogoImg.complete && cachedLogoImg.naturalWidth > 0) {
    ctx.drawImage(cachedLogoImg, 24, 16, 40, 40);
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0f172a';
  ctx.font = '900 18px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText('CONTINENTAL HEIGHTS', width / 2 + 10, 38);

  ctx.fillStyle = '#64748b';
  ctx.font = '700 10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText('B WING • MAINTENANCE RECEIPT', width / 2 + 10, 54);

  // Header Divider
  ctx.strokeStyle = '#f1f5f9';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(24, 66);
  ctx.lineTo(width - 24, 66);
  ctx.stroke();

  // 4. Amount Box
  const amtBoxY = 78;
  const amtBoxH = 68;
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  if (ctx.roundRect) {
    ctx.roundRect(24, amtBoxY, width - 48, amtBoxH, 12);
  } else {
    ctx.rect(24, amtBoxY, width - 48, amtBoxH);
  }
  ctx.fill();
  ctx.strokeStyle = '#f1f5f9';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#94a3b8';
  ctx.font = '800 9px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText('AMOUNT PAID', width / 2, amtBoxY + 18);

  ctx.fillStyle = '#0f172a';
  ctx.font = '900 24px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText(formatCurrency(data.amount), width / 2, amtBoxY + 44);

  ctx.fillStyle = '#64748b';
  ctx.font = 'italic 500 8.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText(amountToWords(data.amount), width / 2, amtBoxY + 58);

  // 5. Details Section
  let currentY = 168;
  const rowLeft = 28;
  const rowRight = width - 28;

  const drawDetailRow = (label: string, value: string, isLarge: boolean = false, isBold: boolean = true) => {
    // Label
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748b';
    ctx.font = '500 11.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText(label, rowLeft, currentY);

    // Value
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0f172a';
    if (isLarge) {
      ctx.font = '900 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    } else if (isBold) {
      ctx.font = '700 12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    } else {
      ctx.font = '500 12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    }

    // Handle long text wrapping if necessary
    const maxWidth = 210;
    ctx.fillText(value, rowRight, currentY, maxWidth);

    // Dashed Divider
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(rowLeft, currentY + 7);
    ctx.lineTo(rowRight, currentY + 7);
    ctx.stroke();
    ctx.restore();

    currentY += 28;
  };

  drawDetailRow('Receipt No', `#${data.receiptNo}`, true);
  drawDetailRow('Date', data.date);
  if (data.invoiceIds) {
    drawDetailRow('Against Invoice', data.invoiceIds);
  }
  drawDetailRow('Flat No', data.flat, false, true);
  drawDetailRow('Received From', data.name);
  drawDetailRow('Payment Period', data.remarks || 'Current Maintenance');

  if (hasExtraRemarks && data.remarks) {
    drawDetailRow('Remarks', data.remarks);
  }

  if (breakdownLines.length > 0) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748b';
    ctx.font = '700 10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText('CHARGES BREAKUP', rowLeft, currentY - 4);
    currentY += 12;
    breakdownLines.forEach((line) => {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#334155';
      ctx.font = '600 10.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText(`• ${line}`, rowLeft + 6, currentY, width - 64);
      currentY += 16;
    });
    currentY += 6;
  }

  drawDetailRow('Payment Mode', data.paymentMode === 'BANK' ? 'BANK TRF' : 'CASH');

  // 6. Status Stamp (PAID)
  ctx.textAlign = 'left';
  ctx.fillStyle = '#64748b';
  ctx.font = '500 12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText('Status', rowLeft, currentY + 14);

  ctx.save();
  ctx.translate(rowRight - 55, currentY + 8);
  ctx.rotate((-8 * Math.PI) / 180);

  // Stamp box
  ctx.fillStyle = '#f0fdf4';
  ctx.fillRect(-45, -16, 90, 32);
  ctx.strokeStyle = '#15803d';
  ctx.lineWidth = 3;
  ctx.strokeRect(-45, -16, 90, 32);

  // Stamp inner border
  ctx.strokeStyle = '#15803d';
  ctx.lineWidth = 1;
  ctx.strokeRect(-41, -12, 82, 24);

  // Stamp text
  ctx.textAlign = 'center';
  ctx.fillStyle = '#15803d';
  ctx.font = '900 18px serif';
  ctx.fillText('PAID', 0, 6);
  ctx.restore();

  currentY += 50;

  // 7. Footer Section
  ctx.strokeStyle = '#f1f5f9';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(24, currentY);
  ctx.lineTo(width - 24, currentY);
  ctx.stroke();

  currentY += 24;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 8.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText('AUTHORIZED SIGNATURE', width / 2, currentY);

  currentY += 16;
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '500 7.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText('Computer Generated Receipt', width / 2, currentY);

  return canvas;
};

/**
 * Converts canvas to Blob safely across all platforms.
 */
export const getReceiptBlob = async (data: ReceiptData): Promise<Blob | null> => {
  await ensureLogoImage();
  const canvas = drawReceiptToCanvas(data);
  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      resolve(blob);
    }, 'image/png');
  });
};

/**
 * Downloads receipt PNG image directly to user device.
 */
export const downloadReceiptPNG = async (data: ReceiptData): Promise<boolean> => {
  try {
    const blob = await getReceiptBlob(data);
    if (!blob) return false;

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeFlat = (data.flat || '').replace(/[^a-zA-Z0-9_-]/g, '_');
    link.href = url;
    link.download = `Receipt_${data.receiptNo}_Flat_${safeFlat}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return true;
  } catch (e) {
    console.error('Download receipt failed', e);
    return false;
  }
};
