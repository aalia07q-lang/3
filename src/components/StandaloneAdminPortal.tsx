import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  XCircle,
  Trash2,
  RotateCcw,
  FolderOpen,
  Wrench,
  Image as ImageIcon,
  Upload,
  Save,
  RefreshCw,
  LogOut,
  Users,
  ShoppingBag,
  Repeat,
  Eye,
  EyeOff,
  X,
  Plus,
  Search,
  ChevronDown,
  Edit3,
  Wallet,
  Banknote,
  Clock,
  Zap,
  CreditCard,
  Copy,
  Check,
  History,
  Lock,
  UserPlus,
  ListPlus,
  MessageCircle,
  ShieldCheck,
  ShieldOff,
  ClipboardList,
} from 'lucide-react';
import {
  calculateBuyReward,
  DEFAULT_WHATSAPP_CHANNEL_URL,
  isPromotedAdmin,
  matchPkrRangeId,
  MIN_PKR_DEPOSIT,
  REFERRAL_TARGET_ORDERS,
  type AppSettings,
  type AutoSellOrder,
  type BalanceRecord,
  type BuyPaymentAccounts,
  type BuyPaymentMethodKey,
  type DeletedUserRecord,
  type DepositRequest,
  type PayoutWallet,
  type TradeOrder,
  type Tutorial,
  type UserEditLog,
  type UserProfile,
} from '../types';
import {
  ADMIN_MIN_CUSTOM_SELL_PKR,
  adminAddBuyCatalogOrder,
  adminAdjustUserSellSchedule,
  adminApproveTradeOrder,
  adminCancelAutoSellWithReason,
  adminCancelDepositWithReason,
  adminCancelTradeOrderWithReason,
  adminDeleteBuyCatalogOrder,
  adminMarkAutoSellSuccess,
  adminPlaceOrder,
  adminSaveUserFull,
  adminSendDailySalary,
  adminSetUserAdminRole,
  adminTriggerManualSellNow,
  adminUpdateBuyCatalogOrder,
  approveDepositRequest,
  cancelPendingDeposit,
  compressImageFileToDataUrl,
  compute3LevelTeam,
  computeEligibleFirstDepositPhoneSet,
  computeUserEarningsSummaries,
  computeUserWithdrawalSummaries,
  deduplicateActiveDeposits,
  deduplicateOrdersByNumber,
  DEFAULT_BUY_PAYMENT_ACCOUNTS,
  fetchAdminDebugCounts,
  fetchAllEntitiesIncludingDeleted,
  fetchDbConfigStatus,
  fetchDeferredMediaUrl,
  formatRemainingMmSs,
  formatTimestamp,
  getCachedEntitiesIncludingDeleted,
  getClaimExpiresAtMs,
  getInitialLocalSnapshot,
  getUserPayoutWallets,
  hasCompletedFirstDeposit,
  hasSubmittedPaymentForAdmin,
  hasValidDepositProof,
  isUserPresenceOnline,
  MIN_SELL_ORDER_PKR,
  normalizeMobileNumber,
  permanentlyDeleteEntity,
  processSilentAutoSellSchedule,
  releaseTradeOrder,
  restoreEntity,
  sanitizeBuyMethodKey,
  sanitizePhoneKey,
  saveAdminSettings,
  saveBuyPaymentAccounts,
  setAdminPortalActive,
  softDeleteEntity,
  subscribeSettings,
  subscribeSingleUser,
  sweepExpiredClaimedOrders,
  toTimestampMs,
  updateHeroImageSetting,
  USER_START_SELLING_THRESHOLD_PKR,
  validateSignupMobile,
  type AdminDebugCounts,
  type DbConfigStatus,
  type SoftDeletableKind,
  type UserEarningsSummary,
  type UserWithdrawalSummary,
} from '../lib/database';
import { BrandLogo } from './BrandLogo';
import { Toast, type ToastState } from './Toast';
import { ActionConfirmModal } from './ActionConfirmModal';

interface StandaloneAdminPortalProps {
  onExit: () => void;
  actorLabel?: string;
  actorPhone?: string;
  isPrimaryAdmin?: boolean;
}

type AdminTab =
  | 'deposits'
  | 'orders'
  | 'autosell'
  | 'sellschedule'
  | 'buyorders'
  | 'users'
  | 'invites'
  | 'useredits'
  | 'buyaccounts'
  | 'settings'
  | 'deleted';
type ContentFolderKey =
  | 'landingAuthTexts'
  | 'buySellTexts'
  | 'referralRewardsTexts'
  | 'warningsSupportTexts'
  | 'appSettingsMaintenance';

const PAGE_SIZE_DEPOSITS = 25;
const PAGE_SIZE_LIST = 25;

function useDebouncedValue<T>(value: T, delayMs = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

interface DeletedItemSummary {
  kind: SoftDeletableKind;
  id: string;
  title: string;
  subtitle: string;
  deletedAt?: string;
}

// ============================================================================
// Memoized Row Components (Isolated state & deferred screenshot rendering)
// ============================================================================

const CANCEL_REASON_PRESETS = [
  'Invalid Payment Proof / Screenshot',
  'Account Number or Title Mismatch',
  'Payment Not Received',
  'Duplicate or Incomplete Request',
];

const CopyTextButton = React.memo(function CopyTextButton({
  value,
  label = 'Copy',
}: {
  value: string;
  label?: string;
}) {
  const [copied, setCopied] = useState(false);

  if (!value) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked in restricted contexts
    }
  };

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      className={`h-6 px-2 rounded-md border text-[10px] font-semibold inline-flex items-center gap-1 transition-colors ${
        copied
          ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
          : 'bg-white border-[#ebd7dc] text-[#4b3138] hover:bg-rose-50 hover:text-[#c81e3a]'
      }`}
    >
      {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
      <span>{copied ? 'Copied' : label}</span>
    </button>
  );
});

const CancelReasonModal = React.memo(function CancelReasonModal({
  title,
  subtitle,
  details,
  refundNotice,
  onClose,
  onConfirm,
}: {
  title: string;
  subtitle: string;
  details?: Array<{ label: string; value: string; accent?: boolean; mono?: boolean }>;
  refundNotice?: string;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || submittingRef.current) return;
    const trimmed = reason.trim();
    if (!trimmed) {
      setErrorMsg('Please enter or select a cancellation reason.');
      return;
    }
    submittingRef.current = true;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await onConfirm(trimmed);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Cancellation failed.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl max-w-md w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-[#f2e4e7]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#f2e4e7] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-display font-bold text-[#1f1216] truncate">{title}</h3>
            <p className="text-xs text-[#7d5c65] font-mono-num truncate">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Cancel modal"
            className="p-2 rounded-xl hover:bg-[#fbf5f6] text-[#7d5c65]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2 text-xs text-[#9f122a] font-medium"
            >
              {errorMsg}
            </div>
          )}

          {details && details.length > 0 && (
            <div className="rounded-2xl bg-[#fbf5f6] border border-[#f2e4e7] p-3.5 space-y-1.5 text-xs">
              {details.map((row) => (
                <div key={row.label} className="flex items-start justify-between gap-3">
                  <span className="text-[#7d5c65] shrink-0">{row.label}</span>
                  <span
                    className={`text-right break-all ${row.mono ? 'font-mono-num' : ''} ${
                      row.accent ? 'font-bold text-[#c81e3a]' : 'font-semibold text-[#1f1216]'
                    }`}
                  >
                    {row.value}
                  </span>
                </div>
              ))}
            </div>
          )}

          {refundNotice && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 font-medium">
              {refundNotice}
            </div>
          )}

          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold text-[#7d5c65]">Quick Reasons:</p>
            <div className="flex flex-wrap gap-1.5">
              {CANCEL_REASON_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setReason(preset)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                    reason === preset
                      ? 'bg-[#c81e3a] text-white border-[#c81e3a]'
                      : 'bg-[#fbf5f6] text-[#4b3138] border-[#ebd7dc] hover:bg-rose-50'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#4b3138] mb-1">
              Cancel Reason <span className="text-[#c81e3a]">*</span>
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Write the exact reason shown to the user..."
              className="w-full p-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs text-[#1f1216]"
            />
          </div>

          <div className="pt-1 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs font-semibold text-[#4b3138]"
            >
              Back
            </button>
            <button
              type="submit"
              disabled={submitting || !reason.trim()}
              className="h-10 px-4 rounded-xl bg-[#c81e3a] hover:bg-[#a9162f] text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-55"
            >
              <XCircle className="w-4 h-4" />
              <span>{submitting ? 'Cancelling...' : 'Confirm Cancel'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
});

const DepositRow = React.memo(function DepositRow({
  dep,
  onPreviewImg,
  onRequestApprove,
  onRequestCancel,
}: {
  dep: DepositRequest;
  onPreviewImg: (url: string) => void;
  onRequestApprove: (dep: DepositRequest) => void;
  onRequestCancel: (dep: DepositRequest) => void;
}) {
  const depStatusLower = String(dep.status || '').trim().toLowerCase();
  const isPending = depStatusLower === 'pending';
  const isApproved =
    depStatusLower === 'approved' ||
    depStatusLower === 'success' ||
    depStatusLower === 'paid' ||
    depStatusLower === 'completed';
  const displayStatus = isApproved ? 'Success' : isPending ? 'Pending' : 'Cancelled';
  const awaitingProof = isPending && !hasSubmittedPaymentForAdmin(dep);

  return (
    <div className="py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
      <div className="space-y-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-bold font-mono-num text-[#1f1216]">
            {dep.amountPkr.toLocaleString()} PKR ({dep.mode})
          </span>
          <span className="text-xs font-mono-num text-emerald-700 font-semibold">
            +{dep.rewardPercent.toFixed(2)}% (+{dep.rewardPkr.toFixed(2)} PKR)
          </span>
          {dep.extraBonusPkr && dep.extraBonusPkr > 0 ? (
            <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-700 font-mono-num">
              +${dep.extraBonusUsdt || 4} ({dep.extraBonusPkr.toLocaleString()} PKR) Bonus
            </span>
          ) : null}
          <span
            className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${
              isApproved
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : isPending
                ? 'bg-amber-50 border-amber-200 text-amber-800'
                : 'bg-rose-50 border-rose-200 text-[#c81e3a]'
            }`}
          >
            {displayStatus}
          </span>
          {awaitingProof && (
            <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-300 text-[10px] font-bold text-amber-900">
              Awaiting Proof &amp; TID
            </span>
          )}
          {dep.orderNumber && (
            <span className="px-2 py-0.5 rounded-md bg-[#fbf5f6] border border-[#ebd7dc] text-[10px] font-mono-num font-bold text-[#7d5c65]">
              {dep.orderNumber}
            </span>
          )}
        </div>
        <p className="text-xs text-[#7d5c65] font-mono-num truncate">
          User: {dep.userUid} ({dep.userPhone}) · TxID: {dep.tid || 'Pending TxID'}
        </p>
        <p className="text-[11px] text-[#7d5c65]">
          {dep.walletInfo || ''} · {formatTimestamp(dep.createdAt)}
        </p>
        {dep.cancelReason && (
          <p className="text-[11px] font-semibold text-[#c81e3a]">
            Cancel Reason: {dep.cancelReason}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {dep.screenshotUrl && (
          <button
            type="button"
            onClick={() => onPreviewImg(dep.screenshotUrl!)}
            className="h-9 px-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs font-semibold flex items-center gap-1 hover:bg-[#f4e6e9]"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Screenshot</span>
          </button>
        )}

        {isPending ? (
          <>
            <button
              type="button"
              onClick={() => onRequestApprove(dep)}
              className="h-9 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Success</span>
            </button>

            <button
              type="button"
              onClick={() => onRequestCancel(dep)}
              className="h-9 px-3 rounded-xl border border-rose-300 text-xs font-semibold text-[#c81e3a] hover:bg-rose-50 flex items-center gap-1"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Cancel</span>
            </button>
          </>
        ) : (
          <span className="h-9 px-3 rounded-xl bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-600 inline-flex items-center gap-1.5">
            <Lock className="w-3 h-3" />
            <span>Finalized ({displayStatus})</span>
          </span>
        )}
      </div>
    </div>
  );
});

const UserRow = React.memo(function UserRow({
  user,
  hasFirstDeposit,
  hasMaintenanceCycle = false,
  earnings,
  onEdit,
  onDailySalary,
  onSellNow,
  onRequestSoftDelete,
  onRequestToggleAdmin,
  isSelfAdmin = false,
}: {
  user: UserProfile;
  hasFirstDeposit: boolean;
  hasMaintenanceCycle?: boolean;
  earnings?: UserEarningsSummary;
  onEdit: (user: UserProfile) => void;
  onDailySalary: (user: UserProfile) => void;
  onSellNow: (user: UserProfile) => void;
  onRequestSoftDelete: (user: UserProfile) => void;
  onRequestToggleAdmin: (user: UserProfile, grant: boolean) => void;
  isSelfAdmin?: boolean;
}) {
  const status: 'active' | 'blocked' | 'suspended' =
    user.status === 'suspended'
      ? 'suspended'
      : user.blocked || user.status === 'blocked'
      ? 'blocked'
      : 'active';

  const hasAdminFlags = Boolean(
    user.isAdmin === true || user.role === 'admin' || user.canBypassMaintenance === true
  );

  const statusClasses =
    status === 'active'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : status === 'suspended'
      ? 'bg-amber-50 text-amber-800 border-amber-200'
      : 'bg-rose-50 text-[#c81e3a] border-rose-200';

  const displayName = user.fullName || user.username || 'No Username';
  const walletCount = getUserPayoutWallets(user).length;
  const availBal = Number(user.balance || 0);
  const canSell = availBal >= ADMIN_MIN_CUSTOM_SELL_PKR;
  const totalEarning = earnings ? earnings.total : Number(user.buyBonusTotal || 0) + Number(user.referralEarnings || 0);
  const todayEarning = earnings ? earnings.today : Number(user.todaysIncome || 0);
  const yesterdayEarning = earnings ? earnings.yesterday : 0;
  const last30Earning = earnings ? earnings.last30Days : totalEarning;
  const completedOrders = earnings ? earnings.completedOrders : Number(user.buyCount || 0);
  const todayDeposit = earnings ? earnings.todayDeposit : 0;
  const todayDepositCount = earnings ? earnings.todayDepositCount : 0;
  const todayWithdrawal = earnings ? earnings.todayWithdrawal : 0;
  const todayWithdrawalCount = earnings ? earnings.todayWithdrawalCount : 0;
  const totalWithdrawal = earnings ? earnings.totalWithdrawal : Number(user.saleAmount || 0);
  const totalWithdrawalCount = earnings ? earnings.totalWithdrawalCount : 0;

  return (
    <div className="py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
      <div className="space-y-1.5 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-bold font-mono-num text-[#1f1216]">{user.uid}</span>
          <span className="text-xs font-semibold text-[#4b3138]">{displayName}</span>
          <span
            className={`px-2 py-0.5 rounded-md border text-[11px] font-bold capitalize ${statusClasses}`}
          >
            {status}
          </span>
          {hasAdminFlags && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border bg-[#1f1216] border-[#1f1216] text-[10px] font-bold text-emerald-300">
              <ShieldCheck className="w-3 h-3" />
              <span>Admin · Bypass Maintenance</span>
            </span>
          )}
          <span className="px-2 py-0.5 rounded-md border bg-[#fbf5f6] border-[#ebd7dc] text-[10px] font-bold text-[#4b3138] font-mono-num">
            {completedOrders} Orders Completed
          </span>
          {!hasFirstDeposit && (
            <span className="px-2 py-0.5 rounded-md border bg-amber-50 border-amber-200 text-[10px] font-bold text-amber-900">
              {hasMaintenanceCycle ? 'Post-Maint Deposit Req' : 'No Deposit Yet'}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono-num text-[#7d5c65]">
          <span>Phone: {user.phone}</span>
          <span>
            Password: <strong className="text-[#1f1216]">{user.password || '—'}</strong>
          </span>
          <span>Invite: {user.myInviteCode}</span>
          {user.invitedBy && <span>Ref By: {user.invitedBy}</span>}
        </div>

        <p className="text-xs font-mono-num text-[#4b3138]">
          Wallet Balance:{' '}
          <strong className="text-[#c81e3a]">
            {availBal.toLocaleString()} PKR
          </strong>{' '}
          · Purchase: {Number(user.purchaseAmount || 0).toLocaleString()} PKR · Sale:{' '}
          {Number(user.saleAmount || 0).toLocaleString()} PKR · Wallets: {walletCount}/5
        </p>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono-num">
          <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
            Total Earning: {totalEarning.toLocaleString()} PKR
          </span>
          <span className="px-2 py-0.5 rounded-md bg-white border border-[#ebd7dc] text-[#1f1216]">
            Today: {todayEarning.toLocaleString()} PKR
          </span>
          <span className="px-2 py-0.5 rounded-md bg-white border border-[#ebd7dc] text-[#4b3138]">
            Yesterday: {yesterdayEarning.toLocaleString()} PKR
          </span>
          <span className="px-2 py-0.5 rounded-md bg-white border border-[#ebd7dc] text-[#4b3138]">
            Last 30d: {last30Earning.toLocaleString()} PKR
          </span>
          <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
            Today Deposits: {todayDepositCount} ({todayDeposit.toLocaleString()} PKR)
          </span>
          <span className="px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-[#c81e3a] font-semibold">
            Today Withdrawals: {todayWithdrawalCount} ({todayWithdrawal.toLocaleString()} PKR)
          </span>
          <span className="px-2 py-0.5 rounded-md bg-[#fbf5f6] border border-[#ebd7dc] text-[#4b3138]">
            Total Withdrawals: {totalWithdrawalCount} ({totalWithdrawal.toLocaleString()} PKR)
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <button
          type="button"
          disabled={!canSell}
          title={
            availBal < ADMIN_MIN_CUSTOM_SELL_PKR
              ? `Minimum ${ADMIN_MIN_CUSTOM_SELL_PKR} PKR balance required for Admin withdrawal / sell`
              : undefined
          }
          onClick={() => onSellNow(user)}
          className="h-9 px-3.5 rounded-xl bg-[#1f1216] hover:bg-[#352026] text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-45"
        >
          <Zap className="w-3.5 h-3.5 text-amber-300" />
          <span>Sell Now</span>
        </button>

        <button
          type="button"
          onClick={() => onDailySalary(user)}
          className="h-9 px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1.5"
        >
          <Banknote className="w-3.5 h-3.5" />
          <span>Daily Salary</span>
        </button>

        <button
          type="button"
          onClick={() => onEdit(user)}
          className="h-9 px-3.5 rounded-xl bg-[#c81e3a] hover:bg-[#a9162f] text-white text-xs font-semibold flex items-center gap-1.5"
        >
          <Edit3 className="w-3.5 h-3.5" />
          <span>Edit A–Z</span>
        </button>

        <button
          type="button"
          disabled={hasAdminFlags && isSelfAdmin}
          title={
            hasAdminFlags && isSelfAdmin
              ? 'Cannot revoke your own active Admin session'
              : hasAdminFlags
              ? 'Revoke admin role & maintenance bypass'
              : 'Promote user to Admin (allows login during Maintenance Mode)'
          }
          onClick={() => onRequestToggleAdmin(user, !hasAdminFlags)}
          className={`h-9 px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border disabled:opacity-50 ${
            hasAdminFlags
              ? 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-900'
              : 'bg-emerald-50 hover:bg-emerald-100 border-emerald-300 text-emerald-800'
          }`}
        >
          {hasAdminFlags ? (
            <>
              <ShieldOff className="w-3.5 h-3.5" />
              <span>Remove Admin</span>
            </>
          ) : (
            <>
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Make Admin</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => onRequestSoftDelete(user)}
          className="h-9 px-3 rounded-xl border border-[#ebd7dc] text-xs font-semibold text-[#7d5c65] hover:text-[#c81e3a] flex items-center gap-1"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Soft Delete</span>
        </button>
      </div>
    </div>
  );
});

const WALLET_PROVIDERS: string[] = [
  'JazzCash',
  'Easypaisa',
  'SadaPay',
  'NayaPay',
  'Meezan Bank',
  'Bank Transfer',
  'Custom Wallet / Bank',
];

const UserEditorModal = React.memo(function UserEditorModal({
  user,
  hasFirstDeposit,
  earnings,
  onClose,
  onSaved,
  onOpenDailySalary,
  onOpenSellNow,
  onNotify,
}: {
  user: UserProfile;
  hasFirstDeposit: boolean;
  earnings?: UserEarningsSummary;
  onClose: () => void;
  onSaved: () => void;
  onOpenDailySalary: (user: UserProfile) => void;
  onOpenSellNow: (user: UserProfile) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [fullName, setFullName] = useState(() => user.fullName || user.username || '');
  const [phone, setPhone] = useState(() => user.phone || '');
  const [password, setPassword] = useState(() => user.password || '');
  const [showPassword, setShowPassword] = useState(false);
  const [uid, setUid] = useState(() => user.uid || user.userId || '');
  const [myInviteCode, setMyInviteCode] = useState(() => user.myInviteCode || '');
  const [invitedBy, setInvitedBy] = useState(() => user.invitedBy || user.referredBy || '');

  const [balance, setBalance] = useState(() => String(Number(user.balance || 0)));
  const [purchaseAmount, setPurchaseAmount] = useState(() =>
    String(Number(user.purchaseAmount || 0))
  );
  const [saleAmount, setSaleAmount] = useState(() => String(Number(user.saleAmount || 0)));
  const [todaysIncome, setTodaysIncome] = useState(() => String(Number(user.todaysIncome || 0)));
  const [referralEarnings, setReferralEarnings] = useState(() =>
    String(Number(user.referralEarnings || 0))
  );

  const [wallets, setWallets] = useState<PayoutWallet[]>(() => getUserPayoutWallets(user));
  const [status, setStatus] = useState<'active' | 'blocked' | 'suspended'>(() =>
    user.status === 'suspended'
      ? 'suspended'
      : user.blocked || user.status === 'blocked'
      ? 'blocked'
      : 'active'
  );
  const [adminNotes, setAdminNotes] = useState(() => user.adminNotes || '');

  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setBalance(String(Number(user.balance || 0)));
  }, [user.balance]);

  const normalizedPhonePreview = normalizeMobileNumber(phone);

  const handleAddWallet = () => {
    setWallets((prev) => [
      ...prev,
      {
        id: `w-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        walletType: 'JazzCash',
        accountTitle: '',
        accountNumber: '',
        bankName: 'JazzCash',
        isOnline: prev.length === 0,
        connectedAt: new Date().toISOString(),
      },
    ]);
  };

  const handleWalletChange = (index: number, patch: Partial<PayoutWallet>) => {
    setWallets((prev) => prev.map((w, idx) => (idx === index ? { ...w, ...patch } : w)));
  };

  const handleRemoveWallet = (index: number) => {
    setWallets((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || savingRef.current) return;
    setErrorMsg(null);

    const mobileCheck = validateSignupMobile(phone);
    if (!mobileCheck.valid) {
      setErrorMsg(
        mobileCheck.error || 'Mobile number must start with 03 and contain exactly 11 digits.'
      );
      return;
    }

    if (!password || password.length < 6) {
      setErrorMsg('Password must be at least 6 characters long.');
      return;
    }

    if (!uid.trim()) {
      setErrorMsg('UID cannot be empty.');
      return;
    }

    savingRef.current = true;
    setSaving(true);
    try {
      const updated = await adminSaveUserFull(user, {
        fullName,
        phone,
        password,
        uid,
        myInviteCode,
        invitedBy,
        balance: Number(balance || 0),
        purchaseAmount: Number(purchaseAmount || 0),
        saleAmount: Number(saleAmount || 0),
        todaysIncome: Number(todaysIncome || 0),
        referralEarnings: Number(referralEarnings || 0),
        wallets,
        status,
        adminNotes,
      });
      onSaved();
      onNotify(`Saved all A–Z changes for ${updated.uid} (${updated.phone})!`);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save user changes.';
      setErrorMsg(msg);
      onNotify(msg, 'error');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl max-w-3xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-[#f2e4e7]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#f2e4e7] flex items-center justify-between gap-3 shrink-0">
          <div>
            <h3 className="text-base sm:text-lg font-display font-bold text-[#1f1216]">
              Edit User (A-to-Z) — {user.uid}
            </h3>
            <p className="text-xs text-[#7d5c65] font-mono-num">
              Direct Firebase RTDB Sync (/users/{user.rtdbKey || user.phone})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close editor"
            className="p-2 rounded-xl hover:bg-[#fbf5f6] text-[#7d5c65]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <form onSubmit={handleSaveAll} className="overflow-y-auto p-5 space-y-5 flex-1">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-[#9f122a] flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#c81e3a]" />
              <span className="font-medium">{errorMsg}</span>
            </div>
          )}

          {/* Section 1: Identity & Credentials */}
          <div className="bg-[#fbf5f6] border border-[#f2e4e7] rounded-2xl p-4 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wide text-[#c81e3a]">
              1. Identity &amp; Credentials
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                  Username / Full Name
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Display name / username"
                  className="w-full h-10 px-3 rounded-xl bg-white border border-[#ebd7dc] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                  Mobile Number (03 + 11 Digits)
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="03XXXXXXXXX"
                  className="w-full h-10 px-3 rounded-xl bg-white border border-[#ebd7dc] text-sm font-mono-num"
                />
                <span
                  className={`text-[10px] font-mono-num ${
                    /^03\d{9}$/.test(normalizedPhonePreview)
                      ? 'text-emerald-700'
                      : 'text-[#c81e3a]'
                  }`}
                >
                  Normalized: {normalizedPhonePreview || '—'} ({normalizedPhonePreview.length}/11)
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                  Password (min 6 chars)
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full h-10 pl-3 pr-10 rounded-xl bg-white border border-[#ebd7dc] text-sm font-mono-num"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[#7d5c65] hover:text-[#1f1216]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1">UID</label>
                <input
                  type="text"
                  value={uid}
                  onChange={(e) => setUid(e.target.value.toUpperCase())}
                  className="w-full h-10 px-3 rounded-xl bg-white border border-[#ebd7dc] text-sm font-mono-num uppercase"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                  Invite Code
                </label>
                <input
                  type="text"
                  value={myInviteCode}
                  onChange={(e) => setMyInviteCode(e.target.value.toUpperCase())}
                  className="w-full h-10 px-3 rounded-xl bg-white border border-[#ebd7dc] text-sm font-mono-num uppercase"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                  Referred By (Upline Code)
                </label>
                <input
                  type="text"
                  value={invitedBy}
                  onChange={(e) => setInvitedBy(e.target.value.toUpperCase())}
                  placeholder="Optional invite code"
                  className="w-full h-10 px-3 rounded-xl bg-white border border-[#ebd7dc] text-sm font-mono-num uppercase"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Balances & Financials */}
          <div className="bg-[#fbf5f6] border border-[#f2e4e7] rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h4 className="text-xs font-bold uppercase tracking-wide text-[#c81e3a]">
                2. Balances, Earnings Breakdown &amp; Financials (PKR)
              </h4>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={Number(user.balance || 0) < ADMIN_MIN_CUSTOM_SELL_PKR}
                  title={
                    Number(user.balance || 0) < ADMIN_MIN_CUSTOM_SELL_PKR
                      ? `Minimum ${ADMIN_MIN_CUSTOM_SELL_PKR} PKR balance required for Admin withdrawal`
                      : undefined
                  }
                  onClick={() => onOpenSellNow(user)}
                  className="h-8 px-3 rounded-xl bg-[#1f1216] hover:bg-[#352026] text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-45"
                >
                  <Zap className="w-3.5 h-3.5 text-amber-300" />
                  <span>Sell Now</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenDailySalary(user)}
                  className="h-8 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <Banknote className="w-3.5 h-3.5" />
                  <span>Send Daily Salary</span>
                </button>
              </div>
            </div>

            {earnings && (
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-4 gap-2">
                <div className="rounded-xl bg-white border border-emerald-200 px-3 py-2">
                  <p className="text-[10px] font-semibold text-emerald-700">Total Earning</p>
                  <p className="text-xs font-bold font-mono-num text-[#1f1216]">
                    {earnings.total.toLocaleString()} PKR
                  </p>
                </div>
                <div className="rounded-xl bg-white border border-[#ebd7dc] px-3 py-2">
                  <p className="text-[10px] font-semibold text-[#7d5c65]">Today Earning</p>
                  <p className="text-xs font-bold font-mono-num text-[#1f1216]">
                    {earnings.today.toLocaleString()} PKR
                  </p>
                </div>
                <div className="rounded-xl bg-white border border-[#ebd7dc] px-3 py-2">
                  <p className="text-[10px] font-semibold text-[#7d5c65]">Yesterday Earning</p>
                  <p className="text-xs font-bold font-mono-num text-[#1f1216]">
                    {earnings.yesterday.toLocaleString()} PKR
                  </p>
                </div>
                <div className="rounded-xl bg-white border border-[#ebd7dc] px-3 py-2">
                  <p className="text-[10px] font-semibold text-[#7d5c65]">Last 30 Days</p>
                  <p className="text-xs font-bold font-mono-num text-[#1f1216]">
                    {earnings.last30Days.toLocaleString()} PKR
                  </p>
                </div>
                <div className="rounded-xl bg-white border border-emerald-200 px-3 py-2">
                  <p className="text-[10px] font-semibold text-emerald-700">Today Deposits</p>
                  <p className="text-xs font-bold font-mono-num text-emerald-800">
                    {earnings.todayDepositCount} · {earnings.todayDeposit.toLocaleString()} PKR
                  </p>
                </div>
                <div className="rounded-xl bg-white border border-rose-200 px-3 py-2">
                  <p className="text-[10px] font-semibold text-[#c81e3a]">Today Withdrawals</p>
                  <p className="text-xs font-bold font-mono-num text-[#c81e3a]">
                    {earnings.todayWithdrawalCount} · {earnings.todayWithdrawal.toLocaleString()} PKR
                  </p>
                </div>
                <div className="rounded-xl bg-white border border-[#ebd7dc] px-3 py-2">
                  <p className="text-[10px] font-semibold text-[#7d5c65]">Total Withdrawals</p>
                  <p className="text-xs font-bold font-mono-num text-[#1f1216]">
                    {earnings.totalWithdrawalCount} · {earnings.totalWithdrawal.toLocaleString()} PKR
                  </p>
                </div>
                <div className="rounded-xl bg-white border border-[#ebd7dc] px-3 py-2">
                  <p className="text-[10px] font-semibold text-[#7d5c65]">Completed Orders</p>
                  <p className="text-xs font-bold font-mono-num text-[#c81e3a]">
                    {earnings.completedOrders}
                  </p>
                </div>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                  Available Wallet Balance
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={balance}
                  onChange={(e) => setBalance(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-white border border-[#ebd7dc] text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                  Purchase Amount
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={purchaseAmount}
                  onChange={(e) => setPurchaseAmount(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-white border border-[#ebd7dc] text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                  Sale Amount
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={saleAmount}
                  onChange={(e) => setSaleAmount(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-white border border-[#ebd7dc] text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                  Today&apos;s Income
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={todaysIncome}
                  onChange={(e) => setTodaysIncome(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-white border border-[#ebd7dc] text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                  Total Referral Earnings
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={referralEarnings}
                  onChange={(e) => setReferralEarnings(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-white border border-[#ebd7dc] text-sm font-mono-num"
                />
              </div>
            </div>
          </div>

          {/* Section 3: Connected Payout Wallets */}
          <div className="bg-[#fbf5f6] border border-[#f2e4e7] rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-[#c81e3a]" />
                <h4 className="text-xs font-bold uppercase tracking-wide text-[#c81e3a]">
                  3. Connected Payout Wallets ({wallets.length})
                </h4>
              </div>
              <button
                type="button"
                onClick={handleAddWallet}
                className="h-8 px-3 rounded-xl bg-white border border-[#ebd7dc] text-xs font-semibold text-[#c81e3a] hover:bg-rose-50 flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Wallet</span>
              </button>
            </div>

            {wallets.length === 0 ? (
              <p className="text-xs text-[#7d5c65] py-2">
                No connected PKR payout wallets yet. Click &quot;Add Wallet&quot; to attach one.
              </p>
            ) : (
              <div className="space-y-3">
                {wallets.map((w, idx) => (
                  <div
                    key={w.id || idx}
                    className="bg-white border border-[#ebd7dc] rounded-xl p-3 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#1f1216]">
                        Wallet #{idx + 1}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleWalletChange(idx, { isOnline: !w.isOnline })
                          }
                          className={`h-7 px-2.5 rounded-lg text-[11px] font-bold border ${
                            w.isOnline
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                              : 'bg-slate-100 border-slate-200 text-slate-600'
                          }`}
                        >
                          {w.isOnline ? 'Online' : 'Offline'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveWallet(idx)}
                          className="h-7 px-2 rounded-lg border border-rose-200 text-[11px] font-semibold text-[#c81e3a] hover:bg-rose-50 flex items-center gap-1"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#4b3138] mb-1">
                          Provider
                        </label>
                        <select
                          value={
                            WALLET_PROVIDERS.includes(w.walletType)
                              ? w.walletType
                              : 'Custom Wallet / Bank'
                          }
                          onChange={(e) =>
                            handleWalletChange(idx, {
                              walletType: e.target.value,
                              bankName:
                                e.target.value === 'Bank Transfer' ||
                                e.target.value === 'Custom Wallet / Bank'
                                  ? WALLET_PROVIDERS.includes(w.bankName || '')
                                    ? ''
                                    : w.bankName || ''
                                  : e.target.value,
                            })
                          }
                          className="w-full h-9 px-2.5 rounded-lg bg-[#fbf5f6] border border-[#ebd7dc] text-xs"
                        >
                          {WALLET_PROVIDERS.map((prov) => (
                            <option key={prov} value={prov}>
                              {prov}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-[#4b3138] mb-1">
                          Account Title
                        </label>
                        <input
                          type="text"
                          value={w.accountTitle}
                          onChange={(e) =>
                            handleWalletChange(idx, { accountTitle: e.target.value })
                          }
                          placeholder="Account holder name"
                          className="w-full h-9 px-2.5 rounded-lg bg-[#fbf5f6] border border-[#ebd7dc] text-xs"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-[#4b3138] mb-1">
                          Account Number / IBAN
                        </label>
                        <input
                          type="text"
                          value={w.accountNumber}
                          onChange={(e) =>
                            handleWalletChange(idx, { accountNumber: e.target.value })
                          }
                          placeholder="03XXXXXXXXX or IBAN (optional for banks)"
                          className="w-full h-9 px-2.5 rounded-lg bg-[#fbf5f6] border border-[#ebd7dc] text-xs font-mono-num"
                        />
                      </div>
                    </div>

                    {(w.walletType === 'Bank Transfer' ||
                      w.walletType === 'Custom Wallet / Bank' ||
                      !WALLET_PROVIDERS.includes(w.walletType)) && (
                      <div>
                        <label className="block text-[11px] font-semibold text-[#4b3138] mb-1">
                          Custom Wallet / Bank Name
                        </label>
                        <input
                          type="text"
                          value={w.bankName || (w.walletType !== 'Custom Wallet / Bank' ? w.walletType : '')}
                          onChange={(e) => {
                            const val = e.target.value;
                            handleWalletChange(idx, {
                              bankName: val,
                              ...(w.walletType !== 'Bank Transfer' ? { walletType: val || 'Custom Wallet / Bank' } : {}),
                            });
                          }}
                          placeholder="e.g. Meezan Bank, HBL, UBL, Zindigi"
                          className="w-full h-9 px-2.5 rounded-lg bg-[#fbf5f6] border border-[#ebd7dc] text-xs"
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Section 4: Account Status & Admin Notes */}
          <div className="bg-[#fbf5f6] border border-[#f2e4e7] rounded-2xl p-4 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wide text-[#c81e3a]">
              4. Account Status &amp; Admin Notes
            </h4>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'active', label: 'Active' },
                  { id: 'blocked', label: 'Blocked' },
                  { id: 'suspended', label: 'Suspended' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStatus(opt.id)}
                  className={`h-9 px-4 rounded-xl text-xs font-bold border ${
                    status === opt.id
                      ? opt.id === 'active'
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : opt.id === 'suspended'
                        ? 'bg-amber-700 text-white border-amber-700'
                        : 'bg-[#c81e3a] text-white border-[#c81e3a]'
                      : 'bg-white text-[#4b3138] border-[#ebd7dc]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                Admin Notes (Optional)
              </label>
              <textarea
                rows={2}
                value={adminNotes}
                onChange={(e) => setAdminNotes(e.target.value)}
                placeholder="Internal admin notes about this user..."
                className="w-full p-3 rounded-xl bg-white border border-[#ebd7dc] text-xs"
              />
            </div>
          </div>

          {/* Sticky Footer Actions */}
          <div className="pt-2 border-t border-[#f2e4e7] flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs font-semibold text-[#4b3138]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-10 px-5 rounded-xl bg-[#c81e3a] hover:bg-[#a9162f] text-white text-xs sm:text-sm font-semibold flex items-center gap-2 disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save All Changes'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
});

const DAILY_SALARY_PRESETS = [500, 1000, 2500, 5000];

const DailySalaryModal = React.memo(function DailySalaryModal({
  user,
  onClose,
  onSent,
  onNotify,
}: {
  user: UserProfile;
  onClose: () => void;
  onSent: (updated: UserProfile) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [amountInput, setAmountInput] = useState('1000');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const parsedAmount = Number(amountInput);
  const validAmount = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0;
  const currentBal = Number(user.balance || 0);
  const resultingBal = Math.round((currentBal + validAmount) * 100) / 100;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || submittingRef.current) return;
    setErrorMsg(null);

    if (!validAmount || validAmount <= 0) {
      setErrorMsg('Please enter a Daily Salary amount greater than 0 PKR.');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const updated = await adminSendDailySalary(user, validAmount, note);
      onSent(updated);
      onNotify(
        `Sent ${validAmount.toLocaleString()} PKR Daily Salary to ${updated.uid} (${updated.phone})!`
      );
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to send Daily Salary.';
      setErrorMsg(msg);
      onNotify(msg, 'error');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-[#f2e4e7] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#f2e4e7] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
              <Banknote className="w-4 h-4 text-emerald-700" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-display font-bold text-[#1f1216] truncate">
                Send Daily Salary
              </h3>
              <p className="text-xs text-[#7d5c65] font-mono-num truncate">
                {user.uid} · {user.phone}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Daily Salary modal"
            className="p-2 rounded-xl hover:bg-[#fbf5f6] text-[#7d5c65]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-[#9f122a] flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#c81e3a]" />
              <span className="font-medium">{errorMsg}</span>
            </div>
          )}

          <div className="rounded-2xl bg-[#fbf5f6] border border-[#f2e4e7] p-3.5 flex items-center justify-between gap-3 text-xs">
            <div>
              <p className="text-[#7d5c65]">Member</p>
              <p className="font-bold text-[#1f1216]">
                {user.fullName || user.username || user.uid}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[#7d5c65]">Current Wallet</p>
              <p className="font-bold font-mono-num text-[#c81e3a]">
                {currentBal.toLocaleString()} PKR
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[#4b3138]">
              Daily Salary Amount (PKR)
            </label>
            <input
              type="number"
              min="1"
              step="0.01"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="Enter PKR amount"
              className="w-full h-11 px-3.5 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-base font-bold font-mono-num text-[#1f1216]"
            />
            <div className="grid grid-cols-4 gap-2">
              {DAILY_SALARY_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmountInput(String(preset))}
                  className={`h-8 rounded-lg text-xs font-bold font-mono-num border ${
                    Number(amountInput) === preset
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-white text-[#4b3138] border-[#ebd7dc] hover:bg-[#fbf5f6]'
                  }`}
                >
                  +{preset.toLocaleString()}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#4b3138] mb-1">
              Note (Optional)
            </label>
            <input
              type="text"
              maxLength={80}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Daily Team Performance Bonus"
              className="w-full h-10 px-3.5 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs text-[#1f1216]"
            />
          </div>

          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 flex items-center justify-between text-xs">
            <span className="font-semibold text-emerald-800">
              New Balance After Credit
            </span>
            <span className="font-bold font-mono-num text-emerald-800">
              {resultingBal.toLocaleString(undefined, {
                minimumFractionDigits: 0,
                maximumFractionDigits: 2,
              })}{' '}
              PKR
            </span>
          </div>

          <div className="pt-1 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs font-semibold text-[#4b3138]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || validAmount <= 0}
              className="h-10 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5 disabled:opacity-60"
            >
              <Banknote className="w-4 h-4" />
              <span>{submitting ? 'Sending...' : 'Confirm & Send Daily Salary'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
});

const ManualSellModal = React.memo(function ManualSellModal({
  user,
  hasFirstDeposit,
  onClose,
  onSold,
  onNotify,
}: {
  user: UserProfile;
  hasFirstDeposit: boolean;
  onClose: () => void;
  onSold: (updated: UserProfile) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const currentBal = Math.max(0, Number(user.balance || 0));
  const [sellMode, setSellMode] = useState<'auto_slice' | 'custom'>('custom');
  const [amountInput, setAmountInput] = useState(() => {
    if (currentBal < ADMIN_MIN_CUSTOM_SELL_PKR) return '0';
    const slice = Math.round(currentBal * 0.15);
    return String(Math.min(currentBal, Math.max(ADMIN_MIN_CUSTOM_SELL_PKR, slice)));
  });
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const nowMs = Date.now();
  const presence = useMemo(() => isUserPresenceOnline(user, nowMs), [user, nowMs]);

  const wallets = useMemo(() => getUserPayoutWallets(user), [user]);
  const chosenWallet = useMemo(
    () =>
      wallets.find((w) => w.isOnline && w.accountNumber?.trim()) ||
      wallets.find((w) => w.accountNumber?.trim()) ||
      wallets[0] ||
      user.pkrWallet ||
      null,
    [wallets, user.pkrWallet]
  );

  const parsedCustom = Number(amountInput);
  const validCustom =
    Number.isFinite(parsedCustom) &&
    parsedCustom >= ADMIN_MIN_CUSTOM_SELL_PKR &&
    parsedCustom <= currentBal
      ? Math.round(parsedCustom * 100) / 100
      : 0;

  const autoMin = Math.min(currentBal, Math.round(currentBal * 0.1));
  const autoMax = Math.min(currentBal, Math.round(currentBal * 0.2));
  const canCustomWithdraw = currentBal >= ADMIN_MIN_CUSTOM_SELL_PKR;
  const meetsAutoSliceRule =
    hasFirstDeposit && currentBal > USER_START_SELLING_THRESHOLD_PKR;
  const autoSliceEligible = meetsAutoSliceRule && autoMax >= MIN_SELL_ORDER_PKR;

  const remainingPreview =
    sellMode === 'custom'
      ? Math.max(0, Math.round((currentBal - validCustom) * 100) / 100)
      : Math.max(0, Math.round((currentBal - autoMax) * 100) / 100);

  const applyPctPreset = (pct: number) => {
    setSellMode('custom');
    const calc =
      pct >= 1 ? currentBal : Math.min(currentBal, Math.round(currentBal * pct));
    setAmountInput(String(calc));
  };

  const handleOpenConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || submittingRef.current) return;
    setErrorMsg(null);

    if (sellMode === 'custom') {
      if (!canCustomWithdraw) {
        setErrorMsg(
          `User available balance (${currentBal.toLocaleString()} PKR) is below the ${ADMIN_MIN_CUSTOM_SELL_PKR} PKR minimum withdrawal amount.`
        );
        return;
      }
      if (!Number.isFinite(parsedCustom) || parsedCustom < ADMIN_MIN_CUSTOM_SELL_PKR) {
        setErrorMsg(`Minimum custom withdrawal / sell amount is ${ADMIN_MIN_CUSTOM_SELL_PKR} PKR.`);
        return;
      }
      if (parsedCustom > currentBal) {
        setErrorMsg(
          `Requested amount exceeds available balance (${currentBal.toLocaleString()} PKR).`
        );
        return;
      }
    } else {
      if (!hasFirstDeposit) {
        setErrorMsg('First completed deposit (Success) is required for 10%–20% auto slice.');
        return;
      }
      if (currentBal <= USER_START_SELLING_THRESHOLD_PKR) {
        setErrorMsg(
          `10%–20% slice requires balance above ${USER_START_SELLING_THRESHOLD_PKR.toLocaleString()} PKR. Use Custom PKR Amount (>= ${ADMIN_MIN_CUSTOM_SELL_PKR} PKR) instead.`
        );
        return;
      }
      if (autoMax < MIN_SELL_ORDER_PKR) {
        setErrorMsg(
          `10%–20% of available balance (${autoMin.toLocaleString()}–${autoMax.toLocaleString()} PKR) is below the ${MIN_SELL_ORDER_PKR} PKR minimum auto-slice. Use Custom PKR Amount (>= ${ADMIN_MIN_CUSTOM_SELL_PKR} PKR) instead.`
        );
        return;
      }
    }

    setConfirmModalOpen(true);
  };

  const executeConfirmedSell = async () => {
    if (submitting || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const { updatedUser, order } = await adminTriggerManualSellNow(user, {
        mode: sellMode,
        customAmountPkr: sellMode === 'custom' ? parsedCustom : undefined,
      });
      setConfirmModalOpen(false);
      onSold(updatedUser);
      onNotify(
        `Withdrawal / sell order placed for ${order.amountPkr.toLocaleString()} PKR (${updatedUser.uid} · ${updatedUser.phone}) — new balance: ${updatedUser.balance.toLocaleString()} PKR.`
      );
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Manual sell failed.';
      setErrorMsg(msg);
      setConfirmModalOpen(false);
      onNotify(msg, 'error');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const exactMethodLabel = chosenWallet
    ? `${chosenWallet.walletType}${
        chosenWallet.bankName && chosenWallet.bankName !== chosenWallet.walletType
          ? ` — ${chosenWallet.bankName}`
          : ''
      }`
    : 'Fallback';
  const resolvedTitle = chosenWallet?.accountTitle || user.fullName || user.username || user.uid;
  const resolvedNumber = chosenWallet?.accountNumber?.trim() || user.phone;

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        onClick={onClose}
      >
        <div
          className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-[#f2e4e7] overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-5 py-4 border-b border-[#f2e4e7] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center shrink-0">
                <Zap className="w-4 h-4 text-[#c81e3a]" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-display font-bold text-[#1f1216] truncate">
                  Start Selling / Place Withdrawal
                </h3>
                <p className="text-xs text-[#7d5c65] font-mono-num truncate">
                  {user.uid} · {user.phone} · {presence.online ? 'Online' : 'Offline'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Manual Sell modal"
              className="p-2 rounded-xl hover:bg-[#fbf5f6] text-[#7d5c65]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleOpenConfirm} className="p-5 space-y-4">
            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-[#9f122a] flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#c81e3a]" />
                <span className="font-medium">{errorMsg}</span>
              </div>
            )}

            <div className="rounded-2xl bg-[#fbf5f6] border border-[#f2e4e7] p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[#7d5c65]">Seller Full Name / Username</p>
                  <p className="font-bold text-[#1f1216]">
                    {user.fullName || user.username || user.uid}
                  </p>
                  <p className="text-[11px] font-mono-num text-[#7d5c65]">
                    UID: {user.uid} · Phone: {user.phone}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[#7d5c65]">Available Balance</p>
                  <p className="font-bold font-mono-num text-[#c81e3a]">
                    {currentBal.toLocaleString()} PKR
                  </p>
                  <p
                    className={`text-[11px] font-bold ${
                      presence.online ? 'text-emerald-700' : 'text-[#7d5c65]'
                    }`}
                  >
                    {presence.online ? '● Online' : `○ ${presence.lastSeenText}`}
                  </p>
                </div>
              </div>
              <div className="pt-2 border-t border-[#ebd7dc]/70 space-y-1 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#7d5c65]">Method / Exact Bank:</span>
                  <span className="font-semibold text-[#1f1216]">{exactMethodLabel}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#7d5c65]">Account Title:</span>
                  <span className="font-semibold text-[#1f1216]">{resolvedTitle}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#7d5c65]">Account Number / IBAN:</span>
                  <span className="font-mono-num font-bold text-[#1f1216] flex items-center gap-1.5">
                    <span>{resolvedNumber}</span>
                    <CopyTextButton value={resolvedNumber} />
                  </span>
                </div>
              </div>
              {!hasFirstDeposit && (
                <p className="text-[11px] font-semibold text-amber-800">
                  Note: Custom Withdrawal (&ge; {ADMIN_MIN_CUSTOM_SELL_PKR} PKR) is enabled for Admin; 10%–20% Auto Slice requires 1st deposit &amp; &gt; {USER_START_SELLING_THRESHOLD_PKR.toLocaleString()} PKR.
                </p>
              )}
            </div>

            {/* Mode Toggle */}
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#fbf5f6] border border-[#f2e4e7] rounded-xl">
              <button
                type="button"
                onClick={() => setSellMode('custom')}
                className={`h-9 rounded-lg text-xs font-bold transition-colors ${
                  sellMode === 'custom'
                    ? 'bg-white text-[#c81e3a] shadow-xs border border-[#f2e4e7]'
                    : 'text-[#7d5c65]'
                }`}
              >
                Custom PKR (&ge; {ADMIN_MIN_CUSTOM_SELL_PKR})
              </button>
              <button
                type="button"
                onClick={() => setSellMode('auto_slice')}
                className={`h-9 rounded-lg text-xs font-bold transition-colors ${
                  sellMode === 'auto_slice'
                    ? 'bg-white text-[#c81e3a] shadow-xs border border-[#f2e4e7]'
                    : 'text-[#7d5c65]'
                }`}
              >
                Auto 10%–20% Slice
              </button>
            </div>

            {sellMode === 'custom' ? (
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[#4b3138]">
                  Withdrawal / Sell Amount (PKR) — Min {ADMIN_MIN_CUSTOM_SELL_PKR} · Max{' '}
                  {currentBal.toLocaleString()} PKR
                </label>
                <input
                  type="number"
                  min={ADMIN_MIN_CUSTOM_SELL_PKR}
                  max={currentBal}
                  step="0.01"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  placeholder={`Minimum ${ADMIN_MIN_CUSTOM_SELL_PKR} PKR`}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-base font-bold font-mono-num text-[#1f1216]"
                />
                <div className="grid grid-cols-5 gap-1.5">
                  {[
                    { label: '10%', pct: 0.1 },
                    { label: '15%', pct: 0.15 },
                    { label: '20%', pct: 0.2 },
                    { label: '50%', pct: 0.5 },
                    { label: 'Max', pct: 1 },
                  ].map((chip) => {
                    const chipAmt =
                      chip.pct >= 1
                        ? currentBal
                        : Math.min(currentBal, Math.round(currentBal * chip.pct));
                    return (
                      <button
                        key={chip.label}
                        type="button"
                        disabled={!canCustomWithdraw || chipAmt < ADMIN_MIN_CUSTOM_SELL_PKR}
                        title={
                          chipAmt < ADMIN_MIN_CUSTOM_SELL_PKR
                            ? `Produces ${chipAmt} PKR (below ${ADMIN_MIN_CUSTOM_SELL_PKR} PKR min)`
                            : undefined
                        }
                        onClick={() => applyPctPreset(chip.pct)}
                        className="h-8 rounded-lg bg-white border border-[#ebd7dc] hover:bg-rose-50 text-[11px] font-bold font-mono-num text-[#1f1216] disabled:opacity-45"
                      >
                        {chip.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 text-xs space-y-1">
                <p className="font-bold text-amber-950">Random 10%–20% Balance Slice</p>
                <p className="text-amber-900 font-mono-num">
                  Estimated Sell Amount: {autoMin.toLocaleString()} – {autoMax.toLocaleString()} PKR
                </p>
                {!autoSliceEligible && (
                  <p className="text-[#c81e3a] font-semibold">
                    Blocked: Requires 1st deposit, balance &gt;{' '}
                    {USER_START_SELLING_THRESHOLD_PKR.toLocaleString()} PKR, and slice &ge;{' '}
                    {MIN_SELL_ORDER_PKR} PKR. Use Custom PKR Amount (&ge; {ADMIN_MIN_CUSTOM_SELL_PKR} PKR) instead.
                  </p>
                )}
              </div>
            )}

            {/* Deduction Summary */}
            <div className="rounded-2xl bg-rose-50/70 border border-rose-200 px-3.5 py-2.5 space-y-1 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#7d5c65]">Immediate Deduction</span>
                <span className="font-bold font-mono-num text-[#c81e3a]">
                  {sellMode === 'custom'
                    ? `-${validCustom.toLocaleString()} PKR`
                    : `-${autoMin.toLocaleString()} to -${autoMax.toLocaleString()} PKR`}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#7d5c65]">Remaining Balance</span>
                <span className="font-bold font-mono-num text-[#1f1216]">
                  {sellMode === 'custom'
                    ? `${remainingPreview.toLocaleString()} PKR`
                    : `~${remainingPreview.toLocaleString()}+ PKR`}
                </span>
              </div>
            </div>

            <div className="pt-1 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-10 px-4 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs font-semibold text-[#4b3138]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  submitting ||
                  (sellMode === 'custom'
                    ? !canCustomWithdraw || validCustom < ADMIN_MIN_CUSTOM_SELL_PKR
                    : !autoSliceEligible)
                }
                className="h-10 px-4 rounded-xl bg-[#c81e3a] hover:bg-[#a9162f] text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5 disabled:opacity-55"
              >
                <Zap className="w-4 h-4" />
                <span>Review &amp; Place Withdrawal</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      <ActionConfirmModal
        open={confirmModalOpen}
        tone="primary"
        badgeText="Confirm Withdrawal / Sell Order"
        title="Place withdrawal & sell order for this user?"
        subtitle="Please review user balance, live presence, and payout account before deducting and creating the Pending payout order."
        details={[
          {
            label: 'User',
            value: `${user.fullName || user.username || 'Member'} · ${user.uid} (${user.phone})`,
            mono: true,
          },
          {
            label: 'Online Status',
            value: presence.online ? 'Online' : `Offline (${presence.lastSeenText})`,
          },
          {
            label: 'Current Balance',
            value: `${currentBal.toLocaleString()} PKR`,
            mono: true,
          },
          {
            label: 'Withdrawal Amount',
            value:
              sellMode === 'custom'
                ? `${validCustom.toLocaleString()} PKR`
                : `${autoMin.toLocaleString()} – ${autoMax.toLocaleString()} PKR`,
            mono: true,
            accent: true,
          },
          {
            label: 'Remaining After Order',
            value:
              sellMode === 'custom'
                ? `${remainingPreview.toLocaleString()} PKR`
                : `~${remainingPreview.toLocaleString()}+ PKR`,
            mono: true,
          },
          {
            label: 'Payout Account',
            value: `${exactMethodLabel} · ${resolvedTitle} · ${resolvedNumber}`,
            mono: true,
          },
        ]}
        confirmLabel="Confirm & Place Withdrawal"
        cancelLabel="Back / Edit"
        busy={submitting}
        onConfirm={() => void executeConfirmedSell()}
        onCancel={() => {
          if (!submitting) setConfirmModalOpen(false);
        }}
      />
    </>
  );
});

const AutoSellRow = React.memo(function AutoSellRow({
  item,
  seller,
  withdrawalSummary,
  nowMs,
  onRequestMarkSuccess,
  onRequestCancel,
  onPreviewImg,
}: {
  item: AutoSellOrder;
  seller?: UserProfile;
  withdrawalSummary?: UserWithdrawalSummary;
  nowMs: number;
  onRequestMarkSuccess: (item: AutoSellOrder) => void;
  onRequestCancel: (item: AutoSellOrder) => void;
  onPreviewImg: (url: string) => void;
}) {
  const autoStatusLower = String(item.status || '').trim().toLowerCase();
  const isCancelled =
    autoStatusLower === 'cancelled' ||
    autoStatusLower === 'canceled' ||
    autoStatusLower === 'rejected';
  const isSuccess =
    !isCancelled &&
    (autoStatusLower === 'success' ||
      autoStatusLower === 'completed' ||
      autoStatusLower === 'paid' ||
      autoStatusLower === 'approved' ||
      Boolean(item.completedAt));
  const isPending = !isSuccess && !isCancelled;
  const statusLabel = isSuccess
    ? autoStatusLower === 'paid'
      ? 'Paid'
      : 'Success'
    : isCancelled
    ? 'Cancelled'
    : 'Pending';

  const sellerWallets = useMemo(
    () => (seller ? getUserPayoutWallets(seller) : []),
    [seller]
  );
  const matchedWallet = useMemo(
    () =>
      sellerWallets.find((w) => w.accountNumber === item.accountNumber) ||
      sellerWallets.find((w) => w.isOnline) ||
      sellerWallets[0] ||
      seller?.pkrWallet ||
      null,
    [sellerWallets, seller, item.accountNumber]
  );

  const exactBankName =
    (item.bankName && item.bankName !== 'Bank Transfer' ? item.bankName : '') ||
    (matchedWallet?.bankName && matchedWallet.bankName !== 'Bank Transfer'
      ? matchedWallet.bankName
      : '') ||
    item.walletTag;
  const sellerDisplayName =
    item.sellerName ||
    item.sellerUsername ||
    seller?.fullName ||
    seller?.username ||
    'Member';
  const accountTitle = item.accountTitle || matchedWallet?.accountTitle || '—';
  const sellerBalance = Number(seller?.balance || 0);
  const todayDeposit = withdrawalSummary?.todayDeposit ?? 0;
  const todayDepositCount = withdrawalSummary?.todayDepositCount ?? 0;
  const todayWithdrawal = withdrawalSummary?.todayWithdrawal ?? 0;
  const todayWithdrawalCount = withdrawalSummary?.todayWithdrawalCount ?? 0;
  const totalWithdrawal = withdrawalSummary?.totalWithdrawal ?? 0;
  const presence = useMemo(() => isUserPresenceOnline(seller, nowMs), [seller, nowMs]);

  return (
    <div className="py-4 flex flex-col lg:flex-row lg:items-start justify-between gap-4">
      <div className="min-w-0 flex-1 space-y-2.5">
        {/* Header: Amount, Order Status & Live Online/Offline Presence */}
        <div className="flex items-center gap-2 flex-wrap">
          <p className="text-base font-display font-extrabold font-mono-num text-[#1f1216]">
            {item.amountPkr.toLocaleString()} PKR
          </p>
          <span className="px-2 py-0.5 rounded-md bg-[#fbf5f6] border border-[#ebd7dc] text-[11px] font-bold text-[#4b3138]">
            {item.walletTag}
            {exactBankName && exactBankName.toLowerCase() !== item.walletTag.toLowerCase()
              ? ` · ${exactBankName}`
              : ''}
          </span>
          <span
            className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${
              isSuccess
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : isCancelled
                ? 'bg-rose-50 border-rose-200 text-[#c81e3a]'
                : 'bg-amber-50 border-amber-200 text-amber-800'
            }`}
          >
            {statusLabel}
          </span>
          <span
            className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold inline-flex items-center gap-1.5 ${
              presence.online
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                : 'bg-slate-100 border-slate-200 text-slate-600'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                presence.online ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
              }`}
            />
            <span>
              {presence.label}
              {!presence.online ? ` · ${presence.lastSeenText}` : ''}
            </span>
          </span>
        </div>

        {/* User Identity & Current Live PKR Balance */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2 text-xs">
          <div className="bg-[#fbf5f6] border border-[#f2e4e7] rounded-xl px-3 py-2 space-y-0.5">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-[#7d5c65] block">
              User Identity
            </span>
            <p className="font-bold text-[#1f1216] truncate">{sellerDisplayName}</p>
            <p className="text-[11px] font-mono-num text-[#4b3138] truncate">
              {item.sellerUid} · {item.sellerPhone}
            </p>
          </div>

          <div className="bg-[#fbf5f6] border border-[#f2e4e7] rounded-xl px-3 py-2 space-y-0.5">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-[#7d5c65] block">
              User Balance &amp; Lock
            </span>
            <p className="font-bold font-mono-num text-[#c81e3a]">
              Available:{' '}
              {sellerBalance.toLocaleString(undefined, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}{' '}
              PKR
            </p>
            <p className="text-[11px] font-mono-num text-[#4b3138]">
              {isPending ? (
                <span className="font-semibold text-amber-800">
                  Locked in Order: {item.amountPkr.toLocaleString()} PKR
                </span>
              ) : isCancelled ? (
                <span className="text-[#7d5c65]">Locked PKR refunded</span>
              ) : (
                <span className="text-emerald-700 font-semibold">
                  Settled: {item.amountPkr.toLocaleString()} PKR
                </span>
              )}
            </p>
            <p className="text-[11px] font-mono-num text-[#1f1216] pt-0.5">
              Today Deposits:{' '}
              <strong className="text-emerald-700">
                {todayDepositCount} ({todayDeposit.toLocaleString()} PKR)
              </strong>
              {' · '}
              Today Withdrawals:{' '}
              <strong className="text-[#c81e3a]">
                {todayWithdrawalCount} ({todayWithdrawal.toLocaleString()} PKR)
              </strong>
              <span className="text-[#7d5c65]"> · Total: {totalWithdrawal.toLocaleString()} PKR</span>
            </p>
          </div>

          <div className="bg-[#fbf5f6] border border-[#f2e4e7] rounded-xl px-3 py-2 space-y-0.5 sm:col-span-2 xl:col-span-1">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-[#7d5c65] block">
              Payout Account Details
            </span>
            <p className="text-[11px] font-bold text-[#1f1216] truncate">
              {exactBankName} · {accountTitle}
            </p>
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-mono-num font-extrabold text-[#1f1216]">
                {item.accountNumber}
              </span>
              <CopyTextButton value={item.accountNumber} />
            </div>
          </div>
        </div>

        <p className="text-[11px] text-[#7d5c65] font-mono-num">
          Created: {formatTimestamp(item.createdAt)}
          {item.paymentTxId ? ` · TxID: ${item.paymentTxId}` : ''}
        </p>

        {item.cancelReason && (
          <p className="text-[11px] font-semibold text-[#c81e3a]">
            Cancel Reason: {item.cancelReason}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0 lg:pt-1">
        {item.paymentProofUrl && (
          <button
            type="button"
            onClick={() => onPreviewImg(item.paymentProofUrl!)}
            className="h-9 px-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs font-semibold flex items-center gap-1"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Proof</span>
          </button>
        )}

        {isPending ? (
          <>
            <button
              type="button"
              onClick={() => onRequestMarkSuccess(item)}
              className="h-9 px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Mark Paid (Success)</span>
            </button>

            <button
              type="button"
              onClick={() => onRequestCancel(item)}
              className="h-9 px-3 rounded-xl border border-rose-300 text-xs font-semibold text-[#c81e3a] hover:bg-rose-50 flex items-center gap-1"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Cancel &amp; Refund</span>
            </button>
          </>
        ) : (
          <span className="h-9 px-3 rounded-xl bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-600 inline-flex items-center gap-1.5">
            <Lock className="w-3 h-3" />
            <span>Finalized ({statusLabel})</span>
          </span>
        )}
      </div>
    </div>
  );
});

const DeletedRow = React.memo(function DeletedRow({
  item,
  onRequestRestore,
  onRequestPurge,
}: {
  item: DeletedItemSummary;
  onRequestRestore: (item: DeletedItemSummary) => void;
  onRequestPurge: (item: DeletedItemSummary) => void;
}) {
  return (
    <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
      <div className="min-w-0">
        <p className="text-sm font-bold text-[#1f1216]">{item.title}</p>
        <p className="text-xs text-[#7d5c65] font-mono-num">
          {item.subtitle}
          {item.deletedAt ? ` · Deleted ${formatTimestamp(item.deletedAt)}` : ''}
        </p>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => onRequestRestore(item)}
          className="h-9 px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1.5"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Restore / Undelete</span>
        </button>

        <button
          type="button"
          onClick={() => onRequestPurge(item)}
          className="h-9 px-3 rounded-xl border border-rose-200 text-xs font-semibold text-[#c81e3a] hover:bg-rose-50"
        >
          Purge
        </button>
      </div>
    </div>
  );
});

// ============================================================================
// Lazy / Active-Tab Views (Only active tab mounts; isolated search & paging)
// ============================================================================

function buildMergedDepositRequests(
  deposits: DepositRequest[],
  orders: TradeOrder[]
): { items: DepositRequest[]; orderBackedIds: Set<string> } {
  const cleanDeposits = deduplicateActiveDeposits(deposits).filter(
    (d) => !d.deleted && d.requestType !== 'sell'
  );
  const representedDepIds = new Set<string>();
  const representedOrderIds = new Set<string>();
  const representedNumbers = new Set<string>();
  for (const d of cleanDeposits) {
    representedDepIds.add(d.id);
    if (d.orderId) representedOrderIds.add(d.orderId);
    if (d.orderNumber) representedNumbers.add(d.orderNumber.trim().toUpperCase());
  }

  const orderBackedIds = new Set<string>();
  const extraOrderRequests: DepositRequest[] = [];
  for (const o of orders) {
    if (o.deleted || o.isAutoSell || o.type !== 'buy') continue;
    const st = String(o.status || '').trim().toLowerCase();
    if (st === 'available') continue;
    const hasPaymentInfo = Boolean(
      o.claimedBy || o.paymentTxId || o.paymentProofUrl || o.hasCompleteProof || o.completedAt
    );
    if (!hasPaymentInfo) continue;

    const ordNum = o.orderNumber ? o.orderNumber.trim().toUpperCase() : '';
    const alreadyInDeposits =
      representedOrderIds.has(o.id) ||
      representedDepIds.has(o.id) ||
      (o.depositId && representedDepIds.has(o.depositId)) ||
      (ordNum && representedNumbers.has(ordNum));
    if (alreadyInDeposits) continue;

    const mappedStatus: DepositRequest['status'] =
      st === 'completed' || st === 'success' || st === 'approved' || Boolean(o.completedAt)
        ? 'approved'
        : st === 'cancelled' || st === 'canceled' || st === 'rejected'
        ? 'cancelled'
        : 'pending';

    const amt = Number(o.amount || 0);
    const reward = calculateBuyReward(amt);
    const tx = String(o.paymentTxId || '').trim();
    const shot = String(o.paymentProofUrl || '').trim();
    const hasProof =
      st === 'paid' ||
      Boolean(o.hasCompleteProof) ||
      (shot.length > 0 && tx.length > 0 && !tx.startsWith('Awaiting')) ||
      (tx.length > 0 && !tx.startsWith('Awaiting'));

    orderBackedIds.add(o.id);
    extraOrderRequests.push({
      id: o.id,
      orderNumber: o.orderNumber || o.id,
      userPhone: o.claimedBy || o.sellerPhone || '',
      userUid: o.claimedByUid || o.sellerUid || '',
      requestType: o.currency === 'USDT' ? 'usdt_deposit' : 'buy',
      orderId: o.id,
      mode: o.currency === 'USDT' ? 'USDT (BEP-20)' : 'PKR',
      amountPkr: amt,
      amountUsdt: o.usdtAmount,
      rewardPercent: reward.ratePercent,
      baseRewardPkr: reward.rewardPkr,
      rewardPkr: reward.rewardPkr,
      tid: tx || (mappedStatus === 'pending' ? 'Awaiting TID & Proof' : o.orderNumber || o.id),
      screenshotUrl: shot,
      screenshotHash: o.screenshotHash,
      proofSubmitted: hasProof,
      hasCompleteProof: hasProof,
      walletInfo: [o.walletTag, o.accountTitle, o.accountNumber].filter(Boolean).join(' · '),
      status: mappedStatus,
      cancelReason: o.cancelReason,
      claimedAt: o.claimedAt,
      claimExpiresAt: o.claimExpiresAt,
      createdAt: o.paidAt || o.claimedAt || o.createdAt,
      paidAt: o.paidAt,
      processedAt: o.completedAt,
    });
  }

  return {
    items: [...cleanDeposits, ...extraOrderRequests],
    orderBackedIds,
  };
}

const DepositsOrdersTab = React.memo(function DepositsOrdersTab({
  deposits,
  orders,
  onSyncLocal,
  onNotify,
  onPreviewImg,
}: {
  deposits: DepositRequest[];
  orders: TradeOrder[];
  onSyncLocal: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
  onPreviewImg: (url: string) => void;
}) {
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 250);
  const [statusFilter, setStatusFilter] = useState<
    'pending' | 'success' | 'cancelled' | 'all'
  >('pending');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE_DEPOSITS);
  const [cancelTarget, setCancelTarget] = useState<DepositRequest | null>(null);
  const [approveTarget, setApproveTarget] = useState<DepositRequest | null>(null);
  const [approving, setApproving] = useState(false);
  const approvingRef = useRef(false);

  const { items: mergedDeposits, orderBackedIds } = useMemo(
    () => buildMergedDepositRequests(deposits, orders),
    [deposits, orders]
  );

  const filteredDeposits = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return mergedDeposits
      .filter((d) => {
        const st = String(d.status || '').trim().toLowerCase();
        if (statusFilter === 'pending') {
          return st === 'pending' && hasSubmittedPaymentForAdmin(d);
        }
        if (statusFilter === 'success') {
          return st === 'approved' || st === 'success' || st === 'paid' || st === 'completed';
        }
        if (statusFilter === 'cancelled') {
          return st === 'cancelled' || st === 'canceled' || st === 'rejected';
        }
        return true;
      })
      .filter((d) => {
        if (!q) return true;
        return (
          String(d.userUid || '').toLowerCase().includes(q) ||
          String(d.userPhone || '').toLowerCase().includes(q) ||
          String(d.tid || '').toLowerCase().includes(q) ||
          String(d.mode || '').toLowerCase().includes(q) ||
          String(d.orderNumber || '').toLowerCase().includes(q) ||
          String(d.cancelReason || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));
  }, [mergedDeposits, debouncedSearch, statusFilter]);

  const visibleDeposits = useMemo(
    () => filteredDeposits.slice(0, visibleLimit),
    [filteredDeposits, visibleLimit]
  );

  const executeApprove = useCallback(async () => {
    if (!approveTarget || approving || approvingRef.current) return;
    approvingRef.current = true;
    setApproving(true);
    try {
      if (orderBackedIds.has(approveTarget.id)) {
        await adminApproveTradeOrder(approveTarget.id);
      } else {
        await approveDepositRequest(approveTarget.id);
      }
      setApproveTarget(null);
      onSyncLocal();
      onNotify('Marked Success! Principal, Buy Bonus & L1-L3 Commissions credited.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Approval failed.', 'error');
    } finally {
      approvingRef.current = false;
      setApproving(false);
    }
  }, [approveTarget, approving, orderBackedIds, onSyncLocal, onNotify]);

  const handleConfirmCancel = useCallback(
    async (reason: string) => {
      if (!cancelTarget) return;
      if (orderBackedIds.has(cancelTarget.id)) {
        await adminCancelTradeOrderWithReason(cancelTarget.id, reason);
      } else {
        await adminCancelDepositWithReason(cancelTarget.id, reason);
      }
      onSyncLocal();
      onNotify(`Cancelled ${cancelTarget.userUid} request with reason.`, 'info');
    },
    [cancelTarget, orderBackedIds, onSyncLocal, onNotify]
  );

  const approveDetails = useMemo(
    () =>
      approveTarget
        ? [
            {
              label: 'User',
              value: `${approveTarget.userUid} (${approveTarget.userPhone})`,
              mono: true,
            },
            {
              label: 'Amount',
              value: `${approveTarget.amountPkr.toLocaleString()} PKR (${approveTarget.mode})`,
              mono: true,
              accent: true,
            },
            {
              label: 'Bonus Credit',
              value: `+${approveTarget.rewardPkr.toFixed(2)} PKR (${approveTarget.rewardPercent.toFixed(2)}%)`,
              mono: true,
            },
            { label: 'TxID / TID', value: approveTarget.tid || '—', mono: true },
          ]
        : [],
    [approveTarget]
  );

  const handleCancelApproveModal = useCallback(() => {
    if (!approving) setApproveTarget(null);
  }, [approving]);

  return (
    <div className="fintech-card rounded-3xl p-5 space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-display font-bold text-[#1f1216]">
            Deposit &amp; Buy Payment Requests ({filteredDeposits.length})
          </h2>
          <p className="text-[11px] text-[#7d5c65]">
            Pending shows only verified requests with both Screenshot Proof &amp; TID.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 text-[#8f6c75] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setVisibleLimit(PAGE_SIZE_DEPOSITS);
              }}
              placeholder="Search UID, phone, TxID..."
              className="h-9 pl-8 pr-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs w-full sm:w-56"
            />
          </div>
          {(
            [
              { id: 'pending', label: 'Pending' },
              { id: 'success', label: 'Success' },
              { id: 'cancelled', label: 'Cancelled' },
              { id: 'all', label: 'All' },
            ] as const
          ).map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => {
                setStatusFilter(st.id);
                setVisibleLimit(PAGE_SIZE_DEPOSITS);
              }}
              className={`h-9 px-3 rounded-xl text-xs font-semibold border ${
                statusFilter === st.id
                  ? 'bg-[#c81e3a] text-white border-[#c81e3a]'
                  : 'bg-[#fbf5f6] text-[#4b3138] border-[#ebd7dc]'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>
      </div>

      {filteredDeposits.length === 0 ? (
        <p className="text-xs text-[#7d5c65] py-6 text-center">
          No matching deposit or order payment requests.
        </p>
      ) : (
        <>
          <div className="divide-y divide-[#f2e4e7]">
            {visibleDeposits.map((dep) => (
              <DepositRow
                key={dep.id}
                dep={dep}
                onPreviewImg={onPreviewImg}
                onRequestApprove={setApproveTarget}
                onRequestCancel={setCancelTarget}
              />
            ))}
          </div>

          {visibleDeposits.length < filteredDeposits.length && (
            <div className="pt-2 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setVisibleLimit((n) => n + PAGE_SIZE_DEPOSITS)}
                className="h-9 px-4 rounded-xl bg-[#fbf5f6] hover:bg-[#f4e6e9] border border-[#ebd7dc] text-xs font-semibold text-[#c81e3a] flex items-center gap-1.5"
              >
                <ChevronDown className="w-3.5 h-3.5" />
                <span>
                  Load More ({filteredDeposits.length - visibleDeposits.length} remaining)
                </span>
              </button>
            </div>
          )}
        </>
      )}

      {cancelTarget && (
        <CancelReasonModal
          title="Cancel Deposit / Buy Order"
          subtitle={`${cancelTarget.userUid} · ${cancelTarget.amountPkr.toLocaleString()} PKR (${cancelTarget.mode})`}
          onClose={() => setCancelTarget(null)}
          onConfirm={handleConfirmCancel}
        />
      )}

      <ActionConfirmModal
        open={Boolean(approveTarget)}
        tone="primary"
        badgeText="Confirm Approval"
        title="Approve deposit / buy request as Success?"
        subtitle="Confirming credits the user's Principal, Buy Bonus, and L1–L3 referral commissions immediately."
        details={approveDetails}
        confirmLabel="Confirm & Mark Success"
        cancelLabel="Cancel"
        busy={approving}
        onConfirm={executeApprove}
        onCancel={handleCancelApproveModal}
      />
    </div>
  );
});

const OrderExpiryBadge = React.memo(function OrderExpiryBadge({
  expiresAtMs,
}: {
  expiresAtMs: number;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (expiresAtMs <= 0) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [expiresAtMs]);
  if (expiresAtMs <= 0) return null;
  return (
    <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[10px] font-bold font-mono-num text-amber-900 inline-flex items-center gap-1">
      <Clock className="w-3 h-3" />
      <span>{formatRemainingMmSs(expiresAtMs, now)}</span>
    </span>
  );
});

function getEffectiveOrderStage(
  o: TradeOrder,
  linkedDep?: DepositRequest
): 'pending' | 'available' | 'completed' | 'cancelled' {
  const st = String(o.status || '').trim().toLowerCase();
  const depSt = String(linkedDep?.status || '').trim().toLowerCase();
  if (
    st === 'cancelled' ||
    st === 'canceled' ||
    st === 'rejected' ||
    depSt === 'cancelled' ||
    depSt === 'canceled' ||
    depSt === 'rejected'
  ) {
    return 'cancelled';
  }
  const hasCompletedState =
    st === 'completed' ||
    st === 'success' ||
    st === 'approved' ||
    Boolean(o.completedAt) ||
    depSt === 'approved' ||
    depSt === 'success' ||
    depSt === 'paid';
  if (hasCompletedState) {
    return 'completed';
  }
  // If buyer claimed OR submitted proof while linked deposit is still pending approval -> Pending
  if (st === 'claimed' || ((st === 'paid' || o.id.startsWith('dep-')) && depSt === 'pending')) {
    return 'pending';
  }
  if (st === 'paid') {
    return 'completed';
  }
  if (st === 'available' && o.active !== false) return 'available';
  return 'completed';
}

function getOrderedActiveTradeOrders(orders: TradeOrder[], deposits: DepositRequest[]): TradeOrder[] {
  const depMap = new Map<string, DepositRequest>();
  for (const d of deposits) {
    if (d.deleted) continue;
    depMap.set(d.id, d);
    if (d.orderId && !depMap.has(d.orderId)) depMap.set(d.orderId, d);
  }
  const stagePriority = (o: TradeOrder): number => {
    const linked = (o.depositId ? depMap.get(o.depositId) : undefined) || depMap.get(o.id);
    const stage = getEffectiveOrderStage(o, linked);
    if (stage === 'pending') return 0;
    if (stage === 'available') return 1;
    if (stage === 'completed') return 2;
    return 3;
  };
  const sorted = orders
    .filter((o) => !o.deleted)
    .slice()
    .sort((a, b) => {
      const pDiff = stagePriority(a) - stagePriority(b);
      if (pDiff !== 0) return pDiff;
      const aTs = toTimestampMs(a.paidAt || a.claimedAt || a.createdAt);
      const bTs = toTimestampMs(b.paidAt || b.claimedAt || b.createdAt);
      return bTs - aTs;
    });
  return deduplicateOrdersByNumber(sorted);
}

const AdminOrderRow = React.memo(function AdminOrderRow({
  ord,
  linkedDep,
  buyer,
  seller,
  onInspect,
  onPreviewImg,
  onApprove,
  onRelease,
  onCancel,
}: {
  ord: TradeOrder;
  linkedDep?: DepositRequest;
  buyer?: UserProfile;
  seller?: UserProfile;
  onInspect: (ord: TradeOrder) => void;
  onPreviewImg: (url: string) => void;
  onApprove: (ord: TradeOrder) => void;
  onRelease: (ord: TradeOrder) => void;
  onCancel: (ord: TradeOrder) => void;
}) {
  const ordStatusLower = String(ord.status || '').trim().toLowerCase();
  const depStatusLower = String(linkedDep?.status || '').trim().toLowerCase();
  const isCancelled =
    ordStatusLower === 'cancelled' ||
    ordStatusLower === 'canceled' ||
    ordStatusLower === 'rejected' ||
    depStatusLower === 'cancelled' ||
    depStatusLower === 'canceled' ||
    depStatusLower === 'rejected';
  const isSuccess =
    !isCancelled &&
    (ordStatusLower === 'completed' ||
      ordStatusLower === 'success' ||
      ordStatusLower === 'approved' ||
      Boolean(ord.completedAt) ||
      depStatusLower === 'approved' ||
      depStatusLower === 'success' ||
      depStatusLower === 'paid');
  const isPendingProofSubmitted =
    !isCancelled &&
    !isSuccess &&
    depStatusLower === 'pending' &&
    (ordStatusLower === 'paid' || hasValidDepositProof(linkedDep) || Boolean(ord.hasCompleteProof));
  const isPaid = !isCancelled && !isSuccess && !isPendingProofSubmitted && ordStatusLower === 'paid';
  const isFinalized = isSuccess || isPaid || isCancelled;
  const isClaimedActive =
    !isFinalized && (ordStatusLower === 'claimed' || isPendingProofSubmitted || depStatusLower === 'pending');
  const statusLabel = isSuccess
    ? 'Success'
    : isPaid
    ? 'Paid'
    : isCancelled
    ? 'Cancelled'
    : isPendingProofSubmitted
    ? 'Proof Submitted · Pending Confirm'
    : ordStatusLower === 'claimed'
    ? 'Claimed · Awaiting Proof'
    : ord.status;
  const expiresAtMs =
    isClaimedActive && !isPendingProofSubmitted ? getClaimExpiresAtMs(ord) : 0;
  const proofImg = ord.paymentProofUrl || linkedDep?.screenshotUrl;
  const txId = ord.paymentTxId || linkedDep?.tid;
  const bankLabel = ord.bankName || ord.walletTag;
  const isUsdtDepositOrder = linkedDep?.mode === 'USDT (BEP-20)' || ord.currency === 'USDT';

  return (
    <div className="py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-extrabold font-mono-num text-[#1f1216]">
            {isUsdtDepositOrder && linkedDep?.amountUsdt
              ? `${linkedDep.amountUsdt} USDT (${ord.amount.toLocaleString()} PKR)`
              : `${ord.amount.toLocaleString()} ${ord.currency}`}
          </span>
          <span className="px-2 py-0.5 rounded-md bg-[#fbf5f6] border border-[#ebd7dc] text-[11px] font-bold text-[#4b3138]">
            {ord.walletTag}
            {bankLabel && bankLabel !== ord.walletTag ? ` · ${bankLabel}` : ''}
          </span>
          {ord.orderNumber && (
            <span className="px-2 py-0.5 rounded-md bg-white border border-[#ebd7dc] text-[10px] font-mono-num font-bold text-[#7d5c65]">
              #{ord.orderNumber}
            </span>
          )}
          {ord.isAutoSell && (
            <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-900">
              Seller Withdraw Order
            </span>
          )}
          <span
            className={`px-2 py-0.5 rounded-md border text-[11px] font-bold capitalize ${
              isSuccess || isPaid
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : isCancelled
                ? 'bg-rose-50 border-rose-200 text-[#c81e3a]'
                : isPendingProofSubmitted
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                : isClaimedActive
                ? 'bg-amber-50 border-amber-200 text-amber-800'
                : 'bg-slate-100 border-slate-200 text-slate-700'
            }`}
          >
            {statusLabel}
          </span>
          {expiresAtMs > 0 && <OrderExpiryBadge expiresAtMs={expiresAtMs} />}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#7d5c65] font-mono-num">
          {ord.accountNumber && (
            <span className="inline-flex items-center gap-1.5">
              <span>
                Acc: <strong className="text-[#1f1216]">{ord.accountNumber}</strong>
              </span>
              <CopyTextButton value={ord.accountNumber} label="Copy" />
            </span>
          )}
          {ord.accountTitle && <span>Title: {ord.accountTitle}</span>}
          {(ord.claimedByUid || ord.claimedBy) && (
            <span>
              Buyer: {buyer?.fullName || buyer?.username || 'Member'} (
              {ord.claimedByUid || ord.claimedBy})
            </span>
          )}
          {(ord.sellerUid || ord.sellerPhone) && (
            <span>
              Seller: {seller?.fullName || seller?.username || 'Member'} (
              {ord.sellerUid || ord.sellerPhone})
            </span>
          )}
        </div>

        <p className="text-[11px] text-[#7d5c65] font-mono-num">
          {formatTimestamp(ord.createdAt)}
          {txId ? ` · TxID: ${txId}` : ''}
        </p>
        {ord.cancelReason && (
          <p className="text-[11px] font-semibold text-[#c81e3a]">
            Cancel Reason: {ord.cancelReason}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => onInspect(ord)}
          className="h-9 px-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs font-semibold text-[#4b3138] hover:bg-[#f4e6e9] flex items-center gap-1"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>Details</span>
        </button>

        {proofImg && (
          <button
            type="button"
            onClick={() => onPreviewImg(proofImg)}
            className="h-9 px-3 rounded-xl bg-white border border-[#ebd7dc] text-xs font-semibold flex items-center gap-1"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>Proof</span>
          </button>
        )}

        {!isFinalized ? (
          <>
            <button
              type="button"
              onClick={() => onApprove(ord)}
              className="h-9 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Approve</span>
            </button>

            {isClaimedActive && !isPendingProofSubmitted && (
              <button
                type="button"
                onClick={() => onRelease(ord)}
                className="h-9 px-3 rounded-xl bg-white border border-amber-300 text-amber-900 hover:bg-amber-50 text-xs font-semibold"
              >
                Release Claim
              </button>
            )}

            <button
              type="button"
              onClick={() => onCancel(ord)}
              className="h-9 px-3 rounded-xl border border-rose-300 text-xs font-semibold text-[#c81e3a] hover:bg-rose-50 flex items-center gap-1"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Cancel</span>
            </button>
          </>
        ) : (
          <span className="h-9 px-3 rounded-xl bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-600 inline-flex items-center gap-1.5">
            <Lock className="w-3 h-3" />
            <span>Finalized ({statusLabel})</span>
          </span>
        )}
      </div>
    </div>
  );
});

const OrdersAdminTab = React.memo(function OrdersAdminTab({
  orders,
  deposits,
  users,
  settings,
  onSyncLocal,
  onNotify,
  onPreviewImg,
}: {
  orders: TradeOrder[];
  deposits: DepositRequest[];
  users: UserProfile[];
  settings: AppSettings;
  onSyncLocal: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
  onPreviewImg: (url: string) => void;
}) {
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 250);
  const [statusFilter, setStatusFilter] = useState<
    'pending' | 'available' | 'completed' | 'cancelled' | 'all'
  >('pending');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE_LIST);
  const [inspectTarget, setInspectTarget] = useState<TradeOrder | null>(null);
  const [approveTarget, setApproveTarget] = useState<TradeOrder | null>(null);
  const [approving, setApproving] = useState(false);
  const approvingRef = useRef(false);
  const [cancelTarget, setCancelTarget] = useState<TradeOrder | null>(null);
  const [releaseTarget, setReleaseTarget] = useState<TradeOrder | null>(null);
  const [releasing, setReleasing] = useState(false);
  const releasingRef = useRef(false);

  // Admin Create / Place Order State
  const [createOpen, setCreateOpen] = useState(false);
  const [createKind, setCreateKind] = useState<'buy_order' | 'sell_order'>('buy_order');
  const [buyAmountInput, setBuyAmountInput] = useState('5000');
  const [buyChannel, setBuyChannel] = useState('EasyPaisa');
  const [buyCustomChannel, setBuyCustomChannel] = useState('');
  const [buyNote, setBuyNote] = useState('');
  const [sellUserSearch, setSellUserSearch] = useState('');
  const [selectedSellPhone, setSelectedSellPhone] = useState('');
  const [sellAmountInput, setSellAmountInput] = useState('');
  const [placeConfirmOpen, setPlaceConfirmOpen] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);
  const placingRef = useRef(false);

  const availableOrderChannels = useMemo(() => {
    const accounts = settings.buyPaymentAccounts || DEFAULT_BUY_PAYMENT_ACCOUNTS;
    const seen = new Set<string>();
    const list: string[] = [];
    for (const cfg of Object.values(accounts)) {
      if (!cfg) continue;
      const name = (cfg.bankName || cfg.method || '').trim();
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      list.push(name);
    }
    list.push('Custom Wallet / Bank');
    return list;
  }, [settings.buyPaymentAccounts]);

  const sellEligibleUsers = useMemo(() => {
    const q = sellUserSearch.trim().toLowerCase();
    return users
      .filter((u) => !u.deleted && Number(u.balance || 0) >= ADMIN_MIN_CUSTOM_SELL_PKR)
      .filter((u) => {
        if (!q) return true;
        return (
          String(u.uid || '').toLowerCase().includes(q) ||
          String(u.phone || '').toLowerCase().includes(q) ||
          String(u.fullName || u.username || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => Number(b.balance || 0) - Number(a.balance || 0))
      .slice(0, 40);
  }, [users, sellUserSearch]);

  const selectedSellUser = useMemo(() => {
    if (selectedSellPhone) {
      const found = sellEligibleUsers.find(
        (u) => sanitizePhoneKey(u.phone) === sanitizePhoneKey(selectedSellPhone)
      );
      if (found) return found;
    }
    return sellEligibleUsers[0] || null;
  }, [selectedSellPhone, sellEligibleUsers]);

  const userByPhone = useMemo(() => {
    const map = new Map<string, UserProfile>();
    for (const u of users) {
      map.set(sanitizePhoneKey(u.phone), u);
    }
    return map;
  }, [users]);

  const depositById = useMemo(() => {
    const map = new Map<string, DepositRequest>();
    for (const d of deposits) {
      if (d.deleted) continue;
      map.set(d.id, d);
      if (d.orderId && !map.has(d.orderId)) {
        map.set(d.orderId, d);
      }
    }
    return map;
  }, [deposits]);

  const { allOrders: cleanOrders, depositBackedIds } = useMemo(() => {
    const baseOrders = getOrderedActiveTradeOrders(orders, deposits);
    const representedOrderIds = new Set<string>();
    const representedDepositIds = new Set<string>();
    const representedNumbers = new Set<string>();
    for (const o of baseOrders) {
      representedOrderIds.add(o.id);
      if (o.depositId) representedDepositIds.add(o.depositId);
      if (o.orderNumber) representedNumbers.add(o.orderNumber.trim().toUpperCase());
    }

    const backedIds = new Set<string>();
    const virtualOrders: TradeOrder[] = [];
    for (const d of deduplicateActiveDeposits(deposits)) {
      if (d.deleted || d.requestType === 'sell') continue;
      if (String(d.status || '').trim().toLowerCase() !== 'pending') continue;
      const ordNum = d.orderNumber ? d.orderNumber.trim().toUpperCase() : '';
      const alreadyInOrders =
        representedDepositIds.has(d.id) ||
        (d.orderId && representedOrderIds.has(d.orderId)) ||
        representedOrderIds.has(d.id) ||
        (ordNum && representedNumbers.has(ordNum));
      if (alreadyInOrders) continue;

      const hasProof = hasValidDepositProof(d);
      const isUsdt = d.mode === 'USDT (BEP-20)' || d.requestType === 'usdt_deposit';
      const walletParts = (d.walletInfo || '').split('·').map((s) => s.trim());
      backedIds.add(d.id);
      virtualOrders.push({
        id: d.id,
        orderNumber: d.orderNumber || d.id,
        type: 'buy',
        currency: isUsdt ? 'USDT' : 'PKR',
        amount: Number(d.amountPkr || 0),
        rangeId: matchPkrRangeId(d.amountPkr),
        walletTag: isUsdt ? 'USDT (BEP-20)' : walletParts[0] || 'PKR Buy',
        bankName: isUsdt ? 'BEP-20 (BSC)' : walletParts[0] || undefined,
        accountTitle: walletParts.length >= 3 ? walletParts[1] : undefined,
        accountNumber:
          walletParts.length >= 3 ? walletParts[2] : walletParts[1] || undefined,
        active: true,
        status: hasProof ? 'paid' : 'claimed',
        claimedBy: d.userPhone,
        claimedByUid: d.userUid,
        claimedAt: d.claimedAt || d.createdAt,
        claimExpiresAt: hasProof ? undefined : d.claimExpiresAt,
        paidAt: d.paidAt,
        paymentTxId: d.tid && !d.tid.startsWith('Awaiting') ? d.tid : undefined,
        paymentProofUrl: d.screenshotUrl || undefined,
        hasCompleteProof: hasProof,
        depositId: d.id,
        createdAt: d.createdAt,
      });
    }

    return {
      allOrders: [...virtualOrders, ...baseOrders],
      depositBackedIds: backedIds,
    };
  }, [orders, deposits]);

  const getOrderStage = useCallback(
    (o: TradeOrder): 'pending' | 'available' | 'completed' | 'cancelled' => {
      const linkedDep =
        (o.depositId ? depositById.get(o.depositId) : undefined) || depositById.get(o.id);
      return getEffectiveOrderStage(o, linkedDep);
    },
    [depositById]
  );

  const counts = useMemo(() => {
    let pending = 0;
    let available = 0;
    let completed = 0;
    let cancelled = 0;
    for (const o of cleanOrders) {
      const stage = getOrderStage(o);
      if (stage === 'completed') completed += 1;
      else if (stage === 'cancelled') cancelled += 1;
      else if (stage === 'pending') pending += 1;
      else if (stage === 'available') available += 1;
    }
    return { pending, available, completed, cancelled, total: cleanOrders.length };
  }, [cleanOrders, getOrderStage]);

  const filteredOrders = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return cleanOrders
      .filter((o) => {
        if (statusFilter === 'all') return true;
        return getOrderStage(o) === statusFilter;
      })
      .filter((o) => {
        if (!q) return true;
        const buyer = o.claimedBy ? userByPhone.get(sanitizePhoneKey(o.claimedBy)) : undefined;
        const seller = o.sellerPhone ? userByPhone.get(sanitizePhoneKey(o.sellerPhone)) : undefined;
        return (
          String(o.orderNumber || '').toLowerCase().includes(q) ||
          String(o.id || '').toLowerCase().includes(q) ||
          String(o.walletTag || '').toLowerCase().includes(q) ||
          String(o.bankName || '').toLowerCase().includes(q) ||
          String(o.accountTitle || '').toLowerCase().includes(q) ||
          String(o.accountNumber || '').toLowerCase().includes(q) ||
          String(o.claimedByUid || '').toLowerCase().includes(q) ||
          String(o.claimedBy || '').toLowerCase().includes(q) ||
          String(o.sellerUid || '').toLowerCase().includes(q) ||
          String(o.sellerPhone || '').toLowerCase().includes(q) ||
          String(o.paymentTxId || '').toLowerCase().includes(q) ||
          String(o.amount || '').includes(q) ||
          String(buyer?.fullName || buyer?.username || '').toLowerCase().includes(q) ||
          String(seller?.fullName || seller?.username || '').toLowerCase().includes(q)
        );
      })
      .sort(
        (a, b) =>
          toTimestampMs(b.paidAt || b.claimedAt || b.createdAt) -
          toTimestampMs(a.paidAt || a.claimedAt || a.createdAt)
      );
  }, [cleanOrders, debouncedSearch, getOrderStage, statusFilter, userByPhone]);

  const visibleOrders = useMemo(
    () => filteredOrders.slice(0, visibleLimit),
    [filteredOrders, visibleLimit]
  );

  const handleRequestPlaceOrder = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (placingOrder || placingRef.current) return;
      if (createKind === 'buy_order') {
        const amt = Number(buyAmountInput);
        if (!Number.isFinite(amt) || amt < MIN_PKR_DEPOSIT) {
          onNotify(
            `Minimum Buy Order amount is ${MIN_PKR_DEPOSIT.toLocaleString()} PKR.`,
            'error'
          );
          return;
        }
        if (buyChannel === 'Custom Wallet / Bank' && !buyCustomChannel.trim()) {
          onNotify('Enter the custom Wallet / Bank name.', 'error');
          return;
        }
        setPlaceConfirmOpen(true);
      } else {
        if (!selectedSellUser) {
          onNotify(
            `Select a member with at least ${ADMIN_MIN_CUSTOM_SELL_PKR} PKR balance.`,
            'error'
          );
          return;
        }
        const amt = Number(sellAmountInput);
        const bal = Number(selectedSellUser.balance || 0);
        if (!Number.isFinite(amt) || amt < ADMIN_MIN_CUSTOM_SELL_PKR) {
          onNotify(
            `Minimum Withdraw / Sell Order amount is ${ADMIN_MIN_CUSTOM_SELL_PKR} PKR.`,
            'error'
          );
          return;
        }
        if (amt > bal) {
          onNotify(
            `Amount (${amt.toLocaleString()} PKR) exceeds member balance (${bal.toLocaleString()} PKR).`,
            'error'
          );
          return;
        }
        setPlaceConfirmOpen(true);
      }
    },
    [
      buyAmountInput,
      buyChannel,
      buyCustomChannel,
      createKind,
      onNotify,
      placingOrder,
      selectedSellUser,
      sellAmountInput,
    ]
  );

  const executePlaceOrder = useCallback(async () => {
    if (placingOrder || placingRef.current) return;
    placingRef.current = true;
    setPlacingOrder(true);
    try {
      if (createKind === 'buy_order') {
        const resolvedChannel =
          buyChannel === 'Custom Wallet / Bank' ? buyCustomChannel.trim() : buyChannel;
        const created = await adminPlaceOrder({
          orderType: 'buy_order',
          amountPkr: Number(buyAmountInput),
          walletTag: resolvedChannel,
          customBonusNote: buyNote.trim() || undefined,
        });
        setPlaceConfirmOpen(false);
        setBuyNote('');
        setBuyCustomChannel('');
        setCreateOpen(false);
        setStatusFilter('available');
        onSyncLocal();
        onNotify(
          `Buy Order ${created.orderNumber || created.id} (${created.amount.toLocaleString()} PKR · ${created.walletTag}) placed live!`
        );
      } else if (selectedSellUser) {
        const created = await adminPlaceOrder({
          orderType: 'sell_order',
          userIdentifier: selectedSellUser.rtdbKey || selectedSellUser.phone,
          amountPkr: Number(sellAmountInput),
        });
        setPlaceConfirmOpen(false);
        setSellAmountInput('');
        setCreateOpen(false);
        setStatusFilter('available');
        onSyncLocal();
        onNotify(
          `Withdraw / Sell Order ${created.orderNumber || created.id} (${created.amount.toLocaleString()} PKR) placed for ${selectedSellUser.uid}!`
        );
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to place order.', 'error');
    } finally {
      placingRef.current = false;
      setPlacingOrder(false);
    }
  }, [
    buyAmountInput,
    buyChannel,
    buyCustomChannel,
    buyNote,
    createKind,
    onNotify,
    onSyncLocal,
    placingOrder,
    selectedSellUser,
    sellAmountInput,
  ]);

  const placeOrderDetails = useMemo(() => {
    if (createKind === 'buy_order') {
      const resolvedChannel =
        buyChannel === 'Custom Wallet / Bank' ? buyCustomChannel.trim() : buyChannel;
      return [
        { label: 'Order Type', value: 'Buy Order (Live Available)' },
        {
          label: 'Amount',
          value: `${Number(buyAmountInput || 0).toLocaleString()} PKR`,
          mono: true,
          accent: true,
        },
        { label: 'Channel / Wallet', value: resolvedChannel || 'EasyPaisa' },
        ...(buyNote.trim() ? [{ label: 'Note', value: buyNote.trim() }] : []),
      ];
    }
    return [
      { label: 'Order Type', value: 'Member Withdraw / Sell Order' },
      {
        label: 'Member',
        value: selectedSellUser
          ? `${selectedSellUser.uid} (${selectedSellUser.phone})`
          : '—',
        mono: true,
      },
      {
        label: 'Amount',
        value: `${Number(sellAmountInput || 0).toLocaleString()} PKR`,
        mono: true,
        accent: true,
      },
    ];
  }, [
    buyAmountInput,
    buyChannel,
    buyCustomChannel,
    buyNote,
    createKind,
    selectedSellUser,
    sellAmountInput,
  ]);

  const closePlaceModal = useCallback(() => {
    if (!placingOrder) setPlaceConfirmOpen(false);
  }, [placingOrder]);

  const executeApproveOrder = useCallback(async () => {
    if (!approveTarget || approving || approvingRef.current) return;
    approvingRef.current = true;
    setApproving(true);
    try {
      if (depositBackedIds.has(approveTarget.id)) {
        await approveDepositRequest(approveTarget.depositId || approveTarget.id);
      } else {
        await adminApproveTradeOrder(approveTarget.id);
      }
      setApproveTarget(null);
      setInspectTarget(null);
      onSyncLocal();
      onNotify(`Order ${approveTarget.orderNumber || approveTarget.id} confirmed as Success.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Approval failed.', 'error');
    } finally {
      approvingRef.current = false;
      setApproving(false);
    }
  }, [approveTarget, approving, depositBackedIds, onNotify, onSyncLocal]);

  const handleConfirmCancelOrder = useCallback(
    async (reason: string) => {
      if (!cancelTarget) return;
      if (depositBackedIds.has(cancelTarget.id)) {
        await adminCancelDepositWithReason(cancelTarget.depositId || cancelTarget.id, reason);
      } else {
        await adminCancelTradeOrderWithReason(cancelTarget.id, reason);
      }
      setInspectTarget(null);
      onSyncLocal();
      onNotify(`Order ${cancelTarget.orderNumber || cancelTarget.id} cancelled.`, 'info');
    },
    [cancelTarget, depositBackedIds, onNotify, onSyncLocal]
  );

  const executeForceRelease = useCallback(async () => {
    if (!releaseTarget || releasing || releasingRef.current) return;
    releasingRef.current = true;
    setReleasing(true);
    try {
      if (depositBackedIds.has(releaseTarget.id)) {
        await cancelPendingDeposit(
          releaseTarget.depositId || releaseTarget.id,
          releaseTarget.claimedBy || '',
          true
        );
      } else {
        await releaseTradeOrder(releaseTarget.id, '', true);
      }
      setReleaseTarget(null);
      setInspectTarget(null);
      onSyncLocal();
      onNotify('Order claim released cleanly.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Release failed.', 'error');
    } finally {
      releasingRef.current = false;
      setReleasing(false);
    }
  }, [depositBackedIds, onNotify, onSyncLocal, releaseTarget, releasing]);

  return (
    <div className="fintech-card rounded-3xl p-5 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-display font-bold text-[#1f1216]">
            Orders Management ({filteredOrders.length})
          </h2>
          <p className="text-xs text-[#7d5c65]">
            Place new Buy or Member Withdraw/Sell orders directly, or inspect, confirm, release, and cancel orders cleanly in one place.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCreateOpen((v) => !v)}
            className="h-9 px-3.5 rounded-xl bg-[#1f1216] hover:bg-[#3a2229] text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{createOpen ? 'Hide Order Form' : 'Create / Place Order'}</span>
          </button>

          <div className="relative flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 text-[#8f6c75] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setVisibleLimit(PAGE_SIZE_LIST);
              }}
              placeholder="Search order #, UID, phone, account, TxID..."
              className="h-9 pl-8 pr-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs w-full sm:w-64"
            />
          </div>
          {(
            [
              { id: 'pending', label: `Pending / Claimed (${counts.pending})` },
              { id: 'available', label: `Available (${counts.available})` },
              { id: 'completed', label: `Paid / Success (${counts.completed})` },
              { id: 'cancelled', label: `Cancelled (${counts.cancelled})` },
              { id: 'all', label: `All (${counts.total})` },
            ] as const
          ).map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => {
                setStatusFilter(st.id);
                setVisibleLimit(PAGE_SIZE_LIST);
              }}
              className={`h-9 px-3 rounded-xl text-xs font-semibold border ${
                statusFilter === st.id
                  ? 'bg-[#c81e3a] text-white border-[#c81e3a]'
                  : 'bg-[#fbf5f6] text-[#4b3138] border-[#ebd7dc]'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>
      </div>

      {createOpen && (
        <form
          onSubmit={handleRequestPlaceOrder}
          className="rounded-2xl bg-[#fbf5f6] border border-[#ebd7dc] p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs sm:text-sm font-display font-bold text-[#1f1216]">
                Place New Order Directly
              </h3>
              <p className="text-[11px] text-[#7d5c65]">
                Create a live Buy order or trigger a custom Withdraw / Sell order from a member&apos;s balance.
              </p>
            </div>
            <div className="flex items-center gap-1.5 p-1 bg-white border border-[#ebd7dc] rounded-xl">
              <button
                type="button"
                onClick={() => setCreateKind('buy_order')}
                className={`h-8 px-3 rounded-lg text-xs font-bold ${
                  createKind === 'buy_order'
                    ? 'bg-[#c81e3a] text-white'
                    : 'text-[#4b3138] hover:bg-[#fbf5f6]'
                }`}
              >
                Buy Order
              </button>
              <button
                type="button"
                onClick={() => setCreateKind('sell_order')}
                className={`h-8 px-3 rounded-lg text-xs font-bold ${
                  createKind === 'sell_order'
                    ? 'bg-[#c81e3a] text-white'
                    : 'text-[#4b3138] hover:bg-[#fbf5f6]'
                }`}
              >
                Withdraw / Sell Order
              </button>
            </div>
          </div>

          {createKind === 'buy_order' ? (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-semibold text-[#4b3138] mb-1">
                  Amount (PKR · Min {MIN_PKR_DEPOSIT})
                </label>
                <input
                  type="number"
                  min={MIN_PKR_DEPOSIT}
                  required
                  value={buyAmountInput}
                  onChange={(e) => setBuyAmountInput(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-white border border-[#ebd7dc] text-sm font-mono-num"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#4b3138] mb-1">
                  Wallet / Bank Channel
                </label>
                <select
                  value={buyChannel}
                  onChange={(e) => setBuyChannel(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-white border border-[#ebd7dc] text-sm"
                >
                  {availableOrderChannels.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                </select>
              </div>

              {buyChannel === 'Custom Wallet / Bank' ? (
                <div>
                  <label className="block text-[11px] font-semibold text-[#4b3138] mb-1">
                    Custom Wallet / Bank Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={buyCustomChannel}
                    onChange={(e) => setBuyCustomChannel(e.target.value)}
                    placeholder="e.g. Zindigi, HBL, Meezan"
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#ebd7dc] text-sm"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-semibold text-[#4b3138] mb-1">
                    Optional Badge / Note
                  </label>
                  <input
                    type="text"
                    value={buyNote}
                    onChange={(e) => setBuyNote(e.target.value)}
                    placeholder="e.g. Instant Approval"
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#ebd7dc] text-sm"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={placingOrder}
                className="h-10 px-4 rounded-xl bg-[#c81e3a] hover:bg-[#a9162f] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                <Plus className="w-4 h-4" />
                <span>{placingOrder ? 'Placing...' : 'Place Buy Order'}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block text-[11px] font-semibold text-[#4b3138] mb-1">
                    Filter Member (UID / Phone / Name)
                  </label>
                  <input
                    type="text"
                    value={sellUserSearch}
                    onChange={(e) => setSellUserSearch(e.target.value)}
                    placeholder="Search user with balance >= 100..."
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#ebd7dc] text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#4b3138] mb-1">
                    Select Member ({sellEligibleUsers.length} eligible)
                  </label>
                  <select
                    value={selectedSellUser?.phone || ''}
                    onChange={(e) => setSelectedSellPhone(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#ebd7dc] text-xs font-mono-num"
                  >
                    {sellEligibleUsers.length === 0 ? (
                      <option value="">No member with balance &gt;= 100 PKR</option>
                    ) : (
                      sellEligibleUsers.map((u) => (
                        <option key={u.rtdbKey || u.phone} value={u.phone}>
                          {u.uid} · {u.fullName || u.phone} · {Number(u.balance || 0).toLocaleString()} PKR
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#4b3138] mb-1">
                    Withdraw / Sell Amount (Min {ADMIN_MIN_CUSTOM_SELL_PKR} PKR)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={ADMIN_MIN_CUSTOM_SELL_PKR}
                      max={selectedSellUser ? Number(selectedSellUser.balance || 0) : undefined}
                      step="1"
                      required
                      value={sellAmountInput}
                      onChange={(e) => setSellAmountInput(e.target.value)}
                      placeholder="e.g. 100, 500..."
                      className="flex-1 h-10 px-3 rounded-xl bg-white border border-[#ebd7dc] text-sm font-mono-num"
                    />
                    <button
                      type="submit"
                      disabled={placingOrder || !selectedSellUser}
                      className="h-10 px-4 rounded-xl bg-[#c81e3a] hover:bg-[#a9162f] text-white text-xs font-semibold shrink-0 disabled:opacity-50"
                    >
                      {placingOrder ? 'Placing...' : 'Place Sell'}
                    </button>
                  </div>
                </div>
              </div>

              {selectedSellUser && (
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="text-[#7d5c65]">
                    Available:{' '}
                    <strong className="text-[#1f1216] font-mono-num">
                      {Number(selectedSellUser.balance || 0).toLocaleString()} PKR
                    </strong>
                  </span>
                  {[25, 50, 100].map((pct) => {
                    const bal = Number(selectedSellUser.balance || 0);
                    const val = Math.floor((bal * pct) / 100);
                    return (
                      <button
                        key={pct}
                        type="button"
                        disabled={val < ADMIN_MIN_CUSTOM_SELL_PKR}
                        onClick={() => setSellAmountInput(String(val))}
                        className="h-7 px-2.5 rounded-lg bg-white border border-[#ebd7dc] text-[11px] font-bold text-[#c81e3a] hover:bg-rose-50 disabled:opacity-40"
                      >
                        {pct === 100 ? 'Max' : `${pct}%`} ({val.toLocaleString()})
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </form>
      )}

      {filteredOrders.length === 0 ? (
        <p className="text-xs text-[#7d5c65] py-8 text-center">
          No orders match this filter.
        </p>
      ) : (
        <>
          <div className="divide-y divide-[#f2e4e7]">
            {visibleOrders.map((ord) => (
              <AdminOrderRow
                key={ord.id}
                ord={ord}
                linkedDep={
                  (ord.depositId ? depositById.get(ord.depositId) : undefined) ||
                  depositById.get(ord.id)
                }
                buyer={ord.claimedBy ? userByPhone.get(sanitizePhoneKey(ord.claimedBy)) : undefined}
                seller={ord.sellerPhone ? userByPhone.get(sanitizePhoneKey(ord.sellerPhone)) : undefined}
                onInspect={setInspectTarget}
                onPreviewImg={onPreviewImg}
                onApprove={setApproveTarget}
                onRelease={setReleaseTarget}
                onCancel={setCancelTarget}
              />
            ))}
          </div>

          {visibleOrders.length < filteredOrders.length && (
            <div className="pt-2 flex justify-center">
              <button
                type="button"
                onClick={() => setVisibleLimit((n) => n + PAGE_SIZE_LIST)}
                className="h-9 px-4 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs font-semibold text-[#c81e3a]"
              >
                Load More ({filteredOrders.length - visibleOrders.length} remaining)
              </button>
            </div>
          )}
        </>
      )}

      {/* Inspect Order Details Modal */}
      {inspectTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setInspectTarget(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 space-y-4 border border-[#f2e4e7] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 border-b border-[#f2e4e7] pb-3">
              <div>
                <h3 className="text-base font-display font-bold text-[#1f1216]">
                  Order Details {inspectTarget.orderNumber ? `#${inspectTarget.orderNumber}` : ''}
                </h3>
                <p className="text-xs font-mono-num text-[#7d5c65]">{inspectTarget.id}</p>
              </div>
              <button
                type="button"
                onClick={() => setInspectTarget(null)}
                className="p-1.5 rounded-lg hover:bg-[#fbf5f6]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-[#fbf5f6] border border-[#f2e4e7] p-4 space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-[#7d5c65]">Amount:</span>
                <span className="font-bold font-mono-num text-[#c81e3a]">
                  {inspectTarget.amount.toLocaleString()} {inspectTarget.currency}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#7d5c65]">Method / Bank:</span>
                <span className="font-semibold text-[#1f1216]">
                  {inspectTarget.bankName || inspectTarget.walletTag}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#7d5c65]">Account Title:</span>
                <span className="font-semibold text-[#1f1216]">
                  {inspectTarget.accountTitle || '—'}
                </span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-[#7d5c65]">Account Number:</span>
                <span className="font-mono-num font-bold text-[#1f1216] flex items-center gap-1.5">
                  <span>{inspectTarget.accountNumber || '—'}</span>
                  {inspectTarget.accountNumber && (
                    <CopyTextButton value={inspectTarget.accountNumber} />
                  )}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#7d5c65]">Status:</span>
                <span className="font-bold capitalize text-[#1f1216]">{inspectTarget.status}</span>
              </div>
              {(inspectTarget.claimedByUid || inspectTarget.claimedBy) && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#7d5c65]">Buyer:</span>
                  <span className="font-mono-num text-[#1f1216]">
                    {inspectTarget.claimedByUid || 'Member'} ({inspectTarget.claimedBy})
                  </span>
                </div>
              )}
              {(inspectTarget.sellerUid || inspectTarget.sellerPhone) && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#7d5c65]">Seller:</span>
                  <span className="font-mono-num text-[#1f1216]">
                    {inspectTarget.sellerUid || 'Member'} ({inspectTarget.sellerPhone})
                  </span>
                </div>
              )}
              {inspectTarget.paymentTxId && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#7d5c65]">TxID:</span>
                  <span className="font-mono-num text-[#1f1216]">{inspectTarget.paymentTxId}</span>
                </div>
              )}
              {inspectTarget.cancelReason && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#7d5c65]">Cancel Reason:</span>
                  <span className="font-semibold text-[#c81e3a] text-right">
                    {inspectTarget.cancelReason}
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-[#7d5c65]">Created:</span>
                <span className="font-mono-num text-[#1f1216]">
                  {formatTimestamp(inspectTarget.createdAt)}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              {(() => {
                const stage = getOrderStage(inspectTarget);
                if (stage === 'completed' || stage === 'cancelled') {
                  return null;
                }
                return (
                  <>
                    <button
                      type="button"
                      onClick={() => setApproveTarget(inspectTarget)}
                      className="h-9 px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                    >
                      Approve (Success)
                    </button>
                    <button
                      type="button"
                      onClick={() => setCancelTarget(inspectTarget)}
                      className="h-9 px-3.5 rounded-xl border border-rose-300 text-[#c81e3a] hover:bg-rose-50 text-xs font-semibold"
                    >
                      Cancel with Reason
                    </button>
                  </>
                );
              })()}
              <button
                type="button"
                onClick={() => setInspectTarget(null)}
                className="h-9 px-4 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <ActionConfirmModal
        open={Boolean(approveTarget)}
        tone="primary"
        badgeText="Confirm Order Success"
        title="Approve and mark this order as Success?"
        subtitle="Confirming completes the order and credits any linked buyer deposit or seller payout state cleanly."
        details={useMemo(
          () =>
            approveTarget
              ? [
                  {
                    label: 'Order',
                    value: `${approveTarget.orderNumber || approveTarget.id}`,
                    mono: true,
                  },
                  {
                    label: 'Amount',
                    value: `${approveTarget.amount.toLocaleString()} ${approveTarget.currency}`,
                    mono: true,
                    accent: true,
                  },
                  {
                    label: 'Account',
                    value: `${approveTarget.bankName || approveTarget.walletTag} · ${
                      approveTarget.accountNumber || '—'
                    }`,
                    mono: true,
                  },
                ]
              : [],
          [approveTarget]
        )}
        confirmLabel="Confirm & Approve Order"
        cancelLabel="Cancel"
        busy={approving}
        onConfirm={executeApproveOrder}
        onCancel={useCallback(() => {
          if (!approving) setApproveTarget(null);
        }, [approving])}
      />

      {cancelTarget && (
        <CancelReasonModal
          title="Cancel Order"
          subtitle={`${cancelTarget.orderNumber || cancelTarget.id} · ${cancelTarget.amount.toLocaleString()} ${cancelTarget.currency}`}
          refundNotice={
            cancelTarget.isAutoSell
              ? `Locked ${cancelTarget.amount.toLocaleString()} PKR will be refunded to seller ${cancelTarget.sellerUid || cancelTarget.sellerPhone}.`
              : undefined
          }
          onClose={() => setCancelTarget(null)}
          onConfirm={handleConfirmCancelOrder}
        />
      )}

      <ActionConfirmModal
        open={placeConfirmOpen}
        tone="primary"
        badgeText="Admin Place Order"
        title={
          createKind === 'buy_order'
            ? 'Publish this Buy Order live?'
            : 'Place this Withdraw / Sell Order?'
        }
        subtitle={
          createKind === 'buy_order'
            ? 'This order will immediately appear on the Buy Orders feed for buyers.'
            : 'This locks the PKR amount from the member balance and adds the order cleanly.'
        }
        details={placeOrderDetails}
        confirmLabel="Confirm & Place Order"
        cancelLabel="Cancel"
        busy={placingOrder}
        onConfirm={() => void executePlaceOrder()}
        onCancel={closePlaceModal}
      />

      <ActionConfirmModal
        open={Boolean(releaseTarget)}
        badgeText="Release Order Claim"
        title="Force release this claimed order?"
        subtitle="Releasing removes the active buyer claim lock on this order."
        details={useMemo(
          () =>
            releaseTarget
              ? [
                  {
                    label: 'Order Amount',
                    value: `${releaseTarget.amount.toLocaleString()} ${releaseTarget.currency}`,
                    mono: true,
                    accent: true,
                  },
                  {
                    label: 'Claimed By',
                    value: String(releaseTarget.claimedByUid || releaseTarget.claimedBy || 'Member'),
                    mono: true,
                  },
                ]
              : [],
          [releaseTarget]
        )}
        confirmLabel="Yes, Release Claim"
        cancelLabel="Cancel"
        busy={releasing}
        onConfirm={executeForceRelease}
        onCancel={useCallback(() => {
          if (!releasing) setReleaseTarget(null);
        }, [releasing])}
      />
    </div>
  );
});

const UsersAdminTab = React.memo(function UsersAdminTab({
  users,
  deposits,
  transactions,
  autoSellOrders,
  settings,
  actorLabel,
  actorPhone,
  onSyncLocal,
  onNotify,
  onSoftDelete,
}: {
  users: UserProfile[];
  deposits: DepositRequest[];
  transactions: BalanceRecord[];
  autoSellOrders: AutoSellOrder[];
  settings: AppSettings;
  actorLabel: string;
  actorPhone?: string;
  onSyncLocal: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
  onSoftDelete: (kind: SoftDeletableKind, id: string) => Promise<void>;
}) {
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 250);
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'active' | 'admins' | 'blocked' | 'suspended'
  >('all');
  const [page, setPage] = useState(1);
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [salaryUser, setSalaryUser] = useState<UserProfile | null>(null);
  const [sellUser, setSellUser] = useState<UserProfile | null>(null);
  const [adminConfirm, setAdminConfirm] = useState<{
    user: UserProfile;
    grant: boolean;
  } | null>(null);
  const [adminConfirmBusy, setAdminConfirmBusy] = useState(false);
  const [softDeleteUserTarget, setSoftDeleteUserTarget] = useState<UserProfile | null>(null);
  const [softDeletingUser, setSoftDeletingUser] = useState(false);

  const earningsByPhone = useMemo(
    () => computeUserEarningsSummaries(users, transactions, deposits, autoSellOrders),
    [users, transactions, deposits, autoSellOrders]
  );

  const hasMaintenanceCycle = Boolean(
    (settings.maintenanceCycleId || '').trim() || settings.lastMaintenanceAt
  );

  const firstDepositPhoneSet = useMemo(
    () => computeEligibleFirstDepositPhoneSet(users, deposits, settings),
    [users, deposits, settings]
  );

  const adminUsersCount = useMemo(
    () =>
      users.filter(
        (u) =>
          !u.deleted &&
          (u.isAdmin === true || u.role === 'admin' || u.canBypassMaintenance === true)
      ).length,
    [users]
  );

  const filteredUsers = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return users
      .filter((u) => !u.deleted)
      .filter((u) => {
        if (statusFilter === 'admins') {
          return u.isAdmin === true || u.role === 'admin' || u.canBypassMaintenance === true;
        }
        const st =
          u.status === 'suspended'
            ? 'suspended'
            : u.blocked || u.status === 'blocked'
            ? 'blocked'
            : 'active';
        if (statusFilter !== 'all') return st === statusFilter;
        return true;
      })
      .filter((u) => {
        if (!q) return true;
        return (
          String(u.uid || '').toLowerCase().includes(q) ||
          String(u.fullName || '').toLowerCase().includes(q) ||
          String(u.username || '').toLowerCase().includes(q) ||
          String(u.phone || '').toLowerCase().includes(q) ||
          String(u.myInviteCode || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));
  }, [users, debouncedSearch, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / PAGE_SIZE_LIST));
  const safePage = Math.min(page, totalPages);

  const pagedUsers = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE_LIST;
    return filteredUsers.slice(start, start + PAGE_SIZE_LIST);
  }, [filteredUsers, safePage]);

  const handleCloseEditor = useCallback(() => setEditingUser(null), []);
  const handleCloseSalary = useCallback(() => setSalaryUser(null), []);
  const handleCloseSell = useCallback(() => setSellUser(null), []);
  const handleBalanceUpdated = useCallback(
    (updated: UserProfile) => {
      onSyncLocal();
      setEditingUser((prev) =>
        prev && (prev.rtdbKey || prev.phone) === (updated.rtdbKey || updated.phone)
          ? updated
          : prev
      );
    },
    [onSyncLocal]
  );

  const adminConfirmRef = useRef(false);
  const softDeleteRef = useRef(false);

  const handleRequestToggleAdmin = useCallback((targetUser: UserProfile, grant: boolean) => {
    setAdminConfirm({ user: targetUser, grant });
  }, []);

  const executeToggleAdmin = useCallback(async () => {
    if (!adminConfirm || adminConfirmBusy || adminConfirmRef.current) return;
    adminConfirmRef.current = true;
    const { user: targetUser, grant } = adminConfirm;
    setAdminConfirmBusy(true);
    try {
      const updated = await adminSetUserAdminRole(targetUser, grant, actorLabel);
      setAdminConfirm(null);
      onSyncLocal();
      setEditingUser((prev) =>
        prev && (prev.rtdbKey || prev.phone) === (updated.rtdbKey || updated.phone)
          ? updated
          : prev
      );
      onNotify(
        grant
          ? `${targetUser.uid} promoted to Admin (can bypass Maintenance Mode).`
          : `Admin access revoked from ${targetUser.uid}.`,
        grant ? 'success' : 'info'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to update admin status.',
        'error'
      );
    } finally {
      adminConfirmRef.current = false;
      setAdminConfirmBusy(false);
    }
  }, [actorLabel, adminConfirm, adminConfirmBusy, onNotify, onSyncLocal]);

  const executeSoftDeleteUser = useCallback(async () => {
    if (!softDeleteUserTarget || softDeletingUser || softDeleteRef.current) return;
    softDeleteRef.current = true;
    setSoftDeletingUser(true);
    try {
      await onSoftDelete('user', softDeleteUserTarget.rtdbKey || softDeleteUserTarget.phone);
      setSoftDeleteUserTarget(null);
    } finally {
      softDeleteRef.current = false;
      setSoftDeletingUser(false);
    }
  }, [onSoftDelete, softDeleteUserTarget, softDeletingUser]);

  return (
    <div className="fintech-card rounded-3xl p-5 space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-display font-bold text-[#1f1216]">
            Users List — A-to-Z Editor ({filteredUsers.length})
          </h2>
          <p className="text-xs text-[#7d5c65]">
            Search, promote/revoke Admins, view earnings &amp; completed orders, trigger Sell Now, send Daily Salary, edit A–Z, or soft-delete.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 text-[#8f6c75] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setPage(1);
              }}
              placeholder="Search UID, username, phone, invite..."
              className="h-10 pl-8 pr-3.5 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs w-full sm:w-64"
            />
          </div>

          {(['all', 'active', 'admins', 'blocked', 'suspended'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => {
                setStatusFilter(st);
                setPage(1);
              }}
              className={`h-10 px-3 rounded-xl text-xs font-semibold capitalize border ${
                statusFilter === st
                  ? 'bg-[#c81e3a] text-white border-[#c81e3a]'
                  : 'bg-[#fbf5f6] text-[#4b3138] border-[#ebd7dc]'
              }`}
            >
              {st === 'admins' ? `Admins (${adminUsersCount})` : st}
            </button>
          ))}
        </div>
      </div>

      {pagedUsers.length === 0 ? (
        <p className="text-xs text-[#7d5c65] py-6 text-center">No matching users found.</p>
      ) : (
        <>
          <div className="divide-y divide-[#f2e4e7]">
            {pagedUsers.map((u) => {
              const pKey = sanitizePhoneKey(u.phone);
              const hasFirst = firstDepositPhoneSet.has(pKey);
              return (
                <UserRow
                  key={u.rtdbNodePath || u.rtdbKey || u.phone || u.uid}
                  user={u}
                  hasFirstDeposit={hasFirst}
                  hasMaintenanceCycle={hasMaintenanceCycle}
                  earnings={earningsByPhone.get(pKey)}
                  onEdit={setEditingUser}
                  onDailySalary={setSalaryUser}
                  onSellNow={setSellUser}
                  onRequestSoftDelete={setSoftDeleteUserTarget}
                  onRequestToggleAdmin={handleRequestToggleAdmin}
                  isSelfAdmin={Boolean(
                    actorPhone && pKey === sanitizePhoneKey(actorPhone)
                  )}
                />
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="pt-3 border-t border-[#f2e4e7] flex items-center justify-between gap-2 text-xs">
              <span className="text-[#7d5c65] font-mono-num">
                Page {safePage} of {totalPages} · Showing {(safePage - 1) * PAGE_SIZE_LIST + 1}–
                {Math.min(safePage * PAGE_SIZE_LIST, filteredUsers.length)} of{' '}
                {filteredUsers.length}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="h-8 px-3 rounded-lg bg-[#fbf5f6] border border-[#ebd7dc] font-semibold disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="h-8 px-3 rounded-lg bg-[#fbf5f6] border border-[#ebd7dc] font-semibold disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {editingUser && (
        <UserEditorModal
          key={editingUser.rtdbKey || editingUser.phone || editingUser.uid}
          user={editingUser}
          hasFirstDeposit={
            Number(editingUser.buyCount || 0) > 0 ||
            Number(editingUser.purchaseAmount || 0) > 0 ||
            firstDepositPhoneSet.has(sanitizePhoneKey(editingUser.phone))
          }
          earnings={earningsByPhone.get(sanitizePhoneKey(editingUser.phone))}
          onClose={handleCloseEditor}
          onSaved={onSyncLocal}
          onOpenDailySalary={setSalaryUser}
          onOpenSellNow={setSellUser}
          onNotify={onNotify}
        />
      )}

      {salaryUser && (
        <DailySalaryModal
          key={`salary-${salaryUser.rtdbKey || salaryUser.phone || salaryUser.uid}`}
          user={salaryUser}
          onClose={handleCloseSalary}
          onSent={handleBalanceUpdated}
          onNotify={onNotify}
        />
      )}

      {sellUser && (
        <ManualSellModal
          key={`sell-${sellUser.rtdbKey || sellUser.phone || sellUser.uid}`}
          user={sellUser}
          hasFirstDeposit={
            Number(sellUser.buyCount || 0) > 0 ||
            Number(sellUser.purchaseAmount || 0) > 0 ||
            firstDepositPhoneSet.has(sanitizePhoneKey(sellUser.phone))
          }
          onClose={handleCloseSell}
          onSold={handleBalanceUpdated}
          onNotify={onNotify}
        />
      )}

      <ActionConfirmModal
        open={Boolean(adminConfirm)}
        tone={adminConfirm?.grant ? 'primary' : 'danger'}
        badgeText="Admin Role Change"
        title={
          adminConfirm?.grant
            ? 'Promote this user to Admin?'
            : 'Remove Admin privileges from this user?'
        }
        subtitle={
          adminConfirm?.grant
            ? 'Promoted admins can access the Admin Console and sign in even when Maintenance Mode is ON.'
            : 'Revoking admin access removes Admin Console permissions and Maintenance Mode bypass immediately.'
        }
        details={useMemo(
          () =>
            adminConfirm
              ? [
                  {
                    label: 'User UID',
                    value: adminConfirm.user.uid,
                    mono: true,
                  },
                  {
                    label: 'Name / Phone',
                    value: `${adminConfirm.user.fullName || adminConfirm.user.username || 'Member'} · ${adminConfirm.user.phone}`,
                    mono: true,
                  },
                  {
                    label: 'New Role',
                    value: adminConfirm.grant
                      ? 'Promoted Admin (Bypass Maintenance)'
                      : 'Standard User',
                    accent: true,
                  },
                ]
              : [],
          [adminConfirm]
        )}
        note="This role change is logged to /user_edit_logs for audit tracking."
        confirmLabel={adminConfirm?.grant ? 'Confirm Make Admin' : 'Confirm Remove Admin'}
        cancelLabel="Cancel"
        busy={adminConfirmBusy}
        onConfirm={executeToggleAdmin}
        onCancel={useCallback(() => {
          if (!adminConfirmBusy) setAdminConfirm(null);
        }, [adminConfirmBusy])}
      />

      <ActionConfirmModal
        open={Boolean(softDeleteUserTarget)}
        badgeText="Soft Delete User"
        title="Move this user account to Deleted?"
        subtitle="Soft-deleted users are hidden from active lists and can be restored later from the Deleted tab."
        details={useMemo(
          () =>
            softDeleteUserTarget
              ? [
                  { label: 'User UID', value: softDeleteUserTarget.uid, mono: true },
                  {
                    label: 'Phone',
                    value: softDeleteUserTarget.phone,
                    mono: true,
                  },
                  {
                    label: 'Wallet Balance',
                    value: `${Number(softDeleteUserTarget.balance || 0).toLocaleString()} PKR`,
                    mono: true,
                    accent: true,
                  },
                ]
              : [],
          [softDeleteUserTarget]
        )}
        confirmLabel="Yes, Soft Delete"
        cancelLabel="Cancel"
        busy={softDeletingUser}
        onConfirm={executeSoftDeleteUser}
        onCancel={useCallback(() => {
          if (!softDeletingUser) setSoftDeleteUserTarget(null);
        }, [softDeletingUser])}
      />
    </div>
  );
});

function formatCountdownMmSs(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const ScheduleCountdownCell = React.memo(function ScheduleCountdownCell({
  scheduledMs,
  hasActiveOrder,
  canAutoSlice,
  isCollecting,
  hasFirstDeposit,
  availBal,
}: {
  scheduledMs: number;
  hasActiveOrder: boolean;
  canAutoSlice: boolean;
  isCollecting: boolean;
  hasFirstDeposit: boolean;
  availBal: number;
}) {
  const isCounting = canAutoSlice && scheduledMs > 0 && !hasActiveOrder;
  const [tickNow, setTickNow] = useState(() => Date.now());

  useEffect(() => {
    if (!isCounting) return;
    setTickNow(Date.now());
    const id = window.setInterval(() => setTickNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isCounting, scheduledMs]);

  const remainingMs = scheduledMs > 0 ? Math.max(0, scheduledMs - tickNow) : 0;

  return (
    <div className="flex items-center gap-3 shrink-0 bg-white border border-[#ebd7dc] rounded-xl px-3.5 py-2.5">
      <Clock className="w-4 h-4 text-[#c81e3a] shrink-0" />
      <div className="text-right sm:text-left">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-[#7d5c65]">
          Scheduled Sell Time
        </p>
        <p className="text-xs font-mono-num font-bold text-[#1f1216]">
          {hasActiveOrder
            ? 'Active Pending'
            : !hasFirstDeposit
            ? 'First Deposit Required'
            : availBal <= USER_START_SELLING_THRESHOLD_PKR
            ? `Paused (<= ${USER_START_SELLING_THRESHOLD_PKR.toLocaleString()} PKR)`
            : availBal * 0.2 < MIN_SELL_ORDER_PKR
            ? `Paused (Slice < ${MIN_SELL_ORDER_PKR})`
            : scheduledMs > 0
            ? formatTimestamp(scheduledMs)
            : isCollecting
            ? 'Scheduling...'
            : 'Not Scheduled'}
        </p>
      </div>
      <div className="pl-3 border-l border-[#f2e4e7] text-right">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-[#7d5c65]">
          Remaining
        </p>
        <p className="text-base font-display font-extrabold font-mono-num text-[#c81e3a]">
          {hasActiveOrder
            ? 'PENDING'
            : isCounting
            ? formatCountdownMmSs(remainingMs)
            : '--:--'}
        </p>
      </div>
    </div>
  );
});

const LiveSellScheduleRow = React.memo(function LiveSellScheduleRow({
  user,
  hasFirstDeposit,
  hasMaintenanceCycle = false,
  withdrawalSummary,
  nowMs,
  hasActiveOrder,
  onSyncLocal,
  onOpenSellModal,
  onRequestQuickSell,
  onNotify,
}: {
  user: UserProfile;
  hasFirstDeposit: boolean;
  hasMaintenanceCycle?: boolean;
  withdrawalSummary?: UserWithdrawalSummary;
  nowMs: number;
  hasActiveOrder: boolean;
  onSyncLocal: () => void;
  onOpenSellModal: (user: UserProfile) => void;
  onRequestQuickSell: (user: UserProfile) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [busyTime, setBusyTime] = useState(false);
  const busyTimeRef = useRef(false);
  const [customMinutes, setCustomMinutes] = useState('');
  const [customSeconds, setCustomSeconds] = useState('');

  const wallets = useMemo(() => getUserPayoutWallets(user), [user]);
  const activeWallet = useMemo(
    () => wallets.find((w) => w.isOnline) || wallets[0] || user.pkrWallet || null,
    [wallets, user.pkrWallet]
  );

  const presence = useMemo(() => isUserPresenceOnline(user, nowMs), [user, nowMs]);
  const isCollecting = Boolean(
    user.autoSellEnabled || user.isOnline || wallets.some((w) => w.isOnline)
  );
  const scheduledMs = Number(
    user.autoSellNextTriggerAt || user.autoSellCooldownUntil || 0
  );
  const availBal = Number(user.balance || 0);
  const canCustomWithdraw = availBal >= ADMIN_MIN_CUSTOM_SELL_PKR;
  const canAutoSlice =
    hasFirstDeposit &&
    availBal > USER_START_SELLING_THRESHOLD_PKR &&
    availBal * 0.2 >= MIN_SELL_ORDER_PKR;
  const exactBankLabel = activeWallet
    ? activeWallet.bankName && activeWallet.bankName !== 'Bank Transfer'
      ? activeWallet.bankName
      : activeWallet.walletType
    : 'Fallback';
  const accountTitle =
    activeWallet?.accountTitle || user.fullName || user.username || user.uid;
  const accountNumber = activeWallet?.accountNumber?.trim() || user.phone;

  const handleTimeAdjust = async (opts: {
    deltaSeconds?: number;
    setSecondsFromNow?: number;
  }) => {
    if (busyTimeRef.current) return;
    busyTimeRef.current = true;
    setBusyTime(true);
    try {
      const updated = await adminAdjustUserSellSchedule(user, opts);
      onSyncLocal();
      const target = updated.autoSellNextTriggerAt || Date.now();
      onNotify(
        `Updated sell time for ${updated.uid} → ${formatTimestamp(target)} (${formatCountdownMmSs(Math.max(0, target - Date.now()))}).`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update schedule.', 'error');
    } finally {
      busyTimeRef.current = false;
      setBusyTime(false);
    }
  };

  const handleApplyCustomTime = async (e: React.FormEvent) => {
    e.preventDefault();
    const mins = Math.max(0, Number(customMinutes) || 0);
    const secs = Math.max(0, Number(customSeconds) || 0);
    const totalSec = Math.round(mins * 60 + secs);
    if (totalSec <= 0) {
      onNotify('Enter minutes or seconds greater than 0.', 'error');
      return;
    }
    await handleTimeAdjust({ setSecondsFromNow: totalSec });
    setCustomMinutes('');
    setCustomSeconds('');
  };

  return (
    <div
      className={`p-4 rounded-2xl border space-y-3 ${
        availBal >= MIN_PKR_DEPOSIT
          ? 'bg-[#fbf5f6] border-[#ebd7dc]'
          : availBal > 0
          ? 'bg-white border-[#f2e4e7]'
          : 'bg-slate-50/70 border-slate-200/80'
      }`}
    >
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
        <div className="space-y-2.5 min-w-0 flex-1">
          {/* Status Pills: Live Online/Offline Presence, Auto-Sell, Eligibility */}
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold inline-flex items-center gap-1.5 ${
                presence.online
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                  : 'bg-slate-100 border-slate-200 text-slate-600'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  presence.online ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                }`}
              />
              <span>
                {presence.label}
                {!presence.online ? ` · ${presence.lastSeenText}` : ''}
              </span>
            </span>

            <span
              className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                isCollecting
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-white border-[#ebd7dc] text-[#7d5c65]'
              }`}
            >
              {isCollecting ? 'Collecting ON' : 'Collecting OFF'}
            </span>

            {availBal > USER_START_SELLING_THRESHOLD_PKR ? (
              <span className="px-2 py-0.5 rounded-md bg-emerald-700 text-white text-[10px] font-bold">
                Balance Holder (&gt; {USER_START_SELLING_THRESHOLD_PKR.toLocaleString()} PKR)
              </span>
            ) : availBal >= MIN_PKR_DEPOSIT ? (
              <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-bold">
                Balance Holder (&ge; {MIN_PKR_DEPOSIT} PKR)
              </span>
            ) : availBal > 0 ? (
              <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                Has Balance (&lt; {MIN_PKR_DEPOSIT} PKR)
              </span>
            ) : null}

            {!hasFirstDeposit && (
              <span className="px-2 py-0.5 rounded-md border bg-rose-50 border-rose-200 text-[#c81e3a] text-[10px] font-bold">
                {hasMaintenanceCycle ? 'Post-Maint Deposit Required' : 'First Deposit Required'}
              </span>
            )}
            {hasActiveOrder && (
              <span className="px-2 py-0.5 rounded-md border bg-amber-50 border-amber-200 text-amber-800 text-[11px] font-bold">
                Active Order Pending
              </span>
            )}
          </div>

          {/* Structured Identity, Live Balance & Payout Account Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2 text-xs">
            <div className="bg-white border border-[#f2e4e7] rounded-xl px-3 py-2 space-y-0.5">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#7d5c65] block">
                User Identity
              </span>
              <p className="font-bold text-[#1f1216] truncate">
                {user.fullName || user.username || 'Member'}
              </p>
              <p className="text-[11px] font-mono-num text-[#4b3138] truncate">
                {user.uid} · {user.phone}
              </p>
            </div>

            <div className="bg-white border border-[#f2e4e7] rounded-xl px-3 py-2 space-y-0.5">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#7d5c65] block">
                Available Balance
              </span>
              <p
                className={`text-sm font-extrabold font-mono-num ${
                  availBal >= MIN_PKR_DEPOSIT
                    ? 'text-[#c81e3a]'
                    : availBal > 0
                    ? 'text-amber-800'
                    : 'text-slate-500'
                }`}
              >
                {availBal.toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}{' '}
                PKR
              </p>
              <p className="text-[11px] text-[#7d5c65]">
                {canAutoSlice
                  ? 'Ready for Auto & Custom Sell'
                  : canCustomWithdraw
                  ? `Admin Custom Withdraw (>= ${ADMIN_MIN_CUSTOM_SELL_PKR} PKR)`
                  : availBal > 0
                  ? `Needs ${ADMIN_MIN_CUSTOM_SELL_PKR} PKR min`
                  : 'Zero balance'}
              </p>
              <p className="text-[11px] font-mono-num text-[#1f1216] pt-0.5">
                Today Deposits:{' '}
                <strong className="text-emerald-700">
                  {withdrawalSummary?.todayDepositCount ?? 0} (
                  {(withdrawalSummary?.todayDeposit ?? 0).toLocaleString()} PKR)
                </strong>
                {' · '}
                Today Withdrawals:{' '}
                <strong className="text-[#c81e3a]">
                  {withdrawalSummary?.todayWithdrawalCount ?? 0} (
                  {(withdrawalSummary?.todayWithdrawal ?? 0).toLocaleString()} PKR)
                </strong>
                <span className="text-[#7d5c65]">
                  {' '}
                  · Total: {(withdrawalSummary?.totalWithdrawal ?? 0).toLocaleString()} PKR
                </span>
              </p>
            </div>

            <div className="bg-white border border-[#f2e4e7] rounded-xl px-3 py-2 space-y-0.5 sm:col-span-2 xl:col-span-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#7d5c65] block">
                Payout Account Details
              </span>
              <p className="text-[11px] font-bold text-[#1f1216] truncate">
                {activeWallet
                  ? `${activeWallet.walletType}${
                      exactBankLabel && exactBankLabel !== activeWallet.walletType
                        ? ` (${exactBankLabel})`
                        : ''
                    } · ${accountTitle}`
                  : `Fallback · ${accountTitle}`}
              </p>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-mono-num font-extrabold text-[#1f1216]">
                  {accountNumber}
                </span>
                <CopyTextButton value={accountNumber} />
              </div>
            </div>
          </div>
        </div>

        {/* Live Scheduled Time & Countdown (Isolated 1s leaf timer) */}
        <ScheduleCountdownCell
          scheduledMs={scheduledMs}
          hasActiveOrder={hasActiveOrder}
          canAutoSlice={canAutoSlice}
          isCollecting={isCollecting}
          hasFirstDeposit={hasFirstDeposit}
          availBal={availBal}
        />
      </div>

      {/* Time Adjustment & Confirmed Sell / Withdraw Order Placement */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 pt-2 border-t border-[#ebd7dc]/70">
        {/* Time Adjustment Controls */}
        <div className="xl:col-span-7 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold text-[#4b3138] mr-1">Time Adjust:</span>
          {[
            { label: '-1m', opts: { deltaSeconds: -60 } },
            { label: '-30s', opts: { deltaSeconds: -30 } },
            { label: '+1m', opts: { deltaSeconds: 60 } },
            { label: '+5m', opts: { deltaSeconds: 300 } },
            { label: 'Set 30s', opts: { setSecondsFromNow: 30 } },
            { label: 'Set 1m', opts: { setSecondsFromNow: 60 } },
          ].map((btn) => (
            <button
              key={btn.label}
              type="button"
              disabled={busyTime || !canAutoSlice}
              onClick={() => void handleTimeAdjust(btn.opts)}
              className="h-8 px-2.5 rounded-lg bg-white border border-[#ebd7dc] hover:bg-rose-50 hover:border-[#c81e3a]/50 text-[11px] font-bold font-mono-num text-[#1f1216] disabled:opacity-50"
            >
              {btn.label}
            </button>
          ))}

          <form onSubmit={handleApplyCustomTime} className="flex items-center gap-1 ml-1">
            <input
              type="number"
              min="0"
              value={customMinutes}
              onChange={(e) => setCustomMinutes(e.target.value)}
              placeholder="min"
              className="w-14 h-8 px-2 rounded-lg bg-white border border-[#ebd7dc] text-[11px] font-mono-num"
            />
            <input
              type="number"
              min="0"
              value={customSeconds}
              onChange={(e) => setCustomSeconds(e.target.value)}
              placeholder="sec"
              className="w-14 h-8 px-2 rounded-lg bg-white border border-[#ebd7dc] text-[11px] font-mono-num"
            />
            <button
              type="submit"
              disabled={busyTime || !canAutoSlice}
              className="h-8 px-2.5 rounded-lg bg-[#1f1216] hover:bg-[#3a2229] text-white text-[11px] font-semibold disabled:opacity-50"
            >
              Set
            </button>
          </form>
        </div>

        {/* Confirmed Sell / Withdraw Actions */}
        <div className="xl:col-span-5 flex flex-wrap items-center justify-start xl:justify-end gap-2">
          <button
            type="button"
            disabled={!canAutoSlice}
            title={
              !hasFirstDeposit
                ? 'First completed deposit (Success) required'
                : availBal <= USER_START_SELLING_THRESHOLD_PKR
                ? `Balance above ${USER_START_SELLING_THRESHOLD_PKR.toLocaleString()} PKR required for 10%–20% slice`
                : Math.round(availBal * 0.2) < MIN_SELL_ORDER_PKR
                ? `10%–20% slice is under ${MIN_SELL_ORDER_PKR} PKR min`
                : undefined
            }
            onClick={() => onRequestQuickSell(user)}
            className="h-8 px-3 rounded-lg bg-white border border-[#ebd7dc] hover:bg-rose-50 text-[#1f1216] text-[11px] font-semibold flex items-center gap-1 disabled:opacity-45"
          >
            <Zap className="w-3.5 h-3.5 text-[#c81e3a]" />
            <span>Quick 10%–20%</span>
          </button>

          <button
            type="button"
            disabled={!canCustomWithdraw}
            title={
              availBal < ADMIN_MIN_CUSTOM_SELL_PKR
                ? `Minimum ${ADMIN_MIN_CUSTOM_SELL_PKR} PKR balance required to place custom withdrawal`
                : undefined
            }
            onClick={() => onOpenSellModal(user)}
            className="h-8 px-3.5 rounded-lg bg-[#c81e3a] hover:bg-[#a9162f] text-white text-[11px] font-semibold flex items-center gap-1.5 disabled:opacity-45"
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Start Selling / Place Withdrawal</span>
          </button>
        </div>
      </div>
    </div>
  );
});

const AutoSellAdminTab = React.memo(function AutoSellAdminTab({
  section,
  users,
  deposits,
  transactions,
  autoSellOrders,
  settings,
  onSwitchTab,
  onSyncLocal,
  onNotify,
  onPreviewImg,
}: {
  section: 'pending_queue' | 'live_schedule';
  users: UserProfile[];
  deposits: DepositRequest[];
  transactions: BalanceRecord[];
  autoSellOrders: AutoSellOrder[];
  settings: AppSettings;
  onSwitchTab: (tab: AdminTab) => void;
  onSyncLocal: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
  onPreviewImg: (url: string) => void;
}) {
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 250);
  // Strictly isolated inside Withdraw / Selling: 'pending' queue ONLY vs 'history' (Success / Cancelled)
  const [queueMode, setQueueMode] = useState<'pending' | 'history'>('pending');
  const [historyFilter, setHistoryFilter] = useState<'all_finalized' | 'success' | 'cancelled'>(
    'all_finalized'
  );
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE_LIST);
  const [scheduleLimit, setScheduleLimit] = useState(PAGE_SIZE_LIST);
  const [cancelTarget, setCancelTarget] = useState<AutoSellOrder | null>(null);
  const [markSuccessTarget, setMarkSuccessTarget] = useState<AutoSellOrder | null>(null);
  const [markingSuccess, setMarkingSuccess] = useState(false);

  // Live Collection & Sell Schedule state (completely separate view; balance holders sorted on top)
  const [queueFilter, setQueueFilter] = useState<'all' | 'ready_500' | 'collecting'>('all');
  const [queueSearch, setQueueSearch] = useState('');
  const debouncedQueueSearch = useDebouncedValue(queueSearch, 250);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [sellModalUser, setSellModalUser] = useState<UserProfile | null>(null);
  const [quickSellConfirmUser, setQuickSellConfirmUser] = useState<UserProfile | null>(null);
  const [executingQuickSell, setExecutingQuickSell] = useState(false);
  const autoTriggeredKeysRef = useRef<Set<string>>(new Set());

  // Refresh presence/stats every 20s instead of 1s to keep list sorting & modals lag-free
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 20_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (section === 'pending_queue') {
      setQueueMode('pending');
    }
  }, [section]);

  const hasMaintenanceCycle = Boolean(
    (settings.maintenanceCycleId || '').trim() || settings.lastMaintenanceAt
  );

  const firstDepositPhoneSet = useMemo(
    () => computeEligibleFirstDepositPhoneSet(users, deposits, settings),
    [users, deposits, settings]
  );

  const userByPhone = useMemo(() => {
    const map = new Map<string, UserProfile>();
    for (const u of users) {
      map.set(sanitizePhoneKey(u.phone), u);
    }
    return map;
  }, [users]);

  const activeOrderSellerKeys = useMemo(() => {
    const set = new Set<string>();
    for (const o of autoSellOrders) {
      if (o.deleted) continue;
      const st = String(o.status || '').trim().toLowerCase();
      if (
        st === 'pending' ||
        st === 'live' ||
        st === 'processing' ||
        st === 'claimed' ||
        st === 'paid'
      ) {
        set.add(sanitizePhoneKey(o.sellerPhone));
      }
    }
    return set;
  }, [autoSellOrders]);

  // All non-deleted users for background auto-sell schedule ticker + Schedule list
  const allActiveUsers = useMemo(() => users.filter((u) => !u.deleted), [users]);

  const scheduledQueueUsers = useMemo(() => {
    const q = debouncedQueueSearch.trim().toLowerCase();
    return allActiveUsers
      .filter((u) => {
        const bal = Number(u.balance || 0);
        if (queueFilter === 'ready_500') {
          return bal >= MIN_PKR_DEPOSIT;
        }
        if (queueFilter === 'collecting') {
          const wallets = getUserPayoutWallets(u);
          return Boolean(
            u.autoSellEnabled || u.isOnline || wallets.some((w) => w.isOnline)
          );
        }
        return true;
      })
      .filter((u) => {
        if (!q) return true;
        return (
          String(u.uid || '').toLowerCase().includes(q) ||
          String(u.phone || '').toLowerCase().includes(q) ||
          String(u.fullName || '').toLowerCase().includes(q) ||
          String(u.username || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aBal = Number(a.balance || 0);
        const bBal = Number(b.balance || 0);
        // Priority Tier: > 1000 PKR (4) > >= 500 PKR (3) > > 0 PKR (2) > 0 PKR (1)
        const aTier =
          aBal > USER_START_SELLING_THRESHOLD_PKR
            ? 4
            : aBal >= MIN_PKR_DEPOSIT
            ? 3
            : aBal > 0
            ? 2
            : 1;
        const bTier =
          bBal > USER_START_SELLING_THRESHOLD_PKR
            ? 4
            : bBal >= MIN_PKR_DEPOSIT
            ? 3
            : bBal > 0
            ? 2
            : 1;
        if (bTier !== aTier) return bTier - aTier;
        if (hasMaintenanceCycle) {
          const aEligible = firstDepositPhoneSet.has(sanitizePhoneKey(a.phone)) ? 1 : 0;
          const bEligible = firstDepositPhoneSet.has(sanitizePhoneKey(b.phone)) ? 1 : 0;
          if (bEligible !== aEligible) return bEligible - aEligible;
        }
        if (bBal !== aBal) return bBal - aBal;

        const aOnline = isUserPresenceOnline(a, nowMs).online ? 1 : 0;
        const bOnline = isUserPresenceOnline(b, nowMs).online ? 1 : 0;
        if (bOnline !== aOnline) return bOnline - aOnline;

        const aTime = Number(
          a.autoSellNextTriggerAt || a.autoSellCooldownUntil || Number.MAX_SAFE_INTEGER
        );
        const bTime = Number(
          b.autoSellNextTriggerAt || b.autoSellCooldownUntil || Number.MAX_SAFE_INTEGER
        );
        return aTime - bTime;
      });
  }, [allActiveUsers, queueFilter, debouncedQueueSearch, nowMs, hasMaintenanceCycle, firstDepositPhoneSet]);

  const scheduleStats = useMemo(() => {
    let ready500Count = 0;
    let totalHoldersCount = 0;
    let totalHoldersBalance = 0;
    let onlineHoldersCount = 0;
    for (const u of allActiveUsers) {
      const bal = Number(u.balance || 0);
      if (bal > 0) {
        totalHoldersCount += 1;
        totalHoldersBalance += bal;
      }
      if (bal >= ADMIN_MIN_CUSTOM_SELL_PKR) {
        ready500Count += 1;
      }
      if (bal > 0 && isUserPresenceOnline(u, nowMs).online) {
        onlineHoldersCount += 1;
      }
    }
    return {
      ready500Count,
      totalHoldersCount,
      totalHoldersBalance,
      onlineHoldersCount,
    };
  }, [allActiveUsers, nowMs]);

  // Check expired auto-sell triggers every 15s cleanly via refs without re-rendering UI every second
  const scheduleCheckCtxRef = useRef({
    allActiveUsers,
    activeOrderSellerKeys,
    firstDepositPhoneSet,
    onSyncLocal,
    onNotify,
  });
  scheduleCheckCtxRef.current = {
    allActiveUsers,
    activeOrderSellerKeys,
    firstDepositPhoneSet,
    onSyncLocal,
    onNotify,
  };

  useEffect(() => {
    const checkExpiredSchedules = () => {
      const ts = Date.now();
      const ctx = scheduleCheckCtxRef.current;
      for (const u of ctx.allActiveUsers) {
        const sKey = sanitizePhoneKey(u.phone);
        if (!u.autoSellEnabled || ctx.activeOrderSellerKeys.has(sKey)) {
          autoTriggeredKeysRef.current.delete(sKey);
          continue;
        }
        const triggerAt = Number(u.autoSellNextTriggerAt || 0);
        const cooldown = Number(u.autoSellCooldownUntil || 0);
        const hasFirst = ctx.firstDepositPhoneSet.has(sKey);
        if (
          triggerAt > 0 &&
          ts >= triggerAt &&
          (!cooldown || ts >= cooldown) &&
          hasFirst &&
          Number(u.balance || 0) > USER_START_SELLING_THRESHOLD_PKR &&
          Number(u.balance || 0) * 0.2 >= MIN_SELL_ORDER_PKR &&
          !autoTriggeredKeysRef.current.has(sKey)
        ) {
          autoTriggeredKeysRef.current.add(sKey);
          void processSilentAutoSellSchedule(u.phone)
            .then((ran) => {
              if (ran) {
                ctx.onSyncLocal();
                ctx.onNotify(`Scheduled auto-sell triggered for ${u.uid} (${u.phone})!`);
              }
            })
            .finally(() => {
              autoTriggeredKeysRef.current.delete(sKey);
            });
        }
      }
    };
    const id = window.setInterval(checkExpiredSchedules, 25_000);
    return () => window.clearInterval(id);
  }, []);

  const deduplicatedAutoSell = useMemo(
    () => deduplicateOrdersByNumber(autoSellOrders),
    [autoSellOrders]
  );

  // Precomputed per-user Today's & Total Withdrawal map (O(N) lookup across 1,000+ users)
  const withdrawalByPhone = useMemo(
    () => computeUserWithdrawalSummaries(allActiveUsers, deduplicatedAutoSell, transactions, deposits),
    [allActiveUsers, deduplicatedAutoSell, transactions, deposits]
  );

  // Strict Pending-only list (no Paid / Success / Completed / Cancelled rows mixed in)
  const pendingOrders = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return deduplicatedAutoSell
      .filter((o) => !o.deleted && !o.completedAt)
      .filter((o) => {
        const st = String(o.status || '').trim().toLowerCase();
        return (
          st !== 'success' &&
          st !== 'completed' &&
          st !== 'paid' &&
          st !== 'approved' &&
          st !== 'cancelled' &&
          st !== 'canceled' &&
          st !== 'rejected'
        );
      })
      .filter((o) => {
        if (!q) return true;
        return (
          String(o.sellerUid || '').toLowerCase().includes(q) ||
          String(o.sellerPhone || '').toLowerCase().includes(q) ||
          String(o.sellerName || '').toLowerCase().includes(q) ||
          String(o.walletTag || '').toLowerCase().includes(q) ||
          String(o.bankName || '').toLowerCase().includes(q) ||
          String(o.accountTitle || '').toLowerCase().includes(q) ||
          String(o.accountNumber || '').toLowerCase().includes(q) ||
          String(o.orderNumber || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));
  }, [deduplicatedAutoSell, debouncedSearch]);

  // Separate Finalized History list (Success / Paid / Cancelled only)
  const historyOrders = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return deduplicatedAutoSell
      .filter((o) => !o.deleted)
      .filter((o) => {
        const st = String(o.status || '').trim().toLowerCase();
        const isCancelled = st === 'cancelled' || st === 'canceled' || st === 'rejected';
        const isSuccess =
          !isCancelled &&
          (st === 'success' ||
            st === 'completed' ||
            st === 'paid' ||
            st === 'approved' ||
            Boolean(o.completedAt));
        if (historyFilter === 'success') return isSuccess;
        if (historyFilter === 'cancelled') return isCancelled;
        return isSuccess || isCancelled;
      })
      .filter((o) => {
        if (!q) return true;
        return (
          String(o.sellerUid || '').toLowerCase().includes(q) ||
          String(o.sellerPhone || '').toLowerCase().includes(q) ||
          String(o.sellerName || '').toLowerCase().includes(q) ||
          String(o.walletTag || '').toLowerCase().includes(q) ||
          String(o.bankName || '').toLowerCase().includes(q) ||
          String(o.accountTitle || '').toLowerCase().includes(q) ||
          String(o.accountNumber || '').toLowerCase().includes(q) ||
          String(o.orderNumber || '').toLowerCase().includes(q) ||
          String(o.cancelReason || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));
  }, [deduplicatedAutoSell, debouncedSearch, historyFilter]);

  const activeList = queueMode === 'pending' ? pendingOrders : historyOrders;
  const visible = useMemo(() => activeList.slice(0, visibleLimit), [activeList, visibleLimit]);
  const visibleScheduleUsers = useMemo(
    () => scheduledQueueUsers.slice(0, scheduleLimit),
    [scheduledQueueUsers, scheduleLimit]
  );

  const markingSuccessRef = useRef(false);
  const quickSellRef = useRef(false);

  const executeMarkSuccess = useCallback(async () => {
    if (!markSuccessTarget || markingSuccess || markingSuccessRef.current) return;
    markingSuccessRef.current = true;
    setMarkingSuccess(true);
    try {
      await adminMarkAutoSellSuccess(markSuccessTarget.id);
      setMarkSuccessTarget(null);
      onSyncLocal();
      onNotify('Auto-sell order marked Success and synced to member history!');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to mark Success.', 'error');
    } finally {
      markingSuccessRef.current = false;
      setMarkingSuccess(false);
    }
  }, [markSuccessTarget, markingSuccess, onSyncLocal, onNotify]);

  const handleConfirmCancel = useCallback(
    async (reason: string) => {
      if (!cancelTarget) return;
      await adminCancelAutoSellWithReason(cancelTarget.id, reason);
      onSyncLocal();
      onNotify(`Cancelled ${cancelTarget.sellerUid} sell order & synced update.`, 'info');
    },
    [cancelTarget, onSyncLocal, onNotify]
  );

  const executeConfirmedQuickSell = useCallback(async () => {
    if (!quickSellConfirmUser || executingQuickSell || quickSellRef.current) return;
    quickSellRef.current = true;
    setExecutingQuickSell(true);
    try {
      const { order } = await adminTriggerManualSellNow(quickSellConfirmUser, {
        mode: 'auto_slice',
      });
      setQuickSellConfirmUser(null);
      onSyncLocal();
      onNotify(
        `Sell order placed for ${quickSellConfirmUser.uid}: ${order.amountPkr.toLocaleString()} PKR moved to Pending Withdraw / Selling.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Manual Sell Now failed.', 'error');
    } finally {
      quickSellRef.current = false;
      setExecutingQuickSell(false);
    }
  }, [executingQuickSell, onNotify, onSyncLocal, quickSellConfirmUser]);

  const withdrawStats = useMemo(() => {
    let pendingCount = 0;
    let pendingPkr = 0;
    let successCount = 0;
    let successPkr = 0;
    let cancelledCount = 0;
    for (const o of deduplicatedAutoSell) {
      if (o.deleted) continue;
      const st = String(o.status || '').trim().toLowerCase();
      if (st === 'cancelled' || st === 'canceled' || st === 'rejected') {
        cancelledCount += 1;
      } else if (
        st === 'success' ||
        st === 'completed' ||
        st === 'paid' ||
        st === 'approved' ||
        Boolean(o.completedAt)
      ) {
        successCount += 1;
        successPkr += Number(o.amountPkr || 0);
      } else {
        pendingCount += 1;
        pendingPkr += Number(o.amountPkr || 0);
      }
    }
    let todayTotalWithdrawalPkr = 0;
    for (const summary of withdrawalByPhone.values()) {
      todayTotalWithdrawalPkr += summary.todayWithdrawal;
    }
    const onlineUsersCount = allActiveUsers.filter(
      (u) => isUserPresenceOnline(u, nowMs).online
    ).length;
    return {
      pendingCount,
      pendingPkr,
      successCount,
      successPkr,
      cancelledCount,
      onlineUsersCount,
      todayTotalWithdrawalPkr,
    };
  }, [deduplicatedAutoSell, withdrawalByPhone, allActiveUsers, nowMs]);

  const buildWithdrawConfirmDetails = useCallback(
    (order: AutoSellOrder | null) => {
      if (!order) return [];
      const seller = userByPhone.get(sanitizePhoneKey(order.sellerPhone));
      const withdrawalSummary = withdrawalByPhone.get(sanitizePhoneKey(order.sellerPhone));
      const presence = isUserPresenceOnline(seller, nowMs);
      const sellerWallets = seller ? getUserPayoutWallets(seller) : [];
      const matchedWallet =
        sellerWallets.find((w) => w.accountNumber === order.accountNumber) ||
        sellerWallets.find((w) => w.isOnline) ||
        sellerWallets[0] ||
        seller?.pkrWallet ||
        null;
      const exactBankName =
        (order.bankName && order.bankName !== 'Bank Transfer' ? order.bankName : '') ||
        (matchedWallet?.bankName && matchedWallet.bankName !== 'Bank Transfer'
          ? matchedWallet.bankName
          : '') ||
        order.walletTag;
      const sellerName =
        order.sellerName ||
        order.sellerUsername ||
        seller?.fullName ||
        seller?.username ||
        'Member';
      const accountTitle = order.accountTitle || matchedWallet?.accountTitle || '—';
      const availableBalance = Number(seller?.balance || 0);

      return [
        {
          label: 'User Identity',
          value: `${sellerName} · ${order.sellerUid} (${order.sellerPhone})`,
          mono: true,
        },
        {
          label: 'Presence Status',
          value: presence.online
            ? 'Online (Active now)'
            : `Offline (${presence.lastSeenText})`,
        },
        {
          label: 'Current Balance',
          value: `${availableBalance.toLocaleString(undefined, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })} PKR`,
          mono: true,
        },
        {
          label: "Today's Deposits & Withdrawals",
          value: `Dep: ${withdrawalSummary?.todayDepositCount ?? 0} (${(
            withdrawalSummary?.todayDeposit ?? 0
          ).toLocaleString()} PKR) · Wdr: ${withdrawalSummary?.todayWithdrawalCount ?? 0} (${(
            withdrawalSummary?.todayWithdrawal ?? 0
          ).toLocaleString()} PKR) (Total: ${(
            withdrawalSummary?.totalWithdrawal ?? 0
          ).toLocaleString()} PKR)`,
          mono: true,
        },
        {
          label: 'Withdraw / Payout Amount',
          value: `${order.amountPkr.toLocaleString()} PKR`,
          mono: true,
          accent: true,
        },
        {
          label: 'Payment Method & Bank',
          value: `${order.walletTag}${
            exactBankName && exactBankName.toLowerCase() !== order.walletTag.toLowerCase()
              ? ` (${exactBankName})`
              : ''
          }`,
        },
        {
          label: 'Account Holder Title',
          value: accountTitle,
        },
        {
          label: 'Full Account Number',
          value: order.accountNumber,
          mono: true,
        },
        ...(order.paymentTxId
          ? [{ label: 'TxID / Ref', value: order.paymentTxId, mono: true }]
          : []),
      ];
    },
    [nowMs, userByPhone, withdrawalByPhone]
  );

  const quickSellConfirmDetails = useMemo(() => {
    if (!quickSellConfirmUser) return [];
    const bal = Number(quickSellConfirmUser.balance || 0);
    const wallets = getUserPayoutWallets(quickSellConfirmUser);
    const chosen =
      wallets.find((w) => w.isOnline) || wallets[0] || quickSellConfirmUser.pkrWallet || null;
    const presence = isUserPresenceOnline(quickSellConfirmUser, nowMs);
    const exactBank =
      chosen?.bankName && chosen.bankName !== 'Bank Transfer'
        ? chosen.bankName
        : chosen?.walletType || 'Fallback';
    const minSlice = Math.min(bal, Math.round(bal * 0.1));
    const maxSlice = Math.min(bal, Math.round(bal * 0.2));
    return [
      {
        label: 'Seller',
        value: `${quickSellConfirmUser.fullName || quickSellConfirmUser.username || 'Member'} · ${quickSellConfirmUser.uid} (${quickSellConfirmUser.phone})`,
        mono: true,
      },
      {
        label: 'Online Status',
        value: presence.online ? 'Online' : `Offline (${presence.lastSeenText})`,
      },
      {
        label: 'Available Balance',
        value: `${bal.toLocaleString()} PKR`,
        mono: true,
      },
      {
        label: 'Estimated Order (10%–20%)',
        value: `${minSlice.toLocaleString()} – ${maxSlice.toLocaleString()} PKR`,
        mono: true,
        accent: true,
      },
      {
        label: 'Payout Account',
        value: `${exactBank} · ${chosen?.accountTitle || quickSellConfirmUser.uid} · ${
          chosen?.accountNumber || quickSellConfirmUser.phone
        }`,
        mono: true,
      },
    ];
  }, [nowMs, quickSellConfirmUser]);

  const markSuccessDetails = useMemo(
    () => buildWithdrawConfirmDetails(markSuccessTarget),
    [buildWithdrawConfirmDetails, markSuccessTarget]
  );
  const cancelTargetDetails = useMemo(
    () => buildWithdrawConfirmDetails(cancelTarget),
    [buildWithdrawConfirmDetails, cancelTarget]
  );

  const handleCloseSellModal = useCallback(() => setSellModalUser(null), []);
  const handleSoldFromQueue = useCallback(() => {
    onSyncLocal();
  }, [onSyncLocal]);
  const handleCancelQuickSell = useCallback(() => {
    if (!executingQuickSell) setQuickSellConfirmUser(null);
  }, [executingQuickSell]);
  const handleCancelMarkSuccess = useCallback(() => {
    if (!markingSuccess) setMarkSuccessTarget(null);
  }, [markingSuccess]);

  return (
    <div className="space-y-5">
      {/* SEPARATE VIEW 1: Pending Withdraw / Selling Queue (Zero Live Schedule Stacked Below) */}
      {section === 'pending_queue' && (
        <div className="fintech-card rounded-3xl p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-display font-bold text-[#1f1216]">
                  {queueMode === 'pending'
                    ? `Pending Withdraw / Selling Queue (${pendingOrders.length})`
                    : `Finalized Withdraw History (${historyOrders.length})`}
                </h2>
                <span className="px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-900">
                  {queueMode === 'pending'
                    ? 'Pending Payouts Only'
                    : 'Paid / Cancelled Archive'}
                </span>
              </div>
              <p className="text-xs text-[#7d5c65] mt-0.5">
                {queueMode === 'pending'
                  ? 'Standalone queue showing strictly Pending withdraw & sell orders ready for Mark Paid (Success) or Cancel & Refund.'
                  : 'Archived Success and Cancelled withdraw/sell payouts kept separate from active Pending payouts.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onSwitchTab('sellschedule')}
                className="h-9 px-3.5 rounded-xl bg-[#1f1216] hover:bg-[#3a2229] text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Collection &amp; Sell Schedule ({scheduleStats.ready500Count} Ready)</span>
              </button>
            </div>
          </div>

          {/* Dedicated Filter Bar: Toggle between Strict Pending Only vs Finalized History */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setQueueMode('pending');
                  setVisibleLimit(PAGE_SIZE_LIST);
                }}
                className={`h-9 px-3.5 rounded-xl text-xs font-bold border ${
                  queueMode === 'pending'
                    ? 'bg-[#c81e3a] text-white border-[#c81e3a]'
                    : 'bg-[#fbf5f6] text-[#4b3138] border-[#ebd7dc]'
                }`}
              >
                Pending Queue Only ({withdrawStats.pendingCount})
              </button>
              <button
                type="button"
                onClick={() => {
                  setQueueMode('history');
                  setVisibleLimit(PAGE_SIZE_LIST);
                }}
                className={`h-9 px-3.5 rounded-xl text-xs font-bold border ${
                  queueMode === 'history'
                    ? 'bg-[#c81e3a] text-white border-[#c81e3a]'
                    : 'bg-[#fbf5f6] text-[#4b3138] border-[#ebd7dc]'
                }`}
              >
                Paid / Cancelled History ({withdrawStats.successCount + withdrawStats.cancelledCount})
              </button>

              {queueMode === 'history' && (
                <div className="flex items-center gap-1.5 ml-1 pl-2 border-l border-[#ebd7dc]">
                  {(
                    [
                      { id: 'all_finalized', label: 'All Finalized' },
                      { id: 'success', label: `Success (${withdrawStats.successCount})` },
                      { id: 'cancelled', label: `Cancelled (${withdrawStats.cancelledCount})` },
                    ] as const
                  ).map((hf) => (
                    <button
                      key={hf.id}
                      type="button"
                      onClick={() => {
                        setHistoryFilter(hf.id);
                        setVisibleLimit(PAGE_SIZE_LIST);
                      }}
                      className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold border ${
                        historyFilter === hf.id
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-white text-[#4b3138] border-[#ebd7dc]'
                      }`}
                    >
                      {hf.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#8f6c75] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setVisibleLimit(PAGE_SIZE_LIST);
                }}
                placeholder="Search UID, phone, bank, account..."
                className="h-9 pl-8 pr-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs w-full sm:w-64"
              />
            </div>
          </div>

          {/* Pending / Payout Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
            <div className="rounded-2xl bg-amber-50 border border-amber-200 px-3.5 py-2.5">
              <span className="text-[11px] font-semibold text-amber-900 block">
                Pending Withdraws
              </span>
              <p className="text-sm font-display font-extrabold font-mono-num text-amber-950">
                {withdrawStats.pendingCount} · {withdrawStats.pendingPkr.toLocaleString()} PKR
              </p>
            </div>
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5">
              <span className="text-[11px] font-semibold text-emerald-800 block">
                Paid / Success (Today: {withdrawStats.todayTotalWithdrawalPkr.toLocaleString()} PKR)
              </span>
              <p className="text-sm font-display font-extrabold font-mono-num text-emerald-900">
                {withdrawStats.successCount} · {withdrawStats.successPkr.toLocaleString()} PKR
              </p>
            </div>
            <div className="rounded-2xl bg-rose-50 border border-rose-200 px-3.5 py-2.5">
              <span className="text-[11px] font-semibold text-[#c81e3a] block">
                Cancelled &amp; Refunded
              </span>
              <p className="text-sm font-display font-extrabold font-mono-num text-[#9f122a]">
                {withdrawStats.cancelledCount} Orders
              </p>
            </div>
            <div className="rounded-2xl bg-[#fbf5f6] border border-[#ebd7dc] px-3.5 py-2.5">
              <span className="text-[11px] font-semibold text-[#7d5c65] block">
                Members Online Now
              </span>
              <p className="text-sm font-display font-extrabold font-mono-num text-emerald-700">
                {withdrawStats.onlineUsersCount} Online
              </p>
            </div>
          </div>

          {activeList.length === 0 ? (
            <p className="text-xs text-[#7d5c65] py-8 text-center">
              {queueMode === 'pending'
                ? 'No Pending withdraw or sell orders right now.'
                : 'No finalized withdraw or sell orders match this filter.'}
            </p>
          ) : (
            <>
              <div className="divide-y divide-[#f2e4e7]">
                {visible.map((a) => (
                  <AutoSellRow
                    key={a.id}
                    item={a}
                    seller={userByPhone.get(sanitizePhoneKey(a.sellerPhone))}
                    withdrawalSummary={withdrawalByPhone.get(sanitizePhoneKey(a.sellerPhone))}
                    nowMs={nowMs}
                    onRequestMarkSuccess={setMarkSuccessTarget}
                    onRequestCancel={setCancelTarget}
                    onPreviewImg={onPreviewImg}
                  />
                ))}
              </div>
              {visible.length < activeList.length && (
                <div className="pt-2 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((n) => n + PAGE_SIZE_LIST)}
                    className="h-9 px-4 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs font-semibold text-[#c81e3a]"
                  >
                    Load More ({activeList.length - visible.length} remaining)
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* SEPARATE VIEW 2: Collection & Sell Schedule (Zero Pending Queue Mixed Above/Below) */}
      {section === 'live_schedule' && (
        <div className="fintech-card rounded-3xl p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-display font-bold text-[#1f1216]">
                  Collection &amp; Sell Schedule ({scheduledQueueUsers.length})
                </h2>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800">
                  Balance Holders Prioritized on Top
                </span>
              </div>
              <p className="text-xs text-[#7d5c65] mt-0.5">
                Users with available PKR balance (&gt; {USER_START_SELLING_THRESHOLD_PKR.toLocaleString()} PKR and &ge; {MIN_PKR_DEPOSIT} PKR / &gt; 0 PKR) appear at the top with Today&apos;s Deposit &amp; Withdrawal, payout accounts, Online/Offline status, schedule countdowns, and custom withdrawal triggers (&ge; {ADMIN_MIN_CUSTOM_SELL_PKR} PKR).
              </p>
            </div>

            <button
              type="button"
              onClick={() => onSwitchTab('autosell')}
              className="h-9 px-3.5 rounded-xl bg-[#1f1216] hover:bg-[#3a2229] text-white text-xs font-semibold flex items-center gap-1.5 self-start lg:self-auto"
            >
              <Repeat className="w-3.5 h-3.5" />
              <span>Open Pending Withdraw Queue ({withdrawStats.pendingCount})</span>
            </button>
          </div>

          {/* Schedule Balance Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5">
              <span className="text-[11px] font-semibold text-emerald-800 block">
                Withdraw Ready (&ge; {ADMIN_MIN_CUSTOM_SELL_PKR} PKR)
              </span>
              <p className="text-sm font-display font-extrabold font-mono-num text-emerald-900">
                {scheduleStats.ready500Count} Members
              </p>
            </div>
            <div className="rounded-2xl bg-[#fbf5f6] border border-[#ebd7dc] px-3.5 py-2.5">
              <span className="text-[11px] font-semibold text-[#7d5c65] block">
                Holders (&gt; 0 PKR)
              </span>
              <p className="text-sm font-display font-extrabold font-mono-num text-[#1f1216]">
                {scheduleStats.totalHoldersCount} Members
              </p>
            </div>
            <div className="rounded-2xl bg-rose-50 border border-rose-200 px-3.5 py-2.5">
              <span className="text-[11px] font-semibold text-[#c81e3a] block">
                Total User Balance
              </span>
              <p className="text-sm font-display font-extrabold font-mono-num text-[#9f122a]">
                {scheduleStats.totalHoldersBalance.toLocaleString()} PKR
              </p>
            </div>
            <div className="rounded-2xl bg-amber-50 border border-amber-200 px-3.5 py-2.5">
              <span className="text-[11px] font-semibold text-amber-900 block">
                Online Balance Holders
              </span>
              <p className="text-sm font-display font-extrabold font-mono-num text-amber-950">
                {scheduleStats.onlineHoldersCount} Online
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'all', label: `All Users · Balance Top (${allActiveUsers.length})` },
                  {
                    id: 'ready_500',
                    label: `Balance >= ${MIN_PKR_DEPOSIT} PKR`,
                  },
                  { id: 'collecting', label: 'Online / Collecting' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setQueueFilter(opt.id);
                    setScheduleLimit(PAGE_SIZE_LIST);
                  }}
                  className={`h-9 px-3 rounded-xl text-xs font-semibold border ${
                    queueFilter === opt.id
                      ? 'bg-[#c81e3a] text-white border-[#c81e3a]'
                      : 'bg-[#fbf5f6] text-[#4b3138] border-[#ebd7dc]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#8f6c75] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={queueSearch}
                onChange={(e) => {
                  setQueueSearch(e.target.value);
                  setScheduleLimit(PAGE_SIZE_LIST);
                }}
                placeholder="Search UID, phone, name..."
                className="h-9 pl-8 pr-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs w-full sm:w-56"
              />
            </div>
          </div>

          {scheduledQueueUsers.length === 0 ? (
            <p className="text-xs text-[#7d5c65] py-8 text-center">
              No members match this schedule filter.
            </p>
          ) : (
            <>
              <div className="space-y-3">
                {visibleScheduleUsers.map((u) => {
                  const pKey = sanitizePhoneKey(u.phone);
                  const hasFirst = firstDepositPhoneSet.has(pKey);
                  return (
                    <LiveSellScheduleRow
                      key={u.rtdbKey || u.phone || u.uid}
                      user={u}
                      hasFirstDeposit={hasFirst}
                      hasMaintenanceCycle={hasMaintenanceCycle}
                      withdrawalSummary={withdrawalByPhone.get(pKey)}
                      nowMs={nowMs}
                      hasActiveOrder={activeOrderSellerKeys.has(pKey)}
                      onSyncLocal={onSyncLocal}
                      onOpenSellModal={setSellModalUser}
                      onRequestQuickSell={setQuickSellConfirmUser}
                      onNotify={onNotify}
                    />
                  );
                })}
              </div>
              {visibleScheduleUsers.length < scheduledQueueUsers.length && (
                <div className="pt-2 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setScheduleLimit((n) => n + PAGE_SIZE_LIST)}
                    className="h-9 px-4 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs font-semibold text-[#c81e3a]"
                  >
                    Load More ({scheduledQueueUsers.length - visibleScheduleUsers.length} remaining)
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {sellModalUser && (
        <ManualSellModal
          key={`queue-sell-${sellModalUser.rtdbKey || sellModalUser.phone || sellModalUser.uid}`}
          user={sellModalUser}
          hasFirstDeposit={firstDepositPhoneSet.has(sanitizePhoneKey(sellModalUser.phone))}
          onClose={handleCloseSellModal}
          onSold={handleSoldFromQueue}
          onNotify={onNotify}
        />
      )}

      <ActionConfirmModal
        open={Boolean(quickSellConfirmUser)}
        tone="primary"
        badgeText="Confirm Sell / Withdraw Order"
        title="Place 10%–20% Sell / Withdraw order for this user?"
        subtitle="Confirming locks the sliced PKR balance from the member's wallet and sends the order to Pending Withdraw / Selling."
        details={quickSellConfirmDetails}
        confirmLabel="Confirm & Place Sell Order"
        cancelLabel="Cancel"
        busy={executingQuickSell}
        onConfirm={executeConfirmedQuickSell}
        onCancel={handleCancelQuickSell}
      />

      {cancelTarget && (
        <CancelReasonModal
          title="Confirm Cancel & Refund Withdraw / Sell"
          subtitle={`${cancelTarget.sellerUid} · ${cancelTarget.amountPkr.toLocaleString()} PKR (${cancelTarget.walletTag})`}
          details={cancelTargetDetails}
          refundNotice={
            cancelTarget.status !== 'Success' && cancelTarget.status !== 'completed'
              ? `Locked ${cancelTarget.amountPkr.toLocaleString()} PKR will be refunded to ${cancelTarget.sellerUid}'s available balance.`
              : undefined
          }
          onClose={() => setCancelTarget(null)}
          onConfirm={handleConfirmCancel}
        />
      )}

      <ActionConfirmModal
        open={Boolean(markSuccessTarget)}
        tone="primary"
        badgeText="Confirm Withdraw Payment"
        title="Confirm Payout & Mark Withdraw as Success?"
        subtitle="Verify the seller's live status, balance, and payout account details below before recording payment as Success."
        details={markSuccessDetails}
        note="Once marked Success, action buttons lock permanently and the payout appears as Success in the member's order history."
        confirmLabel="Confirm & Mark Paid (Success)"
        cancelLabel="Cancel"
        busy={markingSuccess}
        onConfirm={executeMarkSuccess}
        onCancel={handleCancelMarkSuccess}
      />
    </div>
  );
});

const BUY_CATALOG_METHODS = [
  'EasyPaisa',
  'JazzCash',
  'UPaisa',
  'NayaPay',
  'SadaPay',
  'Meezan Bank',
  'Bank Transfer',
];

const BuyCatalogRow = React.memo(function BuyCatalogRow({
  order,
  methodOptions,
  onRequestUpdate,
  onRequestDelete,
}: {
  order: TradeOrder;
  methodOptions: string[];
  onRequestUpdate: (
    order: TradeOrder,
    updates: { amount?: number; walletTag?: string; customBonusNote?: string; active?: boolean },
    kind: 'status' | 'edit'
  ) => void;
  onRequestDelete: (order: TradeOrder) => void;
}) {
  const [amountInput, setAmountInput] = useState(() => String(order.amount));
  const [walletTag, setWalletTag] = useState(() => order.walletTag || 'EasyPaisa');
  const [bonusNote, setBonusNote] = useState(() => order.customBonusNote || '');

  useEffect(() => {
    setAmountInput(String(order.amount));
    setWalletTag(order.walletTag || 'EasyPaisa');
    setBonusNote(order.customBonusNote || '');
  }, [order.amount, order.walletTag, order.customBonusNote]);

  const rowMethods = useMemo(() => {
    if (!walletTag || methodOptions.includes(walletTag)) return methodOptions;
    return [walletTag, ...methodOptions];
  }, [methodOptions, walletTag]);

  return (
    <div className="py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2.5 flex-1">
        <div className="w-36">
          <label className="block text-[10px] font-semibold text-[#7d5c65] mb-0.5">
            Amount (PKR)
          </label>
          <input
            type="number"
            min={MIN_PKR_DEPOSIT}
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value)}
            className="w-full h-9 px-2.5 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs font-mono-num font-bold text-[#1f1216]"
          />
        </div>

        <div className="w-36">
          <label className="block text-[10px] font-semibold text-[#7d5c65] mb-0.5">
            Method
          </label>
          <select
            value={walletTag}
            onChange={(e) => setWalletTag(e.target.value)}
            className="w-full h-9 px-2.5 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs text-[#1f1216]"
          >
            {rowMethods.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>

        <div className="flex-1 min-w-[160px]">
          <label className="block text-[10px] font-semibold text-[#7d5c65] mb-0.5">
            Custom Badge / Note
          </label>
          <input
            type="text"
            value={bonusNote}
            onChange={(e) => setBonusNote(e.target.value)}
            placeholder="e.g. Fast Settlement"
            className="w-full h-9 px-2.5 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs text-[#1f1216]"
          />
        </div>

        <div className="text-[11px] font-mono-num text-[#7d5c65] pt-3">
          Range: <strong className="text-[#1f1216]">{order.rangeId || '500-2k'}</strong>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => onRequestUpdate(order, { active: !order.active }, 'status')}
          className={`h-9 px-3 rounded-xl text-xs font-bold border ${
            order.active
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-slate-100 border-slate-200 text-slate-600'
          }`}
        >
          {order.active ? 'Active' : 'Paused'}
        </button>

        <button
          type="button"
          onClick={() =>
            onRequestUpdate(
              order,
              {
                amount: Number(amountInput),
                walletTag,
                customBonusNote: bonusNote,
              },
              'edit'
            )
          }
          className="h-9 px-3.5 rounded-xl bg-[#c81e3a] hover:bg-[#a9162f] text-white text-xs font-semibold flex items-center gap-1"
        >
          <Save className="w-3.5 h-3.5" />
          <span>Set Amount</span>
        </button>

        <button
          type="button"
          onClick={() => onRequestDelete(order)}
          className="h-9 px-3 rounded-xl border border-rose-200 text-xs font-semibold text-[#c81e3a] hover:bg-rose-50 flex items-center gap-1"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Delete</span>
        </button>
      </div>
    </div>
  );
});

const BuyOrdersManagerTab = React.memo(function BuyOrdersManagerTab({
  buyCatalogOrders,
  settings,
  onSyncLocal,
  onNotify,
}: {
  buyCatalogOrders: TradeOrder[];
  settings: AppSettings;
  onSyncLocal: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [amountInput, setAmountInput] = useState('5000');
  const [walletTag, setWalletTag] = useState('EasyPaisa');
  const [customNote, setCustomNote] = useState('');
  const [adding, setAdding] = useState(false);
  const [addConfirmOpen, setAddConfirmOpen] = useState(false);

  const methodOptions = useMemo(() => {
    const seen = new Set(BUY_CATALOG_METHODS.map((m) => m.toLowerCase()));
    const list = [...BUY_CATALOG_METHODS];
    const accounts = settings.buyPaymentAccounts || {};
    for (const cfg of Object.values(accounts)) {
      if (!cfg) continue;
      const name = (cfg.bankName || cfg.method || '').trim();
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      list.push(name);
    }
    return list;
  }, [settings.buyPaymentAccounts]);

  const [pendingUpdate, setPendingUpdate] = useState<{
    order: TradeOrder;
    updates: { amount?: number; walletTag?: string; customBonusNote?: string; active?: boolean };
    kind: 'status' | 'edit';
  } | null>(null);
  const [updatingCatalog, setUpdatingCatalog] = useState(false);

  const [pendingDeleteOrder, setPendingDeleteOrder] = useState<TradeOrder | null>(null);
  const [deletingCatalog, setDeletingCatalog] = useState(false);

  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 250);
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE_LIST);

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return deduplicateOrdersByNumber(buyCatalogOrders)
      .filter((o) => !o.deleted)
      .filter((o) => {
        if (!q) return true;
        return (
          String(o.amount).includes(q) ||
          String(o.walletTag || '').toLowerCase().includes(q) ||
          String(o.customBonusNote || '').toLowerCase().includes(q) ||
          String(o.orderNumber || '').toLowerCase().includes(q) ||
          String(o.rangeId || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));
  }, [buyCatalogOrders, debouncedSearch]);

  const visible = useMemo(() => filtered.slice(0, visibleLimit), [filtered, visibleLimit]);

  const handleRequestAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (adding) return;
    const amt = Number(amountInput);
    if (!Number.isFinite(amt) || amt < MIN_PKR_DEPOSIT) {
      onNotify(`Minimum Buy order amount is ${MIN_PKR_DEPOSIT.toLocaleString()} PKR.`, 'error');
      return;
    }
    setAddConfirmOpen(true);
  };

  const addingRef = useRef(false);
  const updatingRef = useRef(false);
  const deletingRef = useRef(false);

  const executeAdd = async () => {
    if (adding || addingRef.current) return;
    addingRef.current = true;
    setAdding(true);
    try {
      const created = await adminAddBuyCatalogOrder({
        amountPkr: Number(amountInput),
        walletTag,
        customBonusNote: customNote,
      });
      setAddConfirmOpen(false);
      setCustomNote('');
      onSyncLocal();
      onNotify(
        `Added ${created.amount.toLocaleString()} PKR (${created.walletTag}) Buy Order live!`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to add Buy order.', 'error');
    } finally {
      addingRef.current = false;
      setAdding(false);
    }
  };

  const handleRequestUpdate = useCallback(
    (
      order: TradeOrder,
      updates: { amount?: number; walletTag?: string; customBonusNote?: string; active?: boolean },
      kind: 'status' | 'edit'
    ) => {
      if (
        updates.amount !== undefined &&
        (!Number.isFinite(updates.amount) || updates.amount < MIN_PKR_DEPOSIT)
      ) {
        onNotify(`Amount must be at least ${MIN_PKR_DEPOSIT.toLocaleString()} PKR.`, 'error');
        return;
      }
      setPendingUpdate({ order, updates, kind });
    },
    [onNotify]
  );

  const executeUpdate = useCallback(async () => {
    if (!pendingUpdate || updatingCatalog || updatingRef.current) return;
    updatingRef.current = true;
    setUpdatingCatalog(true);
    try {
      await adminUpdateBuyCatalogOrder(pendingUpdate.order.id, pendingUpdate.updates);
      setPendingUpdate(null);
      onSyncLocal();
      onNotify('Buy order updated & synced live!');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      updatingRef.current = false;
      setUpdatingCatalog(false);
    }
  }, [onNotify, onSyncLocal, pendingUpdate, updatingCatalog]);

  const executeDelete = useCallback(async () => {
    if (!pendingDeleteOrder || deletingCatalog || deletingRef.current) return;
    deletingRef.current = true;
    setDeletingCatalog(true);
    try {
      await adminDeleteBuyCatalogOrder(pendingDeleteOrder.id);
      setPendingDeleteOrder(null);
      onSyncLocal();
      onNotify('Buy order deleted from catalog.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      deletingRef.current = false;
      setDeletingCatalog(false);
    }
  }, [deletingCatalog, onNotify, onSyncLocal, pendingDeleteOrder]);

  return (
    <div className="space-y-5">
      <form onSubmit={handleRequestAdd} className="fintech-card rounded-3xl p-5 space-y-4">
        <div>
          <h2 className="text-base font-display font-bold text-[#1f1216]">
            Add Custom Buy Order (/buy_orders_catalog)
          </h2>
          <p className="text-xs text-[#7d5c65] mt-0.5">
            Create custom Buy orders (minimum {MIN_PKR_DEPOSIT.toLocaleString()} PKR) that appear live on the Buy tab using your active Buy Payment Accounts.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold text-[#4b3138] mb-1">
              Amount (PKR · Min {MIN_PKR_DEPOSIT})
            </label>
            <input
              type="number"
              min={MIN_PKR_DEPOSIT}
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-sm font-mono-num"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#4b3138] mb-1">
              Payment Channel
            </label>
            <select
              value={walletTag}
              onChange={(e) => setWalletTag(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-sm"
            >
              {methodOptions.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#4b3138] mb-1">
              Optional Note / Highlight
            </label>
            <input
              type="text"
              value={customNote}
              onChange={(e) => setCustomNote(e.target.value)}
              placeholder="e.g. Verified Fast Order"
              className="w-full h-10 px-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={adding}
            className="h-10 px-4 rounded-xl bg-[#c81e3a] hover:bg-[#a9162f] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60"
          >
            <Plus className="w-4 h-4" />
            <span>{adding ? 'Adding...' : 'Add Buy Order'}</span>
          </button>
        </div>
      </form>

      <div className="fintech-card rounded-3xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-base font-display font-bold text-[#1f1216]">
            Buy Orders Catalog ({filtered.length})
          </h3>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#8f6c75] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setVisibleLimit(PAGE_SIZE_LIST);
              }}
              placeholder="Search amount, method, range..."
              className="h-9 pl-8 pr-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs w-full sm:w-60"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <p className="text-xs text-[#7d5c65] py-6 text-center">
            No custom catalog Buy orders added yet. Add one above to manage amounts anytime.
          </p>
        ) : (
          <>
            <div className="divide-y divide-[#f2e4e7]">
              {visible.map((ord) => (
                <BuyCatalogRow
                  key={ord.id}
                  order={ord}
                  methodOptions={methodOptions}
                  onRequestUpdate={handleRequestUpdate}
                  onRequestDelete={setPendingDeleteOrder}
                />
              ))}
            </div>
            {visible.length < filtered.length && (
              <div className="pt-2 flex justify-center">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((n) => n + PAGE_SIZE_LIST)}
                  className="h-9 px-4 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs font-semibold text-[#c81e3a]"
                >
                  Load More ({filtered.length - visible.length} remaining)
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Add Catalog Buy Order Confirmation */}
      <ActionConfirmModal
        open={addConfirmOpen}
        tone="primary"
        badgeText="Buy Orders Manager"
        title="Publish new Buy order to live catalog?"
        subtitle="Confirm to add this Buy order directly to the user Buy Orders feed."
        details={useMemo(
          () => [
            {
              label: 'Amount',
              value: `${Number(amountInput || 0).toLocaleString()} PKR`,
              mono: true,
              accent: true,
            },
            { label: 'Payment Channel', value: walletTag },
            ...(customNote.trim()
              ? [{ label: 'Custom Note', value: customNote.trim() }]
              : []),
          ],
          [amountInput, customNote, walletTag]
        )}
        confirmLabel="Confirm & Add Order"
        cancelLabel="Cancel"
        busy={adding}
        onConfirm={executeAdd}
        onCancel={useCallback(() => {
          if (!adding) setAddConfirmOpen(false);
        }, [adding])}
      />

      {/* Update / Toggle Catalog Buy Order Confirmation */}
      <ActionConfirmModal
        open={Boolean(pendingUpdate)}
        tone="primary"
        badgeText="Buy Orders Manager"
        title={
          pendingUpdate?.kind === 'status'
            ? `${pendingUpdate.updates.active ? 'Activate' : 'Pause'} this Buy order?`
            : 'Update Buy order amount & details?'
        }
        subtitle="Changes sync live to the Buy Orders feed."
        details={useMemo(
          () =>
            pendingUpdate
              ? pendingUpdate.kind === 'status'
                ? [
                    {
                      label: 'Order',
                      value: `${pendingUpdate.order.amount.toLocaleString()} PKR · ${pendingUpdate.order.walletTag}`,
                      mono: true,
                    },
                    {
                      label: 'New Status',
                      value: pendingUpdate.updates.active ? 'Active (Visible)' : 'Paused (Hidden)',
                      accent: true,
                    },
                  ]
                : [
                    {
                      label: 'Amount Change',
                      value: `${pendingUpdate.order.amount.toLocaleString()} → ${Number(
                        pendingUpdate.updates.amount ?? pendingUpdate.order.amount
                      ).toLocaleString()} PKR`,
                      mono: true,
                      accent: true,
                    },
                    {
                      label: 'Method',
                      value: pendingUpdate.updates.walletTag || pendingUpdate.order.walletTag,
                    },
                    {
                      label: 'Custom Note',
                      value: pendingUpdate.updates.customBonusNote?.trim() || 'None',
                    },
                  ]
              : [],
          [pendingUpdate]
        )}
        confirmLabel="Confirm Update"
        cancelLabel="Cancel"
        busy={updatingCatalog}
        onConfirm={executeUpdate}
        onCancel={useCallback(() => {
          if (!updatingCatalog) setPendingUpdate(null);
        }, [updatingCatalog])}
      />

      {/* Delete Catalog Buy Order Confirmation */}
      <ActionConfirmModal
        open={Boolean(pendingDeleteOrder)}
        badgeText="Delete Catalog Order"
        title="Delete this Buy order from catalog?"
        subtitle="Removing this catalog order hides it from the Buy Orders feed."
        details={useMemo(
          () =>
            pendingDeleteOrder
              ? [
                  {
                    label: 'Order Amount',
                    value: `${pendingDeleteOrder.amount.toLocaleString()} PKR`,
                    mono: true,
                    accent: true,
                  },
                  { label: 'Channel', value: pendingDeleteOrder.walletTag },
                  { label: 'Range', value: pendingDeleteOrder.rangeId || '500-2k', mono: true },
                ]
              : [],
          [pendingDeleteOrder]
        )}
        confirmLabel="Yes, Delete Order"
        cancelLabel="Keep Order"
        busy={deletingCatalog}
        onConfirm={executeDelete}
        onCancel={useCallback(() => {
          if (!deletingCatalog) setPendingDeleteOrder(null);
        }, [deletingCatalog])}
      />
    </div>
  );
});

const UserInvitesAdminTab = React.memo(function UserInvitesAdminTab({
  users,
  transactions,
  settings,
}: {
  users: UserProfile[];
  transactions: BalanceRecord[];
  settings: AppSettings;
}) {
  const [userSearch, setUserSearch] = useState('');
  const debouncedSearch = useDebouncedValue(userSearch, 250);
  const [selectedPhone, setSelectedPhone] = useState<string>('');
  const [levelFilter, setLevelFilter] = useState<'all' | 1 | 2 | 3>('all');
  const [qualFilter, setQualFilter] = useState<'all' | 'valid' | 'invalid'>('all');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE_LIST);

  const activeUsers = useMemo(() => users.filter((u) => !u.deleted), [users]);

  const txByUserPhone = useMemo(() => {
    const map = new Map<string, BalanceRecord[]>();
    for (const tx of transactions) {
      const k = sanitizePhoneKey(tx.userPhone);
      if (!k) continue;
      const list = map.get(k);
      if (list) list.push(tx);
      else map.set(k, [tx]);
    }
    return map;
  }, [transactions]);

  const matchingUsers = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    const list = q
      ? activeUsers.filter(
          (u) =>
            String(u.uid || '').toLowerCase().includes(q) ||
            String(u.phone || '').toLowerCase().includes(q) ||
            String(u.fullName || '').toLowerCase().includes(q) ||
            String(u.myInviteCode || '').toLowerCase().includes(q)
        )
      : activeUsers;
    return list.slice(0, 30);
  }, [activeUsers, debouncedSearch]);

  const selectedUser = useMemo(() => {
    if (selectedPhone) {
      const found = activeUsers.find(
        (u) => sanitizePhoneKey(u.phone) === sanitizePhoneKey(selectedPhone)
      );
      if (found) return found;
    }
    return matchingUsers[0] || activeUsers[0] || null;
  }, [selectedPhone, activeUsers, matchingUsers]);

  const teamMembers = useMemo(() => {
    if (!selectedUser) return [];
    const pKey = sanitizePhoneKey(selectedUser.phone);
    return compute3LevelTeam(
      selectedUser.phone,
      selectedUser.myInviteCode,
      selectedUser.uid || '',
      activeUsers,
      txByUserPhone.get(pKey) || [],
      settings
    );
  }, [selectedUser, activeUsers, txByUserPhone, settings]);

  const counts = useMemo(() => {
    let valid = 0;
    let invalid = 0;
    let l1 = 0;
    let l2 = 0;
    let l3 = 0;
    for (const m of teamMembers) {
      if (m.qualificationStatus === 'valid') valid += 1;
      else invalid += 1;
      if (m.level === 1) l1 += 1;
      else if (m.level === 2) l2 += 1;
      else l3 += 1;
    }
    return { valid, invalid, l1, l2, l3, total: teamMembers.length };
  }, [teamMembers]);

  const filteredMembers = useMemo(
    () =>
      teamMembers
        .filter((m) => (levelFilter === 'all' ? true : m.level === levelFilter))
        .filter((m) => (qualFilter === 'all' ? true : m.qualificationStatus === qualFilter)),
    [teamMembers, levelFilter, qualFilter]
  );

  const visibleMembers = useMemo(
    () => filteredMembers.slice(0, visibleLimit),
    [filteredMembers, visibleLimit]
  );

  return (
    <div className="space-y-5">
      <div className="fintech-card rounded-3xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-display font-bold text-[#1f1216]">
              User Invites (Level 1–3)
            </h2>
            <p className="text-xs text-[#7d5c65]">
              Inspect any user&apos;s L1, L2 &amp; L3 network. Qualification rule: Valid requires{' '}
              {REFERRAL_TARGET_ORDERS}+ completed orders within 3 days (72h).
            </p>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#8f6c75] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Find inviter UID, phone, code..."
              className="h-9 pl-8 pr-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs w-full sm:w-64"
            />
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {matchingUsers.map((u) => {
            const active = selectedUser && sanitizePhoneKey(u.phone) === sanitizePhoneKey(selectedUser.phone);
            return (
              <button
                key={u.rtdbKey || u.phone}
                type="button"
                onClick={() => {
                  setSelectedPhone(u.phone);
                  setVisibleLimit(PAGE_SIZE_LIST);
                }}
                className={`px-3 py-2 rounded-xl border text-left shrink-0 transition-colors ${
                  active
                    ? 'bg-[#c81e3a] text-white border-[#c81e3a]'
                    : 'bg-[#fbf5f6] text-[#1f1216] border-[#ebd7dc] hover:bg-rose-50'
                }`}
              >
                <p className="text-xs font-bold font-mono-num">{u.uid}</p>
                <p className={`text-[10px] font-mono-num ${active ? 'text-rose-100' : 'text-[#7d5c65]'}`}>
                  {u.fullName || u.phone} · {u.myInviteCode}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {selectedUser && (
        <div className="fintech-card rounded-3xl p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm sm:text-base font-display font-bold text-[#1f1216]">
                Downline Tree for {selectedUser.uid} ({selectedUser.fullName || selectedUser.phone})
              </h3>
              <p className="text-xs text-[#7d5c65] font-mono-num">
                Invite Code: {selectedUser.myInviteCode} · L1: {counts.l1} · L2: {counts.l2} · L3:{' '}
                {counts.l3} · Valid: {counts.valid} · Invalid: {counts.invalid}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(['all', 1, 2, 3] as const).map((lvl) => (
                <button
                  key={String(lvl)}
                  type="button"
                  onClick={() => setLevelFilter(lvl)}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold border ${
                    levelFilter === lvl
                      ? 'bg-[#1f1216] text-white border-[#1f1216]'
                      : 'bg-[#fbf5f6] text-[#4b3138] border-[#ebd7dc]'
                  }`}
                >
                  {lvl === 'all' ? `All (${counts.total})` : `L${lvl}`}
                </button>
              ))}
              {(['all', 'valid', 'invalid'] as const).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setQualFilter(q)}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold capitalize border ${
                    qualFilter === q
                      ? 'bg-[#c81e3a] text-white border-[#c81e3a]'
                      : 'bg-[#fbf5f6] text-[#4b3138] border-[#ebd7dc]'
                  }`}
                >
                  {q} ({q === 'all' ? counts.total : q === 'valid' ? counts.valid : counts.invalid})
                </button>
              ))}
            </div>
          </div>

          {filteredMembers.length === 0 ? (
            <p className="text-xs text-[#7d5c65] py-6 text-center">
              No invited members match this filter for {selectedUser.uid}.
            </p>
          ) : (
            <>
              <div className="divide-y divide-[#f2e4e7]">
                {visibleMembers.map((m) => (
                  <div
                    key={`${m.level}-${m.phone}`}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded-md bg-[#1f1216] text-white text-[10px] font-bold">
                          L{m.level}
                        </span>
                        <span className="text-sm font-bold font-mono-num text-[#1f1216]">
                          {m.uid}
                        </span>
                        <span className="text-xs font-semibold text-[#4b3138]">
                          {m.fullName || m.phone}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase ${
                            m.qualificationStatus === 'valid'
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                              : 'bg-amber-50 border-amber-200 text-amber-800'
                          }`}
                        >
                          {m.qualificationStatus}
                        </span>
                      </div>
                      <p className="text-xs text-[#7d5c65] font-mono-num">
                        Orders: <strong>{m.buyCount}</strong>/{REFERRAL_TARGET_ORDERS} · Volume:{' '}
                        {m.purchaseAmount.toLocaleString()} PKR · Commission Earned:{' '}
                        <strong className="text-emerald-700">
                          +{m.commissionEarned.toLocaleString()} PKR
                        </strong>
                      </p>
                      <p className="text-[11px] text-[#7d5c65]">
                        Joined: {formatTimestamp(m.joinedAt)}
                        {m.qualificationStatus === 'invalid' && m.milestoneExpired
                          ? ' · 72h window passed (Remains Invalid)'
                          : ''}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
              {visibleMembers.length < filteredMembers.length && (
                <div className="pt-2 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((n) => n + PAGE_SIZE_LIST)}
                    className="h-9 px-4 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs font-semibold text-[#c81e3a]"
                  >
                    Load More ({filteredMembers.length - visibleMembers.length} remaining)
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
});

const BUY_PAYMENT_METHOD_ROWS: Array<{
  key: BuyPaymentMethodKey;
  label: string;
  requiredHint: string;
}> = [
  { key: 'easypaisa', label: 'EasyPaisa', requiredHint: 'Primary Method' },
  { key: 'jazzcash', label: 'JazzCash', requiredHint: 'Primary Method' },
  { key: 'upaisa', label: 'UPaisa', requiredHint: 'Primary Method' },
  { key: 'nayapay', label: 'NayaPay', requiredHint: 'Optional Method' },
  { key: 'sadapay', label: 'SadaPay', requiredHint: 'Optional Method' },
  { key: 'meezan', label: 'Meezan Bank', requiredHint: 'Optional Method (Fill Account Later)' },
  { key: 'bank', label: 'Bank / IBAN', requiredHint: 'Optional Method' },
];

const DEFAULT_BUY_PAYMENT_KEY_SET = new Set<string>(
  BUY_PAYMENT_METHOD_ROWS.map((r) => r.key)
);

const BuyPaymentAccountsTab = React.memo(function BuyPaymentAccountsTab({
  settings,
  onNotify,
}: {
  settings: AppSettings;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [accounts, setAccounts] = useState<BuyPaymentAccounts>(
    () => settings.buyPaymentAccounts || DEFAULT_BUY_PAYMENT_ACCOUNTS
  );
  const [unavailableReason, setUnavailableReason] = useState<string>(
    () => settings.buyPaymentUnavailableReason || 'Temporarily Unavailable'
  );
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);

  // Dynamic "Add Wallet" Box state (any custom Wallet / Bank)
  const [newWalletName, setNewWalletName] = useState('');
  const [newWalletNumber, setNewWalletNumber] = useState('');
  const [newWalletTitle, setNewWalletTitle] = useState('');
  const [newWalletActive, setNewWalletActive] = useState(true);
  const [addWalletConfirmOpen, setAddWalletConfirmOpen] = useState(false);
  const [addingCustomWallet, setAddingCustomWallet] = useState(false);
  const addWalletRef = useRef(false);
  const [removeWalletKey, setRemoveWalletKey] = useState<string | null>(null);
  const [removingWallet, setRemovingWallet] = useState(false);
  const removeWalletRef = useRef(false);

  useEffect(() => {
    if (!isDirty) {
      if (settings.buyPaymentAccounts) {
        setAccounts(settings.buyPaymentAccounts);
      }
      setUnavailableReason(settings.buyPaymentUnavailableReason || 'Temporarily Unavailable');
    }
  }, [settings.buyPaymentAccounts, settings.buyPaymentUnavailableReason, isDirty]);

  const allMethodRows = useMemo(() => {
    const customRows = Object.entries(accounts)
      .filter(([key, cfg]) => Boolean(cfg) && !DEFAULT_BUY_PAYMENT_KEY_SET.has(key))
      .map(([key, cfg]) => ({
        key,
        label: cfg.bankName?.trim() || cfg.method || key,
        requiredHint: 'Custom Added Wallet / Bank',
        isCustom: true,
      }));
    return [
      ...BUY_PAYMENT_METHOD_ROWS.map((r) => ({ ...r, isCustom: false })),
      ...customRows,
    ];
  }, [accounts]);

  const updateRow = (
    key: BuyPaymentMethodKey,
    patch: Partial<BuyPaymentAccounts[BuyPaymentMethodKey]>
  ) => {
    setIsDirty(true);
    setAccounts((prev) => {
      const current = prev[key] || {
        method: key,
        accountNumber: '',
        accountTitle: '',
        bankName: key,
        active: false,
      };
      const shouldAutoActivate =
        patch.accountNumber !== undefined &&
        patch.accountNumber.trim().length > 0 &&
        current.accountNumber.trim().length === 0 &&
        !current.active &&
        patch.active === undefined;
      return {
        ...prev,
        [key]: {
          ...current,
          ...patch,
          ...(shouldAutoActivate ? { active: true } : {}),
        },
      };
    });
  };

  const handleRequestAddCustomWallet = (e: React.FormEvent) => {
    e.preventDefault();
    if (addingCustomWallet || addWalletRef.current) return;
    const cleanName = newWalletName.trim();
    if (!cleanName) {
      onNotify('Enter a Wallet or Bank Name (e.g. Zindigi, HBL, Meezan Bank, UBL).', 'error');
      return;
    }
    const candidateKey = sanitizeBuyMethodKey(cleanName);
    if (accounts[candidateKey]) {
      onNotify(`Wallet "${cleanName}" already exists below — edit its fields directly.`, 'info');
      return;
    }
    setAddWalletConfirmOpen(true);
  };

  const executeAddCustomWallet = async () => {
    if (addingCustomWallet || addWalletRef.current) return;
    const cleanName = newWalletName.trim();
    if (!cleanName) return;
    const candidateKey = sanitizeBuyMethodKey(cleanName);
    addWalletRef.current = true;
    setAddingCustomWallet(true);
    try {
      const nextAccounts: BuyPaymentAccounts = {
        ...accounts,
        [candidateKey]: {
          method: cleanName,
          bankName: cleanName,
          accountNumber: newWalletNumber.trim(),
          accountTitle: newWalletTitle.trim() || cleanName,
          active: newWalletActive && newWalletNumber.trim().length > 0,
          isCustom: true,
        },
      };
      const saved = await saveBuyPaymentAccounts(nextAccounts, unavailableReason);
      setAccounts(saved);
      setIsDirty(false);
      setNewWalletName('');
      setNewWalletNumber('');
      setNewWalletTitle('');
      setNewWalletActive(true);
      setAddWalletConfirmOpen(false);
      onNotify(`Added "${cleanName}" wallet live to Buy Payment Accounts!`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not add custom wallet.', 'error');
    } finally {
      addWalletRef.current = false;
      setAddingCustomWallet(false);
    }
  };

  const executeRemoveCustomWallet = async () => {
    if (!removeWalletKey || removingWallet || removeWalletRef.current) return;
    removeWalletRef.current = true;
    setRemovingWallet(true);
    try {
      const nextAccounts: BuyPaymentAccounts = { ...accounts };
      const removedLabel =
        nextAccounts[removeWalletKey]?.bankName ||
        nextAccounts[removeWalletKey]?.method ||
        removeWalletKey;
      delete nextAccounts[removeWalletKey];
      const saved = await saveBuyPaymentAccounts(nextAccounts, unavailableReason);
      setAccounts(saved);
      setIsDirty(false);
      setRemoveWalletKey(null);
      onNotify(`Removed custom wallet "${removedLabel}".`, 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to remove wallet.', 'error');
    } finally {
      removeWalletRef.current = false;
      setRemovingWallet(false);
    }
  };

  const handleSaveAndApply = (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || savingRef.current) return;
    setConfirmSaveOpen(true);
  };

  const executeSaveAndApply = async () => {
    if (saving || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await saveBuyPaymentAccounts(accounts, unavailableReason);
      setConfirmSaveOpen(false);
      setIsDirty(false);
      onNotify(
        'Buy Payment Accounts & ON/OFF status saved to /app_settings/buy_payment_accounts and applied live to all Buy orders!'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to save Buy Payment Accounts.',
        'error'
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const activeMethodsList = allMethodRows
    .filter((r) => accounts[r.key]?.active && accounts[r.key]?.accountNumber.trim().length > 0)
    .map((r) => r.label);

  return (
    <>
    {/* Dynamic Add Wallet Box (Add any Wallet / Bank Name) */}
    <form
      onSubmit={handleRequestAddCustomWallet}
      className="fintech-card rounded-3xl p-5 sm:p-6 space-y-4 mb-5"
    >
      <div>
        <h2 className="text-base sm:text-lg font-display font-bold text-[#1f1216] flex items-center gap-2">
          <Plus className="w-4 h-4 text-[#c81e3a]" />
          <span>Add Wallet (Any Wallet / Bank)</span>
        </h2>
        <p className="text-xs text-[#7d5c65] mt-0.5">
          Add any custom bank or wallet channel (e.g. Zindigi, HBL, UBL, Alfalah, FirstPay) directly. Account Number can be entered now or updated later.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
        <div>
          <label className="block text-[11px] font-semibold text-[#4b3138] mb-1">
            Wallet / Bank Name *
          </label>
          <input
            type="text"
            required
            value={newWalletName}
            onChange={(e) => setNewWalletName(e.target.value)}
            placeholder="e.g. Zindigi, HBL, UBL"
            className="w-full h-10 px-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs sm:text-sm"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-[#4b3138] mb-1">
            Account Number / IBAN (Optional)
          </label>
          <input
            type="text"
            value={newWalletNumber}
            onChange={(e) => setNewWalletNumber(e.target.value)}
            placeholder="Fill now or update later"
            className="w-full h-10 px-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs sm:text-sm font-mono-num"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-[#4b3138] mb-1">
            Account Title (Optional)
          </label>
          <input
            type="text"
            value={newWalletTitle}
            onChange={(e) => setNewWalletTitle(e.target.value)}
            placeholder="Account holder name"
            className="w-full h-10 px-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs sm:text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={addingCustomWallet || !newWalletName.trim()}
          className="h-10 px-4 rounded-xl bg-[#1f1216] hover:bg-[#3a2229] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          <Plus className="w-4 h-4" />
          <span>{addingCustomWallet ? 'Adding...' : 'Add Wallet'}</span>
        </button>
      </div>
    </form>

    <form onSubmit={handleSaveAndApply} className="fintech-card rounded-3xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-display font-bold text-[#1f1216]">
            Buy Payment Accounts ({allMethodRows.length})
          </h2>
          <p className="text-xs text-[#7d5c65] mt-0.5">
            Set receiving Account Number &amp; Account Title per method, toggle ON/OFF, and customize the unavailability notice shown on the Buy tab.
          </p>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="h-11 px-5 rounded-xl bg-[#c81e3a] hover:bg-[#a9162f] text-white text-xs sm:text-sm font-semibold flex items-center gap-2 shrink-0 disabled:opacity-60"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Saving...' : 'Save & Apply to All Buy Orders'}</span>
        </button>
      </div>

      {/* Top-level Unavailability / Reason Notice */}
      <div className="rounded-2xl bg-[#fbf5f6] border border-[#ebd7dc] p-4 space-y-2">
        <label className="block text-xs font-bold text-[#1f1216]">
          Unavailability / Reason Notice (Displayed on Buy tab when any method is OFF)
        </label>
        <input
          type="text"
          value={unavailableReason}
          onChange={(e) => {
            setIsDirty(true);
            setUnavailableReason(e.target.value);
          }}
          placeholder="e.g. Temporarily Unavailable — Maintenance in progress"
          className="w-full h-10 px-3 rounded-xl bg-white border border-[#ebd7dc] text-xs sm:text-sm text-[#1f1216]"
        />
        <p className="text-[11px] text-[#7d5c65]">
          Turn methods ON or OFF individually below. Account Numbers &amp; Titles remain hidden on un-claimed Buy cards and reveal only when a user claims an order.
        </p>
      </div>

      <div className="space-y-3">
        {allMethodRows.map(({ key, label, requiredHint, isCustom }) => {
          const row = accounts[key];
          if (!row) return null;
          return (
            <div
              key={key}
              className={`rounded-2xl border p-4 space-y-3 transition-colors ${
                row.active
                  ? 'bg-[#fbf5f6] border-[#ebd7dc]'
                  : 'bg-slate-50/70 border-slate-200 opacity-85'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-display font-bold text-[#1f1216]">
                    {label}
                  </span>
                  <span className="text-[11px] font-semibold text-[#7d5c65]">
                    · {requiredHint}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {isCustom && (
                    <button
                      type="button"
                      onClick={() => setRemoveWalletKey(key)}
                      className="h-8 px-2.5 rounded-lg border border-rose-200 bg-white text-[11px] font-semibold text-[#c81e3a] hover:bg-rose-50 flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  )}

                  <button
                    type="button"
                    role="switch"
                    aria-checked={row.active}
                    onClick={() => updateRow(key, { active: !row.active })}
                    className={`h-8 px-3 rounded-lg text-xs font-bold border inline-flex items-center gap-2 transition-colors ${
                      row.active
                        ? 'bg-emerald-600 border-emerald-700 text-white'
                        : 'bg-slate-200 border-slate-300 text-slate-700'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        row.active ? 'bg-white' : 'bg-slate-500'
                      }`}
                    />
                    <span>{row.active ? 'ON' : 'OFF'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#4b3138] mb-1">
                    Account Number / IBAN
                  </label>
                  <input
                    type="text"
                    value={row.accountNumber}
                    onChange={(e) => updateRow(key, { accountNumber: e.target.value })}
                    placeholder={
                      key === 'easypaisa'
                        ? '03041732959'
                        : key === 'bank' || key === 'meezan' || isCustom
                        ? 'IBAN / Account Number (Can fill/update later)'
                        : '03XXXXXXXXX'
                    }
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#ebd7dc] text-xs sm:text-sm font-mono-num"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#4b3138] mb-1">
                    Account Title
                  </label>
                  <input
                    type="text"
                    value={row.accountTitle}
                    onChange={(e) => updateRow(key, { accountTitle: e.target.value })}
                    placeholder="Account holder name"
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#ebd7dc] text-xs sm:text-sm"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#4b3138] mb-1">
                    Bank / Channel Display Name
                  </label>
                  <input
                    type="text"
                    value={row.bankName || ''}
                    onChange={(e) => updateRow(key, { bankName: e.target.value })}
                    placeholder={label}
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#ebd7dc] text-xs sm:text-sm"
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="pt-2 border-t border-[#f2e4e7] flex items-center justify-between gap-3">
        <span className="text-xs text-[#7d5c65] font-mono-num">
          {isDirty
            ? 'Unsaved changes — click Save & Apply to sync all Buy orders'
            : 'Synced at /app_settings/buy_payment_accounts.json'}
        </span>
        <button
          type="submit"
          disabled={saving}
          className="h-11 px-5 rounded-xl bg-[#c81e3a] hover:bg-[#a9162f] text-white text-xs sm:text-sm font-semibold flex items-center gap-2 disabled:opacity-60"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Saving...' : 'Save & Apply to All Buy Orders'}</span>
        </button>
      </div>
    </form>

    <ActionConfirmModal
      open={addWalletConfirmOpen}
      tone="primary"
      badgeText="Add Custom Wallet"
      title={`Add "${newWalletName.trim()}" to Buy Payment Accounts?`}
      subtitle="This wallet/bank becomes available in Buy Payment Accounts, Order channels, and User Wallet selection immediately."
      details={[
        { label: 'Wallet / Bank Name', value: newWalletName.trim(), accent: true },
        {
          label: 'Account Number',
          value: newWalletNumber.trim() || 'Blank (Fill Later)',
          mono: true,
        },
        {
          label: 'Account Title',
          value: newWalletTitle.trim() || newWalletName.trim(),
        },
      ]}
      confirmLabel="Confirm & Add Wallet"
      cancelLabel="Cancel"
      busy={addingCustomWallet}
      onConfirm={() => void executeAddCustomWallet()}
      onCancel={() => {
        if (!addingCustomWallet) setAddWalletConfirmOpen(false);
      }}
    />

    <ActionConfirmModal
      open={Boolean(removeWalletKey)}
      badgeText="Remove Custom Wallet"
      title="Remove this custom wallet from Buy Payment Accounts?"
      subtitle="Default channels stay intact; custom-added wallets can always be re-added anytime."
      details={
        removeWalletKey
          ? [
              {
                label: 'Wallet',
                value:
                  accounts[removeWalletKey]?.bankName ||
                  accounts[removeWalletKey]?.method ||
                  removeWalletKey,
                accent: true,
              },
            ]
          : []
      }
      confirmLabel="Yes, Remove Wallet"
      cancelLabel="Cancel"
      busy={removingWallet}
      onConfirm={() => void executeRemoveCustomWallet()}
      onCancel={() => {
        if (!removingWallet) setRemoveWalletKey(null);
      }}
    />

    <ActionConfirmModal
      open={confirmSaveOpen}
      tone="primary"
      badgeText="Buy Payment Accounts"
      title="Apply payment account updates live?"
      subtitle="All PKR Buy orders will immediately use these active receiving accounts and ON/OFF channel statuses."
      details={[
        {
          label: 'Active Channels',
          value: activeMethodsList.length > 0 ? activeMethodsList.join(', ') : 'None (All OFF)',
          accent: true,
        },
        {
          label: 'OFF Notice',
          value: unavailableReason.trim() || 'Temporarily Unavailable',
        },
      ]}
      confirmLabel="Confirm & Apply Live"
      cancelLabel="Cancel"
      busy={saving}
      onConfirm={() => void executeSaveAndApply()}
      onCancel={() => {
        if (!saving) setConfirmSaveOpen(false);
      }}
    />
    </>
  );
});

const SettingsContentAdminTab = React.memo(function SettingsContentAdminTab({
  settings,
  onNotify,
}: {
  settings: AppSettings;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [activeFolder, setActiveFolder] =
    useState<ContentFolderKey>('appSettingsMaintenance');
  // Local isolated form state so typing never re-renders sibling Admin tabs
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [saveAllConfirmOpen, setSaveAllConfirmOpen] = useState(false);
  const [maintenanceConfirmOpen, setMaintenanceConfirmOpen] = useState(false);
  const [togglingMaintenance, setTogglingMaintenance] = useState(false);
  const togglingMaintRef = useRef(false);
  const [resetImgConfirmOpen, setResetImgConfirmOpen] = useState(false);
  const [resettingImg, setResettingImg] = useState(false);
  const resettingImgRef = useRef(false);

  useEffect(() => {
    if (!isDirty) {
      setDraft(settings);
    }
  }, [settings, isDirty]);

  const updateDraft = useCallback((updater: (prev: AppSettings) => AppSettings) => {
    setIsDirty(true);
    setDraft(updater);
  }, []);

  const executeSaveAll = async () => {
    if (saving || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const saved = await saveAdminSettings(draft);
      setDraft(saved);
      setSaveAllConfirmOpen(false);
      setIsDirty(false);
      onNotify('All settings & content folders saved live!');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Save failed.', 'error');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const executeToggleMaintenanceImmediate = async () => {
    if (togglingMaintenance || togglingMaintRef.current) return;
    togglingMaintRef.current = true;
    const nextVal = !draft.maintenanceMode;
    const updated = { ...draft, maintenanceMode: nextVal };
    setTogglingMaintenance(true);
    try {
      const saved = await saveAdminSettings(updated);
      setDraft(saved);
      setIsDirty(false);
      setMaintenanceConfirmOpen(false);
      onNotify(
        nextVal
          ? 'App in Maintenance ENABLED. Selling eligibility now requires a post-maintenance first deposit.'
          : 'App Maintenance DISABLED. Platform is live — users must complete a post-maintenance first deposit to unlock Selling.',
        'info'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to toggle maintenance.', 'error');
    } finally {
      togglingMaintRef.current = false;
      setTogglingMaintenance(false);
    }
  };

  const executeResetHeroImage = async () => {
    if (resettingImg || resettingImgRef.current) return;
    resettingImgRef.current = true;
    setResettingImg(true);
    try {
      setDraft((prev) => ({ ...prev, heroImage: '/brand-logo.svg' }));
      await updateHeroImageSetting('/brand-logo.svg');
      setResetImgConfirmOpen(false);
      onNotify('Reset to default brand emblem.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Reset failed.', 'error');
    } finally {
      resettingImgRef.current = false;
      setResettingImg(false);
    }
  };

  const handleHeroImageFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFileToDataUrl(file, 512, 0.8);
      setDraft((prev) => ({ ...prev, heroImage: compressed }));
      await updateHeroImageSetting(compressed);
      onNotify('App image updated at /app_settings/hero_image!');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Image upload failed.', 'error');
    }
  };

  const folderButtons: Array<{ id: ContentFolderKey; label: string }> = [
    { id: 'landingAuthTexts', label: 'Landing & Auth Texts' },
    { id: 'buySellTexts', label: 'Buy & Sell Screen Words' },
    { id: 'referralRewardsTexts', label: 'Referral & Rewards Words' },
    { id: 'warningsSupportTexts', label: 'Warnings & Support Texts' },
    { id: 'appSettingsMaintenance', label: 'App Settings & Maintenance' },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-4 fintech-card rounded-3xl p-4 space-y-2 h-fit">
        <p className="text-xs font-bold text-[#7d5c65] px-2 pb-1">
          Content &amp; Control Folders
        </p>
        {folderButtons.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setActiveFolder(f.id)}
            className={`w-full h-11 px-3.5 rounded-xl text-left text-xs sm:text-sm font-semibold flex items-center gap-2.5 ${
              activeFolder === f.id
                ? 'bg-[#c81e3a] text-white'
                : 'bg-[#fbf5f6] text-[#1f1216] hover:bg-[#f4e6e9]'
            }`}
          >
            <FolderOpen className="w-4 h-4 shrink-0" />
            <span className="truncate">{f.label}</span>
          </button>
        ))}
      </div>

      <div className="lg:col-span-8 fintech-card rounded-3xl p-5 sm:p-6 space-y-5">
        {activeFolder === 'landingAuthTexts' && (
          <div className="space-y-3.5">
            <h2 className="text-base font-display font-bold text-[#1f1216]">
              Landing &amp; Auth Texts
            </h2>
            {(
              [
                ['headline', 'Headline'],
                ['subheadline', 'Subheadline'],
                ['loginButton', 'Login Button Label'],
                ['registerButton', 'Register Button Label'],
                ['bonusHighlight', 'Signup Bonus Highlight'],
                ['inviteHint', 'Invite Code Hint'],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                  {label}
                </label>
                <input
                  type="text"
                  value={draft.contentFolders.landingAuthTexts[key]}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateDraft((prev) => ({
                      ...prev,
                      contentFolders: {
                        ...prev.contentFolders,
                        landingAuthTexts: {
                          ...prev.contentFolders.landingAuthTexts,
                          [key]: val,
                        },
                      },
                    }));
                  }}
                  className="w-full h-10 px-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-sm"
                />
              </div>
            ))}
          </div>
        )}

        {activeFolder === 'buySellTexts' && (
          <div className="space-y-3.5">
            <h2 className="text-base font-display font-bold text-[#1f1216]">
              Buy &amp; Sell Screen Words
            </h2>
            {(
              [
                ['buyTitle', 'Buy Page Title'],
                ['pkrTabLabel', 'PKR Orders Tab Label'],
                ['usdtTabLabel', 'USDT (BEP-20) Tab Label'],
                ['claimOrderLabel', 'Claim Order Button Text'],
                ['yourSellingOrderLabel', 'Seller Own Order Label'],
                ['sellTitle', 'Sell Page Title'],
                ['startAutoSellLabel', 'Start Collection / Auto Sell Label'],
                ['minSellNotice', 'Collection / Sell Notice'],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                  {label}
                </label>
                <input
                  type="text"
                  value={draft.contentFolders.buySellTexts[key]}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateDraft((prev) => ({
                      ...prev,
                      contentFolders: {
                        ...prev.contentFolders,
                        buySellTexts: {
                          ...prev.contentFolders.buySellTexts,
                          [key]: val,
                        },
                      },
                    }));
                  }}
                  className="w-full h-10 px-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-sm"
                />
              </div>
            ))}
          </div>
        )}

        {activeFolder === 'referralRewardsTexts' && (
          <div className="space-y-3.5">
            <h2 className="text-base font-display font-bold text-[#1f1216]">
              Referral &amp; Rewards Words &amp; Commission %
            </h2>
            <div className="grid grid-cols-3 gap-3 bg-[#fbf5f6] border border-[#f2e4e7] rounded-2xl p-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                  Level 1 (%)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={draft.referralL1Percent}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    updateDraft((prev) => ({ ...prev, referralL1Percent: v }));
                  }}
                  className="w-full h-10 px-3 rounded-xl bg-white border border-[#ebd7dc] text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                  Level 2 (%)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={draft.referralL2Percent}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    updateDraft((prev) => ({ ...prev, referralL2Percent: v }));
                  }}
                  className="w-full h-10 px-3 rounded-xl bg-white border border-[#ebd7dc] text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                  Level 3 (%)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={draft.referralL3Percent}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    updateDraft((prev) => ({ ...prev, referralL3Percent: v }));
                  }}
                  className="w-full h-10 px-3 rounded-xl bg-white border border-[#ebd7dc] text-sm font-mono-num"
                />
              </div>
            </div>

            {(
              [
                ['inviteTitle', 'Invite Page Title'],
                ['inviteSubtitle', 'Invite Subtitle'],
                ['commissionSummary', 'Commission Summary Line'],
                ['rewardTiersHeading', 'Reward Tiers Heading'],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                  {label}
                </label>
                <input
                  type="text"
                  value={draft.contentFolders.referralRewardsTexts[key]}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateDraft((prev) => ({
                      ...prev,
                      contentFolders: {
                        ...prev.contentFolders,
                        referralRewardsTexts: {
                          ...prev.contentFolders.referralRewardsTexts,
                          [key]: val,
                        },
                      },
                    }));
                  }}
                  className="w-full h-10 px-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-sm"
                />
              </div>
            ))}
          </div>
        )}

        {activeFolder === 'warningsSupportTexts' && (
          <div className="space-y-3.5">
            <h2 className="text-base font-display font-bold text-[#1f1216]">
              Warnings &amp; Support Texts
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                  Support Telegram Handle
                </label>
                <input
                  type="text"
                  value={draft.customerServiceContact}
                  onChange={(e) => {
                    const v = e.target.value;
                    updateDraft((prev) => ({ ...prev, customerServiceContact: v }));
                  }}
                  className="w-full h-10 px-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                  Support Link URL
                </label>
                <input
                  type="text"
                  value={draft.customerServiceLink}
                  onChange={(e) => {
                    const v = e.target.value;
                    updateDraft((prev) => ({ ...prev, customerServiceLink: v }));
                  }}
                  className="w-full h-10 px-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-sm font-mono-num"
                />
              </div>
            </div>

            <div className="rounded-2xl bg-[#f0fdf4] border border-emerald-200 p-3.5 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-800">
                <MessageCircle className="w-4 h-4" />
                <span>Official WhatsApp Channel URL</span>
              </div>
              <input
                type="url"
                value={draft.whatsappChannelLink || DEFAULT_WHATSAPP_CHANNEL_URL}
                onChange={(e) => {
                  const v = e.target.value;
                  updateDraft((prev) => ({ ...prev, whatsappChannelLink: v }));
                }}
                placeholder={DEFAULT_WHATSAPP_CHANNEL_URL}
                className="w-full h-10 px-3 rounded-xl bg-white border border-emerald-300 text-xs sm:text-sm font-mono-num"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                Wrong-Transfer Warning (English)
              </label>
              <textarea
                rows={3}
                value={draft.contentFolders.warningsSupportTexts.wrongTransferWarningEn}
                onChange={(e) => {
                  const v = e.target.value;
                  updateDraft((prev) => ({
                    ...prev,
                    contentFolders: {
                      ...prev.contentFolders,
                      warningsSupportTexts: {
                        ...prev.contentFolders.warningsSupportTexts,
                        wrongTransferWarningEn: v,
                      },
                    },
                  }));
                }}
                className="w-full p-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                Wrong-Transfer Warning (Urdu)
              </label>
              <textarea
                rows={2}
                value={draft.contentFolders.warningsSupportTexts.wrongTransferWarningUr}
                onChange={(e) => {
                  const v = e.target.value;
                  updateDraft((prev) => ({
                    ...prev,
                    contentFolders: {
                      ...prev.contentFolders,
                      warningsSupportTexts: {
                        ...prev.contentFolders.warningsSupportTexts,
                        wrongTransferWarningUr: v,
                      },
                    },
                  }));
                }}
                className="w-full p-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-sm font-urdu"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                Support Greeting
              </label>
              <input
                type="text"
                value={draft.contentFolders.warningsSupportTexts.supportGreeting}
                onChange={(e) => {
                  const v = e.target.value;
                  updateDraft((prev) => ({
                    ...prev,
                    contentFolders: {
                      ...prev.contentFolders,
                      warningsSupportTexts: {
                        ...prev.contentFolders.warningsSupportTexts,
                        supportGreeting: v,
                      },
                    },
                  }));
                }}
                className="w-full h-10 px-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-sm"
              />
            </div>
          </div>
        )}

        {activeFolder === 'appSettingsMaintenance' && (
          <div className="space-y-4">
            <h2 className="text-base font-display font-bold text-[#1f1216]">
              App Settings &amp; Maintenance
            </h2>

            <div
              className={`rounded-2xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                draft.maintenanceMode
                  ? 'bg-amber-50 border-amber-300'
                  : 'bg-[#fbf5f6] border-[#f2e4e7]'
              }`}
            >
              <div className="flex items-start gap-3">
                <Wrench className="w-5 h-5 text-[#c81e3a] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-bold text-[#1f1216]">App in Maintenance</p>
                  <p className="text-xs text-[#7d5c65]">
                    {draft.maintenanceMode
                      ? 'Maintenance is ACTIVE — customer screens show maintenance notice.'
                      : 'Platform is live for all users.'}
                  </p>
                  {(draft.maintenanceCycleId || draft.lastMaintenanceAt) && (
                    <p className="text-[11px] font-mono-num text-[#4b3138] mt-1">
                      Post-Maintenance Deposit Cycle:{' '}
                      <strong>{draft.maintenanceCycleId || 'active'}</strong>
                      {draft.lastMaintenanceAt
                        ? ` · Reset: ${formatTimestamp(draft.lastMaintenanceAt)}`
                        : ''}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setMaintenanceConfirmOpen(true)}
                className={`h-10 px-4 rounded-xl text-xs font-bold whitespace-nowrap ${
                  draft.maintenanceMode
                    ? 'bg-emerald-700 text-white'
                    : 'bg-amber-900 text-white'
                }`}
              >
                {draft.maintenanceMode ? 'Turn OFF Maintenance' : 'Turn ON Maintenance'}
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                Maintenance Message
              </label>
              <input
                type="text"
                value={draft.maintenanceMessage}
                onChange={(e) => {
                  const v = e.target.value;
                  updateDraft((prev) => ({ ...prev, maintenanceMessage: v }));
                }}
                className="w-full h-10 px-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-sm"
              />
            </div>

            <div className="bg-[#fbf5f6] border border-[#f2e4e7] rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-[#c81e3a]" />
                  <span className="text-xs sm:text-sm font-bold text-[#1f1216]">
                    App Image Editor (/app_settings/hero_image)
                  </span>
                </div>
                <BrandLogo
                  src={draft.heroImage}
                  sizeClass="w-10 h-10 ring-1 ring-[#ebd7dc]"
                />
              </div>

              <input
                type="text"
                value={draft.heroImage}
                onChange={(e) => {
                  const v = e.target.value;
                  updateDraft((prev) => ({ ...prev, heroImage: v }));
                }}
                placeholder="Image URL or /brand-logo.svg"
                className="w-full h-10 px-3 rounded-xl bg-white border border-[#ebd7dc] text-xs font-mono-num"
              />

              <div className="flex flex-wrap gap-2">
                <label className="h-9 px-3 rounded-xl bg-white border border-[#ebd7dc] text-xs font-semibold text-[#c81e3a] flex items-center gap-1.5 cursor-pointer hover:bg-rose-50">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload App Image</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleHeroImageFileUpload(e)}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setResetImgConfirmOpen(true)}
                  className="h-9 px-3 rounded-xl bg-white border border-[#ebd7dc] text-xs font-semibold text-[#7d5c65]"
                >
                  Reset Default
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                  App Name
                </label>
                <input
                  type="text"
                  value={draft.appName}
                  onChange={(e) => {
                    const v = e.target.value;
                    updateDraft((prev) => ({ ...prev, appName: v }));
                  }}
                  className="w-full h-10 px-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                  USDT Rate (PKR)
                </label>
                <input
                  type="number"
                  value={draft.usdtRate}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    updateDraft((prev) => ({ ...prev, usdtRate: v }));
                  }}
                  className="w-full h-10 px-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                  Signup Bonus (PKR)
                </label>
                <input
                  type="number"
                  value={draft.signupBonus}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    updateDraft((prev) => ({ ...prev, signupBonus: v }));
                  }}
                  className="w-full h-10 px-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                  Min Auto-Sell (PKR)
                </label>
                <input
                  type="number"
                  value={draft.minAutoSell}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    updateDraft((prev) => ({ ...prev, minAutoSell: v }));
                  }}
                  className="w-full h-10 px-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-sm font-mono-num"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                USDT (BEP-20) Deposit Wallet Address
              </label>
              <input
                type="text"
                value={draft.usdtDepositAddress}
                onChange={(e) => {
                  const v = e.target.value;
                  updateDraft((prev) => ({ ...prev, usdtDepositAddress: v }));
                }}
                className="w-full h-10 px-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs font-mono-num"
              />
            </div>
          </div>
        )}

        <div className="pt-3 border-t border-[#f2e4e7] flex items-center justify-between gap-3">
          <span className="text-xs text-[#7d5c65]">
            {isDirty ? 'Unsaved changes ready to publish' : 'Synced with Firebase RTDB'}
          </span>
          <button
            type="button"
            disabled={saving}
            onClick={() => setSaveAllConfirmOpen(true)}
            className="h-11 px-5 rounded-xl bg-[#c81e3a] hover:bg-[#a9162f] text-white text-sm font-semibold flex items-center gap-2 disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Changes Live'}</span>
          </button>
        </div>
      </div>

      {/* Maintenance Mode Confirmation */}
      <ActionConfirmModal
        open={maintenanceConfirmOpen}
        tone={draft.maintenanceMode ? 'primary' : 'danger'}
        badgeText="Global Maintenance"
        title={
          draft.maintenanceMode
            ? 'Turn OFF Maintenance Mode?'
            : 'Turn ON Maintenance Mode?'
        }
        subtitle={
          draft.maintenanceMode
            ? 'Disabling Maintenance restores full access for all regular users immediately.'
            : 'Enabling Maintenance blocks regular users with the Maintenance notice. Promoted Admins and Madni_Admin continue to have access.'
        }
        details={[
          {
            label: 'New State',
            value: draft.maintenanceMode ? 'LIVE (Normal Access)' : 'MAINTENANCE ON',
            accent: true,
          },
        ]}
        confirmLabel={draft.maintenanceMode ? 'Confirm Turn OFF' : 'Confirm Turn ON'}
        cancelLabel="Cancel"
        busy={togglingMaintenance}
        onConfirm={() => void executeToggleMaintenanceImmediate()}
        onCancel={() => {
          if (!togglingMaintenance) setMaintenanceConfirmOpen(false);
        }}
      />

      {/* Reset App Image Confirmation */}
      <ActionConfirmModal
        open={resetImgConfirmOpen}
        badgeText="App Brand Image"
        title="Reset App Image to default emblem?"
        subtitle="This immediately updates /app_settings/hero_image back to /brand-logo.svg."
        confirmLabel="Confirm Reset"
        cancelLabel="Cancel"
        busy={resettingImg}
        onConfirm={() => void executeResetHeroImage()}
        onCancel={() => {
          if (!resettingImg) setResetImgConfirmOpen(false);
        }}
      />

      {/* Save All Settings Confirmation */}
      <ActionConfirmModal
        open={saveAllConfirmOpen}
        tone="primary"
        badgeText="Content & Settings"
        title="Publish all settings & text changes live?"
        subtitle="Changes saved here apply immediately across all user devices."
        details={[
          { label: 'App Name', value: draft.appName },
          { label: 'USDT Rate', value: `1 USDT = ${draft.usdtRate} PKR`, mono: true },
          { label: 'Maintenance', value: draft.maintenanceMode ? 'ON' : 'OFF', accent: true },
          {
            label: 'WhatsApp Channel',
            value: (draft.whatsappChannelLink || DEFAULT_WHATSAPP_CHANNEL_URL).slice(0, 42),
            mono: true,
          },
        ]}
        confirmLabel="Confirm & Publish Live"
        cancelLabel="Cancel"
        busy={saving}
        onConfirm={() => void executeSaveAll()}
        onCancel={() => {
          if (!saving) setSaveAllConfirmOpen(false);
        }}
      />
    </div>
  );
});

const DeletedAdminTab = React.memo(function DeletedAdminTab({
  deletedItems,
  onRestore,
  onPurge,
}: {
  deletedItems: DeletedItemSummary[];
  onRestore: (kind: SoftDeletableKind, id: string) => Promise<void>;
  onPurge: (kind: SoftDeletableKind, id: string) => Promise<void>;
}) {
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 250);
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE_LIST);
  const [restoreTarget, setRestoreTarget] = useState<DeletedItemSummary | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [purgeTarget, setPurgeTarget] = useState<DeletedItemSummary | null>(null);
  const [purging, setPurging] = useState(false);

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    if (!q) return deletedItems;
    return deletedItems.filter(
      (item) =>
        item.title.toLowerCase().includes(q) || item.subtitle.toLowerCase().includes(q)
    );
  }, [deletedItems, debouncedSearch]);

  const visible = useMemo(() => filtered.slice(0, visibleLimit), [filtered, visibleLimit]);

  const restoringRef = useRef(false);
  const purgingRef = useRef(false);

  const executeRestore = async () => {
    if (!restoreTarget || restoring || restoringRef.current) return;
    restoringRef.current = true;
    setRestoring(true);
    try {
      await onRestore(restoreTarget.kind, restoreTarget.id);
      setRestoreTarget(null);
    } finally {
      restoringRef.current = false;
      setRestoring(false);
    }
  };

  const executePurge = async () => {
    if (!purgeTarget || purging || purgingRef.current) return;
    purgingRef.current = true;
    setPurging(true);
    try {
      await onPurge(purgeTarget.kind, purgeTarget.id);
      setPurgeTarget(null);
    } finally {
      purgingRef.current = false;
      setPurging(false);
    }
  };

  return (
    <div className="fintech-card rounded-3xl p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-display font-bold text-[#1f1216]">
            Deleted Items ({filtered.length})
          </h2>
          <p className="text-xs text-[#7d5c65] mt-0.5">
            Soft-deleted users, deposits, orders, auto-sell listings, and guides can be restored here at any time.
          </p>
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#8f6c75] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => {
              setSearchInput(e.target.value);
              setVisibleLimit(PAGE_SIZE_LIST);
            }}
            placeholder="Search deleted items..."
            className="h-9 pl-8 pr-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs w-full sm:w-56"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="text-xs text-[#7d5c65] py-8 text-center">No deleted items in trash.</p>
      ) : (
        <>
          <div className="divide-y divide-[#f2e4e7]">
            {visible.map((item) => (
              <DeletedRow
                key={`${item.kind}-${item.id}`}
                item={item}
                onRequestRestore={setRestoreTarget}
                onRequestPurge={setPurgeTarget}
              />
            ))}
          </div>
          {visible.length < filtered.length && (
            <div className="pt-2 flex justify-center">
              <button
                type="button"
                onClick={() => setVisibleLimit((n) => n + PAGE_SIZE_LIST)}
                className="h-9 px-4 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs font-semibold text-[#c81e3a]"
              >
                Load More ({filtered.length - visible.length} remaining)
              </button>
            </div>
          )}
        </>
      )}

      <ActionConfirmModal
        open={Boolean(restoreTarget)}
        tone="primary"
        badgeText="Restore Item"
        title="Restore / undelete this item?"
        subtitle="Restoring returns this record to its active section."
        details={useMemo(
          () =>
            restoreTarget
              ? [
                  { label: 'Item', value: restoreTarget.title },
                  { label: 'Details', value: restoreTarget.subtitle, mono: true },
                ]
              : [],
          [restoreTarget]
        )}
        confirmLabel="Confirm Restore"
        cancelLabel="Cancel"
        busy={restoring}
        onConfirm={executeRestore}
        onCancel={useCallback(() => {
          if (!restoring) setRestoreTarget(null);
        }, [restoring])}
      />

      <ActionConfirmModal
        open={Boolean(purgeTarget)}
        badgeText="Permanent Delete"
        title="Permanently purge this item?"
        subtitle="Warning: Permanent deletion removes this record from Firebase Realtime Database and cannot be undone."
        details={useMemo(
          () =>
            purgeTarget
              ? [
                  { label: 'Item', value: purgeTarget.title, accent: true },
                  { label: 'Details', value: purgeTarget.subtitle, mono: true },
                ]
              : [],
          [purgeTarget]
        )}
        confirmLabel="Yes, Permanently Purge"
        cancelLabel="Cancel"
        busy={purging}
        onConfirm={executePurge}
        onCancel={useCallback(() => {
          if (!purging) setPurgeTarget(null);
        }, [purging])}
      />
    </div>
  );
});

const UserEditsAdminTab = React.memo(function UserEditsAdminTab({
  logs,
}: {
  logs: UserEditLog[];
}) {
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 250);
  const [fieldFilter, setFieldFilter] = useState<
    'all' | 'duplicates' | 'admin' | 'profile' | 'wallet'
  >('all');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE_LIST);

  const duplicateAttemptsCount = useMemo(
    () =>
      logs.filter((l) => {
        const lower = String(l.fieldChanged || '').toLowerCase();
        return lower.includes('duplicate') || lower.includes('screenshot');
      }).length,
    [logs]
  );

  const filteredLogs = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return logs
      .filter((log) => {
        const lower = String(log.fieldChanged || '').toLowerCase();
        if (fieldFilter === 'duplicates') {
          return lower.includes('duplicate') || lower.includes('screenshot');
        }
        if (fieldFilter === 'admin') {
          return lower.includes('admin');
        }
        if (fieldFilter === 'wallet') {
          return lower.includes('wallet');
        }
        if (fieldFilter === 'profile') {
          return (
            !lower.includes('wallet') &&
            !lower.includes('admin') &&
            !lower.includes('duplicate') &&
            !lower.includes('screenshot')
          );
        }
        return true;
      })
      .filter((log) => {
        if (!q) return true;
        return (
          String(log.uid || '').toLowerCase().includes(q) ||
          String(log.userName || '').toLowerCase().includes(q) ||
          String(log.phone || '').toLowerCase().includes(q) ||
          String(log.fieldChanged || '').toLowerCase().includes(q) ||
          String(log.oldValue || '').toLowerCase().includes(q) ||
          String(log.newValue || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => toTimestampMs(b.timestamp) - toTimestampMs(a.timestamp));
  }, [logs, debouncedSearch, fieldFilter]);

  const visibleLogs = useMemo(
    () => filteredLogs.slice(0, visibleLimit),
    [filteredLogs, visibleLimit]
  );

  return (
    <div className="fintech-card rounded-3xl p-5 space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-display font-bold text-[#1f1216]">
            User Edits &amp; Anti-Fraud Activity Log ({filteredLogs.length})
          </h2>
          <p className="text-xs text-[#7d5c65]">
            Live history of duplicate screenshot blocks, profile updates, payout wallet changes, and admin role changes synced from /user_edit_logs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 text-[#8f6c75] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setVisibleLimit(PAGE_SIZE_LIST);
              }}
              placeholder="Search UID, name, phone, field..."
              className="h-9 pl-8 pr-3 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs w-full sm:w-64"
            />
          </div>

          {(
            [
              { id: 'all', label: 'All Logs' },
              {
                id: 'duplicates',
                label:
                  duplicateAttemptsCount > 0
                    ? `Anti-Fraud / Duplicates (${duplicateAttemptsCount})`
                    : 'Anti-Fraud / Duplicates',
              },
              { id: 'admin', label: 'Admin Access' },
              { id: 'profile', label: 'Name / Profile' },
              { id: 'wallet', label: 'Payout Wallets' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setFieldFilter(f.id);
                setVisibleLimit(PAGE_SIZE_LIST);
              }}
              className={`h-9 px-3 rounded-xl text-xs font-semibold border ${
                fieldFilter === f.id
                  ? 'bg-[#c81e3a] text-white border-[#c81e3a]'
                  : 'bg-[#fbf5f6] text-[#4b3138] border-[#ebd7dc]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {filteredLogs.length === 0 ? (
        <p className="text-xs text-[#7d5c65] py-8 text-center">
          No user edit logs recorded yet.
        </p>
      ) : (
        <>
          <div className="divide-y divide-[#f2e4e7]">
            {visibleLogs.map((log) => {
              const isFraudAlert =
                String(log.fieldChanged || '').toLowerCase().includes('duplicate') ||
                String(log.fieldChanged || '').toLowerCase().includes('screenshot');
              return (
                <div
                  key={log.id}
                  className={`py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                    isFraudAlert ? 'bg-rose-50/40 -mx-2 px-2 rounded-xl' : ''
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold font-mono-num text-[#1f1216]">
                        {log.uid}
                      </span>
                      <span className="text-xs font-semibold text-[#4b3138]">
                        {log.userName || 'Member'}
                      </span>
                      {isFraudAlert && (
                        <span className="px-2 py-0.5 rounded-md bg-[#c81e3a] text-white text-[10px] font-bold">
                          Security Alert
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-[11px] font-bold text-[#c81e3a]">
                        {log.fieldChanged}
                      </span>
                    </div>

                    <p className="text-xs text-[#4b3138] break-words">
                      <span className="text-[#7d5c65] line-through mr-2">
                        {log.oldValue || '—'}
                      </span>
                      <span className="text-[#1f1216] font-semibold">→ {log.newValue}</span>
                    </p>

                    <p className="text-[11px] text-[#7d5c65] font-mono-num">
                      Phone: {log.phone} · {formatTimestamp(log.timestamp)}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {visibleLogs.length < filteredLogs.length && (
            <div className="pt-2 flex justify-center">
              <button
                type="button"
                onClick={() => setVisibleLimit((n) => n + PAGE_SIZE_LIST)}
                className="h-9 px-4 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs font-semibold text-[#c81e3a]"
              >
                Load More ({filteredLogs.length - visibleLogs.length} remaining)
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
});

// ============================================================================
// Main Portal Shell
// ============================================================================

export function StandaloneAdminPortal({
  onExit,
  actorLabel = 'Madni_Admin',
  actorPhone,
  isPrimaryAdmin = true,
}: StandaloneAdminPortalProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('deposits');
  const [settings, setSettings] = useState<AppSettings>(
    () => getInitialLocalSnapshot(null).settings
  );

  const initialCacheRef = useRef<ReturnType<typeof getCachedEntitiesIncludingDeleted> | null>(
    null
  );
  if (!initialCacheRef.current) {
    initialCacheRef.current = getCachedEntitiesIncludingDeleted();
  }

  const [users, setUsers] = useState<UserProfile[]>(() => initialCacheRef.current!.users);
  const [deletedUsers, setDeletedUsers] = useState<DeletedUserRecord[]>(
    () => initialCacheRef.current!.deletedUsers || []
  );
  const [orders, setOrders] = useState<TradeOrder[]>(() => initialCacheRef.current!.orders);
  const [buyCatalogOrders, setBuyCatalogOrders] = useState<TradeOrder[]>(
    () => initialCacheRef.current!.buyCatalogOrders || []
  );
  const [autoSellOrders, setAutoSellOrders] = useState<AutoSellOrder[]>(
    () => initialCacheRef.current!.autoSellOrders
  );
  const [deposits, setDeposits] = useState<DepositRequest[]>(
    () => initialCacheRef.current!.deposits
  );
  const [tutorials, setTutorials] = useState<Tutorial[]>(
    () => initialCacheRef.current!.tutorials
  );
  const [transactions, setTransactions] = useState<BalanceRecord[]>(
    () => initialCacheRef.current!.transactions || []
  );
  const [userEditLogs, setUserEditLogs] = useState<UserEditLog[]>(
    () => initialCacheRef.current!.userEditLogs || []
  );

  const [loading, setLoading] = useState(true);
  const [dbStatus, setDbStatus] = useState<DbConfigStatus | null>(null);
  const [debugCounts, setDebugCounts] = useState<AdminDebugCounts | null>(null);
  const [presenceNowMs, setPresenceNowMs] = useState(() => Date.now());
  const [previewImg, setPreviewImg] = useState<string | null>(null);
  const [resolvedPreviewImg, setResolvedPreviewImg] = useState<string | null>(null);
  const [previewImgLoading, setPreviewImgLoading] = useState(false);
  const [previewImgError, setPreviewImgError] = useState<string | null>(null);
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);

  useEffect(() => {
    if (!previewImg) {
      setResolvedPreviewImg(null);
      setPreviewImgLoading(false);
      setPreviewImgError(null);
      return;
    }
    if (!previewImg.startsWith('__rtdb_media__:')) {
      setResolvedPreviewImg(previewImg);
      setPreviewImgLoading(false);
      setPreviewImgError(null);
      return;
    }
    let cancelled = false;
    setResolvedPreviewImg(null);
    setPreviewImgLoading(true);
    setPreviewImgError(null);
    void fetchDeferredMediaUrl(previewImg)
      .then((url) => {
        if (!cancelled) {
          setResolvedPreviewImg(url);
          setPreviewImgLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setPreviewImgError(
            err instanceof Error ? err.message : 'Failed to load payment screenshot.'
          );
          setPreviewImgLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [previewImg]);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback(
    (message: string, tone: 'success' | 'error' | 'info' = 'success') => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({ id: Date.now(), message, tone });
      toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
    },
    []
  );

  // Sync Admin UI from already-updated memoryCache after mutations (zero duplicate RTDB fetches)
  const syncFromLocalCache = useCallback(() => {
    const data = getCachedEntitiesIncludingDeleted();
    setUsers(data.users);
    setDeletedUsers(data.deletedUsers || []);
    setOrders(data.orders);
    setBuyCatalogOrders(data.buyCatalogOrders || []);
    setAutoSellOrders(data.autoSellOrders);
    setDeposits(data.deposits);
    setTutorials(data.tutorials);
    setTransactions(data.transactions || []);
    setUserEditLogs(data.userEditLogs || []);
    setPresenceNowMs(Date.now());
  }, []);

  const loadAllFromRtdb = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      if (!quiet) {
        await sweepExpiredClaimedOrders().catch(() => 0);
      } else {
        const snap = getCachedEntitiesIncludingDeleted();
        const now = Date.now();
        const hasExpired =
          snap.orders.some((o) => {
            if (o.deleted || o.status !== 'claimed') return false;
            const exp = getClaimExpiresAtMs(o);
            return exp > 0 && now > exp;
          }) ||
          snap.deposits.some((d) => {
            if (d.deleted || d.status !== 'pending' || hasValidDepositProof(d)) return false;
            const exp = getClaimExpiresAtMs(d);
            return exp > 0 && now > exp;
          });
        if (hasExpired) {
          await sweepExpiredClaimedOrders().catch(() => 0);
        }
      }
      const data = await fetchAllEntitiesIncludingDeleted({ quiet });
      setUsers(data.users);
      setDeletedUsers(data.deletedUsers || []);
      setOrders(data.orders);
      setBuyCatalogOrders(data.buyCatalogOrders || []);
      setAutoSellOrders(data.autoSellOrders);
      setDeposits(data.deposits);
      setTutorials(data.tutorials);
      setTransactions(data.transactions || []);
      setUserEditLogs(data.userEditLogs || []);
      setPresenceNowMs(Date.now());
      if (!quiet) {
        void fetchAdminDebugCounts().then((counts) => {
          if (counts) setDebugCounts(counts);
        });
      }
    } catch (err) {
      if (!quiet) {
        void fetchAdminDebugCounts().then((counts) => {
          if (counts) setDebugCounts(counts);
        });
        notify(
          err instanceof Error
            ? err.message
            : 'Unable to connect to Firebase Realtime Database.',
          'error'
        );
      }
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    setAdminPortalActive(true);
    const unsub = subscribeSettings(setSettings);
    const unsubActor =
      !isPrimaryAdmin && actorPhone
        ? subscribeSingleUser(actorPhone, (liveActor) => {
            if (!isPromotedAdmin(liveActor)) {
              onExit();
            }
          })
        : () => {};
    void fetchDbConfigStatus().then((status) => {
      if (status) setDbStatus(status);
    });
    void fetchAdminDebugCounts().then((counts) => {
      if (counts) setDebugCounts(counts);
    });
    void loadAllFromRtdb(false);
    // Removed 30s full-database setInterval polling to minimize bandwidth/origin transfer.
    // Admin updates immediately via local cache sync after mutations and manual Refresh.
    const presenceTimer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      setPresenceNowMs(Date.now());
    }, 30_000);
    return () => {
      setAdminPortalActive(false);
      unsub();
      unsubActor();
      window.clearInterval(presenceTimer);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, [actorPhone, isPrimaryAdmin, loadAllFromRtdb, onExit]);

  const handleSoftDelete = useCallback(
    async (kind: SoftDeletableKind, id: string) => {
      try {
        await softDeleteEntity(kind, id);
        syncFromLocalCache();
        notify('Moved to Deleted section (can be restored anytime).', 'info');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Delete failed.', 'error');
      }
    },
    [syncFromLocalCache, notify]
  );

  const handleRestore = useCallback(
    async (kind: SoftDeletableKind, id: string) => {
      try {
        await restoreEntity(kind, id);
        syncFromLocalCache();
        notify('Item restored successfully!');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Restore failed.', 'error');
      }
    },
    [syncFromLocalCache, notify]
  );

  const handlePurge = useCallback(
    async (kind: SoftDeletableKind, id: string) => {
      try {
        await permanentlyDeleteEntity(kind, id);
        syncFromLocalCache();
        notify('Permanently deleted.', 'info');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Purge failed.', 'error');
      }
    },
    [syncFromLocalCache, notify]
  );

  const pendingDepositsCount = useMemo(() => {
    const { items } = buildMergedDepositRequests(deposits, orders);
    return items.filter(
      (d) =>
        String(d.status || '').trim().toLowerCase() === 'pending' &&
        hasSubmittedPaymentForAdmin(d)
    ).length;
  }, [deposits, orders]);

  const activeUsersCount = useMemo(
    () => users.filter((u) => !u.deleted).length,
    [users]
  );

  const liveOnlineUsersCount = useMemo(() => {
    let count = 0;
    for (const u of users) {
      if (u.deleted) continue;
      if (isUserPresenceOnline(u, presenceNowMs).online) {
        count += 1;
      }
    }
    return count;
  }, [users, presenceNowMs]);

  const pendingAutoSellCount = useMemo(
    () =>
      deduplicateOrdersByNumber(autoSellOrders).filter((o) => {
        if (o.deleted || o.completedAt) return false;
        const st = String(o.status || '').trim().toLowerCase();
        return (
          st !== 'success' &&
          st !== 'completed' &&
          st !== 'paid' &&
          st !== 'approved' &&
          st !== 'cancelled' &&
          st !== 'canceled' &&
          st !== 'rejected'
        );
      }).length,
    [autoSellOrders]
  );

  const combinedBuyCatalogOrders = useMemo(() => {
    const extraAdminCatalog = orders.filter(
      (o) => !o.deleted && o.isAdminCatalog === true && !o.isAutoSell && o.type === 'buy'
    );
    return deduplicateOrdersByNumber([...buyCatalogOrders, ...extraAdminCatalog]);
  }, [buyCatalogOrders, orders]);

  const activeCatalogCount = useMemo(
    () => combinedBuyCatalogOrders.filter((o) => !o.deleted && o.active !== false).length,
    [combinedBuyCatalogOrders]
  );

  const deletedItems = useMemo<DeletedItemSummary[]>(() => {
    const list: DeletedItemSummary[] = [];
    const seenDeletedPhones = new Set<string>();

    for (const u of users) {
      if (!u.deleted) continue;
      const pKey = sanitizePhoneKey(u.phone);
      const norm = normalizeMobileNumber(u.phone);
      if (pKey) seenDeletedPhones.add(pKey);
      if (norm) seenDeletedPhones.add(norm);
      if (u.rtdbKey) seenDeletedPhones.add(u.rtdbKey);
      list.push({
        kind: 'user',
        id: u.rtdbKey || u.phone,
        title: `User ${u.uid || 'Member'} (${u.phone})`,
        subtitle: `Balance: ${Number(u.balance || 0).toLocaleString()} PKR`,
        deletedAt: u.deletedAt,
      });
    }
    for (const du of deletedUsers) {
      if (du.permanent) continue;
      const pKey = sanitizePhoneKey(du.phone || du.id);
      const norm = normalizeMobileNumber(du.phone || du.id);
      if (
        (du.id && seenDeletedPhones.has(du.id)) ||
        (pKey && seenDeletedPhones.has(pKey)) ||
        (norm && seenDeletedPhones.has(norm))
      ) {
        continue;
      }
      if (du.id) seenDeletedPhones.add(du.id);
      if (pKey) seenDeletedPhones.add(pKey);
      if (norm) seenDeletedPhones.add(norm);
      list.push({
        kind: 'user',
        id: du.id || du.phone,
        title: du.uid ? `User ${du.uid} (${du.phone})` : `Deleted User (${du.phone || du.id})`,
        subtitle: `Archived in /${du.sourceCollection || 'deleted_users'}`,
        deletedAt: du.deletedAt,
      });
    }
    for (const d of deposits) {
      if (!d.deleted) continue;
      list.push({
        kind: 'deposit',
        id: d.id,
        title: `Deposit ${d.amountPkr.toLocaleString()} PKR (${d.mode})`,
        subtitle: `${d.userUid} · TxID: ${d.tid}`,
        deletedAt: d.deletedAt,
      });
    }
    for (const a of autoSellOrders) {
      if (!a.deleted) continue;
      list.push({
        kind: 'auto_sell',
        id: a.id,
        title: `Auto-Sell ${a.amountPkr.toLocaleString()} PKR`,
        subtitle: `${a.sellerUid} · ${a.walletTag}`,
        deletedAt: a.deletedAt,
      });
    }
    for (const o of orders) {
      if (!o.deleted) continue;
      list.push({
        kind: 'order',
        id: o.id,
        title: `Order ${o.amount.toLocaleString()} ${o.currency}`,
        subtitle: `${o.walletTag} · ${o.status}`,
        deletedAt: o.deletedAt,
      });
    }
    for (const t of tutorials) {
      if (!t.deleted) continue;
      list.push({
        kind: 'tutorial',
        id: t.id,
        title: `Tutorial: ${t.title}`,
        subtitle: t.category,
        deletedAt: t.deletedAt,
      });
    }

    return list.sort((a, b) => toTimestampMs(b.deletedAt) - toTimestampMs(a.deletedAt));
  }, [users, deletedUsers, deposits, autoSellOrders, orders, tutorials]);

  const balanceReadyCount = useMemo(
    () =>
      users.filter(
        (u) => !u.deleted && Number(u.balance || 0) >= ADMIN_MIN_CUSTOM_SELL_PKR
      ).length,
    [users]
  );

  const activePendingOrdersCount = useMemo(() => {
    const depById = new Map<string, DepositRequest>();
    for (const d of deposits) {
      if (d.deleted) continue;
      depById.set(d.id, d);
      if (d.orderId && !depById.has(d.orderId)) depById.set(d.orderId, d);
    }
    const clean = getOrderedActiveTradeOrders(orders, deposits);
    const representedOrderIds = new Set<string>();
    const representedDepositIds = new Set<string>();
    const representedNumbers = new Set<string>();
    let count = 0;
    for (const o of clean) {
      representedOrderIds.add(o.id);
      if (o.depositId) representedDepositIds.add(o.depositId);
      if (o.orderNumber) representedNumbers.add(o.orderNumber.trim().toUpperCase());
      const linked = (o.depositId ? depById.get(o.depositId) : undefined) || depById.get(o.id);
      if (getEffectiveOrderStage(o, linked) === 'pending') {
        count += 1;
      }
    }
    for (const d of deduplicateActiveDeposits(deposits)) {
      if (d.deleted || d.requestType === 'sell') continue;
      if (String(d.status || '').trim().toLowerCase() !== 'pending') continue;
      const ordNum = d.orderNumber ? d.orderNumber.trim().toUpperCase() : '';
      const alreadyInOrders =
        representedDepositIds.has(d.id) ||
        (d.orderId && representedOrderIds.has(d.orderId)) ||
        representedOrderIds.has(d.id) ||
        (ordNum && representedNumbers.has(ordNum));
      if (!alreadyInOrders) count += 1;
    }
    return count;
  }, [deposits, orders]);

  const tabItems = useMemo(
    () =>
      [
        {
          id: 'deposits' as const,
          label: `Deposits & Buy Requests (${pendingDepositsCount} Pending)`,
          icon: <ShoppingBag className="w-4 h-4" />,
        },
        {
          id: 'orders' as const,
          label: `Orders (${activePendingOrdersCount} Pending)`,
          icon: <ClipboardList className="w-4 h-4" />,
        },
        {
          id: 'autosell' as const,
          label: `Pending Withdraw / Selling (${pendingAutoSellCount})`,
          icon: <Repeat className="w-4 h-4" />,
        },
        {
          id: 'sellschedule' as const,
          label: `Collection & Sell Schedule (${balanceReadyCount} Ready)`,
          icon: <Clock className="w-4 h-4" />,
        },
        {
          id: 'buyorders' as const,
          label: `Buy Orders Manager (${activeCatalogCount})`,
          icon: <ListPlus className="w-4 h-4" />,
        },
        {
          id: 'users' as const,
          label: `Users (A–Z) (${activeUsersCount})`,
          icon: <Users className="w-4 h-4" />,
        },
        {
          id: 'invites' as const,
          label: 'User Invites (Level 1–3)',
          icon: <UserPlus className="w-4 h-4" />,
        },
        {
          id: 'useredits' as const,
          label: `User Edits (${userEditLogs.length})`,
          icon: <History className="w-4 h-4" />,
        },
        {
          id: 'buyaccounts' as const,
          label: 'Buy Payment Accounts',
          icon: <CreditCard className="w-4 h-4" />,
        },
        {
          id: 'settings' as const,
          label: 'Content & Settings',
          icon: <FolderOpen className="w-4 h-4" />,
        },
        {
          id: 'deleted' as const,
          label: `Deleted (${deletedItems.length})`,
          icon: <Trash2 className="w-4 h-4" />,
        },
      ],
    [
      pendingDepositsCount,
      activePendingOrdersCount,
      pendingAutoSellCount,
      balanceReadyCount,
      activeCatalogCount,
      activeUsersCount,
      userEditLogs.length,
      deletedItems.length,
    ]
  );

  return (
    <div className="min-h-screen bg-[#fbf5f6] pb-12">
      <Toast toast={toast} onDismiss={() => setToast(null)} />

      {/* Admin Top Header */}
      <header className="bg-[#1f1216] text-white border-b border-[#3a2229]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 min-h-16 py-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo src={settings.heroImage} sizeClass="w-10 h-10" alt={settings.appName} />
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-display font-bold truncate">
                {settings.appName} — Admin Console
              </h1>
              <p className="text-[11px] text-rose-200 font-mono-num">
                {actorLabel} · {settings.maintenanceMode ? 'MAINTENANCE ON' : 'ONLINE'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div
              className="h-9 px-3 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 text-xs font-semibold font-mono-num flex items-center gap-2 shrink-0"
              title="Live active users currently online right now"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
              <span>Online Users: {liveOnlineUsersCount.toLocaleString()}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadAllFromRtdb()}
              className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => setExitConfirmOpen(true)}
              className="h-9 px-3 rounded-xl bg-[#c81e3a] hover:bg-[#a9162f] text-xs font-semibold flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Exit Admin</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        {((dbStatus && !dbStatus.configured) ||
          (debugCounts && (!debugCounts.ok || Boolean(debugCounts.error)))) && (
          <div
            role="status"
            className="rounded-2xl p-4 flex items-start gap-3 border bg-rose-50 border-rose-300 text-[#9f122a]"
          >
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-[#c81e3a]" />
            <div className="space-y-1 min-w-0">
              <p className="text-sm font-bold break-words">
                Firebase Realtime Database Error
                {debugCounts?.httpStatus ? ` · HTTP ${debugCounts.httpStatus}` : ''}
                {debugCounts?.firebaseCode ? ` · ${debugCounts.firebaseCode}` : ''}
              </p>
              <p className="text-xs leading-relaxed break-words font-mono-num">
                {debugCounts?.error ||
                  dbStatus?.issue ||
                  `Unable to reach ${debugCounts?.databaseUrl || dbStatus?.databaseUrl || 'Firebase Realtime Database'}.`}
              </p>
            </div>
          </div>
        )}

        {/* Admin Navigation Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {tabItems.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`h-10 px-4 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap border ${
                activeTab === t.id
                  ? 'bg-[#c81e3a] text-white border-[#c81e3a]'
                  : 'bg-white text-[#1f1216] border-[#f2e4e7] hover:bg-[#fbf5f6]'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {/* Active-Tab Only Lazy Mounting */}
        {activeTab === 'deposits' && (
          <DepositsOrdersTab
            deposits={deposits}
            orders={orders}
            onSyncLocal={syncFromLocalCache}
            onNotify={notify}
            onPreviewImg={setPreviewImg}
          />
        )}

        {activeTab === 'orders' && (
          <OrdersAdminTab
            orders={orders}
            deposits={deposits}
            users={users}
            settings={settings}
            onSyncLocal={syncFromLocalCache}
            onNotify={notify}
            onPreviewImg={setPreviewImg}
          />
        )}

        {(activeTab === 'autosell' || activeTab === 'sellschedule') && (
          <AutoSellAdminTab
            section={activeTab === 'sellschedule' ? 'live_schedule' : 'pending_queue'}
            users={users}
            deposits={deposits}
            transactions={transactions}
            autoSellOrders={autoSellOrders}
            settings={settings}
            onSwitchTab={setActiveTab}
            onSyncLocal={syncFromLocalCache}
            onNotify={notify}
            onPreviewImg={setPreviewImg}
          />
        )}

        {activeTab === 'buyorders' && (
          <BuyOrdersManagerTab
            buyCatalogOrders={combinedBuyCatalogOrders}
            settings={settings}
            onSyncLocal={syncFromLocalCache}
            onNotify={notify}
          />
        )}

        {activeTab === 'users' && (
          <UsersAdminTab
            users={users}
            deposits={deposits}
            transactions={transactions}
            autoSellOrders={autoSellOrders}
            settings={settings}
            actorLabel={actorLabel}
            actorPhone={actorPhone}
            onSyncLocal={syncFromLocalCache}
            onNotify={notify}
            onSoftDelete={handleSoftDelete}
          />
        )}

        {activeTab === 'invites' && (
          <UserInvitesAdminTab
            users={users}
            transactions={transactions}
            settings={settings}
          />
        )}

        {activeTab === 'useredits' && <UserEditsAdminTab logs={userEditLogs} />}

        {activeTab === 'buyaccounts' && (
          <BuyPaymentAccountsTab settings={settings} onNotify={notify} />
        )}

        {activeTab === 'settings' && (
          <SettingsContentAdminTab settings={settings} onNotify={notify} />
        )}

        {activeTab === 'deleted' && (
          <DeletedAdminTab
            deletedItems={deletedItems}
            onRestore={handleRestore}
            onPurge={handlePurge}
          />
        )}
      </main>

      {/* Deferred Screenshot Preview Modal (Heavy Base64 Image Only Mounted When Opened) */}
      {previewImg && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setPreviewImg(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-lg w-full p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#1f1216]">Payment Screenshot</h3>
              <button
                type="button"
                onClick={() => setPreviewImg(null)}
                className="p-1.5 rounded-lg hover:bg-[#fbf5f6]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {previewImgLoading ? (
              <div className="py-16 text-center text-xs font-medium text-[#6f5860]">
                Loading payment screenshot from Firebase RTDB...
              </div>
            ) : previewImgError ? (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-6 text-center text-xs font-semibold text-rose-700 break-words">
                {previewImgError}
              </div>
            ) : resolvedPreviewImg ? (
              <img
                src={resolvedPreviewImg}
                alt="Deposit payment proof"
                className="w-full max-h-[70vh] object-contain rounded-2xl border border-[#f2e4e7]"
              />
            ) : null}
          </div>
        </div>
      )}

      <ActionConfirmModal
        open={exitConfirmOpen}
        badgeText="Admin Session"
        title="Exit Admin Console?"
        subtitle="Any unsaved edits on the current tab will be discarded."
        details={[{ label: 'Signed In As', value: actorLabel, mono: true }]}
        confirmLabel="Yes, Exit Admin"
        cancelLabel="Stay in Console"
        onConfirm={() => {
          setExitConfirmOpen(false);
          onExit();
        }}
        onCancel={() => setExitConfirmOpen(false)}
      />
    </div>
  );
}
