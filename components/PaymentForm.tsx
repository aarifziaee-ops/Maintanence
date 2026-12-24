
import React, { useState, useMemo, useEffect } from 'react';
import { AppState, PaymentStatus, Transaction, Invoice, FinancialRecord, UserProfile } from '../types';
import { processPayment, deleteTransaction, updateTransaction, getNextReceiptNoForMonth, saveData, getBillingSettings, InvoiceAllocationItem, apiFetch, isDateLocked } from '../services/storageService';
import { generateWhatsAppLink, amountToWords, formatDate, formatCurrency, getTodayDateString, calculateMaintenanceForMonth, calculateParking2WForMonth, calculateTotalDueForMonth, getTransactionsForMonth, formatMonthLabel } from '../utils/helpers';
import { downloadReceiptPNG } from '../utils/receiptImage';
import { exportReceiptPDF } from '../utils/pdfExport';
import { CheckCircle2, Share2, Search, ArrowRight, Trash2, Edit2, History, PlusCircle, AlertCircle, RefreshCw, Image as ImageIcon, Download, MessageCircle, Tag, UserCheck, CreditCard, FileText, Lock } from 'lucide-react';
import { MAINTENANCE_AMOUNT } from '../constants';

interface PaymentFormProps {
  state: AppState;
  refreshState: (newState: AppState) => void;
  initialTransactionToEdit?: Transaction | null;
  onClearEdit?: () => void;
  currentUser: UserProfile;
}

type TabMode = 'NEW' | 'HISTORY';

const PaymentForm: React.FC<PaymentFormProps> = ({ state, refreshState, initialTransactionToEdit, onClearEdit, currentUser }) => {
  const isAdmin = currentUser.role === 'ADMIN';
  const isAuditor = currentUser.role === 'AUDITOR';
  const [activeTab, setActiveTab] = useState<TabMode>('NEW');
  const [collectionType, setCollectionType] = useState<'MAINTENANCE' | 'OTHER_INCOME'>('MAINTENANCE');
  
  // Other Income State
  const [otherCategory, setOtherCategory] = useState<'Fines' | 'Hall Booking' | 'Service Charges' | 'Promotions' | 'Other'>('Hall Booking');
  const [otherFlatId, setOtherFlatId] = useState<string>('');
  const [manualSourceName, setManualSourceName] = useState<string>('');
  
  // New Payment / Edit State
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedFlatId, setSelectedFlatId] = useState<string | null>(null);
  const [ownerName, setOwnerName] = useState('');
  const [mobile, setMobile] = useState('');
  const [amount, setAmount] = useState<number>(MAINTENANCE_AMOUNT);
  const [paymentDate, setPaymentDate] = useState<string>(getTodayDateString());
  const [billingMonth, setBillingMonth] = useState<string>(getTodayDateString().substring(0, 7)); // YYYY-MM
  const [paymentMode, setPaymentMode] = useState<'CASH' | 'BANK'>('CASH');
  const [manualReceiptNo, setManualReceiptNo] = useState<string>('');
  const [remarks, setRemarks] = useState<string>('');
  const [outstandingBalances, setOutstandingBalances] = useState<any[]>([]); // Pre-2027 DB balances
  const [selectedMonths, setSelectedMonths] = useState<number[]>([]); // Selected indices of outstandingBalances
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<string[]>([]); // Selected 2027+ open invoices
  const [selectedAdvanceMonths, setSelectedAdvanceMonths] = useState<string[]>([]); // Selected advance months

  const billingSettings = useMemo(() => getBillingSettings(state), [state]);

  // Preview Receipt No
  const [previewReceiptNo, setPreviewReceiptNo] = useState<number>(1);

  // Edit Specific
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [isChangingFlat, setIsChangingFlat] = useState(false);

  // Custom Confirm Modals
  const [txToDelete, setTxToDelete] = useState<Transaction | null>(null);
  const [showDoublePaymentConfirm, setShowDoublePaymentConfirm] = useState(false);


  // Success State
  const [generatedReceipt, setGeneratedReceipt] = useState<{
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
  } | null>(null);

  const openFlatInvoices = useMemo<Invoice[]>(() => {
    if (!selectedFlatId) return [];
    const flatObj = state.flats.find((f) => f.id === selectedFlatId);
    return (state.invoices || [])
      .filter(
        (inv) =>
          (inv.flatId === selectedFlatId || (flatObj && inv.flatNumber === flatObj.flatNumber)) &&
          inv.status !== 'PAID' &&
          inv.totalAmount - (inv.paidAmount || 0) > 0
      )
      .sort((a, b) => a.month.localeCompare(b.month));
  }, [state.invoices, state.flats, selectedFlatId]);

  // Generate list of possible advance months to display
  const advanceMonthsOptions = useMemo(() => {
    if (!selectedFlatId) return [];
    
    let baseMonthStr = '';
    if (openFlatInvoices.length > 0) {
      baseMonthStr = openFlatInvoices[openFlatInvoices.length - 1].month;
    } else if (outstandingBalances && outstandingBalances.length > 0) {
      baseMonthStr = outstandingBalances[outstandingBalances.length - 1].month;
    } else {
      baseMonthStr = billingMonth || paymentDate.substring(0, 7);
    }
    
    const parts = baseMonthStr.split('-');
    if (parts.length < 2) return [];
    const year = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10);
    
    const options = [];
    const ABBRS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const flat = state.flats.find(f => f.id === selectedFlatId);
    
    for (let i = 1; i <= 6; i++) {
      let nextMonth = month + i;
      let nextYear = year;
      while (nextMonth > 12) {
        nextMonth -= 12;
        nextYear += 1;
      }
      
      const monthStr = `${nextYear}-${nextMonth.toString().padStart(2, '0')}`;
      const maintVal = flat ? calculateMaintenanceForMonth(flat, nextYear, nextMonth) : MAINTENANCE_AMOUNT;
      const parkVal = flat ? calculateParking2WForMonth(flat, nextYear, nextMonth, billingSettings) : 0;
      const amountVal = maintVal + parkVal;
      
      options.push({
        month: monthStr,
        label: `${ABBRS[nextMonth - 1]} ${nextYear}`,
        amount: amountVal,
        maint: maintVal,
        parking: parkVal
      });
    }
    return options;
  }, [selectedFlatId, outstandingBalances, openFlatInvoices, billingMonth, paymentDate, state.flats, billingSettings]);

  const computePeriodRemarks = (
    selectedIndices: number[],
    selectedInvIds: string[],
    advanceMonths: string[],
    balances: any[],
    invoicesList: Invoice[],
    fallbackDate: string,
    targetBillingMonth?: string
  ) => {
    const monthItems: { year: string; monthIdx: number; monthName: string }[] = [];
    const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

    const pushMonthStr = (mStr: string) => {
      const parts = mStr.split('-');
      if (parts.length === 2) {
        const yr = parts[0];
        const mIdx = parseInt(parts[1], 10) - 1;
        if (mIdx >= 0 && mIdx < 12) {
          monthItems.push({ year: yr, monthIdx: mIdx, monthName: monthNames[mIdx] });
        }
      }
    };

    // 1. Selected pre-2027 outstanding months
    selectedIndices.forEach((idx) => {
      if (balances && balances[idx]) pushMonthStr(balances[idx].month);
    });

    // 2. Selected 2027+ open invoices
    selectedInvIds.forEach((invId) => {
      const inv = invoicesList.find((i) => i.id === invId);
      if (inv) pushMonthStr(inv.month);
    });

    // 3. Base current / billing month if NO pre-2027 arrears or open invoices selected
    if (selectedIndices.length === 0 && selectedInvIds.length === 0) {
      const monthStr = targetBillingMonth || fallbackDate.substring(0, 7);
      pushMonthStr(monthStr);
    }

    // 4. Selected advance months
    advanceMonths.forEach((mStr) => pushMonthStr(mStr));

    if (monthItems.length === 0) return '';

    const seen = new Set<string>();
    const uniqueItems: { year: string; monthIdx: number; monthName: string }[] = [];
    for (const item of monthItems) {
      const key = `${item.year}-${item.monthIdx}`;
      if (!seen.has(key)) {
        seen.add(key);
        uniqueItems.push(item);
      }
    }

    const allSameYear = uniqueItems.every(item => item.year === uniqueItems[0].year);
    if (allSameYear) {
      const yr = uniqueItems[0].year;
      const names = uniqueItems.map(i => i.monthName);
      if (names.length === 1) return `Payment for ${names[0]} ${yr}`;
      if (names.length === 2) return `Payment for ${names[0]} and ${names[1]} ${yr}`;
      return `Payment for ${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]} ${yr}`;
    } else {
      const formatted = uniqueItems.map(i => `${i.monthName} ${i.year}`);
      if (formatted.length === 1) return `Payment for ${formatted[0]}`;
      if (formatted.length === 2) return `Payment for ${formatted[0]} and ${formatted[1]}`;
      return `Payment for ${formatted.slice(0, -1).join(', ')}, and ${formatted[formatted.length - 1]}`;
    }
  };

  const recalculatePaymentDetails = (
    newSelected: number[],
    newSelectedInvIds: string[],
    newAdvance: string[],
    targetBillingMonth?: string,
    targetDate?: string
  ) => {
    setSelectedMonths(newSelected);
    setSelectedInvoiceIds(newSelectedInvIds);
    setSelectedAdvanceMonths(newAdvance);

    const activeDate = targetDate || paymentDate;
    const activeMonth = targetBillingMonth || billingMonth || activeDate.substring(0, 7);

    const outstandingSum = newSelected.reduce((sum, idx) => sum + (outstandingBalances[idx]?.amount || 0), 0);

    const selectedInvsSum = newSelectedInvIds.reduce((sum, invId) => {
      const inv = openFlatInvoices.find((i) => i.id === invId);
      return sum + (inv ? Math.max(0, inv.totalAmount - (inv.paidAmount || 0)) : 0);
    }, 0);

    let baseSum = 0;
    if (newSelected.length === 0 && newSelectedInvIds.length === 0) {
      const flat = state.flats.find(f => f.id === selectedFlatId);
      if (flat && activeMonth) {
        const parts = activeMonth.split('-');
        const targetYear = parseInt(parts[0], 10);
        const targetMonth = parseInt(parts[1], 10);
        baseSum = calculateTotalDueForMonth(flat, targetYear, targetMonth, billingSettings);
      } else {
        baseSum = MAINTENANCE_AMOUNT;
      }
    }

    const advanceSum = newAdvance.reduce((sum, monthStr) => {
      const opt = advanceMonthsOptions.find(o => o.month === monthStr);
      if (opt) return sum + opt.amount;
      const flat = state.flats.find(f => f.id === selectedFlatId);
      const parts = monthStr.split('-');
      if (parts.length === 2 && flat) {
        return sum + calculateTotalDueForMonth(flat, parseInt(parts[0], 10), parseInt(parts[1], 10), billingSettings);
      }
      return sum + MAINTENANCE_AMOUNT;
    }, 0);

    setAmount(outstandingSum + selectedInvsSum + baseSum + advanceSum);
    setRemarks(computePeriodRemarks(newSelected, newSelectedInvIds, newAdvance, outstandingBalances, openFlatInvoices, activeDate, activeMonth));
  };

  // Handle Date Change: automatically sync billingMonth and remarks when date changes
  const handlePaymentDateChange = (newDate: string) => {
    setPaymentDate(newDate);
    if (!newDate) return;

    const newMonth = newDate.substring(0, 7); // YYYY-MM
    setBillingMonth(newMonth);

    if (selectedMonths.length === 0 && selectedInvoiceIds.length === 0 && !editingTx) {
      const flat = state.flats.find(f => f.id === selectedFlatId);
      const parts = newMonth.split('-');
      const yr = parseInt(parts[0], 10);
      const mo = parseInt(parts[1], 10);
      const rate = flat ? calculateTotalDueForMonth(flat, yr, mo, billingSettings) : MAINTENANCE_AMOUNT;

      const advanceSum = selectedAdvanceMonths.reduce((sum, mStr) => {
        const opt = advanceMonthsOptions.find(o => o.month === mStr);
        return sum + (opt ? opt.amount : rate);
      }, 0);

      setAmount(rate + advanceSum);
      setRemarks(computePeriodRemarks([], [], selectedAdvanceMonths, outstandingBalances, openFlatInvoices, newDate, newMonth));
    }
  };

  // Update preview receipt number whenever paymentDate changes
  useEffect(() => {
      if (!editingTx) {
          const nextNo = getNextReceiptNoForMonth(state, paymentDate);
          setPreviewReceiptNo(nextNo);
      }
  }, [paymentDate, state, editingTx]);

  // Handle incoming edit request from props
  useEffect(() => {
    if (initialTransactionToEdit) {
      startEdit(initialTransactionToEdit);
    }
  }, [initialTransactionToEdit]);

  // Auto-update amount and period remarks when selected flat changes
  useEffect(() => {
    if (selectedFlatId) {
        apiFetch(`/api/outstanding-balances/${selectedFlatId}`)
            .then(res => res.json())
            .then(data => {
                const sorted = [...data].sort((a, b) => a.month.localeCompare(b.month));
                setOutstandingBalances(sorted);
                if (!editingTx) {
                    if (sorted.length > 0) {
                        setSelectedMonths([0]);
                        setSelectedInvoiceIds([]);
                        setSelectedAdvanceMonths([]);
                        setBillingMonth(sorted[0].month);
                        setAmount(sorted[0].amount);
                        setRemarks(computePeriodRemarks([0], [], [], sorted, openFlatInvoices, paymentDate, sorted[0].month));
                    } else if (openFlatInvoices.length > 0) {
                        // Select all open/partial 2027+ invoices (e.g. Jan ₹100 + Feb ₹100 + Mar ₹2,600 = ₹2,800)
                        const allInvIds = openFlatInvoices.map((inv) => inv.id);
                        const sumInvs = openFlatInvoices.reduce((s, inv) => s + Math.max(0, inv.totalAmount - (inv.paidAmount || 0)), 0);
                        setSelectedMonths([]);
                        setSelectedInvoiceIds(allInvIds);
                        setSelectedAdvanceMonths([]);
                        setBillingMonth(openFlatInvoices[openFlatInvoices.length - 1].month);
                        setAmount(sumInvs);
                        setRemarks(computePeriodRemarks([], allInvIds, [], sorted, openFlatInvoices, paymentDate, openFlatInvoices[0].month));
                    } else {
                        setSelectedMonths([]);
                        setSelectedInvoiceIds([]);
                        setSelectedAdvanceMonths([]);
                        const curMonth = billingMonth || paymentDate.substring(0, 7);
                        setBillingMonth(curMonth);
                        const flat = state.flats.find(f => f.id === selectedFlatId);
                        if (flat && curMonth) {
                            const targetYear = parseInt(curMonth.split('-')[0], 10);
                            const targetMonth = parseInt(curMonth.split('-')[1], 10);
                            setAmount(calculateTotalDueForMonth(flat, targetYear, targetMonth, billingSettings));
                        } else {
                            setAmount(MAINTENANCE_AMOUNT);
                        }
                        setRemarks(computePeriodRemarks([], [], [], [], [], paymentDate, curMonth));
                    }
                }
            })
            .catch(err => {
                console.warn('Could not fetch outstanding balances', err);
            });
    }
  }, [selectedFlatId, editingTx]);

  // --- Search Logic ---
  const filteredFlats = useMemo(() => {
    return state.flats.filter(flat => 
      (flat.flatNumber.toLowerCase().includes(searchTerm.toLowerCase()) || 
       flat.ownerName.toLowerCase().includes(searchTerm.toLowerCase()))
    );
  }, [state.flats, searchTerm]);

  const filteredHistory = useMemo(() => {
    return [...state.transactions].filter(tx => 
      tx.flatNumber.toLowerCase().includes(searchTerm.toLowerCase()) || 
      tx.ownerName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      tx.receiptNo.toString().includes(searchTerm)
    ).sort((a, b) => b.receiptNo - a.receiptNo);
  }, [state.transactions, searchTerm]);

  
  const isMonthTicked = (monthAbbr: string, remarksText: string) => {
    const rm = (remarksText || '').toLowerCase();
    const mapping: { [key: string]: string[] } = {
      'Apr': ['apr', 'april'],
      'May': ['may'],
      'Jun': ['jun', 'june'],
      'Jul': ['jul', 'july'],
      'Aug': ['aug', 'august'],
      'Sep': ['sep', 'sept', 'september'],
      'Oct': ['oct', 'october'],
      'Nov': ['nov', 'november'],
      'Dec': ['dec', 'december'],
      'Jan': ['jan', 'january'],
      'Feb': ['feb', 'february'],
      'Mar': ['mar', 'march']
    };
    const targets = mapping[monthAbbr] || [monthAbbr.toLowerCase()];
    return targets.some(target => {
      const regex = new RegExp(`\\b${target}\\b`, 'i');
      return regex.test(rm);
    });
  };

  const generatePeriodString = (checkedAbbrs: string[], year: string) => {
    if (checkedAbbrs.length === 0) return '';
    const monthFullNames: { [key: string]: string } = {
      'Apr': 'April', 'May': 'May', 'Jun': 'June',
      'Jul': 'July', 'Aug': 'August', 'Sep': 'September',
      'Oct': 'October', 'Nov': 'November', 'Dec': 'December',
      'Jan': 'January', 'Feb': 'February', 'Mar': 'March'
    };
    const selectedFull = checkedAbbrs.map(abbr => monthFullNames[abbr] || abbr);
    if (selectedFull.length === 1) {
      return `Payment for ${selectedFull[0]} ${year}`;
    }
    if (selectedFull.length === 2) {
      return `Payment for ${selectedFull[0]} and ${selectedFull[1]} ${year}`;
    }
    return `Payment for ${selectedFull.slice(0, -1).join(', ')}, and ${selectedFull[selectedFull.length - 1]} ${year}`;
  };

  const getPaymentPeriodText = (remarks?: string, rawDate?: string) => {
    if (remarks && remarks.trim()) {
      return remarks;
    }
    if (rawDate) {
      const parts = rawDate.split('-');
      if (parts.length >= 2) {
        const year = parts[0];
        const monthIdx = parseInt(parts[1], 10) - 1;
        const MONTHS = [
          "January", "February", "March", "April", "May", "June", 
          "July", "August", "September", "October", "November", "December"
        ];
        if (monthIdx >= 0 && monthIdx < 12) {
          return `Payment for ${MONTHS[monthIdx]} ${year}`;
        }
      }
    }
    return 'N/A';
  };

  const formatMonthKey = (monthStr: string) => {
    const parts = monthStr.split('-');
    if (parts.length === 2) {
      const year = parts[0];
      const monthIndex = parseInt(parts[1], 10) - 1;
      const MONTHS = [
        "January", "February", "March", "April", "May", "June", 
        "July", "August", "September", "October", "November", "December"
      ];
      if (monthIndex >= 0 && monthIndex < 12) {
        return `${MONTHS[monthIndex]} ${year}`;
      }
    }
    return monthStr;
  };

  const outstandingMonthsStr = useMemo(() => {
    if (!outstandingBalances || outstandingBalances.length === 0) return '';
    return outstandingBalances.map(b => formatMonthKey(b.month).toUpperCase()).join(', ');
  }, [outstandingBalances]);

const intendedMonth = useMemo(() => {
     const rm = (remarks || '').toLowerCase();
     const MONTHS_LONG = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
     const MONTHS_SHORT = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
     
     let foundMonth = -1;
     for (let i=0; i<12; i++) {
         if (rm.includes(MONTHS_LONG[i]) || new RegExp(`\\b${MONTHS_SHORT[i]}\\b`, 'i').test(rm)) {
             foundMonth = i;
             break;
         }
     }
     
     if (foundMonth !== -1) {
         const yearMatch = rm.match(/\b(20\d{2})\b/);
         const yearStr = yearMatch ? yearMatch[1] : (billingMonth ? billingMonth.substring(0, 4) : paymentDate.substring(0, 4));
         const mStr = (foundMonth + 1).toString().padStart(2, '0');
         return `${yearStr}-${mStr}`;
     }
     return billingMonth || paymentDate.substring(0, 7);
  }, [remarks, billingMonth, paymentDate]);

  // Check if selected flat has already paid for the selected month
  const isPaidForMonth = useMemo(() => {
      if (!selectedFlatId || editingTx) return false;
      if (selectedInvoiceIds.length > 0 || selectedMonths.length > 0) return false;
      const flatTxs = state.transactions.filter(t => t.flatId === selectedFlatId);
      return getTransactionsForMonth(flatTxs, intendedMonth).length > 0;
  }, [selectedFlatId, intendedMonth, state.transactions, editingTx, selectedInvoiceIds.length, selectedMonths.length]);

  const computeBreakupAndAllocations = (paidAmountInput: number) => {
    const flatObj = state.flats.find((f) => f.id === selectedFlatId);
    let maintSum = 0;
    let parkSum = 0;
    let arrearsSum = 0;
    const lines: string[] = [];
    const invoiceAllocations: InvoiceAllocationItem[] = [];
    const invNumbers: string[] = [];
    let remainingPool = Math.max(0, Number(paidAmountInput) || 0);

    // 1. Pre-2027 Outstanding balances checked
    selectedMonths.forEach((idx) => {
      const ob = outstandingBalances[idx];
      if (!ob) return;
      const val = Math.min(remainingPool, Number(ob.amount) || 0);
      if (val > 0) {
        remainingPool -= val;
        arrearsSum += val;
        maintSum += val;
        lines.push(`${formatMonthLabel(ob.month, { month: 'short' })} Arrears: Rs. ${val}`);
      }
    });

    // 2. Checked 2027+ Open Invoices (oldest first)
    const chosenInvoices = openFlatInvoices
      .filter((inv) => selectedInvoiceIds.includes(inv.id))
      .sort((a, b) => a.month.localeCompare(b.month));

    chosenInvoices.forEach((inv) => {
      const invRemainingDue = Math.max(0, (inv.totalAmount || 0) - (inv.paidAmount || 0));
      if (invRemainingDue <= 0 || remainingPool <= 0) return;

      const alloc = Math.min(remainingPool, invRemainingDue);
      remainingPool -= alloc;
      invoiceAllocations.push({ invoiceId: inv.id, amountAllocated: alloc });
      invNumbers.push(inv.invoiceNo);

      const alreadyPaid = Number(inv.paidAmount) || 0;
      const alreadyPaidMaint = Math.min(inv.maintenanceAmount || 0, alreadyPaid);
      const unpaidMaint = Math.max(0, (inv.maintenanceAmount || 0) - alreadyPaidMaint);
      const alreadyPaidPark = Math.max(0, alreadyPaid - (inv.maintenanceAmount || 0));
      const unpaidPark = Math.max(0, (inv.parking2WAmount || 0) - alreadyPaidPark);

      const allocMaint = Math.min(alloc, unpaidMaint);
      const allocPark = Math.min(Math.max(0, alloc - allocMaint), unpaidPark);
      const extraMaint = Math.max(0, alloc - allocMaint - allocPark);

      maintSum += allocMaint + extraMaint;
      parkSum += allocPark;

      const mLbl = formatMonthLabel(inv.month, { month: 'short' });
      const parts: string[] = [];
      if (allocMaint + extraMaint > 0) parts.push(`Maint Rs. ${allocMaint + extraMaint}`);
      if (allocPark > 0) parts.push(`2W Park Rs. ${allocPark}`);
      lines.push(`${mLbl} [${inv.invoiceNo}]: ${parts.join(' + ')}`);
    });

    // 3. Base billing month (only if neither pre-2027 arrears nor 2027+ invoices were checked)
    if (selectedMonths.length === 0 && chosenInvoices.length === 0 && flatObj) {
      const targetMonthStr = billingMonth || paymentDate.substring(0, 7);
      const [yrStr, moStr] = targetMonthStr.split('-');
      const yr = parseInt(yrStr, 10);
      const mo = parseInt(moStr, 10);
      const expectedMaint = calculateMaintenanceForMonth(flatObj, yr, mo);
      const expectedPark = calculateParking2WForMonth(flatObj, yr, mo, billingSettings);
      const allocMaint = Math.min(remainingPool, expectedMaint);
      const allocPark = Math.min(Math.max(0, remainingPool - allocMaint), expectedPark);
      const leftover = Math.max(0, remainingPool - allocMaint - allocPark);

      maintSum += allocMaint;
      parkSum += allocPark;
      remainingPool = leftover;

      const mLbl = formatMonthLabel(targetMonthStr, { month: 'short' });
      if (allocPark > 0) {
        lines.push(`${mLbl}: Maint Rs. ${allocMaint} + 2W Park Rs. ${allocPark}`);
      } else if (allocMaint > 0) {
        lines.push(`${mLbl}: Maint Rs. ${allocMaint}`);
      }
    }

    // 4. Advance months checked
    selectedAdvanceMonths.forEach((mStr) => {
      if (remainingPool <= 0) return;
      const opt = advanceMonthsOptions.find((o) => o.month === mStr);
      const advMaintDue = opt ? opt.maint : MAINTENANCE_AMOUNT;
      const advParkDue = opt ? opt.parking : 0;
      const allocMaint = Math.min(remainingPool, advMaintDue);
      const allocPark = Math.min(Math.max(0, remainingPool - allocMaint), advParkDue);
      remainingPool = Math.max(0, remainingPool - allocMaint - allocPark);

      maintSum += allocMaint;
      parkSum += allocPark;

      const mLbl = opt ? opt.label : formatMonthLabel(mStr, { month: 'short' });
      if (allocPark > 0) {
        lines.push(`${mLbl} (Adv): Maint Rs. ${allocMaint} + 2W Park Rs. ${allocPark}`);
      } else if (allocMaint > 0) {
        lines.push(`${mLbl} (Adv): Maint Rs. ${allocMaint}`);
      }
    });

    // Any excess entered manually stays in maintenance
    if (remainingPool > 0) {
      maintSum += remainingPool;
      if (lines.length === 0) {
        lines.push(`Payment: Rs. ${paidAmountInput}`);
      }
    }

    return {
      maintenanceAmount: Math.round(maintSum),
      parkingAmount: Math.round(parkSum),
      arrearsAmount: Math.round(arrearsSum),
      invoiceIds: invNumbers.join(', '),
      breakdownText: lines.join('\n'),
      invoiceAllocations,
    };
  };

  const liveBreakup = useMemo(() => {
    if (!selectedFlatId || editingTx) return null;
    return computeBreakupAndAllocations(amount);
  }, [
    selectedFlatId,
    editingTx,
    amount,
    selectedMonths,
    selectedInvoiceIds,
    selectedAdvanceMonths,
    outstandingBalances,
    openFlatInvoices,
    billingMonth,
    paymentDate,
    billingSettings,
    advanceMonthsOptions,
  ]);

  const handleSelectFlat = (flatId: string) => {
    const flat = state.flats.find(f => f.id === flatId);
    if (flat) {
      setSelectedFlatId(flatId);
      setSelectedMonths([]); // Reset selection
      setSelectedInvoiceIds([]); // Reset invoice selection
      setSelectedAdvanceMonths([]); // Reset advance selection
      setAmount(MAINTENANCE_AMOUNT); // Reset amount
      // Only overwrite names if we aren't mid-edit or if we explicitly changed flat
      if (!editingTx || isChangingFlat) {
          setOwnerName(flat.ownerName || '');
          setMobile(flat.mobile || '');
      }
      setStep(2);
      setIsChangingFlat(false);
    }
  };

  const sanitizeMobile = (rawMobile: string): string => {
    if (!rawMobile) return '';
    let clean = rawMobile.replace(/\D/g, '');
    if (clean.length === 11 && clean.startsWith('0')) clean = clean.substring(1);
    if (clean.length === 12 && clean.startsWith('91')) clean = clean.substring(2);
    if (clean.length > 10) clean = clean.substring(0, 10);
    return clean;
  };

  const executePayment = async () => {
    if (!selectedFlatId) return;
    const cleanMobile = sanitizeMobile(mobile);
    const breakup = computeBreakupAndAllocations(amount);

    try {
      const { newState, transaction } = processPayment(
        state,
        selectedFlatId,
        ownerName,
        cleanMobile,
        amount,
        paymentDate,
        paymentMode,
        manualReceiptNo ? parseInt(manualReceiptNo, 10) : undefined,
        remarks || undefined,
        {
          maintenanceAmount: breakup.maintenanceAmount,
          parkingAmount: breakup.parkingAmount,
          invoiceIds: breakup.invoiceIds || undefined,
          breakdownText: breakup.breakdownText || undefined,
          invoiceAllocations: breakup.invoiceAllocations,
        }
      );
      
      setGeneratedReceipt({
        receiptNo: transaction.receiptNo,
        date: formatDate(transaction.date),
        amount: transaction.amount,
        name: transaction.ownerName,
        flat: transaction.flatNumber,
        mobile: transaction.mobile,
        paymentMode: transaction.paymentMode || 'CASH',
        isDuplicate: false,
        remarks: transaction.remarks,
        rawDate: transaction.date,
        invoiceIds: transaction.invoiceIds,
        breakdownText: transaction.breakdownText,
      });
      
      const idsToDelete = selectedMonths.length > 0
        ? selectedMonths.map(idx => outstandingBalances[idx]?.id).filter(Boolean)
        : [];

      const syncedState = idsToDelete.length > 0
        ? {
            ...newState,
            outstandingBalances: (newState.outstandingBalances || []).filter(
              (ob: any) => !idsToDelete.includes(ob.id)
            ),
          }
        : newState;

      refreshState(syncedState);
      setStep(3);

      if (idsToDelete.length > 0) {
        apiFetch('/api/delete-outstanding', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: idsToDelete })
        }).catch(err => console.error("Failed to delete paid outstanding months:", err));
      }

      saveData(syncedState).catch(err => console.error("Error saving payment:", err));
    } catch (error) {
      alert("Error processing payment");
    }
  };

  const lockDate = billingSettings.lockBeforeDate;
  const isOriginalTxLocked = editingTx ? isDateLocked(editingTx.date, lockDate, currentUser.role) : false;
  const isFormDateLocked = isAuditor || isOriginalTxLocked || isDateLocked(paymentDate, lockDate, currentUser.role);

  const handlePayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFlatId || isFormDateLocked) return;
    
    if (isPaidForMonth) {
        setShowDoublePaymentConfirm(true);
        return;
    }
    executePayment();
  };

  const viewReceipt = (tx: Transaction) => {
    setGeneratedReceipt({
      receiptNo: tx.receiptNo,
      date: formatDate(tx.date),
      amount: tx.amount,
      name: tx.ownerName,
      flat: tx.flatNumber,
      mobile: tx.mobile,
      paymentMode: tx.paymentMode || 'CASH',
      isDuplicate: true,
      remarks: tx.remarks,
      rawDate: tx.date,
      invoiceIds: tx.invoiceIds,
      breakdownText: tx.breakdownText,
    });
    setStep(3);
  };

  const handleUpdateTransaction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTx || !selectedFlatId || isFormDateLocked) return;

    const cleanMobile = sanitizeMobile(mobile);
    const flat = state.flats.find(f => f.id === selectedFlatId);

    try {
      const newState = updateTransaction(state, editingTx.id, {
        ownerName,
        mobile: cleanMobile,
        amount,
        date: paymentDate,
        flatId: selectedFlatId,
        flatNumber: flat?.flatNumber || editingTx.flatNumber,
        paymentMode,
        remarks: remarks || undefined
      });
      refreshState(newState);
      
      setGeneratedReceipt({
        receiptNo: editingTx.receiptNo,
        date: formatDate(paymentDate),
        amount: amount,
        name: ownerName,
        flat: flat?.flatNumber || editingTx.flatNumber,
        mobile: cleanMobile,
        paymentMode,
        isDuplicate: true,
        remarks: remarks || undefined,
        rawDate: paymentDate,
        invoiceIds: editingTx.invoiceIds,
        breakdownText: editingTx.breakdownText,
      });
      setStep(3);
      setEditingTx(null);
    } catch (error) {
      alert("Failed to update transaction");
    }
  };

  const handleDelete = (tx: Transaction) => {
    if (!isAdmin) return;
    setTxToDelete(tx);
  };

  const confirmDelete = () => {
    if (!txToDelete || !isAdmin) return;
    try {
      const newState = deleteTransaction(state, txToDelete.id);
      refreshState(newState);
      if (generatedReceipt?.receiptNo === txToDelete.receiptNo) resetForm();
      setTxToDelete(null);
    } catch (error: any) {
      alert("Error deleting transaction: " + error.message);
      console.error(error);
    }
  };

  const startEdit = (tx: Transaction) => {
    if (isAuditor || isDateLocked(tx.date, lockDate, currentUser.role)) return;
    setEditingTx(tx);
    setSelectedFlatId(tx.flatId);
    setOwnerName(tx.ownerName);
    setMobile(tx.mobile);
    setAmount(tx.amount);
    setPaymentMode(tx.paymentMode || 'CASH');
    setRemarks(tx.remarks || '');
    setManualReceiptNo('');
    
    let dateVal = getTodayDateString();
    if (tx.date) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(tx.date.trim())) {
            dateVal = tx.date.trim();
        } else {
            try {
                dateVal = new Date(tx.date).toISOString().split('T')[0];
            } catch (e) {
                console.error("Invalid date in transaction", tx.date);
            }
        }
    }
    setPaymentDate(dateVal);
    setBillingMonth(dateVal.substring(0, 7));
    setStep(2);
    setActiveTab('NEW');
  };

  const handleOtherFlatChange = (flatId: string) => {
    setOtherFlatId(flatId);
    const flat = state.flats.find(f => f.id === flatId);
    if (flat) {
      if (!manualSourceName) {
        setManualSourceName(flat.ownerName);
      }
      if (!mobile) {
        setMobile(flat.mobile || '');
      }
    }
  };

  const handleOtherIncomeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isAuditor || isDateLocked(paymentDate, lockDate, currentUser.role)) return;
    const numAmount = Number(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      alert("Please enter a valid amount.");
      return;
    }

    let finalFlatId = 'OTHER_INCOME';
    let finalFlatNumber = `[${otherCategory}]`;
    let finalOwnerName = manualSourceName.trim();
    let cleanMobile = mobile ? mobile.replace(/\D/g, '').slice(-10) : '';

    if (otherFlatId) {
      const flat = state.flats.find(f => f.id === otherFlatId);
      if (flat) {
        finalFlatId = flat.id;
        finalFlatNumber = flat.flatNumber;
        if (!finalOwnerName) {
          finalOwnerName = flat.ownerName;
        }
        if (!cleanMobile) {
          cleanMobile = flat.mobile ? flat.mobile.replace(/\D/g, '').slice(-10) : '';
        }
      }
    }

    if (!finalOwnerName) {
      alert("Please enter a manual source name/company or select a flat number.");
      return;
    }

    const categoryRemarks = `[${otherCategory}]${remarks.trim() ? ` - ${remarks.trim()}` : ''}`;

    try {
      const { newState, transaction } = processPayment(
        state,
        finalFlatId,
        finalOwnerName,
        cleanMobile,
        numAmount,
        paymentDate,
        paymentMode,
        manualReceiptNo ? parseInt(manualReceiptNo, 10) : undefined,
        categoryRemarks
      );

      // Create corresponding FinancialRecord for society income logging
      const finRecord: FinancialRecord = {
        id: `fin-${Date.now()}`,
        type: 'INCOME',
        paymentMode,
        amount: numAmount,
        date: paymentDate,
        category: otherCategory,
        description: `Receipt #${transaction.receiptNo} - ${finalOwnerName}${remarks.trim() ? ` (${remarks.trim()})` : ''}`,
        timestamp: Date.now()
      };

      const updatedStateWithFinance = {
        ...newState,
        financialRecords: [finRecord, ...newState.financialRecords]
      };

      setGeneratedReceipt({
        receiptNo: transaction.receiptNo,
        date: formatDate(transaction.date),
        amount: transaction.amount,
        name: transaction.ownerName,
        flat: transaction.flatNumber,
        mobile: transaction.mobile,
        paymentMode: transaction.paymentMode || 'CASH',
        isDuplicate: false,
        remarks: transaction.remarks,
        rawDate: transaction.date
      });

      refreshState(updatedStateWithFinance);
      setStep(3);

      saveData(updatedStateWithFinance).catch(err => console.error("Error saving other income:", err));
    } catch (error) {
      console.error("Error submitting other income:", error);
      alert("Failed to submit income entry.");
    }
  };

  const resetForm = () => {
    setStep(1);
    setSearchTerm('');
    setSelectedFlatId(null);
    setSelectedMonths([]); // Reset selection
    setSelectedInvoiceIds([]); // Reset invoice selection
    setSelectedAdvanceMonths([]); // Reset advance selection
    setOwnerName('');
    setMobile('');
    setAmount(MAINTENANCE_AMOUNT);
    setPaymentDate(getTodayDateString());
    setBillingMonth(getTodayDateString().substring(0, 7));
    setPaymentMode('CASH');
    setRemarks('');
    setManualReceiptNo('');
    setOtherCategory('Hall Booking');
    setOtherFlatId('');
    setManualSourceName('');
    setGeneratedReceipt(null);
    setEditingTx(null);
    setIsChangingFlat(false);
    if (onClearEdit) onClearEdit();
  };

  const handleDownloadReceipt = async () => {
    if (!generatedReceipt) return;
    const btn = document.getElementById('download-receipt-btn');
    if (btn) btn.textContent = 'Downloading...';
    try {
      await downloadReceiptPNG(generatedReceipt);
    } catch (e) {
      console.error(e);
    } finally {
      if (btn) btn.textContent = 'Download Receipt (PNG)';
    }
  };

  const handleDownloadReceiptPdf = () => {
    if (!generatedReceipt) return;
    try {
      exportReceiptPDF(generatedReceipt);
    } catch (e) {
      console.error('Receipt PDF export failed:', e);
      alert('Failed to generate Receipt PDF.');
    }
  };

  const handleShareImage = async () => {
    if (!generatedReceipt) return;
    const btn = document.getElementById('share-img-btn');
    if (btn) btn.textContent = 'Preparing Receipt...';

    try {
      // 1. Download clean pixel-perfect PNG image directly
      await downloadReceiptPNG(generatedReceipt);

      // 2. Open WhatsApp chat with member if mobile exists
      if (generatedReceipt.mobile) {
        const waLink = generateWhatsAppLink(
          generatedReceipt.mobile,
          generatedReceipt.receiptNo,
          generatedReceipt.name,
          generatedReceipt.flat,
          generatedReceipt.amount,
          generatedReceipt.date,
          generatedReceipt.remarks,
          generatedReceipt.breakdownText,
          generatedReceipt.invoiceIds
        );
        
        setTimeout(() => {
          window.open(waLink, '_blank');
          if (btn) btn.textContent = 'Share Receipt on WhatsApp';
        }, 300);
      } else {
        if (btn) btn.textContent = 'Receipt Downloaded!';
        setTimeout(() => {
          if (btn) btn.textContent = 'Share Receipt on WhatsApp';
        }, 2000);
      }
    } catch (error) {
      console.error("Receipt generation failed", error);
      alert("Failed to generate image.");
      if (btn) btn.textContent = 'Share Receipt on WhatsApp';
    }
  };

  const renderTabs = () => (
    <div className="flex p-4 space-x-2 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 transition-colors">
      <button
        onClick={() => { setActiveTab('NEW'); resetForm(); }}
        className={`flex-1 py-2 text-sm font-bold rounded-lg flex items-center justify-center space-x-2 transition-colors ${activeTab === 'NEW' ? 'bg-blue-600 text-white shadow-sm' : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'}`}
      >
        <PlusCircle size={16} />
        <span>Collect</span>
      </button>
      <button
        onClick={() => { setActiveTab('HISTORY'); resetForm(); }}
        className={`flex-1 py-2 text-sm font-bold rounded-lg flex items-center justify-center space-x-2 transition-colors ${activeTab === 'HISTORY' ? 'bg-blue-600 text-white shadow-sm' : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'}`}
      >
        <History size={16} />
        <span>History</span>
      </button>
    </div>
  );

  const renderModals = () => (
    <>
      {txToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 max-w-sm w-full shadow-2xl border border-slate-200 dark:border-slate-800">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">Delete Receipt?</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
              Are you sure you want to delete Receipt #{txToDelete.receiptNo} from {txToDelete.date}? This will mark the flat as UNPAID if no other receipts exist for that month.
            </p>
            <div className="flex space-x-3">
              <button
                onClick={() => setTxToDelete(null)}
                className="flex-1 py-3 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-xl font-bold hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={confirmDelete}
                className="flex-1 py-3 bg-red-600 text-white rounded-xl font-bold shadow-lg shadow-red-200 dark:shadow-none hover:bg-red-700"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {showDoublePaymentConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 max-w-sm w-full shadow-2xl border border-slate-200 dark:border-slate-800">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">Double Payment Warning</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
              This flat has already paid for this month. Do you want to generate another receipt?
            </p>
            <div className="flex space-x-3">
              <button
                onClick={() => setShowDoublePaymentConfirm(false)}
                className="flex-1 py-3 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-xl font-bold hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  setShowDoublePaymentConfirm(false);
                  executePayment();
                }}
                className="flex-1 py-3 bg-blue-600 text-white rounded-xl font-bold shadow-lg shadow-blue-200 dark:shadow-none hover:bg-blue-700"
              >
                Continue
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );

  // --- VIEW: HISTORY ---
  if (activeTab === 'HISTORY') {
    return (
      <div className="flex flex-col h-full bg-slate-50 dark:bg-slate-950 transition-colors">
        {renderModals()}
        {renderTabs()}
        <div className="p-4">
          <div className="relative mb-4">
            <Search className="absolute left-3 top-3 text-slate-400" size={20} />
            <input
              type="text"
              placeholder="Search receipt, flat, or name..."
              className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 dark:border-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="space-y-3 pb-20">
            {filteredHistory.length === 0 ? (
               <div className="text-center text-slate-400 dark:text-slate-500 mt-10">
                <p>No transactions found.</p>
              </div>
            ) : (
              filteredHistory.map((tx, idx) => {
                const lockedTx = isDateLocked(tx.date, lockDate, currentUser.role);
                return (
                <div key={tx.id || `${tx.receiptNo}-${tx.flatId}-${tx.date}-${idx}`} className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm transition-colors">
                  <div className="flex justify-between items-start mb-2">
                    <div className="flex items-center flex-wrap gap-1.5">
                      <span className="font-bold text-lg text-slate-800 dark:text-white">{tx.flatNumber}</span>
                      <span className="text-xs bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded text-slate-500 dark:text-slate-400">#{tx.receiptNo}</span>
                      {tx.invoiceIds && (
                        <span className="text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 rounded border border-indigo-200 dark:border-indigo-800/50">
                          {tx.invoiceIds}
                        </span>
                      )}
                      {lockedTx && !isAdmin && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 px-2 py-0.5 rounded border border-amber-200 dark:border-amber-800/50">
                          <Lock size={10} /> Locked
                        </span>
                      )}
                    </div>
                    <span className="font-bold text-green-600 dark:text-green-400">{formatCurrency(tx.amount)}</span>
                  </div>
                  
                  <div className="text-sm text-slate-500 dark:text-slate-400 mb-4 space-y-1">
                    <p>{tx.ownerName}</p>
                    <p className="text-xs">{formatDate(tx.date)}</p>
                    {tx.remarks && <p className="text-xs italic">Remarks: {tx.remarks}</p>}
                    {tx.breakdownText && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-pre-line bg-slate-50 dark:bg-slate-800/60 px-2.5 py-1.5 rounded-lg border border-slate-100 dark:border-slate-800">
                        {tx.breakdownText}
                      </p>
                    )}
                  </div>

                  <div className="flex space-x-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <button 
                      onClick={() => viewReceipt(tx)}
                      className="flex-1 flex items-center justify-center space-x-1 py-2 rounded-lg bg-green-50 dark:bg-green-900/20 text-green-600 dark:text-green-400 font-medium text-sm hover:bg-green-100 dark:hover:bg-green-900/40"
                    >
                      <ImageIcon size={16} />
                      <span>Receipt</span>
                    </button>
                    {!isAuditor && !lockedTx && (
                      <button 
                        onClick={() => startEdit(tx)}
                        className="flex-1 flex items-center justify-center space-x-1 py-2 rounded-lg bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 font-medium text-sm hover:bg-blue-100 dark:hover:bg-blue-900/40"
                      >
                        <Edit2 size={16} />
                        <span>Edit</span>
                      </button>
                    )}
                    {isAdmin && (
                      <button 
                        onClick={() => handleDelete(tx)}
                        className="flex-1 flex items-center justify-center space-x-1 py-2 rounded-lg bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 font-medium text-sm hover:bg-red-100 dark:hover:bg-red-900/40"
                      >
                        <Trash2 size={16} />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    );
  }

  // --- VIEW: NEW / EDIT COLLECTION ---

  // STEP 2: DETAILS FORM
  if (step === 2) {
    const title = editingTx ? `Edit Receipt #${editingTx.receiptNo}` : 'Payment Details';
    const flatObj = state.flats.find(f => f.id === selectedFlatId);
    const flatNum = flatObj?.flatNumber || 'N/A';
    const isRented = !!flatObj?.isRented;
    const activeYear = parseInt((billingMonth || paymentDate).split('-')[0], 10);
    const activeMon = parseInt((billingMonth || paymentDate).split('-')[1], 10);
    const activeRate = flatObj ? calculateMaintenanceForMonth(flatObj, activeYear, activeMon) : MAINTENANCE_AMOUNT;
    const activeParking = flatObj ? calculateParking2WForMonth(flatObj, activeYear, activeMon, billingSettings) : 0;

    // Helper for displaying human-readable formatted date
    const formattedDisplayDate = paymentDate ? new Date(paymentDate + 'T00:00:00').toLocaleDateString('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    }) : '';

    return (
      <div className="flex flex-col h-full bg-slate-50 dark:bg-slate-950 transition-colors">
        {renderModals()}
        <div className="p-3 sm:p-4 flex-1 overflow-y-auto pb-20 max-w-3xl mx-auto w-full">
          {/* Compact Top Row */}
          <div className="flex items-center justify-between mb-2 gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 shrink-0 bg-blue-50 dark:bg-blue-950/50 px-2 py-1 rounded-lg"
              >
                <span>&larr;</span> Flats
              </button>
              <h2 className="text-base sm:text-xl font-black text-slate-900 dark:text-white tracking-tight truncate">{title}</h2>
            </div>
            {!editingTx && (
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase">Receipt</span>
                <span className="bg-amber-400 text-slate-950 text-sm sm:text-base font-black px-2.5 py-0.5 rounded-lg shadow-sm border border-amber-300">
                  #{previewReceiptNo}
                </span>
              </div>
            )}
          </div>

          {isPaidForMonth && !editingTx && (
            <div className="mb-2 bg-amber-50 dark:bg-amber-950/30 px-3 py-1.5 rounded-xl border border-amber-200 dark:border-amber-800/60 flex items-center gap-2">
              <AlertCircle size={15} className="text-amber-600 dark:text-amber-400 shrink-0" />
              <p className="text-[11px] text-amber-800 dark:text-amber-200 font-semibold leading-tight">
                Payment already recorded for {formatMonthLabel(intendedMonth, { month: 'long' })}.
              </p>
            </div>
          )}

          {/* Compact Unit Strip */}
          <div className="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-950/40 dark:to-indigo-950/30 px-3 py-2 rounded-xl border border-blue-100 dark:border-blue-800/50 mb-2.5 flex justify-between items-center shadow-sm">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">{flatNum}</span>
              <span className={`text-[9px] font-extrabold px-2 py-0.5 rounded-full ${isRented ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300' : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'}`}>
                {isRented ? 'RENTED' : 'OWNER'}
              </span>
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                ₹{activeRate.toLocaleString('en-IN')}/mo
              </span>
              {activeParking > 0 && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/50">
                  + ₹{activeParking} 2W Parking{flatObj?.parking2WStickerNo ? ` (#${flatObj.parking2WStickerNo})` : ''}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => { setIsChangingFlat(true); setStep(1); }}
              className="bg-white dark:bg-slate-800 px-2.5 py-1.5 rounded-lg shadow-sm border border-slate-200 dark:border-slate-700 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-slate-700 active:scale-95 transition-all flex items-center gap-1 text-[11px] font-bold shrink-0"
              title="Change Unit Number"
            >
              <RefreshCw size={13} />
              <span>Switch</span>
            </button>
          </div>

          <form onSubmit={editingTx ? handleUpdateTransaction : handlePayment} className="space-y-2.5">
            {/* Payer Details: 2 columns even on mobile */}
            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-7">
                <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1 ml-0.5">
                  Resident / Owner *
                </label>
                <input
                  required
                  type="text"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 focus:ring-2 focus:ring-blue-500 outline-none bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-medium shadow-sm transition-colors text-xs"
                  placeholder="Enter name"
                />
              </div>

              <div className="col-span-5">
                <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1 ml-0.5">
                  Mobile
                </label>
                <input
                  type="tel"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 focus:ring-2 focus:ring-blue-500 outline-none bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-medium shadow-sm transition-colors text-xs"
                  placeholder="9876543210"
                />
              </div>
            </div>

            {/* Compact Date & Period Selection Box */}
            <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-800 dark:text-white">Receipt Date & Period</h3>
                <button
                  type="button"
                  onClick={() => handlePaymentDateChange(getTodayDateString())}
                  className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                >
                  Set Today
                </button>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                  Receipt Date *
                </label>
                <input
                  required
                  type="date"
                  value={paymentDate}
                  onChange={(e) => handlePaymentDateChange(e.target.value)}
                  title={formattedDisplayDate}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 focus:ring-2 focus:ring-blue-500 outline-none bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-white font-bold text-xs shadow-sm"
                />
              </div>

              {/* Unpaid Outstanding Months / Multiple Months */}
              {outstandingBalances.length > 0 && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <label className="block text-[10px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider mb-1.5">
                    Pending Arrears
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {outstandingBalances.map((b, index) => (
                      <label key={b.id || index} className="flex items-center space-x-1.5 px-2 py-1.5 rounded-lg bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-800/40 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedMonths.includes(index)}
                          onChange={(e) => {
                            let newSelected: number[];
                            if (e.target.checked) {
                              newSelected = [...selectedMonths, index];
                            } else {
                              newSelected = selectedMonths.filter(i => i !== index);
                            }
                            recalculatePaymentDetails(newSelected, selectedInvoiceIds, selectedAdvanceMonths);
                          }}
                          className="w-3.5 h-3.5 text-blue-600 focus:ring-blue-500 border-slate-300 rounded shrink-0"
                        />
                        <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {formatMonthKey(b.month)} (₹{b.amount.toLocaleString('en-IN')})
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* Open 2027+ Monthly Invoices */}
              {!editingTx && openFlatInvoices.length > 0 && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider">
                      Open Monthly Invoices ({openFlatInvoices.length})
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const allSelected = selectedInvoiceIds.length === openFlatInvoices.length;
                        const nextInvIds = allSelected ? [] : openFlatInvoices.map((i) => i.id);
                        recalculatePaymentDetails(selectedMonths, nextInvIds, selectedAdvanceMonths);
                      }}
                      className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      {selectedInvoiceIds.length === openFlatInvoices.length ? 'Clear' : 'Select All'}
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {openFlatInvoices.map((inv) => {
                      const remainingDue = Math.max(0, inv.totalAmount - (inv.paidAmount || 0));
                      const isChecked = selectedInvoiceIds.includes(inv.id);
                      const isPartial = inv.status === 'PARTIAL' && (inv.paidAmount || 0) > 0;
                      const detailLabel = isPartial
                        ? `Paid ₹${inv.paidAmount} • Due ₹${remainingDue}${inv.parking2WAmount > 0 ? ' (incl. 2W)' : ''}`
                        : `Maint ₹${inv.maintenanceAmount}${inv.parking2WAmount > 0 ? ` + 2W ₹${inv.parking2WAmount}` : ''}`;

                      return (
                        <label
                          key={inv.id}
                          className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border cursor-pointer transition-colors ${
                            isChecked
                              ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-700'
                              : 'bg-slate-50/60 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                const nextInvIds = e.target.checked
                                  ? [...selectedInvoiceIds, inv.id]
                                  : selectedInvoiceIds.filter((id) => id !== inv.id);
                                recalculatePaymentDetails(selectedMonths, nextInvIds, selectedAdvanceMonths);
                              }}
                              className="w-3.5 h-3.5 text-indigo-600 focus:ring-indigo-500 border-slate-300 rounded shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-[11px] font-bold text-slate-900 dark:text-white">
                                  {formatMonthLabel(inv.month, { month: 'short' })}
                                </span>
                                <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                                  {inv.invoiceNo}
                                </span>
                                <span
                                  className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded ${
                                    isPartial
                                      ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300'
                                      : 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300'
                                  }`}
                                >
                                  {inv.status}
                                </span>
                              </div>
                              <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                {detailLabel}
                              </p>
                            </div>
                          </div>
                          <span className="text-xs font-black text-indigo-700 dark:text-indigo-300 shrink-0">
                            ₹{remainingDue.toLocaleString('en-IN')}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Advance Months (Optional) - 2x2 compact grid */}
              {advanceMonthsOptions.length > 0 && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <label className="block text-[10px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider mb-1.5">
                    Advance Months (Optional)
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {advanceMonthsOptions.slice(0, 4).map((opt) => (
                      <label key={opt.month} className="flex items-center space-x-1.5 px-2 py-1.5 rounded-lg bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/50 dark:border-emerald-800/30 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedAdvanceMonths.includes(opt.month)}
                          onChange={(e) => {
                            let newAdvance: string[];
                            if (e.target.checked) {
                              newAdvance = [...selectedAdvanceMonths, opt.month];
                            } else {
                              newAdvance = selectedAdvanceMonths.filter(m => m !== opt.month);
                            }
                            recalculatePaymentDetails(selectedMonths, selectedInvoiceIds, newAdvance);
                          }}
                          className="w-3.5 h-3.5 text-emerald-600 focus:ring-emerald-500 border-slate-300 rounded shrink-0"
                        />
                        <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 truncate">
                          {opt.label} — ₹{opt.amount.toLocaleString('en-IN')}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Amount & Mode: 2 columns on mobile */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1 ml-0.5">
                  Amount (₹) *
                </label>
                <div className="relative">
                  <span className="absolute left-2.5 top-2 text-slate-400 dark:text-slate-500 font-black text-sm">₹</span>
                  <input
                    required
                    type="number"
                    value={amount}
                    onChange={(e) => setAmount(Number(e.target.value))}
                    className="w-full pl-6 pr-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 focus:ring-2 focus:ring-blue-500 outline-none bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-black text-sm shadow-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1 ml-0.5">
                  Payment Mode *
                </label>
                <div className="grid grid-cols-2 gap-1.5 h-[38px]">
                  <button
                    type="button"
                    onClick={() => setPaymentMode('CASH')}
                    className={`rounded-xl border font-bold text-xs flex items-center justify-center gap-1 transition-all ${
                      paymentMode === 'CASH'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>💵</span> Cash
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMode('BANK')}
                    className={`rounded-xl border font-bold text-xs flex items-center justify-center gap-1 transition-all ${
                      paymentMode === 'BANK'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>🏦</span> Bank/UPI
                  </button>
                </div>
              </div>
            </div>

            {liveBreakup && liveBreakup.breakdownText && (
              <div className="bg-slate-100 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-[11px] space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-slate-700 dark:text-slate-200">
                  <span>Breakup:</span>
                  <div className="flex items-center gap-3">
                    <span>Maint: ₹{liveBreakup.maintenanceAmount.toLocaleString('en-IN')}</span>
                    {liveBreakup.parkingAmount > 0 && (
                      <span className="text-indigo-600 dark:text-indigo-400">
                        2W Parking: ₹{liveBreakup.parkingAmount.toLocaleString('en-IN')}
                      </span>
                    )}
                  </div>
                </div>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 whitespace-pre-line leading-relaxed">
                  {liveBreakup.breakdownText}
                </p>
              </div>
            )}

            {/* Remarks & Manual Receipt: 2 columns on mobile */}
            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-8">
                <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1 ml-0.5">
                  Period / Remarks
                </label>
                <input
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 focus:ring-2 focus:ring-blue-500 outline-none bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-medium text-xs shadow-sm"
                  placeholder="e.g. Payment for August 2026"
                />
                {outstandingMonthsStr && !editingTx && (
                  <p className="text-[10px] font-bold text-red-500 dark:text-red-400 mt-1 ml-0.5 flex items-center gap-1">
                    <AlertCircle size={11} />
                    Pending: {outstandingMonthsStr}
                  </p>
                )}
              </div>

              <div className="col-span-4">
                <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1 ml-0.5">
                  Receipt #
                </label>
                <input
                  type="number"
                  value={manualReceiptNo}
                  onChange={(e) => setManualReceiptNo(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 focus:ring-2 focus:ring-blue-500 outline-none bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-medium text-xs shadow-sm"
                  placeholder={editingTx ? editingTx.receiptNo.toString() : "Auto"}
                  disabled={!!editingTx}
                />
              </div>
            </div>

            {isFormDateLocked && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-300">
                <Lock size={15} className="shrink-0" />
                <span>
                  {isAuditor
                    ? 'Auditor accounts have read-only access.'
                    : `Financial period is locked on or before ${lockDate}. Only Admin can add or edit receipts in a locked period.`}
                </span>
              </div>
            )}

            <div className="pt-1">
              <button
                type="submit"
                disabled={isFormDateLocked}
                className="w-full bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-bold py-3 rounded-xl shadow-lg shadow-blue-500/20 active:scale-[0.99] transition-all flex items-center justify-center space-x-2 text-sm disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <CheckCircle2 size={18} />
                <span>{editingTx ? 'Update Receipt' : `Generate Receipt #${previewReceiptNo}`}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // Success View (Step 3) - RECEIPT PREVIEW & SHARE
  if (step === 3 && generatedReceipt) {
     return (
    <div className="p-4 flex flex-col h-full bg-slate-50 dark:bg-slate-950 transition-colors overflow-y-auto">
      {renderModals()}
      
      <div className="flex flex-col items-center justify-center text-center mb-6 no-print">
        <div className="w-16 h-16 bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400 rounded-full flex items-center justify-center mb-3">
            <CheckCircle2 size={32} />
        </div>
        <h2 className="text-xl font-bold text-slate-800 dark:text-white">Payment Recorded</h2>
      </div>

      {/* RECEIPT CARD TO CAPTURE */}
      <div className="flex justify-center mb-6" id="printable-section">
          <div 
            id="receipt-card"
            className="bg-white w-full max-w-sm p-6 rounded-2xl shadow-xl border-t-4 border-blue-600 relative overflow-hidden text-slate-900"
            style={{ minHeight: '400px', backgroundColor: '#ffffff', color: '#0f172a' }}
          >
              {/* Receipt Header */}
              <div className="text-center border-b-2 border-slate-100 pb-4 mb-4 relative">
                  {generatedReceipt.isDuplicate && (
                      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full flex items-center justify-center pointer-events-none opacity-10">
                          <span className="text-5xl font-black text-slate-900 transform -rotate-12 tracking-widest">DUPLICATE</span>
                      </div>
                  )}
                  <h1 className="text-lg font-black uppercase tracking-tight text-slate-900">Continental Heights</h1>
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-widest">B Wing • Maintenance Receipt</p>
              </div>

              {/* Amount */}
              <div className="text-center mb-6 bg-slate-50 p-4 rounded-xl border border-slate-100">
                  <p className="text-[10px] font-bold text-slate-400 uppercase mb-1">Amount Paid</p>
                  <h2 className="text-3xl font-black text-slate-900">{formatCurrency(generatedReceipt.amount)}</h2>
                  <p className="text-[9px] text-slate-500 italic mt-1">{amountToWords(generatedReceipt.amount)}</p>
              </div>

              {/* Details */}
              <div className="space-y-3 text-sm mb-8">
                  <div className="flex justify-between border-b border-dashed border-slate-200 pb-2 items-center">
                      <span className="text-slate-500 font-medium text-sm">Receipt No</span>
                      <span className="font-black text-slate-900 text-2xl">#{generatedReceipt.receiptNo}</span>
                  </div>
                  <div className="flex justify-between border-b border-dashed border-slate-200 pb-2">
                      <span className="text-slate-500 font-medium">Date</span>
                      <span className="font-bold text-slate-900">{generatedReceipt.date}</span>
                  </div>
                  {generatedReceipt.invoiceIds && (
                    <div className="flex justify-between border-b border-dashed border-slate-200 pb-2 gap-2">
                      <span className="text-slate-500 font-medium shrink-0">Against Invoice</span>
                      <span className="font-bold text-slate-900 text-right leading-tight">{generatedReceipt.invoiceIds}</span>
                    </div>
                  )}
                  <div className="flex justify-between border-b border-dashed border-slate-200 pb-2">
                      <span className="text-slate-500 font-medium">Flat No</span>
                      <span className="font-black text-lg text-slate-900">{generatedReceipt.flat}</span>
                  </div>
                  <div className="flex justify-between border-b border-dashed border-slate-200 pb-2">
                      <span className="text-slate-500 font-medium">Received From</span>
                      <span className="font-bold text-slate-900 text-right w-1/2 leading-tight">{generatedReceipt.name}</span>
                  </div>
                  <div className="flex justify-between border-b border-dashed border-slate-200 pb-2 pt-2">
                      <span className="text-slate-500 font-medium">Payment Period</span>
                      <span className="font-black text-slate-900 text-right w-1/2 leading-tight">
                          {getPaymentPeriodText(generatedReceipt.remarks, generatedReceipt.rawDate)}
                      </span>
                  </div>
                  {generatedReceipt.remarks && generatedReceipt.remarks.trim() !== getPaymentPeriodText(generatedReceipt.remarks, generatedReceipt.rawDate) && (
                    <div className="flex justify-between border-b border-dashed border-slate-200 pb-2 pt-2">
                        <span className="text-slate-500 font-medium">Remarks</span>
                        <span className="font-bold text-slate-900 text-right w-1/2 leading-tight">{generatedReceipt.remarks}</span>
                    </div>
                  )}
                  <div className="flex justify-between border-b border-dashed border-slate-200 pb-2 pt-2">
                      <span className="text-slate-500 font-medium">Payment Mode</span>
                      <span className="font-bold text-slate-900">{generatedReceipt.paymentMode === 'BANK' ? 'BANK TRF' : 'CASH'}</span>
                  </div>

                  {generatedReceipt.breakdownText && (
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs space-y-1">
                      <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">Charges Breakup</p>
                      <p className="text-slate-700 font-medium whitespace-pre-line leading-relaxed">
                        {generatedReceipt.breakdownText}
                      </p>
                    </div>
                  )}

                  <div className="flex justify-between items-center pt-6">
                      <span className="text-slate-500 font-medium">Status</span>
                      <div className="border-2 border-green-700 bg-green-50 text-green-700 font-serif font-black text-xl px-5 py-1.5 rounded-lg transform -rotate-12 tracking-widest">
                          PAID
                      </div>
                  </div>
              </div>

              {/* Footer */}
              <div className="text-center mt-8 pt-4 border-t-2 border-slate-100">
                  <p className="text-[10px] text-slate-400 uppercase font-bold">Authorized Signature</p>
                  <p className="text-[8px] text-slate-300 mt-4">Computer Generated Receipt</p>
              </div>
              
              {/* Decorative Circles */}
              <div className="absolute -left-3 top-1/2 w-6 h-6 bg-slate-100 rounded-full"></div>
              <div className="absolute -right-3 top-1/2 w-6 h-6 bg-slate-100 rounded-full"></div>
          </div>
      </div>

      {/* ACTION BUTTONS */}
      <div className="space-y-3 pb-24 max-w-sm mx-auto w-full no-print">
        <button
          id="share-img-btn"
          onClick={handleShareImage}
          className="w-full flex items-center justify-center space-x-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3.5 rounded-xl shadow-lg shadow-emerald-200 dark:shadow-none active:scale-95 transition-all"
        >
          <MessageCircle size={20} />
          <span>Share Receipt on WhatsApp</span>
        </button>

        <button
          id="download-receipt-btn"
          onClick={handleDownloadReceipt}
          className="w-full flex items-center justify-center space-x-2 bg-blue-600 text-white font-bold py-3.5 rounded-xl shadow-lg shadow-blue-200 dark:shadow-none hover:bg-blue-700 active:scale-95 transition-all"
        >
          <Download size={20} />
          <span>Download Receipt (PNG)</span>
        </button>

        <button
          id="download-receipt-pdf-btn"
          onClick={handleDownloadReceiptPdf}
          className="w-full flex items-center justify-center space-x-2 bg-indigo-600 text-white font-bold py-3.5 rounded-xl shadow-lg shadow-indigo-200 dark:shadow-none hover:bg-indigo-700 active:scale-95 transition-all"
        >
          <FileText size={20} />
          <span>Download Receipt (PDF)</span>
        </button>

        {generatedReceipt.mobile ? (
            <a
            href={generateWhatsAppLink(
                generatedReceipt.mobile,
                generatedReceipt.receiptNo,
                generatedReceipt.name,
                generatedReceipt.flat,
                generatedReceipt.amount,
                generatedReceipt.date,
                generatedReceipt.remarks,
                generatedReceipt.breakdownText,
                generatedReceipt.invoiceIds
            )}
            target="_blank"
            rel="noreferrer"
            className="w-full flex items-center justify-center space-x-2 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold py-3 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 transition-all"
            >
            <Share2 size={18} />
            <span>Send Text Message Only</span>
            </a>
        ) : null}
        
        <button
            onClick={resetForm}
            className="w-full py-3 text-slate-500 dark:text-slate-400 font-semibold hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
        >
            Record Another Payment / Close
        </button>
      </div>
    </div>
  );
  }

  // STEP 1: SEARCH & SELECT OR OTHER INCOME
  return (
    <div className="flex flex-col h-full bg-slate-50 dark:bg-slate-950 transition-colors">
      {renderModals()}
      {renderTabs()}
      
      <div className="p-4 flex flex-col flex-1 overflow-y-auto pb-24">
        {/* Toggle between Maintenance and Other Income */}
        {!editingTx && (
          <div className="flex bg-slate-200 dark:bg-slate-800 p-1.5 rounded-2xl mb-5 shadow-inner">
            <button
              type="button"
              onClick={() => setCollectionType('MAINTENANCE')}
              className={`flex-1 py-3 px-3 text-xs sm:text-sm font-bold rounded-xl transition-all ${
                collectionType === 'MAINTENANCE'
                  ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-md'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Maintenance Collection
            </button>
            <button
              type="button"
              onClick={() => setCollectionType('OTHER_INCOME')}
              className={`flex-1 py-3 px-3 text-xs sm:text-sm font-bold rounded-xl transition-all ${
                collectionType === 'OTHER_INCOME'
                  ? 'bg-amber-600 text-white shadow-md'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Other Income Receipt
            </button>
          </div>
        )}

        {collectionType === 'MAINTENANCE' ? (
          <>
            <h2 className="text-xl font-bold text-slate-800 dark:text-white mb-4">
                {editingTx ? 'Change Unit for Receipt' : 'Select Unit'}
            </h2>
            <div className="relative mb-4">
              <Search className="absolute left-4 top-3.5 text-blue-500" size={20} />
              <input
                type="text"
                placeholder="Search flat number or owner..."
                className="w-full pl-11 pr-4 py-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 transition-colors shadow-sm"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            
            <div className="space-y-2.5">
              {filteredFlats.length === 0 ? (
                <div className="text-center text-slate-400 dark:text-slate-500 mt-10">
                  {searchTerm ? <p>No matching units found.</p> : <p>Search for a unit to begin.</p>}
                </div>
              ) : (
                filteredFlats.map(flat => (
                  <button
                    key={flat.id}
                    onClick={() => handleSelectFlat(flat.id)}
                    className={`w-full flex justify-between items-center p-4 rounded-2xl border transition-all active:scale-[0.98] ${
                        selectedFlatId === flat.id 
                        ? 'bg-blue-50 dark:bg-blue-900/30 border-blue-200 dark:border-blue-800' 
                        : 'bg-white dark:bg-slate-900 border-slate-100 dark:border-slate-800 hover:border-blue-100 shadow-sm'
                    }`}
                  >
                    <div className="text-left flex items-center space-x-4">
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-xs ${
                          selectedFlatId === flat.id 
                          ? 'bg-blue-600 text-white' 
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                      }`}>
                        {flat.flatNumber.split('-')[1] || flat.flatNumber}
                      </div>
                      <div className="min-w-0">
                        <span className="text-lg font-bold text-slate-800 dark:text-white block leading-tight">{flat.flatNumber}</span>
                        {flat.ownerName && <span className="block text-sm text-slate-500 dark:text-slate-400 break-words whitespace-normal">{flat.ownerName}</span>}
                      </div>
                    </div>
                    <div className="text-slate-300 dark:text-slate-600">
                      <ArrowRight size={20} />
                    </div>
                  </button>
                ))
              )}
            </div>
          </>
        ) : (
          /* OTHER INCOME FORM */
          <div className="bg-amber-50/60 dark:bg-slate-900 p-5 sm:p-6 rounded-3xl border border-amber-200 dark:border-slate-800 space-y-6 shadow-sm">
            <div className="flex justify-between items-start border-b border-amber-200/60 dark:border-slate-800 pb-4">
              <div>
                <h2 className="text-2xl font-black text-amber-900 dark:text-amber-400 tracking-wide uppercase">OTHER INCOME</h2>
                <p className="text-xs font-medium text-amber-800/80 dark:text-amber-500/80 mt-0.5">Issue numbered receipts for hall booking, promotions, fines, etc.</p>
              </div>
              <div className="flex flex-col items-end">
                <span className="text-[10px] font-bold text-amber-800/60 dark:text-amber-400/60 uppercase tracking-widest mb-1">Receipt No</span>
                <span className="bg-yellow-400 text-black text-2xl font-black px-4 py-1.5 rounded-xl shadow-md border-2 border-yellow-300 transform -rotate-1">
                  #{previewReceiptNo}
                </span>
              </div>
            </div>

            <form onSubmit={handleOtherIncomeSubmit} className="space-y-6">
              {/* 1. INCOME CATEGORY */}
              <div>
                <label className="block text-xs font-bold text-amber-900 dark:text-amber-400 uppercase tracking-wider mb-2.5 flex items-center">
                  <Tag size={14} className="mr-1.5 text-amber-700" />
                  Income Category
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {(['Fines', 'Hall Booking', 'Service Charges', 'Promotions', 'Other'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setOtherCategory(cat)}
                      className={`py-3 px-3 rounded-xl text-xs font-bold transition-all border ${
                        otherCategory === cat
                          ? 'bg-amber-700 text-white border-amber-800 shadow-md scale-[1.02]'
                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-300'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {/* 2. SOURCE INFORMATION */}
              <div className="space-y-4 pt-3 border-t border-amber-200/60 dark:border-slate-800">
                <label className="block text-xs font-bold text-amber-900 dark:text-amber-400 uppercase tracking-wider flex items-center">
                  <UserCheck size={14} className="mr-1.5 text-amber-700" />
                  Source Information
                </label>

                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase mb-1">
                    Select Flat Number (Optional Resident Link)
                  </label>
                  <select
                    value={otherFlatId}
                    onChange={(e) => handleOtherFlatChange(e.target.value)}
                    className="w-full px-4 py-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-amber-500 outline-none"
                  >
                    <option value="">-- Manual Payer / Company (No Flat Linked) --</option>
                    {state.flats.map((flat) => (
                      <option key={flat.id} value={flat.id}>
                        {flat.flatNumber} - {flat.ownerName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase mb-1">
                    Manual Source (Name / Company / Details)
                  </label>
                  <input
                    type="text"
                    value={manualSourceName}
                    onChange={(e) => setManualSourceName(e.target.value)}
                    placeholder="e.g. Samsung Banner Ads, Airtel, or Guest Name"
                    className="w-full px-4 py-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-amber-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase mb-1">
                    Mobile Number (Optional)
                  </label>
                  <input
                    type="tel"
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    placeholder="e.g. 9876543210"
                    className="w-full px-4 py-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-amber-500 outline-none"
                  />
                </div>
              </div>

              {/* 3. PAYMENT SPECIFICATIONS */}
              <div className="space-y-4 pt-3 border-t border-amber-200/60 dark:border-slate-800">
                <label className="block text-xs font-bold text-amber-900 dark:text-amber-400 uppercase tracking-wider flex items-center">
                  <CreditCard size={14} className="mr-1.5 text-amber-700" />
                  Payment Specifications
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase mb-1">
                      Amount Received (₹) *
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-3.5 text-slate-400 font-bold">₹</span>
                      <input
                        required
                        type="number"
                        value={amount || ''}
                        onChange={(e) => setAmount(e.target.value ? Number(e.target.value) : 0)}
                        placeholder="e.g. 5000"
                        className="w-full pl-8 pr-3 py-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-bold text-base focus:ring-2 focus:ring-amber-500 outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase mb-1">
                      Date of Receipt *
                    </label>
                    <input
                      required
                      type="date"
                      value={paymentDate}
                      onChange={(e) => setPaymentDate(e.target.value)}
                      className="w-full px-3.5 py-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-amber-500 outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase mb-1">
                      Receipt Number (Auto Continuous)
                    </label>
                    <div className="flex items-center space-x-2">
                      <span className="bg-yellow-400 text-black font-black px-4 py-3 rounded-xl border border-yellow-500 shadow-sm text-lg">
                        #{previewReceiptNo}
                      </span>
                      <input
                        type="number"
                        value={manualReceiptNo}
                        onChange={(e) => setManualReceiptNo(e.target.value)}
                        placeholder="Manual Override #"
                        className="w-full px-3 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-medium"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase mb-1">
                      Payment Mode
                    </label>
                    <div className="flex space-x-3 pt-0.5">
                      <label className={`flex-1 flex items-center justify-center space-x-2 p-3 rounded-xl border cursor-pointer transition-all ${paymentMode === 'CASH' ? 'bg-amber-100/80 border-amber-400 dark:bg-amber-950/40' : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'}`}>
                        <input
                          type="radio"
                          name="otherPaymentMode"
                          value="CASH"
                          checked={paymentMode === 'CASH'}
                          onChange={() => setPaymentMode('CASH')}
                          className="w-4 h-4 text-amber-600"
                        />
                        <span className="text-xs font-bold text-slate-800 dark:text-white">CASH</span>
                      </label>
                      <label className={`flex-1 flex items-center justify-center space-x-2 p-3 rounded-xl border cursor-pointer transition-all ${paymentMode === 'BANK' ? 'bg-amber-100/80 border-amber-400 dark:bg-amber-950/40' : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'}`}>
                        <input
                          type="radio"
                          name="otherPaymentMode"
                          value="BANK"
                          checked={paymentMode === 'BANK'}
                          onChange={() => setPaymentMode('BANK')}
                          className="w-4 h-4 text-amber-600"
                        />
                        <span className="text-xs font-bold text-slate-800 dark:text-white">BANK / UPI</span>
                      </label>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase mb-1">
                    Remarks / Notes
                  </label>
                  <input
                    type="text"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="e.g. Small Hall Booking for birthday party on 25th Aug"
                    className="w-full px-4 py-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-amber-500 outline-none"
                  />
                </div>
              </div>

              {(isAuditor || isDateLocked(paymentDate, lockDate, currentUser.role)) && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-300">
                  <Lock size={15} className="shrink-0" />
                  <span>
                    {isAuditor
                      ? 'Auditor accounts have read-only access.'
                      : `Financial period is locked on or before ${lockDate}. Only Admin can record entries in a locked period.`}
                  </span>
                </div>
              )}

              <button
                type="submit"
                disabled={isAuditor || isDateLocked(paymentDate, lockDate, currentUser.role)}
                className="w-full bg-amber-700 hover:bg-amber-800 text-white font-black py-4 rounded-xl shadow-lg shadow-amber-800/20 active:scale-[0.98] transition-all uppercase tracking-wider text-sm flex items-center justify-center space-x-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <PlusCircle size={18} />
                <span>SUBMIT INCOME ENTRY</span>
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};

export default PaymentForm;
