
import React, { useState, useMemo, useRef } from 'react';
import { AppState, Flat, UserProfile } from '../types';
import { updateFlatDetails, bulkUpdateFlatsParking, getBillingSettings } from '../services/storageService';
import { downloadParkingStickerSampleCsv } from '../utils/helpers';
import { TOTAL_4W_STICKERS } from '../constants';
import { Search, Building, User, Phone, Mail, Save, ArrowLeft, Bike, Car, Home, LayoutDashboard, List, PieChart as PieIcon, Edit2, Tag, AlertTriangle, Upload, Download, CheckCircle2, X, Lock } from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts';

interface FlatMasterProps {
  state: AppState;
  refreshState: (newState: AppState) => void;
  currentUser: UserProfile;
}

const formatSingleVehicleNo = (raw: string): string => {
  const clean = raw.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (!clean) return '';
  if (clean.length <= 4) return clean;
  if (clean.length <= 6) return `${clean.slice(0, 4)}-${clean.slice(4)}`;
  return `${clean.slice(0, 4)}-${clean.slice(4, 6)}-${clean.slice(6, 10)}${clean.length > 10 ? clean.slice(10) : ''}`;
};

const formatVehicleNumbers = (val: string): string => {
  if (!val) return '';
  return val
    .split(',')
    .map(part => formatSingleVehicleNo(part))
    .filter(Boolean)
    .join(', ');
};

const formatVehicleInputLive = (val: string): string => {
  const parts = val.split(',');
  return parts
    .map((part, idx) => {
      const trimmedLeft = part.replace(/^\s+/, '');
      const formatted = formatSingleVehicleNo(trimmedLeft);
      return idx > 0 ? ` ${formatted}` : formatted;
    })
    .join(',');
};

const FlatMaster: React.FC<FlatMasterProps> = ({ state, refreshState, currentUser }) => {
  const isAuditor = currentUser.role === 'AUDITOR';
  const [viewMode, setViewMode] = useState<'DASHBOARD' | 'LIST' | 'PARKING_SETUP'>('LIST');
  const [selectedFlatId, setSelectedFlatId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  const billingSettings = getBillingSettings(state);

  // --- Edit Mode State ---
  const [ownerName, setOwnerName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  
  // Occupancy
  const [isRented, setIsRented] = useState(false);
  const [tenantName, setTenantName] = useState('');
  const [tenantMobile, setTenantMobile] = useState('');
  
  // Vehicles & Parking Stickers
  const [vehicle2WCount, setVehicle2WCount] = useState(0);
  const [vehicle4WCount, setVehicle4WCount] = useState(0);
  const [vehicle2WNumbers, setVehicle2WNumbers] = useState('');
  const [vehicle4WNumbers, setVehicle4WNumbers] = useState('');
  const [parkingStickerNo, setParkingStickerNo] = useState('');
  const [parking2WActive, setParking2WActive] = useState(false);
  const [parking2WStickerNo, setParking2WStickerNo] = useState('');
  const [parking2WStartMonth, setParking2WStartMonth] = useState('2027-01');
  const [parking2WEndMonth, setParking2WEndMonth] = useState('');
  const [parking4WStickerNo, setParking4WStickerNo] = useState('');

  // --- Bulk 2W Parking Setup State ---
  const parkingCsvRef = useRef<HTMLInputElement>(null);
  const [bulkEdits, setBulkEdits] = useState<Record<string, {
    parking2WActive: boolean;
    parking2WStickerNo: string;
    vehicle2WNumbers: string;
    parking2WStartMonth: string;
    parking2WEndMonth: string;
  }>>({});
  const [parkingFilter, setParkingFilter] = useState<'ALL' | 'ACTIVE' | 'DUPLICATES'>('ALL');
  const [bulkStatus, setBulkStatus] = useState<{ type: 'success' | 'warning' | 'error'; text: string } | null>(null);
  const [confirmDupSave, setConfirmDupSave] = useState(false);

  // --- Statistics Calculation ---
  const stats = useMemo(() => {
    let rented = 0;
    let owners = 0;
    let total2W = 0;
    let total4W = 0;
    
    state.flats.forEach(flat => {
      if (flat.isRented) {
        rented++;
      } else {
        owners++;
      }
      total2W += (flat.vehicle2WCount || 0);
      total4W += (flat.vehicle4WCount || 0);
    });

    return {
      total: state.flats.length,
      rented,
      owners,
      total2W,
      total4W,
      totalVehicles: total2W + total4W
    };
  }, [state.flats]);

  const occupancyData = [
    { name: 'Owner', value: stats.owners, color: '#3b82f6' }, // Blue
    { name: 'Rented', value: stats.rented, color: '#f97316' }, // Orange
  ];

  const vehicleData = [
    { name: '2 Wheelers', count: stats.total2W, fill: '#8b5cf6' }, // Violet
    { name: '4 Wheelers', count: stats.total4W, fill: '#10b981' }, // Emerald
  ];

  const filteredFlats = useMemo(() => {
    return state.flats.filter(flat => {
      const search = searchTerm.toLowerCase();
      return (
        flat.flatNumber.toLowerCase().includes(search) || 
        flat.ownerName?.toLowerCase().includes(search) ||
        flat.mobile?.toLowerCase().includes(search) ||
        flat.email?.toLowerCase().includes(search) ||
        flat.tenantName?.toLowerCase().includes(search) ||
        flat.tenantMobile?.toLowerCase().includes(search) ||
        flat.parkingStickerNo?.toLowerCase().includes(search) ||
        flat.parking2WStickerNo?.toLowerCase().includes(search) ||
        flat.parking4WStickerNo?.toLowerCase().includes(search) ||
        flat.vehicle2WNumbers?.toLowerCase().includes(search) ||
        flat.vehicle4WNumbers?.toLowerCase().includes(search)
      );
    });
  }, [state.flats, searchTerm]);

  // Duplicate 2W sticker detection across effective bulk/master state
  const duplicateStickerMap = useMemo(() => {
    const bySticker = new Map<string, string[]>();
    state.flats.forEach((flat) => {
      const edit = bulkEdits[flat.id];
      const stickerRaw = edit ? edit.parking2WStickerNo : (flat.parking2WStickerNo || '');
      const clean = stickerRaw.trim().toUpperCase();
      if (!clean) return;
      const list = bySticker.get(clean) || [];
      list.push(flat.flatNumber);
      bySticker.set(clean, list);
    });
    const duplicates = new Map<string, string[]>();
    bySticker.forEach((flatsList, sticker) => {
      if (flatsList.length > 1) duplicates.set(sticker, flatsList);
    });
    return duplicates;
  }, [state.flats, bulkEdits]);

  const editDuplicate2WFlats = useMemo(() => {
    const clean = parking2WStickerNo.trim().toUpperCase();
    if (!clean || !selectedFlatId) return [];
    return state.flats
      .filter((f) => f.id !== selectedFlatId && (f.parking2WStickerNo || '').trim().toUpperCase() === clean)
      .map((f) => f.flatNumber);
  }, [parking2WStickerNo, selectedFlatId, state.flats]);

  const editDuplicate4WFlats = useMemo(() => {
    const clean = parking4WStickerNo.trim().toUpperCase();
    if (!clean || !selectedFlatId) return [];
    return state.flats
      .filter((f) => f.id !== selectedFlatId && (f.parking4WStickerNo || '').trim().toUpperCase() === clean)
      .map((f) => f.flatNumber);
  }, [parking4WStickerNo, selectedFlatId, state.flats]);

  const other4WStickersCount = useMemo(() => {
    return state.flats.filter(
      (f) => f.id !== selectedFlatId && Boolean((f.parking4WStickerNo || '').trim())
    ).length;
  }, [selectedFlatId, state.flats]);

  const effective4WStickersUsed = other4WStickersCount + (parking4WStickerNo.trim() ? 1 : 0);

  const handleSelectFlat = (flat: Flat) => {
    setSelectedFlatId(flat.id);
    // Initialize form state
    setOwnerName(flat.ownerName || '');
    setMobile(flat.mobile || '');
    setEmail(flat.email || '');
    setIsRented(!!flat.isRented);
    setTenantName(flat.tenantName || '');
    setTenantMobile(flat.tenantMobile || '');
    setVehicle2WCount(flat.vehicle2WCount || 0);
    setVehicle4WCount(flat.vehicle4WCount || 0);
    setVehicle2WNumbers(formatVehicleNumbers(flat.vehicle2WNumbers || ''));
    setVehicle4WNumbers(formatVehicleNumbers(flat.vehicle4WNumbers || ''));
    setParkingStickerNo(flat.parkingStickerNo || '');
    setParking2WActive(Boolean(flat.parking2WActive));
    setParking2WStickerNo(flat.parking2WStickerNo || '');
    setParking2WStartMonth(flat.parking2WStartMonth || billingSettings.parking2WEffectiveMonth || '2027-01');
    setParking2WEndMonth(flat.parking2WEndMonth || '');
    setParking4WStickerNo(flat.parking4WStickerNo || '');
  };

  const handleSave = () => {
    if (!selectedFlatId) return;
    const formatted2W = formatVehicleNumbers(vehicle2WNumbers);
    const formatted4W = formatVehicleNumbers(vehicle4WNumbers);
    const final2WCount = formatted2W && vehicle2WCount === 0 ? formatted2W.split(',').length : vehicle2WCount;
    const final4WCount = formatted4W && vehicle4WCount === 0 ? formatted4W.split(',').length : vehicle4WCount;

    try {
      const newState = updateFlatDetails(state, selectedFlatId, {
        ownerName,
        mobile,
        email: email.trim(),
        isRented,
        tenantName: isRented ? tenantName : '',
        tenantMobile: isRented ? tenantMobile : '',
        vehicle2WCount: final2WCount,
        vehicle4WCount: final4WCount,
        vehicle2WNumbers: formatted2W,
        vehicle4WNumbers: formatted4W,
        parkingStickerNo: parkingStickerNo.trim(),
        parking2WActive,
        parking2WStickerNo: parking2WStickerNo.trim().toUpperCase(),
        parking2WStartMonth: parking2WActive ? (parking2WStartMonth || billingSettings.parking2WEffectiveMonth || '2027-01') : (parking2WStartMonth || ''),
        parking2WEndMonth: parking2WEndMonth.trim(),
        parking4WStickerNo: parking4WStickerNo.trim().toUpperCase(),
      });
      refreshState(newState);
      setSelectedFlatId(null);
    } catch (error) {
      setBulkStatus({ type: 'error', text: 'Failed to update flat details.' });
    }
  };

  const getEffectiveBulkRow = (flat: Flat) => {
    if (bulkEdits[flat.id]) return bulkEdits[flat.id];
    return {
      parking2WActive: Boolean(flat.parking2WActive),
      parking2WStickerNo: flat.parking2WStickerNo || '',
      vehicle2WNumbers: formatVehicleNumbers(flat.vehicle2WNumbers || ''),
      parking2WStartMonth: flat.parking2WStartMonth || billingSettings.parking2WEffectiveMonth || '2027-01',
      parking2WEndMonth: flat.parking2WEndMonth || '',
    };
  };

  const updateBulkRow = (flat: Flat, patch: Partial<{
    parking2WActive: boolean;
    parking2WStickerNo: string;
    vehicle2WNumbers: string;
    parking2WStartMonth: string;
    parking2WEndMonth: string;
  }>) => {
    setConfirmDupSave(false);
    setBulkEdits((prev) => {
      const current = prev[flat.id] || {
        parking2WActive: Boolean(flat.parking2WActive),
        parking2WStickerNo: flat.parking2WStickerNo || '',
        vehicle2WNumbers: formatVehicleNumbers(flat.vehicle2WNumbers || ''),
        parking2WStartMonth: flat.parking2WStartMonth || billingSettings.parking2WEffectiveMonth || '2027-01',
        parking2WEndMonth: flat.parking2WEndMonth || '',
      };
      const next = { ...current, ...patch };
      if (patch.parking2WActive === true && !next.parking2WStartMonth) {
        next.parking2WStartMonth = billingSettings.parking2WEffectiveMonth || '2027-01';
      }
      return { ...prev, [flat.id]: next };
    });
  };

  const commitBulkSave = (forceWithDuplicates = false) => {
    if (isAuditor) return;
    const editEntries = Object.entries(bulkEdits);
    if (editEntries.length === 0) {
      setBulkStatus({ type: 'warning', text: 'No unsaved changes in the table.' });
      return;
    }

    if (!forceWithDuplicates && duplicateStickerMap.size > 0) {
      setConfirmDupSave(true);
      return;
    }

    const updatesMap = new Map<string, Partial<Flat>>();
    editEntries.forEach(([flatId, row]) => {
      const formatted2W = formatVehicleNumbers(row.vehicle2WNumbers);
      const existingFlat = state.flats.find((f) => f.id === flatId);
      const nextCount = formatted2W
        ? Math.max(existingFlat?.vehicle2WCount || 0, formatted2W.split(',').length)
        : (existingFlat?.vehicle2WCount || 0);
      updatesMap.set(flatId, {
        parking2WActive: row.parking2WActive,
        parking2WStickerNo: row.parking2WStickerNo.trim().toUpperCase(),
        vehicle2WNumbers: formatted2W,
        vehicle2WCount: nextCount,
        parking2WStartMonth: row.parking2WActive ? (row.parking2WStartMonth || billingSettings.parking2WEffectiveMonth || '2027-01') : row.parking2WStartMonth,
        parking2WEndMonth: row.parking2WEndMonth.trim(),
      });
    });

    const newState = bulkUpdateFlatsParking(state, updatesMap);
    refreshState(newState);
    setBulkEdits({});
    setConfirmDupSave(false);
    setBulkStatus({
      type: duplicateStickerMap.size > 0 ? 'warning' : 'success',
      text: `Saved 2W parking details for ${updatesMap.size} flats.${duplicateStickerMap.size > 0 ? ` (${duplicateStickerMap.size} duplicate sticker warning(s) remain.)` : ''}`
    });
  };

  const handleParkingCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = ev.target?.result as string;
      if (!text) return;
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (lines.length < 2) {
        setBulkStatus({ type: 'error', text: 'CSV file appears empty or missing data rows.' });
        return;
      }

      const updatesMap = new Map<string, Partial<Flat>>();
      const flatLookup = new Map<string, Flat>();
      state.flats.forEach((f) => {
        flatLookup.set(f.flatNumber.trim().toUpperCase(), f);
        flatLookup.set(f.flatNumber.replace(/[^a-z0-9]/gi, '').toUpperCase(), f);
      });

      let matched = 0;
      let skipped = 0;
      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(',').map((c) => c.trim());
        const flatRaw = (cols[0] || '').toUpperCase();
        if (!flatRaw) continue;
        const flat = flatLookup.get(flatRaw) || flatLookup.get(flatRaw.replace(/[^a-z0-9]/gi, ''));
        if (!flat) {
          skipped++;
          continue;
        }
        const activeStr = (cols[1] || '').toUpperCase();
        const isActive = ['YES', 'TRUE', '1', 'ACTIVE', 'Y', 'ON'].includes(activeStr);
        const sticker = (cols[2] || '').trim().toUpperCase();
        const veh = formatVehicleNumbers(cols[3] || '');
        const startMo = (cols[4] || '').trim() || (isActive ? (billingSettings.parking2WEffectiveMonth || '2027-01') : '');
        const endMo = (cols[5] || '').trim();

        updatesMap.set(flat.id, {
          parking2WActive: isActive,
          parking2WStickerNo: sticker,
          vehicle2WNumbers: veh || flat.vehicle2WNumbers || '',
          vehicle2WCount: veh ? Math.max(flat.vehicle2WCount || 0, veh.split(',').length) : (flat.vehicle2WCount || 0),
          parking2WStartMonth: startMo,
          parking2WEndMonth: endMo,
        });
        matched++;
      }

      if (matched === 0) {
        setBulkStatus({ type: 'error', text: 'No matching flats found in CSV. Check Flat Number column (e.g. B-0801).' });
      } else {
        const newState = bulkUpdateFlatsParking(state, updatesMap);
        refreshState(newState);
        setBulkEdits({});

        // Check duplicates after CSV import
        const seen = new Map<string, string[]>();
        newState.flats.forEach((f) => {
          const s = (f.parking2WStickerNo || '').trim().toUpperCase();
          if (s) {
            const arr = seen.get(s) || [];
            arr.push(f.flatNumber);
            seen.set(s, arr);
          }
        });
        const dupList = Array.from(seen.entries()).filter(([, fl]) => fl.length > 1).map(([s, fl]) => `${s} (${fl.join(', ')})`);

        setBulkStatus({
          type: dupList.length > 0 ? 'warning' : 'success',
          text: `Imported ${matched} flat(s) from CSV${skipped > 0 ? ` (${skipped} unrecognized skipped)` : ''}.${dupList.length > 0 ? ` Duplicate sticker warning: ${dupList.join('; ')}` : ''}`
        });
      }

      if (parkingCsvRef.current) parkingCsvRef.current.value = '';
    };
    reader.readAsText(file);
  };

  const getFlatNumber = () => {
    return state.flats.find(f => f.id === selectedFlatId)?.flatNumber || '';
  };

  // --- RENDER DASHBOARD ---
  const renderDashboard = () => (
    <div className="p-4 space-y-6 pb-24">
       {/* Summary Cards */}
       <div className="grid grid-cols-3 gap-3">
          <div className="bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col items-center justify-center text-center h-24">
             <span className="text-slate-400 mb-1"><Building size={20} /></span>
             <span className="text-2xl font-bold text-slate-800 dark:text-white">{stats.total}</span>
             <span className="text-[10px] font-bold text-slate-400 uppercase">Total Flats</span>
          </div>
          <div className="bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col items-center justify-center text-center h-24">
             <span className="text-orange-400 mb-1"><User size={20} /></span>
             <span className="text-2xl font-bold text-slate-800 dark:text-white">{stats.rented}</span>
             <span className="text-[10px] font-bold text-slate-400 uppercase">Rented</span>
          </div>
          <div className="bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col items-center justify-center text-center h-24">
             <span className="text-emerald-500 mb-1"><Car size={20} /></span>
             <span className="text-2xl font-bold text-slate-800 dark:text-white">{stats.totalVehicles}</span>
             <span className="text-[10px] font-bold text-slate-400 uppercase">Vehicles</span>
          </div>
       </div>

       {/* Occupancy Chart */}
       <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <h3 className="text-sm font-bold text-slate-700 dark:text-slate-200 mb-4 flex items-center">
             <PieIcon size={16} className="mr-2 text-slate-400" />
             Occupancy Status
          </h3>
          <div className="h-48 w-full flex">
             <div className="w-1/2 h-full">
                <ResponsiveContainer width="100%" height="100%">
                   <PieChart>
                      <Pie
                         data={occupancyData}
                         cx="50%"
                         cy="50%"
                         innerRadius={35}
                         outerRadius={55}
                         paddingAngle={5}
                         dataKey="value"
                         stroke="none"
                      >
                         {occupancyData.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={entry.color} />
                         ))}
                      </Pie>
                   </PieChart>
                </ResponsiveContainer>
             </div>
             <div className="w-1/2 flex flex-col justify-center space-y-3 pl-2">
                {occupancyData.map(item => (
                   <div key={item.name}>
                      <div className="flex items-center space-x-2 mb-1">
                         <div className="w-3 h-3 rounded-full" style={{ backgroundColor: item.color }}></div>
                         <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{item.name}</span>
                      </div>
                      <p className="text-xl font-bold text-slate-800 dark:text-white ml-5">{item.value}</p>
                   </div>
                ))}
             </div>
          </div>
       </div>

       {/* Vehicle Stats Chart */}
       <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <h3 className="text-sm font-bold text-slate-700 dark:text-slate-200 mb-4 flex items-center">
             <Car size={16} className="mr-2 text-slate-400" />
             Vehicle Distribution
          </h3>
          <div className="h-48 w-full">
             <ResponsiveContainer width="100%" height="100%">
                <BarChart data={vehicleData} layout="vertical" margin={{ left: 20, right: 20 }}>
                   <XAxis type="number" hide />
                   <YAxis type="category" dataKey="name" width={80} tick={{ fontSize: 11, fontWeight: 'bold', fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                   <Tooltip cursor={{fill: 'transparent'}} 
                       contentStyle={{
                          borderRadius: '8px', 
                          border: 'none', 
                          backgroundColor: '#1e293b', 
                          color: '#f8fafc'
                       }}
                   />
                   <Bar dataKey="count" radius={[0, 4, 4, 0]} barSize={24}>
                      {vehicleData.map((entry, index) => (
                         <Cell key={`cell-${index}`} fill={entry.fill} />
                      ))}
                   </Bar>
                </BarChart>
             </ResponsiveContainer>
          </div>
          <div className="flex justify-around mt-2">
             {vehicleData.map(item => (
                <div key={item.name} className="text-center">
                   <p className="text-xs text-slate-400 font-bold uppercase">{item.name}</p>
                   <p className="text-lg font-bold text-slate-800 dark:text-white">{item.count}</p>
                </div>
             ))}
          </div>
       </div>
    </div>
  );

  // --- RENDER LIST ---
  const renderList = () => (
    <div className="flex flex-col h-full bg-slate-50 dark:bg-slate-950">
       <div className="p-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-10 transition-colors">
          <div className="relative">
            <Search className="absolute left-3 top-3 text-slate-400" size={20} />
            <input
              type="text"
              placeholder="Search by flat, sticker, vehicle no, name, phone, or email..."
              className="w-full pl-12 pr-4 py-3 rounded-xl border border-slate-200 dark:border-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-slate-950 text-slate-900 dark:text-white placeholder:text-slate-400"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
       </div>
       
       <div className="flex-1 overflow-y-auto p-4 space-y-4 pb-24">
          <div className="flex justify-between items-center mb-2 px-1">
             <h3 className="text-sm font-bold text-slate-500 dark:text-slate-400">Master Directory ({filteredFlats.length})</h3>
          </div>
          {filteredFlats.length === 0 ? (
             <div className="text-center p-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
                <Search size={40} className="mx-auto text-slate-300 mb-4" />
                <p className="text-slate-500 font-medium">No records found matching "{searchTerm}"</p>
             </div>
          ) : (
             <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
               {filteredFlats.map(flat => (
                 <div
                   key={flat.id}
                   className={`bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm hover:shadow-md transition-all overflow-hidden flex flex-col group ${isAuditor ? '' : 'cursor-pointer'}`}
                   onClick={() => { if (!isAuditor) handleSelectFlat(flat); }}
                 >
                    {/* Card Header (Flat & Status + 2W Sticker) */}
                    <div className="bg-slate-50 dark:bg-slate-800/50 p-4 border-b border-slate-100 dark:border-slate-800 flex justify-between items-center gap-2">
                       <div className="flex items-center space-x-3">
                          <div className="w-10 h-10 bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-400 rounded-xl flex items-center justify-center font-black shadow-sm shrink-0">
                             {flat.flatNumber.split('-')[1] || flat.flatNumber}
                          </div>
                          <div>
                             <h4 className="font-black text-slate-800 dark:text-white text-lg leading-tight">{flat.flatNumber}</h4>
                             <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider hidden sm:block">Continental Heights</p>
                          </div>
                       </div>
                       <div className="flex items-center space-x-2 shrink-0">
                          {flat.isRented ? (
                             <span className="bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-400 text-xs font-black px-2.5 py-1 rounded-full border border-orange-200 dark:border-orange-800/50 shadow-sm flex items-center">
                               <Home size={11} className="mr-1" /> Rented
                             </span>
                          ) : (
                             <span className="bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 text-xs font-black px-2.5 py-1 rounded-full border border-emerald-200 dark:border-emerald-800/50 shadow-sm flex items-center">
                               <User size={11} className="mr-1" /> Owner
                             </span>
                          )}
                          {flat.parking2WActive ? (
                            <span
                              title={`2W Parking Active • Sticker #${flat.parking2WStickerNo || 'N/A'}`}
                              className="px-2 h-7 rounded-full bg-amber-400 text-slate-950 font-black text-[10px] flex items-center justify-center shadow-sm border border-amber-500 shrink-0"
                            >
                              2W #{flat.parking2WStickerNo || 'ON'}
                            </span>
                          ) : (flat.parking2WStickerNo || flat.parkingStickerNo) ? (
                            <span
                              title={`Sticker #${flat.parking2WStickerNo || flat.parkingStickerNo} (2W Billing OFF)`}
                              className="px-2 h-7 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-[10px] flex items-center justify-center shrink-0"
                            >
                              #{flat.parking2WStickerNo || flat.parkingStickerNo}
                            </span>
                          ) : null}
                       </div>
                    </div>

                    {/* Card Body (Owner & Tenant Info) */}
                    <div className="p-4 space-y-4 flex-1">
                       <div className="flex items-start space-x-3">
                          <div className="p-2 bg-slate-50 dark:bg-slate-800 rounded-lg shrink-0 mt-0.5">
                             <User size={16} className="text-slate-400 dark:text-slate-500" />
                          </div>
                          <div className="flex-1">
                             <p className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-0.5">Owner</p>
                             <p className="font-semibold text-slate-800 dark:text-slate-200 break-words">{flat.ownerName || 'Not Specified'}</p>
                             {flat.mobile ? (
                                <div className="flex items-center text-sm font-medium text-slate-500 dark:text-slate-400 mt-1 hover:text-blue-600 transition-colors" onClick={(e) => { e.stopPropagation(); window.open(`tel:${flat.mobile}`); }}>
                                   <Phone size={12} className="mr-1.5" />
                                   {flat.mobile}
                                </div>
                             ) : (
                                <div className="flex items-center text-xs font-medium text-slate-400 mt-1 italic">No Number</div>
                             )}
                             {flat.email ? (
                                <a
                                   href={`mailto:${flat.email}`}
                                   onClick={(e) => e.stopPropagation()}
                                   className="flex items-center text-xs font-medium text-slate-500 dark:text-slate-400 mt-1 hover:text-blue-600 transition-colors break-all"
                                >
                                   <Mail size={12} className="mr-1.5 shrink-0" />
                                   {flat.email}
                                </a>
                             ) : (
                                <div className="flex items-center text-xs font-medium text-slate-400 mt-1 italic">
                                   <Mail size={12} className="mr-1.5 shrink-0 opacity-60" />
                                   No Email
                                </div>
                             )}
                          </div>
                       </div>

                       {flat.isRented && (
                          <>
                             <div className="h-px bg-slate-100 dark:bg-slate-800 w-full" />
                             <div className="flex items-start space-x-3">
                                <div className="p-2 bg-orange-50 dark:bg-orange-900/20 rounded-lg shrink-0 mt-0.5">
                                   <User size={16} className="text-orange-400" />
                                </div>
                                <div className="flex-1">
                                   <p className="text-xs font-bold text-orange-500/70 dark:text-orange-400/70 uppercase tracking-wider mb-0.5">Tenant</p>
                                   <p className="font-semibold text-slate-800 dark:text-slate-200 break-words">{flat.tenantName || 'Not Specified'}</p>
                                   {flat.tenantMobile ? (
                                      <div className="flex items-center text-sm font-medium text-slate-500 dark:text-slate-400 mt-1 hover:text-blue-600 transition-colors" onClick={(e) => { e.stopPropagation(); window.open(`tel:${flat.tenantMobile}`); }}>
                                         <Phone size={12} className="mr-1.5" />
                                         {flat.tenantMobile}
                                      </div>
                                   ) : (
                                      <div className="flex items-center text-xs font-medium text-slate-400 mt-1 italic">No Number</div>
                                   )}
                                </div>
                             </div>
                          </>
                       )}

                       {(flat.vehicle2WNumbers || flat.vehicle4WNumbers || (flat.vehicle2WCount || 0) > 0 || (flat.vehicle4WCount || 0) > 0) && (
                          <>
                             <div className="h-px bg-slate-100 dark:bg-slate-800 w-full" />
                             <div className="space-y-1.5">
                                {(flat.vehicle2WNumbers || (flat.vehicle2WCount || 0) > 0) && (
                                   <div className="flex items-center space-x-2 text-[11px] text-slate-600 dark:text-slate-300">
                                      <Bike size={13} className="text-violet-500 shrink-0" />
                                      <span className="font-mono font-bold tracking-wide">
                                         {flat.vehicle2WNumbers ? formatVehicleNumbers(flat.vehicle2WNumbers) : `${flat.vehicle2WCount} Wheeler(s)`}
                                      </span>
                                   </div>
                                )}
                                {(flat.vehicle4WNumbers || (flat.vehicle4WCount || 0) > 0) && (
                                   <div className="flex items-center space-x-2 text-[11px] text-slate-600 dark:text-slate-300">
                                      <Car size={13} className="text-emerald-500 shrink-0" />
                                      <span className="font-mono font-bold tracking-wide">
                                         {flat.vehicle4WNumbers ? formatVehicleNumbers(flat.vehicle4WNumbers) : `${flat.vehicle4WCount} Wheeler(s)`}
                                      </span>
                                   </div>
                                )}
                             </div>
                          </>
                       )}
                    </div>

                    {/* Card Footer */}
                    {!isAuditor && (
                      <div className="px-4 py-3 bg-slate-50/50 dark:bg-slate-800/30 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center opacity-0 group-hover:opacity-100 transition-opacity">
                         <span className="text-[10px] font-bold text-blue-500 uppercase flex items-center">
                            Tap to Edit <Edit2 size={10} className="ml-1" />
                         </span>
                      </div>
                    )}
                 </div>
               ))}
             </div>
          )}
       </div>
    </div>
  );

  // --- EDIT VIEW ---
  if (selectedFlatId) {
    return (
      <div className="flex flex-col h-full bg-slate-50 dark:bg-slate-950">
        {/* Header */}
        <div className="bg-white dark:bg-slate-900 px-4 py-3 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-20 flex justify-between items-center shadow-sm">
           <div className="flex items-center">
              <button onClick={() => setSelectedFlatId(null)} className="mr-3 text-slate-500 hover:text-slate-800 dark:hover:text-white">
                 <ArrowLeft size={24} />
              </button>
              <h2 className="text-lg font-bold text-slate-800 dark:text-white">Edit Flat Details</h2>
           </div>
           <button onClick={handleSave} className="text-blue-600 dark:text-blue-400 font-bold text-sm">Save</button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-6 pb-24">
          
          {/* Unit Info */}
          <section>
             <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-3">Unit Information</h3>
             <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">Flat Number</label>
                <div className="flex items-center px-4 py-3 bg-slate-50 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">
                   <Building size={18} className="mr-3" />
                   <span className="font-bold">{getFlatNumber()}</span>
                </div>
             </div>
          </section>

          {/* Owner Details */}
          <section>
             <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-3">Owner Details</h3>
             <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-4">
                <div>
                   <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">Owner Name</label>
                   <div className="relative">
                      <User size={18} className="absolute left-3 top-3.5 text-slate-400" />
                      <input 
                        type="text" 
                        value={ownerName}
                        onChange={(e) => setOwnerName(e.target.value)}
                        className="w-full pl-10 pr-4 py-3 border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-white bg-white dark:bg-slate-800"
                      />
                   </div>
                </div>
                <div>
                   <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">Owner Mobile</label>
                   <div className="relative">
                      <Phone size={18} className="absolute left-3 top-3.5 text-slate-400" />
                      <input 
                        type="tel" 
                        value={mobile}
                        onChange={(e) => setMobile(e.target.value)}
                        className="w-full pl-10 pr-4 py-3 border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-white bg-white dark:bg-slate-800"
                      />
                   </div>
                </div>
                <div>
                   <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">Owner Email ID</label>
                   <div className="relative">
                      <Mail size={18} className="absolute left-3 top-3.5 text-slate-400" />
                      <input 
                        type="email" 
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="e.g. owner@example.com"
                        className="w-full pl-10 pr-4 py-3 border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-white bg-white dark:bg-slate-800"
                      />
                   </div>
                </div>
             </div>
          </section>

          {/* Occupancy Status */}
          <section>
             <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-3">Occupancy Status</h3>
             <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex items-center justify-between p-3 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
                   <div className="flex items-center text-blue-800 dark:text-blue-300">
                      <div className="p-2 bg-white dark:bg-blue-900/50 rounded-full mr-3 shadow-sm">
                         <Home size={20} className="text-blue-600 dark:text-blue-400" />
                      </div>
                      <span className="font-bold">Is Flat Rented?</span>
                   </div>
                   <div 
                     className={`w-12 h-7 rounded-full p-1 cursor-pointer transition-colors ${isRented ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'}`}
                     onClick={() => setIsRented(!isRented)}
                   >
                      <div className={`w-5 h-5 bg-white rounded-full shadow-sm transform transition-transform ${isRented ? 'translate-x-5' : 'translate-x-0'}`}></div>
                   </div>
                </div>

                {isRented && (
                  <div className="space-y-4 pt-2 animate-in fade-in slide-in-from-top-2">
                     <div className="pl-4 border-l-2 border-blue-200 dark:border-blue-900/30 space-y-4">
                        <div>
                          <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">Tenant Name</label>
                          <input 
                            type="text" 
                            value={tenantName}
                            onChange={(e) => setTenantName(e.target.value)}
                            className="w-full px-4 py-3 border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-white bg-white dark:bg-slate-800"
                            placeholder="Enter tenant name"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">Tenant Mobile</label>
                          <input 
                            type="tel" 
                            value={tenantMobile}
                            onChange={(e) => setTenantMobile(e.target.value)}
                            className="w-full px-4 py-3 border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-white bg-white dark:bg-slate-800"
                            placeholder="Enter tenant mobile"
                          />
                        </div>
                     </div>
                  </div>
                )}
             </div>
          </section>

          {/* Parking & Vehicles */}
          <section>
             <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-3">Parking & Vehicles</h3>
             
             {/* 2 Wheelers */}
             <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 mb-4 space-y-3">
                <div className="flex items-center justify-between">
                   <div className="flex items-center text-slate-700 dark:text-slate-200 font-bold">
                      <Bike size={20} className="mr-2 text-violet-500" />
                      2 Wheelers &amp; Paid Sticker Billing
                   </div>
                   <div className="flex items-center space-x-3 bg-slate-50 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 p-1">
                      <button 
                        type="button"
                        onClick={() => setVehicle2WCount(Math.max(0, vehicle2WCount - 1))}
                        className="w-8 h-8 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-white dark:hover:bg-slate-700 hover:shadow-sm rounded transition-all"
                      >-</button>
                      <span className="font-bold w-4 text-center dark:text-white">{vehicle2WCount}</span>
                      <button 
                        type="button"
                        onClick={() => setVehicle2WCount(vehicle2WCount + 1)}
                        className="w-8 h-8 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-white dark:hover:bg-slate-700 hover:shadow-sm rounded transition-all"
                      >+</button>
                   </div>
                </div>

                {/* Active 2W Billing Toggle */}
                <div className="flex items-center justify-between p-3 bg-amber-50 dark:bg-amber-950/30 rounded-lg border border-amber-200/70 dark:border-amber-800/50">
                   <div>
                     <span className="font-bold text-xs text-amber-900 dark:text-amber-300 block">
                       2W Parking Sticker Billed (Rs. {billingSettings.parking2WRate}/mo)
                     </span>
                     <span className="text-[10px] text-amber-700/80 dark:text-amber-400/80">
                       Max 1 billed 2W sticker per flat. Only billed when ON.
                     </span>
                   </div>
                   <div 
                     className={`w-12 h-7 rounded-full p-1 cursor-pointer transition-colors shrink-0 ${parking2WActive ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-700'}`}
                     onClick={() => {
                       const next = !parking2WActive;
                       setParking2WActive(next);
                       if (next && !parking2WStartMonth) {
                         setParking2WStartMonth(billingSettings.parking2WEffectiveMonth || '2027-01');
                       }
                     }}
                   >
                      <div className={`w-5 h-5 bg-white rounded-full shadow-sm transform transition-transform ${parking2WActive ? 'translate-x-5' : 'translate-x-0'}`}></div>
                   </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                     <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1.5">2W Sticker Number</label>
                     <div className="relative">
                        <Tag size={16} className="absolute left-3 top-3.5 text-slate-400" />
                        <input 
                          type="text" 
                          value={parking2WStickerNo}
                          onChange={(e) => setParking2WStickerNo(e.target.value)}
                          placeholder="e.g. S-001"
                          className={`w-full pl-9 pr-4 py-2.5 border rounded-lg focus:ring-2 outline-none font-mono font-bold text-sm uppercase bg-white dark:bg-slate-800 ${
                            editDuplicate2WFlats.length > 0
                              ? 'border-red-500 text-red-700 dark:text-red-300 focus:ring-red-500'
                              : 'border-slate-300 dark:border-slate-700 text-slate-800 dark:text-white focus:ring-blue-500'
                          }`}
                        />
                     </div>
                     {editDuplicate2WFlats.length > 0 && (
                       <p className="mt-1 text-[11px] font-bold text-red-600 dark:text-red-400 flex items-center gap-1">
                         <AlertTriangle size={12} /> Duplicate 2W sticker also assigned to: {editDuplicate2WFlats.join(', ')}
                       </p>
                     )}
                     {parkingStickerNo && !parking2WStickerNo && (
                       <p className="mt-1 text-[10px] text-slate-400">Legacy sticker note: #{parkingStickerNo}</p>
                     )}
                  </div>

                  <div>
                     <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1.5">2W Vehicle No. (XXXX-XX-XXXX)</label>
                     <input 
                       type="text" 
                       value={vehicle2WNumbers}
                       onChange={(e) => setVehicle2WNumbers(formatVehicleInputLive(e.target.value))}
                       placeholder="e.g. MH01-ES-5796"
                       className="w-full px-4 py-2.5 border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-white font-mono text-sm uppercase bg-white dark:bg-slate-800"
                     />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                     <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1.5">2W Billing Start Month</label>
                     <input
                       type="month"
                       value={parking2WStartMonth}
                       onChange={(e) => setParking2WStartMonth(e.target.value)}
                       className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-bold text-slate-800 dark:text-white bg-white dark:bg-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
                     />
                  </div>
                  <div>
                     <div className="flex justify-between items-center mb-1.5">
                       <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase">Stop / Cancel After Month</label>
                       {parking2WEndMonth && (
                         <button type="button" onClick={() => setParking2WEndMonth('')} className="text-[10px] font-bold text-blue-600 hover:underline">Clear</button>
                       )}
                     </div>
                     <input
                       type="month"
                       value={parking2WEndMonth}
                       onChange={(e) => setParking2WEndMonth(e.target.value)}
                       className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-bold text-slate-800 dark:text-white bg-white dark:bg-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
                     />
                     <p className="text-[10px] text-slate-400 mt-1">Optional: Last month billed before cancellation.</p>
                  </div>
                </div>
             </div>

             {/* 4 Wheelers */}
             <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                   <div className="flex items-center flex-wrap gap-1.5 text-slate-700 dark:text-slate-200 font-bold">
                      <Car size={20} className="mr-1 text-emerald-500" />
                      4 Wheelers
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">Data Only (Rs. 0)</span>
                      <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${effective4WStickersUsed > TOTAL_4W_STICKERS ? 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300' : 'bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300'}`}>
                        {effective4WStickersUsed} / {TOTAL_4W_STICKERS} Stickers
                      </span>
                   </div>
                   <div className="flex items-center space-x-3 bg-slate-50 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 p-1">
                      <button 
                        type="button"
                        onClick={() => setVehicle4WCount(Math.max(0, vehicle4WCount - 1))}
                        className="w-8 h-8 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-white dark:hover:bg-slate-700 hover:shadow-sm rounded transition-all"
                      >-</button>
                      <span className="font-bold w-4 text-center dark:text-white">{vehicle4WCount}</span>
                      <button 
                        type="button"
                        onClick={() => setVehicle4WCount(vehicle4WCount + 1)}
                        className="w-8 h-8 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-white dark:hover:bg-slate-700 hover:shadow-sm rounded transition-all"
                      >+</button>
                   </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                     <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1.5">4W Sticker Number (Max {TOTAL_4W_STICKERS})</label>
                     <div className="relative">
                        <Tag size={16} className="absolute left-3 top-3.5 text-slate-400" />
                        <input 
                          type="text" 
                          value={parking4WStickerNo}
                          onChange={(e) => setParking4WStickerNo(e.target.value)}
                          placeholder="e.g. FW-001 to FW-026 (Optional)"
                          className={`w-full pl-9 pr-4 py-2.5 border rounded-lg focus:ring-2 outline-none font-mono font-bold text-sm uppercase bg-white dark:bg-slate-800 ${
                            editDuplicate4WFlats.length > 0 || effective4WStickersUsed > TOTAL_4W_STICKERS
                              ? 'border-red-500 text-red-700 dark:text-red-300 focus:ring-red-500'
                              : 'border-slate-300 dark:border-slate-700 text-slate-800 dark:text-white focus:ring-blue-500'
                          }`}
                        />
                     </div>
                     {editDuplicate4WFlats.length > 0 && (
                       <p className="mt-1 text-[11px] font-bold text-red-600 dark:text-red-400 flex items-center gap-1">
                         <AlertTriangle size={12} /> Duplicate 4W sticker on: {editDuplicate4WFlats.join(', ')}
                       </p>
                     )}
                     {effective4WStickersUsed > TOTAL_4W_STICKERS && (
                       <p className="mt-1 text-[11px] font-bold text-red-600 dark:text-red-400 flex items-center gap-1">
                         <AlertTriangle size={12} /> Only {TOTAL_4W_STICKERS} four-wheeler stickers are available ({other4WStickersCount} already allotted).
                       </p>
                     )}
                  </div>
                  <div>
                     <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1.5">4W Vehicle No. (XXXX-XX-XXXX)</label>
                     <input 
                       type="text" 
                       value={vehicle4WNumbers}
                       onChange={(e) => setVehicle4WNumbers(formatVehicleInputLive(e.target.value))}
                       placeholder="e.g. MH04-CD-9999"
                       className="w-full px-4 py-2.5 border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-slate-800 dark:text-white font-mono text-sm uppercase bg-white dark:bg-slate-800"
                     />
                  </div>
                </div>
             </div>
          </section>

          {/* Save Button Large */}
          <button
             onClick={handleSave}
             className="w-full bg-blue-600 text-white font-bold py-4 rounded-xl shadow-lg shadow-blue-200 dark:shadow-none active:scale-[0.98] transition-transform flex items-center justify-center"
          >
             <Save size={20} className="mr-2" />
             Save Changes
          </button>

        </div>
      </div>
    );
  }

  const renderParkingSetup = () => {
    const activeCount = state.flats.filter((f) => getEffectiveBulkRow(f).parking2WActive).length;
    const unsavedCount = Object.keys(bulkEdits).length;
    const rows = state.flats
      .filter((flat) => {
        const eff = getEffectiveBulkRow(flat);
        const stickerClean = eff.parking2WStickerNo.trim().toUpperCase();
        const isDup = stickerClean ? duplicateStickerMap.has(stickerClean) : false;
        if (parkingFilter === 'ACTIVE' && !eff.parking2WActive) return false;
        if (parkingFilter === 'DUPLICATES' && !isDup) return false;
        const q = searchTerm.trim().toLowerCase();
        if (!q) return true;
        return (
          flat.flatNumber.toLowerCase().includes(q) ||
          (flat.ownerName || '').toLowerCase().includes(q) ||
          eff.parking2WStickerNo.toLowerCase().includes(q) ||
          eff.vehicle2WNumbers.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.flatNumber.localeCompare(b.flatNumber));

    return (
      <div className="p-4 space-y-4 pb-28 max-w-6xl mx-auto">
        {bulkStatus && (
          <div className={`p-3.5 rounded-xl border flex items-start justify-between gap-3 text-xs font-semibold ${
            bulkStatus.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : bulkStatus.type === 'warning'
              ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
              : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800 text-red-800 dark:text-red-300'
          }`}>
            <div className="flex items-start gap-2">
              {bulkStatus.type === 'success' ? <CheckCircle2 size={16} className="shrink-0 mt-0.5" /> : <AlertTriangle size={16} className="shrink-0 mt-0.5" />}
              <span>{bulkStatus.text}</span>
            </div>
            <button onClick={() => setBulkStatus(null)} className="opacity-70 hover:opacity-100"><X size={14} /></button>
          </div>
        )}

        {duplicateStickerMap.size > 0 && (
          <div className="p-3.5 rounded-xl border border-red-200 dark:border-red-800/70 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-300 text-xs">
            <div className="font-black uppercase flex items-center gap-1.5 mb-1">
              <AlertTriangle size={15} />
              Duplicate 2W Sticker Warning ({duplicateStickerMap.size})
            </div>
            <p className="font-medium">
              {Array.from(duplicateStickerMap.entries()).map(([stk, fl]) => `${stk}: ${fl.join(', ')}`).join('  |  ')}
            </p>
          </div>
        )}

        {confirmDupSave && (
          <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs font-bold text-amber-900 dark:text-amber-200">
              Duplicate 2W sticker numbers were detected. Do you want to save anyway?
            </p>
            <div className="flex gap-2 shrink-0">
              <button onClick={() => setConfirmDupSave(false)} className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-bold">
                Fix Duplicates
              </button>
              <button onClick={() => commitBulkSave(true)} className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold">
                Save Anyway
              </button>
            </div>
          </div>
        )}

        {/* Top Stats + CSV Actions */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="grid grid-cols-3 gap-2">
            <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
              <p className="text-[10px] font-bold uppercase text-slate-400">Active 2W</p>
              <p className="text-xl font-black text-amber-600 dark:text-amber-400">{activeCount} <span className="text-xs font-bold text-slate-400">/ {state.flats.length}</span></p>
            </div>
            <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
              <p className="text-[10px] font-bold uppercase text-slate-400">Monthly Rev</p>
              <p className="text-xl font-black text-emerald-600 dark:text-emerald-400">Rs. {(activeCount * billingSettings.parking2WRate).toLocaleString('en-IN')}</p>
            </div>
            <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
              <p className="text-[10px] font-bold uppercase text-slate-400">Duplicates</p>
              <p className={`text-xl font-black ${duplicateStickerMap.size > 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-600 dark:text-slate-300'}`}>{duplicateStickerMap.size}</p>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={downloadParkingStickerSampleCsv}
              className="flex items-center space-x-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download size={14} />
              <span>CSV Template</span>
            </button>
            {isAuditor ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 text-xs font-bold">
                <Lock size={13} /> Read-Only Access
              </span>
            ) : (
              <>
                <div className="relative">
                  <input
                    ref={parkingCsvRef}
                    type="file"
                    accept=".csv"
                    onChange={handleParkingCsvUpload}
                    className="hidden"
                    id="parking-2w-csv"
                  />
                  <label
                    htmlFor="parking-2w-csv"
                    className="flex items-center space-x-1.5 px-3 py-2 rounded-lg bg-slate-800 dark:bg-black text-white text-xs font-bold cursor-pointer hover:bg-slate-900"
                  >
                    <Upload size={14} />
                    <span>Upload CSV</span>
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() => commitBulkSave(false)}
                  className={`flex items-center space-x-1.5 px-4 py-2 rounded-lg text-xs font-black text-white shadow-sm transition-colors ${
                    unsavedCount > 0 ? 'bg-blue-600 hover:bg-blue-700' : 'bg-slate-400 dark:bg-slate-700'
                  }`}
                >
                  <Save size={14} />
                  <span>Save Changes{unsavedCount > 0 ? ` (${unsavedCount})` : ''}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Search & Filter */}
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 text-slate-400" size={16} />
            <input
              type="text"
              placeholder="Search flat, owner, 2W sticker, or vehicle no..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="flex bg-white dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-800 gap-1">
            {([
              { id: 'ALL', label: `All (${state.flats.length})` },
              { id: 'ACTIVE', label: `Active (${activeCount})` },
              { id: 'DUPLICATES', label: `Duplicates (${duplicateStickerMap.size})` },
            ] as const).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setParkingFilter(f.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  parkingFilter === f.id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Bulk Table */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-900 dark:bg-slate-800 text-white text-[10px] font-black uppercase tracking-wider">
                <th className="py-3 px-3">Flat / Owner</th>
                <th className="py-3 px-3 text-center">2W Billed</th>
                <th className="py-3 px-3">2W Sticker #</th>
                <th className="py-3 px-3">2W Vehicle No.</th>
                <th className="py-3 px-3">Start Month</th>
                <th className="py-3 px-3">Stop Month</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((flat) => {
                const eff = getEffectiveBulkRow(flat);
                const cleanStk = eff.parking2WStickerNo.trim().toUpperCase();
                const isDup = Boolean(cleanStk && duplicateStickerMap.has(cleanStk));
                const isModified = Boolean(bulkEdits[flat.id]);
                return (
                  <tr key={flat.id} className={isModified ? 'bg-blue-50/40 dark:bg-blue-950/20' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'}>
                    <td className="py-2.5 px-3">
                      <div className="font-black text-slate-800 dark:text-white flex items-center gap-1.5">
                        {flat.flatNumber}
                        {flat.isRented && <span className="text-[9px] px-1.5 py-0.5 rounded bg-orange-100 text-orange-700 font-bold">Rented</span>}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[160px]">{flat.ownerName || '-'}</div>
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={eff.parking2WActive}
                        disabled={isAuditor}
                        onChange={(e) => updateBulkRow(flat, { parking2WActive: e.target.checked })}
                        className="w-4 h-4 accent-amber-500 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="text"
                        value={eff.parking2WStickerNo}
                        disabled={isAuditor}
                        onChange={(e) => updateBulkRow(flat, { parking2WStickerNo: e.target.value })}
                        placeholder="e.g. S-001"
                        className={`w-28 px-2 py-1.5 rounded-lg border font-mono font-bold uppercase text-xs outline-none disabled:opacity-70 ${
                          isDup
                            ? 'border-red-500 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                            : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white'
                        }`}
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="text"
                        value={eff.vehicle2WNumbers}
                        disabled={isAuditor}
                        onChange={(e) => updateBulkRow(flat, { vehicle2WNumbers: formatVehicleInputLive(e.target.value) })}
                        placeholder="MH01-AB-1234"
                        className="w-36 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono uppercase text-xs text-slate-900 dark:text-white outline-none disabled:opacity-70"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="month"
                        value={eff.parking2WStartMonth}
                        disabled={isAuditor}
                        onChange={(e) => updateBulkRow(flat, { parking2WStartMonth: e.target.value })}
                        className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white outline-none disabled:opacity-70"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="month"
                        value={eff.parking2WEndMonth}
                        disabled={isAuditor}
                        onChange={(e) => updateBulkRow(flat, { parking2WEndMonth: e.target.value })}
                        className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white outline-none disabled:opacity-70"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  // --- MAIN CONTAINER ---
  return (
    <div className="flex flex-col h-full bg-slate-50 dark:bg-slate-950">
       
       {/* Tab Switcher */}
       <div className="bg-white dark:bg-slate-900 px-4 py-2 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-10 shadow-sm transition-colors">
          <div className="flex justify-between items-center mb-2">
             <h2 className="text-xl font-bold text-slate-800 dark:text-white">Flat Master</h2>
          </div>
          <div className="flex bg-slate-100 dark:bg-slate-800 rounded-lg p-1 gap-1">
             <button 
               onClick={() => setViewMode('DASHBOARD')}
               className={`flex-1 py-1.5 rounded-md text-xs sm:text-sm font-bold flex items-center justify-center transition-all ${viewMode === 'DASHBOARD' ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300'}`}
             >
                <LayoutDashboard size={15} className="mr-1.5" />
                Overview
             </button>
             <button 
               onClick={() => setViewMode('LIST')}
               className={`flex-1 py-1.5 rounded-md text-xs sm:text-sm font-bold flex items-center justify-center transition-all ${viewMode === 'LIST' ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300'}`}
             >
                <List size={15} className="mr-1.5" />
                All Flats
             </button>
             <button 
               onClick={() => setViewMode('PARKING_SETUP')}
               className={`flex-1 py-1.5 rounded-md text-xs sm:text-sm font-bold flex items-center justify-center transition-all ${viewMode === 'PARKING_SETUP' ? 'bg-white dark:bg-slate-700 text-amber-600 dark:text-amber-400 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300'}`}
             >
                <Bike size={15} className="mr-1.5" />
                2W Parking Setup
             </button>
          </div>
       </div>

       <div className="flex-1 overflow-y-auto">
          {viewMode === 'DASHBOARD' ? renderDashboard() : viewMode === 'PARKING_SETUP' ? renderParkingSetup() : renderList()}
       </div>

    </div>
  );
};

export default FlatMaster;
