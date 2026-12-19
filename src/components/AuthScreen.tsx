import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Lock,
  Phone,
  ShieldCheck,
  Ticket,
  User as UserIcon,
  Wrench,
  Eye,
  EyeOff,
} from 'lucide-react';
import { isPromotedAdmin, type AppSettings, type UserProfile } from '../types';
import {
  fetchDbConfigStatus,
  loginCustomer,
  normalizeMobileNumber,
  registerCustomer,
  validateSignupMobile,
  verifyAdminCredentials,
  type DbConfigStatus,
} from '../lib/database';
import { BrandLogo } from './BrandLogo';

interface AuthScreenProps {
  settings: AppSettings;
  initialInviteCode?: string;
  onAuthenticated: (user: UserProfile) => void;
  onTriggerDirectAdmin: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function AuthScreen({
  settings,
  initialInviteCode = '',
  onAuthenticated,
  onTriggerDirectAdmin,
  onNotify,
}: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>(() =>
    initialInviteCode ? 'register' : 'login'
  );
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [inviteCode, setInviteCode] = useState(initialInviteCode);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [dbStatus, setDbStatus] = useState<DbConfigStatus | null>(null);

  useEffect(() => {
    if (initialInviteCode) {
      setMode('register');
      setInviteCode(initialInviteCode);
      setFormError(null);
    }
  }, [initialInviteCode]);

  useEffect(() => {
    let cancelled = false;
    void fetchDbConfigStatus().then((status) => {
      if (!cancelled && status) setDbStatus(status);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const texts = settings.contentFolders?.landingAuthTexts;
  const warnings = settings.contentFolders?.warningsSupportTexts;
  const supportHandle = settings.customerServiceContact || '@Aalia211';

  const normalizedPreview =
    mode === 'register' && identifier.trim() ? normalizeMobileNumber(identifier) : '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);

    setSubmitting(true);
    try {
      // Exclusive Admin Login check (works even during maintenance mode)
      if (await verifyAdminCredentials(identifier, password)) {
        onNotify('Admin access verified.');
        onTriggerDirectAdmin();
        return;
      }

      if (mode === 'register') {
        if (settings.maintenanceMode) {
          const maintMsg = warnings?.maintenanceTitle || 'App is currently in maintenance.';
          setFormError(maintMsg);
          onNotify(maintMsg, 'info');
          return;
        }
        const mobileCheck = validateSignupMobile(identifier);
        if (!mobileCheck.valid) {
          const msg =
            mobileCheck.error ||
            'Mobile number must start with 03 and contain exactly 11 digits (e.g. 03XXXXXXXXX).';
          setFormError(msg);
          onNotify(msg, 'error');
          return;
        }
        if (!password || password.length < 6) {
          const msg = 'Password must be at least 6 characters long.';
          setFormError(msg);
          onNotify(msg, 'error');
          return;
        }
      }

      if (mode === 'login') {
        const user = await loginCustomer(identifier, password);
        const promotedAdmin = isPromotedAdmin(user);
        if (settings.maintenanceMode && !promotedAdmin) {
          const maintMsg = warnings?.maintenanceTitle || 'App is currently in maintenance.';
          setFormError(maintMsg);
          onNotify(maintMsg, 'info');
          return;
        }
        onNotify(
          promotedAdmin && settings.maintenanceMode
            ? `Welcome back, ${user.uid}! Admin maintenance bypass active.`
            : promotedAdmin
            ? `Welcome back, ${user.uid} (Admin)!`
            : `Welcome back, ${user.uid}!`
        );
        onAuthenticated(user);
      } else {
        const user = await registerCustomer({
          phone: identifier,
          password,
          fullName,
          inviteCode,
        });
        onNotify(
          `Account created (${user.uid}) · Signup Bonus ${settings.signupBonus || 350} PKR credited!`
        );
        onAuthenticated(user);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      setFormError(msg);
      onNotify(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#fbf5f6] flex flex-col justify-center py-8 px-4">
      <div className="max-w-md w-full mx-auto space-y-5">
        {/* Brand Header */}
        <div className="text-center space-y-2.5">
          <div className="flex justify-center">
            <BrandLogo
              src={settings.heroImage}
              sizeClass="w-16 h-16 shadow-lg shadow-[#c81e3a]/20 ring-4 ring-white"
              alt={settings.appName}
            />
          </div>
          <div>
            <h1 className="text-2xl font-display font-extrabold text-[#1f1216] tracking-tight">
              {texts?.headline || settings.appName}
            </h1>
            <p className="text-xs sm:text-sm text-[#7d5c65] mt-1">
              {texts?.subheadline || 'PKR & BEP-20 USDT P2P Settlement Platform'}
            </p>
          </div>
          <p className="text-xs font-semibold text-[#c81e3a]">
            {texts?.bonusHighlight || `Signup Bonus ${settings.signupBonus || 350} PKR`} · 1 USDT ={' '}
            <span className="font-mono-num">{settings.usdtRate || 299} PKR</span>
          </p>
        </div>

        {/* Server Firebase RTDB Connection Banner (only visible if config/connection check reports an issue) */}
        {dbStatus && !dbStatus.configured && (
          <div
            role="status"
            className="bg-rose-50 border border-rose-300 rounded-2xl p-4 space-y-1.5"
          >
            <div className="flex items-center gap-2 text-[#9f122a] font-bold text-sm">
              <AlertCircle className="w-4 h-4 shrink-0 text-[#c81e3a]" />
              <span>Firebase Realtime Database Connection Issue</span>
            </div>
            <p className="text-xs text-[#7d2434] leading-relaxed break-words">
              {dbStatus.issue ||
                'Configure FIREBASE_DATABASE_URL on your server / Vercel Environment Variables so Sign In and live RTDB nodes connect.'}
            </p>
            <p className="text-[11px] font-mono-num text-[#9f122a] break-all">
              Target RTDB: {dbStatus.databaseUrl || dbStatus.database}
            </p>
          </div>
        )}

        {/* Maintenance Alert if Active */}
        {settings.maintenanceMode && (
          <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
              <Wrench className="w-4 h-4 shrink-0" />
              <span>{warnings?.maintenanceTitle || 'App in Maintenance'}</span>
            </div>
            <p className="text-xs text-amber-900 leading-relaxed">
              {settings.maintenanceMessage || warnings?.maintenanceSubtitle}
            </p>
            <p className="text-[11px] text-amber-800">
              Regular user login is paused during maintenance. Support:{' '}
              <span className="font-mono-num font-bold">{supportHandle}</span>
            </p>
          </div>
        )}

        {/* Auth Card */}
        <div className="fintech-card rounded-3xl p-5 sm:p-6 space-y-5">
          {/* Mode Switch */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#fbf5f6] border border-[#f2e4e7] rounded-2xl">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setFormError(null);
              }}
              className={`h-10 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
                mode === 'login'
                  ? 'bg-white text-[#c81e3a] shadow-xs border border-[#f2e4e7]'
                  : 'text-[#7d5c65] hover:text-[#1f1216]'
              }`}
            >
              {texts?.loginButton || 'Sign In'}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setFormError(null);
              }}
              className={`h-10 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
                mode === 'register'
                  ? 'bg-white text-[#c81e3a] shadow-xs border border-[#f2e4e7]'
                  : 'text-[#7d5c65] hover:text-[#1f1216]'
              }`}
            >
              {texts?.registerButton || 'Create Account'}
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1.5">
                  Full Name (Optional)
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-[#8f6c75] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => {
                      setFullName(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    placeholder="Your display name"
                    className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-sm text-[#1f1216] focus:outline-none focus:border-[#c81e3a]"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#4b3138] mb-1.5">
                {mode === 'login' ? 'Phone Number' : 'Mobile Phone Number (03XXXXXXXXX)'}
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-[#8f6c75] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  inputMode={mode === 'register' ? 'tel' : 'text'}
                  required
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="03XXXXXXXXX"
                  autoComplete="username"
                  className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-sm font-mono-num text-[#1f1216] focus:outline-none focus:border-[#c81e3a]"
                />
              </div>
              {mode === 'register' && (
                <p className="text-[11px] text-[#7d5c65] mt-1">
                  Must start with <span className="font-mono-num font-semibold">03</span> and be
                  exactly <span className="font-mono-num font-semibold">11</span> digits
                  {normalizedPreview ? (
                    <span
                      className={`ml-1.5 font-mono-num font-semibold ${
                        /^03\d{9}$/.test(normalizedPreview)
                          ? 'text-emerald-700'
                          : 'text-[#c81e3a]'
                      }`}
                    >
                      ({normalizedPreview.length}/11)
                    </span>
                  ) : null}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#4b3138] mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#8f6c75] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={mode === 'register' ? 6 : undefined}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder={mode === 'register' ? 'Minimum 6 characters' : 'Enter password'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  className="w-full h-11 pl-10 pr-11 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-sm text-[#1f1216] focus:outline-none focus:border-[#c81e3a]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-[#8f6c75] hover:text-[#1f1216]"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {mode === 'register' && (
                <p className="text-[11px] text-[#7d5c65] mt-1">
                  Minimum <span className="font-mono-num font-semibold">6</span> characters required
                  {password.length > 0 ? (
                    <span
                      className={`ml-1.5 font-mono-num font-semibold ${
                        password.length >= 6 ? 'text-emerald-700' : 'text-[#c81e3a]'
                      }`}
                    >
                      ({password.length}/6+)
                    </span>
                  ) : null}
                </p>
              )}
            </div>

            {mode === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1.5">
                  Invite Code (Optional)
                </label>
                <div className="relative">
                  <Ticket className="w-4 h-4 text-[#8f6c75] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                    placeholder="UPXXXXXX"
                    className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-sm font-mono-num uppercase text-[#1f1216] focus:outline-none focus:border-[#c81e3a]"
                  />
                </div>
                <p className="text-[11px] text-[#7d5c65] mt-1">
                  {texts?.inviteHint || 'Enter referral invite code to link your team upline'}
                </p>
              </div>
            )}

            {formError && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-[#9f122a] flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#c81e3a]" />
                <div className="space-y-1">
                  <p className="font-medium leading-snug">{formError}</p>
                  {mode === 'register' &&
                    formError.toLowerCase().includes('already registered') && (
                      <button
                        type="button"
                        onClick={() => {
                          setMode('login');
                          setFormError(null);
                        }}
                        className="font-bold text-[#c81e3a] underline hover:opacity-80"
                      >
                        Switch to Sign In
                      </button>
                    )}
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="tap-ripple w-full h-12 rounded-xl bg-[#c81e3a] hover:bg-[#a9162f] text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-md shadow-[#c81e3a]/20 disabled:opacity-60"
            >
              <span>
                {submitting
                  ? 'Please wait...'
                  : mode === 'login'
                  ? texts?.loginButton || 'Sign In'
                  : `${texts?.registerButton || 'Create Account'} (+${settings.signupBonus || 350} PKR)`}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="pt-2 border-t border-[#f2e4e7] flex items-center justify-between text-[11px] text-[#7d5c65]">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              Encrypted Wallet Sync
            </span>
            <a
              href={settings.customerServiceLink || 'https://t.me/Aalia211'}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#c81e3a] hover:underline"
            >
              Support {supportHandle}
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
