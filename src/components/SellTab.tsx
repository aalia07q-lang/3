import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Wallet,
  Plus,
  Power,
  Search,
  CheckCircle2,
  Clock,
  Lock,
  Eye,
  X,
  Inbox,
  Edit3,
} from 'lucide-react';
import {
  MAX_PAYOUT_WALLETS,
  type AppSettings,
  type AutoSellOrder,
  type DepositRequest,
  type PayoutWallet,
  type PkrWalletInfo,
  type SellItem,
  type TradeOrder,
  type UserProfile,
} from '../types';
import {
  addUserPayoutWallet,
  confirmIncomingCollectionPaid,
  formatTimestamp,
  getTodayDateKey,
  getUserPayoutWallets,
  hasCompletedFirstDeposit,
  sanitizePhoneKey,
  toggleUserPayoutWalletOnline,
  toTimestampMs,
  updateUserPayoutWalletDetails,
  USER_START_SELLING_THRESHOLD_PKR,
} from '../lib/database';
import { ActionConfirmModal } from './ActionConfirmModal';

interface SellTabProps {
  user: UserProfile;
  settings: AppSettings;
  orders: TradeOrder[];
  autoSellOrders: AutoSellOrder[];
  sellItems?: SellItem[];
  deposits?: DepositRequest[];
  hasPendingOrderLock: boolean;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const BASE_WALLET_TYPES: string[] = [
  'JazzCash',
  'Easypaisa',
  'SadaPay',
  'NayaPay',
  'Meezan Bank',
  'Bank Transfer',
];

const STANDARD_REQUIRED_NUMBER_SET = new Set([
  'jazzcash',
  'easypaisa',
  'upaisa',
  'sadapay',
  'nayapay',
]);

function isOptionalAccountWallet(typeName: string): boolean {
  return !STANDARD_REQUIRED_NUMBER_SET.has(String(typeName || '').trim().toLowerCase());
}

type CollectionFilter = 'collect' | 'pay' | 'today';

interface CollectionRecordRow {
  id: string;
  amountPkr: number;
  walletTag: string;
  bankName?: string;
  accountNumber: string;
  status: string;
  cancelReason?: string;
  txId?: string;
  proofUrl?: string;
  createdAt: string;
}

const SELL_RECORDS_PAGE_SIZE = 20;

const CollectionRecordItem = React.memo(function CollectionRecordItem({
  rec,
  onPreviewProof,
  onConfirmPaid,
}: {
  rec: CollectionRecordRow;
  onPreviewProof: (url: string) => void;
  onConfirmPaid: (rec: CollectionRecordRow) => void;
}) {
  const isSuccess = rec.status === 'Success' || rec.status === 'completed';
  const isCancelled = rec.status === 'cancelled';
  const label = isSuccess ? 'Success' : isCancelled ? 'Cancelled' : 'Processing';

  return (
    <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
      <div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-bold font-mono-num text-[#1f1216]">
            {rec.amountPkr.toLocaleString()} PKR
          </span>
          <span className="text-xs text-[#7d5c65]">
            · {rec.bankName || rec.walletTag} ({rec.accountNumber})
          </span>
        </div>
        <p className="text-[11px] text-[#7d5c65] font-mono-num">
          {formatTimestamp(rec.createdAt)}
          {rec.txId ? ` · TxID: ${rec.txId}` : ''}
        </p>
        {rec.cancelReason && (
          <p className="text-[11px] font-semibold text-[#c81e3a] mt-0.5">
            Reason: {rec.cancelReason}
          </p>
        )}
      </div>

      <div className="flex items-center gap-2">
        {rec.proofUrl && (
          <button
            type="button"
            onClick={() => onPreviewProof(rec.proofUrl!)}
            className="h-8 px-2.5 rounded-lg bg-[#fbf5f6] border border-[#ebd7dc] text-xs font-semibold flex items-center gap-1"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Proof</span>
          </button>
        )}

        <span
          className={`text-xs font-semibold flex items-center gap-1 ${
            isSuccess
              ? 'text-emerald-700'
              : isCancelled
              ? 'text-[#c81e3a]'
              : 'text-amber-700'
          }`}
        >
          {isSuccess ? (
            <CheckCircle2 className="w-3.5 h-3.5" />
          ) : (
            <Clock className="w-3.5 h-3.5" />
          )}
          <span>{label}</span>
        </span>

        {rec.status === 'paid' && (
          <button
            type="button"
            onClick={() => onConfirmPaid(rec)}
            className="h-8 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
          >
            Confirm Received
          </button>
        )}
      </div>
    </div>
  );
});

export const SellTab = React.memo(function SellTab({
  user,
  settings,
  orders,
  autoSellOrders,
  deposits = [],
  onNotify,
}: SellTabProps) {
  const [addWalletOpen, setAddWalletOpen] = useState(false);
  const [walletType, setWalletType] = useState<PkrWalletInfo['walletType']>('JazzCash');
  const [accountTitle, setAccountTitle] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [bankName, setBankName] = useState('');
  const [savingWallet, setSavingWallet] = useState(false);
  const [walletBindConfirmOpen, setWalletBindConfirmOpen] = useState(false);

  const walletChannelOptions = useMemo(() => {
    const seen = new Set(BASE_WALLET_TYPES.map((w) => w.toLowerCase()));
    const dynamic = [...BASE_WALLET_TYPES];
    const accounts = settings.buyPaymentAccounts || {};
    for (const cfg of Object.values(accounts)) {
      if (!cfg) continue;
      const label = (cfg.bankName || cfg.method || '').trim();
      if (!label || seen.has(label.toLowerCase())) continue;
      seen.add(label.toLowerCase());
      dynamic.push(label);
    }
    dynamic.push('Custom Wallet / Bank');
    return dynamic;
  }, [settings.buyPaymentAccounts]);

  const [editingWallet, setEditingWallet] = useState<PayoutWallet | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editNumber, setEditNumber] = useState('');
  const [editBankName, setEditBankName] = useState('');
  const [editConfirmOpen, setEditConfirmOpen] = useState(false);
  const [updatingWallet, setUpdatingWallet] = useState(false);

  const [toggleTarget, setToggleTarget] = useState<PayoutWallet | null>(null);
  const [togglingWallet, setTogglingWallet] = useState(false);
  const [confirmPaidTarget, setConfirmPaidTarget] = useState<CollectionRecordRow | null>(null);
  const [confirmingPaid, setConfirmingPaid] = useState(false);

  const [collectionFilter, setCollectionFilter] = useState<CollectionFilter>('collect');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [recordsLimit, setRecordsLimit] = useState(SELL_RECORDS_PAGE_SIZE);
  const [previewProof, setPreviewProof] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(searchQuery), 200);
    return () => window.clearTimeout(t);
  }, [searchQuery]);

  useEffect(() => {
    setRecordsLimit(SELL_RECORDS_PAGE_SIZE);
  }, [collectionFilter, debouncedSearch]);

  const texts = settings.contentFolders?.buySellTexts;
  const userKey = useMemo(() => sanitizePhoneKey(user.phone), [user.phone]);

  const wallets = useMemo(() => getUserPayoutWallets(user), [user]);
  const connectedCount = wallets.length;
  const availableBalance = Number(user.balance ?? user.availableBalance ?? 0);
  const meetsMinCollectionBalance = availableBalance > USER_START_SELLING_THRESHOLD_PKR;
  const hasPostMaintCycle = Boolean(
    settings.maintenanceCycleId || settings.lastMaintenanceAt
  );
  const hasFirstDeposit = useMemo(
    () => hasCompletedFirstDeposit(user, deposits, settings),
    [user, deposits, settings]
  );
  const canStartCollection = hasFirstDeposit && meetsMinCollectionBalance;
  const onlineCount = useMemo(
    () =>
      canStartCollection
        ? wallets.filter((w) => w.isOnline).length
        : 0,
    [canStartCollection, wallets]
  );
  const primaryWallet = useMemo(
    () =>
      wallets.find((w) => w.isOnline) ||
      wallets.find((w) => Boolean(w.accountNumber && w.accountNumber.trim())) ||
      wallets[0] ||
      null,
    [wallets]
  );

  // Merge collection records from live orders & auto-sell orders belonging to this seller
  const allCollectionRecords = useMemo<CollectionRecordRow[]>(() => {
    const map = new Map<string, CollectionRecordRow>();

    for (const o of autoSellOrders) {
      if (o.deleted || sanitizePhoneKey(o.sellerPhone) !== userKey) continue;
      map.set(o.id, {
        id: o.id,
        amountPkr: Number(o.amountPkr || 0),
        walletTag: o.walletTag || 'PKR Wallet',
        bankName: o.bankName,
        accountNumber: o.accountNumber || '',
        status: o.status,
        cancelReason: o.cancelReason,
        txId: o.paymentTxId,
        proofUrl: o.paymentProofUrl,
        createdAt: o.createdAt,
      });
    }

    for (const o of orders) {
      if (o.deleted || o.currency !== 'PKR') continue;
      if (sanitizePhoneKey(o.sellerPhone || '') !== userKey) continue;
      if (!map.has(o.id)) {
        map.set(o.id, {
          id: o.id,
          amountPkr: Number(o.amount || 0),
          walletTag: o.walletTag || 'PKR Wallet',
          bankName: o.bankName,
          accountNumber: o.accountNumber || '',
          status: o.status,
          cancelReason: o.cancelReason,
          txId: o.paymentTxId,
          proofUrl: o.paymentProofUrl,
          createdAt: o.createdAt,
        });
      }
    }

    return Array.from(map.values()).sort(
      (a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt)
    );
  }, [autoSellOrders, orders, userKey]);

  const todayKey = getTodayDateKey();

  const todayTotalPkr = useMemo(() => {
    let sum = 0;
    for (const r of allCollectionRecords) {
      const ms = toTimestampMs(r.createdAt);
      if (!ms) continue;
      const dt = new Date(ms);
      const rk = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
        dt.getDate()
      ).padStart(2, '0')}`;
      if (rk === todayKey && r.status !== 'cancelled') {
        sum += r.amountPkr;
      }
    }
    return sum;
  }, [allCollectionRecords, todayKey]);

  const filteredRecords = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return allCollectionRecords.filter((rec) => {
      if (collectionFilter === 'pay') {
        if (
          rec.status !== 'paid' &&
          rec.status !== 'completed' &&
          rec.status !== 'Success'
        ) {
          return false;
        }
      } else if (collectionFilter === 'today') {
        const ms = toTimestampMs(rec.createdAt);
        if (!ms) return false;
        const dt = new Date(ms);
        const rk = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
          dt.getDate()
        ).padStart(2, '0')}`;
        if (rk !== todayKey) return false;
      }

      if (!q) return true;
      return (
        rec.walletTag.toLowerCase().includes(q) ||
        rec.accountNumber.toLowerCase().includes(q) ||
        String(rec.amountPkr).includes(q) ||
        (rec.txId || '').toLowerCase().includes(q) ||
        rec.status.toLowerCase().includes(q)
      );
    });
  }, [allCollectionRecords, collectionFilter, debouncedSearch, todayKey]);

  const visibleRecords = useMemo(
    () => filteredRecords.slice(0, recordsLimit),
    [filteredRecords, recordsLimit]
  );

  const handleAddWallet = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (wallets.length >= MAX_PAYOUT_WALLETS) {
        onNotify(`Maximum ${MAX_PAYOUT_WALLETS} payout wallets can be linked per ID.`, 'error');
        return;
      }
      const needsCustomName =
        walletType === 'Bank Transfer' || walletType === 'Custom Wallet / Bank';
      if (needsCustomName && !bankName.trim()) {
        onNotify(
          'Please enter the exact Wallet / Bank Name (e.g. Zindigi, Meezan Bank, HBL, UBL).',
          'error'
        );
        return;
      }
      const effectiveType =
        walletType === 'Custom Wallet / Bank' ? bankName.trim() : walletType;
      const canDeferNumber = isOptionalAccountWallet(effectiveType);
      if (!accountTitle.trim() || (!canDeferNumber && !accountNumber.trim())) {
        onNotify(
          canDeferNumber
            ? `Enter Account Holder Name for ${
                bankName.trim() || effectiveType
              } (account number can be added or updated later).`
            : 'Enter Account Title and Account Number.',
          'error'
        );
        return;
      }
      setWalletBindConfirmOpen(true);
    },
    [accountNumber, accountTitle, bankName, onNotify, walletType, wallets.length]
  );

  const executeAddWallet = useCallback(async () => {
    if (savingWallet) return;
    setSavingWallet(true);
    const resolvedType =
      walletType === 'Custom Wallet / Bank' ? bankName.trim() : walletType;
    const resolvedBankName =
      walletType === 'Bank Transfer' || walletType === 'Custom Wallet / Bank'
        ? bankName.trim()
        : walletType;
    try {
      await addUserPayoutWallet(user.phone, {
        walletType: resolvedType,
        accountTitle: accountTitle.trim(),
        accountNumber: accountNumber.trim(),
        bankName: resolvedBankName,
      });
      setWalletBindConfirmOpen(false);
      setAccountTitle('');
      setAccountNumber('');
      setBankName('');
      setAddWalletOpen(false);
      onNotify(
        isOptionalAccountWallet(resolvedType) && !accountNumber.trim()
          ? `${resolvedBankName} linked! You can fill or update its account number anytime.`
          : 'Payout wallet connected & locked to your ID!'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to add wallet.', 'error');
    } finally {
      setSavingWallet(false);
    }
  }, [accountNumber, accountTitle, bankName, onNotify, savingWallet, user.phone, walletType]);

  const handleOpenEditWallet = useCallback((w: PayoutWallet) => {
    setEditingWallet(w);
    setEditTitle(w.accountTitle || '');
    setEditNumber(w.accountNumber || '');
    setEditBankName(w.bankName || w.walletType);
    setEditConfirmOpen(false);
  }, []);

  const handleRequestEditWalletSave = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (!editingWallet) return;
      if (!editTitle.trim()) {
        onNotify('Enter Account Holder Name.', 'error');
        return;
      }
      if (!isOptionalAccountWallet(editingWallet.walletType) && !editNumber.trim()) {
        onNotify('Enter Account / IBAN Number.', 'error');
        return;
      }
      setEditConfirmOpen(true);
    },
    [editNumber, editTitle, editingWallet, onNotify]
  );

  const executeUpdateWallet = useCallback(async () => {
    if (!editingWallet || updatingWallet) return;
    setUpdatingWallet(true);
    try {
      await updateUserPayoutWalletDetails(user.phone, editingWallet.id, {
        accountTitle: editTitle.trim(),
        accountNumber: editNumber.trim(),
        bankName: editBankName.trim() || editingWallet.walletType,
      });
      setEditConfirmOpen(false);
      setEditingWallet(null);
      onNotify('Payout wallet account details updated.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update account details.', 'error');
    } finally {
      setUpdatingWallet(false);
    }
  }, [editBankName, editNumber, editTitle, editingWallet, onNotify, updatingWallet, user.phone]);

  const handleConfirmToggleOnline = useCallback(async () => {
    if (!toggleTarget || togglingWallet) return;
    const nextOnline = !toggleTarget.isOnline;
    if (nextOnline && !toggleTarget.accountNumber.trim()) {
      setToggleTarget(null);
      onNotify(
        `Add your ${toggleTarget.bankName || toggleTarget.walletType} account number using "Update Account" before starting collection.`,
        'error'
      );
      return;
    }
    if (nextOnline && !hasFirstDeposit) {
      setToggleTarget(null);
      onNotify(
        hasPostMaintCycle
          ? 'Complete your first verified deposit (Success) after maintenance before you can Start Selling / Collection.'
          : 'Complete your first deposit (Success) before you can Start Selling / Collection.',
        'error'
      );
      return;
    }
    if (nextOnline && Number(user.balance ?? user.availableBalance ?? 0) <= USER_START_SELLING_THRESHOLD_PKR) {
      setToggleTarget(null);
      onNotify(
        `Available wallet balance above ${USER_START_SELLING_THRESHOLD_PKR.toLocaleString()} PKR is required for user withdrawal / selling.`,
        'error'
      );
      return;
    }
    setTogglingWallet(true);
    try {
      await toggleUserPayoutWalletOnline(user.phone, toggleTarget.id, nextOnline);
      setToggleTarget(null);
      onNotify(
        nextOnline
          ? `${toggleTarget.bankName || toggleTarget.walletType} is now Online for PKR collections.`
          : `${toggleTarget.bankName || toggleTarget.walletType} switched Offline.`,
        'info'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update wallet status.', 'error');
    } finally {
      setTogglingWallet(false);
    }
  }, [hasFirstDeposit, hasPostMaintCycle, onNotify, toggleTarget, togglingWallet, user.availableBalance, user.balance, user.phone]);

  const executeConfirmReceived = useCallback(async () => {
    if (!confirmPaidTarget || confirmingPaid) return;
    setConfirmingPaid(true);
    try {
      await confirmIncomingCollectionPaid(confirmPaidTarget.id, user.phone);
      setConfirmPaidTarget(null);
      onNotify('Collection confirmed as completed.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Confirmation failed.', 'error');
    } finally {
      setConfirmingPaid(false);
    }
  }, [confirmPaidTarget, confirmingPaid, onNotify, user.phone]);

  const toggleDetails = useMemo(
    () =>
      toggleTarget
        ? [
            {
              label: 'Wallet',
              value: `${toggleTarget.bankName || toggleTarget.walletType}`,
            },
            {
              label: 'Account',
              value: toggleTarget.accountNumber,
              mono: true,
            },
            {
              label: 'New Status',
              value: toggleTarget.isOnline ? 'Offline' : 'Online',
              accent: true,
            },
          ]
        : [],
    [toggleTarget]
  );

  const walletBindDetails = useMemo(
    () => [
      {
        label: 'Channel / Bank',
        value:
          walletType === 'Bank Transfer'
            ? `${bankName.trim()} (Bank Transfer)`
            : walletType === 'Custom Wallet / Bank'
            ? bankName.trim()
            : walletType,
      },
      { label: 'Account Title', value: accountTitle.trim() },
      {
        label: 'Account / IBAN',
        value: accountNumber.trim() || 'Pending (Add/Update Later)',
        mono: true,
        accent: true,
      },
    ],
    [accountNumber, accountTitle, bankName, walletType]
  );

  const editWalletDetails = useMemo(
    () => [
      {
        label: 'Method / Bank',
        value: editBankName.trim() || editingWallet?.walletType || 'Meezan Bank',
      },
      { label: 'Account Title', value: editTitle.trim() },
      {
        label: 'Account / IBAN',
        value: editNumber.trim() || 'Pending (Blank)',
        mono: true,
        accent: true,
      },
    ],
    [editBankName, editNumber, editTitle, editingWallet?.walletType]
  );

  const confirmPaidDetails = useMemo(
    () =>
      confirmPaidTarget
        ? [
            {
              label: 'Amount',
              value: `${confirmPaidTarget.amountPkr.toLocaleString()} PKR`,
              mono: true,
              accent: true,
            },
            {
              label: 'Wallet / Account',
              value: `${confirmPaidTarget.bankName || confirmPaidTarget.walletTag} · ${confirmPaidTarget.accountNumber}`,
              mono: true,
            },
            ...(confirmPaidTarget.txId
              ? [{ label: 'TxID', value: confirmPaidTarget.txId, mono: true }]
              : []),
          ]
        : [],
    [confirmPaidTarget]
  );

  const closeToggleModal = useCallback(() => {
    if (!togglingWallet) setToggleTarget(null);
  }, [togglingWallet]);

  const closeBindModal = useCallback(() => {
    if (!savingWallet) setWalletBindConfirmOpen(false);
  }, [savingWallet]);

  const closeEditConfirmModal = useCallback(() => {
    if (!updatingWallet) setEditConfirmOpen(false);
  }, [updatingWallet]);

  const closeConfirmPaidModal = useCallback(() => {
    if (!confirmingPaid) setConfirmPaidTarget(null);
  }, [confirmingPaid]);

  const handleConfirmToggleClick = useCallback(() => {
    void handleConfirmToggleOnline();
  }, [handleConfirmToggleOnline]);

  const handleConfirmAddWalletClick = useCallback(() => {
    void executeAddWallet();
  }, [executeAddWallet]);

  const handleConfirmUpdateWalletClick = useCallback(() => {
    void executeUpdateWallet();
  }, [executeUpdateWallet]);

  const handleConfirmPaidClick = useCallback(() => {
    void executeConfirmReceived();
  }, [executeConfirmReceived]);

  const renderPrimaryWalletAction = () => {
    if (!primaryWallet) {
      return (
        <div className="bg-[#fbf5f6] border border-[#f2e4e7] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-sm font-bold text-[#1f1216]">No PKR Wallet Connected</p>
            <p className="text-xs text-[#7d5c65]">
              Connect JazzCash, Easypaisa, SadaPay, NayaPay, Meezan Bank, or Bank Transfer to start selling / withdrawing.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAddWalletOpen((v) => !v)}
            className="h-11 px-5 rounded-xl bg-[#c81e3a] hover:bg-[#a9162f] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{addWalletOpen ? 'Close Wallet Form' : 'Add Wallet to Start Selling'}</span>
          </button>
        </div>
      );
    }

    const hasAccountNo = Boolean(
      primaryWallet.accountNumber && primaryWallet.accountNumber.trim()
    );
    const isMeezanOrPending =
      isOptionalAccountWallet(primaryWallet.walletType) || !hasAccountNo;
    const effectiveOnline = primaryWallet.isOnline && canStartCollection;
    const pausedLowBalance =
      primaryWallet.isOnline && hasFirstDeposit && !meetsMinCollectionBalance;
    const startBlocked =
      !primaryWallet.isOnline && (!canStartCollection || !hasAccountNo);

    return (
      <div
        className={`rounded-2xl p-3.5 sm:p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          effectiveOnline
            ? 'bg-emerald-50/60 border-emerald-200'
            : 'bg-[#fbf5f6] border-[#f2e4e7]'
        }`}
      >
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-bold uppercase tracking-wide text-[#7d5c65]">
              Active Payout Wallet
            </span>
            <span
              className={`text-[11px] font-bold ${
                effectiveOnline
                  ? 'text-emerald-700'
                  : !hasFirstDeposit || pausedLowBalance
                  ? 'text-amber-700'
                  : 'text-[#7d5c65]'
              }`}
            >
              ·{' '}
              {effectiveOnline
                ? 'Online'
                : !hasFirstDeposit
                ? 'Locked'
                : pausedLowBalance
                ? `Paused (Balance <= ${USER_START_SELLING_THRESHOLD_PKR.toLocaleString()} PKR)`
                : 'Offline'}
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-bold text-[#1f1216]">
              {primaryWallet.bankName || primaryWallet.walletType}
            </span>
            {primaryWallet.bankName &&
              primaryWallet.bankName.toLowerCase() !==
                primaryWallet.walletType.toLowerCase() && (
                <span className="text-[11px] font-semibold text-[#7d5c65]">
                  ({primaryWallet.walletType})
                </span>
              )}
            <span className="text-xs text-[#4b3138]">· {primaryWallet.accountTitle}</span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-mono-num font-bold text-[#c81e3a]">
              {hasAccountNo
                ? primaryWallet.accountNumber
                : 'Pending (Tap Update Account to fill)'}
            </span>
            {isMeezanOrPending && (
              <button
                type="button"
                onClick={() => handleOpenEditWallet(primaryWallet)}
                className="px-2 py-0.5 rounded-lg bg-white border border-[#ebd7dc] hover:bg-rose-50 text-[10px] font-semibold text-[#c81e3a] inline-flex items-center gap-1"
              >
                <Edit3 className="w-3 h-3" />
                <span>Update Account</span>
              </button>
            )}
            <span className="px-2 py-0.5 rounded-lg bg-white border border-[#f2e4e7] text-[10px] font-semibold text-[#7d5c65] inline-flex items-center gap-1">
              <Lock className="w-3 h-3 text-[#c81e3a]" />
              <span>Bound ID</span>
            </span>
          </div>
        </div>

        <button
          type="button"
          disabled={startBlocked}
          onClick={() => setToggleTarget(primaryWallet)}
          className={`tap-ripple w-full sm:w-auto sm:min-w-[230px] h-11 px-5 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 border shrink-0 ${
            effectiveOnline || pausedLowBalance
              ? 'bg-white border-rose-200 text-[#c81e3a] hover:bg-rose-50'
              : startBlocked
              ? 'bg-slate-200 border-slate-300 text-slate-600 cursor-not-allowed'
              : 'bg-emerald-700 border-emerald-700 text-white hover:bg-emerald-800'
          }`}
        >
          <Power className="w-4 h-4 shrink-0" />
          <span>
            {effectiveOnline
              ? 'Go offline'
              : pausedLowBalance
              ? `Go offline (Need > ${USER_START_SELLING_THRESHOLD_PKR.toLocaleString()} PKR)`
              : !hasAccountNo
              ? 'Add Account Number to Start'
              : !hasFirstDeposit
              ? hasPostMaintCycle
                ? 'Post-Maintenance First Deposit Required'
                : 'Complete First Deposit to Start'
              : !meetsMinCollectionBalance
              ? `Need Balance Above ${USER_START_SELLING_THRESHOLD_PKR.toLocaleString()} PKR`
              : 'Start Selling / Withdraw'}
          </span>
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Primary Top Action Area: Available Balance, > 1,000 PKR Rule Notice, Active Payout Wallet & Start Selling / Withdraw */}
      <div className="fintech-card rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-base sm:text-xl font-display font-bold text-[#1f1216]">
              {texts?.sellTitle || 'PKR Wallet Collection Desk'}
            </h1>
            <p className="text-xs font-mono-num font-semibold text-[#1f1216] mt-0.5">
              <span>{connectedCount} Connected</span>
              <span className="mx-1.5 text-[#8f6c75]">·</span>
              <span className={onlineCount > 0 ? 'text-emerald-700' : 'text-[#7d5c65]'}>
                {onlineCount} Online
              </span>
            </p>
          </div>

          <div className="flex items-center gap-3.5 bg-[#fbf5f6] border border-[#f2e4e7] rounded-2xl px-3.5 py-2.5 shrink-0">
            <div>
              <span className="text-[11px] text-[#7d5c65] block leading-tight">
                Available Balance
              </span>
              <span className="text-sm sm:text-base font-bold font-mono-num text-[#c81e3a]">
                {availableBalance.toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}{' '}
                PKR
              </span>
            </div>
            <div className="h-7 w-px bg-[#ebd7dc]" />
            <div>
              <span className="text-[11px] text-[#7d5c65] block leading-tight">
                Sale / Collection
              </span>
              <span className="text-sm sm:text-base font-bold font-mono-num text-[#1f1216]">
                {Number(user.saleAmount || 0).toLocaleString()} PKR
              </span>
            </div>
          </div>
        </div>

        {/* Clear Written Rule Notice (Always Visible Right at the Top) */}
        <div
          className={`rounded-2xl px-3.5 py-2.5 text-xs border flex flex-wrap items-center justify-between gap-2 ${
            canStartCollection
              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          <span>
            {!hasFirstDeposit ? (
              hasPostMaintCycle ? (
                <>
                  <strong>Selling &amp; Withdrawal Rule (&gt; {USER_START_SELLING_THRESHOLD_PKR.toLocaleString()} PKR):</strong>{' '}
                  User-side withdrawal / selling is only allowed when available balance is{' '}
                  <strong>above {USER_START_SELLING_THRESHOLD_PKR.toLocaleString()} PKR</strong> and a post-maintenance deposit (<strong>Success</strong>) is completed.
                </>
              ) : (
                <>
                  <strong>Selling &amp; Withdrawal Rule (&gt; {USER_START_SELLING_THRESHOLD_PKR.toLocaleString()} PKR):</strong>{' '}
                  User-side withdrawal / selling is only allowed when available balance is{' '}
                  <strong>above {USER_START_SELLING_THRESHOLD_PKR.toLocaleString()} PKR</strong> and first deposit (<strong>Success</strong>) is completed.
                </>
              )
            ) : !meetsMinCollectionBalance ? (
              <>
                <strong>Selling &amp; Withdrawal Unavailable (Balance &le; {USER_START_SELLING_THRESHOLD_PKR.toLocaleString()} PKR):</strong>{' '}
                User-side withdrawal / selling is only allowed when available balance is{' '}
                <strong>above {USER_START_SELLING_THRESHOLD_PKR.toLocaleString()} PKR</strong> alongside a completed first deposit.
              </>
            ) : (
              <>
                <strong>Selling &amp; Withdrawal Rule (&gt; {USER_START_SELLING_THRESHOLD_PKR.toLocaleString()} PKR):</strong>{' '}
                User-side withdrawal / selling is active while available balance stays{' '}
                <strong>above {USER_START_SELLING_THRESHOLD_PKR.toLocaleString()} PKR</strong> with a connected payout wallet.
              </>
            )}
          </span>
          <span
            className={`font-mono-num font-bold ${
              meetsMinCollectionBalance ? 'text-emerald-700' : 'text-[#c81e3a]'
            }`}
          >
            Available: {availableBalance.toLocaleString()} PKR · Req &gt;{' '}
            {USER_START_SELLING_THRESHOLD_PKR.toLocaleString()} PKR
          </span>
        </div>

        {/* Active Payout Wallet & Start Selling / Withdraw Action Right at Top */}
        {renderPrimaryWalletAction()}
      </div>

      {/* Connected Payout Wallets + Add Wallet */}
      <div className="fintech-card rounded-3xl p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Wallet className="w-4 h-4 text-[#c81e3a]" />
            <h2 className="text-base font-display font-bold text-[#1f1216]">
              Payout Wallets ({connectedCount}/{MAX_PAYOUT_WALLETS})
            </h2>
          </div>

          {connectedCount >= MAX_PAYOUT_WALLETS ? (
            <span className="h-9 px-3 rounded-xl bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-600 flex items-center gap-1.5 whitespace-nowrap">
              <Lock className="w-3.5 h-3.5 text-[#c81e3a]" />
              <span>Max {MAX_PAYOUT_WALLETS} Wallets Linked</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setAddWalletOpen((v) => !v)}
              className="h-10 px-4 rounded-xl bg-[#c81e3a] hover:bg-[#a9162f] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Add Wallet</span>
            </button>
          )}
        </div>

        {addWalletOpen && (
          <form
            onSubmit={handleAddWallet}
            className="bg-[#fbf5f6] border border-[#f2e4e7] rounded-2xl p-4 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                  Wallet / Bank Channel
                </label>
                <select
                  value={walletType}
                  onChange={(e) => setWalletType(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-white border border-[#ebd7dc] text-sm text-[#1f1216]"
                >
                  {walletChannelOptions.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </div>

              {(walletType === 'Bank Transfer' || walletType === 'Custom Wallet / Bank') && (
                <div>
                  <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                    {walletType === 'Custom Wallet / Bank'
                      ? 'Custom Wallet / Bank Name *'
                      : 'Bank Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="e.g. Meezan Bank / HBL / UBL / Zindigi"
                    className="w-full h-11 px-3.5 rounded-xl bg-white border border-[#ebd7dc] text-sm"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                  Account Holder Name
                </label>
                <input
                  type="text"
                  required
                  value={accountTitle}
                  onChange={(e) => setAccountTitle(e.target.value)}
                  placeholder="Full Account Title"
                  className="w-full h-11 px-3.5 rounded-xl bg-white border border-[#ebd7dc] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                  Account / Mobile / IBAN Number
                  {isOptionalAccountWallet(
                    walletType === 'Custom Wallet / Bank' ? bankName || 'custom' : walletType
                  ) ? (
                    <span className="ml-1 text-[11px] font-normal text-[#7d5c65]">
                      (Optional — can add/update later)
                    </span>
                  ) : null}
                </label>
                <input
                  type="text"
                  required={
                    !isOptionalAccountWallet(
                      walletType === 'Custom Wallet / Bank' ? bankName || 'custom' : walletType
                    )
                  }
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  placeholder={
                    isOptionalAccountWallet(
                      walletType === 'Custom Wallet / Bank' ? bankName || 'custom' : walletType
                    )
                      ? 'Optional now — fill Account / IBAN later'
                      : '03XXXXXXXXX'
                  }
                  className="w-full h-11 px-3.5 rounded-xl bg-white border border-[#ebd7dc] text-sm font-mono-num"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddWalletOpen(false)}
                className="h-10 px-4 rounded-xl border border-[#ebd7dc] bg-white text-xs font-semibold text-[#7d5c65]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingWallet}
                className="h-10 px-5 rounded-xl bg-[#1f1216] hover:bg-[#352026] text-white text-xs font-semibold"
              >
                {savingWallet ? 'Connecting...' : 'Save Wallet'}
              </button>
            </div>
          </form>
        )}

        {wallets.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {wallets.map((w) => {
              const hasAccountNo = Boolean(w.accountNumber && w.accountNumber.trim());
              const isMeezanOrPending =
                isOptionalAccountWallet(w.walletType) || !hasAccountNo;
              const effectiveOnline = w.isOnline && canStartCollection;
              const pausedLowBalance = w.isOnline && hasFirstDeposit && !meetsMinCollectionBalance;
              const startBlocked = !w.isOnline && (!canStartCollection || !hasAccountNo);
              return (
                <div
                  key={w.id}
                  className={`rounded-2xl p-4 border flex flex-col justify-between gap-3 ${
                    effectiveOnline
                      ? 'bg-emerald-50/50 border-emerald-200'
                      : 'bg-[#fbf5f6] border-[#f2e4e7]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-[#1f1216]">
                          {w.bankName || w.walletType}
                        </span>
                        {w.bankName &&
                          w.bankName.toLowerCase() !== w.walletType.toLowerCase() && (
                            <span className="text-[11px] font-semibold text-[#7d5c65]">
                              ({w.walletType})
                            </span>
                          )}
                        <span
                          className={`text-[11px] font-bold ${
                            effectiveOnline
                              ? 'text-emerald-700'
                              : !hasFirstDeposit || pausedLowBalance
                              ? 'text-amber-700'
                              : 'text-[#7d5c65]'
                          }`}
                        >
                          ·{' '}
                          {effectiveOnline
                            ? 'Online'
                            : !hasFirstDeposit
                            ? 'Locked'
                            : pausedLowBalance
                            ? `Paused (Balance <= ${USER_START_SELLING_THRESHOLD_PKR.toLocaleString()} PKR)`
                            : 'Offline'}
                        </span>
                      </div>
                      <p className="text-xs text-[#4b3138] mt-0.5">{w.accountTitle}</p>
                      <p className="text-xs font-mono-num font-bold text-[#c81e3a]">
                        {hasAccountNo ? w.accountNumber : 'Pending (Tap Update Account to fill)'}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isMeezanOrPending && (
                        <button
                          type="button"
                          onClick={() => handleOpenEditWallet(w)}
                          className="px-2.5 py-1 rounded-lg bg-white border border-[#ebd7dc] hover:bg-rose-50 text-[10px] font-semibold text-[#c81e3a] flex items-center gap-1"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Update Account</span>
                        </button>
                      )}
                      <span className="px-2 py-1 rounded-lg bg-white border border-[#f2e4e7] text-[10px] font-semibold text-[#7d5c65] flex items-center gap-1 shrink-0">
                        <Lock className="w-3 h-3 text-[#c81e3a]" />
                        <span>Bound ID</span>
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={startBlocked}
                    onClick={() => setToggleTarget(w)}
                    className={`tap-ripple w-full h-11 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 border ${
                      effectiveOnline || pausedLowBalance
                        ? 'bg-white border-rose-200 text-[#c81e3a] hover:bg-rose-50'
                        : startBlocked
                        ? 'bg-slate-200 border-slate-300 text-slate-600 cursor-not-allowed'
                        : 'bg-emerald-700 border-emerald-700 text-white hover:bg-emerald-800'
                    }`}
                  >
                    <Power className="w-4 h-4" />
                    <span>
                      {effectiveOnline
                        ? 'Go offline'
                        : pausedLowBalance
                        ? `Go offline (Need > ${USER_START_SELLING_THRESHOLD_PKR.toLocaleString()} PKR)`
                        : !hasAccountNo
                        ? 'Add Account Number to Start'
                        : !hasFirstDeposit
                        ? hasPostMaintCycle
                          ? 'Post-Maintenance First Deposit Required'
                          : 'Complete First Deposit to Start'
                        : !meetsMinCollectionBalance
                        ? `Need Balance Above ${USER_START_SELLING_THRESHOLD_PKR.toLocaleString()} PKR`
                        : 'Start Selling / Withdraw'}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Collection Records + Collect / Pay / Today Actions + Search */}
      <div className="fintech-card rounded-3xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-display font-bold text-[#1f1216]">
              Collection Records ({filteredRecords.length})
            </h2>
            <p className="text-xs text-[#7d5c65] font-mono-num">
              Today&apos;s Collection: {todayTotalPkr.toLocaleString()} PKR
            </p>
          </div>

          <div className="grid grid-cols-3 gap-1 p-1 bg-[#fbf5f6] border border-[#f2e4e7] rounded-xl">
            {(
              [
                { id: 'collect', label: 'Collect' },
                { id: 'pay', label: 'Pay' },
                { id: 'today', label: 'Today' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCollectionFilter(tab.id)}
                className={`h-9 px-3 rounded-lg text-xs font-semibold whitespace-nowrap ${
                  collectionFilter === tab.id
                    ? 'bg-white text-[#c81e3a] shadow-xs border border-[#f2e4e7]'
                    : 'text-[#7d5c65] hover:text-[#1f1216]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Search / Filter Input */}
        <div className="relative">
          <Search className="w-4 h-4 text-[#8f6c75] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search wallet, account number, TxID, or amount..."
            className="w-full h-11 pl-10 pr-4 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-xs sm:text-sm text-[#1f1216] focus:outline-none focus:border-[#c81e3a]"
          />
        </div>

        {filteredRecords.length === 0 ? (
          <div className="py-8 text-center space-y-2">
            <Inbox className="w-8 h-8 text-[#c81e3a]/40 mx-auto" />
            <p className="text-xs sm:text-sm text-[#7d5c65]">
              {onlineCount > 0
                ? 'Your payout wallet is Online. Incoming PKR collection records will appear here.'
                : 'Switch a connected wallet Online to receive incoming collection records.'}
            </p>
          </div>
        ) : (
          <>
            <div className="divide-y divide-[#f2e4e7]">
              {visibleRecords.map((rec) => (
                <CollectionRecordItem
                  key={rec.id}
                  rec={rec}
                  onPreviewProof={setPreviewProof}
                  onConfirmPaid={setConfirmPaidTarget}
                />
              ))}
            </div>
            {recordsLimit < filteredRecords.length && (
              <div className="pt-2 flex justify-center">
                <button
                  type="button"
                  onClick={() => setRecordsLimit((c) => c + SELL_RECORDS_PAGE_SIZE)}
                  className="h-10 px-5 rounded-xl bg-[#fbf5f6] hover:bg-[#f4e6e9] border border-[#ebd7dc] text-xs font-semibold text-[#c81e3a]"
                >
                  Load More ({filteredRecords.length - recordsLimit} remaining)
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Online / Go Offline Confirmation Modal */}
      <ActionConfirmModal
        open={Boolean(toggleTarget)}
        tone="primary"
        badgeText="Wallet Collection Mode"
        title={
          toggleTarget?.isOnline
            ? `Take ${toggleTarget.walletType} Offline?`
            : `Start Collection on ${toggleTarget?.walletType}?`
        }
        subtitle={
          toggleTarget?.isOnline
            ? 'Taking this wallet offline pauses incoming PKR collection matching on it.'
            : 'Setting this wallet Online marks it ready to receive incoming PKR payments.'
        }
        details={toggleDetails}
        confirmLabel={toggleTarget?.isOnline ? 'Go offline' : 'Start collection'}
        cancelLabel="Cancel"
        busy={togglingWallet}
        onConfirm={handleConfirmToggleClick}
        onCancel={closeToggleModal}
      />

      {/* Bind / Connect Payout Wallet Confirmation */}
      <ActionConfirmModal
        open={walletBindConfirmOpen}
        tone="primary"
        badgeText="Bind Payout Wallet"
        title="Connect & lock this payout wallet?"
        subtitle="Please verify your bank/wallet details carefully before connecting."
        details={walletBindDetails}
        note={
          walletType === 'Meezan Bank' && !accountNumber.trim()
            ? 'You can fill or update your Meezan Bank account number later anytime.'
            : 'Security notice: Connected payout wallets permanently bind to your account ID and cannot be deleted once saved.'
        }
        confirmLabel="Confirm & Connect Wallet"
        cancelLabel="Edit Details"
        busy={savingWallet}
        onConfirm={handleConfirmAddWalletClick}
        onCancel={closeBindModal}
      />

      {/* Update Payout Wallet Account Modal */}
      {editingWallet && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => {
            if (!updatingWallet && !editConfirmOpen) setEditingWallet(null);
          }}
        >
          <div
            className="bg-white rounded-3xl max-w-md w-full p-5 space-y-4 border border-[#f2e4e7] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-display font-bold text-[#1f1216]">
                  Update {editingWallet.bankName || editingWallet.walletType} Account
                </h3>
                <p className="text-xs text-[#7d5c65]">
                  Fill or update your payout account title and account / IBAN number.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingWallet(null)}
                className="p-1.5 rounded-lg hover:bg-[#fbf5f6] text-[#7d5c65]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRequestEditWalletSave} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                  Account Holder Name
                </label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  placeholder="Full Account Title"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1">
                  Account / IBAN Number
                </label>
                <input
                  type="text"
                  required={!isOptionalAccountWallet(editingWallet.walletType)}
                  value={editNumber}
                  onChange={(e) => setEditNumber(e.target.value)}
                  placeholder="Enter account or IBAN number"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-sm font-mono-num"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditingWallet(null)}
                  className="h-10 px-4 rounded-xl border border-[#ebd7dc] bg-white text-xs font-semibold text-[#7d5c65]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={updatingWallet}
                  className="h-10 px-5 rounded-xl bg-[#c81e3a] hover:bg-[#a9162f] text-white text-xs font-semibold"
                >
                  Save Account Update
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ActionConfirmModal
        open={editConfirmOpen && Boolean(editingWallet)}
        tone="primary"
        badgeText="Update Payout Account"
        title={`Save ${editingWallet?.bankName || editingWallet?.walletType || 'Wallet'} account details?`}
        subtitle="Please confirm the updated account holder name and account number."
        details={editWalletDetails}
        confirmLabel="Confirm & Save"
        cancelLabel="Back"
        busy={updatingWallet}
        onConfirm={handleConfirmUpdateWalletClick}
        onCancel={closeEditConfirmModal}
      />

      {/* Confirm Incoming Collection Paid Modal */}
      <ActionConfirmModal
        open={Boolean(confirmPaidTarget)}
        tone="primary"
        badgeText="Collection Settlement"
        title="Confirm payment received?"
        subtitle="Only confirm once you have verified the exact PKR amount has arrived in your connected payout account."
        details={confirmPaidDetails}
        confirmLabel="Yes, Payment Received"
        cancelLabel="Cancel"
        busy={confirmingPaid}
        onConfirm={handleConfirmPaidClick}
        onCancel={closeConfirmPaidModal}
      />

      {/* Screenshot Preview Modal */}
      {previewProof && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setPreviewProof(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-md w-full p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#1f1216]">Collection Proof</h3>
              <button
                type="button"
                onClick={() => setPreviewProof(null)}
                className="p-1.5 rounded-lg hover:bg-[#fbf5f6]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewProof}
              alt="Collection payment proof"
              className="w-full max-h-[70vh] object-contain rounded-2xl border border-[#f2e4e7]"
            />
          </div>
        </div>
      )}
    </div>
  );
});
