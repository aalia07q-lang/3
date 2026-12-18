import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Home, ShoppingBag, Repeat, User, Headphones, RefreshCw, AlertTriangle, X, ArrowRight } from 'lucide-react';
import {
  isUserBlocked,
  type AppSettings,
  type AutoSellOrder,
  type BalanceRecord,
  type CustomerTab,
  type DepositRequest,
  type SellItem,
  type TeamMemberProgress,
  type TradeOrder,
  type Tutorial,
  type UserProfile,
} from './types';
import {
  cancelPendingDeposit,
  ensureSeedData,
  getInitialLocalSnapshot,
  refreshInvitedTeamFromFirebase,
  refreshLiveAppData,
  releaseTradeOrder,
  sanitizePhoneKey,
  subscribeAutoSellOrders,
  subscribeBalanceRecords,
  subscribeDeposits,
  subscribeInvitedTeam,
  subscribeOrders,
  subscribeSellItems,
  subscribeSettings,
  subscribeSingleUser,
  subscribeTutorials,
} from './lib/firebase';
import { Toast, type ToastState } from './components/Toast';
import { AuthScreen } from './components/AuthScreen';
import { StandaloneAdminPortal } from './components/StandaloneAdminPortal';
import { BlockedAccountScreen } from './components/BlockedAccountScreen';
import { HomeTab } from './components/HomeTab';
import { BuyTab } from './components/BuyTab';
import { InviteTab } from './components/InviteTab';
import { SellTab } from './components/SellTab';
import { MineTab } from './components/MineTab';
import { BrandLogo } from './components/BrandLogo';
import { CustomerServiceModal } from './components/CustomerServiceModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ActionConfirmModal } from './components/ActionConfirmModal';

const SESSION_PHONE_KEY = 'unlimitedpay_session_phone';
const ADMIN_SESSION_KEY = 'unlimitedpay_admin_session';

function extractInviteCodeFromUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const searchParams = new URLSearchParams(window.location.search);
    const fromSearch = searchParams.get('ref') || searchParams.get('invite');
    if (fromSearch && fromSearch.trim()) return fromSearch.trim().toUpperCase();

    const hash = window.location.hash || '';
    if (hash) {
      const cleanedHash = hash.replace(/^#\/?\??/, '');
      const hashParams = new URLSearchParams(cleanedHash);
      const fromHash = hashParams.get('ref') || hashParams.get('invite');
      if (fromHash && fromHash.trim()) return fromHash.trim().toUpperCase();
    }
  } catch {
    // ignore URL parse errors
  }
  return '';
}

interface CustomerAppProps {
  onAdminLogin: () => void;
}

function CustomerApp({ onAdminLogin }: CustomerAppProps) {
  const [urlInviteCode, setUrlInviteCode] = useState<string>(() => extractInviteCodeFromUrl());
  const [sessionPhone, setSessionPhone] = useState<string | null>(() => {
    // Opening an invite link always opens the Register screen directly
    if (extractInviteCodeFromUrl()) {
      return null;
    }
    try {
      return localStorage.getItem(SESSION_PHONE_KEY);
    } catch {
      return null;
    }
  });

  const initialSnapshotRef = useRef<ReturnType<typeof getInitialLocalSnapshot> | null>(null);
  if (!initialSnapshotRef.current) {
    initialSnapshotRef.current = getInitialLocalSnapshot(sessionPhone);
  }
  const initialSnap = initialSnapshotRef.current;

  const [settings, setSettings] = useState<AppSettings>(() => initialSnap.settings);
  const [orders, setOrders] = useState<TradeOrder[]>(() => initialSnap.orders);
  const [autoSellOrders, setAutoSellOrders] = useState<AutoSellOrder[]>(
    () => initialSnap.autoSellOrders
  );
  const [sellItems, setSellItems] = useState<SellItem[]>(() => initialSnap.sellItems);
  const [tutorials, setTutorials] = useState<Tutorial[]>(() => initialSnap.tutorials);
  const [deposits, setDeposits] = useState<DepositRequest[]>(() => initialSnap.deposits);

  const [currentUser, setCurrentUser] = useState<UserProfile | null>(
    () => initialSnap.user ?? null
  );
  const [balanceRecords, setBalanceRecords] = useState<BalanceRecord[]>(
    () => initialSnap.balanceRecords ?? []
  );
  const [teamMembers, setTeamMembers] = useState<TeamMemberProgress[]>(
    () => initialSnap.teamMembers ?? []
  );

  const [activeTab, setActiveTab] = useState<CustomerTab>('home');
  const [supportOpen, setSupportOpen] = useState(false);
  const [bannerCancelling, setBannerCancelling] = useState(false);
  const [bannerCancelConfirmOpen, setBannerCancelConfirmOpen] = useState(false);
  const [focusOrderNonce, setFocusOrderNonce] = useState(0);

  // Pull-to-Refresh state & touch refs
  const [pullDistance, setPullDistance] = useState(0);
  const [pullRefreshing, setPullRefreshing] = useState(false);
  const pullStartYRef = useRef<number | null>(null);
  const pullActiveRef = useRef(false);
  const pullDistanceRef = useRef(0);

  // Toast State
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback(
    (message: string, tone: 'success' | 'error' | 'info' = 'success') => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({ id: Date.now(), message, tone });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, 3200);
    },
    []
  );

  const handlePullRefresh = useCallback(async () => {
    if (pullRefreshing) return;
    setPullRefreshing(true);
    try {
      const [snapshot] = await Promise.all([
        refreshLiveAppData(sessionPhone || undefined),
        new Promise((r) => window.setTimeout(r, 350)),
      ]);
      setSettings(snapshot.settings);
      setOrders(snapshot.orders);
      if (snapshot.autoSellOrders) setAutoSellOrders(snapshot.autoSellOrders);
      setSellItems(snapshot.sellItems);
      setTutorials(snapshot.tutorials);
      setDeposits(snapshot.deposits);
      if (snapshot.user !== undefined) setCurrentUser(snapshot.user);
      if (snapshot.balanceRecords !== undefined) setBalanceRecords(snapshot.balanceRecords);
      if (snapshot.teamMembers !== undefined) setTeamMembers(snapshot.teamMembers);
      notify('Orders & data updated');
    } catch {
      notify('Could not refresh data.', 'error');
    } finally {
      setPullRefreshing(false);
      pullDistanceRef.current = 0;
      setPullDistance(0);
    }
  }, [pullRefreshing, sessionPhone, notify]);

  // Sync browser title with live appName from Firebase
  useEffect(() => {
    document.title = settings.appName || 'Unlimited Pay';
  }, [settings.appName]);

  // Seed initial RTDB data & subscribe to global live streams
  useEffect(() => {
    ensureSeedData().catch(() => {
      // Silently handle offline/initial seed errors; live listeners will recover
    });

    const unsubSettings = subscribeSettings(setSettings);
    const unsubOrders = subscribeOrders(setOrders);
    const unsubAutoSell = subscribeAutoSellOrders(setAutoSellOrders);
    const unsubSellItems = subscribeSellItems(setSellItems);
    const unsubTutorials = subscribeTutorials(setTutorials);
    const unsubDeposits = subscribeDeposits(setDeposits);

    return () => {
      unsubSettings();
      unsubOrders();
      unsubAutoSell();
      unsubSellItems();
      unsubTutorials();
      unsubDeposits();
    };
  }, []);

  // Subscribe to logged-in customer profile, balance ledger, referral history, and buy commission history
  useEffect(() => {
    if (!sessionPhone) {
      setCurrentUser(null);
      setBalanceRecords([]);
      setTeamMembers([]);
      return;
    }

    const unsubUser = subscribeSingleUser(sessionPhone, (user) => {
      setCurrentUser(user);
    });
    const unsubRecords = subscribeBalanceRecords(sessionPhone, setBalanceRecords);

    return () => {
      unsubUser();
      unsubRecords();
    };
  }, [sessionPhone]);

  // Subscribe to full 3-level invited team members' buyCount progress (0..10)
  useEffect(() => {
    if (!sessionPhone || !currentUser?.myInviteCode) {
      setTeamMembers([]);
      return;
    }
    return subscribeInvitedTeam(
      sessionPhone,
      currentUser.myInviteCode,
      setTeamMembers,
      currentUser.uid || currentUser.userId
    );
  }, [sessionPhone, currentUser?.myInviteCode, currentUser?.uid, currentUser?.userId]);

  // Fetch fresh /users.json from Firebase RTDB whenever the user opens the Invite / Team tab
  useEffect(() => {
    if (activeTab !== 'invite' || !sessionPhone || !currentUser) return;
    let cancelled = false;
    void refreshInvitedTeamFromFirebase(
      sessionPhone,
      currentUser.myInviteCode,
      currentUser.uid || currentUser.userId
    ).then((fresh) => {
      if (!cancelled) setTeamMembers(fresh);
    });
    return () => {
      cancelled = true;
    };
  }, [activeTab, sessionPhone, currentUser?.myInviteCode, currentUser?.uid, currentUser?.userId]);

  const handleAuthenticated = (user: UserProfile) => {
    try {
      localStorage.setItem(SESSION_PHONE_KEY, user.phone);
      if (urlInviteCode && typeof window !== 'undefined') {
        const cleanUrl = window.location.pathname;
        window.history.replaceState({}, document.title, cleanUrl);
        setUrlInviteCode('');
      }
    } catch {
      // ignore storage errors
    }
    setCurrentUser(user);
    setSessionPhone(user.phone);
    setActiveTab('home');
  };

  const handleLogout = () => {
    try {
      localStorage.removeItem(SESSION_PHONE_KEY);
    } catch {
      // ignore
    }
    setSessionPhone(null);
    setCurrentUser(null);
    setActiveTab('home');
    notify('Signed out safely.', 'info');
  };

  const openAdminConsoleDirect = useCallback(() => {
    onAdminLogin();
  }, [onAdminLogin]);

  const userPhoneKey = useMemo(
    () => (currentUser?.phone ? sanitizePhoneKey(currentUser.phone) : ''),
    [currentUser?.phone]
  );

  const pendingDepositLock = useMemo(
    () =>
      userPhoneKey
        ? deposits.find(
            (d) =>
              d.status === 'pending' &&
              sanitizePhoneKey(d.userPhone || '') === userPhoneKey
          ) || null
        : null,
    [deposits, userPhoneKey]
  );

  const pendingClaimLock = useMemo(
    () =>
      userPhoneKey
        ? orders.find(
            (o) =>
              o.type === 'buy' &&
              o.active &&
              o.status === 'claimed' &&
              sanitizePhoneKey(o.claimedBy || '') === userPhoneKey
          ) || null
        : null,
    [orders, userPhoneKey]
  );

  const hasPendingOrderLock = Boolean(pendingDepositLock || pendingClaimLock);

  const executeCancelPendingFromBanner = async () => {
    if (!currentUser || bannerCancelling) return;
    setBannerCancelling(true);
    try {
      if (pendingDepositLock) {
        await cancelPendingDeposit(pendingDepositLock.id, currentUser.phone, false);
        setBannerCancelConfirmOpen(false);
        notify('Pending order cancelled. You can now place a new USDT order.', 'info');
      } else if (pendingClaimLock) {
        await releaseTradeOrder(pendingClaimLock.id, currentUser.phone, false);
        setBannerCancelConfirmOpen(false);
        notify('Claimed order cancelled and released.', 'info');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not cancel pending order.';
      notify(msg, 'error');
      setBannerCancelConfirmOpen(false);
    } finally {
      setBannerCancelling(false);
    }
  };

  const handleOpenPendingFromBanner = () => {
    if (pendingClaimLock) {
      setActiveTab('buy');
      setFocusOrderNonce((n) => n + 1);
    } else if (pendingDepositLock) {
      setActiveTab(pendingDepositLock.requestType === 'sell' ? 'sell' : 'buy');
    }
  };

  // Render Public Auth Screen if no customer logged in
  if (!sessionPhone || !currentUser) {
    return (
      <>
        <Toast toast={toast} onDismiss={() => setToast(null)} />
        <AuthScreen
          settings={settings}
          initialInviteCode={urlInviteCode}
          onAuthenticated={handleAuthenticated}
          onTriggerDirectAdmin={openAdminConsoleDirect}
          onNotify={notify}
        />
      </>
    );
  }

  // Block active session immediately if Admin blocked the user
  if (isUserBlocked(currentUser)) {
    return (
      <>
        <Toast toast={toast} onDismiss={() => setToast(null)} />
        <BlockedAccountScreen
          user={currentUser}
          appName={settings.appName}
          heroImage={settings.heroImage}
          supportLink={settings.customerServiceLink || 'https://t.me/Aalia211'}
          supportHandle={settings.customerServiceContact || '@Aalia211'}
          onLogout={handleLogout}
        />
      </>
    );
  }

  const navTabMeta: { id: CustomerTab; label: string; icon: React.ReactNode }[] = [
    { id: 'home', label: 'Home', icon: <Home className="w-5 h-5" /> },
    { id: 'buy', label: 'Buy', icon: <ShoppingBag className="w-5 h-5" /> },
    { id: 'sell', label: 'Sell', icon: <Repeat className="w-5 h-5" /> },
    { id: 'mine', label: 'Mine', icon: <User className="w-5 h-5" /> },
  ];

  const PULL_TRIGGER_PX = 58;

  const onContainerTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (pullRefreshing || supportOpen) return;
    if (window.scrollY > 2) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[role="dialog"], .no-scrollbar')) return;
    if (e.touches.length !== 1) return;
    pullStartYRef.current = e.touches[0].clientY;
    pullActiveRef.current = true;
  };

  const onContainerTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!pullActiveRef.current || pullStartYRef.current === null || pullRefreshing) return;
    if (window.scrollY > 2) {
      pullActiveRef.current = false;
      pullDistanceRef.current = 0;
      setPullDistance(0);
      return;
    }
    const delta = e.touches[0].clientY - pullStartYRef.current;
    if (delta > 0) {
      const damped = Math.min(88, Math.round(delta * 0.55));
      pullDistanceRef.current = damped;
      setPullDistance(damped);
    } else if (pullDistanceRef.current > 0) {
      pullDistanceRef.current = 0;
      setPullDistance(0);
    }
  };

  const onContainerTouchEnd = () => {
    if (!pullActiveRef.current) return;
    pullActiveRef.current = false;
    pullStartYRef.current = null;
    if (pullDistanceRef.current >= PULL_TRIGGER_PX) {
      pullDistanceRef.current = 52;
      setPullDistance(52);
      void handlePullRefresh();
    } else {
      pullDistanceRef.current = 0;
      setPullDistance(0);
    }
  };

  const indicatorHeight = pullRefreshing ? 52 : pullDistance;
  const pullReady = pullDistance >= PULL_TRIGGER_PX;

  return (
    <div
      className="min-h-screen bg-[#fbf5f6] pb-24"
      onTouchStart={onContainerTouchStart}
      onTouchMove={onContainerTouchMove}
      onTouchEnd={onContainerTouchEnd}
      onTouchCancel={onContainerTouchEnd}
    >
      <Toast toast={toast} onDismiss={() => setToast(null)} />

      {/* Clean Top Bar */}
      <header className="bg-white border-b border-[#f2e4e7]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandLogo src={settings.heroImage} sizeClass="w-9 h-9 shadow-sm ring-1 ring-[#ebd7dc]" alt={settings.appName} />
            <span className="text-base font-display font-bold text-[#1f1216] truncate">
              {settings.appName}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setSupportOpen(true)}
              aria-label="Customer Service"
              className="h-9 px-3 rounded-xl bg-[#fbf5f6] hover:bg-[#f4e6e9] border border-[#ebd7dc] text-xs font-semibold text-[#c81e3a] flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Headphones className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Support</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('mine')}
              className="text-right shrink-0 hover:opacity-80 transition-opacity"
            >
              <span className="text-[11px] text-[#7d5c65] block leading-none">Balance</span>
              <span className="text-sm font-bold font-mono-num text-[#c81e3a]">
                {Number(currentUser.balance || 0).toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}{' '}
                PKR
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Prominent Top Pending Order Lock Alert Banner */}
      {hasPendingOrderLock && (
        <div
          role="alert"
          className="bg-amber-50 border-b-2 border-amber-300 shadow-sm"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-amber-100 border border-amber-300 text-amber-800 flex items-center justify-center shrink-0 mt-0.5">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold text-amber-950">
                  Pending Order Lock — Ek Order Pehle Se Pending Hai
                </p>
                <p className="text-[11px] sm:text-xs text-amber-900 leading-snug mt-0.5">
                  Aapka 1{' '}
                  {pendingDepositLock
                    ? `order (${Number(pendingDepositLock.amountPkr || 0).toLocaleString()} PKR · ${pendingDepositLock.mode})`
                    : `claim (${Number(pendingClaimLock?.amount || 0).toLocaleString()} ${pendingClaimLock?.currency || 'PKR'})`}{' '}
                  pehle se Pending hai. Naya claim, buy, sell ya deposit karne se pehle isay Cancel
                  karein ya Paid / Complete karein.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 pl-10 sm:pl-0">
              <button
                type="button"
                onClick={handleOpenPendingFromBanner}
                className="tap-ripple h-9 px-3 rounded-xl bg-amber-900 hover:bg-amber-950 text-white text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
              >
                <span>{pendingClaimLock ? 'Pay / Open' : 'View Pending'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={bannerCancelling}
                onClick={() => setBannerCancelConfirmOpen(true)}
                className="tap-ripple h-9 px-3 rounded-xl bg-white hover:bg-rose-50 border border-rose-300 text-[#c81e3a] text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5" />
                <span>{bannerCancelling ? 'Cancelling...' : 'Cancel Pending'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Pull-to-Refresh Visual Indicator */}
      {(indicatorHeight > 0 || pullRefreshing) && (
        <div
          aria-live="polite"
          className="overflow-hidden flex items-center justify-center transition-all duration-150"
          style={{ height: `${indicatorHeight}px` }}
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-[#c81e3a]">
            <RefreshCw
              className={`w-4 h-4 transition-transform ${
                pullRefreshing ? 'animate-spin' : ''
              }`}
              style={
                !pullRefreshing
                  ? { transform: `rotate(${Math.min(360, pullDistance * 4)}deg)` }
                  : undefined
              }
            />
            <span>
              {pullRefreshing
                ? 'Refreshing live data...'
                : pullReady
                ? 'Release to refresh'
                : 'Pull down to refresh'}
            </span>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-7">
        {activeTab === 'home' && (
          <HomeTab
            user={currentUser}
            settings={settings}
            tutorials={tutorials}
            onNavigate={setActiveTab}
          />
        )}
        {activeTab === 'buy' && (
          <BuyTab
            user={currentUser}
            settings={settings}
            orders={orders}
            deposits={deposits}
            hasPendingOrderLock={hasPendingOrderLock}
            pendingClaimOrderId={pendingClaimLock?.id || null}
            focusPendingClaimNonce={focusOrderNonce}
            onRefreshOrders={handlePullRefresh}
            onNotify={notify}
          />
        )}
        {activeTab === 'invite' && (
          <InviteTab
            user={currentUser}
            settings={settings}
            teamMembers={teamMembers}
            onNotify={notify}
          />
        )}
        {activeTab === 'sell' && (
          <SellTab
            user={currentUser}
            settings={settings}
            orders={orders}
            autoSellOrders={autoSellOrders}
            sellItems={sellItems}
            deposits={deposits}
            hasPendingOrderLock={hasPendingOrderLock}
            onNotify={notify}
          />
        )}
        {activeTab === 'mine' && (
          <MineTab
            user={currentUser}
            settings={settings}
            orders={orders}
            autoSellOrders={autoSellOrders}
            deposits={deposits}
            balanceRecords={balanceRecords}
            teamMembers={teamMembers}
            onNavigate={setActiveTab}
            onOpenSupport={() => setSupportOpen(true)}
            onLogout={handleLogout}
            onNotify={notify}
          />
        )}
      </main>

      {/* 5-Slot Bottom Navigation */}
      <nav
        aria-label="Primary navigation"
        className="fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-[#f2e4e7]"
      >
        <div className="max-w-xl mx-auto px-2 h-16 grid grid-cols-5 items-center">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className={`tap-ripple min-h-[44px] rounded-xl flex flex-col items-center justify-center gap-0.5 ${
              activeTab === 'home'
                ? 'text-[#c81e3a]'
                : 'text-[#8f6c75] hover:text-[#1f1216]'
            }`}
          >
            {navTabMeta[0].icon}
            <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">
              {navTabMeta[0].label}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('buy')}
            className={`tap-ripple min-h-[44px] rounded-xl flex flex-col items-center justify-center gap-0.5 ${
              activeTab === 'buy'
                ? 'text-[#c81e3a]'
                : 'text-[#8f6c75] hover:text-[#1f1216]'
            }`}
          >
            {navTabMeta[1].icon}
            <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">
              {navTabMeta[1].label}
            </span>
          </button>

          {/* Center Official 3D Emblem Invite / Team Button */}
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => setActiveTab('invite')}
              aria-label="Invite & Referral"
              className={`tap-ripple -mt-5 w-14 h-14 rounded-full overflow-hidden shadow-lg shadow-[#c81e3a]/35 hover:scale-105 active:scale-95 flex items-center justify-center bg-[#3b0a12] transition-transform ${
                activeTab === 'invite'
                  ? 'ring-4 ring-[#c81e3a] scale-105'
                  : 'ring-4 ring-white'
              }`}
            >
              <BrandLogo src={settings.heroImage} sizeClass="w-full h-full" alt={settings.appName} />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('sell')}
            className={`tap-ripple min-h-[44px] rounded-xl flex flex-col items-center justify-center gap-0.5 ${
              activeTab === 'sell'
                ? 'text-[#c81e3a]'
                : 'text-[#8f6c75] hover:text-[#1f1216]'
            }`}
          >
            {navTabMeta[2].icon}
            <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">
              {navTabMeta[2].label}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('mine')}
            className={`tap-ripple min-h-[44px] rounded-xl flex flex-col items-center justify-center gap-0.5 ${
              activeTab === 'mine'
                ? 'text-[#c81e3a]'
                : 'text-[#8f6c75] hover:text-[#1f1216]'
            }`}
          >
            {navTabMeta[3].icon}
            <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">
              {navTabMeta[3].label}
            </span>
          </button>
        </div>
      </nav>

      {/* Customer Service Support Modal */}
      <CustomerServiceModal
        open={supportOpen}
        settings={settings}
        onClose={() => setSupportOpen(false)}
        onNotify={notify}
      />

      {/* Second Confirmation Popup for Cancelling Pending Order from Top Banner */}
      {hasPendingOrderLock && (
        <ActionConfirmModal
          open={bannerCancelConfirmOpen}
          title="Are you sure you want to cancel this order?"
          subtitle="Cancelling removes your pending hold immediately."
          badgeText="Confirm Cancel"
          details={
            pendingDepositLock
              ? [
                  {
                    label: 'Pending Order',
                    value: `${Number(pendingDepositLock.amountPkr || 0).toLocaleString()} PKR (${pendingDepositLock.mode}${
                      pendingDepositLock.requestType === 'sell' ? ' Sell' : ''
                    })`,
                    accent: true,
                    mono: true,
                  },
                  { label: 'TxID / Ref', value: pendingDepositLock.tid, mono: true },
                ]
              : [
                  {
                    label: 'Claimed Order',
                    value: `${Number(pendingClaimLock?.amount || 0).toLocaleString()} ${pendingClaimLock?.currency || 'PKR'}`,
                    accent: true,
                    mono: true,
                  },
                  { label: 'Channel', value: pendingClaimLock?.walletTag || 'Order' },
                ]
          }
          note="Confirming moves this order to Cancelled history and allows you to submit a new USDT order."
          confirmLabel="Yes, Cancel Order"
          cancelLabel="Keep Order"
          busy={bannerCancelling}
          onConfirm={() => void executeCancelPendingFromBanner()}
          onCancel={() => {
            if (!bannerCancelling) setBannerCancelConfirmOpen(false);
          }}
        />
      )}
    </div>
  );
}

export default function App() {
  const [adminLoggedIn, setAdminLoggedIn] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(ADMIN_SESSION_KEY) === 'Madni_Admin';
    } catch {
      return false;
    }
  });

  const handleAdminLogin = useCallback(() => {
    try {
      sessionStorage.setItem(ADMIN_SESSION_KEY, 'Madni_Admin');
    } catch {
      // ignore storage errors
    }
    setAdminLoggedIn(true);
  }, []);

  const handleAdminExit = useCallback(() => {
    try {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
    } catch {
      // ignore storage errors
    }
    setAdminLoggedIn(false);
  }, []);

  if (adminLoggedIn) {
    return (
      <ErrorBoundary portalLabel="Unlimited Pay Admin Console">
        <StandaloneAdminPortal onExit={handleAdminExit} />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary portalLabel="Unlimited Pay">
      <CustomerApp onAdminLogin={handleAdminLogin} />
    </ErrorBoundary>
  );
}
