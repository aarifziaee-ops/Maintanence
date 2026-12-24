import React, { useState, useEffect, useCallback } from 'react';
import Layout from './components/Layout';
import Dashboard from './components/Dashboard';
import PaymentForm from './components/PaymentForm';
import Reports from './components/Reports';
import Settings from './components/Settings';
import FinanceDashboard from './components/FinanceDashboard';
import FinanceForm from './components/FinanceForm';
import FlatMaster from './components/FlatMaster';
import HallBooking from './components/HallBooking';
import VendorMaster from './components/VendorMaster';
import LoginScreen from './components/LoginScreen';
import SecurityParkingView from './components/SecurityParkingView';
import { AppState, ViewState, Transaction, FinancialRecord, UserProfile } from './types';
import {
  syncFromCloud,
  fetchCurrentUser,
  fetchAuthStatus,
  logoutUser,
  clearLocalCaches,
} from './services/storageService';
import { STORAGE_KEY } from './constants';
import { OfflineIndicator } from './components/OfflineIndicator';
import { AlertTriangle, X } from 'lucide-react';

const App: React.FC = () => {
  const [view, setView] = useState<ViewState>('DASHBOARD');
  const [state, setState] = useState<AppState | null>(null);
  const [syncStatus, setSyncStatus] = useState<'IDLE' | 'SYNCING' | 'SYNCED' | 'ERROR'>('IDLE');
  const [loadError, setLoadError] = useState<string | null>(null);

  // Auth State
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [authChecked, setAuthChecked] = useState<boolean>(false);
  const [hasUsers, setHasUsers] = useState<boolean>(true);
  const [permissionAlert, setPermissionAlert] = useState<string | null>(null);

  // Edit State for Maintenance Transactions
  const [transactionToEdit, setTransactionToEdit] = useState<Transaction | null>(null);

  // State for Finance Module
  const [showFinanceForm, setShowFinanceForm] = useState(false);
  const [financeRecordToEdit, setFinanceRecordToEdit] = useState<FinancialRecord | null>(null);

  const initApp = useCallback(async () => {
    setSyncStatus('SYNCING');
    setLoadError(null);
    try {
      const cloudData = await syncFromCloud();
      if (cloudData) {
        setState(cloudData);
        if (cloudData.theme === 'DARK') {
          document.documentElement.classList.add('dark');
        } else {
          document.documentElement.classList.remove('dark');
        }
      } else {
        setLoadError('Empty response from server.');
      }
      setSyncStatus('SYNCED');
    } catch (e: any) {
      console.error('Failed to sync from cloud', e);
      setSyncStatus('ERROR');
      setLoadError(e?.message || 'Unable to connect to the server.');
    }
  }, []);

  // Check session on startup
  useEffect(() => {
    let active = true;
    const checkAuth = async () => {
      try {
        const user = await fetchCurrentUser();
        if (!active) return;
        if (user) {
          setCurrentUser(user);
          if (user.role === 'SECURITY') {
            setView('SECURITY_PARKING');
          }
        } else {
          const status = await fetchAuthStatus().catch(() => ({ hasUsers: true }));
          if (active) setHasUsers(status.hasUsers);
        }
      } catch (err) {
        console.error('Auth check failed:', err);
      } finally {
        if (active) setAuthChecked(true);
      }
    };
    checkAuth();

    return () => {
      active = false;
    };
  }, []);

  // Fetch main app state when authenticated as non-security user
  useEffect(() => {
    if (!authChecked || !currentUser) return;
    if (currentUser.role === 'SECURITY') {
      if (view !== 'SECURITY_PARKING' && view !== 'SETTINGS') {
        setView('SECURITY_PARKING');
      }
      return;
    }

    if (view === 'SECURITY_PARKING') {
      setView('DASHBOARD');
    }
    if (currentUser.role === 'AUDITOR' && view === 'PAYMENT') {
      setView('DASHBOARD');
    }
    initApp();
  }, [authChecked, currentUser?.id, currentUser?.role, initApp]);

  // Global event listeners
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && currentUser && currentUser.role !== 'SECURITY') {
        initApp();
      }
    };

    const handleSyncStatus = (e: any) => {
      setSyncStatus(e.detail);
    };

    const handleAuthExpired = () => {
      setCurrentUser(null);
      setState(null);
      setTransactionToEdit(null);
      setShowFinanceForm(false);
      setFinanceRecordToEdit(null);
      clearLocalCaches();
      fetchAuthStatus()
        .then((s) => setHasUsers(s.hasUsers))
        .catch(() => {});
    };

    const handlePermissionError = (e: any) => {
      const msg = e?.detail || 'You do not have permission for this action.';
      setPermissionAlert(msg);
      if (currentUser && currentUser.role !== 'SECURITY') {
        initApp();
      }
    };

    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('sync-status', handleSyncStatus);
    window.addEventListener('auth-expired', handleAuthExpired);
    window.addEventListener('save-permission-error', handlePermissionError);

    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('sync-status', handleSyncStatus);
      window.removeEventListener('auth-expired', handleAuthExpired);
      window.removeEventListener('save-permission-error', handlePermissionError);
    };
  }, [currentUser, initApp]);

  // Update DOM when state theme changes
  useEffect(() => {
    if (!state) return;
    if (state.theme === 'DARK') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [state?.theme]);

  const handleLogout = async () => {
    await logoutUser();
    setCurrentUser(null);
    setState(null);
    setTransactionToEdit(null);
    setShowFinanceForm(false);
    setFinanceRecordToEdit(null);
    setPermissionAlert(null);
    setView('DASHBOARD');
    const status = await fetchAuthStatus().catch(() => ({ hasUsers: true }));
    setHasUsers(status.hasUsers);
  };

  const handleAuthenticated = (user: UserProfile) => {
    setCurrentUser(user);
    setHasUsers(true);
    setPermissionAlert(null);
    setView(user.role === 'SECURITY' ? 'SECURITY_PARKING' : 'DASHBOARD');
  };

  const handleStateUpdate = (newState: AppState) => {
    setState(newState);
  };

  const handleEditFromReport = (tx: Transaction) => {
    if (currentUser?.role === 'AUDITOR' || currentUser?.role === 'SECURITY') return;
    setTransactionToEdit(tx);
    setView('PAYMENT');
  };

  const clearEditMode = () => {
    setTransactionToEdit(null);
  };

  const handleEditFinanceRecord = (record: FinancialRecord) => {
    if (currentUser?.role === 'AUDITOR' || currentUser?.role === 'SECURITY') return;
    setFinanceRecordToEdit(record);
    setShowFinanceForm(true);
  };

  const closeFinanceForm = () => {
    setShowFinanceForm(false);
    setFinanceRecordToEdit(null);
  };

  if (!authChecked) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-3 text-slate-300 bg-slate-950">
        <div className="w-16 h-16 rounded-2xl overflow-hidden shadow-lg bg-[#282a2d] ring-1 ring-amber-400/30">
          <img src="/logo-3d.png" alt="Logo" className="w-full h-full object-cover" />
        </div>
        <div className="w-7 h-7 border-4 border-amber-400 border-t-transparent rounded-full animate-spin mt-2" />
        <p className="text-xs font-bold uppercase tracking-widest text-slate-400">
          Verifying Session...
        </p>
      </div>
    );
  }

  if (!currentUser) {
    return <LoginScreen hasUsers={hasUsers} onAuthenticated={handleAuthenticated} />;
  }

  if (currentUser.role === 'SECURITY') {
    return (
      <Layout
        currentView={view === 'SETTINGS' ? 'SETTINGS' : 'SECURITY_PARKING'}
        setView={setView}
        syncStatus="SYNCED"
        currentUser={currentUser}
        onLogout={handleLogout}
      >
        {view === 'SETTINGS' ? (
          <Settings
            state={null}
            currentUser={currentUser}
            refreshState={() => {}}
          />
        ) : (
          <SecurityParkingView />
        )}
        <OfflineIndicator />
      </Layout>
    );
  }

  if (!state) {
    if (loadError) {
      return (
        <div className="flex h-screen flex-col items-center justify-center p-6 text-center bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100">
          <div className="max-w-sm w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Unable to Load Data</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 break-words">{loadError}</p>
            <button
              onClick={initApp}
              className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm rounded-xl transition-colors"
            >
              Retry Connection
            </button>
            <button
              onClick={handleLogout}
              className="w-full py-2 px-4 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs rounded-xl transition-colors"
            >
              Sign Out
            </button>
          </div>
        </div>
      );
    }
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-3 text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950">
        <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm font-semibold">Loading Continental Heights Manager...</p>
      </div>
    );
  }

  return (
    <Layout
      currentView={view}
      setView={setView}
      syncStatus={syncStatus}
      currentUser={currentUser}
      onLogout={handleLogout}
    >
      {permissionAlert && (
        <div className="mx-4 mt-3 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 text-xs font-bold flex items-start justify-between gap-2">
          <div className="flex items-start gap-2">
            <AlertTriangle size={16} className="shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
            <span>{permissionAlert}</span>
          </div>
          <button
            onClick={() => setPermissionAlert(null)}
            className="text-red-600 dark:text-red-300 hover:opacity-75 p-0.5"
            aria-label="Dismiss alert"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {view === 'DASHBOARD' && <Dashboard state={state} refreshState={handleStateUpdate} />}

      {view === 'PAYMENT' && currentUser.role !== 'AUDITOR' && (
        <PaymentForm
          state={state}
          refreshState={handleStateUpdate}
          initialTransactionToEdit={transactionToEdit}
          onClearEdit={clearEditMode}
          currentUser={currentUser}
        />
      )}

      {view === 'FLATS' && (
        <FlatMaster
          state={state}
          refreshState={handleStateUpdate}
          currentUser={currentUser}
        />
      )}

      {view === 'ACCOUNTS' && (
        <FinanceDashboard
          state={state}
          refreshState={handleStateUpdate}
          onAddTransaction={() => setShowFinanceForm(true)}
          onEditTransaction={handleEditFinanceRecord}
          currentUser={currentUser}
        />
      )}

      {view === 'HALL_BOOKING' && (
        <HallBooking
          state={state}
          refreshState={handleStateUpdate}
          currentUser={currentUser}
        />
      )}

      {view === 'VENDORS' && (
        <VendorMaster
          state={state}
          refreshState={handleStateUpdate}
          currentUser={currentUser}
        />
      )}

      {view === 'REPORTS' && (
        <Reports
          state={state}
          view="REPORTS"
          refreshState={handleStateUpdate}
          onEditTransaction={currentUser.role !== 'AUDITOR' ? handleEditFromReport : undefined}
          currentUser={currentUser}
        />
      )}

      {view === 'UNPAID_LIST' && (
        <Reports
          state={state}
          view="UNPAID_LIST"
          refreshState={handleStateUpdate}
          currentUser={currentUser}
        />
      )}

      {view === 'SETTINGS' && (
        <Settings
          state={state}
          refreshState={handleStateUpdate}
          currentUser={currentUser}
        />
      )}

      {/* Modal for Finance Transactions */}
      {showFinanceForm && currentUser.role !== 'AUDITOR' && (
        <FinanceForm
          state={state}
          refreshState={handleStateUpdate}
          onClose={closeFinanceForm}
          recordToEdit={financeRecordToEdit}
          currentUser={currentUser}
        />
      )}
      <OfflineIndicator />
    </Layout>
  );
};

export default App;
