import React, { useEffect, useMemo, useState } from 'react';
import { Flat } from '../types';
import { fetchParkingDirectory } from '../services/storageService';
import { Bike, Car, Home, RefreshCw, Search, ShieldCheck, User } from 'lucide-react';

const SecurityParkingView: React.FC = () => {
  const [flats, setFlats] = useState<Flat[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMode, setFilterMode] = useState<'ALL' | '2W_ACTIVE' | '4W' | 'RENTED'>('ALL');

  const loadDirectory = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchParkingDirectory();
      setFlats(list);
    } catch (err: any) {
      setError(err?.message || 'Unable to load parking register');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDirectory();
  }, []);

  const filteredFlats = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return flats.filter((f) => {
      if (filterMode === '2W_ACTIVE' && !f.parking2WActive) return false;
      if (filterMode === '4W' && !((f.parking4WStickerNo || '').trim() || (f.vehicle4WNumbers || '').trim() || (f.vehicle4WCount || 0) > 0)) {
        return false;
      }
      if (filterMode === 'RENTED' && !f.isRented) return false;
      if (!q) return true;
      return (
        f.flatNumber.toLowerCase().includes(q) ||
        (f.ownerName || '').toLowerCase().includes(q) ||
        (f.tenantName || '').toLowerCase().includes(q) ||
        (f.parking2WStickerNo || '').toLowerCase().includes(q) ||
        (f.parking4WStickerNo || '').toLowerCase().includes(q) ||
        (f.vehicle2WNumbers || '').toLowerCase().includes(q) ||
        (f.vehicle4WNumbers || '').toLowerCase().includes(q)
      );
    });
  }, [flats, searchTerm, filterMode]);

  const counts = useMemo(() => {
    const active2W = flats.filter((f) => f.parking2WActive).length;
    const active4W = flats.filter((f) => Boolean((f.parking4WStickerNo || '').trim() || (f.vehicle4WNumbers || '').trim())).length;
    return { total: flats.length, active2W, active4W };
  }, [flats]);

  return (
    <div className="p-4 space-y-4 pb-24 bg-slate-50 dark:bg-slate-950 min-h-full">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck size={20} className="text-amber-500" />
            <span>Gate Security Parking Lookup</span>
          </h2>
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Verify stickers, vehicle plate numbers & resident occupancy (read-only)
          </p>
        </div>
        <button
          onClick={loadDirectory}
          disabled={loading}
          className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          title="Refresh parking list"
        >
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {/* Quick Counts */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800 text-center">
          <p className="text-[10px] font-bold uppercase text-slate-400">Total Flats</p>
          <p className="text-lg font-black text-slate-900 dark:text-white">{counts.total}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800 text-center">
          <p className="text-[10px] font-bold uppercase text-indigo-500">2W Active</p>
          <p className="text-lg font-black text-indigo-600 dark:text-indigo-400">{counts.active2W}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800 text-center">
          <p className="text-[10px] font-bold uppercase text-amber-500">4W Records</p>
          <p className="text-lg font-black text-amber-600 dark:text-amber-400">{counts.active4W}</p>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2.5">
        <div className="relative">
          <Search size={17} className="absolute left-3.5 top-3 text-slate-400" />
          <input
            type="text"
            placeholder="Search flat #, sticker #, vehicle plate, or resident..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-amber-500"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {([
            ['ALL', `All (${flats.length})`],
            ['2W_ACTIVE', '2W Active'],
            ['4W', '4W Cars'],
            ['RENTED', 'Tenants'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setFilterMode(key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                filterMode === key
                  ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs font-bold">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-12 text-center text-xs font-semibold text-slate-400">Loading parking directory...</div>
      ) : filteredFlats.length === 0 ? (
        <div className="py-12 text-center text-xs font-semibold text-slate-400">No matching parking records found.</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredFlats.map((flat) => (
            <div
              key={flat.id}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 shadow-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">{flat.flatNumber}</h3>
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">{flat.ownerName || 'Resident'}</p>
                </div>
                {flat.isRented ? (
                  <span className="px-2.5 py-1 rounded-lg bg-orange-100 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300 text-[10px] font-black flex items-center gap-1">
                    <Home size={11} /> Tenant
                  </span>
                ) : (
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[10px] font-black flex items-center gap-1">
                    <User size={11} /> Owner
                  </span>
                )}
              </div>

              {flat.isRented && flat.tenantName && (
                <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                  Tenant: {flat.tenantName}
                </p>
              )}

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-semibold">
                    <Bike size={14} className="text-violet-500" />
                    2W Sticker #{flat.parking2WStickerNo || '-'}
                  </span>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-black ${flat.parking2WActive ? 'bg-amber-400 text-slate-950' : 'bg-slate-100 dark:bg-slate-800 text-slate-500'}`}>
                    {flat.parking2WActive ? 'ACTIVE' : 'OFF'}
                  </span>
                </div>
                {flat.vehicle2WNumbers && (
                  <p className="font-mono font-bold text-[11px] text-slate-700 dark:text-slate-200 pl-5">
                    {flat.vehicle2WNumbers}
                  </p>
                )}

                {(flat.parking4WStickerNo || flat.vehicle4WNumbers) && (
                  <>
                    <div className="flex items-center justify-between pt-1">
                      <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-semibold">
                        <Car size={14} className="text-emerald-500" />
                        4W Sticker {flat.parking4WStickerNo ? `#${flat.parking4WStickerNo}` : 'Record'}
                      </span>
                    </div>
                    {flat.vehicle4WNumbers && (
                      <p className="font-mono font-bold text-[11px] text-slate-700 dark:text-slate-200 pl-5">
                        {flat.vehicle4WNumbers}
                      </p>
                    )}
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default SecurityParkingView;
