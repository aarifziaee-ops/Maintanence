import { ActivityLogEntry, AppState, BillingSettings, FinancialRecord, Flat, HallBooking, Invoice, PaymentStatus, Transaction, UserProfile, UserRole, Vendor } from '../types';
import { STORAGE_KEY } from '../constants';
import { calculateMaintenanceForMonth, calculateParking2WForMonth, computeAdvanceCreditForMonth, DEFAULT_BILLING_SETTINGS } from '../utils/helpers';

// In-memory session bearer token (never stored in localStorage/sessionStorage)
let inMemoryAuthToken: string | null = null;
const SNAPSHOT_KEY = 'ch_manager_snapshot_v1';
const SNAPSHOT_TS_KEY = 'ch_manager_snapshot_ts_v1';

export const setAuthToken = (token: string | null) => {
  inMemoryAuthToken = token;
};

export const getAuthToken = (): string | null => inMemoryAuthToken;

export const clearLocalCaches = () => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(SNAPSHOT_KEY);
      localStorage.removeItem(SNAPSHOT_TS_KEY);
    }
  } catch (_) {}
};

export const apiFetch = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
  const headers = new Headers(init.headers || {});
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (inMemoryAuthToken) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }
  const res = await fetch(input, {
    ...init,
    headers,
    credentials: 'include',
  });
  if (res.status === 401 && typeof window !== 'undefined') {
    const urlStr = typeof input === 'string' ? input : input.toString();
    if (!urlStr.includes('/api/auth/login') && !urlStr.includes('/api/auth/me') && !urlStr.includes('/api/auth/status')) {
      inMemoryAuthToken = null;
      window.dispatchEvent(new CustomEvent('auth-expired'));
    }
  }
  return res;
};

export const fetchAuthStatus = async (): Promise<{ hasUsers: boolean }> => {
  const res = await apiFetch('/api/auth/status');
  if (!res.ok) throw new Error('Unable to check login status');
  return await res.json();
};

export const setupInitialAdmin = async (payload: { username: string; fullName: string; designation?: string; password: string }): Promise<UserProfile> => {
  const res = await apiFetch('/api/auth/setup-admin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to create Admin account');
  setAuthToken(data.token || null);
  return data.user as UserProfile;
};

export const loginUser = async (username: string, password: string): Promise<UserProfile> => {
  const res = await apiFetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Invalid User ID or Password');
  setAuthToken(data.token || null);
  return data.user as UserProfile;
};

export const fetchCurrentUser = async (): Promise<UserProfile | null> => {
  const res = await apiFetch('/api/auth/me');
  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  if (data?.token) setAuthToken(data.token);
  return (data?.user as UserProfile) || null;
};

export const logoutUser = async (): Promise<void> => {
  try {
    await apiFetch('/api/auth/logout', { method: 'POST' });
  } catch (_) {}
  setAuthToken(null);
  clearLocalCaches();
};

export const changeMyPassword = async (currentPassword: string, newPassword: string): Promise<void> => {
  const res = await apiFetch('/api/auth/change-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to update password');
};

export const fetchUsersList = async (): Promise<UserProfile[]> => {
  const res = await apiFetch('/api/users');
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load users');
  return data.users || [];
};

export const createUserProfile = async (payload: { username: string; fullName: string; designation?: string; role: UserRole; password: string }): Promise<UserProfile> => {
  const res = await apiFetch('/api/users', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to create user');
  return data.user as UserProfile;
};

export const updateUserProfile = async (id: string, updates: { fullName?: string; designation?: string; role?: UserRole; isActive?: boolean; password?: string }): Promise<UserProfile> => {
  const res = await apiFetch(`/api/users/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to update user');
  return data.user as UserProfile;
};

export const fetchParkingDirectory = async (): Promise<Flat[]> => {
  const res = await apiFetch('/api/parking-directory');
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load parking directory');
  return (data.flats || []) as Flat[];
};

export const fetchActivityLogs = async (params: { search?: string; fromDate?: string; toDate?: string; action?: string; limit?: number } = {}): Promise<ActivityLogEntry[]> => {
  const qs = new URLSearchParams();
  if (params.search) qs.set('search', params.search);
  if (params.fromDate) qs.set('fromDate', params.fromDate);
  if (params.toDate) qs.set('toDate', params.toDate);
  if (params.action) qs.set('action', params.action);
  if (params.limit) qs.set('limit', String(params.limit));
  const res = await apiFetch(`/api/activity-logs?${qs.toString()}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load activity logs');
  return (data.logs || []) as ActivityLogEntry[];
};

export const loadData = async (): Promise<AppState> => {
  const maxAttempts = 3;
  let lastError: Error = new Error('Failed to load state');

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const res = await apiFetch('/api/state', { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        try {
          if (typeof window !== 'undefined' && window.localStorage) {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
          }
        } catch (_) {}
        return data as AppState;
      }

      if (res.status === 401 || res.status === 403) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody?.error || `Access denied (HTTP ${res.status})`);
      }

      let serverMsg = `HTTP ${res.status}`;
      try {
        const errBody = await res.json();
        if (errBody?.error) {
          serverMsg = `${serverMsg}: ${errBody.error}${errBody.code ? ` (${errBody.code})` : ''}`;
        }
      } catch (_) {}
      lastError = new Error(`Failed to load state (${serverMsg})`);
    } catch (err: any) {
      clearTimeout(timer);
      lastError = err?.name === 'AbortError'
        ? new Error('Server connection timed out. The database may be waking up.')
        : (err instanceof Error ? err : new Error(String(err)));
      if (err?.message?.includes('Access denied') || err?.message?.includes('Authentication required') || err?.message?.includes('Permission denied')) {
        throw lastError;
      }
    }

    if (attempt < maxAttempts) {
      await new Promise(resolve => setTimeout(resolve, attempt * 1500));
    }
  }

  console.warn("Network error loading state from cloud, falling back to local storage:", lastError);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const cached = localStorage.getItem(STORAGE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && Array.isArray(parsed.flats) && parsed.flats.length > 0) {
          return parsed as AppState;
        }
      }
    }
  } catch (_) {}
  throw lastError;
};

let saveTimeout: any = null;
let latestStateToSave: AppState | null = null;

const sendSaveRequest = async (state: AppState, retries = 3): Promise<void> => {
  const url = (typeof window === 'undefined') ? 'http://localhost:3000/api/save' : '/api/save';
  
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('sync-status', { detail: 'SYNCING' }));
  }

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await apiFetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(state)
      });
      if (res.ok) {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('sync-status', { detail: 'SYNCED' }));
        }
        return;
      }
      const errBody = await res.json().catch(() => ({}));
      const errMsg = errBody?.error || `Save failed with HTTP ${res.status}`;
      if (res.status === 400 || res.status === 401 || res.status === 403) {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('sync-status', { detail: 'ERROR' }));
          window.dispatchEvent(new CustomEvent('save-permission-error', { detail: errMsg }));
        }
        throw new Error(errMsg);
      }
      throw new Error(errMsg);
    } catch (err: any) {
      if (err?.message?.includes('Locked Period') || err?.message?.includes('Permission denied') || err?.message?.includes('Only Admin')) {
        throw err;
      }
      if (attempt < retries) {
        await new Promise(resolve => setTimeout(resolve, attempt * 500));
      } else {
        console.warn("Error saving data after retries:", err);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('sync-status', { detail: 'ERROR' }));
        }
      }
    }
  }
};

export const saveData = async (state: AppState): Promise<void> => {
  // Always update local cache synchronously so user changes are never lost
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  } catch (_) {}

  latestStateToSave = state;

  return new Promise((resolve, reject) => {
    if (saveTimeout) {
      clearTimeout(saveTimeout);
    }

    saveTimeout = setTimeout(async () => {
      const stateToCommit = latestStateToSave;
      if (!stateToCommit) {
        resolve();
        return;
      }
      try {
        await sendSaveRequest(stateToCommit);
        resolve();
      } catch (err) {
        console.warn("Save exception:", err);
        reject(err);
      }
    }, 150);
  });
};

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    if (latestStateToSave) {
      saveData(latestStateToSave).catch(() => {});
    }
  });
}

export const syncFromCloud = async (): Promise<AppState | null> => {
  return await loadData();
};

export const addFinancialRecord = (state: AppState, record: Omit<FinancialRecord, 'id' | 'timestamp'>) => {
  const newState = { 
    ...state,
    financialRecords: [...state.financialRecords]
  };
  const newRecord: FinancialRecord = {
    ...record,
    id: `fin-${Date.now()}`,
    timestamp: Date.now(),
    type: record.type || 'EXPENSE',
    paymentMode: record.paymentMode || 'CASH'
  };
  newState.financialRecords = [newRecord, ...newState.financialRecords];
  saveData(newState);
  return newState;
};

export const updateFinancialRecord = (state: AppState, id: string, updates: Partial<FinancialRecord>) => {
  const newState = { 
    ...state,
    financialRecords: [...state.financialRecords]
  };
  const index = newState.financialRecords.findIndex(r => r.id === id);
  if (index !== -1) {
    newState.financialRecords[index] = { ...newState.financialRecords[index], ...updates };
    saveData(newState);
  }
  return newState;
};

export const deleteFinancialRecord = (state: AppState, id: string) => {
  const newState = { 
    ...state,
    financialRecords: state.financialRecords.filter(r => r.id !== id)
  };
  saveData(newState);
  return newState;
};

export const clearFinancialRecords = (state: AppState) => {
  const newState = { ...state, financialRecords: [] };
  saveData(newState);
  return newState;
};

export const addVendor = (state: AppState, vendor: Omit<Vendor, 'id' | 'createdAt'>) => {
  const newState = {
    ...state,
    vendors: [...(state.vendors || [])]
  };
  const newVendor: Vendor = {
    ...vendor,
    id: `vendor-${Date.now()}`,
    createdAt: new Date().toISOString()
  };
  newState.vendors = [newVendor, ...newState.vendors];
  saveData(newState);
  return newState;
};

export const updateVendor = (state: AppState, id: string, updates: Partial<Vendor>) => {
  const newState = {
    ...state,
    vendors: [...(state.vendors || [])]
  };
  const index = newState.vendors.findIndex(v => v.id === id);
  if (index !== -1) {
    newState.vendors[index] = { ...newState.vendors[index], ...updates };
    saveData(newState);
  }
  return newState;
};

export const deleteVendor = (state: AppState, id: string) => {
  const newState = {
    ...state,
    vendors: (state.vendors || []).filter(v => v.id !== id)
  };
  saveData(newState);
  return newState;
};

export const addHallBooking = (state: AppState, booking: Omit<HallBooking, 'id' | 'timestamp'>) => {
  const newState = {
    ...state,
    hallBookings: [...(state.hallBookings || [])]
  };
  const newBooking: HallBooking = {
    ...booking,
    id: `hall-${Date.now()}`,
    timestamp: Date.now()
  };
  newState.hallBookings = [newBooking, ...newState.hallBookings].sort((a,b) => new Date(b.bookingDate).getTime() - new Date(a.bookingDate).getTime());
  saveData(newState);
  return newState;
};

export const updateHallBookingDetails = (state: AppState, id: string, updates: Partial<HallBooking>) => {
  const newState = {
    ...state,
    hallBookings: [...(state.hallBookings || [])]
  };
  const index = newState.hallBookings.findIndex(b => b.id === id);
  if (index !== -1) {
    newState.hallBookings[index] = { ...newState.hallBookings[index], ...updates };
    newState.hallBookings.sort((a,b) => new Date(b.bookingDate).getTime() - new Date(a.bookingDate).getTime());
    saveData(newState);
  }
  return newState;
};

export const deleteHallBooking = (state: AppState, bookingId: string) => {
  const newState = {
    ...state,
    hallBookings: (state.hallBookings || []).filter(b => b.id !== bookingId)
  };
  saveData(newState);
  return newState;
};

export const setLastReceiptNo = (state: AppState, newLastReceiptNo: number) => {
  const newState = {
    ...state,
    lastReceiptNo: newLastReceiptNo
  };
  saveData(newState);
  return newState;
};

export const isDateLocked = (dateOrMonth: string, lockBeforeDate?: string, role?: UserRole): boolean => {
  if (!lockBeforeDate || role === 'ADMIN') return false;
  const val = (dateOrMonth || '').trim();
  if (!val) return false;
  if (val.length === 7) {
    return val <= lockBeforeDate.slice(0, 7);
  }
  return val.slice(0, 10) <= lockBeforeDate.slice(0, 10);
};

export const downloadRestorePoint = async (): Promise<void> => {
  const res = await apiFetch('/api/restore-point');
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Failed to download backup');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'restore_point_pre_parking_2027.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

export const getCloudConfig = (): any | null => null;
export const saveCloudConfig = (config: any) => {};
export const updateInsight = (state: AppState, text: string) => { return state; }
export const importFinancialRecordsFromCSV = (state: AppState, csv: string) => { return { newState: state, count: 0, errors: [] } }

export const createSystemSnapshot = (state: AppState) => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const ts = Date.now();
      localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(state));
      localStorage.setItem(SNAPSHOT_TS_KEY, String(ts));
    }
  } catch (e) {
    console.warn('Failed to save snapshot:', e);
  }
};

export const restoreSystemSnapshot = (): AppState | null => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = localStorage.getItem(SNAPSHOT_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as AppState;
      if (parsed && Array.isArray(parsed.flats) && parsed.flats.length > 0) {
        saveData(parsed);
        return parsed;
      }
    }
  } catch (e) {
    console.warn('Failed to restore snapshot:', e);
  }
  return null;
};

export const getSnapshotTimestamp = (): number | null => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = localStorage.getItem(SNAPSHOT_TS_KEY);
      if (!raw) return null;
      const n = Number(raw);
      return isNaN(n) ? null : n;
    }
  } catch (_) {}
  return null;
};

export const getBillingSettings = (state: AppState): BillingSettings => {
  return {
    ...DEFAULT_BILLING_SETTINGS,
    ...(state.billingSettings || {}),
  };
};

export const syncInvoicesWithFlats = (state: AppState, affectedFlatIds?: Set<string>): Invoice[] => {
  const settings = getBillingSettings(state);
  const currentInvoices = state.invoices || [];
  if (currentInvoices.length === 0) return currentInvoices;

  const flatMap = new Map<string, Flat>(state.flats.map((f) => [f.id, f]));

  return currentInvoices.map((inv) => {
    if (affectedFlatIds && !affectedFlatIds.has(inv.flatId)) return inv;
    const flat = flatMap.get(inv.flatId);
    if (!flat) return inv;

    const parts = (inv.month || '').split('-');
    if (parts.length !== 2) return inv;
    const yr = parseInt(parts[0], 10);
    const mo = parseInt(parts[1], 10);
    if (isNaN(yr) || isNaN(mo)) return inv;

    const expectedParking = calculateParking2WForMonth(flat, yr, mo, settings);
    let nextParking = inv.parking2WAmount;

    if (expectedParking > inv.parking2WAmount) {
      // Sticker became active for this month (even if base maintenance was already pre-paid!)
      nextParking = expectedParking;
    } else if (expectedParking < inv.parking2WAmount) {
      // Sticker was removed/cancelled for this month — only reduce if parking wasn't already paid
      if ((inv.paidAmount || 0) <= inv.maintenanceAmount) {
        nextParking = expectedParking;
      }
    }

    if (nextParking === inv.parking2WAmount) return inv;

    const nextTotal = Math.max(0, (Number(inv.maintenanceAmount) || 0) + nextParking);
    const paid = Number(inv.paidAmount) || 0;
    const nextStatus: Invoice['status'] =
      paid >= nextTotal ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID';

    return {
      ...inv,
      parking2WAmount: nextParking,
      totalAmount: nextTotal,
      status: nextStatus,
    };
  });
};

export const updateBillingSettings = (state: AppState, updates: Partial<BillingSettings>): AppState => {
  const nextSettings: BillingSettings = {
    ...getBillingSettings(state),
    ...updates,
  };
  let newState: AppState = {
    ...state,
    billingSettings: nextSettings,
  };
  newState = {
    ...newState,
    invoices: syncInvoicesWithFlats(newState),
  };
  saveData(newState);
  return newState;
};

export const generateMonthlyInvoicesForMonth = (state: AppState, monthStr: string): { newState: AppState; createdCount: number } => {
  const settings = getBillingSettings(state);
  const startMonth = settings.invoiceStartMonth || '2027-01';
  if (!monthStr || monthStr < startMonth) {
    return { newState: state, createdCount: 0 };
  }

  const parts = monthStr.split('-');
  if (parts.length !== 2) return { newState: state, createdCount: 0 };
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  if (isNaN(year) || isNaN(month)) return { newState: state, createdCount: 0 };

  const existingInvoices = [...(state.invoices || [])];
  const existingKeys = new Set(existingInvoices.map((inv) => `${inv.month}__${inv.flatId}`));

  const sortedFlats = [...state.flats].sort((a, b) => a.flatNumber.localeCompare(b.flatNumber));
  let monthSeq = existingInvoices.filter((inv) => inv.month === monthStr).length;
  let globalSeq = Number(settings.lastInvoiceSeq || 0);
  const newInvoices: Invoice[] = [];

  for (const flat of sortedFlats) {
    const key = `${monthStr}__${flat.id}`;
    if (existingKeys.has(key)) continue;

    monthSeq += 1;
    globalSeq += 1;
    const invoiceNo = `INV/${monthStr}/${String(monthSeq).padStart(3, '0')}`;
    const maintenanceAmount = calculateMaintenanceForMonth(flat, year, month);
    const parking2WAmount = calculateParking2WForMonth(flat, year, month, settings);
    const totalAmount = maintenanceAmount + parking2WAmount;
    const advanceCredit = computeAdvanceCreditForMonth(flat, monthStr, state.transactions || []);
    const paidAmount = Math.min(totalAmount, Math.max(0, advanceCredit));
    const status: Invoice['status'] =
      paidAmount >= totalAmount ? 'PAID' : paidAmount > 0 ? 'PARTIAL' : 'UNPAID';

    newInvoices.push({
      id: `inv-${monthStr}-${flat.id}`,
      invoiceNo,
      month: monthStr,
      flatId: flat.id,
      flatNumber: flat.flatNumber,
      ownerName: flat.ownerName || '',
      isRented: Boolean(flat.isRented),
      maintenanceAmount,
      parking2WAmount,
      totalAmount,
      paidAmount,
      status,
      issueDate: `${monthStr}-01`,
      dueDate: `${monthStr}-10`,
      notes: '',
      timestamp: Date.now(),
    });
  }

  if (newInvoices.length === 0) {
    return { newState: state, createdCount: 0 };
  }

  const combined = [...newInvoices, ...existingInvoices].sort(
    (a, b) => b.month.localeCompare(a.month) || a.flatNumber.localeCompare(b.flatNumber)
  );

  const newState: AppState = {
    ...state,
    invoices: combined,
    billingSettings: {
      ...settings,
      lastInvoiceSeq: globalSeq,
    },
  };
  saveData(newState);
  return { newState, createdCount: newInvoices.length };
};

export const updateInvoiceRecord = (
  state: AppState,
  invoiceId: string,
  updates: Partial<Pick<Invoice, 'maintenanceAmount' | 'parking2WAmount' | 'isRented' | 'ownerName' | 'notes' | 'paidAmount'>>
): AppState => {
  const existing = state.invoices || [];
  const nextInvoices = existing.map((inv) => {
    if (inv.id !== invoiceId) return inv;
    const maint = updates.maintenanceAmount !== undefined ? Number(updates.maintenanceAmount) : inv.maintenanceAmount;
    const park = updates.parking2WAmount !== undefined ? Number(updates.parking2WAmount) : inv.parking2WAmount;
    const paid = updates.paidAmount !== undefined ? Number(updates.paidAmount) : inv.paidAmount;
    const total = Math.max(0, maint + park);
    const status: Invoice['status'] =
      paid >= total ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID';
    return {
      ...inv,
      ...updates,
      maintenanceAmount: maint,
      parking2WAmount: park,
      totalAmount: total,
      paidAmount: paid,
      status,
    };
  });

  const newState: AppState = { ...state, invoices: nextInvoices };
  saveData(newState);
  return newState;
};

export interface InvoiceAllocationItem {
  invoiceId: string;
  amountAllocated: number;
}

export const applyReceiptAllocationsToInvoices = (
  invoices: Invoice[],
  allocations: InvoiceAllocationItem[]
): Invoice[] => {
  if (!allocations || allocations.length === 0) return invoices;
  const map = new Map<string, number>();
  allocations.forEach((a) => {
    map.set(a.invoiceId, (map.get(a.invoiceId) || 0) + (Number(a.amountAllocated) || 0));
  });

  return invoices.map((inv) => {
    const added = map.get(inv.id);
    if (!added) return inv;
    const nextPaid = Math.min(inv.totalAmount, Math.max(0, (Number(inv.paidAmount) || 0) + added));
    const nextStatus: Invoice['status'] =
      nextPaid >= inv.totalAmount ? 'PAID' : nextPaid > 0 ? 'PARTIAL' : 'UNPAID';
    return {
      ...inv,
      paidAmount: nextPaid,
      status: nextStatus,
    };
  });
};

export const processPayment = (
  state: AppState,
  flatId: string,
  ownerName: string,
  mobile: string,
  amount: number,
  paymentDate: string,
  paymentMode: 'CASH' | 'BANK',
  manualReceiptNo?: number,
  remarks?: string,
  extras?: {
    maintenanceAmount?: number;
    parkingAmount?: number;
    invoiceIds?: string;
    breakdownText?: string;
    invoiceAllocations?: InvoiceAllocationItem[];
  }
) => {
  const flat = state.flats.find((f) => f.id === flatId || f.flatNumber === flatId);
  const flatNumber = flat ? flat.flatNumber : flatId;
  
  const receiptNo = manualReceiptNo || (state.lastReceiptNo + 1);
  const newLastReceiptNo = Math.max(state.lastReceiptNo, receiptNo);
  
  const transaction: Transaction = {
    id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    receiptNo,
    date: paymentDate,
    timestamp: Date.now(),
    flatId,
    flatNumber,
    ownerName,
    amount,
    mobile,
    paymentMode,
    remarks,
    maintenanceAmount: extras?.maintenanceAmount,
    parkingAmount: extras?.parkingAmount,
    invoiceIds: extras?.invoiceIds,
    breakdownText: extras?.breakdownText,
  };

  const nextInvoices = extras?.invoiceAllocations && state.invoices
    ? applyReceiptAllocationsToInvoices(state.invoices, extras.invoiceAllocations)
    : state.invoices;

  const newState: AppState = {
    ...state,
    lastReceiptNo: newLastReceiptNo,
    transactions: [transaction, ...state.transactions],
    ...(nextInvoices ? { invoices: nextInvoices } : {}),
  };

  return { newState, transaction };
};

export const updateTransaction = (state: AppState, id: string, updates: Partial<Transaction>) => {
  const newState = { ...state, transactions: [...state.transactions] };
  const idx = newState.transactions.findIndex((t: any) => t.id === id);
  if (idx !== -1) {
    newState.transactions[idx] = { ...newState.transactions[idx], ...updates };
    saveData(newState);
  }
  return newState;
};

export const deleteTransaction = (state: AppState, id: string) => {
  const targetTx = state.transactions.find((t: any) => t.id === id);
  let nextInvoices = state.invoices;

  // If this deleted transaction was linked to 2027+ invoices, reverse its credit cleanly
  if (targetTx && targetTx.invoiceIds && Array.isArray(nextInvoices) && nextInvoices.length > 0) {
    const linkedTokens = targetTx.invoiceIds.split(',').map((s) => s.trim()).filter(Boolean);
    let remainingToReverse = Number(targetTx.amount) || 0;
    const targetFlat = state.flats.find((f) => f.id === targetTx.flatId || f.flatNumber === targetTx.flatNumber);

    nextInvoices = nextInvoices.map((inv) => {
      if (!linkedTokens.includes(inv.invoiceNo) && !linkedTokens.includes(inv.id)) return inv;
      if (remainingToReverse <= 0) return inv;

      // Recompute paidAmount for this invoice from remaining unlinked advance + other linked transactions
      const otherTxs = state.transactions.filter((t: any) => t.id !== id && (t.flatId === inv.flatId || t.flatNumber === inv.flatNumber));
      const baseCredit = targetFlat ? computeAdvanceCreditForMonth(targetFlat, inv.month, otherTxs) : 0;
      const otherLinked = otherTxs.filter((t: any) =>
        (t.invoiceIds || '').split(',').map((s: string) => s.trim()).includes(inv.invoiceNo)
      );

      if (otherLinked.length === 0) {
        const nextPaid = Math.min(inv.totalAmount, baseCredit);
        remainingToReverse = Math.max(0, remainingToReverse - Math.max(0, (inv.paidAmount || 0) - nextPaid));
        return {
          ...inv,
          paidAmount: nextPaid,
          status: nextPaid >= inv.totalAmount ? 'PAID' : nextPaid > 0 ? 'PARTIAL' : 'UNPAID',
        };
      }

      const deduct = Math.min(inv.paidAmount || 0, remainingToReverse);
      remainingToReverse -= deduct;
      const nextPaid = Math.max(0, (inv.paidAmount || 0) - deduct);
      return {
        ...inv,
        paidAmount: nextPaid,
        status: nextPaid >= inv.totalAmount ? 'PAID' : nextPaid > 0 ? 'PARTIAL' : 'UNPAID',
      };
    });
  }

  const newState: AppState = {
    ...state,
    transactions: state.transactions.filter((t: any) => t.id !== id),
    ...(nextInvoices ? { invoices: nextInvoices } : {}),
  };
  saveData(newState);
  return newState;
};

export const getNextReceiptNoForMonth = (state: AppState, dateString: string): number => {
  return state.lastReceiptNo + 1;
};

export const updateFlatSettings = (state: AppState, flatId: string, updates: any) => {
  const newFlats = [...state.flats];
  const idx = newFlats.findIndex((f) => f.id === flatId || f.flatNumber === flatId);
  if (idx !== -1) {
    const targetId = newFlats[idx].id;
    newFlats[idx] = { ...newFlats[idx], ...updates };
    let newState: AppState = { ...state, flats: newFlats };
    newState = {
      ...newState,
      invoices: syncInvoicesWithFlats(newState, new Set([targetId])),
    };
    saveData(newState);
    return newState;
  }
  return state;
};

export const bulkUpdateFlatsParking = (
  state: AppState,
  flatUpdatesMap: Map<string, Partial<Flat>>
): AppState => {
  if (flatUpdatesMap.size === 0) return state;
  const newFlats = state.flats.map((f) => {
    const upd = flatUpdatesMap.get(f.id);
    return upd ? { ...f, ...upd } : f;
  });
  let newState: AppState = { ...state, flats: newFlats };
  newState = {
    ...newState,
    invoices: syncInvoicesWithFlats(newState, new Set(flatUpdatesMap.keys())),
  };
  saveData(newState);
  return newState;
};

export const updateFlatStatus = (state: AppState, flatId: string, status: PaymentStatus) => {
  const newState = { ...state, flats: [...state.flats] };
  const idx = newState.flats.findIndex((f) => f.id === flatId || f.flatNumber === flatId);
  if (idx !== -1) {
    newState.flats[idx] = { ...newState.flats[idx], status };
    saveData(newState);
  }
  return newState;
};

export const uploadCurrentDataToCloud = async (state: AppState) => {
  await saveData(state);
  return state;
};

export const updateFlatsFromCSV = async (state: AppState, csv: string) => {
  const lines = csv.split('\n');
  const updatedFlats = [...state.flats];
  let updatedCount = 0;

  const headerLine = (lines[0] || '').trim().toLowerCase();
  const isFlatNumberFormat = headerLine.startsWith('flat');

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const values = line.split(',').map(v => v.trim());

    if (isFlatNumberFormat) {
      const [flatNumber, ownerName, mobile, email] = values;
      if (!flatNumber) continue;
      const index = updatedFlats.findIndex(f => f.flatNumber.trim().toLowerCase() === flatNumber.toLowerCase());
      if (index !== -1) {
        updatedFlats[index] = {
          ...updatedFlats[index],
          ownerName: ownerName || updatedFlats[index].ownerName,
          mobile: mobile !== undefined && mobile !== '' ? mobile : updatedFlats[index].mobile,
          email: email !== undefined && email !== '' ? email : updatedFlats[index].email,
        };
        updatedCount++;
      }
    } else {
      // id,flatNumber,ownerName,mobile,email,isRented,status,tenantName,tenantMobile,vehicle2W,vehicle4W
      const [id, flatNumber, ownerName, mobile, emailOrRented, ...rest] = values;
      const index = updatedFlats.findIndex(f => f.id === id);
      if (index !== -1) {
        const hasEmailCol = rest.length >= 6;
        const email = hasEmailCol ? emailOrRented : undefined;
        const isRentedStr = hasEmailCol ? rest[0] : emailOrRented;
        const statusStr = hasEmailCol ? rest[1] : rest[0];
        const tenantName = hasEmailCol ? rest[2] : rest[1];
        const tenantMobile = hasEmailCol ? rest[3] : rest[2];
        const vehicle2W = hasEmailCol ? rest[4] : rest[3];
        const vehicle4W = hasEmailCol ? rest[5] : rest[4];

        updatedFlats[index] = {
          ...updatedFlats[index],
          flatNumber: flatNumber || updatedFlats[index].flatNumber,
          ownerName: ownerName || updatedFlats[index].ownerName,
          mobile: mobile || updatedFlats[index].mobile,
          email: email !== undefined ? email : updatedFlats[index].email,
          isRented: isRentedStr === 'TRUE',
          status: (statusStr as PaymentStatus) || updatedFlats[index].status,
          tenantName: tenantName || updatedFlats[index].tenantName,
          tenantMobile: tenantMobile || updatedFlats[index].tenantMobile,
          vehicle2WCount: parseInt(vehicle2W) || 0,
          vehicle4WCount: parseInt(vehicle4W) || 0
        };
        updatedCount++;
      }
    }
  }
  
  const newState = { ...state, flats: updatedFlats };
  await saveData(newState);
  return { newState, updatedCount };
};
export const exportDataToExcel = (state: AppState) => { };
export const importDataFromExcel = async (file: File): Promise<AppState> => { return { flats: [], transactions: [], financialRecords: [], hallBookings: [], vendors: [], lastReceiptNo: 0 }; };
export const importTransactionsFromCSV = (state: AppState, csv: string) => { return { newState: state, count: 0, errors: [] }; };
export const isCloudEnabled = () => true;


export const updateTheme = (state: AppState, theme: 'LIGHT' | 'DARK') => {
  const newState = { ...state, theme };
  saveData(newState);
  return newState;
};

export const recoverLegacyData = () => { return null; };

export const updateFlatDetails = updateFlatSettings;

export const exportDataAsJSON = (state: AppState) => {
  const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(state, null, 2));
  const downloadAnchorNode = document.createElement('a');
  downloadAnchorNode.setAttribute("href", dataStr);
  downloadAnchorNode.setAttribute("download", `chb_backup_${new Date().toISOString().split('T')[0]}.json`);
  document.body.appendChild(downloadAnchorNode);
  downloadAnchorNode.click();
  downloadAnchorNode.remove();
};

export const importDataFromJSON = async (file: File): Promise<AppState> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const text = e.target?.result as string;
        const data = JSON.parse(text) as AppState;
        
        // Basic validation
        if (!data.flats || !data.transactions) {
          throw new Error("Invalid backup format");
        }
        
        // Save directly to backend
        await saveData(data);
        resolve(data);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsText(file);
  });
};
