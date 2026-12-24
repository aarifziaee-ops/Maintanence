
import React, { useRef, useState, useEffect } from 'react';
import { AppState } from '../types';
import { updateFlatsFromCSV, exportDataAsJSON, importDataFromJSON, importTransactionsFromCSV, createSystemSnapshot, restoreSystemSnapshot, getSnapshotTimestamp, syncFromCloud, importFinancialRecordsFromCSV, clearFinancialRecords, uploadCurrentDataToCloud, saveCloudConfig, getCloudConfig, updateTheme, setLastReceiptNo, recoverLegacyData, updateBillingSettings, getBillingSettings } from '../services/storageService';
import { downloadSampleCsv, downloadTransactionSampleCsv, downloadFinanceSampleCsv, downloadOutstandingSampleCsv } from '../utils/helpers';
import { Upload, Download, FileText, CheckCircle, AlertTriangle, Database, Save, Receipt, RefreshCw, RotateCcw, History, Smartphone, Cloud, Wallet, Trash2, Lock, ArrowUpCircle, X, ChevronDown, ChevronUp, Moon, Sun, Bike, ShieldCheck } from 'lucide-react';
import { initFirebase } from '../services/firebaseService';

interface SettingsProps {
  state: AppState;
  refreshState: (newState: AppState) => void;
}

const Settings: React.FC<SettingsProps> = ({ state, refreshState }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const outstandingFileInputRef = useRef<HTMLInputElement>(null);
  const dbInputRef = useRef<HTMLInputElement>(null);
  const txFileInputRef = useRef<HTMLInputElement>(null);
  const financeFileInputRef = useRef<HTMLInputElement>(null);
  
  const [status, setStatus] = useState<{ type: 'success' | 'error' | 'idle', message: string }>({ type: 'idle', message: '' });
  
  const handleOutstandingCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
              'jan': '01', 'feb': '02', 'mar': '03', 'apr': '04',
              'may': '05', 'jun': '06', 'jul': '07', 'aug': '08',
              'sep': '09', 'oct': '10', 'nov': '11', 'dec': '12'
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

            const flat = state.flats.find(f => f.flatNumber.trim() === flatNum);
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

          // Clear old
          await fetch('/api/clear-outstanding', { method: 'POST' });
          // Upload new
          const res = await fetch('/api/outstanding-balances', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ balances: outstandingData })
          });
          
          if (!res.ok) throw new Error('Failed to save data');
          
          // Sync state to get latest database values in frontend
          const syncRes = await fetch('/api/state');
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
  const [snapshotTime, setSnapshotTime] = useState<string | null>(null);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  
  const [cloudConnected, setCloudConnected] = useState(false);
  const [showConfigForm, setShowConfigForm] = useState(false);
  
  // Cloud Config State
  const [apiKey, setApiKey] = useState('');
  const [projectId, setProjectId] = useState('');
  const [authDomain, setAuthDomain] = useState('');

  const [startReceiptNo, setStartReceiptNo] = useState<string>('');

  // Billing & 2-Wheeler Parking Settings State
  const currentBilling = getBillingSettings(state);
  const [parking2WRateInput, setParking2WRateInput] = useState<string>(String(currentBilling.parking2WRate ?? 100));
  const [parking2WEffectiveInput, setParking2WEffectiveInput] = useState<string>(currentBilling.parking2WEffectiveMonth || '2027-01');
  const [invoiceStartInput, setInvoiceStartInput] = useState<string>(currentBilling.invoiceStartMonth || '2027-01');

  useEffect(() => {
    const b = getBillingSettings(state);
    setParking2WRateInput(String(b.parking2WRate ?? 100));
    setParking2WEffectiveInput(b.parking2WEffectiveMonth || '2027-01');
    setInvoiceStartInput(b.invoiceStartMonth || '2027-01');
  }, [state.billingSettings]);

  const handleSaveBillingSettings = () => {
    const parsedRate = Number(parking2WRateInput);
    if (isNaN(parsedRate) || parsedRate < 0) {
      setStatus({ type: 'error', message: 'Please enter a valid 2-wheeler parking monthly rate.' });
      return;
    }
    const eff = parking2WEffectiveInput.trim() || '2027-01';
    const invStart = invoiceStartInput.trim() || '2027-01';
    if (!/^\d{4}-\d{2}$/.test(eff) || !/^\d{4}-\d{2}$/.test(invStart)) {
      setStatus({ type: 'error', message: 'Effective month and invoice start month must be in YYYY-MM format (e.g. 2027-01).' });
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
      message: `Saved! 2W Parking Rate: Rs. ${parsedRate}/mo from ${eff}, Monthly Invoices starting ${invStart}.`
    });
  };

  const handleUpdateStartReceiptNo = () => {
      const val = parseInt(startReceiptNo);
      if (!isNaN(val) && val >= 0) {
          // Because getNextReceiptNoForMonth uses Math.max(state.lastReceiptNo, maxReceipt) + 1
          // We need to set lastReceiptNo to the desired start number minus 1.
          const newState = setLastReceiptNo(state, val - 1);
          refreshState(newState);
          setStartReceiptNo('');
          setStatus({ type: 'success', message: `Next receipt number set to ${val}.` });
      } else {
          setStatus({ type: 'error', message: 'Please enter a valid positive number.' });
      }
  };

  useEffect(() => {
    // Load snapshot time
    const ts = getSnapshotTimestamp();
    if (ts) {
        setSnapshotTime(new Date(ts).toLocaleString());
    }

    // Check saved config
    const savedConfig = getCloudConfig();
    if (savedConfig) {
        setApiKey(savedConfig.apiKey);
        setProjectId(savedConfig.projectId);
        setAuthDomain(savedConfig.authDomain);
        if (initFirebase(savedConfig)) {
            setCloudConnected(true);
        } else {
            // Config exists but failed to init
            setCloudConnected(false);
            setShowConfigForm(true);
        }
    } else {
        setShowConfigForm(true);
    }

    // Listen for PWA install prompt
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  const handleInstallClick = () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      deferredPrompt.userChoice.then((choiceResult: any) => {
        if (choiceResult.outcome === 'accepted') {
          console.log('User accepted the install prompt');
        }
        setDeferredPrompt(null);
      });
    }
  };

  const handleConnectCloud = () => {
    if (!apiKey.trim() || !projectId.trim()) {
        setStatus({ type: 'error', message: 'API Key and Project ID are required.' });
        return;
    }

    const config = {
        apiKey,
        projectId,
        authDomain: authDomain || `${projectId}.firebaseapp.com`
    };

    if (initFirebase(config)) {
        saveCloudConfig(config);
        setCloudConnected(true);
        setShowConfigForm(false);
        setStatus({ type: 'success', message: 'Connected to Firebase successfully!' });
        
        // If Firebase is already initialized, a reload is required for new config to take effect
        if (window.confirm("Firebase configuration updated. A page reload is required for changes to take effect. Reload now?")) {
            window.location.reload();
        }
    } else {
        setStatus({ type: 'error', message: 'Connection failed. Check your credentials.' });
    }
  };

  const handleDisconnectCloud = () => {
      localStorage.removeItem('firebase_config');
      setCloudConnected(false);
      setShowConfigForm(true);
      setStatus({ type: 'idle', message: 'Disconnected. Please reload if needed.' });
      // Reloading is often safest to clear Firebase instance state
      if(window.confirm("Disconnecting requires a reload. Reload now?")) {
          window.location.reload();
      }
  };

  const handleCloudSync = async () => {
    setStatus({ type: 'idle', message: 'Connecting to Cloud...' });
    try {
      const cloudData = await syncFromCloud();
      if (cloudData) {
        if(window.confirm("Found data on Cloud. This will OVERWRITE your local data. Proceed?")) {
            refreshState(cloudData);
            setStatus({ type: 'success', message: 'Successfully restored data from Cloud!' });
        } else {
            setStatus({ type: 'idle', message: 'Sync cancelled.' });
        }
      } else {
        // If cloud is empty, suggest uploading
        if (window.confirm("Cloud database is empty. Do you want to UPLOAD your current local data to seed the cloud?")) {
            handleCloudUpload();
        } else {
            setStatus({ type: 'error', message: 'No data found on Cloud.' });
        }
      }
    } catch (e) {
       setStatus({ type: 'error', message: 'Failed to connect to Cloud.' });
    }
  };

  const handleCloudUpload = async () => {
    try {
        const success = await uploadCurrentDataToCloud(state);
        if (success) {
            setStatus({ type: 'success', message: 'Data uploaded to Cloud successfully! Auto-sync is now active.' });
        } else {
            setStatus({ type: 'error', message: 'Failed to upload. Check internet connection.' });
        }
    } catch (e) {
        setStatus({ type: 'error', message: 'Error uploading to cloud.' });
    }
  };

  // CSV Bulk Update (Flats)
  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
            message: `Successfully updated details for ${updatedCount} flats!`
          });
          if (fileInputRef.current) fileInputRef.current.value = '';
        } catch (error) {
           setStatus({
            type: 'error',
            message: 'Failed to process CSV.'
          });
        }
      }
    };
    reader.readAsText(file);
  };

  // CSV Bulk Import (Transactions)
  const handleTxCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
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
            console.warn("Import Errors:", errors);
          }
          
          if (count > 0) {
              setStatus({ type: 'success', message: msg });
           } else if (errors.length > 0) {
              setStatus({ type: 'error', message: "Failed to import any transactions. Check file format." });
           } else {
              setStatus({ type: 'idle', message: "" });
           }

          if (txFileInputRef.current) txFileInputRef.current.value = '';
        } catch (error) {
           setStatus({
            type: 'error',
            message: 'Failed to process CSV.'
          });
        }
      }
    };
    reader.readAsText(file);
  };

  // CSV Bulk Import (Financial Records)
  const handleFinanceCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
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
             console.warn("Import Errors:", errors);
             msg += ` (Some rows failed)`;
          }
          
          if (count > 0) {
              setStatus({ type: 'success', message: msg });
          } else {
              setStatus({ type: 'error', message: "Failed to import records. Check format." });
          }

          if (financeFileInputRef.current) financeFileInputRef.current.value = '';
        } catch (error) {
           setStatus({
            type: 'error',
            message: 'Failed to process CSV.'
          });
        }
      }
    };
    reader.readAsText(file);
  };

  // Excel Database Export
  const handleExportDB = () => {
    try {
      exportDataAsJSON(state);
      setStatus({ type: 'success', message: 'Database backup created successfully.' });
    } catch (e) {
      setStatus({ type: 'error', message: 'Failed to export database.' });
    }
  };

  // Excel Database Import
  const handleImportDB = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    // Removed window.confirm to prevent silent failures in embedded webviews
    // The act of selecting a file is deliberate enough.

    try {
      const newState = await importDataFromJSON(file);
      refreshState(newState);
      setStatus({ type: 'success', message: 'Database restored successfully.' });
    } catch (e) {
      console.error(e);
      // Show the specific error message
      const msg = e instanceof Error ? e.message : 'Unknown error occurred during import.';
      setStatus({ type: 'error', message: msg });
    }
    if (dbInputRef.current) dbInputRef.current.value = '';
  };

  const handleClearFinance = () => {
     if (window.confirm("Are you sure you want to DELETE ALL FINANCE RECORDS?\n\nThis will clear the Accounts data (Income/Expense).")) {
        const newState = clearFinancialRecords(state);
        refreshState(newState);
        setStatus({ type: 'success', message: 'All finance records cleared.' });
    }
  };

  const handleCreateSnapshot = () => {
      createSystemSnapshot(state);
      const ts = getSnapshotTimestamp();
      if (ts) setSnapshotTime(new Date(ts).toLocaleString());
      setStatus({ type: 'success', message: 'System Restore Point created successfully.' });
  };

  const handleRestoreSnapshot = () => {
      const ts = getSnapshotTimestamp();
      if (!ts) {
          alert("No restore point found.");
          return;
      }
      
      const timeStr = new Date(ts).toLocaleString();
      if (window.confirm(`Are you sure you want to restore the system to the state from: ${timeStr}?\n\nCurrent data will be overwritten.`)) {
          const newState = restoreSystemSnapshot();
          if (newState) {
              refreshState(newState);
              setStatus({ type: 'success', message: `System restored to ${timeStr}.` });
          } else {
              setStatus({ type: 'error', message: 'Failed to load restore point.' });
          }
      }
  };

  const toggleTheme = (theme: 'LIGHT' | 'DARK') => {
    const newState = updateTheme(state, theme);
    refreshState(newState);
  };

  return (
    <div className="p-4 space-y-8 pb-20 bg-slate-50 dark:bg-slate-950 min-h-screen">
      <h2 className="text-xl font-bold text-slate-800 dark:text-white">Settings & Data</h2>

      {/* STATUS MESSAGE */}
      {status.type !== 'idle' && (
        <div className={`p-4 rounded-lg flex items-start animate-fade-in ${status.type === 'success' ? 'bg-green-50 text-green-800 dark:bg-green-900/30 dark:text-green-300' : 'bg-red-50 text-red-800 dark:bg-red-900/30 dark:text-red-300'}`}>
          {status.type === 'success' ? <CheckCircle size={20} className="mt-0.5 mr-2 shrink-0" /> : <AlertTriangle size={20} className="mt-0.5 mr-2 shrink-0" />}
          <p className="text-sm">{status.message}</p>
        </div>
      )}

      {/* THEME SELECTOR */}
      <section>
          <h3 className="text-sm font-bold text-slate-500 dark:text-slate-400 uppercase mb-3 flex items-center">
            Appearance
          </h3>
          <div className="bg-white dark:bg-slate-900 p-2 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex">
              <button 
                onClick={() => toggleTheme('LIGHT')}
                className={`flex-1 flex items-center justify-center space-x-2 py-3 rounded-lg text-sm font-bold transition-all ${state.theme === 'LIGHT' ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800'}`}
              >
                  <Sun size={18} />
                  <span>Light</span>
              </button>
              <button 
                onClick={() => toggleTheme('DARK')}
                className={`flex-1 flex items-center justify-center space-x-2 py-3 rounded-lg text-sm font-bold transition-all ${state.theme === 'DARK' ? 'bg-slate-800 text-white shadow-sm' : 'text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800'}`}
              >
                  <Moon size={18} />
                  <span>Dark Black</span>
              </button>
          </div>
      </section>

      {/* APP INSTALLATION */}
      {deferredPrompt && (
        <section className="bg-blue-600 text-white rounded-xl p-5 shadow-lg shadow-blue-200 dark:shadow-none">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-lg">Install App</h3>
              <p className="text-blue-100 text-sm">Add to home screen for fullscreen experience.</p>
            </div>
            <button 
              onClick={handleInstallClick}
              className="bg-white text-blue-600 px-4 py-2 rounded-lg font-bold text-sm shadow-md"
            >
              <div className="flex items-center space-x-2">
                <Smartphone size={16} />
                <span>Install</span>
              </div>
            </button>
          </div>
        </section>
      )}

      {/* SECTION: CLOUD DATABASE */}
      

      {/* SECTION: 2-WHEELER PARKING & INVOICE SETTINGS */}
      <section>
        <h3 className="text-sm font-bold text-slate-500 dark:text-slate-400 uppercase mb-3 flex items-center">
          <Bike size={16} className="mr-2" />
          2-Wheeler Parking & Monthly Invoicing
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
            <span>Save Parking & Invoice Settings</span>
          </button>
        </div>
      </section>

      {/* SECTION: SYSTEM RESTORE POINT */}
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
                       <p className="text-xs text-green-600 dark:text-green-400 font-medium mt-1">Last Saved: {snapshotTime}</p>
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
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-200">Pre-2027 Working State Restore Point</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Saved on server before parking &amp; invoicing implementation. Re-import via &ldquo;Restore DB&rdquo; anytime.</p>
                </div>
              </div>
              <a
                href="/api/restore-point"
                download="restore_point_pre_parking_2027.json"
                className="inline-flex items-center justify-center space-x-1.5 px-3.5 py-2 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs font-bold hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors shrink-0"
              >
                <Download size={14} />
                <span>Download Pre-2027 Backup</span>
              </a>
            </div>
        </div>
      </section>

      {/* SECTION 1: DATABASE MANAGEMENT (EXCEL) */}
      <section>
        <h3 className="text-sm font-bold text-slate-500 dark:text-slate-400 uppercase mb-3 flex items-center">
          <Database size={16} className="mr-2" />
          Database Backup & Restore
        </h3>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden mb-6">
          <div className="p-5 border-b border-slate-100 dark:border-slate-800">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Use this to backup your entire system. <br/>
              <span className="text-xs text-slate-400 italic">Note: You can only restore "yesterday's" data if you have an exported file from yesterday.</span>
            </p>
          </div>
          
          <div className="grid grid-cols-2 divide-x divide-slate-100 dark:divide-slate-800">
            {/* Export Button */}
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

            {/* Import Button */}
            <div className="relative p-4 flex flex-col items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors active:bg-slate-100 dark:active:bg-slate-700 cursor-pointer">
              <input
                ref={dbInputRef}
                type="file"
                accept=".json"
                onChange={handleImportDB}
                onClick={(e) => { (e.target as HTMLInputElement).value = ''; }}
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

      {/* SECTION: ACCOUNTS IMPORT (NEW) */}
      <section>
        <h3 className="text-sm font-bold text-slate-500 dark:text-slate-400 uppercase mb-3 flex items-center">
          <Wallet size={16} className="mr-2" />
          Import Accounts Data (CSV)
        </h3>
        
        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm mb-6">
          <p className="text-sm text-slate-500 mb-4 leading-relaxed">
            Bulk upload income and expenses for the Finance module.
            <br/>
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

      {/* SECTION: OUTSTANDING IMPORT */}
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

      {/* SECTION 3: BULK IMPORT TRANSACTIONS */}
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

      {/* SECTION 4: BULK UPDATE DETAILS */}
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

      {/* SECTION 5: AUTO RECEIPT NUMBER CONTROL */}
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
    </div>
  );
};

export default Settings;
