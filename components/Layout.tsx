import React from 'react';
import { UserProfile, ViewState } from '../types';
import {
  LayoutDashboard,
  IndianRupee,
  FileText,
  Settings,
  Wallet,
  Building,
  CalendarDays,
  Users,
  Cloud,
  CloudOff,
  RefreshCw,
  LogOut,
  Shield,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface LayoutProps {
  children: React.ReactNode;
  currentView: ViewState;
  setView: (view: ViewState) => void;
  syncStatus?: 'IDLE' | 'SYNCING' | 'SYNCED' | 'ERROR';
  currentUser: UserProfile;
  onLogout: () => void;
}

const ROLE_LABEL: Record<UserProfile['role'], string> = {
  ADMIN: 'Admin',
  MANAGER: 'Manager',
  AUDITOR: 'Auditor',
  SECURITY: 'Security',
};

const Layout: React.FC<LayoutProps> = ({
  children,
  currentView,
  setView,
  syncStatus = 'IDLE',
  currentUser,
  onLogout,
}) => {
  const allNavItems = [
    {
      id: 'DASHBOARD',
      icon: LayoutDashboard,
      label: 'Dash',
      activeColor: 'text-indigo-600 dark:text-indigo-400',
      activeBg: 'bg-indigo-50 dark:bg-indigo-900/30',
      roles: ['ADMIN', 'MANAGER', 'AUDITOR'],
    },
    {
      id: 'PAYMENT',
      icon: IndianRupee,
      label: 'Collect',
      activeColor: 'text-emerald-600 dark:text-emerald-400',
      activeBg: 'bg-emerald-50 dark:bg-emerald-900/30',
      roles: ['ADMIN', 'MANAGER'],
    },
    {
      id: 'FLATS',
      icon: Building,
      label: 'Flats',
      activeColor: 'text-orange-500 dark:text-orange-400',
      activeBg: 'bg-orange-50 dark:bg-orange-900/30',
      roles: ['ADMIN', 'MANAGER', 'AUDITOR'],
    },
    {
      id: 'SECURITY_PARKING',
      icon: Shield,
      label: 'Parking',
      activeColor: 'text-amber-600 dark:text-amber-400',
      activeBg: 'bg-amber-50 dark:bg-amber-900/30',
      roles: ['SECURITY'],
    },
    {
      id: 'HALL_BOOKING',
      icon: CalendarDays,
      label: 'Hall',
      activeColor: 'text-purple-600 dark:text-purple-400',
      activeBg: 'bg-purple-50 dark:bg-purple-900/30',
      roles: ['ADMIN', 'MANAGER', 'AUDITOR'],
    },
    {
      id: 'ACCOUNTS',
      icon: Wallet,
      label: 'Accounts',
      activeColor: 'text-pink-500 dark:text-pink-400',
      activeBg: 'bg-pink-50 dark:bg-pink-900/30',
      roles: ['ADMIN', 'MANAGER', 'AUDITOR'],
    },
    {
      id: 'VENDORS',
      icon: Users,
      label: 'Vendors',
      activeColor: 'text-teal-600 dark:text-teal-400',
      activeBg: 'bg-teal-50 dark:bg-teal-900/30',
      roles: ['ADMIN', 'MANAGER', 'AUDITOR'],
    },
    {
      id: 'REPORTS',
      icon: FileText,
      label: 'Reports',
      activeColor: 'text-sky-600 dark:text-sky-400',
      activeBg: 'bg-sky-50 dark:bg-sky-900/30',
      roles: ['ADMIN', 'MANAGER', 'AUDITOR'],
    },
  ];

  const navItems = allNavItems.filter((item) => item.roles.includes(currentUser.role));

  return (
    <div className="flex flex-col h-screen bg-slate-50 dark:bg-slate-950 transition-colors duration-200">
      <header className="bg-white/85 dark:bg-slate-900/85 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3 py-2.5 sticky top-0 z-20 flex justify-between items-center shadow-sm gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-9 h-9 rounded-xl overflow-hidden bg-[#282a2d] ring-1 ring-amber-400/30 shadow-sm shrink-0">
            <img src="/logo-3d.png" alt="Logo" className="w-full h-full object-cover" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white tracking-tight uppercase leading-tight truncate">
              Continental Heights B Wing
            </h1>
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase leading-tight">
              <span className="text-amber-600 dark:text-amber-400 truncate max-w-[140px]">
                {currentUser.fullName}
              </span>
              <span className="text-slate-400">•</span>
              <span className="text-blue-600 dark:text-blue-400">{ROLE_LABEL[currentUser.role]}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <div className="w-6 flex items-center justify-center" title={`Sync Status: ${syncStatus}`}>
            {syncStatus === 'SYNCING' && <RefreshCw className="animate-spin text-blue-500" size={16} />}
            {syncStatus === 'SYNCED' && <Cloud className="text-green-500" size={16} />}
            {syncStatus === 'ERROR' && <CloudOff className="text-red-500" size={16} />}
          </div>
          <PWAInstallButton variant="compact" />
          <button
            onClick={() => setView('SETTINGS')}
            title="Settings & Password"
            className={`w-8 h-8 flex items-center justify-center rounded-full transition-all duration-300 ${
              currentView === 'SETTINGS'
                ? 'bg-slate-900 dark:bg-black text-white rotate-90 shadow-md'
                : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200'
            }`}
          >
            <Settings size={18} />
          </button>
          <button
            onClick={onLogout}
            title="Sign Out"
            className="w-8 h-8 flex items-center justify-center rounded-full text-slate-500 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 dark:hover:text-red-400 transition-colors"
          >
            <LogOut size={17} />
          </button>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto no-scrollbar pb-24">{children}</main>

      <nav className="fixed bottom-0 w-full bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 pb-safe z-30 shadow-[0_-8px_30px_rgba(0,0,0,0.04)] dark:shadow-none transition-colors duration-200 overflow-x-auto no-scrollbar">
        <div className="flex min-w-max px-2 py-2">
          {navItems.map((item) => {
            const isActive = currentView === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setView(item.id as ViewState)}
                className={`group flex flex-col items-center justify-center w-16 py-1.5 rounded-xl transition-all duration-300 ease-in-out relative overflow-hidden flex-shrink-0 ${
                  isActive
                    ? `${item.activeBg} ${item.activeColor}`
                    : 'text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-600 dark:hover:text-slate-300'
                }`}
              >
                <div
                  className={`transition-transform duration-300 ${
                    isActive ? 'scale-110 -translate-y-0.5' : 'group-hover:-translate-y-0.5'
                  }`}
                >
                  <item.icon size={20} strokeWidth={isActive ? 2.5 : 2} className={isActive ? 'drop-shadow-sm' : ''} />
                </div>
                <span
                  className={`text-[9px] font-bold mt-0.5 truncate max-w-full px-0.5 transition-all duration-300 ${
                    isActive ? 'opacity-100 translate-y-0' : 'opacity-70 group-hover:opacity-100'
                  }`}
                >
                  {item.label}
                </span>

                {isActive && (
                  <div
                    className={`absolute bottom-0.5 w-1 h-1 rounded-full ${item.activeColor
                      .split(' ')[0]
                      .replace('text-', 'bg-')} opacity-50`}
                  ></div>
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};

export default Layout;
