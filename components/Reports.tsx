
import React, { useMemo, useState, useEffect, useCallback } from 'react';
import { AppState, Invoice, PaymentStatus, Transaction, UserProfile, ActivityLogEntry } from '../types';
import { generateMonthlyInvoicesForMonth, getBillingSettings, updateInvoiceRecord, fetchActivityLogs, isDateLocked } from '../services/storageService';
import { formatCurrency, formatDate, generateWhatsAppLink, getTodayDateString, generateReminderLink, generateSmartBillLink, getOutstandingBreakdown, generateDetailedReminderLink, calculateExpectedTotalBefore, calculateMaintenanceForMonth, calculateParking2WForMonth, getTransactionsForMonth, parseMonthsFromRemarks, shiftMonthString, formatMonthLabel, parseLocalDate, getWhatsAppChatUrl } from '../utils/helpers';
import { exportVectorPDF, exportIndividualDemandPDF, exportConsolidatedDemandPDF, formatPdfCurrency, formatPdfDate, formatPdfShortDate } from '../utils/pdfExport';
import { Users, Clock, AlertCircle, Share2, Edit2, Calendar, Download, MessageCircle, FileText, CheckCircle2, CalendarDays, ChevronLeft, ChevronRight, Copy, FileSpreadsheet, Sparkles, Search, X, ScrollText, Bike, Banknote, AlertTriangle, PlusCircle, Lock, Activity, RefreshCw } from 'lucide-react';
import { MAINTENANCE_AMOUNT, TOTAL_4W_STICKERS } from '../constants';

interface ReportsProps {
  state: AppState;
  view: 'REPORTS' | 'UNPAID_LIST';
  refreshState?: (newState: AppState) => void;
  onEditTransaction?: (tx: Transaction) => void;
  currentUser: UserProfile;
}


const formatShortDate = (dateStr: string) => {
    if (!dateStr) return '';
    const d = parseLocalDate(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return `${d.getDate()}-${d.getMonth() + 1}-${d.getFullYear().toString().slice(2)}`;
};

const Reports: React.FC<ReportsProps> = ({ state, view, refreshState, onEditTransaction, currentUser }) => {
  const isAdmin = currentUser.role === 'ADMIN';
  const isAuditor = currentUser.role === 'AUDITOR';
  const canViewActivityLog = isAdmin || isAuditor;
  const [activeTab, setActiveTab] = useState<'DAILY' | 'DAILY_CASH' | 'UNPAID' | 'OUTSTANDING' | 'AUDIT' | 'BILLING' | 'PARKING' | 'BANK_TRANSFER' | 'OWNERS' | 'TENANTS' | 'ADVANCE' | 'STATEMENT' | 'ACTIVITY_LOG'>(view === 'UNPAID_LIST' ? 'UNPAID' : 'DAILY');
  
  const billingSettings = useMemo(() => getBillingSettings(state), [state]);
  const lockDate = billingSettings.lockBeforeDate;

  // Date Range State for Collection Report
  const [fromDate, setFromDate] = useState<string>(getTodayDateString());
  const [toDate, setToDate] = useState<string>(getTodayDateString());

  // Date Range State for Daily Cash Summary Report
  const [cashFromDate, setCashFromDate] = useState<string>(`${getTodayDateString().slice(0, 7)}-01`);
  const [cashToDate, setCashToDate] = useState<string>(getTodayDateString());

  // Month State for Unpaid Report
  const [unpaidMonth, setUnpaidMonth] = useState(getTodayDateString().slice(0, 7)); // YYYY-MM
  
  // Month State for Billing Report
  const [billingMonth, setBillingMonth] = useState(getTodayDateString().slice(0, 7)); // YYYY-MM

  // Billing Invoice Edit Modal & Status Notice
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [editInvMaint, setEditInvMaint] = useState<number>(2500);
  const [editInvPark, setEditInvPark] = useState<number>(0);
  const [editInvRented, setEditInvRented] = useState<boolean>(false);
  const [editInvNotes, setEditInvNotes] = useState<string>('');
  const [billingNotice, setBillingNotice] = useState<string | null>(null);

  // Parking Report Filter & Search
  const [parkingFilter, setParkingFilter] = useState<'ALL_REGISTERED' | '2W_ACTIVE' | '4W_RECORDED' | 'DUPLICATES' | 'ALL_FLATS'>('ALL_REGISTERED');
  const [parkingSearch, setParkingSearch] = useState<string>('');

  // Month State for Advance Report
  const [advanceMonth, setAdvanceMonth] = useState(getTodayDateString().slice(0, 7)); // YYYY-MM
  
  // Year State for Audit Report
  const [auditYear, setAuditYear] = useState(new Date().getFullYear().toString());

  // Month State for Bank Transfer Report
  const [bankTransferMonth, setBankTransferMonth] = useState(getTodayDateString().slice(0, 7)); // YYYY-MM

  // Copy State
  const [copied, setCopied] = useState(false);

  // Search & Date Range State for Outstanding Report
  const [outstandingSearch, setOutstandingSearch] = useState<string>('');
  const [outstandingFromDate, setOutstandingFromDate] = useState<string>('');
  const [outstandingToDate, setOutstandingToDate] = useState<string>('');

  // Flat Statement Tab State
  const [statementQuery, setStatementQuery] = useState<string>('');
  const [selectedStatementFlatId, setSelectedStatementFlatId] = useState<string | null>(null);
  const [statementSearchError, setStatementSearchError] = useState<string>('');
  const [statementMatches, setStatementMatches] = useState<AppState['flats']>([]);
  const [showStatementDropdown, setShowStatementDropdown] = useState<boolean>(false);

  // Activity Log State (ADMIN & AUDITOR)
  const [activityLogs, setActivityLogs] = useState<ActivityLogEntry[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logsError, setLogsError] = useState<string | null>(null);
  const [logSearch, setLogSearch] = useState('');
  const [logFromDate, setLogFromDate] = useState('');
  const [logToDate, setLogToDate] = useState('');

  const loadActivityLogs = useCallback(async () => {
    if (!canViewActivityLog) return;
    setLogsLoading(true);
    setLogsError(null);
    try {
      const entries = await fetchActivityLogs({
        search: logSearch.trim() || undefined,
        fromDate: logFromDate || undefined,
        toDate: logToDate || undefined,
        limit: 250,
      });
      setActivityLogs(entries);
    } catch (err: any) {
      setLogsError(err?.message || 'Failed to load activity log');
    } finally {
      setLogsLoading(false);
    }
  }, [canViewActivityLog, logSearch, logFromDate, logToDate]);

  useEffect(() => {
    if (activeTab === 'ACTIVITY_LOG' && canViewActivityLog) {
      loadActivityLogs();
    }
  }, [activeTab, canViewActivityLog, loadActivityLogs]);

  const handlePrevMonth = () => {
    setUnpaidMonth(prev => shiftMonthString(prev, -1));
  };

  const handleNextMonth = () => {
    setUnpaidMonth(prev => shiftMonthString(prev, 1));
  };
  
  const handlePrevBillingMonth = () => {
    setBillingMonth(prev => shiftMonthString(prev, -1));
  };

  const handleNextBillingMonth = () => {
    setBillingMonth(prev => shiftMonthString(prev, 1));
  };

  const handlePrevAdvanceMonth = () => {
    setAdvanceMonth(prev => shiftMonthString(prev, -1));
  };

  const handleNextAdvanceMonth = () => {
    setAdvanceMonth(prev => shiftMonthString(prev, 1));
  };

  const handlePrevBankTransferMonth = () => {
    setBankTransferMonth(prev => shiftMonthString(prev, -1));
  };

  const handleNextBankTransferMonth = () => {
    setBankTransferMonth(prev => shiftMonthString(prev, 1));
  };

  const rangeReport = useMemo(() => {
    if (!fromDate || !toDate) return [];
    return [...state.transactions].filter(t => {
      const txDate = t.date.split('T')[0];
      return txDate >= fromDate && txDate <= toDate;
    }).sort((a, b) => b.receiptNo - a.receiptNo);
  }, [state.transactions, fromDate, toDate]);

  const rangeTotal = rangeReport.reduce((acc, curr) => acc + curr.amount, 0);

  // Filter flats that have NOT paid in the selected month
  const unpaidFlats = useMemo(() => {
    return state.flats.filter(flat => {
      const hasOutstandingInDb = state.outstandingBalances?.some(
        (ob) => ob.flatId === flat.id && ob.month === unpaidMonth
      );
      return hasOutstandingInDb;
    });
  }, [state.flats, state.outstandingBalances, unpaidMonth]);

  // Calculate Billing Data (pre-2027 untouched; 2027+ integrates generated invoices + 2W parking + pre-paid credits)
  const billingData = useMemo(() => {
    const [selYearStr, selMonthStr] = billingMonth.split('-');
    const selYear = parseInt(selYearStr, 10);
    const selMonth = parseInt(selMonthStr, 10);
    const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const invoiceStart = billingSettings.invoiceStartMonth || '2027-01';
    const isModernPeriod = billingMonth >= invoiceStart;

    return state.flats.map(flat => {
      // 1. Pre-2027 or un-invoiced DB outstanding balances BEFORE selected billingMonth
      const flatOutstanding = state.outstandingBalances?.filter((ob) => (ob.flatId === flat.id || ob.flatId === flat.flatNumber) && ob.month < billingMonth) || [];
      
      const breakdown = flatOutstanding.map((ob) => {
        const [yearStr, monthStr] = ob.month.split('-');
        const year = parseInt(yearStr, 10);
        const monthIndex = parseInt(monthStr, 10) - 1;
        return {
          monthName: MONTHS_LONG[monthIndex] || ob.month,
          amount: ob.amount,
          year: isNaN(year) ? 0 : year
        };
      });

      // 2. Also include unpaid/partial 2027+ generated invoices from earlier months
      const priorOpenInvoices = isModernPeriod
        ? (state.invoices || [])
            .filter(
              (inv) =>
                (inv.flatId === flat.id || inv.flatNumber === flat.flatNumber) &&
                inv.month < billingMonth &&
                inv.status !== 'PAID' &&
                inv.totalAmount - (inv.paidAmount || 0) > 0
            )
            .sort((a, b) => a.month.localeCompare(b.month))
        : [];

      priorOpenInvoices.forEach((inv) => {
        const rem = Math.max(0, inv.totalAmount - (inv.paidAmount || 0));
        const [yearStr, monthStr] = inv.month.split('-');
        const year = parseInt(yearStr, 10);
        const monthIndex = parseInt(monthStr, 10) - 1;
        breakdown.push({
          monthName: `${MONTHS_LONG[monthIndex] || inv.month} (${inv.invoiceNo})`,
          amount: rem,
          year: isNaN(year) ? 0 : year,
        });
      });
      
      const previousArrears =
        flatOutstanding.reduce((sum, ob) => sum + ob.amount, 0) +
        priorOpenInvoices.reduce((sum, inv) => sum + Math.max(0, inv.totalAmount - (inv.paidAmount || 0)), 0);

      // Generated invoice for billingMonth (if any)
      const monthInvoice = isModernPeriod
        ? (state.invoices || []).find(
            (inv) =>
              inv.month === billingMonth &&
              (inv.flatId === flat.id || inv.flatNumber === flat.flatNumber)
          ) || null
        : null;

      if (monthInvoice) {
        const remainingCurrent = Math.max(0, monthInvoice.totalAmount - (monthInvoice.paidAmount || 0));
        const totalPayable = previousArrears + remainingCurrent;
        return {
          ...flat,
          previousArrears,
          currentMonthDue: remainingCurrent,
          totalPayable,
          isBillingMonthPaid: remainingCurrent <= 0,
          breakdown,
          invoice: monthInvoice,
          invoiceNo: monthInvoice.invoiceNo,
          maintenanceAmount: monthInvoice.maintenanceAmount,
          parking2WAmount: monthInvoice.parking2WAmount,
          paidCredit: monthInvoice.paidAmount || 0,
          invoiceStatus: monthInvoice.status,
          isRentedForBill: monthInvoice.isRented,
        };
      }

      // Check if billingMonth has already been paid for this flat (either in advance or on time)
      const billingMonthTxs = state.transactions.filter(t => 
        (t.flatId === flat.id || t.flatNumber === flat.flatNumber) && 
        parseMonthsFromRemarks(t.remarks, t.date).includes(billingMonth)
      );
      const isBillingMonthPaidLegacy = billingMonthTxs.length > 0;

      const billingMonthOb = state.outstandingBalances?.find(ob => (ob.flatId === flat.id || ob.flatId === flat.flatNumber) && ob.month === billingMonth);

      const baseMaint = calculateMaintenanceForMonth(flat, selYear, selMonth);
      const baseParking = isModernPeriod ? calculateParking2WForMonth(flat, selYear, selMonth, billingSettings) : 0;

      let paidCredit = 0;
      let currentMonthDue = 0;
      if (!isModernPeriod) {
        if (isBillingMonthPaidLegacy) {
          currentMonthDue = 0;
          paidCredit = baseMaint;
        } else if (billingMonthOb) {
          currentMonthDue = billingMonthOb.amount;
        } else {
          currentMonthDue = baseMaint;
        }
      } else {
        if (isBillingMonthPaidLegacy) {
          // If pre-paid only maintenance (e.g. 2500) before parking sticker was active (total 2600), show remaining 100!
          paidCredit = Math.min(baseMaint + baseParking, baseMaint);
          currentMonthDue = Math.max(0, baseMaint + baseParking - paidCredit);
        } else if (billingMonthOb) {
          currentMonthDue = billingMonthOb.amount;
        } else {
          currentMonthDue = baseMaint + baseParking;
        }
      }

      const totalPayable = previousArrears + currentMonthDue;
      const derivedStatus: Invoice['status'] =
        currentMonthDue <= 0 ? 'PAID' : paidCredit > 0 ? 'PARTIAL' : 'UNPAID';
      
      return {
        ...flat,
        previousArrears,
        currentMonthDue,
        totalPayable,
        isBillingMonthPaid: currentMonthDue <= 0,
        breakdown,
        invoice: null as Invoice | null,
        invoiceNo: '',
        maintenanceAmount: baseMaint,
        parking2WAmount: baseParking,
        paidCredit,
        invoiceStatus: derivedStatus,
        isRentedForBill: Boolean(flat.isRented),
      };
    }).sort((a, b) => a.flatNumber.localeCompare(b.flatNumber));
  }, [state.flats, state.outstandingBalances, state.transactions, state.invoices, billingMonth, billingSettings]);

  const parkingReportData = useMemo(() => {
    const freq2W = new Map<string, number>();
    const freq4W = new Map<string, number>();
    state.flats.forEach((f) => {
      const s2 = (f.parking2WStickerNo || '').trim().toUpperCase();
      const s4 = (f.parking4WStickerNo || '').trim().toUpperCase();
      if (s2) freq2W.set(s2, (freq2W.get(s2) || 0) + 1);
      if (s4) freq4W.set(s4, (freq4W.get(s4) || 0) + 1);
    });

    const q = parkingSearch.trim().toLowerCase();
    const rate = Number(billingSettings.parking2WRate) || 100;

    return [...state.flats]
      .sort((a, b) => a.flatNumber.localeCompare(b.flatNumber))
      .map((f) => {
        const s2 = (f.parking2WStickerNo || '').trim().toUpperCase();
        const s4 = (f.parking4WStickerNo || '').trim().toUpperCase();
        const dup2W = Boolean(s2 && (freq2W.get(s2) || 0) > 1);
        const dup4W = Boolean(s4 && (freq4W.get(s4) || 0) > 1);
        const has2WData = Boolean(f.parking2WActive || (f.vehicle2WNumbers || '').trim() || (f.vehicle2WCount || 0) > 0);
        const has4WData = Boolean(s4 || (f.vehicle4WNumbers || '').trim() || (f.vehicle4WCount || 0) > 0);
        return {
          ...f,
          dup2W,
          dup4W,
          has2WData,
          has4WData,
          monthlyFee: f.parking2WActive ? rate : 0,
        };
      })
      .filter((row) => {
        if (parkingFilter === '2W_ACTIVE' && !row.parking2WActive) return false;
        if (parkingFilter === '4W_RECORDED' && !row.has4WData) return false;
        if (parkingFilter === 'DUPLICATES' && !row.dup2W && !row.dup4W) return false;
        if (parkingFilter === 'ALL_REGISTERED' && !row.has2WData && !row.has4WData) return false;
        if (!q) return true;
        return (
          row.flatNumber.toLowerCase().includes(q) ||
          (row.ownerName || '').toLowerCase().includes(q) ||
          (row.tenantName || '').toLowerCase().includes(q) ||
          (row.parking2WStickerNo || '').toLowerCase().includes(q) ||
          (row.vehicle2WNumbers || '').toLowerCase().includes(q) ||
          (row.parking4WStickerNo || '').toLowerCase().includes(q) ||
          (row.vehicle4WNumbers || '').toLowerCase().includes(q)
        );
      });
  }, [state.flats, parkingFilter, parkingSearch, billingSettings.parking2WRate]);

  const dailyCashSummary = useMemo(() => {
    const grouped = new Map<string, { date: string; cashCount: number; cashAmount: number; bankCount: number; bankAmount: number; receiptNos: number[] }>();
    (state.transactions || []).forEach((t) => {
      const d = (t.date || '').split('T')[0];
      if (!d) return;
      if (cashFromDate && d < cashFromDate) return;
      if (cashToDate && d > cashToDate) return;
      const entry = grouped.get(d) || { date: d, cashCount: 0, cashAmount: 0, bankCount: 0, bankAmount: 0, receiptNos: [] };
      if ((t.paymentMode || 'CASH') === 'CASH') {
        entry.cashCount += 1;
        entry.cashAmount += Number(t.amount) || 0;
        entry.receiptNos.push(t.receiptNo);
      } else {
        entry.bankCount += 1;
        entry.bankAmount += Number(t.amount) || 0;
      }
      grouped.set(d, entry);
    });

    return Array.from(grouped.values())
      .filter((row) => row.cashCount > 0)
      .map((row) => {
        const sortedNos = [...row.receiptNos].sort((a, b) => a - b);
        const receiptRange =
          sortedNos.length === 1
            ? `#${sortedNos[0]}`
            : `#${sortedNos[0]} - #${sortedNos[sortedNos.length - 1]}`;
        return { ...row, receiptRange };
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [state.transactions, cashFromDate, cashToDate]);

  const advanceReport = useMemo(() => {
    const result: {
      transaction: Transaction;
      flatNumber: string;
      ownerName: string;
      mobile: string;
      paymentDate: string;
      advanceMonthsStr: string;
      advanceAmount: number;
    }[] = [];

    state.transactions.forEach(t => {
      const paymentMonthStr = t.date.substring(0, 7);
      if (paymentMonthStr === advanceMonth) {
        const coveredMonths = parseMonthsFromRemarks(t.remarks, t.date);
        const advMonths = coveredMonths.filter(m => m > paymentMonthStr);
        
        if (advMonths.length > 0) {
          const flat = state.flats.find(f => f.id === t.flatId || f.flatNumber === t.flatNumber);
          const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
          const advLabels = advMonths.map(mStr => {
            const [yr, mIndexStr] = mStr.split('-');
            const mIdx = parseInt(mIndexStr, 10) - 1;
            return `${MONTHS_LONG[mIdx] || mIndexStr} ${yr}`;
          });

          const prop = coveredMonths.length > 0 ? (advMonths.length / coveredMonths.length) : 1;
          const advAmount = Math.round(t.amount * prop);

          result.push({
            transaction: t,
            flatNumber: t.flatNumber || (flat ? flat.flatNumber : ''),
            ownerName: t.ownerName || (flat ? flat.ownerName : ''),
            mobile: t.mobile || (flat ? (flat.mobile || '') : ''),
            paymentDate: t.date,
            advanceMonthsStr: advLabels.join(', '),
            advanceAmount: advAmount > 0 ? advAmount : t.amount
          });
        }
      }
    });

    return result.sort((a, b) => a.flatNumber.localeCompare(b.flatNumber));
  }, [state.transactions, state.flats, advanceMonth]);

  const totalAdvanceAmount = useMemo(() => {
    return advanceReport.reduce((sum, item) => sum + item.advanceAmount, 0);
  }, [advanceReport]);

  const bankTransferData = useMemo(() => {
    return state.transactions.filter(t => 
      t.date.startsWith(bankTransferMonth) && t.paymentMode === 'BANK'
    ).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [state.transactions, bankTransferMonth]);

  const getUnpaidMonthAmount = (flat: AppState['flats'][number], monthStr: string) => {
    const ob = state.outstandingBalances?.find(
      (b) => (b.flatId === flat.id || b.flatId === flat.flatNumber) && b.month === monthStr
    );
    if (ob) return ob.amount;
    const [yr, mo] = monthStr.split('-');
    return calculateMaintenanceForMonth(flat, parseInt(yr, 10), parseInt(mo, 10));
  };

  const outstandingReportData = useMemo(() => {
    const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const query = outstandingSearch.trim().toLowerCase();
    const fromMonth = outstandingFromDate ? outstandingFromDate.slice(0, 7) : '';
    const toMonth = outstandingToDate ? outstandingToDate.slice(0, 7) : '';

    return state.flats
      .filter((flat) => {
        if (!query) return true;
        return (
          flat.flatNumber.toLowerCase().includes(query) ||
          (flat.ownerName || '').toLowerCase().includes(query)
        );
      })
      .map((flat) => {
        const flatOutstanding = (state.outstandingBalances || [])
          .filter((ob) => {
            const matchesFlat = ob.flatId === flat.id || ob.flatId === flat.flatNumber;
            if (!matchesFlat) return false;
            if (fromMonth && ob.month < fromMonth) return false;
            if (toMonth && ob.month > toMonth) return false;
            return true;
          })
          .sort((a, b) => a.month.localeCompare(b.month));

        const breakdown = flatOutstanding.map((ob) => {
          const [yearStr, monthStr] = ob.month.split('-');
          const year = parseInt(yearStr, 10);
          const monthIndex = parseInt(monthStr, 10) - 1;
          return {
            monthName: MONTHS_LONG[monthIndex] || ob.month,
            amount: ob.amount,
            year: isNaN(year) ? 0 : year,
          };
        });

        const monthsText = flatOutstanding
          .map((ob) => {
            const [yr, mStr] = ob.month.split('-');
            const mIdx = parseInt(mStr, 10) - 1;
            return `${MONTHS_SHORT[mIdx] || mStr} ${yr.slice(2)} (${Math.round(ob.amount)})`;
          })
          .join(', ');

        const arrears = flatOutstanding.reduce((sum, ob) => sum + ob.amount, 0);

        return {
          ...flat,
          arrears,
          monthsCount: flatOutstanding.length,
          monthsText,
          breakdown,
        };
      })
      .filter((f) => f.arrears > 0)
      .sort((a, b) => b.arrears - a.arrears || a.flatNumber.localeCompare(b.flatNumber));
  }, [state.flats, state.outstandingBalances, outstandingSearch, outstandingFromDate, outstandingToDate]);

  const normalizeFlatNumberQuery = (raw: string): string | null => {
    const trimmed = raw.trim().toUpperCase();
    const match = trimmed.match(/^([A-Z])?[- ]*0*(\d{1,4})$/);
    if (!match) return null;
    const wing = match[1] || 'B';
    const digits = match[2].padStart(4, '0');
    return `${wing}-${digits}`;
  };

  const getMatchingFlatsForQuery = (raw: string): AppState['flats'] => {
    const q = raw.trim().toLowerCase();
    if (!q) return [];
    const qClean = q.replace(/[^a-z0-9]/g, '');
    const canonical = normalizeFlatNumberQuery(raw);

    return [...state.flats]
      .filter((flat) => {
        if (canonical && flat.flatNumber.toUpperCase() === canonical) return true;
        const flatLower = flat.flatNumber.toLowerCase();
        const flatClean = flatLower.replace(/[^a-z0-9]/g, '');
        const flatUnpadded = flatClean.replace(/^([a-z])0+/, '$1');
        const qUnpadded = qClean.replace(/^([a-z])0+/, '$1');
        return (
          flatLower.includes(q) ||
          flatClean.includes(qClean) ||
          (qUnpadded.length > 0 && flatUnpadded.includes(qUnpadded)) ||
          (flat.ownerName || '').toLowerCase().includes(q) ||
          (flat.tenantName || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (canonical) {
          if (a.flatNumber.toUpperCase() === canonical) return -1;
          if (b.flatNumber.toUpperCase() === canonical) return 1;
        }
        return a.flatNumber.localeCompare(b.flatNumber);
      });
  };

  const statementSuggestions = useMemo(() => {
    if (!statementQuery.trim()) return [];
    return getMatchingFlatsForQuery(statementQuery).slice(0, 8);
  }, [state.flats, statementQuery]);

  const selectStatementFlat = (flat: AppState['flats'][number]) => {
    setSelectedStatementFlatId(flat.id);
    setStatementQuery(flat.flatNumber);
    setStatementSearchError('');
    setStatementMatches([]);
    setShowStatementDropdown(false);
  };

  const handleStatementSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const raw = statementQuery.trim();
    if (!raw) {
      setSelectedStatementFlatId(null);
      setStatementMatches([]);
      setStatementSearchError('Please enter a flat number (e.g. B803) or owner name.');
      setShowStatementDropdown(false);
      return;
    }

    const canonical = normalizeFlatNumberQuery(raw);
    if (canonical) {
      const exactCanonical = state.flats.find(
        (f) => f.flatNumber.toUpperCase() === canonical
      );
      if (exactCanonical) {
        selectStatementFlat(exactCanonical);
        return;
      }
    }

    const rawClean = raw.replace(/[^a-z0-9]/gi, '').toUpperCase();
    const exactStripped = state.flats.find(
      (f) => f.flatNumber.replace(/[^a-z0-9]/gi, '').toUpperCase() === rawClean
    );
    if (exactStripped) {
      selectStatementFlat(exactStripped);
      return;
    }

    const matches = getMatchingFlatsForQuery(raw);
    if (matches.length === 1) {
      selectStatementFlat(matches[0]);
    } else if (matches.length > 1) {
      setSelectedStatementFlatId(null);
      setStatementMatches(matches);
      setStatementSearchError('');
      setShowStatementDropdown(false);
    } else {
      setSelectedStatementFlatId(null);
      setStatementMatches([]);
      setStatementSearchError(`No flat found matching "${raw}".`);
      setShowStatementDropdown(false);
    }
  };

  const selectedStatementFlat = useMemo(() => {
    if (!selectedStatementFlatId) return null;
    return state.flats.find((f) => f.id === selectedStatementFlatId) || null;
  }, [state.flats, selectedStatementFlatId]);

  const statementTransactions = useMemo(() => {
    if (!selectedStatementFlat) return [];
    const matching = state.transactions
      .filter(
        (t) =>
          t.flatId === selectedStatementFlat.id ||
          t.flatNumber === selectedStatementFlat.flatNumber
      )
      .sort(
        (a, b) =>
          (a.date || '').localeCompare(b.date || '') ||
          (a.timestamp || 0) - (b.timestamp || 0) ||
          (a.receiptNo || 0) - (b.receiptNo || 0)
      );

    let runningTotal = 0;
    return matching.map((tx) => {
      runningTotal += tx.amount;
      return { ...tx, runningTotal };
    });
  }, [state.transactions, selectedStatementFlat]);

  const statementTotalPaid = useMemo(
    () => statementTransactions.reduce((sum, t) => sum + t.amount, 0),
    [statementTransactions]
  );

  const statementPendingAmount = useMemo(() => {
    if (!selectedStatementFlat) return 0;
    return (state.outstandingBalances || [])
      .filter(
        (ob) =>
          ob.flatId === selectedStatementFlat.id ||
          ob.flatId === selectedStatementFlat.flatNumber
      )
      .reduce((sum, ob) => sum + ob.amount, 0);
  }, [state.outstandingBalances, selectedStatementFlat]);

  const handleDownload = () => {
    const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

    if (activeTab === 'DAILY') {
      exportVectorPDF({
        filename: `Collection_Report_${fromDate}_to_${toDate}.pdf`,
        title: 'Collection Report',
        subtitle: `Period: ${formatPdfDate(fromDate)} to ${formatPdfDate(toDate)}`,
        summary: [
          { label: 'Receipts Issued', value: `${rangeReport.length}` },
          { label: 'Total Collection', value: formatPdfCurrency(rangeTotal) },
        ],
        sections: [
          {
            columns: [
              { header: 'Recpt', width: 18 },
              { header: 'Date', width: 22 },
              { header: 'Flat', width: 20 },
              { header: 'Owner / Remarks' },
              { header: 'Mode', width: 18, align: 'center' },
              { header: 'Amount', width: 28, align: 'right' },
            ],
            rows: rangeReport.map((t) => [
              `#${t.receiptNo}`,
              formatPdfShortDate(t.date),
              t.flatNumber,
              t.remarks ? `${t.ownerName || '-'}\n${t.remarks}` : (t.ownerName || '-'),
              t.paymentMode || 'CASH',
              formatPdfCurrency(t.amount),
            ]),
            foot: rangeReport.length > 0
              ? [['', '', '', `Total (${rangeReport.length} Receipts Issued)`, '', formatPdfCurrency(rangeTotal)]]
              : undefined,
          },
        ],
      });
      return;
    }

    if (activeTab === 'OUTSTANDING') {
      const totalOutstanding = outstandingReportData.reduce((sum, f) => sum + f.arrears, 0);
      const subtitleParts = [`As of: ${formatPdfDate(getTodayDateString())}`];
      if (outstandingFromDate || outstandingToDate) {
        const fromLbl = outstandingFromDate ? formatPdfDate(outstandingFromDate) : 'Start';
        const toLbl = outstandingToDate ? formatPdfDate(outstandingToDate) : 'Latest';
        subtitleParts.push(`Period: ${fromLbl} to ${toLbl}`);
      }
      if (outstandingSearch.trim()) {
        subtitleParts.push(`Filter: "${outstandingSearch.trim()}"`);
      }

      exportVectorPDF({
        filename: `Consolidated_Outstanding_${getTodayDateString()}.pdf`,
        title: 'Consolidated Outstanding Report',
        subtitle: subtitleParts.join('  |  '),
        summary: [
          { label: 'Pending Flats', value: `${outstandingReportData.length} / ${state.flats.length}` },
          { label: 'Total Outstanding', value: formatPdfCurrency(totalOutstanding) },
        ],
        sections: [
          {
            columns: [
              { header: '#', width: 10, align: 'center' },
              { header: 'Flat', width: 20 },
              { header: 'Owner Name', width: 48 },
              { header: 'Pending Months Breakdown' },
              { header: 'Outstanding', width: 28, align: 'right' },
            ],
            rows: outstandingReportData.map((f, idx) => [
              idx + 1,
              f.flatNumber,
              f.ownerName || '-',
              f.monthsText,
              formatPdfCurrency(f.arrears),
            ]),
            foot: outstandingReportData.length > 0
              ? [['', '', '', `Total Outstanding (${outstandingReportData.length} Flats)`, formatPdfCurrency(totalOutstanding)]]
              : undefined,
          },
        ],
      });
      return;
    }

    if (activeTab === 'OWNERS' || activeTab === 'TENANTS') {
      const isTenants = activeTab === 'TENANTS';
      const filteredFlats = [...state.flats]
        .filter((f) => (isTenants ? f.isRented : !f.isRented))
        .sort((a, b) => a.flatNumber.localeCompare(b.flatNumber));

      exportVectorPDF({
        filename: `${isTenants ? 'Rental' : 'Owner'}_Directory_${getTodayDateString()}.pdf`,
        title: isTenants ? 'Rental Directory' : 'Owner Directory',
        subtitle: `As of: ${formatPdfDate(getTodayDateString())}  |  Total: ${filteredFlats.length} Flats`,
        sections: [
          {
            columns: isTenants
              ? [
                  { header: '#', width: 10, align: 'center' },
                  { header: 'Flat', width: 20 },
                  { header: 'Owner Name', width: 48 },
                  { header: 'Tenant Name', width: 48 },
                  { header: 'Contact (Tenant / Owner)' },
                ]
              : [
                  { header: '#', width: 10, align: 'center' },
                  { header: 'Flat', width: 20 },
                  { header: 'Owner Name', width: 64 },
                  { header: 'Mobile', width: 32 },
                  { header: 'Email' },
                ],
            rows: filteredFlats.map((f, idx) =>
              isTenants
                ? [
                    idx + 1,
                    f.flatNumber,
                    f.ownerName || '-',
                    f.tenantName || '-',
                    [f.tenantMobile, f.mobile].filter(Boolean).join(' / ') || '-',
                  ]
                : [
                    idx + 1,
                    f.flatNumber,
                    f.ownerName || '-',
                    f.mobile || '-',
                    f.email || '-',
                  ]
            ),
          },
        ],
      });
      return;
    }

    if (activeTab === 'UNPAID') {
      const monthLabel = formatMonthLabel(unpaidMonth, { month: 'long' });
      const totalPending = unpaidFlats.reduce((sum, flat) => sum + getUnpaidMonthAmount(flat, unpaidMonth), 0);

      exportVectorPDF({
        filename: `Pending_Payments_${unpaidMonth}.pdf`,
        title: 'Pending Payments List',
        subtitle: `Month: ${monthLabel}`,
        summary: [
          { label: 'Unpaid Flats', value: `${unpaidFlats.length} / ${state.flats.length}` },
          { label: 'Total Pending', value: formatPdfCurrency(totalPending) },
        ],
        sections: [
          {
            columns: [
              { header: '#', width: 12, align: 'center' },
              { header: 'Flat', width: 22 },
              { header: 'Owner Name' },
              { header: 'Mobile', width: 34 },
              { header: 'Due Amount', width: 30, align: 'right' },
            ],
            rows: unpaidFlats.map((flat, idx) => [
              idx + 1,
              flat.flatNumber,
              flat.ownerName || '-',
              flat.mobile || '-',
              formatPdfCurrency(getUnpaidMonthAmount(flat, unpaidMonth)),
            ]),
            foot: unpaidFlats.length > 0
              ? [['', '', `Total Pending (${unpaidFlats.length} Flats)`, '', formatPdfCurrency(totalPending)]]
              : undefined,
          },
        ],
      });
      return;
    }

    if (activeTab === 'DAILY_CASH') {
      const totalCash = dailyCashSummary.reduce((s, r) => s + r.cashAmount, 0);
      const totalCashReceipts = dailyCashSummary.reduce((s, r) => s + r.cashCount, 0);
      exportVectorPDF({
        filename: `Daily_Cash_Summary_${cashFromDate}_to_${cashToDate}.pdf`,
        title: 'Daily Cash Collection Summary',
        subtitle: `Period: ${formatPdfDate(cashFromDate)} to ${formatPdfDate(cashToDate)}`,
        summary: [
          { label: 'Collection Days', value: `${dailyCashSummary.length}` },
          { label: 'Cash Receipts', value: `${totalCashReceipts}` },
          { label: 'Total Cash Collected', value: formatPdfCurrency(totalCash) },
        ],
        sections: [
          {
            columns: [
              { header: '#', width: 12, align: 'center' },
              { header: 'Date', width: 32 },
              { header: 'Cash Receipts', width: 28, align: 'center' },
              { header: 'Receipt Range' },
              { header: 'Cash Collected', width: 36, align: 'right' },
            ],
            rows: dailyCashSummary.map((r, i) => [
              i + 1,
              formatPdfDate(r.date),
              `${r.cashCount}`,
              r.receiptRange,
              formatPdfCurrency(r.cashAmount),
            ]),
            foot:
              dailyCashSummary.length > 0
                ? [['', '', `${totalCashReceipts} Receipts`, 'GRAND TOTAL CASH', formatPdfCurrency(totalCash)]]
                : undefined,
          },
        ],
      });
      return;
    }

    if (activeTab === 'PARKING') {
      const active2WCount = parkingReportData.filter((r) => r.parking2WActive).length;
      const recorded4WCount = parkingReportData.filter((r) => r.has4WData).length;
      const total4WStickersAllotted = state.flats.filter((f) => Boolean((f.parking4WStickerNo || '').trim())).length;
      const monthly2WTotal = parkingReportData.reduce((s, r) => s + r.monthlyFee, 0);

      exportVectorPDF({
        filename: `Parking_Directory_${getTodayDateString()}.pdf`,
        title: 'Parking Allocation & Vehicle Register',
        subtitle: `As of ${formatPdfDate(getTodayDateString())}  |  2W Rate: ${formatPdfCurrency(billingSettings.parking2WRate)}/mo (4W: ${total4WStickersAllotted}/${TOTAL_4W_STICKERS} Stickers)`,
        orientation: 'landscape',
        summary: [
          { label: 'Flats Listed', value: `${parkingReportData.length}` },
          { label: 'Active 2W Stickers', value: `${active2WCount}` },
          { label: '4W Stickers / Cars', value: `${total4WStickersAllotted}/${TOTAL_4W_STICKERS} (${recorded4WCount} Data)` },
          { label: 'Monthly 2W Billing', value: formatPdfCurrency(monthly2WTotal) },
        ],
        sections: [
          {
            columns: [
              { header: '#', width: 10, align: 'center' },
              { header: 'Flat', width: 18 },
              { header: 'Owner Name', width: 46 },
              { header: 'Occupancy / Tenant', width: 44 },
              { header: '2W Sticker', width: 22, align: 'center' },
              { header: '2W Vehicle No.', width: 40 },
              { header: '4W Sticker', width: 22, align: 'center' },
              { header: '4W Vehicle No.', width: 40 },
              { header: '2W Fee/Mo', width: 22, align: 'right' },
            ],
            rows: parkingReportData.map((r, idx) => [
              idx + 1,
              r.flatNumber,
              r.ownerName || '-',
              r.isRented ? `Tenant: ${r.tenantName || 'Yes'}` : 'Owner',
              r.parking2WStickerNo ? `${r.parking2WStickerNo}${r.parking2WActive ? '' : ' (Off)'}` : '-',
              r.vehicle2WNumbers || '-',
              r.parking4WStickerNo || '-',
              r.vehicle4WNumbers || '-',
              r.monthlyFee > 0 ? formatPdfCurrency(r.monthlyFee) : '-',
            ]),
            foot:
              parkingReportData.length > 0
                ? [['', `${parkingReportData.length}`, 'TOTAL', '', `${active2WCount} Active`, '', `${recorded4WCount} 4W`, '', formatPdfCurrency(monthly2WTotal)]]
                : undefined,
          },
        ],
      });
      return;
    }

    if (activeTab === 'BILLING') {
      const formattedMonth = formatMonthLabel(billingMonth, { month: 'long' });
      const invoiceStart = billingSettings.invoiceStartMonth || '2027-01';
      if (billingMonth >= invoiceStart) {
        exportConsolidatedDemandPDF({
          monthStr: billingMonth,
          monthLabel: formattedMonth,
          rows: billingData.map((f) => ({
            flatNumber: f.flatNumber,
            ownerName: f.ownerName || '-',
            invoiceNo: f.invoiceNo || '-',
            isRented: f.isRentedForBill,
            maintenanceAmount: f.maintenanceAmount,
            parking2WAmount: f.parking2WAmount,
            paidAmount: f.paidCredit,
            previousArrears: f.previousArrears,
            currentDue: f.currentMonthDue,
            totalPayable: f.totalPayable,
            statusLabel: f.invoiceStatus,
          })),
        });
        return;
      }

      const totalInvoiced = billingData.reduce((acc, f) => acc + f.currentMonthDue, 0);
      const totalArrears = billingData.reduce((acc, f) => acc + f.previousArrears, 0);
      const grandTotalDue = billingData.reduce((acc, f) => acc + f.totalPayable, 0);

      exportVectorPDF({
        filename: `Demand_Notice_${billingMonth}.pdf`,
        title: 'Demand Notice & Monthly Invoices',
        subtitle: `Billing Month: ${formattedMonth} (Generated on 1st of Month)`,
        summary: [
          { label: 'Current Month Due', value: formatPdfCurrency(totalInvoiced) },
          { label: 'Past Arrears', value: formatPdfCurrency(totalArrears) },
          { label: 'Total Receivable', value: formatPdfCurrency(grandTotalDue) },
        ],
        sections: [
          {
            columns: [
              { header: 'Flat', width: 20 },
              { header: 'Owner / Resident' },
              { header: 'Rate', width: 28 },
              { header: 'Arrears', width: 26, align: 'right' },
              { header: 'Current', width: 26, align: 'right' },
              { header: 'Total Due', width: 28, align: 'right' },
            ],
            rows: billingData.map((flat) => [
              flat.flatNumber,
              flat.ownerName || '-',
              flat.isRented ? 'Rented (2,800)' : 'Owner (2,500)',
              flat.previousArrears > 0 ? formatPdfCurrency(flat.previousArrears) : '-',
              flat.isBillingMonthPaid ? 'Paid' : formatPdfCurrency(flat.currentMonthDue),
              formatPdfCurrency(flat.totalPayable),
            ]),
            foot: [
              [
                '',
                `Grand Total (${billingData.length} Flats)`,
                '',
                formatPdfCurrency(totalArrears),
                formatPdfCurrency(totalInvoiced),
                formatPdfCurrency(grandTotalDue),
              ],
            ],
          },
        ],
      });
      return;
    }

    if (activeTab === 'ADVANCE') {
      const formattedMonth = formatMonthLabel(advanceMonth, { month: 'long' });
      exportVectorPDF({
        filename: `Advance_Payments_${advanceMonth}.pdf`,
        title: 'Advance Payments Report',
        subtitle: `Paid in ${formattedMonth} for Future Months`,
        summary: [
          { label: 'Members Paid Advance', value: `${advanceReport.length}` },
          { label: 'Total Advance Collected', value: formatPdfCurrency(totalAdvanceAmount) },
        ],
        sections: [
          {
            columns: [
              { header: 'Recpt', width: 18 },
              { header: 'Flat', width: 20 },
              { header: 'Owner / Member', width: 46 },
              { header: 'Date', width: 22 },
              { header: 'Advance Months Covered' },
              { header: 'Advance Amt', width: 28, align: 'right' },
            ],
            rows: advanceReport.map((item) => [
              `#${item.transaction.receiptNo}`,
              item.flatNumber,
              item.ownerName || '-',
              formatPdfShortDate(item.paymentDate),
              item.advanceMonthsStr,
              formatPdfCurrency(item.advanceAmount),
            ]),
            foot: advanceReport.length > 0
              ? [['', '', '', '', `Total Advance (${advanceReport.length} Members)`, formatPdfCurrency(totalAdvanceAmount)]]
              : undefined,
          },
        ],
      });
      return;
    }

    if (activeTab === 'BANK_TRANSFER') {
      const monthLabel = formatMonthLabel(bankTransferMonth, { month: 'long' });
      const totalBankTransfers = bankTransferData.reduce((sum, t) => sum + t.amount, 0);

      exportVectorPDF({
        filename: `Bank_Transfer_Report_${bankTransferMonth}.pdf`,
        title: 'Bank Transfer Report',
        subtitle: `Month: ${monthLabel}`,
        summary: [
          { label: 'Bank Transfers', value: `${bankTransferData.length}` },
          { label: 'Total Bank Receipt', value: formatPdfCurrency(totalBankTransfers) },
        ],
        sections: [
          {
            columns: [
              { header: '#', width: 10, align: 'center' },
              { header: 'Recpt', width: 18 },
              { header: 'Date', width: 24 },
              { header: 'Flat', width: 20 },
              { header: 'Owner Name' },
              { header: 'Amount', width: 30, align: 'right' },
            ],
            rows: bankTransferData.map((t, idx) => [
              idx + 1,
              `#${t.receiptNo}`,
              formatPdfShortDate(t.date),
              t.flatNumber,
              t.ownerName || '-',
              formatPdfCurrency(t.amount),
            ]),
            foot: bankTransferData.length > 0
              ? [['', '', '', '', `Total Bank Transfers (${bankTransferData.length})`, formatPdfCurrency(totalBankTransfers)]]
              : undefined,
          },
        ],
      });
      return;
    }

    if (activeTab === 'STATEMENT') {
      if (!selectedStatementFlat) return;
      const occupancyLabel = selectedStatementFlat.isRented ? 'On Rental' : 'Owned';
      const infoGrid = [
        { label: 'Flat Number', value: selectedStatementFlat.flatNumber },
        { label: 'Occupancy Status', value: occupancyLabel },
        { label: 'Flat Owner Name', value: selectedStatementFlat.ownerName || '-' },
        { label: 'Owner Mobile', value: selectedStatementFlat.mobile || '-' },
      ];
      if (selectedStatementFlat.isRented && selectedStatementFlat.tenantName) {
        infoGrid.push(
          { label: 'Tenant Name', value: selectedStatementFlat.tenantName },
          { label: 'Tenant Mobile', value: selectedStatementFlat.tenantMobile || '-' }
        );
      }

      exportVectorPDF({
        filename: `Statement_${selectedStatementFlat.flatNumber}_${getTodayDateString()}.pdf`,
        title: 'Flat Payment Statement',
        subtitle: `Flat ${selectedStatementFlat.flatNumber}  |  ${occupancyLabel}`,
        infoGrid,
        summary: [
          { label: 'Receipts Paid', value: `${statementTransactions.length}` },
          { label: 'Total Amount Paid', value: formatPdfCurrency(statementTotalPaid) },
          { label: 'Current Outstanding', value: formatPdfCurrency(statementPendingAmount) },
        ],
        sections: [
          {
            sectionTitle: 'Transaction History & Paid Receipts',
            columns: [
              { header: '#', width: 9, align: 'center' },
              { header: 'Date', width: 23 },
              { header: 'Receipt No', width: 20, align: 'center' },
              { header: 'Transaction Statement' },
              { header: 'Mode', width: 15, align: 'center' },
              { header: 'Amount', width: 22, align: 'right' },
              { header: 'Amount Paid', width: 24, align: 'right' },
            ],
            rows: statementTransactions.map((t, idx) => {
              const payerNote =
                t.ownerName &&
                selectedStatementFlat.ownerName &&
                t.ownerName.trim().toLowerCase() !== selectedStatementFlat.ownerName.trim().toLowerCase()
                  ? ` (Paid by: ${t.ownerName})`
                  : '';
              const particulars = `${t.remarks || 'Maintenance Payment'}${payerNote}`;
              return [
                idx + 1,
                formatPdfDate(t.date),
                `#${t.receiptNo}`,
                particulars,
                t.paymentMode || 'CASH',
                formatPdfCurrency(t.amount),
                formatPdfCurrency(t.runningTotal),
              ];
            }),
            foot:
              statementTransactions.length > 0
                ? [
                    [
                      '',
                      '',
                      '',
                      `Total (${statementTransactions.length} Receipts Paid)`,
                      '',
                      formatPdfCurrency(statementTotalPaid),
                      formatPdfCurrency(statementTotalPaid),
                    ],
                  ]
                : undefined,
          },
        ],
      });
      return;
    }

    if (activeTab === 'ACTIVITY_LOG') {
      exportVectorPDF({
        filename: `Activity_Log_${getTodayDateString()}.pdf`,
        title: 'User Activity & Audit Log',
        subtitle: `Generated: ${formatPdfDate(getTodayDateString())}  |  Entries: ${activityLogs.length}`,
        orientation: 'landscape',
        summary: [
          { label: 'Records Exported', value: `${activityLogs.length}` },
          { label: 'Requested By', value: `${currentUser.fullName} (${currentUser.role})` },
        ],
        sections: [
          {
            columns: [
              { header: 'Timestamp', width: 38 },
              { header: 'User', width: 34 },
              { header: 'Role', width: 22 },
              { header: 'Action', width: 38 },
              { header: 'Summary' },
            ],
            rows: activityLogs.map((l) => [
              new Date(l.timestamp).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' }),
              l.username,
              l.userRole,
              l.action,
              l.summary,
            ]),
          },
        ],
      });
      return;
    }

    // AUDIT
    const surplus = auditData.totalIncome - auditData.totalExpense;
    const incomeRows: (string | number)[][] = [
      ['Maintenance Collection', formatPdfCurrency(auditData.maintenanceIncome)],
      ['Hall Bookings', formatPdfCurrency(auditData.hallIncome)],
      ...auditData.otherIncomeRecords.map((r) => [
        r.description ? `${r.category} (${r.description})` : r.category,
        formatPdfCurrency(r.amount),
      ]),
    ];
    const expenseRows: (string | number)[][] = Object.entries(auditData.expenseGroups).map(([cat, amt]) => [
      cat,
      formatPdfCurrency(amt),
    ]);

    exportVectorPDF({
      filename: `Audit_Report_${auditYear}.pdf`,
      title: 'Income & Expenditure Statement',
      subtitle: `Financial Year: ${auditYear}`,
      summary: [
        { label: 'Total Income', value: formatPdfCurrency(auditData.totalIncome) },
        { label: 'Total Expenditure', value: formatPdfCurrency(auditData.totalExpense) },
        { label: surplus >= 0 ? 'Net Surplus' : 'Net Deficit', value: formatPdfCurrency(surplus) },
      ],
      sections: [
        {
          sectionTitle: 'Income',
          columns: [
            { header: 'Particulars' },
            { header: 'Amount', width: 42, align: 'right' },
          ],
          rows: incomeRows,
          foot: [['Total Income', formatPdfCurrency(auditData.totalIncome)]],
        },
        {
          sectionTitle: 'Expenditure',
          columns: [
            { header: 'Category' },
            { header: 'Amount', width: 42, align: 'right' },
          ],
          rows: expenseRows,
          foot: [['Total Expenditure', formatPdfCurrency(auditData.totalExpense)]],
        },
      ],
      callout: {
        label: 'Surplus / (Deficit)',
        value: formatPdfCurrency(surplus),
      },
    });
  };

  const copyBroadcastNumbers = () => {
    const numbers = unpaidFlats
      .filter(f => f.mobile)
      .map(f => {
        let clean = f.mobile!.replace(/\D/g, '');
        if (clean.length === 10) clean = '91' + clean;
        return clean;
      })
      .join(', ');
    
    if (numbers) {
      navigator.clipboard.writeText(numbers);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } else {
      alert("No valid mobile numbers found for unpaid flats.");
    }
  };

  const auditData = useMemo(() => {
    // Income from maintenance
    const maintenanceIncome = state.transactions
      .filter(t => t.date.startsWith(auditYear))
      .reduce((sum, t) => sum + t.amount, 0);
      
    // Income from hall bookings
    const hallIncome = (state.hallBookings || [])
      .filter(h => h.bookingDate.startsWith(auditYear))
      .reduce((sum, h) => sum + h.amount, 0);
      
    // Other income
    const otherIncomeRecords = state.financialRecords.filter(r => r.type === 'INCOME' && r.date.startsWith(auditYear));
    const otherIncomeTotal = otherIncomeRecords.reduce((sum, r) => sum + r.amount, 0);
    
    const totalIncome = maintenanceIncome + hallIncome + otherIncomeTotal;
    
    // Expenses grouped by category (excluding VENDOR_BILL as they are tracked via EXPENSE payments)
    const expenses = state.financialRecords.filter(r => r.type === 'EXPENSE' && r.date.startsWith(auditYear));
    const expenseGroups = expenses.reduce((acc, r) => {
        acc[r.category] = (acc[r.category] || 0) + r.amount;
        return acc;
    }, {} as Record<string, number>);
    
    const totalExpense = expenses.reduce((sum, r) => sum + r.amount, 0);

    return { maintenanceIncome, hallIncome, otherIncomeRecords, otherIncomeTotal, totalIncome, expenseGroups, totalExpense };
  }, [state.transactions, state.hallBookings, state.financialRecords, auditYear]);

  const renderDailyReport = () => (
    <div className="space-y-6">
       <div className="flex justify-between items-center no-print">
          <div>
            <h2 className="text-lg font-bold text-slate-800 dark:text-white">Collection Report</h2>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-black tracking-widest">Custom Period</p>
          </div>
          <button 
            onClick={handleDownload} 
            className="flex items-center space-x-2 text-white bg-blue-600 px-4 py-2 rounded-xl text-xs font-bold hover:bg-blue-700 shadow-md transition-colors"
          >
            <Download size={14} />
            <span>Export PDF</span>
          </button>
        </div>

        {/* PRINT HEADER */}
        <div className="hidden print:block text-center mb-6 border-b-2 border-black pb-4">
            <h1 className="text-2xl font-black text-black mb-1 uppercase tracking-tight">CONTINENTAL HEIGHTS B WING</h1>
            <h2 className="text-lg font-bold text-black uppercase">
              Collection Report
            </h2>
            <p className="text-sm text-black font-medium">
              Period: {formatDate(fromDate)} to {formatDate(toDate)}
            </p>
        </div>

        {/* DATE PICKERS */}
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm no-print transition-colors">
          <div className="grid grid-cols-2 gap-4 mb-4">
             <div>
                <label className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-black mb-1.5 block ml-1">From Date</label>
                <div className="relative">
                  <CalendarDays size={14} className="absolute left-3 top-3 text-slate-400" />
                  <input
                      type="date"
                      value={fromDate}
                      onChange={(e) => setFromDate(e.target.value)}
                      className="w-full font-bold text-slate-800 dark:text-white bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl pl-9 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
             </div>
             <div>
                <label className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-black mb-1.5 block ml-1">To Date</label>
                <div className="relative">
                  <CalendarDays size={14} className="absolute left-3 top-3 text-slate-400" />
                  <input
                      type="date"
                      value={toDate}
                      onChange={(e) => setToDate(e.target.value)}
                      className="w-full font-bold text-slate-800 dark:text-white bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl pl-9 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
             </div>
          </div>
          
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center">
             <div>
               <span className="text-[10px] text-slate-400 font-bold uppercase block mb-1 tracking-widest">Receipts Issued</span>
               <span className="text-lg font-black text-slate-800 dark:text-white tracking-tight">{rangeReport.length} Receipts</span>
             </div>
             <div className="text-right">
               <span className="text-[10px] text-slate-400 font-bold uppercase block mb-1 tracking-widest">Total Collection</span>
               <span className="text-2xl font-black text-green-600 dark:text-green-400 tracking-tight">{formatCurrency(rangeTotal)}</span>
             </div>
          </div>
        </div>

        {/* REPORT TABLE */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden print:border-black print:shadow-none print:rounded-none">
             <div className="flex items-center bg-slate-900 dark:bg-slate-800 p-4 border-b border-slate-200 dark:border-slate-800 text-[10px] font-black text-white uppercase tracking-widest print:bg-slate-100 print:text-black">
                <div className="w-10 shrink-0">No</div>
                <div className="w-20 shrink-0">Date</div>
                <div className="w-16 shrink-0">Flat</div>
                <div className="flex-1 px-2">Owner / Remarks</div>
                <div className="w-20 shrink-0 text-right">Amount</div>
                <div className="w-20 shrink-0 text-center no-print"></div>
             </div>
             
             <div className="divide-y divide-slate-100 dark:divide-slate-800 print:divide-black">
                {rangeReport.length === 0 ? (
                   <div className="p-12 text-center text-slate-400 dark:text-slate-500 text-sm">No transactions found for this period.</div>
                ) : rangeReport.map((t, idx) => (
                  <div key={t.id || `${t.receiptNo}-${t.flatId}-${t.date}-${idx}`} className="flex items-center p-4 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors print:p-2">
                    <div className="w-10 shrink-0 font-mono text-slate-400 dark:text-slate-500 print:text-black">#{t.receiptNo}</div>
                    <div className="w-20 shrink-0 text-slate-500 dark:text-slate-400 print:text-black">{formatShortDate(t.date)}</div>
                    <div className="w-16 shrink-0 font-black text-slate-800 dark:text-white print:text-black">{t.flatNumber}</div>
                    <div className="flex-1 px-2 break-words text-slate-600 dark:text-slate-300 print:text-black font-medium">
                      {t.ownerName}
                      {t.remarks && <div className="text-[10px] text-slate-400 font-normal mt-0.5">{t.remarks}</div>}
                    </div>
                    <div className="w-20 shrink-0 text-right font-black text-slate-900 dark:text-white print:text-black">
                        {formatCurrency(t.amount)}
                    </div>
                    <div className="w-20 shrink-0 flex justify-end space-x-1 no-print">
                        {onEditTransaction && !isAuditor && !isDateLocked(t.date, lockDate, currentUser.role) && (
                          <button 
                            onClick={() => onEditTransaction(t)}
                            className="text-blue-600 dark:text-blue-400 p-1.5 hover:bg-blue-100 dark:hover:bg-blue-900/30 rounded-lg transition-colors"
                            title="View/Edit Receipt"
                          >
                            <Edit2 size={14} />
                          </button>
                        )}
                        <a href={generateWhatsAppLink(t.mobile, t.receiptNo, t.ownerName, t.flatNumber, t.amount, formatDate(t.date), t.remarks, t.breakdownText, t.invoiceIds)} target="_blank" rel="noreferrer" className="text-green-600 dark:text-green-400 p-1.5 hover:bg-green-100 dark:hover:bg-green-900/30 rounded-lg transition-colors">
                            <Share2 size={14} />
                        </a>
                    </div>
                  </div>
                ))}
                
                {rangeReport.length > 0 && (
                   <div className="flex items-center p-4 bg-slate-50 dark:bg-slate-800/50 print:bg-slate-100">
                      <div className="flex-1 text-right font-black uppercase text-[10px] tracking-widest text-slate-400 dark:text-slate-500 print:text-black">
                        Total {rangeReport.length} Receipts Issued
                      </div>
                      <div className="w-20 text-right font-black text-slate-900 dark:text-white print:text-black ml-2">{formatCurrency(rangeTotal)}</div>
                      <div className="w-20 no-print"></div>
                   </div>
                )}
             </div>
        </div>
        
        {/* PRINT FOOTER */}
        <div className="hidden print:block mt-8">
            <p className="text-center text-[8px] text-slate-500">Document generated by Continental Heights B Wing Manager App on {new Date().toLocaleString()}</p>
        </div>
    </div>
  );

  const renderUnpaidList = () => {
    const totalPendingAmountForMonth = unpaidFlats.reduce((sum, flat) => {
        return sum + getUnpaidMonthAmount(flat, unpaidMonth);
    }, 0);

    return (
    <div className="space-y-6">
       <div className="flex justify-between items-center no-print">
        <div className="flex items-center space-x-2">
            <h2 className="text-lg font-bold text-slate-800 dark:text-white">Pending Payments</h2>
            <span className="bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400 px-2 py-0.5 rounded-full text-[10px] font-bold">{unpaidFlats.length}</span>
        </div>
        <div className="flex space-x-2">
            <button 
                onClick={copyBroadcastNumbers}
                className="flex items-center space-x-2 text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 rounded-xl text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-700 shadow-sm transition-colors"
                title="Copy all numbers for WhatsApp Broadcast"
            >
                {copied ? <CheckCircle2 size={14} className="text-green-500" /> : <Copy size={14} />}
                <span className="hidden sm:inline">{copied ? 'Copied!' : 'Copy Numbers'}</span>
            </button>
            <button onClick={handleDownload} className="flex items-center space-x-2 text-white bg-blue-600 px-4 py-2 rounded-xl text-xs font-bold hover:bg-blue-700 shadow-md transition-colors">
                <Download size={14} />
                <span className="hidden sm:inline">Export PDF</span>
            </button>
        </div>
       </div>

       {/* Month Selector for Unpaid */}
       <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between no-print">
            <button onClick={handlePrevMonth} className="p-2 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors">
                <ChevronLeft size={20} className="text-slate-600 dark:text-slate-300" />
            </button>
            <div className="text-center">
                <span className="text-[10px] text-slate-400 font-black uppercase tracking-widest block">Month</span>
                <span className="font-bold text-slate-800 dark:text-white uppercase">{formatMonthLabel(unpaidMonth, { month: 'long' })}</span>
            </div>
            <button onClick={handleNextMonth} className="p-2 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors">
                <ChevronRight size={20} className="text-slate-600 dark:text-slate-300" />
            </button>
       </div>

       <div className="hidden print:block text-center mb-6 border-b-2 border-black pb-4">
            <h1 className="text-2xl font-black text-black mb-1 uppercase tracking-tight">CONTINENTAL HEIGHTS B WING</h1>
            <h2 className="text-lg font-bold text-black uppercase">PENDING PAYMENTS</h2>
            <p className="text-sm text-black">Month: {formatMonthLabel(unpaidMonth, { month: 'long' })}</p>
       </div>

       <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden print:border-black print:rounded-none">
        <div className="flex items-center bg-black p-4 border-b border-black text-[10px] font-black text-white uppercase tracking-widest">
           <div className="w-20 shrink-0">Flat</div>
           <div className="flex-1 px-2">Owner</div>
           <div className="w-24 shrink-0 text-right">Amount</div>
           <div className="w-10 shrink-0 text-center no-print"></div>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800 print:divide-black">
          {unpaidFlats.map(flat => (
            <div key={flat.id} className="flex items-center p-4 text-xs">
               <div className="w-20 shrink-0 font-black text-slate-800 dark:text-white print:text-black">{flat.flatNumber}</div>
               <div className="flex-1 px-2 break-words text-slate-600 dark:text-slate-300 print:text-black font-medium">{flat.ownerName || '-'}</div>
               <div className="w-24 shrink-0 text-right font-black text-red-600 dark:text-red-400 print:text-black">
                  {formatCurrency(getUnpaidMonthAmount(flat, unpaidMonth))}
               </div>
               <div className="w-10 shrink-0 flex justify-center no-print">
                   {flat.mobile && (
                     <a href={generateReminderLink(flat.mobile, flat.ownerName, flat.flatNumber, getUnpaidMonthAmount(flat, unpaidMonth))} target="_blank" rel="noreferrer" className="text-green-600 dark:text-green-400 p-1.5 hover:bg-green-100 dark:hover:bg-green-900/30 rounded-lg transition-colors" title="Send WhatsApp Reminder">
                        <MessageCircle size={18} />
                     </a>
                   )}
               </div>
            </div>
          ))}

          {unpaidFlats.length > 0 && (
             <div className="flex items-center p-4 bg-slate-50 dark:bg-slate-800/50 print:bg-slate-100">
                <div className="flex-1 text-right font-black uppercase text-[10px] tracking-widest text-slate-500 dark:text-slate-400 print:text-black">Total Pending</div>
                <div className="w-24 shrink-0 text-right font-black text-red-600 dark:text-red-400 text-sm print:text-black pl-2">
                   {formatCurrency(totalPendingAmountForMonth)}
                </div>
                <div className="w-10 shrink-0 no-print"></div>
             </div>
          )}

          {unpaidFlats.length === 0 && (
             <div className="p-12 text-center text-slate-400 font-bold italic">Congratulations! No pending payments for {formatMonthLabel(unpaidMonth, { month: 'long', includeYear: false })}.</div>
          )}
        </div>
       </div>

       {/* PRINT FOOTER */}
       <div className="hidden print:block mt-8">
           <p className="text-center text-[8px] text-slate-500">Document generated by Continental Heights B Wing Manager App on {new Date().toLocaleString()}</p>
       </div>
    </div>
  )};

  const renderAuditReport = () => (
    <div className="space-y-6">
       <div className="flex justify-between items-center no-print">
          <div>
            <h2 className="text-lg font-bold text-slate-800 dark:text-white">Year-End Audit Report</h2>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-black tracking-widest">Income & Expenditure</p>
          </div>
          <button 
            onClick={handleDownload} 
            className="flex items-center space-x-2 text-white bg-blue-600 px-4 py-2 rounded-xl text-xs font-bold hover:bg-blue-700 shadow-md transition-colors"
          >
            <Download size={14} />
            <span className="hidden sm:inline">Export PDF</span>
          </button>
        </div>

        {/* PRINT HEADER */}
        <div className="hidden print:block text-center mb-6 border-b-2 border-black pb-4">
            <h1 className="text-2xl font-black text-black mb-1 uppercase tracking-tight">CONTINENTAL HEIGHTS B WING</h1>
            <h2 className="text-lg font-bold text-black uppercase">
              Income & Expenditure Statement
            </h2>
            <p className="text-sm text-black font-medium">
              Financial Year: {auditYear}
            </p>
        </div>

        {/* YEAR SELECTOR */}
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between no-print">
            <button onClick={() => setAuditYear((parseInt(auditYear) - 1).toString())} className="p-2 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors">
                <ChevronLeft size={20} className="text-slate-600 dark:text-slate-300" />
            </button>
            <div className="text-center">
                <span className="text-[10px] text-slate-400 font-black uppercase tracking-widest block">Year</span>
                <span className="font-bold text-slate-800 dark:text-white text-xl">{auditYear}</span>
            </div>
            <button onClick={() => setAuditYear((parseInt(auditYear) + 1).toString())} className="p-2 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors">
                <ChevronRight size={20} className="text-slate-600 dark:text-slate-300" />
            </button>
        </div>

        {/* AUDIT TABLES */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* INCOME SIDE */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden print:border-black print:rounded-none">
                <div className="bg-green-50 dark:bg-green-900/20 p-4 border-b border-slate-200 dark:border-slate-800 print:bg-slate-100 print:border-black">
                    <h3 className="font-black text-green-800 dark:text-green-400 uppercase tracking-widest text-sm print:text-black">Income</h3>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 print:divide-black">
                    <div className="flex justify-between p-4 text-sm">
                        <span className="text-slate-600 dark:text-slate-300 print:text-black">Maintenance Collection</span>
                        <span className="font-bold text-slate-800 dark:text-white print:text-black">{formatCurrency(auditData.maintenanceIncome)}</span>
                    </div>
                    <div className="flex justify-between p-4 text-sm">
                        <span className="text-slate-600 dark:text-slate-300 print:text-black">Hall Bookings</span>
                        <span className="font-bold text-slate-800 dark:text-white print:text-black">{formatCurrency(auditData.hallIncome)}</span>
                    </div>
                    {auditData.otherIncomeRecords.map(r => (
                        <div key={r.id} className="flex justify-between p-4 text-sm">
                            <span className="text-slate-600 dark:text-slate-300 print:text-black">{r.category} {r.description ? `(${r.description})` : ''}</span>
                            <span className="font-bold text-slate-800 dark:text-white print:text-black">{formatCurrency(r.amount)}</span>
                        </div>
                    ))}
                    <div className="flex justify-between p-4 bg-slate-50 dark:bg-slate-800/50 print:bg-slate-100 border-t border-slate-200 dark:border-slate-700 print:border-black">
                        <span className="font-black uppercase tracking-widest text-xs text-slate-800 dark:text-white print:text-black">Total Income</span>
                        <span className="font-black text-green-600 dark:text-green-400 print:text-black">{formatCurrency(auditData.totalIncome)}</span>
                    </div>
                </div>
            </div>

            {/* EXPENDITURE SIDE */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden print:border-black print:rounded-none">
                <div className="bg-red-50 dark:bg-red-900/20 p-4 border-b border-slate-200 dark:border-slate-800 print:bg-slate-100 print:border-black">
                    <h3 className="font-black text-red-800 dark:text-red-400 uppercase tracking-widest text-sm print:text-black">Expenditure</h3>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 print:divide-black">
                    {Object.entries(auditData.expenseGroups).length === 0 ? (
                        <div className="p-8 text-center text-slate-400 text-sm">No expenses recorded.</div>
                    ) : (
                        Object.entries(auditData.expenseGroups).map(([category, amount]) => (
                            <div key={category} className="flex justify-between p-4 text-sm">
                                <span className="text-slate-600 dark:text-slate-300 print:text-black">{category}</span>
                                <span className="font-bold text-slate-800 dark:text-white print:text-black">{formatCurrency(amount)}</span>
                            </div>
                        ))
                    )}
                    <div className="flex justify-between p-4 bg-slate-50 dark:bg-slate-800/50 print:bg-slate-100 border-t border-slate-200 dark:border-slate-700 print:border-black">
                        <span className="font-black uppercase tracking-widest text-xs text-slate-800 dark:text-white print:text-black">Total Expenditure</span>
                        <span className="font-black text-red-600 dark:text-red-400 print:text-black">{formatCurrency(auditData.totalExpense)}</span>
                    </div>
                </div>
            </div>
        </div>

        {/* SUMMARY */}
        <div className="mt-6 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-6 print:border-black print:rounded-none">
            <div className="flex justify-between items-center">
                <span className="font-black uppercase tracking-widest text-sm text-slate-800 dark:text-white print:text-black">Surplus / (Deficit)</span>
                <span className={`text-2xl font-black ${auditData.totalIncome >= auditData.totalExpense ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'} print:text-black`}>
                    {formatCurrency(auditData.totalIncome - auditData.totalExpense)}
                </span>
            </div>
        </div>
        
        {/* PRINT FOOTER */}
        <div className="hidden print:block mt-8">
            <p className="text-center text-[8px] text-slate-500">Document generated by Continental Heights B Wing Manager App on {new Date().toLocaleString()}</p>
        </div>
    </div>
  );

   const handleGenerateInvoicesForBillingMonth = () => {
     if (!refreshState) return;
     const { newState, createdCount } = generateMonthlyInvoicesForMonth(state, billingMonth);
     refreshState(newState);
     setBillingNotice(
       createdCount > 0
         ? `Generated ${createdCount} numbered monthly invoice(s) for ${formatMonthLabel(billingMonth, { month: 'long' })} (pre-paid advances automatically credited).`
         : `All invoices for ${formatMonthLabel(billingMonth, { month: 'long' })} are already generated.`
     );
     setTimeout(() => setBillingNotice(null), 5000);
   };

   const isBillingMonthLocked = isDateLocked(billingMonth, lockDate, currentUser.role);

   const handleOpenInvoiceEdit = (inv: Invoice) => {
     if (isAuditor || isBillingMonthLocked) return;
     setEditingInvoice(inv);
     setEditInvMaint(inv.maintenanceAmount);
     setEditInvPark(inv.parking2WAmount);
     setEditInvRented(Boolean(inv.isRented));
     setEditInvNotes(inv.notes || '');
   };

   const handleSaveInvoiceEdit = (e: React.FormEvent) => {
     e.preventDefault();
     if (!editingInvoice || !refreshState || isAuditor || isBillingMonthLocked) return;
     const newState = updateInvoiceRecord(state, editingInvoice.id, {
       maintenanceAmount: Math.max(0, Number(editInvMaint) || 0),
       parking2WAmount: Math.max(0, Number(editInvPark) || 0),
       isRented: editInvRented,
       notes: editInvNotes.trim(),
     });
     refreshState(newState);
     setBillingNotice(`Updated invoice ${editingInvoice.invoiceNo}.`);
     setEditingInvoice(null);
     setTimeout(() => setBillingNotice(null), 4000);
   };

   const renderBillingReport = () => {
    const formattedMonth = formatMonthLabel(billingMonth, { month: 'long' });
    const invoiceStart = billingSettings.invoiceStartMonth || '2027-01';
    const isModernPeriod = billingMonth >= invoiceStart;
    const generatedCount = billingData.filter((f) => Boolean(f.invoice)).length;
    const ungeneratedCount = billingData.length - generatedCount;

    const totalInvoiced = billingData.reduce((acc, f) => acc + f.currentMonthDue, 0);
    const totalParking = billingData.reduce((acc, f) => acc + f.parking2WAmount, 0);
    const totalArrears = billingData.reduce((acc, f) => acc + f.previousArrears, 0);
    const grandTotalDue = billingData.reduce((acc, f) => acc + f.totalPayable, 0);

    return (
      <div className="space-y-5">
         {editingInvoice && (
           <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm no-print">
             <form onSubmit={handleSaveInvoiceEdit} className="bg-white dark:bg-slate-900 rounded-2xl p-5 max-w-sm w-full shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
               <div className="flex items-center justify-between">
                 <div>
                   <h3 className="text-base font-black text-slate-900 dark:text-white">Edit Unpaid Invoice</h3>
                   <p className="text-xs font-mono text-indigo-600 dark:text-indigo-400">
                     {editingInvoice.invoiceNo} • Flat {editingInvoice.flatNumber}
                   </p>
                 </div>
                 <button type="button" onClick={() => setEditingInvoice(null)} className="text-slate-400 hover:text-slate-600">
                   <X size={18} />
                 </button>
               </div>

               <div className="space-y-3 text-xs">
                 <div>
                   <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Maintenance Amount (₹)</label>
                   <input
                     type="number"
                     min={0}
                     value={editInvMaint}
                     onChange={(e) => setEditInvMaint(Number(e.target.value))}
                     className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold"
                   />
                 </div>

                 <div>
                   <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">2-Wheeler Parking Charge (₹)</label>
                   <input
                     type="number"
                     min={0}
                     value={editInvPark}
                     onChange={(e) => setEditInvPark(Number(e.target.value))}
                     className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold"
                   />
                 </div>

                 <label className="flex items-center space-x-2 cursor-pointer pt-1">
                   <input
                     type="checkbox"
                     checked={editInvRented}
                     onChange={(e) => {
                       const nextRented = e.target.checked;
                       setEditInvRented(nextRented);
                       if (editInvMaint === 2500 || editInvMaint === 2800) {
                         setEditInvMaint(nextRented ? 2800 : 2500);
                       }
                     }}
                     className="w-4 h-4 rounded border-slate-300 text-blue-600"
                   />
                   <span className="font-semibold text-slate-700 dark:text-slate-300">Rented Flat (₹2,800 base rate)</span>
                 </label>

                 <div>
                   <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Note (Optional)</label>
                   <input
                     type="text"
                     value={editInvNotes}
                     onChange={(e) => setEditInvNotes(e.target.value)}
                     placeholder="e.g. Sticker stopped mid-month"
                     className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-medium"
                   />
                 </div>

                 <div className="bg-slate-100 dark:bg-slate-800 px-3 py-2 rounded-xl flex justify-between font-bold text-slate-700 dark:text-slate-200">
                   <span>New Total (Paid: ₹{editingInvoice.paidAmount || 0})</span>
                   <span>₹{(Math.max(0, Number(editInvMaint) || 0) + Math.max(0, Number(editInvPark) || 0)).toLocaleString('en-IN')}</span>
                 </div>
               </div>

               <div className="flex space-x-2 pt-1">
                 <button type="button" onClick={() => setEditingInvoice(null)} className="flex-1 py-2.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-xl font-bold text-xs">
                   Cancel
                 </button>
                 <button type="submit" className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-xs">
                   Save Invoice
                 </button>
               </div>
             </form>
           </div>
         )}

         <div className="flex flex-wrap justify-between items-center gap-2 no-print">
          <div>
              <h2 className="text-lg font-bold text-slate-800 dark:text-white">Demand Notice & Invoices</h2>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-black tracking-widest">
                {isModernPeriod ? `Numbered Invoices + 2W Parking (From ${formatMonthLabel(invoiceStart, { month: 'short' })})` : 'Pre-2027 Legacy View (Unchanged)'}
              </p>
          </div>
          <div className="flex items-center gap-2">
            {isModernPeriod && isBillingMonthLocked && !isAdmin && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                <Lock size={12} /> Locked Period
              </span>
            )}
            {isModernPeriod && ungeneratedCount > 0 && refreshState && !isAuditor && !isBillingMonthLocked && (
              <button
                onClick={handleGenerateInvoicesForBillingMonth}
                className="flex items-center space-x-1.5 text-white bg-emerald-600 px-3.5 py-2 rounded-xl text-xs font-bold hover:bg-emerald-700 shadow-md transition-colors"
              >
                <PlusCircle size={14} />
                <span>Generate Invoices ({ungeneratedCount})</span>
              </button>
            )}
            <button onClick={handleDownload} className="flex items-center space-x-1.5 text-white bg-blue-600 px-3.5 py-2 rounded-xl text-xs font-bold hover:bg-blue-700 shadow-md transition-colors">
                <Download size={14} />
                <span>{isModernPeriod ? 'All Flats PDF' : 'Export PDF'}</span>
            </button>
          </div>
         </div>

         {billingNotice && (
           <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 no-print">
             <CheckCircle2 size={16} className="shrink-0" />
             <span>{billingNotice}</span>
           </div>
         )}

         {/* Monthly Rates Banner */}
         <div className="bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 p-3.5 rounded-2xl flex flex-wrap items-center justify-between gap-2 text-xs no-print">
            <div className="flex items-center flex-wrap gap-2">
              <span className="font-bold text-slate-800 dark:text-slate-200">Rate Rules:</span>
              <span className="bg-white dark:bg-slate-900 px-2 py-0.5 rounded-md border border-blue-200 dark:border-blue-800 font-semibold text-blue-700 dark:text-blue-300">Owner: ₹2,500/mo</span>
              <span className="bg-white dark:bg-slate-900 px-2 py-0.5 rounded-md border border-amber-200 dark:border-amber-800 font-semibold text-amber-700 dark:text-amber-300">Rented: ₹2,800/mo</span>
              <span className="bg-white dark:bg-slate-900 px-2 py-0.5 rounded-md border border-indigo-200 dark:border-indigo-800 font-semibold text-indigo-700 dark:text-indigo-300">2W Parking: ₹{billingSettings.parking2WRate}/mo (from {formatMonthLabel(billingSettings.parking2WEffectiveMonth, { month: 'short' })})</span>
            </div>
            {!isModernPeriod && (
              <button
                type="button"
                onClick={() => setBillingMonth(invoiceStart)}
                className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                Jump to {formatMonthLabel(invoiceStart, { month: 'short' })} &rarr;
              </button>
            )}
         </div>

         {/* Month Selector for Billing */}
         <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between no-print">
              <button onClick={handlePrevBillingMonth} className="p-2 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors">
                  <ChevronLeft size={20} className="text-slate-600 dark:text-slate-300" />
              </button>
              <div className="text-center">
                  <span className="text-[10px] text-slate-400 font-black uppercase tracking-widest block">Invoice Billing Month</span>
                  <span className="font-bold text-slate-800 dark:text-white uppercase">{formattedMonth}</span>
                  {isModernPeriod && (
                    <span className="block text-[10px] font-semibold text-slate-500 mt-0.5">
                      {generatedCount}/{billingData.length} Numbered Invoices Generated
                    </span>
                  )}
              </div>
              <button onClick={handleNextBillingMonth} className="p-2 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors">
                  <ChevronRight size={20} className="text-slate-600 dark:text-slate-300" />
              </button>
         </div>

         {/* Summary Cards */}
         <div className={`grid ${isModernPeriod ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'} gap-3 no-print`}>
            <div className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800">
              <p className="text-[10px] uppercase font-bold text-slate-400">Net Current Due</p>
              <p className="text-base font-black text-slate-800 dark:text-white mt-0.5">{formatCurrency(totalInvoiced)}</p>
            </div>
            {isModernPeriod && (
              <div className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800">
                <p className="text-[10px] uppercase font-bold text-indigo-500">2W Parking</p>
                <p className="text-base font-black text-indigo-600 dark:text-indigo-400 mt-0.5">{formatCurrency(totalParking)}</p>
              </div>
            )}
            <div className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800">
              <p className="text-[10px] uppercase font-bold text-slate-400">Past Arrears</p>
              <p className="text-base font-black text-red-600 dark:text-red-400 mt-0.5">{formatCurrency(totalArrears)}</p>
            </div>
            <div className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800">
              <p className="text-[10px] uppercase font-bold text-slate-400">Total Receivable</p>
              <p className="text-base font-black text-blue-600 dark:text-blue-400 mt-0.5">{formatCurrency(grandTotalDue)}</p>
            </div>
         </div>

         <div className="hidden print:block text-center mb-6 border-b-2 border-black pb-4">
              <h1 className="text-2xl font-black text-black mb-1 uppercase tracking-tight">CONTINENTAL HEIGHTS B WING</h1>
              <h2 className="text-lg font-bold text-black uppercase">DEMAND NOTICE & MONTHLY INVOICES</h2>
              <p className="text-sm text-black">Billing Month: {formattedMonth} (Generated on 1st of Month)</p>
         </div>

         <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-x-auto print:border-black print:rounded-none">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-900 dark:bg-slate-800 text-white text-[10px] font-black uppercase tracking-widest print:bg-slate-100 print:text-black">
                <th className="py-3 px-3 w-20 text-left">Flat</th>
                {isModernPeriod && <th className="py-3 px-3 text-left">Invoice No.</th>}
                <th className="py-3 px-3 text-left">Owner / Resident</th>
                <th className="py-3 px-3 text-left">Status</th>
                {isModernPeriod && <th className="py-3 px-3 text-right">Maint.</th>}
                {isModernPeriod && <th className="py-3 px-3 text-right">2W Park</th>}
                {isModernPeriod && <th className="py-3 px-3 text-right">Paid/Cr.</th>}
                <th className="py-3 px-3 text-right">Arrears</th>
                <th className="py-3 px-3 text-right">Current Due</th>
                <th className="py-3 px-3 text-right">Total Due</th>
                <th className="py-3 px-3 text-center no-print">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 print:divide-black">
              {billingData.map(flat => (
                <tr key={flat.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                  <td className="py-3 px-3 font-black text-slate-800 dark:text-white print:text-black">{flat.flatNumber}</td>
                  {isModernPeriod && (
                    <td className="py-3 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {flat.invoiceNo ? (
                        <div>
                          <div className="font-bold">{flat.invoiceNo}</div>
                          <span className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded ${
                            flat.invoiceStatus === 'PAID'
                              ? 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300'
                              : flat.invoiceStatus === 'PARTIAL'
                              ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300'
                              : 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300'
                          }`}>
                            {flat.invoiceStatus}
                          </span>
                        </div>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                  )}
                  <td className="py-3 px-3 font-medium text-slate-600 dark:text-slate-300 print:text-black">{flat.ownerName || '-'}</td>
                  <td className="py-3 px-3">
                    {flat.isRentedForBill ? (
                      <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/50">
                        Rented (₹2,800)
                      </span>
                    ) : (
                      <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800/50">
                        Owner (₹2,500)
                      </span>
                    )}
                  </td>
                  {isModernPeriod && (
                    <td className="py-3 px-3 text-right font-mono text-slate-600 dark:text-slate-300">
                      {formatCurrency(flat.maintenanceAmount)}
                    </td>
                  )}
                  {isModernPeriod && (
                    <td className="py-3 px-3 text-right font-mono font-bold text-indigo-600 dark:text-indigo-400">
                      {flat.parking2WAmount > 0 ? formatCurrency(flat.parking2WAmount) : '-'}
                    </td>
                  )}
                  {isModernPeriod && (
                    <td className="py-3 px-3 text-right font-mono text-emerald-600 dark:text-emerald-400">
                      {flat.paidCredit > 0 ? formatCurrency(flat.paidCredit) : '-'}
                    </td>
                  )}
                  <td className={`py-3 px-3 text-right font-mono font-bold ${flat.previousArrears > 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-500'} print:text-black`}>
                    {flat.previousArrears > 0 ? formatCurrency(flat.previousArrears) : '-'}
                  </td>
                  <td className="py-3 px-3 text-right font-mono font-bold text-slate-700 dark:text-slate-300 print:text-black">
                    {flat.isBillingMonthPaid ? (
                      <span className="text-green-600 dark:text-green-400 font-bold">Paid</span>
                    ) : (
                      formatCurrency(flat.currentMonthDue)
                    )}
                  </td>
                  <td className="py-3 px-3 text-right font-black text-slate-900 dark:text-white print:text-black">
                    {formatCurrency(flat.totalPayable)}
                  </td>
                  <td className="py-3 px-3 text-center no-print">
                    <div className="flex items-center justify-center gap-1">
                      {flat.invoice && flat.invoice.status !== 'PAID' && refreshState && !isAuditor && !isBillingMonthLocked && (
                        <button
                          type="button"
                          onClick={() => handleOpenInvoiceEdit(flat.invoice!)}
                          className="text-indigo-600 dark:text-indigo-400 p-1.5 hover:bg-indigo-100 dark:hover:bg-indigo-900/30 rounded-lg transition-colors"
                          title="Edit Unpaid Invoice"
                        >
                          <Edit2 size={15} />
                        </button>
                      )}
                      {isModernPeriod && (
                        <button
                          type="button"
                          onClick={() =>
                            exportIndividualDemandPDF({
                              invoiceNo: flat.invoiceNo || undefined,
                              monthStr: billingMonth,
                              monthLabel: formattedMonth,
                              issueDate: flat.invoice?.issueDate,
                              dueDate: flat.invoice?.dueDate,
                              flatNumber: flat.flatNumber,
                              ownerName: flat.ownerName || '-',
                              isRented: flat.isRentedForBill,
                              maintenanceAmount: flat.maintenanceAmount,
                              parking2WAmount: flat.parking2WAmount,
                              paidAmount: flat.paidCredit,
                              previousArrears: flat.previousArrears,
                              breakdown: flat.breakdown,
                              totalPayable: flat.totalPayable,
                              notes: flat.invoice?.notes,
                            })
                          }
                          className="text-blue-600 dark:text-blue-400 p-1.5 hover:bg-blue-100 dark:hover:bg-blue-900/30 rounded-lg transition-colors"
                          title="Download Individual Demand PDF"
                        >
                          <FileText size={16} />
                        </button>
                      )}
                      {flat.mobile && (
                        <a 
                          href={generateSmartBillLink(flat.mobile, flat.ownerName, flat.flatNumber, formattedMonth, flat.currentMonthDue, flat.previousArrears, flat.totalPayable, flat.breakdown, flat.isRentedForBill, flat.parking2WAmount, flat.invoiceNo || undefined)} 
                          target="_blank" 
                          rel="noreferrer" 
                          className="inline-flex items-center justify-center text-green-600 dark:text-green-400 p-1.5 hover:bg-green-100 dark:hover:bg-green-900/30 rounded-lg transition-colors" 
                          title="Send Invoice via WhatsApp"
                        >
                          <MessageCircle size={16} />
                        </a>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
         </div>
         
         {/* PRINT FOOTER */}
         <div className="hidden print:block mt-8">
             <p className="text-center text-[8px] text-slate-500">Document generated by Continental Heights B Wing Manager App on {new Date().toLocaleString()}</p>
         </div>
      </div>
    );
  };

  const renderParkingReport = () => {
    const active2W = parkingReportData.filter((r) => r.parking2WActive).length;
    const total4W = parkingReportData.filter((r) => r.has4WData).length;
    const total4WStickers = state.flats.filter((f) => Boolean((f.parking4WStickerNo || '').trim())).length;
    const dupCount = parkingReportData.filter((r) => r.dup2W || r.dup4W).length;
    const monthly2WRevenue = parkingReportData.reduce((s, r) => s + r.monthlyFee, 0);

    return (
      <div className="space-y-5">
        <div className="flex justify-between items-center no-print">
          <div>
            <h2 className="text-lg font-bold text-slate-800 dark:text-white">Parking Register & Sticker Report</h2>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-black tracking-widest">
              2-Wheeler Billed (₹{billingSettings.parking2WRate}/mo) • 4-Wheeler ({total4WStickers}/{TOTAL_4W_STICKERS} Stickers • Data Only)
            </p>
          </div>
          <button
            onClick={handleDownload}
            className="flex items-center space-x-2 text-white bg-blue-600 px-4 py-2 rounded-xl text-xs font-bold hover:bg-blue-700 shadow-md transition-colors"
          >
            <Download size={14} />
            <span>Export PDF</span>
          </button>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 no-print">
          <div className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800">
            <p className="text-[10px] uppercase font-bold text-slate-400">Flats Listed</p>
            <p className="text-lg font-black text-slate-800 dark:text-white">{parkingReportData.length}</p>
          </div>
          <div className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800">
            <p className="text-[10px] uppercase font-bold text-indigo-500">Active 2W Stickers</p>
            <p className="text-lg font-black text-indigo-600 dark:text-indigo-400">{active2W}</p>
          </div>
          <div className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800">
            <p className="text-[10px] uppercase font-bold text-amber-500">4W Stickers ({total4W} Cars)</p>
            <p className="text-lg font-black text-slate-800 dark:text-white">
              {total4WStickers} <span className="text-xs font-semibold text-slate-400">/ {TOTAL_4W_STICKERS}</span>
            </p>
          </div>
          <div className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800">
            <p className="text-[10px] uppercase font-bold text-emerald-500">Est. Monthly 2W Fee</p>
            <p className="text-lg font-black text-emerald-600 dark:text-emerald-400">{formatCurrency(monthly2WRevenue)}</p>
          </div>
        </div>

        {/* Filter & Search */}
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3 no-print">
          <div className="relative">
            <Search className="absolute left-3.5 top-2.5 text-slate-400" size={16} />
            <input
              type="text"
              placeholder="Search flat, owner, tenant, sticker #, or vehicle number..."
              value={parkingSearch}
              onChange={(e) => setParkingSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {([
              ['ALL_REGISTERED', 'Active / Vehicles'],
              ['2W_ACTIVE', '2W Billed Active'],
              ['4W_RECORDED', '4W Recorded (Data)'],
              ['DUPLICATES', `Duplicates${dupCount > 0 ? ` (${dupCount})` : ''}`],
              ['ALL_FLATS', `All ${state.flats.length} Serials (001-${String(state.flats.length).padStart(3, '0')})`],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setParkingFilter(key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  parkingFilter === key
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Table */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-x-auto print:border-black print:rounded-none">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-900 dark:bg-slate-800 text-white text-[10px] font-black uppercase tracking-widest">
                <th className="py-3 px-3 text-left">Flat</th>
                <th className="py-3 px-3 text-left">Owner Name</th>
                <th className="py-3 px-3 text-left">Occupancy / Tenant</th>
                <th className="py-3 px-3 text-left">2W Sticker</th>
                <th className="py-3 px-3 text-left">2W Vehicle No.</th>
                <th className="py-3 px-3 text-left">4W Sticker &amp; Vehicle No.</th>
                <th className="py-3 px-3 text-right">Monthly 2W</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {parkingReportData.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-slate-400 italic">
                    No parking records match this filter.
                  </td>
                </tr>
              ) : (
                parkingReportData.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                    <td className="py-3 px-3 font-black text-slate-900 dark:text-white">{r.flatNumber}</td>
                    <td className="py-3 px-3 font-medium text-slate-700 dark:text-slate-300">{r.ownerName || '-'}</td>
                    <td className="py-3 px-3">
                      {r.isRented ? (
                        <div>
                          <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                            Tenant
                          </span>
                          {r.tenantName && (
                            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">{r.tenantName}</p>
                          )}
                        </div>
                      ) : (
                        <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300">
                          Owner
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 font-mono font-bold">
                      {r.parking2WStickerNo ? (
                        <span className={r.dup2W ? 'text-red-600 dark:text-red-400 inline-flex items-center gap-1' : 'text-slate-900 dark:text-white'}>
                          {r.dup2W && <AlertTriangle size={12} />}
                          {r.parking2WStickerNo}
                          {!r.parking2WActive && <span className="text-[10px] font-normal text-slate-400"> (Inactive)</span>}
                        </span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-slate-700 dark:text-slate-300 font-mono text-[11px]">
                      {r.vehicle2WNumbers || '-'}
                    </td>
                    <td className="py-3 px-3 text-slate-600 dark:text-slate-400 text-[11px]">
                      {r.parking4WStickerNo && (
                        <span className={`font-mono font-bold mr-1.5 ${r.dup4W ? 'text-red-600' : 'text-slate-800 dark:text-slate-200'}`}>
                          #{r.parking4WStickerNo}
                        </span>
                      )}
                      <span>{r.vehicle4WNumbers || (r.parking4WStickerNo ? '' : '-')}</span>
                    </td>
                    <td className="py-3 px-3 text-right font-black text-emerald-600 dark:text-emerald-400">
                      {r.monthlyFee > 0 ? formatCurrency(r.monthlyFee) : '-'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const renderDailyCashReport = () => {
    const totalCash = dailyCashSummary.reduce((s, r) => s + r.cashAmount, 0);
    const totalCashReceipts = dailyCashSummary.reduce((s, r) => s + r.cashCount, 0);

    return (
      <div className="space-y-5">
        <div className="flex justify-between items-center no-print">
          <div>
            <h2 className="text-lg font-bold text-slate-800 dark:text-white">Daily Cash Summary Report</h2>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-black tracking-widest">
              Date-wise Cash Receipts &amp; Totals
            </p>
          </div>
          <button
            onClick={handleDownload}
            className="flex items-center space-x-2 text-white bg-blue-600 px-4 py-2 rounded-xl text-xs font-bold hover:bg-blue-700 shadow-md transition-colors"
          >
            <Download size={14} />
            <span>Export PDF</span>
          </button>
        </div>

        {/* Date Pickers + Totals */}
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm no-print space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-black mb-1.5 block ml-1">From Date</label>
              <input
                type="date"
                value={cashFromDate}
                onChange={(e) => setCashFromDate(e.target.value)}
                className="w-full font-bold text-slate-800 dark:text-white bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-black mb-1.5 block ml-1">To Date</label>
              <input
                type="date"
                value={cashToDate}
                onChange={(e) => setCashToDate(e.target.value)}
                className="w-full font-bold text-slate-800 dark:text-white bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 gap-3">
            <div>
              <span className="text-[10px] text-slate-400 font-bold uppercase block tracking-widest">Cash Days</span>
              <span className="text-lg font-black text-slate-800 dark:text-white">{dailyCashSummary.length}</span>
            </div>
            <div>
              <span className="text-[10px] text-slate-400 font-bold uppercase block tracking-widest">Cash Receipts</span>
              <span className="text-lg font-black text-slate-800 dark:text-white">{totalCashReceipts}</span>
            </div>
            <div className="text-right">
              <span className="text-[10px] text-slate-400 font-bold uppercase block tracking-widest">Total Cash Collected</span>
              <span className="text-xl font-black text-emerald-600 dark:text-emerald-400">{formatCurrency(totalCash)}</span>
            </div>
          </div>
        </div>

        {/* Date-wise Table */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-900 dark:bg-slate-800 text-white text-[10px] font-black uppercase tracking-widest">
                <th className="py-3 px-4 text-left">Date</th>
                <th className="py-3 px-4 text-center">Cash Receipts</th>
                <th className="py-3 px-4 text-left">Receipt Range</th>
                <th className="py-3 px-4 text-right">Cash Collected</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {dailyCashSummary.length === 0 ? (
                <tr>
                  <td colSpan={4} className="p-10 text-center text-slate-400 italic">
                    No cash collections found in this date range.
                  </td>
                </tr>
              ) : (
                dailyCashSummary.map((row) => (
                  <tr key={row.date} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                    <td className="py-3 px-4 font-bold text-slate-800 dark:text-white whitespace-nowrap">{formatDate(row.date)}</td>
                    <td className="py-3 px-4 text-center font-bold text-slate-700 dark:text-slate-300">{row.cashCount}</td>
                    <td className="py-3 px-4 font-mono text-slate-500 dark:text-slate-400">{row.receiptRange}</td>
                    <td className="py-3 px-4 text-right font-black text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(row.cashAmount)}
                    </td>
                  </tr>
                ))
              )}
              {dailyCashSummary.length > 0 && (
                <tr className="bg-slate-50 dark:bg-slate-800/50 font-black">
                  <td className="py-3 px-4 uppercase text-[10px] tracking-widest text-slate-500">Grand Total</td>
                  <td className="py-3 px-4 text-center text-slate-800 dark:text-white">{totalCashReceipts}</td>
                  <td className="py-3 px-4 text-slate-500">{dailyCashSummary.length} Day(s)</td>
                  <td className="py-3 px-4 text-right text-emerald-600 dark:text-emerald-400 text-sm">
                    {formatCurrency(totalCash)}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const renderAdvanceReport = () => {
    const formattedMonth = formatMonthLabel(advanceMonth, { month: 'long' });

    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center no-print">
          <div>
            <h2 className="text-lg font-bold text-slate-800 dark:text-white">Advance Payments Report</h2>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-black tracking-widest">
              Paid in {formattedMonth} for Future Months
            </p>
          </div>
          <button onClick={handleDownload} className="flex items-center space-x-2 text-white bg-blue-600 px-4 py-2 rounded-xl text-xs font-bold hover:bg-blue-700 shadow-md transition-colors">
            <Download size={14} />
            <span className="hidden sm:inline">Export PDF</span>
          </button>
        </div>

        {/* Month Selector */}
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between no-print">
          <button onClick={handlePrevAdvanceMonth} className="p-2 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors">
            <ChevronLeft size={20} className="text-slate-600 dark:text-slate-300" />
          </button>
          <div className="text-center">
            <span className="text-[10px] text-slate-400 font-black uppercase tracking-widest block">Payment Month</span>
            <span className="font-bold text-slate-800 dark:text-white uppercase">{formattedMonth}</span>
          </div>
          <button onClick={handleNextAdvanceMonth} className="p-2 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors">
            <ChevronRight size={20} className="text-slate-600 dark:text-slate-300" />
          </button>
        </div>

        {/* PRINT HEADER */}
        <div className="hidden print:block text-center mb-6 border-b-2 border-black pb-4">
          <h1 className="text-2xl font-black text-black mb-1 uppercase tracking-tight">CONTINENTAL HEIGHTS B WING</h1>
          <h2 className="text-lg font-bold text-black uppercase">ADVANCE PAYMENTS REPORT</h2>
          <p className="text-sm text-black">Payment Month: {formattedMonth}</p>
        </div>

        {/* Summary Card */}
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex justify-between items-center no-print">
          <div>
            <span className="text-[10px] text-slate-400 font-black uppercase tracking-widest block">Advance Payments</span>
            <span className="text-lg font-black text-slate-800 dark:text-white">{advanceReport.length} Members Paid Advance</span>
          </div>
          <div className="text-right">
            <span className="text-[10px] text-slate-400 font-black uppercase tracking-widest block">Total Advance Collected</span>
            <span className="text-xl font-black text-green-600 dark:text-green-400">{formatCurrency(totalAdvanceAmount)}</span>
          </div>
        </div>

        {/* Report Table */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-x-auto print:border-black print:shadow-none print:rounded-none">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-900 dark:bg-slate-800 text-white text-[10px] font-black uppercase tracking-widest print:bg-slate-100 print:text-black">
                <th className="py-3 px-4 w-16 text-left">Recpt</th>
                <th className="py-3 px-4 w-20 text-left">Flat</th>
                <th className="py-3 px-4 text-left">Owner / Member</th>
                <th className="py-3 px-4 w-24 text-left">Date</th>
                <th className="py-3 px-4 text-left">Advance Months Covered</th>
                <th className="py-3 px-4 w-28 text-right">Advance Amount</th>
                <th className="py-3 px-4 w-12 text-center no-print">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 print:divide-black">
              {advanceReport.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-12 text-center text-slate-400 dark:text-slate-500 font-medium italic">
                    No advance payments recorded in {formattedMonth}.
                  </td>
                </tr>
              ) : (
                advanceReport.map((item, idx) => (
                  <tr key={item.transaction.id || `${item.transaction.receiptNo}-${item.transaction.flatId}-${item.transaction.date}-${idx}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                    <td className="py-3 px-4 font-mono text-slate-400 dark:text-slate-500 print:text-black">#{item.transaction.receiptNo}</td>
                    <td className="py-3 px-4 font-black text-slate-800 dark:text-white print:text-black">{item.flatNumber}</td>
                    <td className="py-3 px-4 font-medium text-slate-700 dark:text-slate-300 print:text-black">{item.ownerName}</td>
                    <td className="py-3 px-4 text-slate-500 dark:text-slate-400 print:text-black">{formatShortDate(item.paymentDate)}</td>
                    <td className="py-3 px-4 font-bold text-green-700 dark:text-green-400 print:text-black">
                      {item.advanceMonthsStr}
                    </td>
                    <td className="py-3 px-4 text-right font-black text-green-600 dark:text-green-400 print:text-black">
                      {formatCurrency(item.advanceAmount)}
                    </td>
                    <td className="py-3 px-4 text-center no-print">
                      {item.mobile && (
                        <a 
                          href={generateWhatsAppLink(item.mobile, item.transaction.receiptNo, item.ownerName, item.flatNumber, item.transaction.amount, formatDate(item.paymentDate), item.transaction.remarks, item.transaction.breakdownText, item.transaction.invoiceIds)} 
                          target="_blank" 
                          rel="noreferrer" 
                          className="inline-flex items-center justify-center text-green-600 dark:text-green-400 p-1.5 hover:bg-green-100 dark:hover:bg-green-900/30 rounded-lg transition-colors"
                          title="Share Receipt via WhatsApp"
                        >
                          <Share2 size={16} />
                        </a>
                      )}
                    </td>
                  </tr>
                ))
              )}
              {advanceReport.length > 0 && (
                <tr className="bg-slate-50 dark:bg-slate-800/50 print:bg-slate-100 font-black">
                  <td colSpan={5} className="py-3 px-4 text-right uppercase text-[10px] tracking-widest text-slate-500 print:text-black">
                    Total Advance Collected ({advanceReport.length} Members)
                  </td>
                  <td className="py-3 px-4 text-right text-green-600 dark:text-green-400 print:text-black">
                    {formatCurrency(totalAdvanceAmount)}
                  </td>
                  <td className="no-print"></td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* PRINT FOOTER */}
        <div className="hidden print:block mt-8">
          <p className="text-center text-[8px] text-slate-500">Document generated by Continental Heights B Wing Manager App on {new Date().toLocaleString()}</p>
        </div>
      </div>
    );
  };

  const renderOutstandingReport = () => {
    const outstandingData = outstandingReportData;
    const totalOutstanding = outstandingData.reduce((sum, f) => sum + f.arrears, 0);
    const hasFilters = Boolean(outstandingSearch.trim() || outstandingFromDate || outstandingToDate);

    return (
      <div className="space-y-4">
         <div className="flex justify-between items-center no-print">
          <div>
              <h2 className="text-lg font-bold text-slate-800 dark:text-white">Consolidated Outstanding</h2>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-black tracking-widest">
                {outstandingData.length} {outstandingData.length === 1 ? 'Flat' : 'Flats'} Pending
              </p>
          </div>
          <button onClick={handleDownload} className="flex items-center space-x-2 text-white bg-blue-600 px-4 py-2 rounded-xl text-xs font-bold hover:bg-blue-700 shadow-md transition-colors">
              <Download size={14} />
              <span className="hidden sm:inline">Export PDF</span>
          </button>
         </div>

         <div className="hidden print:block text-center mb-6 border-b-2 border-black pb-4">
              <h1 className="text-2xl font-black text-black mb-1 uppercase tracking-tight">CONTINENTAL HEIGHTS B WING</h1>
              <h2 className="text-lg font-bold text-black uppercase">CONSOLIDATED OUTSTANDING</h2>
              <p className="text-sm text-black">As of: {new Date().toLocaleDateString('en-IN')}</p>
         </div>

         {/* Search & Date Range Filters */}
         <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3 no-print">
            <div className="relative">
              <Search className="absolute left-3.5 top-2.5 text-slate-400" size={16} />
              <input
                type="text"
                placeholder="Search flat number or owner name..."
                value={outstandingSearch}
                onChange={(e) => setOutstandingSearch(e.target.value)}
                className="w-full pl-9 pr-9 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500 placeholder:text-slate-400"
              />
              {outstandingSearch && (
                <button
                  type="button"
                  onClick={() => setOutstandingSearch('')}
                  className="absolute right-2.5 top-2 p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  title="Clear search"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
              <div className="flex-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1 block">From Date</label>
                <input
                  type="date"
                  value={outstandingFromDate}
                  onChange={(e) => setOutstandingFromDate(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="flex-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1 block">To Date</label>
                <input
                  type="date"
                  value={outstandingToDate}
                  onChange={(e) => setOutstandingToDate(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setOutstandingSearch('');
                    setOutstandingFromDate('');
                    setOutstandingToDate('');
                  }}
                  className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 text-xs font-bold transition-colors shrink-0"
                >
                  Clear All
                </button>
              )}
            </div>
         </div>
         
         <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between no-print">
            <div>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-bold uppercase tracking-widest block">
                {hasFilters ? 'Filtered Outstanding' : 'Total Outstanding'}
              </span>
              {hasFilters && (
                <span className="text-[11px] text-slate-400 dark:text-slate-500 font-medium">
                  {outstandingData.length} matching {outstandingData.length === 1 ? 'flat' : 'flats'}
                </span>
              )}
            </div>
            <span className="text-xl font-black text-red-600 dark:text-red-400">{formatCurrency(totalOutstanding)}</span>
         </div>

         <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden print:border-black print:rounded-none">
          <div className="flex items-center bg-slate-900 dark:bg-slate-800 p-4 border-b border-slate-200 dark:border-slate-800 text-[10px] font-black text-white uppercase tracking-widest print:bg-slate-100 print:text-black">
             <div className="w-16 shrink-0">Flat</div>
             <div className="flex-1 px-2">Owner &amp; Pending Months</div>
             <div className="w-28 shrink-0 text-right">Outstanding</div>
             <div className="w-10 shrink-0 text-center no-print"></div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 print:divide-black">
            {outstandingData.map(flat => (
              <div key={flat.id} className="flex items-center p-4 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors print:p-2">
                 <div className="w-16 shrink-0 font-black text-slate-800 dark:text-white print:text-black">{flat.flatNumber}</div>
                 <div className="flex-1 px-2 min-w-0">
                    <div className="break-words text-slate-700 dark:text-slate-200 print:text-black font-semibold">{flat.ownerName || '-'}</div>
                    {flat.monthsText && (
                      <div className="text-[10px] text-slate-400 dark:text-slate-400 print:text-black mt-0.5 break-words">{flat.monthsText}</div>
                    )}
                 </div>
                 <div className="w-28 shrink-0 text-right font-black text-red-600 dark:text-red-400 print:text-black">
                    {formatCurrency(flat.arrears)}
                 </div>
                 <div className="w-10 shrink-0 flex justify-center no-print">
                     {flat.mobile && (
                       <a 
                          href={generateDetailedReminderLink(flat.mobile, flat.ownerName, flat.flatNumber, flat.arrears, flat.breakdown)} 
                          target="_blank" 
                          rel="noreferrer" 
                          className="text-green-600 dark:text-green-400 p-1.5 hover:bg-green-100 dark:hover:bg-green-900/30 rounded-lg transition-colors" 
                          title="Send Reminder via WhatsApp"
                       >
                          <MessageCircle size={18} />
                       </a>
                     )}
                 </div>
              </div>
            ))}
            {outstandingData.length === 0 && (
              <div className="p-12 text-center text-slate-400 dark:text-slate-500 font-bold italic">
                {hasFilters ? 'No outstanding balances match your search/date filter.' : 'No outstanding payments found.'}
              </div>
            )}
            
            <div className="flex items-center p-4 bg-slate-50 dark:bg-slate-800/50 print:bg-slate-100">
                <div className="flex-1 text-right font-black uppercase text-[10px] tracking-widest text-slate-500 dark:text-slate-400 print:text-black">
                  {hasFilters ? 'Filtered Total' : 'Total Outstanding'}
                </div>
                <div className="w-28 text-right font-black text-red-600 dark:text-red-400 print:text-black ml-2">{formatCurrency(totalOutstanding)}</div>
                <div className="w-10 no-print"></div>
            </div>
          </div>
         </div>

         {/* PRINT FOOTER */}
         <div className="hidden print:block mt-8">
             <p className="text-center text-[8px] text-slate-500">Document generated by Continental Heights B Wing Manager App on {new Date().toLocaleString()}</p>
         </div>
      </div>
    );
  };
  
  
  const renderDirectory = (type: 'OWNERS' | 'TENANTS') => {
    const isTenants = type === 'TENANTS';
    const title = isTenants ? 'Rental Directory' : 'Owner Directory';
    const filteredFlats = [...state.flats]
      .filter(f => (isTenants ? f.isRented : !f.isRented))
      .sort((a,b) => a.flatNumber.localeCompare(b.flatNumber));

    return (
      <div className="space-y-6">
         <div className="flex justify-between items-center no-print">
          <div>
              <h2 className="text-lg font-bold text-slate-800 dark:text-white">{title}</h2>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-black tracking-widest">{filteredFlats.length} Flats</p>
          </div>
          <button onClick={handleDownload} className="flex items-center space-x-2 text-white bg-blue-600 px-4 py-2 rounded-xl text-xs font-bold hover:bg-blue-700 shadow-md transition-colors">
              <Download size={14} />
              <span className="hidden sm:inline">Export PDF</span>
          </button>
         </div>

         <div className="hidden print:block text-center mb-6 border-b-2 border-black pb-4">
              <h1 className="text-2xl font-black text-black mb-1 uppercase tracking-tight">CONTINENTAL HEIGHTS B WING</h1>
              <h2 className="text-lg font-bold text-black uppercase">{title.toUpperCase()}</h2>
         </div>
         
         <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden print:border-black print:rounded-none">
          <div className="flex items-center bg-slate-900 dark:bg-slate-800 p-4 border-b border-slate-200 dark:border-slate-800 text-[10px] font-black text-white uppercase tracking-widest print:bg-slate-100 print:text-black">
             <div className="w-16 shrink-0">Flat</div>
             <div className="flex-1 px-2">Name</div>
             <div className="w-32 shrink-0">Telephone</div>
             <div className="w-10 shrink-0 text-center no-print"></div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 print:divide-black">
            {filteredFlats.map(flat => (
              <div key={flat.id} className="flex items-center p-4 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors print:p-2">
                 <div className="w-16 shrink-0 font-black text-slate-800 dark:text-white print:text-black">{flat.flatNumber}</div>
                 <div className="flex-1 px-2 break-words text-slate-600 dark:text-slate-300 print:text-black font-medium">{flat.ownerName || '-'}</div>
                 <div className="w-40 sm:w-48 shrink-0 text-slate-600 dark:text-slate-300 print:text-black">
                    <div className="font-mono">{flat.mobile || '-'}</div>
                    {flat.email && (
                      <div className="text-[10px] text-slate-400 dark:text-slate-400 print:text-black break-all mt-0.5">{flat.email}</div>
                    )}
                 </div>
                 <div className="w-10 shrink-0 flex justify-center no-print">
                     {flat.mobile && (
                       <a 
                          href={getWhatsAppChatUrl(flat.mobile)} 
                          target="_blank" 
                          rel="noreferrer" 
                          className="text-green-600 dark:text-green-400 p-1.5 hover:bg-green-100 dark:hover:bg-green-900/30 rounded-lg transition-colors" 
                       >
                          <MessageCircle size={18} />
                       </a>
                     )}
                 </div>
              </div>
            ))}
            {filteredFlats.length === 0 && (
               <div className="p-8 text-center text-slate-500 italic">No flats found in this category.</div>
            )}
          </div>
         </div>

         {/* PRINT FOOTER */}
         <div className="hidden print:block mt-8">
             <p className="text-center text-[8px] text-slate-500">Document generated by Continental Heights B Wing Manager App on {new Date().toLocaleString()}</p>
         </div>
      </div>
    );
  };

const renderBankTransferReport = () => {
    const totalBankTransfers = bankTransferData.reduce((sum, t) => sum + t.amount, 0);

    return (
      <div className="space-y-6">
         <div className="flex justify-between items-center no-print">
            <div>
              <h2 className="text-lg font-bold text-slate-800 dark:text-white">Bank Transfer Report</h2>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-black tracking-widest">Month-wise Details</p>
            </div>
            <button 
              onClick={handleDownload} 
              className="flex items-center space-x-2 text-white bg-blue-600 px-4 py-2 rounded-xl text-xs font-bold hover:bg-blue-700 shadow-md transition-colors"
            >
              <Download size={14} />
              <span className="hidden sm:inline">Export PDF</span>
            </button>
          </div>

          <div className="hidden print:block text-center mb-6 border-b-2 border-black pb-4">
              <h1 className="text-2xl font-black text-black mb-1 uppercase tracking-tight">CONTINENTAL HEIGHTS B WING</h1>
              <h2 className="text-lg font-bold text-black uppercase">
                Bank Transfer Report
              </h2>
              <p className="text-sm text-black font-medium">
                Month: {formatMonthLabel(bankTransferMonth, { month: 'long' })}
              </p>
          </div>

          {/* MONTH PICKER */}
          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between no-print">
              <button onClick={handlePrevBankTransferMonth} className="p-2 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors">
                  <ChevronLeft size={20} className="text-slate-600 dark:text-slate-300" />
              </button>
              <div className="text-center">
                  <span className="text-[10px] text-slate-400 font-black uppercase tracking-widest block">Month</span>
                  <span className="font-bold text-slate-800 dark:text-white uppercase">{formatMonthLabel(bankTransferMonth, { month: 'long' })}</span>
              </div>
              <button onClick={handleNextBankTransferMonth} className="p-2 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors">
                  <ChevronRight size={20} className="text-slate-600 dark:text-slate-300" />
              </button>
          </div>
          
          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex justify-between items-center no-print">
               <span className="text-xs text-slate-400 font-bold uppercase">Total Bank Receipt</span>
               <span className="text-xl font-black text-indigo-600 dark:text-indigo-400 tracking-tight">{formatCurrency(totalBankTransfers)}</span>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden print:border-black print:shadow-none print:rounded-none">
               <div className="flex items-center bg-slate-900 dark:bg-slate-800 p-4 border-b border-slate-200 dark:border-slate-800 text-[10px] font-black text-white uppercase tracking-widest print:bg-slate-100 print:text-black">
                  <div className="w-12 shrink-0">Recpt</div>
                  <div className="w-20 shrink-0">Date</div>
                  <div className="w-16 shrink-0">Flat</div>
                  <div className="flex-1 px-2">Owner</div>
                  <div className="w-24 shrink-0 text-right">Amount</div>
               </div>
               
               <div className="divide-y divide-slate-100 dark:divide-slate-800 print:divide-black">
                  {bankTransferData.length === 0 ? (
                     <div className="p-12 text-center text-slate-400 dark:text-slate-500 text-sm font-medium">No bank transfers found for this month.</div>
                  ) : bankTransferData.map((t, idx) => {
                    const canEditBankTx = Boolean(onEditTransaction && !isAuditor && !isDateLocked(t.date, lockDate, currentUser.role));
                    return (
                    <div
                      key={t.id || `${t.receiptNo}-${t.flatId}-${t.date}-${idx}`}
                      className={`flex items-center p-4 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors print:p-2 ${canEditBankTx ? 'cursor-pointer' : ''}`}
                      onClick={() => { if (canEditBankTx && onEditTransaction) onEditTransaction(t); }}
                    >
                      <div className="w-12 shrink-0 font-mono text-slate-400 dark:text-slate-500 print:text-black">#{t.receiptNo}</div>
                      <div className="w-20 shrink-0 text-slate-500 dark:text-slate-400 print:text-black">{formatShortDate(t.date)}</div>
                      <div className="w-16 shrink-0 font-black text-slate-800 dark:text-white print:text-black">{t.flatNumber}</div>
                      <div className="flex-1 px-2 font-medium text-slate-600 dark:text-slate-300 print:text-black break-words">
                        {t.ownerName}
                      </div>
                      <div className="w-24 shrink-0 text-right font-black text-indigo-600 dark:text-indigo-400 print:text-black">
                         {formatCurrency(t.amount)}
                      </div>
                    </div>
                    );
                  })}
               </div>
               
               {bankTransferData.length > 0 && (
                 <div className="hidden print:flex items-center p-4 bg-slate-100 border-t-2 border-black font-black uppercase text-sm">
                   <div className="flex-1 text-right pr-4 tracking-widest">Total Transfer</div>
                   <div className="w-32 text-right">{formatCurrency(totalBankTransfers)}</div>
                 </div>
               )}
          </div>
          
           <div className="hidden print:block mt-8">
               <p className="text-center text-[8px] text-slate-500">Document generated by Continental Heights B Wing Manager App on {new Date().toLocaleString()}</p>
           </div>
      </div>
    );
  };

  const renderStatementReport = () => (
    <div className="space-y-5">
      <div className="flex justify-between items-center no-print">
        <div>
          <h2 className="text-lg font-bold text-slate-800 dark:text-white">Flat Payment Statement</h2>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-black tracking-widest">
            Search Flat Receipt History & Ledger
          </p>
        </div>
        <button
          onClick={handleDownload}
          disabled={!selectedStatementFlat}
          className={`flex items-center space-x-2 px-4 py-2 rounded-xl text-xs font-bold shadow-md transition-colors ${
            selectedStatementFlat
              ? 'text-white bg-blue-600 hover:bg-blue-700'
              : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-600 cursor-not-allowed shadow-none'
          }`}
        >
          <Download size={14} />
          <span>Export PDF</span>
        </button>
      </div>

      {/* PRINT HEADER */}
      {selectedStatementFlat && (
        <div className="hidden print:block text-center mb-6 border-b-2 border-black pb-4">
          <h1 className="text-2xl font-black text-black mb-1 uppercase tracking-tight">CONTINENTAL HEIGHTS B WING</h1>
          <h2 className="text-lg font-bold text-black uppercase">FLAT PAYMENT STATEMENT</h2>
          <p className="text-sm text-black font-medium">
            Flat {selectedStatementFlat.flatNumber} — {selectedStatementFlat.ownerName} ({selectedStatementFlat.isRented ? 'On Rental' : 'Owned'})
          </p>
        </div>
      )}

      {/* SEARCH BAR */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm no-print space-y-3">
        <form onSubmit={handleStatementSearch} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-3 text-slate-400" size={16} />
            <input
              type="text"
              placeholder="Enter Flat Number (e.g. B803, B-0803) or Owner Name..."
              value={statementQuery}
              onFocus={() => {
                if (statementQuery.trim() && statementQuery !== selectedStatementFlat?.flatNumber) {
                  setShowStatementDropdown(true);
                }
              }}
              onBlur={() => setShowStatementDropdown(false)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setShowStatementDropdown(false);
              }}
              onChange={(e) => {
                setStatementQuery(e.target.value);
                setStatementSearchError('');
                setShowStatementDropdown(true);
              }}
              className="w-full pl-10 pr-9 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500 placeholder:text-slate-400"
            />
            {statementQuery && (
              <button
                type="button"
                onClick={() => {
                  setStatementQuery('');
                  setSelectedStatementFlatId(null);
                  setStatementMatches([]);
                  setStatementSearchError('');
                  setShowStatementDropdown(false);
                }}
                className="absolute right-3 top-2.5 p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                title="Clear search"
              >
                <X size={16} />
              </button>
            )}

            {showStatementDropdown && statementSuggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl z-20 max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {statementSuggestions.map((flat) => (
                  <button
                    key={flat.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => selectStatementFlat(flat)}
                    className="w-full px-4 py-2.5 text-left hover:bg-blue-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2 transition-colors"
                  >
                    <div className="min-w-0">
                      <span className="font-black text-slate-900 dark:text-white text-xs mr-2">{flat.flatNumber}</span>
                      <span className="text-xs text-slate-600 dark:text-slate-300 font-medium truncate">{flat.ownerName}</span>
                    </div>
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-bold ${
                        flat.isRented
                          ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                          : 'bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300'
                      }`}
                    >
                      {flat.isRented ? 'On Rental' : 'Owned'}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black uppercase tracking-wider shadow-sm transition-colors flex items-center justify-center gap-2 shrink-0"
          >
            <Search size={14} />
            <span>Search</span>
          </button>
        </form>

        {statementSearchError && (
          <div className="text-xs font-semibold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-xl px-3.5 py-2.5">
            {statementSearchError}
          </div>
        )}

        {statementMatches.length > 1 && (
          <div className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Multiple flats matched ({statementMatches.length}) — select one:
            </p>
            <div className="flex flex-wrap gap-2">
              {statementMatches.map((flat) => (
                <button
                  key={flat.id}
                  type="button"
                  onClick={() => selectStatementFlat(flat)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-blue-500 hover:bg-blue-50 dark:hover:bg-blue-950/40 text-xs font-semibold text-slate-800 dark:text-slate-200 transition-colors"
                >
                  <span className="font-black mr-1.5">{flat.flatNumber}</span>
                  <span className="text-slate-500 dark:text-slate-400">{flat.ownerName}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* SELECTED FLAT PROFILE & RECEIPTS STATEMENT */}
      {selectedStatementFlat ? (
        <>
          <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm print:border-black print:rounded-none">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800 print:border-black">
              <div className="space-y-1">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="text-2xl font-black text-slate-900 dark:text-white tracking-tight print:text-black">
                    {selectedStatementFlat.flatNumber}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-md text-[11px] font-black uppercase tracking-wider border ${
                      selectedStatementFlat.isRented
                        ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/50'
                        : 'bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800/50'
                    } print:bg-white print:text-black print:border-black`}
                  >
                    {selectedStatementFlat.isRented ? 'On Rental' : 'Owned'}
                  </span>
                </div>
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200 print:text-black">
                  Owner: {selectedStatementFlat.ownerName || '-'}
                </p>
                {selectedStatementFlat.mobile && (
                  <p className="text-xs font-mono text-slate-500 dark:text-slate-400 print:text-black">
                    Mobile: {selectedStatementFlat.mobile}
                  </p>
                )}
                {selectedStatementFlat.isRented && selectedStatementFlat.tenantName && (
                  <p className="text-xs font-medium text-amber-700 dark:text-amber-300 print:text-black">
                    Tenant: {selectedStatementFlat.tenantName}
                    {selectedStatementFlat.tenantMobile ? ` (${selectedStatementFlat.tenantMobile})` : ''}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-3 gap-3 w-full sm:w-auto">
                <div className="bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 rounded-xl border border-slate-100 dark:border-slate-700 print:border-black">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">Receipts</span>
                  <span className="text-base font-black text-slate-800 dark:text-white print:text-black">
                    {statementTransactions.length}
                  </span>
                </div>
                <div className="bg-green-50 dark:bg-green-950/30 px-3.5 py-2.5 rounded-xl border border-green-100 dark:border-green-900/50 print:border-black">
                  <span className="text-[10px] font-black uppercase tracking-wider text-green-700 dark:text-green-400 block">Total Paid</span>
                  <span className="text-base font-black text-green-700 dark:text-green-400 print:text-black">
                    {formatCurrency(statementTotalPaid)}
                  </span>
                </div>
                <div className="bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 rounded-xl border border-red-100 dark:border-red-900/50 print:border-black">
                  <span className="text-[10px] font-black uppercase tracking-wider text-red-700 dark:text-red-400 block">Pending</span>
                  <span className="text-base font-black text-red-600 dark:text-red-400 print:text-black">
                    {formatCurrency(statementPendingAmount)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-x-auto print:border-black print:shadow-none print:rounded-none">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-900 dark:bg-slate-800 text-white text-[10px] font-black uppercase tracking-widest print:bg-slate-100 print:text-black">
                  <th className="py-3 px-3 w-10 text-center">#</th>
                  <th className="py-3 px-3 w-28 text-left">Date</th>
                  <th className="py-3 px-3 w-24 text-center">Receipt No</th>
                  <th className="py-3 px-3 text-left">Transaction Statement</th>
                  <th className="py-3 px-3 w-16 text-center">Mode</th>
                  <th className="py-3 px-3 w-24 text-right">Amount</th>
                  <th className="py-3 px-3 w-28 text-right">Amount Paid</th>
                  <th className="py-3 px-3 w-20 text-center no-print">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 print:divide-black">
                {statementTransactions.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-12 text-center text-slate-400 dark:text-slate-500 font-medium italic">
                      No paid receipts found for {selectedStatementFlat.flatNumber}.
                    </td>
                  </tr>
                ) : (
                  statementTransactions.map((t, idx) => (
                    <tr
                      key={t.id || `${t.receiptNo}-${t.flatId}-${t.date}-${idx}`}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="py-3 px-3 text-center font-mono text-slate-400 dark:text-slate-500 print:text-black">
                        {idx + 1}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap font-medium text-slate-700 dark:text-slate-300 print:text-black">
                        {formatDate(t.date)}
                      </td>
                      <td className="py-3 px-3 text-center font-mono font-bold text-slate-600 dark:text-slate-300 print:text-black">
                        #{t.receiptNo}
                      </td>
                      <td className="py-3 px-3 text-slate-700 dark:text-slate-200 print:text-black font-medium">
                        <div>{t.remarks || 'Maintenance Payment'}</div>
                        {t.ownerName &&
                          selectedStatementFlat.ownerName &&
                          t.ownerName.trim().toLowerCase() !== selectedStatementFlat.ownerName.trim().toLowerCase() && (
                            <div className="text-[10px] text-slate-400 dark:text-slate-400 mt-0.5">
                              Paid by: {t.ownerName}
                            </div>
                          )}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                            t.paymentMode === 'BANK'
                              ? 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                              : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                          } print:bg-white print:text-black`}
                        >
                          {t.paymentMode || 'CASH'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-black text-slate-900 dark:text-white print:text-black">
                        {formatCurrency(t.amount)}
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-green-600 dark:text-green-400 print:text-black">
                        {formatCurrency(t.runningTotal)}
                      </td>
                      <td className="py-3 px-3 text-center no-print">
                        <div className="flex justify-center space-x-1">
                          {onEditTransaction && !isAuditor && !isDateLocked(t.date, lockDate, currentUser.role) && (
                            <button
                              onClick={() => onEditTransaction(t)}
                              className="text-blue-600 dark:text-blue-400 p-1.5 hover:bg-blue-100 dark:hover:bg-blue-900/30 rounded-lg transition-colors"
                              title="View/Edit Receipt"
                            >
                              <Edit2 size={14} />
                            </button>
                          )}
                          <a
                            href={generateWhatsAppLink(
                              t.mobile || selectedStatementFlat.mobile || '',
                              t.receiptNo,
                              t.ownerName || selectedStatementFlat.ownerName,
                              t.flatNumber || selectedStatementFlat.flatNumber,
                              t.amount,
                              formatDate(t.date),
                              t.remarks,
                              t.breakdownText,
                              t.invoiceIds
                            )}
                            target="_blank"
                            rel="noreferrer"
                            className="text-green-600 dark:text-green-400 p-1.5 hover:bg-green-100 dark:hover:bg-green-900/30 rounded-lg transition-colors"
                            title="Share Receipt via WhatsApp"
                          >
                            <Share2 size={14} />
                          </a>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
                {statementTransactions.length > 0 && (
                  <tr className="bg-slate-50 dark:bg-slate-800/50 print:bg-slate-100 font-black">
                    <td colSpan={5} className="py-3 px-3 text-right uppercase text-[10px] tracking-widest text-slate-500 dark:text-slate-400 print:text-black">
                      Total Amount Paid ({statementTransactions.length} Receipts)
                    </td>
                    <td className="py-3 px-3 text-right text-slate-900 dark:text-white print:text-black">
                      {formatCurrency(statementTotalPaid)}
                    </td>
                    <td className="py-3 px-3 text-right text-green-600 dark:text-green-400 print:text-black">
                      {formatCurrency(statementTotalPaid)}
                    </td>
                    <td className="no-print"></td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center space-y-2 no-print">
          <ScrollText size={32} className="mx-auto text-slate-300 dark:text-slate-600" />
          <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
            Search any flat number above (e.g. B803) to view its complete receipt statement.
          </p>
          <p className="text-xs text-slate-400 dark:text-slate-500">
            Shows owner details, owned/rental status, all previously paid receipts, and PDF export.
          </p>
        </div>
      )}

      {/* PRINT FOOTER */}
      <div className="hidden print:block mt-8">
        <p className="text-center text-[8px] text-slate-500">
          Document generated by Continental Heights B Wing Manager App on {new Date().toLocaleString()}
        </p>
      </div>
    </div>
  );

  const renderActivityLog = () => (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-between items-center gap-2 no-print">
        <div>
          <h2 className="text-lg font-bold text-slate-800 dark:text-white flex items-center gap-2">
            <Activity size={18} className="text-amber-600" />
            Activity & Audit Log
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Records logins, receipts, flats, invoices, settings, and security events.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadActivityLogs}
            disabled={logsLoading}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-200 dark:hover:bg-slate-700"
          >
            <RefreshCw size={14} className={logsLoading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 shadow-sm"
          >
            <Download size={14} />
            <span>PDF</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm grid grid-cols-1 sm:grid-cols-4 gap-2.5 no-print">
        <div className="relative sm:col-span-2">
          <Search size={15} className="absolute left-3 top-3 text-slate-400" />
          <input
            type="text"
            value={logSearch}
            onChange={(e) => setLogSearch(e.target.value)}
            placeholder="Filter by username, action, summary..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <input
          type="date"
          value={logFromDate}
          onChange={(e) => setLogFromDate(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white outline-none"
          title="From Date"
        />
        <input
          type="date"
          value={logToDate}
          onChange={(e) => setLogToDate(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white outline-none"
          title="To Date"
        />
      </div>

      {logsError && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-xs font-bold text-red-700 dark:text-red-300">
          {logsError}
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        {logsLoading ? (
          <div className="p-10 text-center text-xs font-bold text-slate-400">Loading activity logs...</div>
        ) : activityLogs.length === 0 ? (
          <div className="p-10 text-center text-xs font-bold text-slate-400">No activity log entries found.</div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {activityLogs.map((entry) => (
              <div key={entry.id} className="p-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-black text-slate-800 dark:text-white">{entry.userFullName || entry.username}</span>
                    <span className="text-[10px] font-mono text-slate-400">@{entry.username}</span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 uppercase">
                      {entry.userRole}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 uppercase border border-amber-200/70 dark:border-amber-800/40">
                      {entry.action}
                    </span>
                    {entry.entityType && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300">
                        {entry.entityType}{entry.entityId ? ` #${entry.entityId}` : ''}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                    {new Date(entry.timestamp).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                  </span>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-300 font-medium break-words">{entry.summary}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex flex-col h-full bg-slate-50 dark:bg-slate-950 transition-colors">
       <div className="bg-white dark:bg-slate-900 px-4 py-3 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-10 shadow-sm no-print transition-colors">
          <div className="flex bg-slate-100 dark:bg-slate-800 rounded-xl p-1 overflow-x-auto hide-scrollbar">
             <button onClick={() => setActiveTab('DAILY')} className={`flex-1 min-w-[100px] py-2.5 rounded-lg text-xs font-black uppercase tracking-wider flex items-center justify-center transition-all ${activeTab === 'DAILY' ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm' : 'text-slate-500 dark:text-slate-400'}`}>
                <FileText size={14} className="mr-2 hidden sm:inline" />
                Collection
             </button>

             <button onClick={() => setActiveTab('DAILY_CASH')} className={`flex-1 min-w-[110px] py-2.5 rounded-lg text-xs font-black uppercase tracking-wider flex items-center justify-center transition-all ${activeTab === 'DAILY_CASH' ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-sm' : 'text-slate-500 dark:text-slate-400'}`}>
                <Banknote size={14} className="mr-2 hidden sm:inline" />
                Daily Cash
             </button>

             <button onClick={() => setActiveTab('STATEMENT')} className={`flex-1 min-w-[100px] py-2.5 rounded-lg text-xs font-black uppercase tracking-wider flex items-center justify-center transition-all ${activeTab === 'STATEMENT' ? 'bg-white dark:bg-slate-700 text-sky-600 dark:text-sky-400 shadow-sm' : 'text-slate-500 dark:text-slate-400'}`}>
                <ScrollText size={14} className="mr-2 hidden sm:inline" />
                Statement
             </button>
             
             <button onClick={() => setActiveTab('OUTSTANDING')} className={`flex-1 min-w-[100px] py-2.5 rounded-lg text-xs font-black uppercase tracking-wider flex items-center justify-center transition-all ${activeTab === 'OUTSTANDING' ? 'bg-white dark:bg-slate-700 text-orange-600 dark:text-orange-400 shadow-sm' : 'text-slate-500 dark:text-slate-400'}`}>
                <AlertCircle size={14} className="mr-2 hidden sm:inline" />
                Outstanding
             </button>

             <button onClick={() => setActiveTab('PARKING')} className={`flex-1 min-w-[100px] py-2.5 rounded-lg text-xs font-black uppercase tracking-wider flex items-center justify-center transition-all ${activeTab === 'PARKING' ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-400 shadow-sm' : 'text-slate-500 dark:text-slate-400'}`}>
                <Bike size={14} className="mr-2 hidden sm:inline" />
                Parking
             </button>
             
             <button onClick={() => setActiveTab('OWNERS')} className={`flex-1 min-w-[100px] py-2.5 rounded-lg text-xs font-black uppercase tracking-wider flex items-center justify-center transition-all ${activeTab === 'OWNERS' ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm' : 'text-slate-500 dark:text-slate-400'}`}>
                <Users size={14} className="mr-2 hidden sm:inline" />
                Owners
             </button>
             <button onClick={() => setActiveTab('TENANTS')} className={`flex-1 min-w-[100px] py-2.5 rounded-lg text-xs font-black uppercase tracking-wider flex items-center justify-center transition-all ${activeTab === 'TENANTS' ? 'bg-white dark:bg-slate-700 text-orange-600 dark:text-orange-400 shadow-sm' : 'text-slate-500 dark:text-slate-400'}`}>
                <Users size={14} className="mr-2 hidden sm:inline" />
                Rental
             </button>


             <button onClick={() => setActiveTab('UNPAID')} className={`flex-1 min-w-[100px] py-2.5 rounded-lg text-xs font-black uppercase tracking-wider flex items-center justify-center transition-all ${activeTab === 'UNPAID' ? 'bg-white dark:bg-slate-700 text-red-600 dark:text-red-400 shadow-sm' : 'text-slate-500 dark:text-slate-400'}`}>
                <AlertCircle size={14} className="mr-2 hidden sm:inline" />
                Pending
             </button>
             <button onClick={() => setActiveTab('BILLING')} className={`flex-1 min-w-[100px] py-2.5 rounded-lg text-xs font-black uppercase tracking-wider flex items-center justify-center transition-all ${activeTab === 'BILLING' ? 'bg-white dark:bg-slate-700 text-green-600 dark:text-green-400 shadow-sm' : 'text-slate-500 dark:text-slate-400'}`}>
                <FileSpreadsheet size={14} className="mr-2 hidden sm:inline" />
                Billing
             </button>
             <button onClick={() => setActiveTab('ADVANCE')} className={`flex-1 min-w-[100px] py-2.5 rounded-lg text-xs font-black uppercase tracking-wider flex items-center justify-center transition-all ${activeTab === 'ADVANCE' ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-sm' : 'text-slate-500 dark:text-slate-400'}`}>
                <Sparkles size={14} className="mr-2 hidden sm:inline" />
                Advance
             </button>
             <button onClick={() => setActiveTab('AUDIT')} className={`flex-1 min-w-[100px] py-2.5 rounded-lg text-xs font-black uppercase tracking-wider flex items-center justify-center transition-all ${activeTab === 'AUDIT' ? 'bg-white dark:bg-slate-700 text-purple-600 dark:text-purple-400 shadow-sm' : 'text-slate-500 dark:text-slate-400'}`}>
                <FileText size={14} className="mr-2 hidden sm:inline" />
                Audit
             </button>
             <button onClick={() => setActiveTab('BANK_TRANSFER')} className={`flex-1 min-w-[100px] py-2.5 rounded-lg text-xs font-black uppercase tracking-wider flex items-center justify-center transition-all ${activeTab === 'BANK_TRANSFER' ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-400 shadow-sm' : 'text-slate-500 dark:text-slate-400'}`}>
                <FileText size={14} className="mr-2 hidden sm:inline" />
                Bank Transfer
             </button>
             {canViewActivityLog && (
               <button onClick={() => setActiveTab('ACTIVITY_LOG')} className={`flex-1 min-w-[110px] py-2.5 rounded-lg text-xs font-black uppercase tracking-wider flex items-center justify-center transition-all ${activeTab === 'ACTIVITY_LOG' ? 'bg-white dark:bg-slate-700 text-amber-600 dark:text-amber-400 shadow-sm' : 'text-slate-500 dark:text-slate-400'}`}>
                  <Activity size={14} className="mr-2 hidden sm:inline" />
                  Activity Log
               </button>
             )}
          </div>
       </div>
       <div className="flex-1 overflow-y-auto p-4" id="printable-section">
          {activeTab === 'DAILY' && renderDailyReport()}
          {activeTab === 'DAILY_CASH' && renderDailyCashReport()}
          {activeTab === 'STATEMENT' && renderStatementReport()}

          {activeTab === 'OUTSTANDING' && renderOutstandingReport()}
          {activeTab === 'PARKING' && renderParkingReport()}
          {activeTab === 'OWNERS' && renderDirectory('OWNERS')}
          {activeTab === 'TENANTS' && renderDirectory('TENANTS')}

          {activeTab === 'UNPAID' && renderUnpaidList()}
          {activeTab === 'BILLING' && renderBillingReport()}
          {activeTab === 'ADVANCE' && renderAdvanceReport()}
          {activeTab === 'AUDIT' && renderAuditReport()}
          {activeTab === 'BANK_TRANSFER' && renderBankTransferReport()}
          {activeTab === 'ACTIVITY_LOG' && canViewActivityLog && renderActivityLog()}
       </div>
    </div>
  );
};

export default Reports;

