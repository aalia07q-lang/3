import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  RefreshCw,
  Copy,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Clock,
  X,
  Image as ImageIcon,
  ShieldCheck,
  Lock,
  Ban,
  Gift,
  ArrowRight,
} from 'lucide-react';
import {
  calculateBuyReward,
  calculateUsdtDepositReward,
  matchPkrRangeId,
  MIN_USDT_DEPOSIT,
  PKR_ORDER_RANGES,
  type AppSettings,
  type AutoSellOrder,
  type BuyPaymentMethodKey,
  type DepositRequest,
  type PkrRangeId,
  type TradeOrder,
  type UserProfile,
} from '../types';
import {
  applyBuyPaymentAccountToOrder,
  buildPkrOrderFeedForRange,
  cancelPendingDeposit,
  claimTradeOrder,
  compressImageFileToDataUrl,
  confirmUsdtDepositOrder,
  countPkrOrderRanges,
  deduplicateOrdersByNumber,
  DuplicateScreenshotError,
  formatRemainingMmSs,
  getClaimExpiresAtMs,
  getExpectedRangePoolTarget,
  hasAnyActiveBuyPaymentAccount,
  hasCompleteOrderProof,
  hasCompleteProof,
  isBuyOrderMethodAvailable,
  releaseTradeOrder,
  sanitizePhoneKey,
  submitOrderPaymentProof,
  submitUsdtDepositProof,
  sweepExpiredClaimedOrders,
  verifyUploadedScreenshotNotDuplicate,
  type ScreenshotFingerprint,
} from '../lib/database';
import { ActionConfirmModal } from './ActionConfirmModal';

interface BuyTabProps {
  user: UserProfile;
  settings: AppSettings;
  orders: TradeOrder[];
  buyCatalogOrders?: TradeOrder[];
  autoSellOrders?: AutoSellOrder[];
  deposits: DepositRequest[];
  initialMode?: 'pkr' | 'usdt';
  hasPendingOrderLock: boolean;
  pendingClaimOrderId: string | null;
  pendingDepositMode?: 'PKR' | 'USDT (BEP-20)' | null;
  focusPendingClaimNonce: number;
  onRefreshOrders: () => Promise<void>;
  onOpenDailyTasks?: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const ProofCountdownText = React.memo(function ProofCountdownText({
  expiresAtMs,
}: {
  expiresAtMs: number;
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    setNowMs(Date.now());
    if (expiresAtMs <= 0) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [expiresAtMs]);

  return <>{formatRemainingMmSs(expiresAtMs, nowMs)}</>;
});

interface BuyOrderCardProps {
  order: TradeOrder;
  userKey: string;
  submittingClaim: boolean;
  methodAvailable: boolean;
  unavailableReason: string;
  claimLabel: string;
  onClaim: (order: TradeOrder) => void;
  onOpenProof: (order: TradeOrder) => void;
  onRelease: (order: TradeOrder) => void;
}

const BuyOrderCard = React.memo(function BuyOrderCard({
  order,
  userKey,
  submittingClaim,
  methodAvailable,
  unavailableReason,
  claimLabel,
  onClaim,
  onOpenProof,
  onRelease,
}: BuyOrderCardProps) {
  const reward = useMemo(() => calculateBuyReward(order.amount), [order.amount]);
  const isClaimedByMe =
    order.status === 'claimed' && sanitizePhoneKey(order.claimedBy || '') === userKey;
  const isClaimedByOther =
    (order.status === 'claimed' || order.status === 'paid') && !isClaimedByMe;
  const claimExpiresAtMs =
    isClaimedByMe && !hasCompleteOrderProof(order) ? getClaimExpiresAtMs(order) : 0;

  return (
    <div
      className={`fintech-card rounded-2xl p-4 flex flex-col justify-between gap-3.5 ${
        !methodAvailable ? 'opacity-75' : ''
      }`}
    >
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="text-[11px] font-semibold text-[#7d5c65] flex items-center gap-1.5 flex-wrap">
              <span>
                {order.walletTag}
                {order.isAutoSell ? ' · Seller Order' : ''}
              </span>
              {order.orderNumber && (
                <span className="text-[10px] font-mono-num text-[#8f6c75]">
                  · {order.orderNumber}
                </span>
              )}
              {!methodAvailable && (
                <span className="text-[10px] font-bold text-[#c81e3a]">· OFF</span>
              )}
            </span>
            <p className="text-xl font-display font-extrabold font-mono-num text-[#1f1216]">
              {order.amount.toLocaleString()} PKR
            </p>
          </div>

          <div className="text-right">
            <span className="text-[11px] text-[#7d5c65] block">Buy Bonus</span>
            <span className="text-xs font-bold font-mono-num text-emerald-700">
              {reward.ratePercent.toFixed(2)}% (+
              {reward.rewardPkr.toLocaleString(undefined, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}{' '}
              PKR)
            </span>
          </div>
        </div>

        {order.customBonusNote && (
          <div className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-2.5 py-1">
            {order.customBonusNote}
          </div>
        )}

        {claimExpiresAtMs > 0 && (
          <div className="text-[11px] font-semibold text-[#c81e3a] bg-rose-50 border border-rose-200 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>Submit Screenshot &amp; TID</span>
            </span>
            <span className="font-mono-num font-bold">
              <ProofCountdownText expiresAtMs={claimExpiresAtMs} />
            </span>
          </div>
        )}

        {!methodAvailable && (
          <div className="text-[11px] text-[#c81e3a] bg-rose-50 border border-rose-200 rounded-xl px-3 py-1.5 flex items-center gap-1.5">
            <Ban className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate font-semibold">{unavailableReason}</span>
          </div>
        )}
      </div>

      {isClaimedByMe ? (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onOpenProof(order)}
            className="h-10 rounded-xl bg-amber-900 hover:bg-amber-950 text-white text-xs font-semibold"
          >
            Pay &amp; Upload Proof
          </button>
          <button
            type="button"
            onClick={() => onRelease(order)}
            className="h-10 rounded-xl border border-[#ebd7dc] text-xs font-semibold text-[#c81e3a] hover:bg-rose-50"
          >
            Cancel Order
          </button>
        </div>
      ) : isClaimedByOther ? (
        <button
          type="button"
          disabled
          className="w-full h-10 rounded-xl bg-slate-100 text-slate-500 text-xs font-semibold cursor-not-allowed"
        >
          In Progress ({order.status})
        </button>
      ) : !methodAvailable ? (
        <button
          type="button"
          disabled
          className="w-full h-11 rounded-xl bg-slate-100 border border-slate-200 text-slate-500 text-xs font-semibold cursor-not-allowed"
        >
          Unavailable · {unavailableReason}
        </button>
      ) : (
        <button
          type="button"
          disabled={submittingClaim}
          onClick={() => onClaim(order)}
          className="tap-ripple w-full h-11 rounded-xl bg-[#c81e3a] hover:bg-[#a9162f] text-white text-xs sm:text-sm font-semibold disabled:opacity-60"
        >
          {claimLabel}
        </button>
      )}
    </div>
  );
});

export const BuyTab = React.memo(function BuyTab({
  user,
  settings,
  orders,
  buyCatalogOrders = [],
  autoSellOrders = [],
  deposits,
  initialMode,
  hasPendingOrderLock,
  pendingClaimOrderId,
  pendingDepositMode,
  focusPendingClaimNonce,
  onRefreshOrders,
  onOpenDailyTasks,
  onNotify,
}: BuyTabProps) {
  // PKR Orders FIRST as default active tab, USDT (BEP-20) SECOND
  const [buyMode, setBuyMode] = useState<'pkr' | 'usdt'>(initialMode || 'pkr');
  const [selectedRange, setSelectedRange] = useState<PkrRangeId>('500-2k');
  const [shuffleSeed, setShuffleSeed] = useState(0);
  const [visibleCount, setVisibleCount] = useState(15);
  const [refreshing, setRefreshing] = useState(false);

  // Claim / Payment Modal state
  const [activeOrder, setActiveOrder] = useState<TradeOrder | null>(null);
  const [pendingClaimConfirm, setPendingClaimConfirm] = useState<TradeOrder | null>(null);
  const [paymentTxId, setPaymentTxId] = useState('');
  const [screenshotUrl, setScreenshotUrl] = useState('');
  const [pkrScreenshotFp, setPkrScreenshotFp] = useState<ScreenshotFingerprint | null>(null);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [submittingClaim, setSubmittingClaim] = useState(false);
  const [submittingProof, setSubmittingProof] = useState(false);
  const [pkrProofConfirmOpen, setPkrProofConfirmOpen] = useState(false);
  const [releaseConfirmOrder, setReleaseConfirmOrder] = useState<TradeOrder | null>(null);

  // USDT BEP-20 2-step Form state
  const [usdtAmountInput, setUsdtAmountInput] = useState('25');
  const [confirmingUsdt, setConfirmingUsdt] = useState(false);
  const [usdtStep1ConfirmOpen, setUsdtStep1ConfirmOpen] = useState(false);
  const [usdtTxId, setUsdtTxId] = useState('');
  const [usdtScreenshot, setUsdtScreenshot] = useState('');
  const [usdtScreenshotFp, setUsdtScreenshotFp] = useState<ScreenshotFingerprint | null>(null);
  const [submittingUsdtProof, setSubmittingUsdtProof] = useState(false);
  const [usdtProofConfirmOpen, setUsdtProofConfirmOpen] = useState(false);
  const [cancelDepConfirm, setCancelDepConfirm] = useState<DepositRequest | null>(null);
  const [cancellingDep, setCancellingDep] = useState(false);
  const [releasingOrder, setReleasingOrder] = useState(false);
  const [duplicateAlertMsg, setDuplicateAlertMsg] = useState<string | null>(null);
  const autoSweptBuyIdsRef = React.useRef<Set<string>>(new Set());

  const userKey = useMemo(() => sanitizePhoneKey(user.phone), [user.phone]);
  const myUidUpper = useMemo(
    () => (user.uid || user.userId || '').trim().toUpperCase(),
    [user.uid, user.userId]
  );
  const texts = settings.contentFolders?.buySellTexts;
  const warnings = settings.contentFolders?.warningsSupportTexts;
  const unavailableReason =
    (settings.buyPaymentUnavailableReason || '').trim() || 'Temporarily Unavailable';
  const hasAnyActiveBuyChannel = useMemo(
    () => hasAnyActiveBuyPaymentAccount(settings.buyPaymentAccounts),
    [settings.buyPaymentAccounts]
  );

  // Build Payment Channels status strip (primary EasyPaisa/JazzCash/UPaisa + any configured default or custom wallets)
  const channelStatuses = useMemo(() => {
    const accounts = settings.buyPaymentAccounts || {};
    const primaryKeys = new Set(['easypaisa', 'jazzcash', 'upaisa']);
    const orderedKeys: BuyPaymentMethodKey[] = [
      'easypaisa',
      'jazzcash',
      'upaisa',
      'nayapay',
      'sadapay',
      'meezan',
      'bank',
      ...Object.keys(accounts).filter(
        (k) =>
          ![
            'easypaisa',
            'jazzcash',
            'upaisa',
            'nayapay',
            'sadapay',
            'meezan',
            'bank',
            'unavailableReason',
          ].includes(k)
      ),
    ];
    return orderedKeys
      .filter((k) => {
        if (primaryKeys.has(k)) return true;
        const cfg = accounts[k];
        return Boolean(cfg && (cfg.active || cfg.accountNumber.trim().length > 0 || cfg.isCustom));
      })
      .map((k) => {
        const cfg = accounts[k];
        const isAvailable = Boolean(cfg && cfg.active && cfg.accountNumber.trim().length > 0);
        return {
          key: k,
          label: cfg?.bankName?.trim() || cfg?.method || k,
          isAvailable,
        };
      });
  }, [settings.buyPaymentAccounts]);

  // Compute progressive feed ONLY for the active selectedRange, bound live to Admin Buy Payment Accounts & Buy Orders Catalog.
  // Exclude any selling order belonging to the currently logged-in user (never show self-sell cards in Buy).
  const currentFeed = useMemo(
    () =>
      deduplicateOrdersByNumber(
        buildPkrOrderFeedForRange(
          selectedRange,
          orders,
          autoSellOrders,
          shuffleSeed,
          settings.buyPaymentAccounts,
          buyCatalogOrders
        ).filter((ord) => {
          const sellerPhoneKey = ord.sellerPhone ? sanitizePhoneKey(ord.sellerPhone) : '';
          const sellerUidUpper = (ord.sellerUid || '').trim().toUpperCase();
          if (sellerPhoneKey && sellerPhoneKey === userKey) return false;
          if (sellerUidUpper && myUidUpper && sellerUidUpper === myUidUpper) return false;
          return true;
        })
      ),
    [
      selectedRange,
      orders,
      autoSellOrders,
      shuffleSeed,
      settings.buyPaymentAccounts,
      buyCatalogOrders,
      userKey,
      myUidUpper,
    ]
  );

  const rangeLiveCounts = useMemo(() => {
    const counts = countPkrOrderRanges(
      orders,
      autoSellOrders,
      buyCatalogOrders,
      user.phone,
      user.uid || user.userId
    );
    counts[selectedRange] = currentFeed.length;
    return counts;
  }, [
    selectedRange,
    currentFeed.length,
    orders,
    autoSellOrders,
    buyCatalogOrders,
    user.phone,
    user.uid,
    user.userId,
  ]);

  useEffect(() => {
    if (initialMode) {
      setBuyMode(initialMode);
    }
  }, [initialMode]);

  const visibleOrders = useMemo(
    () => currentFeed.slice(0, visibleCount),
    [currentFeed, visibleCount]
  );

  // Open pending claimed order or pending USDT deposit when triggered from top banner
  useEffect(() => {
    if (focusPendingClaimNonce <= 0) return;
    if (pendingClaimOrderId) {
      const found = orders.find((o) => o.id === pendingClaimOrderId);
      if (found) {
        setBuyMode('pkr');
        setSelectedRange(matchPkrRangeId(found.amount));
        setActiveOrder(applyBuyPaymentAccountToOrder(found, settings.buyPaymentAccounts));
        return;
      }
    }
    if (pendingDepositMode === 'USDT (BEP-20)') {
      setBuyMode('usdt');
    }
  }, [
    focusPendingClaimNonce,
    pendingClaimOrderId,
    pendingDepositMode,
    orders,
    settings.buyPaymentAccounts,
  ]);

  const pendingUsdtDeposit = useMemo(
    () =>
      deposits.find(
        (d) =>
          !d.deleted &&
          d.status === 'pending' &&
          d.mode === 'USDT (BEP-20)' &&
          sanitizePhoneKey(d.userPhone) === userKey
      ) || null,
    [deposits, userKey]
  );

  const myClaimedOrderInFeed = useMemo(
    () =>
      orders.find(
        (o) =>
          o.type === 'buy' &&
          o.active &&
          o.status === 'claimed' &&
          sanitizePhoneKey(o.claimedBy || '') === userKey
      ) || null,
    [orders, userKey]
  );

  const resolvedActiveOrder = useMemo(
    () =>
      activeOrder
        ? applyBuyPaymentAccountToOrder(activeOrder, settings.buyPaymentAccounts)
        : null,
    [activeOrder, settings.buyPaymentAccounts]
  );

  const activeOrderExpiresAtMs = useMemo(() => {
    const target = resolvedActiveOrder || myClaimedOrderInFeed;
    if (target && !hasCompleteOrderProof(target)) {
      return getClaimExpiresAtMs(target);
    }
    return 0;
  }, [myClaimedOrderInFeed, resolvedActiveOrder]);

  const usdtExpiresAtMs = useMemo(() => {
    if (pendingUsdtDeposit && !hasCompleteProof(pendingUsdtDeposit)) {
      return getClaimExpiresAtMs(pendingUsdtDeposit);
    }
    return 0;
  }, [pendingUsdtDeposit]);

  const activeExpiryTargetId = (resolvedActiveOrder || myClaimedOrderInFeed)?.id || '';

  useEffect(() => {
    if (!activeExpiryTargetId || activeOrderExpiresAtMs <= 0) return;
    if (autoSweptBuyIdsRef.current.has(activeExpiryTargetId)) return;

    const runSweep = () => {
      if (autoSweptBuyIdsRef.current.has(activeExpiryTargetId)) return;
      autoSweptBuyIdsRef.current.add(activeExpiryTargetId);
      if (activeOrder?.id === activeExpiryTargetId) {
        setActiveOrder(null);
      }
      setPkrProofConfirmOpen(false);
      setPaymentTxId('');
      setScreenshotUrl('');
      setPkrScreenshotFp(null);
      void sweepExpiredClaimedOrders(user.phone).then((count) => {
        if (count > 0) {
          onNotify(
            'Order auto-cancelled: Screenshot and details were not submitted within 15 minutes.',
            'error'
          );
        }
      });
    };

    const delayMs = activeOrderExpiresAtMs - Date.now();
    if (delayMs <= 0) {
      runSweep();
      return;
    }

    const timer = window.setTimeout(runSweep, delayMs + 250);
    return () => window.clearTimeout(timer);
  }, [activeExpiryTargetId, activeOrder?.id, activeOrderExpiresAtMs, onNotify, user.phone]);

  const pendingUsdtId = pendingUsdtDeposit?.id || '';

  useEffect(() => {
    if (!pendingUsdtId || usdtExpiresAtMs <= 0) return;
    if (autoSweptBuyIdsRef.current.has(pendingUsdtId)) return;

    const runSweep = () => {
      if (autoSweptBuyIdsRef.current.has(pendingUsdtId)) return;
      autoSweptBuyIdsRef.current.add(pendingUsdtId);
      setUsdtProofConfirmOpen(false);
      setUsdtTxId('');
      setUsdtScreenshot('');
      setUsdtScreenshotFp(null);
      void sweepExpiredClaimedOrders(user.phone).then((count) => {
        if (count > 0) {
          onNotify(
            'Order auto-cancelled: Screenshot and details were not submitted within 15 minutes.',
            'error'
          );
        }
      });
    };

    const delayMs = usdtExpiresAtMs - Date.now();
    if (delayMs <= 0) {
      runSweep();
      return;
    }

    const timer = window.setTimeout(runSweep, delayMs + 250);
    return () => window.clearTimeout(timer);
  }, [onNotify, pendingUsdtId, usdtExpiresAtMs, user.phone]);

  const handleSelectRange = useCallback((rangeId: PkrRangeId) => {
    setSelectedRange(rangeId);
    setVisibleCount(15);
  }, []);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    setShuffleSeed((s) => s + 1);
    setVisibleCount(15);
    try {
      await onRefreshOrders();
    } finally {
      setRefreshing(false);
    }
  }, [onRefreshOrders]);

  const handleRequestClaimOrder = useCallback(
    (order: TradeOrder) => {
      const sellerPhoneKey = order.sellerPhone ? sanitizePhoneKey(order.sellerPhone) : '';
      const sellerUidUpper = (order.sellerUid || '').trim().toUpperCase();
      if (
        (sellerPhoneKey && sellerPhoneKey === userKey) ||
        (sellerUidUpper && myUidUpper && sellerUidUpper === myUidUpper)
      ) {
        onNotify('You cannot claim your own selling order.', 'info');
        return;
      }
      if (
        order.status === 'claimed' &&
        sanitizePhoneKey(order.claimedBy || '') === userKey
      ) {
        setActiveOrder(order);
        return;
      }
      if (hasPendingOrderLock) {
        onNotify('Complete or cancel your existing pending order first.', 'error');
        return;
      }
      setPendingClaimConfirm(order);
    },
    [hasPendingOrderLock, myUidUpper, onNotify, userKey]
  );

  const claimRef = useRef(false);
  const submitProofRef = useRef(false);
  const releaseRef = useRef(false);
  const usdtStep1Ref = useRef(false);
  const usdtProofRef = useRef(false);
  const cancelDepRef = useRef(false);

  const executeClaimOrder = useCallback(async () => {
    if (!pendingClaimConfirm || submittingClaim || claimRef.current) return;
    claimRef.current = true;
    setSubmittingClaim(true);
    try {
      const claimed = await claimTradeOrder(pendingClaimConfirm, user);
      setPendingClaimConfirm(null);
      setPaymentTxId('');
      setScreenshotUrl('');
      setPkrScreenshotFp(null);
      setDuplicateAlertMsg(null);
      setActiveOrder(claimed);
      onNotify(`Claimed ${claimed.amount.toLocaleString()} PKR order. Upload payment proof.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not claim order.', 'error');
    } finally {
      claimRef.current = false;
      setSubmittingClaim(false);
    }
  }, [onNotify, pendingClaimConfirm, submittingClaim, user]);

  const handleScreenshotPick = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'pkr' | 'usdt'
  ) => {
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    try {
      const compressed = await compressImageFileToDataUrl(file);
      const fp = await verifyUploadedScreenshotNotDuplicate({
        dataUrl: compressed,
        file,
        user,
        order: target === 'pkr' ? resolvedActiveOrder || activeOrder || myClaimedOrderInFeed : null,
        deposit: target === 'usdt' ? pendingUsdtDeposit : null,
      });
      setDuplicateAlertMsg(null);
      if (target === 'pkr') {
        setScreenshotUrl(compressed);
        setPkrScreenshotFp(fp);
      } else {
        setUsdtScreenshot(compressed);
        setUsdtScreenshotFp(fp);
      }
      onNotify('Payment screenshot attached.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load image.';
      if (err instanceof DuplicateScreenshotError || /already submitted/i.test(msg)) {
        const cleanMsg =
          'Already Submitted — This payment screenshot was already submitted. Order cancelled.';
        setDuplicateAlertMsg(cleanMsg);
        if (target === 'pkr') {
          setScreenshotUrl('');
          setPkrScreenshotFp(null);
          setPaymentTxId('');
          setPkrProofConfirmOpen(false);
          setActiveOrder(null);
        } else {
          setUsdtScreenshot('');
          setUsdtScreenshotFp(null);
          setUsdtTxId('');
          setUsdtProofConfirmOpen(false);
        }
        onNotify(cleanMsg, 'error');
      } else {
        onNotify(msg, 'error');
      }
    } finally {
      inputEl.value = '';
      setUploadingImg(false);
    }
  };

  const handleSubmitPkrPayment = (e: React.FormEvent) => {
    e.preventDefault();
    const targetOrder = resolvedActiveOrder || activeOrder;
    if (!targetOrder || submittingProof) return;
    if (!screenshotUrl) {
      onNotify('Payment Screenshot is required.', 'error');
      return;
    }
    if (!paymentTxId.trim()) {
      onNotify('Transaction ID (TID) is required.', 'error');
      return;
    }
    setPkrProofConfirmOpen(true);
  };

  const executeSubmitPkrPayment = async () => {
    const targetOrder = resolvedActiveOrder || activeOrder;
    if (!targetOrder || submittingProof || submitProofRef.current) return;
    submitProofRef.current = true;
    setSubmittingProof(true);
    try {
      await submitOrderPaymentProof({
        order: targetOrder,
        user,
        txId: paymentTxId,
        screenshotUrl,
        fingerprint: pkrScreenshotFp || undefined,
      });
      setPkrProofConfirmOpen(false);
      setActiveOrder(null);
      setPaymentTxId('');
      setScreenshotUrl('');
      setPkrScreenshotFp(null);
      setDuplicateAlertMsg(null);
      onNotify('Payment screenshot & TID submitted! Status: Processing.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Submission failed.';
      if (err instanceof DuplicateScreenshotError || /already submitted/i.test(msg)) {
        setPkrProofConfirmOpen(false);
        setActiveOrder(null);
        setPaymentTxId('');
        setScreenshotUrl('');
        setPkrScreenshotFp(null);
        setDuplicateAlertMsg(msg);
      }
      onNotify(msg, 'error');
    } finally {
      submitProofRef.current = false;
      setSubmittingProof(false);
    }
  };

  const handleReleaseClaimedOrder = useCallback(async () => {
    if (!releaseConfirmOrder || releasingOrder || releaseRef.current) return;
    releaseRef.current = true;
    setReleasingOrder(true);
    try {
      await releaseTradeOrder(releaseConfirmOrder.id, user.phone, false);
      if (activeOrder?.id === releaseConfirmOrder.id) setActiveOrder(null);
      setReleaseConfirmOrder(null);
      onNotify('Order cancelled and moved to Cancelled history.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to cancel.', 'error');
    } finally {
      releaseRef.current = false;
      setReleasingOrder(false);
    }
  }, [activeOrder?.id, onNotify, releaseConfirmOrder, releasingOrder, user.phone]);

  // USDT BEP-20 calculations ($100+ gets extra +$4 / 1,196 PKR at 299 rate)
  const parsedUsdt = Math.max(0, Number(usdtAmountInput) || 0);
  const resolvedUsdtRate = Number(settings.usdtRate || 299);
  const usdtCalc = useMemo(
    () =>
      pendingUsdtDeposit
        ? calculateUsdtDepositReward(
            Number(pendingUsdtDeposit.amountUsdt || 0),
            resolvedUsdtRate
          )
        : calculateUsdtDepositReward(parsedUsdt, resolvedUsdtRate),
    [pendingUsdtDeposit, parsedUsdt, resolvedUsdtRate]
  );

  const handleConfirmUsdtStep1 = (e: React.FormEvent) => {
    e.preventDefault();
    if (confirmingUsdt) return;
    if (hasPendingOrderLock) {
      onNotify('You already have a pending order. Cancel or complete it first.', 'error');
      return;
    }
    if (parsedUsdt < MIN_USDT_DEPOSIT) {
      onNotify(`Minimum USDT (BEP-20) deposit is ${MIN_USDT_DEPOSIT} USDT.`, 'error');
      return;
    }
    setUsdtStep1ConfirmOpen(true);
  };

  const executeConfirmUsdtStep1 = async () => {
    if (confirmingUsdt || usdtStep1Ref.current) return;
    usdtStep1Ref.current = true;
    setConfirmingUsdt(true);
    try {
      await confirmUsdtDepositOrder({
        user,
        amountUsdt: parsedUsdt,
        usdtRate: resolvedUsdtRate,
      });
      setUsdtStep1ConfirmOpen(false);
      setUsdtTxId('');
      setUsdtScreenshot('');
      setUsdtScreenshotFp(null);
      setDuplicateAlertMsg(null);
      onNotify(
        'USDT order confirmed (Processing)! Send to the revealed BEP-20 address and upload TxID + Screenshot.'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not confirm USDT deposit.', 'error');
    } finally {
      usdtStep1Ref.current = false;
      setConfirmingUsdt(false);
    }
  };

  const handleSubmitUsdtStep2Proof = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingUsdtDeposit || submittingUsdtProof || usdtProofRef.current) return;
    if (!usdtTxId.trim()) {
      onNotify('Transaction Hash / TxID is required.', 'error');
      return;
    }
    if (!usdtScreenshot) {
      onNotify('Payment Screenshot is required.', 'error');
      return;
    }
    setUsdtProofConfirmOpen(true);
  };

  const executeSubmitUsdtStep2Proof = async () => {
    if (!pendingUsdtDeposit || submittingUsdtProof || usdtProofRef.current) return;
    usdtProofRef.current = true;
    setSubmittingUsdtProof(true);
    try {
      await submitUsdtDepositProof({
        depositId: pendingUsdtDeposit.id,
        user,
        txId: usdtTxId,
        screenshotUrl: usdtScreenshot,
        fingerprint: usdtScreenshotFp || undefined,
      });
      setUsdtProofConfirmOpen(false);
      setUsdtTxId('');
      setUsdtScreenshot('');
      setUsdtScreenshotFp(null);
      setDuplicateAlertMsg(null);
      onNotify('USDT TxID & Screenshot submitted! Status: Processing for verification.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not submit proof.';
      if (err instanceof DuplicateScreenshotError || /already submitted/i.test(msg)) {
        setUsdtProofConfirmOpen(false);
        setUsdtTxId('');
        setUsdtScreenshot('');
        setUsdtScreenshotFp(null);
        setDuplicateAlertMsg(msg);
      }
      onNotify(msg, 'error');
    } finally {
      usdtProofRef.current = false;
      setSubmittingUsdtProof(false);
    }
  };

  const copyText = (text: string, label: string) => {
    try {
      void navigator.clipboard.writeText(text);
      onNotify(`${label} copied.`);
    } catch {
      onNotify(text, 'info');
    }
  };

  const activeOrderReward = resolvedActiveOrder
    ? calculateBuyReward(resolvedActiveOrder.amount)
    : null;

  const executeCancelPendingDep = useCallback(async () => {
    if (!cancelDepConfirm || cancellingDep || cancelDepRef.current) return;
    cancelDepRef.current = true;
    setCancellingDep(true);
    try {
      await cancelPendingDeposit(cancelDepConfirm.id, user.phone, false);
      setCancelDepConfirm(null);
      onNotify('Pending deposit cancelled.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to cancel deposit.', 'error');
    } finally {
      cancelDepRef.current = false;
      setCancellingDep(false);
    }
  }, [cancelDepConfirm, cancellingDep, onNotify, user.phone]);

  const releaseDetails = useMemo(
    () =>
      releaseConfirmOrder
        ? [
            {
              label: 'Amount',
              value: `${releaseConfirmOrder.amount.toLocaleString()} PKR`,
              mono: true,
              accent: true,
            },
            { label: 'Channel', value: releaseConfirmOrder.walletTag },
          ]
        : [],
    [releaseConfirmOrder]
  );

  const cancelDepDetails = useMemo(
    () =>
      cancelDepConfirm
        ? [
            {
              label: 'Amount',
              value: `${cancelDepConfirm.amountPkr.toLocaleString()} PKR`,
              mono: true,
              accent: true,
            },
            { label: 'TxID', value: cancelDepConfirm.tid, mono: true },
          ]
        : [],
    [cancelDepConfirm]
  );

  const pendingClaimDetails = useMemo(
    () =>
      pendingClaimConfirm
        ? [
            {
              label: 'Order Amount',
              value: `${pendingClaimConfirm.amount.toLocaleString()} PKR`,
              mono: true,
              accent: true,
            },
            { label: 'Payment Channel', value: pendingClaimConfirm.walletTag },
            {
              label: 'Estimated Bonus',
              value: `+${calculateBuyReward(pendingClaimConfirm.amount).rewardPkr.toFixed(2)} PKR (${calculateBuyReward(pendingClaimConfirm.amount).ratePercent.toFixed(2)}%)`,
              mono: true,
            },
          ]
        : [],
    [pendingClaimConfirm]
  );

  const pkrProofDetails = useMemo(
    () =>
      resolvedActiveOrder
        ? [
            {
              label: 'Amount Paid',
              value: `${resolvedActiveOrder.amount.toLocaleString()} PKR`,
              mono: true,
              accent: true,
            },
            {
              label: 'Recipient Account',
              value: `${resolvedActiveOrder.walletTag} · ${resolvedActiveOrder.accountNumber || ''}`,
              mono: true,
            },
            { label: 'Transaction ID (TID)', value: paymentTxId.trim(), mono: true },
            { label: 'Screenshot', value: screenshotUrl ? 'Attached' : 'Missing' },
          ]
        : [],
    [paymentTxId, resolvedActiveOrder, screenshotUrl]
  );

  const usdtStep1Details = useMemo(
    () => [
      {
        label: 'USDT Amount',
        value: `${parsedUsdt} USDT`,
        mono: true,
        accent: true,
      },
      {
        label: 'Exchange Rate',
        value: `1 USDT = ${resolvedUsdtRate} PKR`,
        mono: true,
      },
      {
        label: 'Principal + Rewards',
        value: `${usdtCalc.totalCreditPkr.toLocaleString()} PKR`,
        mono: true,
      },
    ],
    [parsedUsdt, resolvedUsdtRate, usdtCalc.totalCreditPkr]
  );

  const usdtProofDetails = useMemo(
    () =>
      pendingUsdtDeposit
        ? [
            {
              label: 'Confirmed Deposit',
              value: `${pendingUsdtDeposit.amountUsdt} USDT (${pendingUsdtDeposit.amountPkr.toLocaleString()} PKR)`,
              mono: true,
              accent: true,
            },
            { label: 'TxID / Hash', value: usdtTxId.trim(), mono: true },
            { label: 'Screenshot', value: usdtScreenshot ? 'Attached' : 'Missing' },
          ]
        : [],
    [pendingUsdtDeposit, usdtScreenshot, usdtTxId]
  );

  const closeReleaseModal = useCallback(() => {
    if (!releasingOrder) setReleaseConfirmOrder(null);
  }, [releasingOrder]);

  const closeCancelDepModal = useCallback(() => {
    if (!cancellingDep) setCancelDepConfirm(null);
  }, [cancellingDep]);

  const closePendingClaimModal = useCallback(() => {
    if (!submittingClaim) setPendingClaimConfirm(null);
  }, [submittingClaim]);

  const closePkrProofModal = useCallback(() => {
    if (!submittingProof) setPkrProofConfirmOpen(false);
  }, [submittingProof]);

  const closeUsdtStep1Modal = useCallback(() => {
    if (!confirmingUsdt) setUsdtStep1ConfirmOpen(false);
  }, [confirmingUsdt]);

  const closeUsdtProofModal = useCallback(() => {
    if (!submittingUsdtProof) setUsdtProofConfirmOpen(false);
  }, [submittingUsdtProof]);

  return (
    <div className="space-y-5">
      {/* Header & Top Mode Switch: PKR FIRST, USDT SECOND */}
      <div className="fintech-card rounded-3xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-lg sm:text-xl font-display font-bold text-[#1f1216]">
              {texts?.buyTitle || 'Buy Orders'}
            </h1>
            <p className="text-xs text-[#7d5c65] mt-0.5">
              Earn 2.00% to 4.00% tiered bonus on every verified buy order.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 bg-[#fbf5f6] border border-[#f2e4e7] rounded-2xl w-full sm:w-auto sm:min-w-[300px]">
            <button
              type="button"
              onClick={() => setBuyMode('pkr')}
              className={`h-10 px-4 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
                buyMode === 'pkr'
                  ? 'bg-[#c81e3a] text-white shadow-xs'
                  : 'text-[#7d5c65] hover:text-[#1f1216]'
              }`}
            >
              {texts?.pkrTabLabel || 'PKR (PKR Orders)'}
            </button>
            <button
              type="button"
              onClick={() => setBuyMode('usdt')}
              className={`h-10 px-4 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
                buyMode === 'usdt'
                  ? 'bg-[#c81e3a] text-white shadow-xs'
                  : 'text-[#7d5c65] hover:text-[#1f1216]'
              }`}
            >
              {texts?.usdtTabLabel || 'USDT (BEP-20)'}
            </button>
          </div>
        </div>

        {onOpenDailyTasks && (
          <div className="rounded-2xl bg-gradient-to-r from-rose-50 to-amber-50 border border-[#f2d4da] px-3.5 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Gift className="w-4 h-4 text-[#c81e3a] shrink-0" />
              <p className="text-xs text-[#4b3138] truncate">
                <strong className="text-[#1f1216]">Daily Tasks Bonus:</strong> Complete 10–50 Buy
                orders or 50–1000 USDT deposits to receive extra cash rewards!
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenDailyTasks}
              className="h-8 px-3 rounded-xl bg-[#c81e3a] hover:bg-[#a9162f] text-white text-[11px] font-bold flex items-center gap-1 shrink-0"
            >
              <span>Tasks</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>

      {duplicateAlertMsg && (
        <div
          role="alert"
          className="bg-rose-50 border-2 border-[#c81e3a] rounded-2xl p-4 flex items-start justify-between gap-3 shadow-xs"
        >
          <div className="flex items-start gap-2.5">
            <Ban className="w-5 h-5 text-[#c81e3a] shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="text-xs sm:text-sm font-display font-extrabold text-[#c81e3a]">
                Already Submitted
              </p>
              <p className="text-xs text-[#4b3138]">{duplicateAlertMsg}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDuplicateAlertMsg(null)}
            aria-label="Dismiss duplicate alert"
            className="p-1.5 rounded-lg hover:bg-rose-100 text-[#c81e3a] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Mode 1: PKR Orders (Default First Tab) */}
      {buyMode === 'pkr' && (
        <div className="space-y-4">
          {/* 5 Range Boxes (>500 PKR minimum; 500 - 2K capped at 10-12 weighted orders) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {PKR_ORDER_RANGES.map((range) => {
              const isSelected = selectedRange === range.id;
              const sampleReward = calculateBuyReward(range.min);
              const liveCount = rangeLiveCounts[range.id] ?? getExpectedRangePoolTarget(range.id);
              const countBadge =
                range.id === '500-2k'
                  ? `${liveCount} Orders`
                  : liveCount >= 25
                  ? '25+ Orders'
                  : `${liveCount} Orders`;
              return (
                <button
                  key={range.id}
                  type="button"
                  onClick={() => handleSelectRange(range.id)}
                  className={`tap-card rounded-2xl p-3.5 text-left border transition-colors ${
                    isSelected
                      ? 'bg-[#c81e3a] text-white border-[#c81e3a] shadow-md shadow-[#c81e3a]/20'
                      : 'bg-white text-[#1f1216] border-[#f2e4e7] hover:border-[#c81e3a]/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        isSelected
                          ? 'bg-white/20 text-white'
                          : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      }`}
                    >
                      {countBadge}
                    </span>
                  </div>
                  <p className="mt-2 text-sm sm:text-base font-display font-extrabold font-mono-num">
                    {range.label}
                  </p>
                  <p
                    className={`text-[11px] font-mono-num mt-0.5 ${
                      isSelected ? 'text-rose-100' : 'text-[#c81e3a] font-semibold'
                    }`}
                  >
                    {sampleReward.ratePercent.toFixed(2)}% Reward
                  </p>
                </button>
              );
            })}
          </div>

          {/* Feed Controls & Shuffle/Refresh */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-1">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-[#1f1216]">
                Range: {PKR_ORDER_RANGES.find((r) => r.id === selectedRange)?.label} PKR
              </span>
            </div>

            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={refreshing}
              className="h-10 px-4 rounded-xl bg-white border border-[#ebd7dc] hover:bg-[#fbf5f6] text-xs font-semibold text-[#c81e3a] flex items-center gap-2"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh &amp; New Top Orders</span>
            </button>
          </div>

          {/* Payment Channels Availability Status Strip (marks OFF methods & displays Admin reason) */}
          <div className="fintech-card rounded-2xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-bold text-[#1f1216]">
                Payment Channels Availability
              </span>
              {channelStatuses.some((c) => !c.isAvailable) && (
                <span className="text-[11px] font-semibold text-[#c81e3a]">
                  Notice: {unavailableReason}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {channelStatuses.map((ch) => (
                <div
                  key={ch.key}
                  className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-xs ${
                    ch.isAvailable
                      ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                      : 'bg-slate-50 border-slate-200 text-slate-600 opacity-85'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-bold truncate">{ch.label}</p>
                    {!ch.isAvailable && (
                      <p className="text-[11px] text-[#c81e3a] font-medium truncate">
                        {unavailableReason}
                      </p>
                    )}
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                      ch.isAvailable
                        ? 'bg-emerald-700 text-white'
                        : 'bg-slate-300 text-slate-700'
                    }`}
                  >
                    {ch.isAvailable ? 'ON' : 'OFF'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {!hasAnyActiveBuyChannel && (
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-center gap-3 text-xs text-[#4b3138]">
              <Ban className="w-5 h-5 text-[#c81e3a] shrink-0" />
              <div>
                <p className="font-bold text-[#c81e3a]">All PKR Buy Payment Methods Are OFF</p>
                <p>{unavailableReason}</p>
              </div>
            </div>
          )}

          {myClaimedOrderInFeed && (
            <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <span className="text-[11px] font-bold uppercase tracking-wide text-amber-900 block">
                  Your Active Claimed Order · {myClaimedOrderInFeed.orderNumber || myClaimedOrderInFeed.id}
                </span>
                <p className="text-base font-display font-extrabold font-mono-num text-[#1f1216]">
                  {myClaimedOrderInFeed.amount.toLocaleString()} PKR · {myClaimedOrderInFeed.walletTag}
                </p>
                {!hasCompleteOrderProof(myClaimedOrderInFeed) &&
                  getClaimExpiresAtMs(myClaimedOrderInFeed) > 0 && (
                    <p className="text-xs font-semibold text-[#c81e3a] flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" />
                      <span>Submit Screenshot &amp; TID within</span>
                      <span className="font-mono-num font-bold">
                        <ProofCountdownText
                          expiresAtMs={getClaimExpiresAtMs(myClaimedOrderInFeed)}
                        />
                      </span>
                    </p>
                  )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setActiveOrder(
                      applyBuyPaymentAccountToOrder(
                        myClaimedOrderInFeed,
                        settings.buyPaymentAccounts
                      )
                    )
                  }
                  className="h-10 px-4 rounded-xl bg-amber-900 hover:bg-amber-950 text-white text-xs font-semibold"
                >
                  Pay &amp; Upload Proof
                </button>
                <button
                  type="button"
                  onClick={() => setReleaseConfirmOrder(myClaimedOrderInFeed)}
                  className="h-10 px-3.5 rounded-xl bg-white border border-rose-200 text-xs font-semibold text-[#c81e3a] hover:bg-rose-50"
                >
                  Cancel Order
                </button>
              </div>
            </div>
          )}

          {/* PKR Order Cards Grid (Paginated for instant mobile speed — NO numbers/titles on un-claimed cards) */}
          {visibleOrders.length === 0 ? (
            <div className="fintech-card rounded-2xl p-8 text-center space-y-1.5">
              <p className="text-sm font-bold text-[#1f1216]">
                0 Orders Available in this Range
              </p>
              <p className="text-xs text-[#7d5c65]">
                {selectedRange === '500-2k'
                  ? 'All available 500 - 2K orders have been claimed or completed. Please check higher ranges (2K - 5K, 5K - 10K, 10K - 25K, 25K+) or check back later.'
                  : 'No open orders are currently in this range. Tap Refresh or select another range above.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {visibleOrders.map((order) => {
                const methodAvailable = order.isSyntheticPool
                  ? hasAnyActiveBuyChannel
                  : isBuyOrderMethodAvailable(order, settings.buyPaymentAccounts);
                return (
                  <BuyOrderCard
                    key={order.id}
                    order={order}
                    userKey={userKey}
                    submittingClaim={submittingClaim}
                    methodAvailable={methodAvailable}
                    unavailableReason={unavailableReason}
                    claimLabel={texts?.claimOrderLabel || 'Claim purchase order'}
                    onClaim={handleRequestClaimOrder}
                    onOpenProof={setActiveOrder}
                    onRelease={setReleaseConfirmOrder}
                  />
                );
              })}
            </div>
          )}

          {visibleCount < currentFeed.length && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => Math.min(currentFeed.length, c + 20))}
                className="h-11 px-6 rounded-xl bg-white border border-[#ebd7dc] hover:bg-[#fbf5f6] text-xs font-semibold text-[#c81e3a]"
              >
                Show More Orders
              </button>
            </div>
          )}
        </div>
      )}

      {/* Mode 2: Two-Step USDT (BEP-20) Deposit Desk + $100+ Extra $4 (1,196 PKR) Bonus */}
      {buyMode === 'usdt' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 fintech-card rounded-3xl p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-display font-bold text-[#1f1216]">
                  USDT (BEP-20) Deposit
                </h2>
                <p className="text-xs text-[#7d5c65]">
                  Network: <span className="font-semibold text-[#1f1216]">{settings.usdtNetwork}</span> · Fixed Rate{' '}
                  <span className="font-mono-num font-bold text-[#c81e3a]">
                    1 USDT = {resolvedUsdtRate} PKR
                  </span>
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-700 shrink-0">
                $100+ = +$4 (1,196 PKR)
              </span>
            </div>

            {!pendingUsdtDeposit ? (
              /* STEP 1: Enter USDT Amount & Click Confirm BEFORE revealing BEP-20 Address */
              <form onSubmit={handleConfirmUsdtStep1} className="space-y-4">
                <div className="bg-[#fbf5f6] border border-[#f2e4e7] rounded-2xl p-4 flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-white border border-[#ebd7dc] text-[#c81e3a] flex items-center justify-center shrink-0">
                    <Lock className="w-4 h-4" />
                  </div>
                  <div className="text-xs text-[#4b3138]">
                    <p className="font-bold text-[#1f1216]">
                      Step 1 of 2 — Confirm USDT Amount First
                    </p>
                    <p className="text-[#7d5c65] mt-0.5">
                      Enter the USDT amount below and click <strong>Confirm</strong> to generate your Processing deposit record and reveal the BEP-20 Deposit Wallet Address.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#4b3138] mb-1.5">
                      USDT Amount (BEP-20 · Min {MIN_USDT_DEPOSIT} USDT) *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={MIN_USDT_DEPOSIT}
                      required
                      value={usdtAmountInput}
                      onChange={(e) => setUsdtAmountInput(e.target.value)}
                      placeholder={`Min ${MIN_USDT_DEPOSIT}`}
                      className="w-full h-11 px-3.5 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-sm font-mono-num text-[#1f1216] focus:outline-none focus:border-[#c81e3a]"
                    />
                  </div>
                  <div className="bg-[#fbf5f6] border border-[#f2e4e7] rounded-xl p-3 flex flex-col justify-center">
                    <span className="text-[11px] text-[#7d5c65]">PKR Principal + Rewards</span>
                    <span className="text-sm font-bold font-mono-num text-[#1f1216]">
                      {usdtCalc.principalPkr.toLocaleString()} PKR
                    </span>
                    <span className="text-xs font-semibold font-mono-num text-emerald-700">
                      +{usdtCalc.ratePercent.toFixed(2)}% (+{usdtCalc.baseRewardPkr.toFixed(2)} PKR)
                      {usdtCalc.extraBonusPkr > 0
                        ? ` + $${usdtCalc.extraBonusUsdt} (${usdtCalc.extraBonusPkr.toLocaleString()} PKR)`
                        : ''}
                    </span>
                  </div>
                </div>

                {usdtCalc.extraBonusPkr > 0 ? (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 text-xs text-emerald-900 flex items-center justify-between gap-2">
                    <span className="font-bold">
                      $100+ USDT Extra Bonus Applied: +${usdtCalc.extraBonusUsdt} USDT
                    </span>
                    <span className="font-mono-num font-extrabold text-emerald-700">
                      +{usdtCalc.extraBonusPkr.toLocaleString()} PKR
                    </span>
                  </div>
                ) : (
                  <p className="text-[11px] text-[#7d5c65]">
                    Tip: Deposit <strong>100 USDT or more</strong> to automatically unlock an extra{' '}
                    <strong className="text-emerald-700">+$4 (1,196 PKR)</strong> bonus reward!
                  </p>
                )}

                {hasPendingOrderLock && (
                  <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 text-xs text-amber-900 font-semibold">
                    You already have a pending PKR order. Complete or cancel it first.
                  </div>
                )}

                <button
                  type="submit"
                  disabled={confirmingUsdt || parsedUsdt < MIN_USDT_DEPOSIT || hasPendingOrderLock}
                  className="tap-ripple w-full h-12 rounded-xl bg-[#c81e3a] hover:bg-[#a9162f] text-white text-sm font-semibold disabled:opacity-60"
                >
                  {confirmingUsdt
                    ? 'Confirming...'
                    : parsedUsdt < MIN_USDT_DEPOSIT
                    ? `Enter at least ${MIN_USDT_DEPOSIT} USDT`
                    : `Confirm (${parsedUsdt} USDT = ${usdtCalc.totalCreditPkr.toLocaleString()} PKR Credit)`}
                </button>
              </form>
            ) : (
              /* STEP 2: Confirmed (Processing) -> Reveal BEP-20 Address + Mandatory TxID & Screenshot */
              <div className="space-y-4">
                <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
                      <Clock className="w-4 h-4" />
                      <span>
                        {pendingUsdtDeposit.proofSubmitted
                          ? 'Proof Submitted — Under Verification'
                          : 'Order Confirmed — Send USDT & Upload Proof'}
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded-md bg-amber-200/80 text-amber-950 text-[11px] font-bold">
                      Processing
                    </span>
                  </div>
                  <div className="text-xs text-amber-950 font-mono-num space-y-1">
                    <p>
                      Confirmed: <strong>{pendingUsdtDeposit.amountUsdt} USDT</strong> (
                      {pendingUsdtDeposit.amountPkr.toLocaleString()} PKR) · Total Reward: +
                      {pendingUsdtDeposit.rewardPkr.toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}{' '}
                      PKR
                      {(pendingUsdtDeposit.extraBonusPkr || 0) > 0
                        ? ` (Includes +$${pendingUsdtDeposit.extraBonusUsdt || 4} / ${Number(
                            pendingUsdtDeposit.extraBonusPkr
                          ).toLocaleString()} PKR Extra Bonus)`
                        : ''}
                    </p>
                  </div>
                  {!hasCompleteProof(pendingUsdtDeposit) && usdtExpiresAtMs > 0 && (
                    <div className="mt-2 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 flex items-center justify-between gap-2 text-xs text-[#c81e3a]">
                      <span className="font-semibold">
                        Upload TxID &amp; Screenshot within 15 minutes or order auto-cancels:
                      </span>
                      <span className="font-mono-num font-extrabold shrink-0">
                        <ProofCountdownText expiresAtMs={usdtExpiresAtMs} />
                      </span>
                    </div>
                  )}
                </div>

                {/* Revealed BEP-20 Deposit Wallet Address */}
                <div className="bg-[#fbf5f6] border border-[#f2e4e7] rounded-2xl p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#4b3138]">
                      BEP-20 Deposit Wallet Address
                    </span>
                    <span className="font-mono-num text-[#c81e3a] font-bold">BSC / BEP-20 Only</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 bg-white border border-[#ebd7dc] rounded-xl px-3 py-2.5">
                    <span className="text-xs font-mono-num text-[#1f1216] break-all">
                      {settings.usdtDepositAddress}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText(settings.usdtDepositAddress, 'BEP-20 Address')}
                      className="h-9 px-3 rounded-lg bg-[#fbf5f6] hover:bg-[#f2e4e7] text-xs font-semibold text-[#c81e3a] flex items-center gap-1 shrink-0"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </button>
                  </div>
                </div>

                {pendingUsdtDeposit.proofSubmitted ? (
                  <div className="bg-[#fbf5f6] border border-[#f2e4e7] rounded-2xl p-4 space-y-3">
                    <p className="text-xs font-mono-num text-[#1f1216] break-all">
                      <strong>TxID / Hash:</strong> {pendingUsdtDeposit.tid}
                    </p>
                    {pendingUsdtDeposit.screenshotUrl && (
                      <img
                        src={pendingUsdtDeposit.screenshotUrl}
                        alt="Submitted USDT proof"
                        className="max-h-44 rounded-xl border border-[#ebd7dc] object-contain bg-white"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => setCancelDepConfirm(pendingUsdtDeposit)}
                      className="h-10 px-4 rounded-xl bg-white border border-rose-300 text-xs font-semibold text-[#c81e3a] hover:bg-rose-50"
                    >
                      Cancel Pending Deposit
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleSubmitUsdtStep2Proof} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#4b3138] mb-1.5">
                        Transaction Hash / TxID *
                      </label>
                      <input
                        type="text"
                        required
                        value={usdtTxId}
                        onChange={(e) => setUsdtTxId(e.target.value)}
                        placeholder="0x... or Transaction Reference"
                        className="w-full h-11 px-3.5 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-sm font-mono-num text-[#1f1216] focus:outline-none focus:border-[#c81e3a]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#4b3138] mb-1.5">
                        Payment Screenshot *
                      </label>
                      <label className="flex items-center justify-center gap-2 h-11 px-4 rounded-xl border border-dashed border-[#c81e3a]/50 bg-[#fbf5f6] hover:bg-[#f4e6e9] text-xs font-semibold text-[#c81e3a] cursor-pointer">
                        <Upload className="w-4 h-4" />
                        <span>
                          {uploadingImg
                            ? 'Processing image...'
                            : usdtScreenshot
                            ? 'Screenshot Ready — Tap to Replace'
                            : 'Upload Transfer Screenshot (Required)'}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => void handleScreenshotPick(e, 'usdt')}
                        />
                      </label>
                      {usdtScreenshot && (
                        <img
                          src={usdtScreenshot}
                          alt="USDT deposit proof"
                          className="mt-2 h-32 rounded-xl border border-[#ebd7dc] object-contain bg-[#fbf5f6]"
                        />
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setCancelDepConfirm(pendingUsdtDeposit)}
                        className="h-11 rounded-xl border border-rose-300 text-xs sm:text-sm font-semibold text-[#c81e3a] hover:bg-rose-50"
                      >
                        Cancel Order
                      </button>
                      <button
                        type="submit"
                        disabled={
                          submittingUsdtProof ||
                          uploadingImg ||
                          !usdtTxId.trim() ||
                          !usdtScreenshot
                        }
                        className="tap-ripple h-11 rounded-xl bg-[#c81e3a] hover:bg-[#a9162f] text-white text-xs sm:text-sm font-semibold disabled:opacity-50"
                      >
                        {submittingUsdtProof ? 'Submitting...' : 'Submit Payment'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>

          {/* Wrong-Transfer Warning + Calculation Summary */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-rose-50 border border-rose-200 rounded-3xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-[#c81e3a]">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <h3 className="text-sm font-display font-bold">
                  Wrong-Transfer &amp; Network Warning
                </h3>
              </div>
              <p className="text-xs text-[#4b3138] leading-relaxed">
                {warnings?.wrongTransferWarningEn}
              </p>
              <p className="text-xs text-[#4b3138] font-urdu border-t border-rose-200 pt-2.5">
                {warnings?.wrongTransferWarningUr}
              </p>
            </div>

            <div className="fintech-card rounded-3xl p-5 space-y-2.5 text-xs">
              <div className="flex items-center gap-2 font-bold text-[#1f1216] text-sm">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>Deposit Breakdown</span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#f2e4e7]">
                <span className="text-[#7d5c65]">Purchase Principal</span>
                <span className="font-mono-num font-bold text-[#1f1216]">
                  {usdtCalc.principalPkr.toLocaleString()} PKR
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#f2e4e7]">
                <span className="text-[#7d5c65]">
                  Tiered Reward ({usdtCalc.ratePercent.toFixed(2)}%)
                </span>
                <span className="font-mono-num font-bold text-emerald-700">
                  +{usdtCalc.baseRewardPkr.toFixed(2)} PKR
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#f2e4e7]">
                <span className="text-[#7d5c65]">$100+ Extra Bonus (+$4)</span>
                <span
                  className={`font-mono-num font-bold ${
                    usdtCalc.extraBonusPkr > 0 ? 'text-emerald-700' : 'text-[#8f6c75]'
                  }`}
                >
                  {usdtCalc.extraBonusPkr > 0
                    ? `+${usdtCalc.extraBonusPkr.toLocaleString()} PKR (+$${usdtCalc.extraBonusUsdt})`
                    : '$100+ unlocks +1,196 PKR'}
                </span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-[#7d5c65]">Total Balance Credit</span>
                <span className="font-mono-num font-bold text-[#c81e3a]">
                  {usdtCalc.totalCreditPkr.toLocaleString()} PKR
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PKR Order Payment & Screenshot Upload Modal */}
      {resolvedActiveOrder && activeOrderReward && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 modal-backdrop-enter"
        >
          <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border border-[#f2e4e7] shadow-2xl p-5 sm:p-6 max-h-[92vh] overflow-y-auto sheet-slide-up space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold text-[#c81e3a]">
                  Claimed PKR Order · {resolvedActiveOrder.walletTag}
                </p>
                <h3 className="text-lg font-display font-bold text-[#1f1216]">
                  Pay {resolvedActiveOrder.amount.toLocaleString()} PKR
                </h3>
                <p className="text-xs font-mono-num text-emerald-700 font-semibold">
                  Reward: {activeOrderReward.ratePercent.toFixed(2)}% (+
                  {activeOrderReward.rewardPkr.toFixed(2)} PKR to Today&apos;s Income)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveOrder(null)}
                aria-label="Close payment modal"
                className="p-2 rounded-xl hover:bg-[#fbf5f6] text-[#7d5c65]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Recipient Wallet Info (Live synced with Admin Buy Payment Accounts) */}
            <div className="bg-[#fbf5f6] border border-[#f2e4e7] rounded-2xl p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#7d5c65]">Payment Method</span>
                <span className="font-bold text-[#1f1216]">
                  {resolvedActiveOrder.walletTag || resolvedActiveOrder.bankName}
                  {resolvedActiveOrder.bankName &&
                  resolvedActiveOrder.walletTag &&
                  resolvedActiveOrder.bankName.toLowerCase() !==
                    resolvedActiveOrder.walletTag.toLowerCase()
                    ? ` (${resolvedActiveOrder.bankName})`
                    : ''}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#7d5c65]">Account Title</span>
                <span className="font-bold text-[#1f1216]">
                  {resolvedActiveOrder.accountTitle || 'Unlimited Pay Official'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#7d5c65]">Account Number</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono-num font-bold text-[#c81e3a]">
                    {resolvedActiveOrder.accountNumber || '03041732959'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      copyText(resolvedActiveOrder.accountNumber || '', 'Account Number')
                    }
                    className="px-2 py-1 rounded-lg bg-white border border-[#ebd7dc] text-[11px] font-semibold flex items-center gap-1"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Copy</span>
                  </button>
                </div>
              </div>
            </div>

            {/* 15-Minute Proof Submission Countdown */}
            {!hasCompleteOrderProof(resolvedActiveOrder) && getClaimExpiresAtMs(resolvedActiveOrder) > 0 && (
              <div className="bg-amber-50 border border-amber-300 rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 text-amber-950 min-w-0">
                  <Clock className="w-4 h-4 text-[#c81e3a] shrink-0" />
                  <span className="font-semibold leading-snug">
                    Submit BOTH Screenshot &amp; TID within 15 minutes or order auto-cancels
                  </span>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-[#c81e3a] text-white font-mono-num font-extrabold shrink-0">
                  <ProofCountdownText expiresAtMs={getClaimExpiresAtMs(resolvedActiveOrder)} />
                </span>
              </div>
            )}

            {/* Wrong Transfer Warning */}
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3 text-[11px] text-[#4b3138] space-y-1">
              <p className="font-bold text-[#c81e3a] flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Send exact {resolvedActiveOrder.amount.toLocaleString()} PKR only</span>
              </p>
              <p>{warnings?.wrongTransferWarningEn}</p>
            </div>

            <form onSubmit={handleSubmitPkrPayment} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1.5">
                  Payment Screenshot *
                </label>
                <label className="flex flex-col items-center justify-center gap-1.5 py-4 px-4 rounded-2xl border-2 border-dashed border-[#c81e3a]/40 bg-[#fbf5f6] hover:bg-[#f4e6e9] cursor-pointer text-center">
                  {screenshotUrl ? (
                    <CheckCircle2 className="w-6 h-6 text-emerald-600" />
                  ) : (
                    <ImageIcon className="w-6 h-6 text-[#c81e3a]" />
                  )}
                  <span className="text-xs font-semibold text-[#1f1216]">
                    {uploadingImg
                      ? 'Compressing screenshot...'
                      : screenshotUrl
                      ? 'Screenshot Ready — Tap to Replace'
                      : 'Tap to Upload Payment Screenshot (Required)'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleScreenshotPick(e, 'pkr')}
                  />
                </label>
                {screenshotUrl && (
                  <img
                    src={screenshotUrl}
                    alt="Uploaded payment proof"
                    className="mt-2.5 w-full max-h-48 object-contain rounded-xl border border-[#ebd7dc] bg-[#fbf5f6]"
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4b3138] mb-1.5">
                  Transaction ID / TID *
                </label>
                <input
                  type="text"
                  required
                  value={paymentTxId}
                  onChange={(e) => setPaymentTxId(e.target.value)}
                  placeholder="Enter exact TID / Reference ID"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#fbf5f6] border border-[#ebd7dc] text-sm font-mono-num text-[#1f1216] focus:outline-none focus:border-[#c81e3a]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setReleaseConfirmOrder(resolvedActiveOrder)}
                  className="h-11 rounded-xl border border-[#ebd7dc] text-xs sm:text-sm font-semibold text-[#c81e3a] hover:bg-rose-50"
                >
                  Cancel Order
                </button>
                <button
                  type="submit"
                  disabled={
                    submittingProof || uploadingImg || !screenshotUrl || !paymentTxId.trim()
                  }
                  className="h-11 rounded-xl bg-[#c81e3a] hover:bg-[#a9162f] text-white text-xs sm:text-sm font-semibold disabled:opacity-50"
                >
                  {submittingProof ? 'Submitting...' : 'Submit Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Release / Cancel Claimed Order Confirmation */}
      <ActionConfirmModal
        open={Boolean(releaseConfirmOrder)}
        title="Cancel claimed PKR order?"
        subtitle="Cancelling releases this order and records it as Cancelled in your history."
        badgeText="Cancel Order"
        details={releaseDetails}
        confirmLabel="Yes, Cancel Order"
        cancelLabel="Keep Order"
        busy={releasingOrder}
        onConfirm={() => void handleReleaseClaimedOrder()}
        onCancel={closeReleaseModal}
      />

      {/* Cancel Pending USDT Deposit Confirmation */}
      <ActionConfirmModal
        open={Boolean(cancelDepConfirm)}
        title="Cancel pending deposit?"
        subtitle="Cancelling removes your pending hold immediately."
        badgeText="Cancel Pending"
        details={cancelDepDetails}
        confirmLabel="Yes, Cancel"
        cancelLabel="Keep Pending"
        busy={cancellingDep}
        onConfirm={() => void executeCancelPendingDep()}
        onCancel={closeCancelDepModal}
      />

      {/* Claim PKR Buy Order Confirmation */}
      <ActionConfirmModal
        open={Boolean(pendingClaimConfirm)}
        tone="primary"
        badgeText="Confirm Buy Order"
        title="Claim this PKR purchase order?"
        subtitle="Confirming locks this order for your account and reveals the receiving account details so you can pay and upload your TID."
        details={pendingClaimDetails}
        note="Only one active pending order is allowed at a time. Make sure you are ready to send the exact amount."
        confirmLabel="Confirm & Claim Order"
        cancelLabel="Cancel"
        busy={submittingClaim}
        onConfirm={() => void executeClaimOrder()}
        onCancel={closePendingClaimModal}
      />

      {/* Submit PKR Order Payment Proof Confirmation */}
      <ActionConfirmModal
        open={pkrProofConfirmOpen && Boolean(resolvedActiveOrder)}
        tone="primary"
        badgeText="Verify Payment Proof"
        title="Submit PKR payment proof?"
        subtitle="Please confirm the transferred amount, receiving account, and Transaction ID (TID) match your receipt."
        details={pkrProofDetails}
        note="Once submitted, your request enters Processing for verification."
        confirmLabel="Confirm & Submit"
        cancelLabel="Review Proof"
        busy={submittingProof}
        onConfirm={() => void executeSubmitPkrPayment()}
        onCancel={closePkrProofModal}
      />

      {/* Confirm USDT (BEP-20) Deposit Step 1 */}
      <ActionConfirmModal
        open={usdtStep1ConfirmOpen}
        tone="primary"
        badgeText="USDT (BEP-20) Deposit"
        title="Confirm BEP-20 USDT deposit order?"
        subtitle="Confirming creates a Processing deposit order and reveals the official BEP-20 deposit address."
        details={usdtStep1Details}
        note="Send USDT strictly over the BSC (BEP-20) network. Wrong-network transfers cannot be recovered."
        confirmLabel="Confirm Deposit"
        cancelLabel="Cancel"
        busy={confirmingUsdt}
        onConfirm={() => void executeConfirmUsdtStep1()}
        onCancel={closeUsdtStep1Modal}
      />

      {/* Confirm USDT (BEP-20) Proof Submission Step 2 */}
      <ActionConfirmModal
        open={usdtProofConfirmOpen && Boolean(pendingUsdtDeposit)}
        tone="primary"
        badgeText="Verify BEP-20 Proof"
        title="Submit USDT payment proof?"
        subtitle="Confirm your BEP-20 Transaction Hash / TxID and transfer screenshot before sending for verification."
        details={usdtProofDetails}
        confirmLabel="Confirm & Submit"
        cancelLabel="Review Proof"
        busy={submittingUsdtProof}
        onConfirm={() => void executeSubmitUsdtStep2Proof()}
        onCancel={closeUsdtProofModal}
      />
    </div>
  );
});
