import React, { useState } from 'react';
import { UserProfile } from '../types';
import { loginUser, setupInitialAdmin } from '../services/storageService';
import { Eye, EyeOff, Lock, User as UserIcon, ShieldCheck, AlertCircle, LogIn } from 'lucide-react';

interface LoginScreenProps {
  hasUsers: boolean;
  onAuthenticated: (user: UserProfile) => void;
}

const LoginScreen: React.FC<LoginScreenProps> = ({ hasUsers, onAuthenticated }) => {
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [designation, setDesignation] = useState('Society Admin');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!hasUsers) {
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setLoading(true);
    try {
      const user = hasUsers
        ? await loginUser(username.trim(), password)
        : await setupInitialAdmin({
            username: username.trim(),
            fullName: fullName.trim() || 'Society Admin',
            designation: designation.trim(),
            password,
          });
      onAuthenticated(user);
    } catch (err: any) {
      setError(err?.message || 'Authentication failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-gradient-to-br from-slate-950 via-[#1f2125] to-slate-950 text-white">
      <div className="w-full max-w-md bg-slate-900/90 backdrop-blur-xl border border-amber-500/20 rounded-3xl p-7 shadow-2xl space-y-6">
        {/* 3D Gold Emblem Header */}
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-24 h-24 rounded-2xl overflow-hidden shadow-lg shadow-black/60 ring-1 ring-amber-400/30 bg-[#282a2d] flex items-center justify-center">
            <img
              src="/logo-3d.png"
              alt="Continental Heights Emblem"
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <h1 className="text-lg font-black tracking-tight uppercase text-white">
              Continental Heights B Wing
            </h1>
            <p className="text-[11px] font-bold tracking-[0.22em] uppercase text-amber-400 mt-0.5">
              {hasUsers ? 'Society Accounts Portal' : 'Initial Admin Setup'}
            </p>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs font-semibold">
            <AlertCircle size={16} className="shrink-0 mt-0.5 text-red-400" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {!hasUsers && (
            <>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                  Admin Full Name
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Society Treasurer"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-800/80 border border-slate-700 text-white text-sm font-medium outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                  Designation
                </label>
                <input
                  type="text"
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  placeholder="Treasurer / Admin"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-800/80 border border-slate-700 text-white text-sm font-medium outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
              User ID
            </label>
            <div className="relative">
              <UserIcon size={16} className="absolute left-3.5 top-3 text-slate-400" />
              <input
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter your User ID"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-800/80 border border-slate-700 text-white text-sm font-semibold outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock size={16} className="absolute left-3.5 top-3 text-slate-400" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete={hasUsers ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full pl-10 pr-11 py-2.5 rounded-xl bg-slate-800/80 border border-slate-700 text-white text-sm font-semibold outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-2.5 p-1 text-slate-400 hover:text-white transition-colors"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {!hasUsers && (
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                Confirm Password
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-800/80 border border-slate-700 text-white text-sm font-semibold outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 font-black text-sm tracking-wide uppercase shadow-lg shadow-amber-500/20 transition-all flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {hasUsers ? <LogIn size={18} /> : <ShieldCheck size={18} />}
            <span>{loading ? 'Please wait...' : hasUsers ? 'Sign In' : 'Create Admin Account'}</span>
          </button>
        </form>

        <div className="pt-3 border-t border-slate-800 text-center">
          <p className="text-[10px] text-slate-400 leading-relaxed">
            Authorized Access Only • Roles: Admin, Office Manager, Committee Auditor, Gate Security
          </p>
        </div>
      </div>
    </div>
  );
};

export default LoginScreen;
