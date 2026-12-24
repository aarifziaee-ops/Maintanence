
import React, { useState, useEffect } from 'react';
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
import { AppState, ViewState, Transaction, FinancialRecord } from './types';
import { loadData, getCloudConfig, syncFromCloud } from './services/storageService';
import { STORAGE_KEY } from './constants';

const App: React.FC = () => {
  const [view, setView] = useState<ViewState>('DASHBOARD');
  const [state, setState] = useState<AppState | null>(null);
  const [syncStatus, setSyncStatus] = useState<'IDLE' | 'SYNCING' | 'SYNCED' | 'ERROR'>('IDLE');
  const [loadError, setLoadError] = useState<string | null>(null);
  
  // Edit State for Maintenance Transactions
  const [transactionToEdit, setTransactionToEdit] = useState<Transaction | null>(null);
  
  // State for Finance Module
  const [showFinanceForm, setShowFinanceForm] = useState(false);
  const [financeRecordToEdit, setFinanceRecordToEdit] = useState<FinancialRecord | null>(null);

  const initApp = async () => {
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
      console.error("Failed to sync from cloud", e);
      setSyncStatus('ERROR');
      setLoadError(e?.message || 'Unable to connect to the server.');
    }
  };

  useEffect(() => {
    initApp();

    // Listen for cross-tab synchronization
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        initApp();
      }
    };

    const handleSyncStatus = (e: any) => {
      setSyncStatus(e.detail);
    };

    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('sync-status', handleSyncStatus);
    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('sync-status', handleSyncStatus);
    };
  }, []);

  // Update DOM when state theme changes
  useEffect(() => {
    if (state?.theme === 'DARK') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [state?.theme]);

  const handleStateUpdate = (newState: AppState) => {
    setState(newState);
  };

  const handleEditFromReport = (tx: Transaction) => {
    setTransactionToEdit(tx);
    setView('PAYMENT');
  };

  const clearEditMode = () => {
    setTransactionToEdit(null);
  };

  const handleEditFinanceRecord = (record: FinancialRecord) => {
    setFinanceRecordToEdit(record);
    setShowFinanceForm(true);
  };

  const closeFinanceForm = () => {
    setShowFinanceForm(false);
    setFinanceRecordToEdit(null);
  };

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
    <Layout currentView={view} setView={setView} syncStatus={syncStatus}>
      {view === 'DASHBOARD' && <Dashboard state={state} refreshState={handleStateUpdate} />}
      
      {view === 'PAYMENT' && (
        <PaymentForm 
          state={state} 
          refreshState={handleStateUpdate} 
          initialTransactionToEdit={transactionToEdit}
          onClearEdit={clearEditMode}
        />
      )}
      
      {view === 'FLATS' && (
        <FlatMaster 
          state={state} 
          refreshState={handleStateUpdate}
        />
      )}
      
      {view === 'ACCOUNTS' && (
        <FinanceDashboard 
          state={state} 
          refreshState={handleStateUpdate}
          onAddTransaction={() => setShowFinanceForm(true)}
          onEditTransaction={handleEditFinanceRecord}
        />
      )}

      {view === 'HALL_BOOKING' && (
        <HallBooking 
          state={state} 
          refreshState={handleStateUpdate}
        />
      )}
      
      {view === 'VENDORS' && (
        <VendorMaster 
          state={state} 
          refreshState={handleStateUpdate}
        />
      )}
      
      {view === 'REPORTS' && (
        <Reports 
          state={state} 
          view="REPORTS" 
          refreshState={handleStateUpdate} 
          onEditTransaction={handleEditFromReport}
        />
      )}
      
      {view === 'UNPAID_LIST' && <Reports state={state} view="UNPAID_LIST" refreshState={handleStateUpdate} />}
      
      {view === 'SETTINGS' && <Settings state={state} refreshState={handleStateUpdate} />}

      {/* Modal for Finance Transactions */}
      {showFinanceForm && (
        <FinanceForm 
          state={state}
          refreshState={handleStateUpdate}
          onClose={closeFinanceForm}
          recordToEdit={financeRecordToEdit}
        />
      )}
    </Layout>
  );
};

export default App;
