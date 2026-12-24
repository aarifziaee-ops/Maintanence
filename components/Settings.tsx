import React, { useRef, useState, useEffect } from 'react';
import { AppState, UserProfile, UserRole } from '../types';
import {
  apiFetch,
  updateFlatsFromCSV,
  exportDataAsJSON,
  importDataFromJSON,
  importTransactionsFromCSV,
  createSystemSnapshot,
  restoreSystemSnapshot,
  getSnapshotTimestamp,
  importFinancialRecordsFromCSV,
  clearFinancialRecords,
  updateTheme,
  setLastReceiptNo,
  updateBillingSettings,
  getBillingSettings,
  changeMyPassword,
  fetchUsersList,
  createUserProfile,
  updateUserProfile,
  downloadRestorePoint,
} from '../services/storageService';
import {
  downloadSampleCsv,
  downloadTransactionSampleCsv,
  downloadFinanceSampleCsv,
  downloadOutstandingSampleCsv,
} from '../utils/helpers';
import {
  Upload,
  Download,
  FileText,
  CheckCircle,
  AlertTriangle,
  Database,
  Save,
  Receipt,
  RotateCcw,
  History,
  Wallet,
  Trash2,
  Lock,
  Moon,
  Sun,
  Bike,
  ShieldCheck,
  Users,
  UserPlus,
  KeyRound,
  Eye,
  EyeOff,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsProps {
  state: AppState | null;
  refreshState: (newState: AppState) => void;
  currentUser: UserProfile;
}

const ROLE_OPTIONS: { value: UserRole; label: string; hint: string }[] = [
  { value: 'ADMIN', label: 'Admin', hint: 'Full access, deletes, period lock, user profiles' },
  { value: 'MANAGER', label: 'Office Manager', hint: 'Collect & edit unlocked records (no deletes)' },
  { value: 'AUDITOR', label: 'Committee Auditor', hint: 'View-only dashboards, reports & activity logs' },
  { value: 'SECURITY', label: 'Gate Security', hint: 'Vehicle & sticker lookup only (no finance)' },
];

const Settings: React.FC<SettingsProps> = ({ state, refreshState, currentUser }) => {
  const isAdmin = currentUser.role === 'ADMIN';
  const fileInputRef = useRef<HTMLInputElement>(null);
  const outstandingFileInputRef = useRef<HTMLInputElement>(null);
  const dbInputRef = useRef<HTMLInputElement>(null);
  const txFileInputRef = useRef<HTMLInputElement>(null);
  const financeFileInputRef = useRef<HTMLInputElement>(null);

  const [status, setStatus] = useState<{ type: 'success' | 'error' | 'idle'; message: string }>({
    type: 'idle',
    message: '',
  });
  const [snapshotTime, setSnapshotTime] = useState<string | null>(null);
  const [startReceiptNo, setStartReceiptNo] = useState<string>('');
  const [localDark, setLocalDark] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false
  );

  // Change My Password state (All roles)
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [showPwdFields, setShowPwdFields] = useState(false);
  const [pwdSaving, setPwdSaving] = useState(false);

  // Financial Period Lock state (Admin only)
  const currentBilling = state ? getBillingSettings(state) : null;
  const [lockBeforeDateInput, setLockBeforeDateInput] = useState<string>(
    currentBilling?.lockBeforeDate || ''
  );

  // User Profiles Management state (Admin only)
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [showAddUser, setShowAddUser] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newDesignation, setNewDesignation] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('MANAGER');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [userSaving, setUserSaving] = useState(false);
  const [resetPwdUserId, setResetPwdUserId] = useState<string | null>(null);
  const [resetPwdValue, setResetPwdValue] = useState('');

  // Billing & 2-Wheeler Parking Settings State
  const [parking2WRateInput, setParking2WRateInput] = useState<string>(
    String(currentBilling?.parking2WRate ?? 100)
  );
  const [parking2WEffectiveInput, setParking2WEffectiveInput] = useState<string>(
    currentBilling?.parking2WEffectiveMonth || '2027-01'
  );
  const [invoiceStartInput, setInvoiceStartInput] = useState<string>(
    currentBilling?.invoiceStartMonth || '2027-01'
  );

  useEffect(() => {
    if (!state) return;
    const b = getBillingSettings(state);
    setParking2WRateInput(String(b.parking2WRate ?? 100));
    setParking2WEffectiveInput(b.parking2WEffectiveMonth || '2027-01');
    setInvoiceStartInput(b.invoiceStartMonth || '2027-01');
    setLockBeforeDateInput(b.lockBeforeDate || '');
    setLocalDark(state.theme === 'DARK');
  }, [state?.billingSettings, state?.theme]);

  useEffect(() => {
    const ts = getSnapshotTimestamp();
    if (ts) {
      setSnapshotTime(new Date(ts).toLocaleString());
    }
  }, []);

  const loadUsers = async () => {
    if (!isAdmin) return;
    setUsersLoading(true);
    try {
      const list = await fetchUsersList();
      setUsers(list);
    } catch (err: any) {
      setStatus({ type: 'error', message: err?.message || 'Unable to load user profiles.' });
    } finally {
      setUsersLoading(false);
    }
  };

  useEffect(() => {
    if (isAdmin) {
      loadUsers();
    }
  }, [isAdmin]);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPwd.length < 6) {
      setStatus({ type: 'error', message: 'New password must be at least 6 characters.' });
      return;
    }
    if (newPwd !== confirmPwd) {
      setStatus({ type: 'error', message: 'New password and confirmation do not match.' });
      return;
    }
    setPwdSaving(true);
    try {
      await changeMyPassword(currentPwd, newPwd);
      setCurrentPwd('');
      setNewPwd('');
      setConfirmPwd('');
      setStatus({ type: 'success', message: 'Password updated successfully.' });
    } catch (err: any) {
      setStatus({ type: 'error', message: err?.message || 'Failed to update password.' });
    } finally {
      setPwdSaving(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newUserPassword.length < 6) {
      setStatus({ type: 'error', message: 'Initial password must be at least 6 characters.' });
      return;
    }
    setUserSaving(true);
    try {
      const created = await createUserProfile({
        username: newUsername.trim(),
        fullName: newFullName.trim(),
        designation: newDesignation.trim(),
        role: newUserRole,
        password: newUserPassword,
      });
      setUsers((prev) => [...prev, created]);
      setNewUsername('');
      setNewFullName('');
      setNewDesignation('');
      setNewUserRole('MANAGER');
      setNewUserPassword('');
      setShowAddUser(false);
      setStatus({
        type: 'success',
        message: `Created ${created.role} profile for ${created.fullName} (@${created.username}).`,
      });
    } catch (err: any) {
      setStatus({ type: 'error', message: err?.message || 'Failed to create user.' });
    } finally {
      setUserSaving(false);
    }
  };

  const handleUpdateUser = async (
    id: string,
    updates: { role?: UserRole; isActive?: boolean; password?: string }
  ) => {
    try {
      const updated = await updateUserProfile(id, updates);
      setUsers((prev) => prev.map((u) => (u.id === id ? updated : u)));
      setResetPwdUserId(null);
      setResetPwdValue('');
      setStatus({
        type: 'success',
        message: updates.password
          ? `Password reset for @${updated.username}.`
          : `Updated profile for @${updated.username}.`,
      });
    } catch (err: any) {
      setStatus({ type: 'error', message: err?.message || 'Failed to update user.' });
    }
  };

  const handleSavePeriodLock = () => {
    if (!state || !isAdmin) return;
    const cleanDate = lockBeforeDateInput.trim();
    if (cleanDate && !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
      setStatus({ type: 'error', message: 'Period Lock date must be in YYYY-MM-DD format.' });
      return;
    }
    const newState = updateBillingSettings(state, { lockBeforeDate: cleanDate });
    refreshState(newState);
    setStatus({
      type: 'success',
      message: cleanDate
        ? `Financial Period Locked on or before ${cleanDate} for Managers.`
        : 'Financial Period Lock cleared.',
    });
  };

  const handleOutstandingCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!state || !isAdmin) return;
    const file = e.target.files?.[0];
    if (!file) return;

    setStatus({ type: 'idle', message: 'Processing...' });
    const reader = new FileReader();
    reader.onload = async (event) => {
      const text = event.target?.result as string;
      if (text) {
        try {
          const lines = text.split('\n');
          const headers = lines[0].split(',');
          const outstandingData = [];

          const parseMonthHeader = (header: string): string => {
            const parts = header.trim().split('-');
            if (parts.length !== 2) return header;
            const monthAbbr = parts[0].toLowerCase();
            const shortYear = parts[1];

            const MONTHS_MAP: Record<string, string> = {
              jan: '01',
              feb: '02',
              mar: '03',
              apr: '04',
              may: '05',
              jun: '06',
              jul: '07',
              aug: '08',
              sep: '09',
              oct: '10',
              nov: '11',
              dec: '12',
            };

            const monthNum = MONTHS_MAP[monthAbbr];
            if (!monthNum) return header;

            const fullYear = `20${shortYear}`;
            return `${fullYear}-${monthNum}`;
          };

          for (let i = 1; i < lines.length; i++) {
            const row = lines[i].trim();
            if (!row) continue;
            const values = row.split(',');
            const flatNum = values[0]?.trim();
            if (!flatNum) continue;

            const flat = state.flats.find((f) => f.flatNumber.trim() === flatNum);
            if (!flat) {
              console.warn(`Flat not found: ${flatNum}`);
              continue;
            }
            const flatId = flat.id;

            for (let j = 1; j < headers.length - 1; j++) {
              const monthHeader = headers[j];
              const amountStr = values[j];
              if (!amountStr || amountStr === '-' || amountStr === '') continue;
              const amount = parseFloat(amountStr);
              if (isNaN(amount)) continue;

              const formattedMonth = parseMonthHeader(monthHeader);
              outstandingData.push({ flatId, month: formattedMonth, amount });
            }
          }

          await apiFetch('/api/clear-outstanding', { method: 'POST' });
          const res = await apiFetch('/api/outstanding-balances', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ balances: outstandingData }),
          });

          if (!res.ok) throw new Error('Failed to save data');

          const syncRes = await apiFetch('/api/state');
          if (syncRes.ok) {
            const syncedData = await syncRes.json();
            refreshState(syncedData);
          }

          setStatus({ type: 'success', message: `Imported ${outstandingData.length} records!` });
          if (outstandingFileInputRef.current) outstandingFileInputRef.current.value = '';
        } catch (error) {
          setStatus({ type: 'error', message: 'Failed to process CSV.' });
        }
      }
    };
    reader.readAsText(file);
  };

  const handleSaveBillingSettings = () => {
    if (!state || !isAdmin) return;
    const parsedRate = Number(parking2WRateInput);
    if (isNaN(parsedRate) || parsedRate < 0) {
      setStatus({ type: 'error', message: 'Please enter a valid 2-wheeler parking monthly rate.' });
      return;
    }
    const eff = parking2WEffectiveInput.trim() || '2027-01';
    const invStart = invoiceStartInput.trim() || '2027-01';
    if (!/^\d{4}-\d{2}$/.test(eff) || !/^\d{4}-\d{2}$/.test(invStart)) {
      setStatus({
        type: 'error',
        message: 'Effective month and invoice start month must be in YYYY-MM format (e.g. 2027-01).',
      });
      return;
    }
    const newState = updateBillingSettings(state, {
      parking2WRate: parsedRate,
      parking2WEffectiveMonth: eff,
      invoiceStartMonth: invStart,
    });
    refreshState(newState);
    setStatus({
      type: 'success',
      message: `Saved! 2W Parking Rate: Rs. ${parsedRate}/mo from ${eff}, Monthly Invoices starting ${invStart}.`,
    });
  };

  const handleUpdateStartReceiptNo = () => {
    if (!state || !isAdmin) return;
    const val = parseInt(startReceiptNo);
    if (!isNaN(val) && val >= 0) {
      const newState = setLastReceiptNo(state, val - 1);
      refreshState(newState);
      setStartReceiptNo('');
      setStatus({ type: 'success', message: `Next receipt number set to ${val}.` });
    } else {
      setStatus({ type: 'error', message: 'Please enter a valid positive number.' });
    }
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!state || !isAdmin) return;
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const text = event.target?.result as string;
      if (text) {
        try {
          const { newState, updatedCount } = await updateFlatsFromCSV(state, text);
          refreshState(newState);
          setStatus({
            type: 'success',
            message: `Successfully updated details for ${updatedCount} flats!`,
          });
          if (fileInputRef.current) fileInputRef.current.value = '';
        } catch (error) {
          setStatus({ type: 'error', message: 'Failed to process CSV.' });
        }
      }
    };
    reader.readAsText(file);
  };

  const handleTxCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!state || !isAdmin) return;
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const text = event.target?.result as string;
      if (text) {
        try {
          const { newState, count, errors } = importTransactionsFromCSV(state, text);
          refreshState(newState);

          let msg = `Successfully imported ${count} transactions.`;
          if (errors.length > 0) {
            msg += ` ${errors.length} rows failed. Check console.`;
            console.warn('Import Errors:', errors);
          }

          if (count > 0) {
            setStatus({ type: 'success', message: msg });
          } else if (errors.length > 0) {
            setStatus({
              type: 'error',
              message: 'Failed to import any transactions. Check file format.',
            });
          } else {
            setStatus({ type: 'idle', message: '' });
          }

          if (txFileInputRef.current) txFileInputRef.current.value = '';
        } catch (error) {
          setStatus({ type: 'error', message: 'Failed to process CSV.' });
        }
      }
    };
    reader.readAsText(file);
  };

  const handleFinanceCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!state || !isAdmin) return;
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const text = event.target?.result as string;
      if (text) {
        try {
          const { newState, count, errors } = importFinancialRecordsFromCSV(state, text);
          refreshState(newState);

          let msg = `Successfully imported ${count} financial records.`;
          if (errors.length > 0) {
            console.warn('Import Errors:', errors);
            msg += ` (Some rows failed)`;
          }

          if (count > 0) {
            setStatus({ type: 'success', message: msg });
          } else {
            setStatus({ type: 'error', message: 'Failed to import records. Check format.' });
          }

          if (financeFileInputRef.current) financeFileInputRef.current.value = '';
        } catch (error) {
          setStatus({ type: 'error', message: 'Failed to process CSV.' });
        }
      }
    };
    reader.readAsText(file);
  };

  const handleExportDB = () => {
    if (!state) return;
    try {
      exportDataAsJSON(state);
      setStatus({ type: 'success', message: 'Database backup created successfully.' });
    } catch (e) {
      setStatus({ type: 'error', message: 'Failed to export database.' });
    }
  };

  const handleImportDB = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!isAdmin) return;
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const newState = await importDataFromJSON(file);
      refreshState(newState);
      setStatus({ type: 'success', message: 'Database restored successfully.' });
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Unknown error occurred during import.';
      setStatus({ type: 'error', message: msg });
    }
    if (dbInputRef.current) dbInputRef.current.value = '';
  };

  const handleClearFinance = () => {
    if (!state || !isAdmin) return;
    if (
      window.confirm(
        'Are you sure you want to DELETE ALL FINANCE RECORDS?\n\nThis will clear the Accounts data (Income/Expense).'
      )
    ) {
      const newState = clearFinancialRecords(state);
      refreshState(newState);
      setStatus({ type: 'success', message: 'All finance records cleared.' });
    }
  };

  const handleCreateSnapshot = () => {
    if (!state || !isAdmin) return;
    createSystemSnapshot(state);
    const ts = getSnapshotTimestamp();
    if (ts) setSnapshotTime(new Date(ts).toLocaleString());
    setStatus({ type: 'success', message: 'System Restore Point created successfully.' });
  };

  const handleRestoreSnapshot = () => {
    if (!isAdmin) return;
    const ts = getSnapshotTimestamp();
    if (!ts) {
      setStatus({ type: 'error', message: 'No restore point found.' });
      return;
    }

    const timeStr = new Date(ts).toLocaleString();
    if (
      window.confirm(
        `Are you sure you want to restore the system to the state from: ${timeStr}?\n\nCurrent data will be overwritten.`
      )
    ) {
      const newState = restoreSystemSnapshot();
      if (newState) {
        refreshState(newState);
        setStatus({ type: 'success', message: `System restored to ${timeStr}.` });
      } else {
        setStatus({ type: 'error', message: 'Failed to load restore point.' });
      }
    }
  };

  const handleDownloadServerBackup = async () => {
    try {
      await downloadRestorePoint();
      setStatus({ type: 'success', message: 'Pre-2027 restore point downloaded.' });
    } catch (err: any) {
      setStatus({ type: 'error', message: err?.message || 'Failed to download backup.' });
    }
  };

  const toggleTheme = (theme: 'LIGHT' | 'DARK') => {
    setLocalDark(theme === 'DARK');
    if (theme === 'DARK') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    if (state && (currentUser.role === 'ADMIN' || currentUser.role === 'MANAGER')) {
      const newState = updateTheme(state, theme);
      refreshState(newState);
    }
  };

  const isDarkTheme = state ? state.theme === 'DARK' : localDark;

  return (
    <div className="p-4 space-y-8 pb-24 bg-slate-50 dark:bg-slate-950 min-h-screen">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-slate-800 dark:text-white">
          {isAdmin ? 'Settings & User Administration' : 'Account & Preferences'}
        </h2>
        <span className="px-2.5 py-1 rounded-lg text-[11px] font-black uppercase bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
          {currentUser.role}
        </span>
      </div>

      {/* STATUS MESSAGE */}
      {status.type !== 'idle' && (
        <div
          className={`p-4 rounded-xl flex items-start animate-fade-in ${
            status.type === 'success'
              ? 'bg-green-50 text-green-800 dark:bg-green-900/30 dark:text-green-300'
              : 'bg-red-50 text-red-800 dark:bg-red-900/30 dark:text-red-300'
          }`}
        >
          {status.type === 'success' ? (
            <CheckCircle size={20} className="mt-0.5 mr-2 shrink-0" />
          ) : (
            <AlertTriangle size={20} className="mt-0.5 mr-2 shrink-0" />
          )}
          <p className="text-sm font-medium">{status.message}</p>
        </div>
      )}

      {/* MY ACCOUNT & CHANGE PASSWORD (ALL ROLES) */}
      <section>
        <h3 className="text-sm font-bold text-slate-500 dark:text-slate-400 uppercase mb-3 flex items-center">
          <KeyRound size={16} className="mr-2" />
          My Account &amp; Password
        </h3>
        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <p className="text-base font-black text-slate-900 dark:text-white">{currentUser.fullName}</p>
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                User ID: <span className="font-mono text-slate-700 dark:text-slate-200">@{currentUser.username}</span>
                {currentUser.designation ? ` • ${currentUser.designation}` : ''}
              </p>
            </div>
            <span className="px-3 py-1 rounded-lg bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 text-xs font-black uppercase">
              {currentUser.role}
            </span>
          </div>

          <form onSubmit={handleChangePassword} className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase text-slate-600 dark:text-slate-300">Change My Password</p>
              <button
                type="button"
                onClick={() => setShowPwdFields((p) => !p)}
                className="text-xs font-bold text-blue-600 dark:text-blue-400 flex items-center gap-1"
              >
                {showPwdFields ? <EyeOff size={14} /> : <Eye size={14} />}
                <span>{showPwdFields ? 'Hide' : 'Show'}</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type={showPwdFields ? 'text' : 'password'}
                required
                value={currentPwd}
                onChange={(e) => setCurrentPwd(e.target.value)}
                placeholder="Current password"
                className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type={showPwdFields ? 'text' : 'password'}
                required
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
                placeholder="New password (min 6 chars)"
                className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type={showPwdFields ? 'text' : 'password'}
                required
                value={confirmPwd}
                onChange={(e) => setConfirmPwd(e.target.value)}
                placeholder="Confirm new password"
                className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <button
              type="submit"
              disabled={pwdSaving}
              className="px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-amber-500 hover:bg-slate-800 dark:hover:bg-amber-400 text-white dark:text-slate-950 font-bold text-xs uppercase tracking-wider transition-colors disabled:opacity-50"
            >
              {pwdSaving ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        </div>
      </section>

      {/* THEME SELECTOR */}
      <section>
        <h3 className="text-sm font-bold text-slate-500 dark:text-slate-400 uppercase mb-3 flex items-center">
          Appearance
        </h3>
        <div className="bg-white dark:bg-slate-900 p-2 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex">
          <button
            onClick={() => toggleTheme('LIGHT')}
            className={`flex-1 flex items-center justify-center space-x-2 py-3 rounded-lg text-sm font-bold transition-all ${
              !isDarkTheme
                ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Sun size={18} />
            <span>Light</span>
          </button>
          <button
            onClick={() => toggleTheme('DARK')}
            className={`flex-1 flex items-center justify-center space-x-2 py-3 rounded-lg text-sm font-bold transition-all ${
              isDarkTheme
                ? 'bg-slate-800 text-white shadow-sm'
                : 'text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Moon size={18} />
            <span>Dark Black</span>
          </button>
        </div>
      </section>

      {/* APP INSTALLATION */}
      <PWAInstallButton variant="card" />

      {/* ADMIN SECTION: USER PROFILES & PERMISSIONS */}
      {isAdmin && (
        <section>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-500 dark:text-slate-400 uppercase flex items-center">
              <Users size={16} className="mr-2" />
              User Profiles &amp; Access Control
            </h3>
            <button
              type="button"
              onClick={() => setShowAddUser((prev) => !prev)}
              className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-sm transition-colors"
            >
              <UserPlus size={14} />
              <span>{showAddUser ? 'Cancel' : 'Add User'}</span>
            </button>
          </div>

          <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            {showAddUser && (
              <form
                onSubmit={handleCreateUser}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3"
              >
                <p className="text-xs font-black uppercase text-slate-700 dark:text-slate-200">
                  Create New User Profile
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      User ID (Login) *
                    </label>
                    <input
                      type="text"
                      required
                      value={newUsername}
                      onChange={(e) => setNewUsername(e.target.value)}
                      placeholder="e.g. clerk1 or security1"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={newFullName}
                      onChange={(e) => setNewFullName(e.target.value)}
                      placeholder="e.g. Ramesh Sharma"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Designation
                    </label>
                    <input
                      type="text"
                      value={newDesignation}
                      onChange={(e) => setNewDesignation(e.target.value)}
                      placeholder="e.g. Society Clerk / Gate Guard"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Role Permission *
                    </label>
                    <select
                      value={newUserRole}
                      onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white"
                    >
                      {ROLE_OPTIONS.map((r) => (
                        <option key={r.value} value={r.value}>
                          {r.label} — {r.hint}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Initial Password (min 6 chars) *
                  </label>
                  <input
                    type="text"
                    required
                    value={newUserPassword}
                    onChange={(e) => setNewUserPassword(e.target.value)}
                    placeholder="Enter temporary password"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={userSaving}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-black uppercase disabled:opacity-50"
                >
                  {userSaving ? 'Creating...' : 'Create User Profile'}
                </button>
              </form>
            )}

            {usersLoading ? (
              <p className="text-xs text-slate-400">Loading users...</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {users.map((u) => {
                  const isSelf = u.id === currentUser.id;
                  return (
                    <div key={u.id} className="py-3 first:pt-0 last:pb-0 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-sm text-slate-900 dark:text-white">
                              {u.fullName}
                            </span>
                            <span className="font-mono text-xs text-slate-500">@{u.username}</span>
                            {isSelf && (
                              <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300">
                                YOU
                              </span>
                            )}
                            {!u.isActive && (
                              <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300">
                                DISABLED
                              </span>
                            )}
                          </div>
                          {u.designation && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {u.designation}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            disabled={isSelf}
                            value={u.role}
                            onChange={(e) => handleUpdateUser(u.id, { role: e.target.value as UserRole })}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-white disabled:opacity-60"
                          >
                            {ROLE_OPTIONS.map((r) => (
                              <option key={r.value} value={r.value}>
                                {r.label}
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            onClick={() => {
                              setResetPwdUserId(resetPwdUserId === u.id ? null : u.id);
                              setResetPwdValue('');
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200"
                          >
                            Reset Password
                          </button>

                          {!isSelf && (
                            <button
                              type="button"
                              onClick={() => handleUpdateUser(u.id, { isActive: !u.isActive })}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold ${
                                u.isActive
                                  ? 'bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 hover:bg-red-100'
                                  : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100'
                              }`}
                            >
                              {u.isActive ? 'Disable' : 'Activate'}
                            </button>
                          )}
                        </div>
                      </div>

                      {resetPwdUserId === u.id && (
                        <div className="flex items-center gap-2 pt-1">
                          <input
                            type="text"
                            value={resetPwdValue}
                            onChange={(e) => setResetPwdValue(e.target.value)}
                            placeholder="New password (min 6 chars)"
                            className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            onClick={() => handleUpdateUser(u.id, { password: resetPwdValue })}
                            disabled={resetPwdValue.length < 6}
                            className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold disabled:opacity-50"
                          >
                            Save
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* ADMIN SECTION: FINANCIAL PERIOD LOCK */}
      {isAdmin && state && (
        <section>
          <h3 className="text-sm font-bold text-slate-500 dark:text-slate-400 uppercase mb-3 flex items-center">
            <Lock size={16} className="mr-2" />
            Financial Period Lock
          </h3>
          <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Freeze historical records up to and including the selected date. Non-Admin staff (Managers) cannot create, modify, or delete receipts, accounts, invoices, or bookings on or before this date.
            </p>
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[180px]">
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
                  Lock All Records On / Before Date
                </label>
                <input
                  type="date"
                  value={lockBeforeDateInput}
                  onChange={(e) => setLockBeforeDateInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <button
                type="button"
                onClick={handleSavePeriodLock}
                className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase rounded-xl shadow-sm transition-colors"
              >
                Save Period Lock
              </button>
              {lockBeforeDateInput && (
                <button
                  type="button"
                  onClick={() => {
                    setLockBeforeDateInput('');
                    if (state) {
                      const newState = updateBillingSettings(state, { lockBeforeDate: '' });
                      refreshState(newState);
                      setStatus({ type: 'success', message: 'Financial Period Lock cleared.' });
                    }
                  }}
                  className="px-4 py-2.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold text-xs rounded-xl"
                >
                  Clear Lock
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ADMIN SECTION: 2-WHEELER PARKING & INVOICE SETTINGS */}
      {isAdmin && state && (
        <section>
          <h3 className="text-sm font-bold text-slate-500 dark:text-slate-400 uppercase mb-3 flex items-center">
            <Bike size={16} className="mr-2" />
            2-Wheeler Parking &amp; Monthly Invoicing
          </h3>
          <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Pre-2027 records remain untouched. Two-wheeler parking fee applies only to flats with an active 2W sticker from the effective month onward. Four-wheeler parking is data-only (Rs. 0).
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
                  2W Parking Rate (Rs./mo)
                </label>
                <input
                  type="number"
                  min={0}
                  value={parking2WRateInput}
                  onChange={(e) => setParking2WRateInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
                  Parking Effective Month
                </label>
                <input
                  type="month"
                  value={parking2WEffectiveInput}
                  onChange={(e) => setParking2WEffectiveInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
                  Invoices Start Month
                </label>
                <input
                  type="month"
                  value={invoiceStartInput}
                  onChange={(e) => setInvoiceStartInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <button
              onClick={handleSaveBillingSettings}
              className="w-full sm:w-auto px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm rounded-xl flex items-center justify-center space-x-2 transition-colors shadow-sm"
            >
              <Save size={16} />
              <span>Save Parking &amp; Invoice Settings</span>
            </button>
          </div>
        </section>
      )}

      {/* ADMIN SECTION: SYSTEM RESTORE POINT */}
      {isAdmin && state && (
        <section>
          <h3 className="text-sm font-bold text-slate-500 dark:text-slate-400 uppercase mb-3 flex items-center">
            <History size={16} className="mr-2" />
            System Restore Point
          </h3>
          <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex justify-between items-center">
              <div>
                <p className="text-sm text-slate-600 dark:text-slate-300">Save current state safely.</p>
                {snapshotTime ? (
                  <p className="text-xs text-green-600 dark:text-green-400 font-medium mt-1">
                    Last Saved: {snapshotTime}
                  </p>
                ) : (
                  <p className="text-xs text-slate-400 mt-1 italic">No local restore point saved.</p>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={handleCreateSnapshot}
                className="flex items-center justify-center space-x-2 bg-slate-800 dark:bg-black text-white py-3 rounded-lg font-bold text-sm hover:bg-slate-900"
              >
                <Save size={16} />
                <span>Create Point</span>
              </button>
              <button
                onClick={handleRestoreSnapshot}
                disabled={!snapshotTime}
                className="flex items-center justify-center space-x-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 py-3 rounded-lg font-bold text-sm hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <RotateCcw size={16} />
                <span>Restore Point</span>
              </button>
            </div>
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start space-x-2">
                <ShieldCheck size={18} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    Pre-2027 Working State Restore Point
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Saved on server before parking &amp; invoicing implementation. Re-import via &ldquo;Restore DB&rdquo; anytime.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDownloadServerBackup}
                className="inline-flex items-center justify-center space-x-1.5 px-3.5 py-2 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs font-bold hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors shrink-0"
              >
                <Download size={14} />
                <span>Download Pre-2027 Backup</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* ADMIN SECTION: DATABASE MANAGEMENT (JSON) */}
      {isAdmin && state && (
        <section>
          <h3 className="text-sm font-bold text-slate-500 dark:text-slate-400 uppercase mb-3 flex items-center">
            <Database size={16} className="mr-2" />
            Database Backup &amp; Restore
          </h3>
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden mb-6">
            <div className="p-5 border-b border-slate-100 dark:border-slate-800">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Use this to backup your entire system. <br />
                <span className="text-xs text-slate-400 italic">
                  Note: You can only restore &ldquo;yesterday&apos;s&rdquo; data if you have an exported file from yesterday.
                </span>
              </p>
            </div>

            <div className="grid grid-cols-2 divide-x divide-slate-100 dark:divide-slate-800">
              <button
                onClick={handleExportDB}
                className="p-4 flex flex-col items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors active:bg-slate-100 dark:active:bg-slate-700"
              >
                <div className="bg-green-100 text-green-600 dark:bg-green-900 dark:text-green-300 p-3 rounded-full mb-2">
                  <Save size={24} />
                </div>
                <span className="font-bold text-slate-700 dark:text-slate-200">Backup DB</span>
                <span className="text-xs text-slate-400 mt-1">Export as JSON</span>
              </button>

              <div className="relative p-4 flex flex-col items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors active:bg-slate-100 dark:active:bg-slate-700 cursor-pointer">
                <input
                  ref={dbInputRef}
                  type="file"
                  accept=".json"
                  onChange={handleImportDB}
                  onClick={(e) => {
                    (e.target as HTMLInputElement).value = '';
                  }}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                />
                <div className="bg-blue-100 text-blue-600 dark:bg-blue-900 dark:text-blue-300 p-3 rounded-full mb-2">
                  <Upload size={24} />
                </div>
                <span className="font-bold text-slate-700 dark:text-slate-200">Restore DB</span>
                <span className="text-xs text-slate-400 mt-1">Import from JSON</span>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ADMIN SECTION: ACCOUNTS IMPORT */}
      {isAdmin && state && (
        <section>
          <h3 className="text-sm font-bold text-slate-500 dark:text-slate-400 uppercase mb-3 flex items-center">
            <Wallet size={16} className="mr-2" />
            Import Accounts Data (CSV)
          </h3>

          <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm mb-6">
            <p className="text-sm text-slate-500 mb-4 leading-relaxed">
              Bulk upload income and expenses for the Finance module.
              <br />
              <span className="text-xs italic">Supports columns: Date, Category, Description, Income, Expenses</span>
            </p>

            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={downloadFinanceSampleCsv}
                  className="flex items-center justify-center space-x-2 w-full py-3 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-600 dark:text-slate-300 font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-xs"
                >
                  <Download size={14} />
                  <span>Template</span>
                </button>
                <button
                  onClick={handleClearFinance}
                  className="flex items-center justify-center space-x-2 w-full py-3 border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-900/20 rounded-xl text-red-600 dark:text-red-400 font-medium hover:bg-red-100 dark:hover:bg-red-900/40 transition-colors text-xs"
                >
                  <Trash2 size={14} />
                  <span>Clear Data</span>
                </button>
              </div>

              <div className="relative">
                <input
                  ref={financeFileInputRef}
                  type="file"
                  accept=".csv"
                  onChange={handleFinanceCsvUpload}
                  className="hidden"
                  id="finance-csv-upload"
                />
                <label
                  htmlFor="finance-csv-upload"
                  className="flex items-center justify-center space-x-2 w-full py-3 bg-indigo-600 text-white rounded-xl font-medium cursor-pointer hover:bg-indigo-700 transition-colors shadow-lg shadow-indigo-200 dark:shadow-none"
                >
                  <Upload size={18} />
                  <span>Upload Accounts CSV</span>
                </label>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ADMIN SECTION: OUTSTANDING IMPORT */}
      {isAdmin && state && (
        <section>
          <h3 className="text-sm font-bold text-slate-500 dark:text-slate-400 uppercase mb-3 flex items-center">
            <Database size={16} className="mr-2" />
            Import Outstanding Data (CSV)
          </h3>

          <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm mb-6">
            <p className="text-sm text-slate-500 mb-4 leading-relaxed">
              Bulk upload month-wise outstanding maintenance balances.
            </p>

            <div className="space-y-3">
              <button
                onClick={downloadOutstandingSampleCsv}
                className="flex items-center justify-center space-x-2 w-full py-3 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-600 dark:text-slate-300 font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-sm"
              >
                <Download size={16} />
                <span>Download CSV Template</span>
              </button>

              <div className="relative">
                <input
                  ref={outstandingFileInputRef}
                  type="file"
                  accept=".csv"
                  onChange={handleOutstandingCsvUpload}
                  className="hidden"
                  id="outstanding-csv-upload"
                />
                <label
                  htmlFor="outstanding-csv-upload"
                  className="flex items-center justify-center space-x-2 w-full py-3 bg-emerald-600 text-white rounded-xl font-medium cursor-pointer hover:bg-emerald-700 transition-colors shadow-lg shadow-emerald-200 dark:shadow-none"
                >
                  <Upload size={18} />
                  <span>Upload Outstanding CSV</span>
                </label>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ADMIN SECTION: BULK IMPORT TRANSACTIONS */}
      {isAdmin && state && (
        <section>
          <h3 className="text-sm font-bold text-slate-500 dark:text-slate-400 uppercase mb-3 flex items-center">
            <Receipt size={16} className="mr-2" />
            Import Transactions (CSV)
          </h3>

          <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm mb-6">
            <p className="text-sm text-slate-500 mb-4 leading-relaxed">
              Bulk upload historical payments. Flats listed in the CSV will be marked as PAID.
            </p>

            <div className="space-y-3">
              <button
                onClick={downloadTransactionSampleCsv}
                className="flex items-center justify-center space-x-2 w-full py-3 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-600 dark:text-slate-300 font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-sm"
              >
                <Download size={16} />
                <span>Download CSV Template</span>
              </button>

              <div className="relative">
                <input
                  ref={txFileInputRef}
                  type="file"
                  accept=".csv"
                  onChange={handleTxCsvUpload}
                  className="hidden"
                  id="tx-csv-upload"
                />
                <label
                  htmlFor="tx-csv-upload"
                  className="flex items-center justify-center space-x-2 w-full py-3 bg-blue-600 text-white rounded-xl font-medium cursor-pointer hover:bg-blue-700 transition-colors shadow-lg shadow-blue-200 dark:shadow-none"
                >
                  <Upload size={18} />
                  <span>Upload Transactions</span>
                </label>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ADMIN SECTION: BULK UPDATE DETAILS */}
      {isAdmin && state && (
        <section>
          <h3 className="text-sm font-bold text-slate-500 dark:text-slate-400 uppercase mb-3 flex items-center">
            <FileText size={16} className="mr-2" />
            Bulk Update Details (CSV)
          </h3>

          <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm mb-6">
            <p className="text-sm text-slate-500 mb-4 leading-relaxed">
              Update owner names, mobile numbers, and email IDs only. Does not affect payment status.
            </p>

            <div className="space-y-3">
              <button
                onClick={downloadSampleCsv}
                className="flex items-center justify-center space-x-2 w-full py-3 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-600 dark:text-slate-300 font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-sm"
              >
                <Download size={16} />
                <span>Download CSV Template</span>
              </button>

              <div className="relative">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv"
                  onChange={handleCsvUpload}
                  className="hidden"
                  id="csv-upload"
                />
                <label
                  htmlFor="csv-upload"
                  className="flex items-center justify-center space-x-2 w-full py-3 bg-slate-800 dark:bg-black text-white rounded-xl font-medium cursor-pointer hover:bg-slate-900 transition-colors shadow-lg shadow-slate-200 dark:shadow-none"
                >
                  <Upload size={18} />
                  <span>Upload CSV Update</span>
                </label>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ADMIN SECTION: AUTO RECEIPT NUMBER CONTROL */}
      {isAdmin && state && (
        <section>
          <h3 className="text-sm font-bold text-slate-500 dark:text-slate-400 uppercase mb-3 flex items-center">
            <Receipt size={16} className="mr-2" />
            Auto Receipt Number Control
          </h3>

          <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm mb-6">
            <p className="text-sm text-slate-500 mb-4 leading-relaxed">
              Set the starting receipt number for the next automatic generation.
            </p>

            <div className="flex space-x-3">
              <input
                type="number"
                value={startReceiptNo}
                onChange={(e) => setStartReceiptNo(e.target.value)}
                className="flex-1 px-4 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-blue-500"
                placeholder="e.g. 1000"
              />
              <button
                onClick={handleUpdateStartReceiptNo}
                className="px-6 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl shadow-lg shadow-blue-200 dark:shadow-none transition-colors"
              >
                Set
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};

export default Settings;
