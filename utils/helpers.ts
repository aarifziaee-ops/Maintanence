
import { BUILDING_NAME, MAINTENANCE_AMOUNT } from '../constants';
import { BillingSettings, Flat, Transaction } from '../types';

export const DEFAULT_BILLING_SETTINGS: BillingSettings = {
  parking2WRate: 100,
  parking2WEffectiveMonth: '2027-01',
  invoiceStartMonth: '2027-01',
  lastInvoiceSeq: 0,
};

export const calculateMaintenanceForMonth = (flat: { isRented?: boolean }, year: number, month: number): number => {
  if (year === 2025 && month === 11) {
    return 500;
  }
  if (year < 2026 || (year === 2026 && month < 4)) {
    return 2000;
  }
  return flat.isRented ? 2800 : 2500;
};

export const calculateParking2WForMonth = (
  flat: Partial<Flat> | undefined,
  year: number,
  month: number,
  settings?: BillingSettings
): number => {
  if (!flat || !flat.parking2WActive) return 0;
  const monthStr = `${year}-${String(month).padStart(2, '0')}`;
  const effective = settings?.parking2WEffectiveMonth || DEFAULT_BILLING_SETTINGS.parking2WEffectiveMonth;
  if (monthStr < effective) return 0;
  if (flat.parking2WStartMonth && monthStr < flat.parking2WStartMonth) return 0;
  if (flat.parking2WEndMonth && monthStr > flat.parking2WEndMonth) return 0;
  const rate = Number(settings?.parking2WRate ?? DEFAULT_BILLING_SETTINGS.parking2WRate);
  return isNaN(rate) || rate < 0 ? 0 : rate;
};

export const calculateTotalDueForMonth = (
  flat: Partial<Flat> & { isRented?: boolean },
  year: number,
  month: number,
  settings?: BillingSettings
): number => {
  return calculateMaintenanceForMonth(flat, year, month) + calculateParking2WForMonth(flat, year, month, settings);
};

export const computeAdvanceCreditForMonth = (
  flat: Flat,
  targetMonthStr: string,
  transactions: Transaction[]
): number => {
  let credit = 0;
  for (const t of transactions) {
    if (t.flatId !== flat.id && t.flatNumber !== flat.flatNumber) continue;
    // Skip transactions already explicitly linked to invoices to avoid double counting
    if (t.invoiceIds && t.invoiceIds.trim()) continue;
    const covered = parseMonthsFromRemarks(t.remarks, t.date);
    if (!covered.includes(targetMonthStr)) continue;
    if (covered.length === 1) {
      credit += Number(t.amount) || 0;
    } else {
      const weights = covered.map((mStr) => {
        const [y, m] = mStr.split('-');
        return calculateMaintenanceForMonth(flat, parseInt(y, 10), parseInt(m, 10));
      });
      const totalWeight = weights.reduce((a, b) => a + b, 0);
      const targetIdx = covered.indexOf(targetMonthStr);
      if (totalWeight > 0 && targetIdx !== -1) {
        credit += Math.round((Number(t.amount) || 0) * (weights[targetIdx] / totalWeight));
      } else {
        credit += Math.round((Number(t.amount) || 0) / covered.length);
      }
    }
  }
  return credit;
};

export const calculateExpectedTotalBefore = (flat: { isRented?: boolean }, epochYear: number, epochMonth: number, targetYear: number, targetMonth: number): number => {
  let total = 0;
  let currYear = epochYear;
  let currMonth = epochMonth;
  
  while (currYear < targetYear || (currYear === targetYear && currMonth < targetMonth)) {
    total += calculateMaintenanceForMonth(flat, currYear, currMonth);
    currMonth++;
    if (currMonth > 12) {
      currMonth = 1;
      currYear++;
    }
  }
  return total;
};

export const formatCurrency = (amount: number): string => {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
};

export const parseLocalDate = (dateString: string): Date => {
  if (!dateString) return new Date(NaN);
  const trimmed = dateString.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return new Date(`${trimmed}T12:00:00`);
  }
  return new Date(trimmed);
};

export const formatDate = (dateString: string): string => {
  if (!dateString) return '';
  const date = parseLocalDate(dateString);
  if (isNaN(date.getTime())) return 'Invalid Date';
  
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(date);
  } catch (error) {
    return 'Invalid Date';
  }
};

export const formatMonthYear = (dateString: string): string => {
  if (!dateString) return '';
  const date = parseLocalDate(dateString);
  if (isNaN(date.getTime())) return '';
  
  try {
    return new Intl.DateTimeFormat('en-IN', {
      month: 'long',
      year: 'numeric',
    }).format(date);
  } catch (error) {
    return '';
  }
};

export const shiftMonthString = (monthStr: string, delta: number): string => {
  const parts = (monthStr || '').split('-');
  if (parts.length !== 2) return monthStr;
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  if (isNaN(year) || isNaN(month)) return monthStr;
  const totalMonths = year * 12 + (month - 1) + delta;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = ((totalMonths % 12) + 12) % 12 + 1;
  return `${nextYear}-${String(nextMonth).padStart(2, '0')}`;
};

export const formatMonthLabel = (
  monthStr: string,
  options: { month?: 'long' | 'short'; includeYear?: boolean } = {}
): string => {
  const { month = 'long', includeYear = true } = options;
  const parts = (monthStr || '').split('-');
  if (parts.length !== 2) return monthStr;
  const year = parseInt(parts[0], 10);
  const monthNum = parseInt(parts[1], 10);
  if (isNaN(year) || isNaN(monthNum) || monthNum < 1 || monthNum > 12) return monthStr;
  const d = new Date(year, monthNum - 1, 15);
  return d.toLocaleDateString('en-IN', includeYear ? { month, year: 'numeric' } : { month });
};

const MONTHS_LONG = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTHS_SHORT = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

const MONTH_NAME_TO_INDEX: Record<string, string> = {
  january: '01', jan: '01',
  february: '02', feb: '02',
  march: '03', mar: '03',
  april: '04', apr: '04',
  may: '05',
  june: '06', jun: '06',
  july: '07', jul: '07',
  august: '08', aug: '08',
  september: '09', sep: '09', sept: '09',
  october: '10', oct: '10',
  november: '11', nov: '11',
  december: '12', dec: '12'
};

const remarksMonthCache = new Map<string, string[]>();

export const parseMonthsFromRemarks = (remarks: string | undefined, dateStr: string): string[] => {
  const cacheKey = `${dateStr || ''}_${remarks || ''}`;
  if (remarksMonthCache.has(cacheKey)) {
    return remarksMonthCache.get(cacheKey)!;
  }

  if (!remarks || !remarks.trim()) {
    const res = [dateStr ? dateStr.substring(0, 7) : getTodayDateString().substring(0, 7)];
    remarksMonthCache.set(cacheKey, res);
    return res;
  }

  const rm = remarks.toLowerCase();

  if (rm.includes('[') && rm.includes(']')) {
    const res = [dateStr ? dateStr.substring(0, 7) : getTodayDateString().substring(0, 7)];
    remarksMonthCache.set(cacheKey, res);
    return res;
  }

  const yearMatches = rm.match(/\b(20\d\d)\b/g);
  let defaultYear = dateStr ? dateStr.substring(0, 4) : new Date().getFullYear().toString();
  if (yearMatches && yearMatches.length > 0) {
    defaultYear = yearMatches[yearMatches.length - 1];
  }

  const foundMonths: string[] = [];
  const monthNamesRegex = /\b(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sep|sept|october|oct|november|nov|december|dec)\b/gi;
  let match;
  while ((match = monthNamesRegex.exec(rm)) !== null) {
    const monthKey = match[1].toLowerCase();
    const monthNum = MONTH_NAME_TO_INDEX[monthKey];
    if (monthNum) {
      const afterMatch = rm.slice(match.index + match[0].length);
      const explicitYearMatch = afterMatch.match(/^\s*,?\s*(20\d\d)\b/);
      const yr = explicitYearMatch ? explicitYearMatch[1] : defaultYear;
      foundMonths.push(`${yr}-${monthNum}`);
    }
  }

  if (foundMonths.length > 0) {
    const uniqueMonths = Array.from(new Set(foundMonths)).sort();
    remarksMonthCache.set(cacheKey, uniqueMonths);
    return uniqueMonths;
  }

  const res = [dateStr ? dateStr.substring(0, 7) : getTodayDateString().substring(0, 7)];
  remarksMonthCache.set(cacheKey, res);
  return res;
};

export const getTransactionsForMonth = (transactions: any[], targetMonthStr: string): any[] => {
  if (!transactions || !Array.isArray(transactions)) return [];
  return transactions.filter(t => {
    const months = parseMonthsFromRemarks(t.remarks, t.date);
    return months.includes(targetMonthStr);
  });
};

export const getTodayDateString = (): string => {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const amountToWords = (num: number): string => {
  const a = ['', 'One ', 'Two ', 'Three ', 'Four ', 'Five ', 'Six ', 'Seven ', 'Eight ', 'Nine ', 'Ten ', 'Eleven ', 'Twelve ', 'Thirteen ', 'Fourteen ', 'Fifteen ', 'Sixteen ', 'Seventeen ', 'Eighteen ', 'Nineteen '];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  if ((num = num.toString().length > 9 ? parseFloat(num.toString().substring(0, 9)) : num) === 0) return '';

  const n = ('000000000' + num).substr(-9).match(/^(\d{2})(\d{2})(\d{2})(\d{1})(\d{2})$/);
  if (!n) return '';

  let str = '';
  str += (Number(n[1]) !== 0) ? (a[Number(n[1])] || b[n[1][0] as any] + ' ' + a[n[1][1] as any]) + 'Crore ' : '';
  str += (Number(n[2]) !== 0) ? (a[Number(n[2])] || b[n[2][0] as any] + ' ' + a[n[2][1] as any]) + 'Lakh ' : '';
  str += (Number(n[3]) !== 0) ? (a[Number(n[3])] || b[n[3][0] as any] + ' ' + a[n[3][1] as any]) + 'Thousand ' : '';
  str += (Number(n[4]) !== 0) ? (a[Number(n[4])] || b[n[4][0] as any] + ' ' + a[n[4][1] as any]) + 'Hundred ' : '';
  str += (Number(n[5]) !== 0) ? ((str !== '') ? 'and ' : '') + (a[Number(n[5])] || b[n[5][0] as any] + ' ' + a[n[5][1] as any]) : '';

  return str.trim() + ' Only';
};

const getCleanLocalMobile = (mobile: string): string => {
  if (!mobile) return '';
  let clean = mobile.replace(/\D/g, '');
  if (clean.length === 10) return '91' + clean;
  if (clean.length === 11 && clean.startsWith('0')) return '91' + clean.substring(1);
  if (clean.length === 12 && clean.startsWith('91')) return clean;
  if (clean.length > 10) return '91' + clean.slice(-10);
  return clean;
};

export const getWhatsAppChatUrl = (mobile: string): string => {
  const clean = getCleanLocalMobile(mobile);
  return clean ? `https://wa.me/${clean}` : '#';
};

export const getPaymentPeriodFromRemarksOrDate = (remarks?: string, dateStr?: string): string => {
  if (remarks && remarks.trim()) {
    return remarks.trim();
  }
  if (dateStr) {
    const MONTHS = [
      "January", "February", "March", "April", "May", "June", 
      "July", "August", "September", "October", "November", "December"
    ];
    let mIdx = -1;
    let year = '';
    const parts = dateStr.split(/[-/ ]/);
    if (parts.length >= 3) {
      if (parts[0].length === 4) {
        year = parts[0];
        mIdx = parseInt(parts[1], 10) - 1;
      } else if (parts[2].length === 4) {
        year = parts[2];
        if (isNaN(Number(parts[1]))) {
          const monthMap: Record<string, number> = {
            jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
            jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
            january: 0, february: 1, march: 2, april: 3, june: 5,
            july: 6, august: 7, september: 8, october: 9, november: 10, december: 11
          };
          mIdx = monthMap[parts[1].toLowerCase()] ?? -1;
        } else {
          mIdx = parseInt(parts[1], 10) - 1;
        }
      }
    }
    if (mIdx >= 0 && mIdx < 12) {
      return `Payment for ${MONTHS[mIdx]} ${year}`;
    }
  }
  return '';
};

export const generateWhatsAppLink = (
  mobile: string, 
  receiptNo: number, 
  name: string, 
  flat: string, 
  amount: number, 
  date: string,
  remarks?: string,
  breakdownText?: string,
  invoiceIds?: string
): string => {
  const cleanMobile = getCleanLocalMobile(mobile);
  if (!cleanMobile) return '#';
  const period = getPaymentPeriodFromRemarksOrDate(remarks, date);
  const periodLine = period ? `\nFor Month / Period: *${period}*` : '';
  const invoiceLine = invoiceIds ? `\nAgainst Invoice: *${invoiceIds}*` : '';
  const breakdownBlock = breakdownText ? `\n\n*Charges Breakup:*\n${breakdownText}` : '';
  const message = `*PAYMENT RECEIPT*\n${BUILDING_NAME}\n\nReceipt No: ${receiptNo}\nDate: ${date}${invoiceLine}\n\nReceived with thanks from:\nName: *${name}*\nFlat No: *${flat}*${periodLine}${breakdownBlock}\n\nTotal Paid: *Rs. ${amount}*\n(${amountToWords(amount)})\n\nStatus: *PAID*\n\nThank you for your timely payment.`;
  return `https://wa.me/${cleanMobile}?text=${encodeURIComponent(message)}`;
};


export const getOutstandingBreakdown = (
  flat: { id: string, isRented?: boolean }, 
  transactions: any[], 
  epochYear: number, 
  epochMonth: number, 
  targetYear: number, 
  targetMonth: number
): { monthName: string, amount: number, year: number }[] => {
  let currYear = epochYear;
  let currMonth = epochMonth;
  const breakdown: { monthName: string, amount: number, year: number }[] = [];
  
  const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  
  const flatPaidMonths = new Set<string>();
  if (transactions && transactions.length > 0) {
    transactions.forEach(t => {
      if (t.flatId === flat.id) {
        const months = parseMonthsFromRemarks(t.remarks, t.date);
        months.forEach(m => flatPaidMonths.add(m));
      }
    });
  }

  while (currYear < targetYear || (currYear === targetYear && currMonth < targetMonth)) {
    // Format YYYY-MM
    const monthStr = `${currYear}-${currMonth.toString().padStart(2, '0')}`;
    const hasPaid = flatPaidMonths.has(monthStr);
    
    if (!hasPaid) {
      const monthlyDue = calculateMaintenanceForMonth(flat, currYear, currMonth);
      breakdown.push({
        monthName: MONTHS_LONG[currMonth - 1],
        amount: monthlyDue,
        year: currYear
      });
    }
    
    currMonth++;
    if (currMonth > 12) {
      currMonth = 1;
      currYear++;
    }
  }
  
  return breakdown;
};

export const generateDetailedReminderLink = (
  mobile: string, 
  name: string, 
  flat: string, 
  totalAmount: number,
  breakdown: { monthName: string, amount: number, year: number }[]
): string => {
  const cleanMobile = getCleanLocalMobile(mobile);
  if (!cleanMobile) return '#';
  
  let breakdownText = breakdown.map(b => `${b.monthName} ${b.amount}`).join('\n');
  
  const message = `Dear ${name || 'Member'},\n\nFlat: *${flat}*\n\nYour maintenance payment for *Continental Heights B Wing* is pending.\n\nOutstanding Breakdown:\n${breakdownText}\n\nTotal Amount: *Rs. ${totalAmount}*\n\nPlease pay at your earliest convenience.\n\nThank you.`;
  return `https://wa.me/${cleanMobile}?text=${encodeURIComponent(message)}`;
};

export const generateReminderLink = (mobile: string, name: string, flat: string, amount: number = MAINTENANCE_AMOUNT): string => {
  const cleanMobile = getCleanLocalMobile(mobile);
  if (!cleanMobile) return '#';
  const message = `Dear ${name || 'Member'},\n\nFlat: *${flat}*\n\nYour maintenance payment for *${BUILDING_NAME}* is pending.\nAmount: *Rs. ${amount}*\n\nPlease pay at your earliest convenience.\n\nThank you.`;
  return `https://wa.me/${cleanMobile}?text=${encodeURIComponent(message)}`;
};

export const generateSmartBillLink = (
  mobile: string, 
  name: string, 
  flat: string, 
  monthStr: string, 
  current: number, 
  arrears: number, 
  total: number,
  breakdown: { monthName: string, amount: number, year: number }[] = [],
  isRented?: boolean,
  parking2WAmount: number = 0,
  invoiceNo?: string
): string => {
  const cleanMobile = getCleanLocalMobile(mobile);
  if (!cleanMobile) return '#';
  
  let arrearsText = '';
  if (arrears > 0 && breakdown.length > 0) {
     const breakdownText = breakdown.map(b => `${b.monthName} ${b.year} Rs. ${b.amount}`).join(', ');
     arrearsText = `\nPrevious Arrears: *Rs. ${arrears}* (Pending: ${breakdownText})`;
  } else if (arrears > 0) {
     arrearsText = `\nPrevious Arrears: *Rs. ${arrears}*`;
  } else if (arrears < 0) {
     arrearsText = `\nAdvance Balance: *Rs. ${Math.abs(arrears)}*`;
  }
    
  const maintPart = Math.max(0, current - parking2WAmount);
  const currentLines = current > 0
    ? (parking2WAmount > 0
        ? `Maintenance Charge: *Rs. ${maintPart}*\n2-Wheeler Parking: *Rs. ${parking2WAmount}*`
        : `Current Month Maintenance: *Rs. ${current}*`)
    : 'Current Month: *Rs. 0 (Already Paid)*';
  const invoiceLine = invoiceNo ? `\nInvoice No: *${invoiceNo}*` : '';
  const rateStatus = isRented ? 'Rented (Rs. 2,800/mo)' : 'Owner Staying (Rs. 2,500/mo)';
  const message = `*MAINTENANCE INVOICE / BILL*\n${BUILDING_NAME}${invoiceLine}\n\nDear ${name || 'Member'},\n\nYour maintenance invoice for *${monthStr}* (1st of month) has been generated for Flat *${flat}*.\n\nStatus / Rate: *${rateStatus}*\n${currentLines}${arrearsText}\n*Total Payable: Rs. ${total}*\n\nPlease pay by the 10th of every month so that we can run the services of the building.\n\nSociety office timing is from 8:00 PM to 10:00 PM.\n\nThank you.\nContinental Heights Managing Committee`;
  
  return `https://wa.me/${cleanMobile}?text=${encodeURIComponent(message)}`;
};

export const sanitizeOklchColors = (cssText: string, targetDoc: Document = document): string => {
  if (!cssText) return cssText;
  
  if (!/(?:oklch|oklab|lab|lch|color-mix|light-dark)/i.test(cssText)) {
    return cssText;
  }

  const dummy = targetDoc.createElement('div');
  dummy.style.display = 'none';
  (targetDoc.body || targetDoc.documentElement || document.body).appendChild(dummy);

  const colorFuncRegex = /(?:oklch|oklab|lab|lch|color-mix|light-dark)\([^;{}()]*(?:\([^;{}()]*\)[^;{}()]*)*\)/gi;

  let currentText = cssText;
  for (let pass = 0; pass < 3; pass++) {
    if (!/(?:oklch|oklab|lab|lch|color-mix|light-dark)/i.test(currentText)) {
      break;
    }
    currentText = currentText.replace(colorFuncRegex, (match) => {
      try {
        dummy.style.color = '';
        dummy.style.color = match;
        const computed = window.getComputedStyle(dummy).color;
        if (computed && (computed.startsWith('rgb') || computed.startsWith('#'))) {
          return computed;
        }
      } catch (e) {}
      return 'rgb(0, 0, 0)';
    });
  }

  if (dummy.parentNode) {
    dummy.parentNode.removeChild(dummy);
  }

  return currentText;
};

export const sanitizeDocumentStyles = (targetDoc: Document = document) => {
  try {
    targetDoc.querySelectorAll('style').forEach(styleEl => {
      if (styleEl.textContent && /(?:oklch|oklab|lab|lch|color-mix|light-dark)/i.test(styleEl.textContent)) {
        styleEl.textContent = sanitizeOklchColors(styleEl.textContent, targetDoc);
      }
    });

    targetDoc.querySelectorAll('[style]').forEach(el => {
      const styleAttr = el.getAttribute('style');
      if (styleAttr && /(?:oklch|oklab|lab|lch|color-mix|light-dark)/i.test(styleAttr)) {
        el.setAttribute('style', sanitizeOklchColors(styleAttr, targetDoc));
      }
    });
  } catch (err) {
    console.warn('Error sanitizing document styles for PDF/Canvas export:', err);
  }
};

export const downloadPDF = (elementId: string, filename: string) => {
  const element = document.getElementById(elementId);
  if (!element) return;
  
  if (typeof (window as any).html2pdf !== 'undefined') {
    // Sanitize document styles before html2canvas parses CSS rules
    sanitizeDocumentStyles(document);

    // Deep clone element to avoid mutating live screen UI
    const clone = element.cloneNode(true) as HTMLElement;

    // Remove dark mode class from clone to ensure light mode rendering
    clone.classList.remove('dark');

    // 1. Remove all screen-only UI controls (buttons, inputs, no-print elements)
    clone.querySelectorAll('.no-print, [class*="no-print"], button:not(.print-include)').forEach(el => el.remove());

    // 2. Unhide print-only sections (headers, signature footers)
    clone.querySelectorAll('*').forEach(el => {
      const htmlEl = el as HTMLElement;
      if (!htmlEl.classList) return;
      
      htmlEl.classList.remove('dark');

      if (htmlEl.classList.contains('hidden')) {
        const classArray = Array.from(htmlEl.classList);
        if (classArray.some(c => c.startsWith('print:'))) {
          htmlEl.classList.remove('hidden');
          if (classArray.some(c => c.includes('print:flex'))) {
            htmlEl.style.display = 'flex';
          } else if (classArray.some(c => c.includes('print:grid'))) {
            htmlEl.style.display = 'grid';
          } else {
            htmlEl.style.display = 'block';
          }
        }
      }
    });

    // 3. Set root clone document styling for clean PDF export
    clone.style.backgroundColor = '#ffffff';
    clone.style.color = '#000000';
    clone.style.padding = '24px 32px';
    clone.style.width = '800px';
    clone.style.maxWidth = '800px';
    clone.style.boxSizing = 'border-box';
    clone.style.fontFamily = 'Arial, Helvetica, sans-serif';
    clone.style.borderRadius = '0px';
    clone.style.boxShadow = 'none';

    // 4. Adjust styling on descendants for clean high-contrast printing
    const allDescendants = clone.querySelectorAll('*');
    allDescendants.forEach(el => {
      const htmlEl = el as HTMLElement;
      if (!htmlEl.style) return;

      htmlEl.style.boxShadow = 'none';
      htmlEl.style.textShadow = 'none';

      const className = typeof htmlEl.className === 'string' ? htmlEl.className : '';

      // Force dark banner/headers into light contrast headers
      if (className.includes('bg-slate-900') || className.includes('bg-slate-800') || className.includes('bg-black') || className.includes('dark:bg-slate-900')) {
        htmlEl.style.backgroundColor = '#f1f5f9';
        htmlEl.style.color = '#000000';
        htmlEl.style.borderBottom = '2px solid #000000';
      } else if (className.includes('bg-slate-50') || className.includes('bg-slate-100') || className.includes('dark:bg-slate-800')) {
        htmlEl.style.backgroundColor = '#f8fafc';
        htmlEl.style.color = '#000000';
      }

      // Ensure legible text colors
      if (className.includes('text-white') || className.includes('dark:text-white') || className.includes('text-slate-300') || className.includes('text-slate-400')) {
        htmlEl.style.color = '#111827';
      }

      // Border adjustments for tables
      if (htmlEl.tagName === 'TD' || htmlEl.tagName === 'TH') {
        htmlEl.style.borderColor = '#e2e8f0';
      }
    });

    // 5. Mount in hidden background container at (0, 0) so html2canvas calculates correct coordinates
    const tempContainer = document.createElement('div');
    tempContainer.classList.remove('dark');
    tempContainer.style.position = 'fixed';
    tempContainer.style.top = '0';
    tempContainer.style.left = '0';
    tempContainer.style.width = '800px';
    tempContainer.style.zIndex = '-9999';
    tempContainer.style.backgroundColor = '#ffffff';
    tempContainer.appendChild(clone);
    document.body.appendChild(tempContainer);

    const opt = {
      margin: [0.3, 0.3, 0.4, 0.3],
      filename: filename,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { 
        scale: 2, 
        useCORS: true, 
        letterRendering: true,
        backgroundColor: '#ffffff',
        logging: false,
        scrollX: 0,
        scrollY: 0,
        windowWidth: 800,
        onclone: (clonedDoc: Document) => {
          sanitizeDocumentStyles(clonedDoc);
        }
      },
      jsPDF: { unit: 'in', format: 'a4', orientation: 'portrait' }
    };

    const cleanup = () => {
      if (document.body.contains(tempContainer)) {
        document.body.removeChild(tempContainer);
      }
    };

    try {
      const pdfWorker = (window as any).html2pdf().from(clone).set(opt);
      const savePromise = pdfWorker.save();
      if (savePromise && typeof savePromise.then === 'function') {
        savePromise.then(cleanup).catch((err: any) => {
          console.error('PDF save error:', err);
          cleanup();
        });
      } else {
        setTimeout(cleanup, 3000);
      }
    } catch (e) {
      console.error('PDF export failed, using print fallback:', e);
      cleanup();
      window.print();
    }
  } else {
    // Fallback to print if library is not ready
    const originalTitle = document.title;
    document.title = filename.replace(/\.pdf$/i, '');
    window.print();
    document.title = originalTitle;
  }
};

/**
 * Downloads a sample CSV for bulk updating flat owner details.
 */
export const downloadSampleCsv = () => {
  const csvContent = "Flat Number,Owner Name,Mobile,Email\nB-0801,Mangesh Chindarkar,9769915542,mangesh@example.com\nB-0802,Dattaram Babu Birambole,8102520482,dattaram@example.com";
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.setAttribute("href", url);
  link.setAttribute("download", "flat_update_sample.csv");
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

/**
 * Downloads a sample CSV for bulk importing outstanding maintenance.
 */
export const downloadOutstandingSampleCsv = () => {
  const csvContent = "Flat,Nov-25,Dec-25,Jan-26,Feb-26,Mar-26,Apr-26,May-26,Jun-26,Jul-26,TOTAL\nB-0904,-,-,2000,2000,2000,2800,2800,2800,2800,17200\nB-1101,-,-,-,-,-,-,-,2800,2800,5600";
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.setAttribute("href", url);
  link.setAttribute("download", "outstanding_template.csv");
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

/**
 * Downloads a sample CSV for bulk importing historical transactions.
 */
export const downloadTransactionSampleCsv = () => {
  const csvContent = "Date,Flat Number,Amount,Receipt No,Owner Name\n2023-10-01,B-0801,2000,101,Mangesh Chindarkar";
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.setAttribute("href", url);
  link.setAttribute("download", "transaction_import_sample.csv");
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

/**
 * Downloads a sample CSV for bulk importing financial records (income/expense).
 */
export const downloadFinanceSampleCsv = () => {
  const csvContent = "Date,Type,Amount,Category,Description,Mode\n2023-10-05,EXPENSE,500,Utilities,Water Bill,BANK\n2023-10-06,INCOME,1500,Other,Late Fees,CASH";
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.setAttribute("href", url);
  link.setAttribute("download", "finance_import_sample.csv");
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

export const downloadParkingStickerSampleCsv = () => {
  const csvContent = "Flat Number,2W Active,2W Sticker No,2W Vehicle No,Start Month,End Month\nB-0801,YES,S-001,MH01-AB-1234,2027-01,\nB-0802,YES,S-002,MH04-CD-5678,2027-01,\nB-0803,NO,,,2027-01,";
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.setAttribute("href", url);
  link.setAttribute("download", "two_wheeler_stickers_template.csv");
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};
