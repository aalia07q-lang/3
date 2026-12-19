import {
  ADMIN_CUSTOM_SELL_MIN_PKR,
  AUTO_CANCEL_TIMEOUT_REASON,
  calculateBuyReward,
  calculateUsdtDepositReward,
  CLAIM_TIMEOUT_MS,
  DAILY_TASKS_CATALOG,
  DEFAULT_WHATSAPP_CHANNEL_URL,
  DUPLICATE_SCREENSHOT_REASON,
  isUserBlocked,
  matchPkrRangeId,
  MAX_PAYOUT_WALLETS,
  MIN_PKR_DEPOSIT,
  MIN_PKR_SELL,
  MIN_USDT_DEPOSIT,
  PKR_ORDER_RANGES,
  PRESENCE_ONLINE_WINDOW_MS,
  REFERRAL_MILESTONE_PKR,
  REFERRAL_QUALIFY_WINDOW_MS,
  REFERRAL_TARGET_ORDERS,
  USER_SELL_MIN_BALANCE_EXCLUSIVE,
  type AppSettings,
  type AutoSellOrder,
  type BalanceRecord,
  type BuyPaymentAccountConfig,
  type BuyPaymentAccounts,
  type BuyPaymentMethodKey,
  type DailyTaskClaimRecord,
  type DailyTaskDefinition,
  type DefaultBuyPaymentMethodKey,
  type DeletedUserRecord,
  type DepositRequest,
  type PayoutWallet,
  type PkrRangeId,
  type PkrWalletInfo,
  type SellItem,
  type TeamMemberProgress,
  type TradeOrder,
  type Tutorial,
  type UsedPaymentScreenshotRecord,
  type UserEditLog,
  type UserProfile,
} from '../types';
import {
  checkDuplicateScreenshotDirect,
  CLIENT_RTDB_COLLECTIONS,
  ClientRtdbError,
  compactInlineMediaInMap,
  DEFAULT_FIREBASE_DATABASE_URL as RTDB_CLIENT_DEFAULT_URL,
  fetchDeferredMediaDirect,
  findRtdbDocByIdOrFallbackDirect,
  getCachedClientRtdbPrefix,
  getClientFirebaseDatabaseUrl as getRtdbClientUrl,
  getClientRtdbDebugCounts,
  isValidFirebaseRtdbUrl,
  normalizeRtdbMap,
  readAllBalanceRecordsDirect,
  readBalanceRecordsForPhoneDirect,
  readMergedSettingsDirect,
  resolveClientRtdbPrefix,
  rtdbClientDelete,
  rtdbClientGet,
  rtdbClientPatch,
  rtdbClientPut,
  rtdbClientShallow,
  storeProofMediaSeparately,
  writeBalanceRecordForPhoneDirect,
  writeMergedSettingsDirect,
} from './firebaseRtdbClient';

const LOCAL_CACHE_KEY = 'unlimitedpay_rtdb_ui_cache_v1';

export const FIXED_USDT_RATE_PKR = 299;
export const MIN_COLLECTION_BALANCE_PKR = MIN_PKR_DEPOSIT;
export const USER_START_SELLING_THRESHOLD_PKR = USER_SELL_MIN_BALANCE_EXCLUSIVE;
export const MIN_SELL_ORDER_PKR = MIN_PKR_SELL;
export const ADMIN_MIN_CUSTOM_SELL_PKR = ADMIN_CUSTOM_SELL_MIN_PKR;

export const DEFAULT_BUY_PAYMENT_ACCOUNTS: BuyPaymentAccounts = {
  easypaisa: {
    method: 'EasyPaisa',
    accountNumber: '03041732959',
    accountTitle: 'Unlimited Pay Official',
    bankName: 'EasyPaisa',
    active: true,
  },
  jazzcash: {
    method: 'JazzCash',
    accountNumber: '',
    accountTitle: '',
    bankName: 'JazzCash',
    active: false,
  },
  upaisa: {
    method: 'UPaisa',
    accountNumber: '',
    accountTitle: '',
    bankName: 'UPaisa',
    active: false,
  },
  nayapay: {
    method: 'NayaPay',
    accountNumber: '',
    accountTitle: '',
    bankName: 'NayaPay',
    active: false,
  },
  sadapay: {
    method: 'SadaPay',
    accountNumber: '',
    accountTitle: '',
    bankName: 'SadaPay',
    active: false,
  },
  meezan: {
    method: 'Meezan Bank',
    accountNumber: '',
    accountTitle: '',
    bankName: 'Meezan Bank',
    active: false,
  },
  bank: {
    method: 'Bank',
    accountNumber: '',
    accountTitle: '',
    bankName: 'Bank Transfer / IBAN',
    active: false,
  },
};

export const DEFAULT_SETTINGS: AppSettings = {
  appName: 'Unlimited Pay',
  heroImage: '/brand-logo.svg',
  usdtRate: FIXED_USDT_RATE_PKR,
  usdtDepositAddress: '0x742d35Cc6634C0532925a3b844Bc454e4438f44e',
  usdtNetwork: 'BEP-20 (BSC)',
  signupBonus: 350,
  minAutoSell: 500,
  referralL1Percent: 3,
  referralL2Percent: 2,
  referralL3Percent: 1,
  maintenanceMode: false,
  maintenanceMessage:
    'System upgrade and wallet settlement maintenance is currently underway. Please check back shortly.',
  customerServiceLink: 'https://t.me/Aalia211',
  customerServiceContact: '@Aalia211',
  whatsappChannelLink: DEFAULT_WHATSAPP_CHANNEL_URL,
  buyPaymentAccounts: DEFAULT_BUY_PAYMENT_ACCOUNTS,
  buyPaymentUnavailableReason: 'Temporarily Unavailable',
  contentFolders: {
    landingAuthTexts: {
      headline: 'Unlimited Pay',
      subheadline: 'PKR & BEP-20 USDT P2P Settlement Platform',
      loginButton: 'Sign In',
      registerButton: 'Create Account',
      bonusHighlight: 'Signup Bonus 350 PKR',
      inviteHint: 'Enter referral invite code to link your team upline',
    },
    buySellTexts: {
      buyTitle: 'Buy Orders',
      pkrTabLabel: 'PKR Orders',
      usdtTabLabel: 'USDT (BEP-20)',
      claimOrderLabel: 'Claim purchase order',
      yourSellingOrderLabel: 'Your Selling Order',
      sellTitle: 'PKR Selling Desk',
      startAutoSellLabel: 'Start Auto selling',
      minSellNotice:
        'User withdrawal & PKR selling require an available balance strictly above 1,000 PKR (> 1,000 PKR) with a connected PKR wallet.',
    },
    referralRewardsTexts: {
      inviteTitle: '3-Level Referral Team',
      inviteSubtitle:
        'Invite friends to complete 30 orders within 3 days & earn instant L1, L2 & L3 commissions + milestone bonuses.',
      commissionSummary: 'Commission Structure: Level 1 (3%) · Level 2 (2%) · Level 3 (1%)',
      rewardTiersHeading: 'Tiered Buy & Deposit Reward Rates',
    },
    warningsSupportTexts: {
      wrongTransferWarningEn:
        'WARNING: Only send exact claimed amount to the displayed account/BEP-20 address. Wrong amount, wrong network, or unverified transfers may result in permanent loss.',
      wrongTransferWarningUr:
        'خبردار: صرف درست رقم اور دکھائے گئے اکاؤنٹ یا BEP-20 نیٹ ورک پر ہی ادائیگی کریں۔ غلط ٹرانسفر یا بغیر کلیم رقم بھیجنے کی ذمہ داری صارف پر ہوگی۔',
      supportGreeting: 'Need help with deposits, orders, or wallet verification? Contact support directly.',
      maintenanceTitle: 'App in Maintenance',
      maintenanceSubtitle:
        'Unlimited Pay is temporarily paused for scheduled maintenance. Your balance and records remain completely safe.',
    },
  },
};

// ---- Local Snapshot Cache (UI reactivity only; no mock fallback data) ----
interface LocalCacheShape {
  settings: AppSettings;
  users: Record<string, UserProfile>;
  deletedUsers?: DeletedUserRecord[];
  orders: TradeOrder[];
  buyCatalogOrders: TradeOrder[];
  autoSellOrders: AutoSellOrder[];
  sellItems: SellItem[];
  tutorials: Tutorial[];
  deposits: DepositRequest[];
  balanceRecords: Record<string, BalanceRecord[]>;
  transactions: BalanceRecord[];
  userEditLogs: UserEditLog[];
  usedPaymentScreenshots: Record<string, UsedPaymentScreenshotRecord>;
}

let memoryCache: LocalCacheShape | null = null;
let persistTimer: number | null = null;

function readLocalCache(): LocalCacheShape {
  if (memoryCache) return memoryCache;
  const empty: LocalCacheShape = {
    settings: DEFAULT_SETTINGS,
    users: {},
    deletedUsers: [],
    orders: [],
    buyCatalogOrders: [],
    autoSellOrders: [],
    sellItems: [],
    tutorials: [],
    deposits: [],
    balanceRecords: {},
    transactions: [],
    userEditLogs: [],
    usedPaymentScreenshots: {},
  };
  if (typeof window === 'undefined') {
    memoryCache = empty;
    return empty;
  }
  try {
    const raw = localStorage.getItem(LOCAL_CACHE_KEY);
    if (!raw) {
      memoryCache = empty;
      return empty;
    }
    const parsed = JSON.parse(raw) as Partial<LocalCacheShape>;
    memoryCache = {
      settings: normalizeSettings(parsed.settings),
      users: parsed.users || {},
      deletedUsers: Array.isArray(parsed.deletedUsers) ? parsed.deletedUsers : [],
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      buyCatalogOrders: Array.isArray(parsed.buyCatalogOrders) ? parsed.buyCatalogOrders : [],
      autoSellOrders: Array.isArray(parsed.autoSellOrders) ? parsed.autoSellOrders : [],
      sellItems: Array.isArray(parsed.sellItems) ? parsed.sellItems : [],
      tutorials: Array.isArray(parsed.tutorials) ? parsed.tutorials : [],
      deposits: Array.isArray(parsed.deposits) ? parsed.deposits : [],
      balanceRecords: parsed.balanceRecords || {},
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
      userEditLogs: Array.isArray(parsed.userEditLogs) ? parsed.userEditLogs : [],
      usedPaymentScreenshots:
        parsed.usedPaymentScreenshots && typeof parsed.usedPaymentScreenshots === 'object'
          ? parsed.usedPaymentScreenshots
          : {},
    };
    return memoryCache;
  } catch {
    memoryCache = empty;
    return empty;
  }
}

function buildCompactStorageSnapshot(cache: LocalCacheShape): Record<string, unknown> {
  const compactOrders = cache.orders.slice(0, 350).map((o) =>
    o.paymentProofUrl && o.paymentProofUrl.length > 2048
      ? { ...o, paymentProofUrl: '' }
      : o
  );
  const compactDeposits = cache.deposits.slice(0, 350).map((d) =>
    d.screenshotUrl && d.screenshotUrl.length > 2048
      ? { ...d, screenshotUrl: '' }
      : d
  );
  const compactAutoSell = cache.autoSellOrders.slice(0, 350).map((a) =>
    a.paymentProofUrl && a.paymentProofUrl.length > 2048
      ? { ...a, paymentProofUrl: '' }
      : a
  );
  const compactBal: Record<string, BalanceRecord[]> = {};
  for (const [k, list] of Object.entries(cache.balanceRecords || {})) {
    compactBal[k] = Array.isArray(list) ? list.slice(0, 100) : [];
  }
  const compactSettings =
    cache.settings.heroImage && cache.settings.heroImage.length > 32768
      ? { ...cache.settings, heroImage: '' }
      : cache.settings;

  return {
    settings: compactSettings,
    users: cache.users,
    deletedUsers: (cache.deletedUsers || []).slice(0, 500),
    orders: compactOrders,
    buyCatalogOrders: (cache.buyCatalogOrders || []).slice(0, 200),
    autoSellOrders: compactAutoSell,
    sellItems: cache.sellItems,
    tutorials: cache.tutorials,
    deposits: compactDeposits,
    balanceRecords: compactBal,
    transactions: (cache.transactions || []).slice(0, 200),
    userEditLogs: (cache.userEditLogs || []).slice(0, 120),
    usedPaymentScreenshots: {},
  };
}

function writeLocalCache(partial: Partial<LocalCacheShape>): void {
  const current = readLocalCache();
  memoryCache = { ...current, ...partial };
  if (typeof window === 'undefined') return;
  if (persistTimer !== null) {
    window.clearTimeout(persistTimer);
  }
  persistTimer = window.setTimeout(() => {
    persistTimer = null;
    try {
      if (memoryCache) {
        const serialized = JSON.stringify(buildCompactStorageSnapshot(memoryCache));
        if (serialized.length < 4_200_000) {
          localStorage.setItem(LOCAL_CACHE_KEY, serialized);
        }
      }
    } catch {
      // ignore quota errors; full memoryCache remains intact in RAM
    }
  }, 600);
}

export function sanitizePhoneKey(phone: string): string {
  return String(phone || '')
    .trim()
    .replace(/[^a-zA-Z0-9]/g, '');
}

export function normalizeMobileNumber(phone: string): string {
  let digits = String(phone || '').replace(/\D/g, '');
  if (digits.startsWith('0092')) {
    digits = `0${digits.slice(4)}`;
  } else if (digits.startsWith('92')) {
    digits = `0${digits.slice(2)}`;
  }
  return digits;
}

export function validateSignupMobile(phone: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = normalizeMobileNumber(phone);
  if (!normalized) {
    return {
      valid: false,
      normalized,
      error: 'Please enter a valid 11-digit mobile number starting with 03 (e.g. 03XXXXXXXXX).',
    };
  }
  if (!normalized.startsWith('03')) {
    return {
      valid: false,
      normalized,
      error: 'Mobile number must start with 03 and contain exactly 11 digits (e.g. 03XXXXXXXXX).',
    };
  }
  if (!/^03\d{9}$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: `Mobile number must be exactly 11 digits starting with 03 (currently ${normalized.length} digit${normalized.length === 1 ? '' : 's'}).`,
    };
  }
  return { valid: true, normalized };
}

function matchesNormalizedMobile(candidate: unknown, normalized03Phone: string): boolean {
  const digits = normalizeMobileNumber(String(candidate || ''));
  if (!digits) return false;
  if (digits === normalized03Phone) return true;
  if (normalized03Phone.startsWith('03') && digits === `92${normalized03Phone.slice(1)}`) {
    return true;
  }
  return false;
}

export function normalizeWalletAccountKey(accountNumber: string): string {
  const stripped = String(accountNumber || '')
    .trim()
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
  if (!stripped) return '';
  if (/^\d+$/.test(stripped)) {
    return normalizeMobileNumber(stripped);
  }
  return stripped;
}

export function hasCompletedFirstDeposit(
  user: UserProfile | null | undefined,
  deposits?: DepositRequest[],
  settings?: AppSettings
): boolean {
  if (!user) return false;
  const activeSettings = settings || readLocalCache().settings;
  const cycleId = (activeSettings.maintenanceCycleId || '').trim();
  const maintAtMs = activeSettings.lastMaintenanceAt
    ? toTimestampMs(activeSettings.lastMaintenanceAt)
    : 0;
  const depList = deposits || readLocalCache().deposits;
  const userKey = sanitizePhoneKey(user.phone);
  const uidUpper = (user.uid || user.userId || '').trim().toUpperCase();

  // When a maintenance epoch / cycle is active, require a verified deposit AFTER maintenance
  if (cycleId || maintAtMs > 0) {
    if (cycleId && user.hasPostMaintenanceFirstDeposit === true) {
      if (user.lastMaintenanceCycleDeposit === cycleId) {
        return true;
      }
    } else if (!cycleId && user.hasPostMaintenanceFirstDeposit === true) {
      const postAtMs = user.postMaintenanceDepositAt
        ? toTimestampMs(user.postMaintenanceDepositAt)
        : 0;
      if (!maintAtMs || postAtMs >= maintAtMs) {
        return true;
      }
    }

    return depList.some((d) => {
      if (d.deleted || d.requestType === 'sell') return false;
      const st = String(d.status || '').trim().toLowerCase();
      if (st !== 'approved' && st !== 'success' && st !== 'paid') return false;
      const belongsToUser =
        (userKey && sanitizePhoneKey(d.userPhone) === userKey) ||
        (uidUpper && (d.userUid || '').trim().toUpperCase() === uidUpper);
      if (!belongsToUser) return false;
      const depMs = toTimestampMs(d.processedAt || d.paidAt || d.createdAt);
      return maintAtMs > 0 ? depMs >= maintAtMs : false;
    });
  }

  // Legacy pre-maintenance check when no maintenance cycle has occurred yet
  if (Number(user.buyCount || 0) >= 1) return true;
  if (Number(user.purchaseAmount || 0) > 0) return true;
  return depList.some(
    (d) =>
      !d.deleted &&
      d.requestType !== 'sell' &&
      d.status === 'approved' &&
      ((userKey && sanitizePhoneKey(d.userPhone) === userKey) ||
        (uidUpper && (d.userUid || '').trim().toUpperCase() === uidUpper))
  );
}

export function computeEligibleFirstDepositPhoneSet(
  users: UserProfile[],
  deposits: DepositRequest[],
  settings?: AppSettings
): Set<string> {
  const activeSettings = settings || readLocalCache().settings;
  const cycleId = (activeSettings.maintenanceCycleId || '').trim();
  const maintAtMs = activeSettings.lastMaintenanceAt
    ? toTimestampMs(activeSettings.lastMaintenanceAt)
    : 0;
  const hasMaintenanceCycle = Boolean(cycleId || maintAtMs > 0);

  const phoneByUid = new Map<string, string>();
  const eligible = new Set<string>();

  for (const u of users) {
    if (!u || u.deleted) continue;
    const pKey = sanitizePhoneKey(u.phone);
    if (!pKey) continue;
    if (u.uid) phoneByUid.set(u.uid.trim().toUpperCase(), pKey);
    if (hasMaintenanceCycle) {
      if (
        u.hasPostMaintenanceFirstDeposit === true &&
        ((cycleId && u.lastMaintenanceCycleDeposit === cycleId) ||
          (!cycleId &&
            (!maintAtMs ||
              (u.postMaintenanceDepositAt ? toTimestampMs(u.postMaintenanceDepositAt) : 0) >=
                maintAtMs)))
      ) {
        eligible.add(pKey);
      }
    } else if (Number(u.buyCount || 0) >= 1 || Number(u.purchaseAmount || 0) > 0) {
      eligible.add(pKey);
    }
  }

  for (const d of deposits) {
    if (!d || d.deleted || d.requestType === 'sell') continue;
    const st = String(d.status || '').trim().toLowerCase();
    if (st !== 'approved' && st !== 'success' && st !== 'paid') continue;
    const pKey =
      sanitizePhoneKey(d.userPhone) ||
      (d.userUid ? phoneByUid.get(d.userUid.trim().toUpperCase()) || '' : '');
    if (!pKey) continue;
    if (hasMaintenanceCycle) {
      const depMs = toTimestampMs(d.processedAt || d.paidAt || d.createdAt);
      if (maintAtMs > 0 && depMs >= maintAtMs) {
        eligible.add(pKey);
      }
    } else {
      eligible.add(pKey);
    }
  }

  return eligible;
}

export function sanitizeBuyMethodKey(nameOrKey: string): string {
  const cleaned = String(nameOrKey || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleaned || cleaned === 'unavailablereason' || cleaned === 'unavailable_reason') {
    return `custom_${Date.now()}`;
  }
  return cleaned;
}

export function normalizeBuyPaymentAccounts(raw: unknown): BuyPaymentAccounts {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const hasRemoteEntries = Object.keys(src).length > 0;
  const defaultKeys: DefaultBuyPaymentMethodKey[] = [
    'easypaisa',
    'jazzcash',
    'upaisa',
    'nayapay',
    'sadapay',
    'meezan',
    'bank',
  ];
  const defaultKeySet = new Set<string>(defaultKeys);

  // Build case-insensitive lookup over RTDB keys or item.method
  const normalizedSrc = new Map<string, Record<string, unknown>>();
  for (const [rawKey, rawVal] of Object.entries(src)) {
    if (rawKey === 'unavailableReason' || !rawVal || typeof rawVal !== 'object') continue;
    const obj = rawVal as Record<string, unknown>;
    normalizedSrc.set(rawKey.trim().toLowerCase().replace(/[^a-z0-9]/g, ''), obj);
    if (typeof obj.method === 'string' && obj.method.trim()) {
      normalizedSrc.set(obj.method.trim().toLowerCase().replace(/[^a-z0-9]/g, ''), obj);
    }
  }

  const out: BuyPaymentAccounts = {};
  for (const key of defaultKeys) {
    const def = DEFAULT_BUY_PAYMENT_ACCOUNTS[key];
    const item = normalizedSrc.get(key) || {};
    const hasItem = Object.keys(item).length > 0;

    const rawAccNum =
      item.accountNumber ?? item.number ?? item.account_number ?? item.phone;
    const rawAccTitle =
      item.accountTitle ?? item.title ?? item.account_title ?? item.name ?? item.accountName;
    const rawBank = item.bankName ?? item.bank ?? item.bank_name;

    const resolvedAccNum =
      typeof rawAccNum === 'string'
        ? rawAccNum.trim()
        : typeof rawAccNum === 'number'
        ? String(rawAccNum)
        : hasRemoteEntries
        ? ''
        : def.accountNumber;

    const resolvedAccTitle =
      typeof rawAccTitle === 'string'
        ? rawAccTitle.trim()
        : hasRemoteEntries
        ? hasItem
          ? def.method
          : ''
        : def.accountTitle;

    const resolvedBankName =
      typeof rawBank === 'string' && rawBank.trim()
        ? rawBank.trim()
        : def.bankName;

    const resolvedActive =
      typeof item.active === 'boolean'
        ? item.active
        : typeof item.enabled === 'boolean'
        ? item.enabled
        : hasRemoteEntries
        ? resolvedAccNum.length > 0
        : def.active;

    out[key] = {
      method: def.method,
      accountNumber: resolvedAccNum,
      accountTitle: resolvedAccTitle,
      bankName: resolvedBankName,
      active: resolvedActive,
    };
  }

  // Preserve all dynamic custom wallets / banks added by Admin
  for (const [rawKey, rawVal] of Object.entries(src)) {
    if (rawKey === 'unavailableReason' || !rawVal || typeof rawVal !== 'object') continue;
    const item = rawVal as Record<string, unknown>;
    const compactKey = rawKey.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (defaultKeySet.has(compactKey)) continue;

    const safeKey = sanitizeBuyMethodKey(rawKey);
    if (defaultKeySet.has(safeKey) || out[safeKey]) continue;

    const rawMethod = item.method ?? item.bankName ?? item.bank ?? rawKey;
    const methodLabel =
      typeof rawMethod === 'string' && rawMethod.trim()
        ? rawMethod.trim()
        : rawKey.trim();

    const rawAccNum =
      item.accountNumber ?? item.number ?? item.account_number ?? item.phone;
    const rawAccTitle =
      item.accountTitle ?? item.title ?? item.account_title ?? item.name ?? item.accountName;
    const rawBank = item.bankName ?? item.bank ?? item.bank_name;

    const resolvedAccNum =
      typeof rawAccNum === 'string'
        ? rawAccNum.trim()
        : typeof rawAccNum === 'number'
        ? String(rawAccNum)
        : '';
    const resolvedAccTitle =
      typeof rawAccTitle === 'string' ? rawAccTitle.trim() : '';
    const resolvedBankName =
      typeof rawBank === 'string' && rawBank.trim() ? rawBank.trim() : methodLabel;
    const resolvedActive =
      typeof item.active === 'boolean'
        ? item.active
        : typeof item.enabled === 'boolean'
        ? item.enabled
        : resolvedAccNum.length > 0;

    out[safeKey] = {
      method: methodLabel,
      accountNumber: resolvedAccNum,
      accountTitle: resolvedAccTitle,
      bankName: resolvedBankName,
      active: resolvedActive,
      isCustom: true,
    };
  }

  return out;
}

export function normalizeSettings(raw: unknown): AppSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const cf = (r.contentFolders && typeof r.contentFolders === 'object' ? r.contentFolders : {}) as Record<
    string,
    Record<string, string>
  >;
  const heroFromRtdb =
    (typeof r.hero_image === 'string' && r.hero_image.trim()) ||
    (typeof r.heroImage === 'string' && r.heroImage.trim()) ||
    DEFAULT_SETTINGS.heroImage;
  const rawRate = Number(r.usdtRate);
  const resolvedRate = rawRate > 0 && rawRate !== 282 ? rawRate : FIXED_USDT_RATE_PKR;
  const rawMaint = r.maintenanceMode ?? r.maintenance;
  const maintenanceMode =
    rawMaint && typeof rawMaint === 'object'
      ? Boolean(
          (rawMaint as Record<string, unknown>).enabled ??
            (rawMaint as Record<string, unknown>).active ??
            true
        )
      : Boolean(rawMaint);

  const rawBuyAccountsNode = r.buy_payment_accounts ?? r.buyPaymentAccounts;
  const rawBuyAccountsObj =
    rawBuyAccountsNode && typeof rawBuyAccountsNode === 'object'
      ? (rawBuyAccountsNode as Record<string, unknown>)
      : null;
  const rawBuyReasonFromNode =
    rawBuyAccountsObj && typeof rawBuyAccountsObj.unavailableReason === 'string'
      ? rawBuyAccountsObj.unavailableReason.trim()
      : '';
  const rawBuyReason: string =
    rawBuyReasonFromNode ||
    (typeof r.buyPaymentUnavailableReason === 'string'
      ? r.buyPaymentUnavailableReason.trim()
      : '') ||
    'Temporarily Unavailable';

  return {
    appName: typeof r.appName === 'string' && r.appName.trim() ? r.appName : DEFAULT_SETTINGS.appName,
    heroImage: heroFromRtdb,
    usdtRate: resolvedRate,
    usdtDepositAddress:
      typeof r.usdtDepositAddress === 'string' && r.usdtDepositAddress.trim()
        ? r.usdtDepositAddress
        : DEFAULT_SETTINGS.usdtDepositAddress,
    usdtNetwork:
      typeof r.usdtNetwork === 'string' && r.usdtNetwork.trim()
        ? r.usdtNetwork
        : DEFAULT_SETTINGS.usdtNetwork,
    signupBonus:
      r.signupBonus !== undefined && !Number.isNaN(Number(r.signupBonus))
        ? Number(r.signupBonus)
        : DEFAULT_SETTINGS.signupBonus,
    minAutoSell:
      Number(r.minAutoSell) > 0 ? Number(r.minAutoSell) : DEFAULT_SETTINGS.minAutoSell,
    referralL1Percent:
      r.referralL1Percent !== undefined && !Number.isNaN(Number(r.referralL1Percent))
        ? Number(r.referralL1Percent)
        : DEFAULT_SETTINGS.referralL1Percent,
    referralL2Percent:
      r.referralL2Percent !== undefined && !Number.isNaN(Number(r.referralL2Percent))
        ? Number(r.referralL2Percent)
        : DEFAULT_SETTINGS.referralL2Percent,
    referralL3Percent:
      r.referralL3Percent !== undefined && !Number.isNaN(Number(r.referralL3Percent))
        ? Number(r.referralL3Percent)
        : DEFAULT_SETTINGS.referralL3Percent,
    maintenanceMode,
    maintenanceMessage:
      typeof r.maintenanceMessage === 'string' && r.maintenanceMessage.trim()
        ? r.maintenanceMessage
        : DEFAULT_SETTINGS.maintenanceMessage,
    maintenanceCycleId:
      typeof (r.maintenanceCycleId ?? r.maintenance_cycle_id) === 'string' &&
      String(r.maintenanceCycleId ?? r.maintenance_cycle_id).trim()
        ? String(r.maintenanceCycleId ?? r.maintenance_cycle_id).trim()
        : undefined,
    lastMaintenanceAt:
      r.lastMaintenanceAt ?? r.last_maintenance_at
        ? normalizeIsoTimestamp(r.lastMaintenanceAt ?? r.last_maintenance_at)
        : undefined,
    customerServiceLink:
      typeof r.customerServiceLink === 'string' && r.customerServiceLink.trim()
        ? r.customerServiceLink
        : DEFAULT_SETTINGS.customerServiceLink,
    customerServiceContact:
      typeof r.customerServiceContact === 'string' && r.customerServiceContact.trim()
        ? r.customerServiceContact
        : DEFAULT_SETTINGS.customerServiceContact,
    whatsappChannelLink:
      typeof r.whatsappChannelLink === 'string' && r.whatsappChannelLink.trim()
        ? r.whatsappChannelLink.trim()
        : DEFAULT_SETTINGS.whatsappChannelLink,
    buyPaymentAccounts: normalizeBuyPaymentAccounts(rawBuyAccountsNode),
    buyPaymentUnavailableReason: rawBuyReason,
    contentFolders: {
      landingAuthTexts: {
        ...DEFAULT_SETTINGS.contentFolders.landingAuthTexts,
        ...(cf.landingAuthTexts || {}),
      },
      buySellTexts: {
        ...DEFAULT_SETTINGS.contentFolders.buySellTexts,
        ...(cf.buySellTexts || {}),
      },
      referralRewardsTexts: {
        ...DEFAULT_SETTINGS.contentFolders.referralRewardsTexts,
        ...(cf.referralRewardsTexts || {}),
      },
      warningsSupportTexts: {
        ...DEFAULT_SETTINGS.contentFolders.warningsSupportTexts,
        ...(cf.warningsSupportTexts || {}),
      },
    },
  };
}

// ---- Direct Firebase Realtime Database Transport (bypasses Vercel /api/* origin proxies) ----
export const DEFAULT_FIREBASE_DATABASE_URL = RTDB_CLIENT_DEFAULT_URL;

export function getClientFirebaseDatabaseUrl(): string {
  return getRtdbClientUrl();
}

const DB_DEFAULT_TIMEOUT_MS = 7_500;
const DB_PREFETCH_TIMEOUT_MS = 6_000;
const DB_BULK_TIMEOUT_MS = 8_000;
const TRANSIENT_RETRY_STATUSES = new Set([502, 503, 504]);

const API_BASE_URL = String(
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_API_BASE_URL || ''
)
  .trim()
  .replace(/\/+$/, '');

export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalized}` : normalized;
}

export class DatabaseRequestError extends Error {
  status: number;
  code: string;
  endpoint: string;

  constructor(params: {
    status: number;
    code: string;
    endpoint: string;
    message: string;
  }) {
    super(params.message);
    this.name = 'DatabaseRequestError';
    this.status = params.status;
    this.code = params.code;
    this.endpoint = params.endpoint;
  }
}

export interface DbConfigStatus {
  configured: boolean;
  uriPresent?: boolean;
  previewFallback?: boolean;
  mode?: 'firebase-rtdb' | 'unconfigured';
  validFormat: boolean;
  database: string;
  databaseUrl?: string;
  prefix?: string;
  collections: string[];
  missingEnv: string[];
  issue: string | null;
}

export async function fetchDbConfigStatus(): Promise<DbConfigStatus | null> {
  const dbUrl = getClientFirebaseDatabaseUrl();
  const validFormat = isValidFirebaseRtdbUrl(dbUrl);
  if (!validFormat) {
    return {
      configured: false,
      uriPresent: Boolean(dbUrl),
      previewFallback: false,
      mode: 'unconfigured',
      validFormat: false,
      database: dbUrl || 'Firebase Realtime Database',
      databaseUrl: dbUrl,
      prefix: getCachedClientRtdbPrefix(),
      collections: [],
      missingEnv: dbUrl ? [] : ['VITE_FIREBASE_DATABASE_URL'],
      issue: `Invalid Firebase Realtime Database URL "${dbUrl}".`,
    };
  }
  try {
    const prefix = await resolveClientRtdbPrefix(false);
    return {
      configured: true,
      uriPresent: true,
      previewFallback: false,
      mode: 'firebase-rtdb',
      validFormat: true,
      database: dbUrl,
      databaseUrl: dbUrl,
      prefix,
      collections: [...CLIENT_RTDB_COLLECTIONS],
      missingEnv: [],
      issue: null,
    };
  } catch (err) {
    return {
      configured: false,
      uriPresent: true,
      previewFallback: false,
      mode: 'unconfigured',
      validFormat: true,
      database: dbUrl,
      databaseUrl: dbUrl,
      prefix: getCachedClientRtdbPrefix(),
      collections: [],
      missingEnv: [],
      issue: err instanceof Error ? err.message : 'Unable to reach Firebase Realtime Database.',
    };
  }
}

let activeMutationsCount = 0;
let lastMutationAt = 0;
let activeBackgroundPollController: AbortController | null = null;

function abortBackgroundSyncs(): void {
  if (activeBackgroundPollController) {
    try {
      activeBackgroundPollController.abort();
    } catch {
      // ignore abort errors
    }
    activeBackgroundPollController = null;
  }
}

function beginUrgentMutation(): void {
  activeMutationsCount += 1;
  lastMutationAt = Date.now();
  abortBackgroundSyncs();
}

function endUrgentMutation(): void {
  activeMutationsCount = Math.max(0, activeMutationsCount - 1);
  lastMutationAt = Date.now();
}

function sleepClientMs(ms: number): Promise<void> {
  return new Promise((resolve) => globalThis.setTimeout(resolve, ms));
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = DB_DEFAULT_TIMEOUT_MS,
  externalSignal?: AbortSignal
): Promise<Response> {
  const targetUrl = apiUrl(url);
  const clampedTimeout = Math.min(8_000, Math.max(3_000, timeoutMs));

  for (let attempt = 0; attempt < 2; attempt++) {
    if (externalSignal?.aborted) {
      throw new Error('Request cancelled');
    }

    const controller = new AbortController();
    let timedOut = false;
    const timeoutId =
      typeof globalThis !== 'undefined' && typeof globalThis.setTimeout === 'function'
        ? globalThis.setTimeout(() => {
            timedOut = true;
            controller.abort();
          }, clampedTimeout)
        : null;

    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    try {
      const res = await fetch(targetUrl, { ...init, signal: controller.signal });
      if (attempt === 0 && TRANSIENT_RETRY_STATUSES.has(res.status) && !externalSignal?.aborted) {
        await sleepClientMs(250);
        continue;
      }
      return res;
    } catch (err) {
      if (externalSignal?.aborted) {
        throw new Error('Request cancelled');
      }
      if (attempt === 0) {
        await sleepClientMs(250);
        continue;
      }
      if (timedOut) {
        throw new DatabaseRequestError({
          status: 504,
          code: 'NETWORK_TIMEOUT',
          endpoint: url,
          message: `[HTTP 504] [Firebase: NETWORK_TIMEOUT] Firebase Realtime Database request timed out after ${clampedTimeout}ms (endpoint: ${url})`,
        });
      }
      if (err instanceof DatabaseRequestError) {
        throw err;
      }
      const rawMsg = err instanceof Error ? err.message : String(err || 'Network request failed');
      throw new DatabaseRequestError({
        status: 0,
        code: 'NETWORK_ERROR',
        endpoint: url,
        message: /^\[HTTP\s+\d+\]/i.test(rawMsg)
          ? rawMsg
          : `[HTTP 0] [Firebase: NETWORK_ERROR] ${rawMsg} (endpoint: ${url})`,
      });
    } finally {
      if (timeoutId !== null) globalThis.clearTimeout(timeoutId);
      if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }

  throw new DatabaseRequestError({
    status: 504,
    code: 'NETWORK_TIMEOUT',
    endpoint: url,
    message: `[HTTP 504] [Firebase: NETWORK_TIMEOUT] Firebase Realtime Database request exhausted retries (endpoint: ${url})`,
  });
}

function resolveCollectionAlias(col: string): string {
  switch (col) {
    case 'Users':
      return 'users';
    case 'tradeOrders':
      return 'orders';
    case 'autoSellOrders':
      return 'auto_sell_orders';
    case 'depositRequests':
      return 'deposits';
    case 'deletedUsers':
      return 'deleted_users';
    case 'buyOrdersCatalog':
    case 'buy_orders':
    case 'buyOrders':
      return 'buy_orders_catalog';
    default:
      return col;
  }
}

function resolveTargetDbPath(rawPath: string): string {
  const clean = rawPath.replace(/^\/+/, '');
  if (!clean || clean.startsWith('?')) return clean;
  const qIdx = clean.indexOf('?');
  const pathPart = qIdx >= 0 ? clean.slice(0, qIdx) : clean;
  const segs = pathPart.split('/').filter(Boolean);
  if (segs.length >= 2 && memoryCache) {
    const root = segs[0];
    const id = segs[1];
    if (root === 'orders') {
      const ordObj = memoryCache.orders.find((o) => o.id === id);
      if (ordObj?.sourceCollection && ordObj.sourceCollection !== 'orders') {
        const rest = segs.slice(2).join('/');
        return `${ordObj.sourceCollection}/${id}${rest ? `/${rest}` : ''}`;
      }
    } else if (root === 'buy_orders_catalog') {
      const catObj = (memoryCache.buyCatalogOrders || []).find((o) => o.id === id);
      if (catObj?.sourceCollection && catObj.sourceCollection !== 'buy_orders_catalog') {
        const rest = segs.slice(2).join('/');
        return `${catObj.sourceCollection}/${id}${rest ? `/${rest}` : ''}`;
      }
    }
  }
  return pathPart;
}

async function parseDatabaseRequestError(
  res: Response,
  fallbackMsg: string,
  requestEndpoint = ''
): Promise<DatabaseRequestError> {
  let detail = '';
  let fbCode = '';
  let statusNum = res.status;
  let endpoint = requestEndpoint;
  try {
    const text = await res.text();
    if (text) {
      try {
        const json = JSON.parse(text) as {
          status?: number;
          httpStatus?: number;
          code?: string;
          firebaseCode?: string;
          endpoint?: string;
          message?: string;
          error?: string;
        };
        if (typeof json.status === 'number' && json.status > 0) {
          statusNum = json.status;
        } else if (typeof json.httpStatus === 'number' && json.httpStatus > 0) {
          statusNum = json.httpStatus;
        }
        fbCode = String(json.code || json.firebaseCode || '').trim();
        if (typeof json.endpoint === 'string' && json.endpoint.trim()) {
          endpoint = json.endpoint.trim();
        }
        const rawMsg =
          typeof json.message === 'string' && json.message.trim()
            ? json.message.trim()
            : typeof json.error === 'string'
            ? json.error.trim()
            : '';
        detail = rawMsg;
      } catch {
        detail = text.slice(0, 220).trim();
      }
    }
  } catch {
    // ignore body read error
  }
  const code = fbCode || `HTTP_${statusNum}`;
  const formatted =
    detail && /^\[HTTP\s+\d+\]/i.test(detail)
      ? detail
      : `[HTTP ${statusNum}] [Firebase: ${code}] ${detail || res.statusText || fallbackMsg}${
          endpoint ? ` (endpoint: ${endpoint})` : ''
        }`;
  return new DatabaseRequestError({
    status: statusNum,
    code,
    endpoint,
    message: formatted,
  });
}

function wrapRtdbClientError(err: unknown, fallbackEndpoint: string): Error {
  if (err instanceof DatabaseRequestError) return err;
  if (err instanceof ClientRtdbError) {
    return new DatabaseRequestError({
      status: err.status,
      code: err.code,
      endpoint: err.endpoint || fallbackEndpoint,
      message: err.message,
    });
  }
  const rawMsg = err instanceof Error ? err.message : String(err || 'Database error');
  return new DatabaseRequestError({
    status: 0,
    code: 'NETWORK_ERROR',
    endpoint: fallbackEndpoint,
    message: rawMsg,
  });
}

function parseLogicalDbPath(rawPath: string): {
  clean: string;
  segs: string[];
} {
  const clean = resolveTargetDbPath(rawPath);
  return { clean, segs: clean.split('/').filter(Boolean) };
}

async function mongoGet<T>(
  path: string,
  options?: { timeoutMs?: number; signal?: AbortSignal }
): Promise<T | null> {
  const { clean, segs } = parseLogicalDbPath(path);
  const reqOpts = {
    timeoutMs: options?.timeoutMs ?? DB_DEFAULT_TIMEOUT_MS,
    signal: options?.signal,
  };
  try {
    if (segs.length === 0 || segs[0] === 'app_settings' || segs[0] === 'settings') {
      const merged = await readMergedSettingsDirect(reqOpts);
      if (segs.length >= 2) {
        return merged && Object.prototype.hasOwnProperty.call(merged, segs[1])
          ? (merged[segs[1]] as T)
          : null;
      }
      return (merged as T | null) ?? null;
    }

    const root = segs[0];
    if (root === 'used_payment_screenshots' || root === 'payment_screenshots') {
      if (segs.length >= 2) {
        const hit = await findRtdbDocByIdOrFallbackDirect('used_payment_screenshots', segs[1], reqOpts);
        return (hit?.data as T | undefined) ?? null;
      }
      const [payRaw, usedRaw] = await Promise.all([
        rtdbClientGet<unknown>('payment_screenshots', reqOpts),
        rtdbClientGet<unknown>('used_payment_screenshots', reqOpts),
      ]);
      return {
        ...normalizeRtdbMap(payRaw),
        ...normalizeRtdbMap(usedRaw),
      } as T;
    }

    if (root === 'balance_records' || root === 'balanceRecords') {
      if (segs.length >= 3) {
        const recs = await readBalanceRecordsForPhoneDirect(segs[1], reqOpts);
        return (recs[segs[2]] as T | undefined) ?? null;
      }
      if (segs.length === 2) {
        return (await readBalanceRecordsForPhoneDirect(segs[1], reqOpts)) as T;
      }
      return (await readAllBalanceRecordsDirect(reqOpts)) as T;
    }

    if (root === 'user_daily_tasks' && segs.length >= 3) {
      return await rtdbClientGet<T>(`user_daily_tasks/${segs[1]}/tasks/${segs[2]}`, reqOpts);
    }

    if ((root === 'users' || root === 'Users') && segs.length >= 4) {
      return await rtdbClientGet<T>(`users/${segs[1]}/${segs[2]}/${segs[3]}`, reqOpts);
    }

    if (/^user_/i.test(root)) {
      const cleanId = segs[1] || root.replace(/^user_/i, '');
      const hit = await findRtdbDocByIdOrFallbackDirect('users', cleanId, reqOpts);
      return (hit?.data as T | undefined) ?? null;
    }

    const col = resolveCollectionAlias(root);
    if (segs.length >= 2) {
      const hit = await findRtdbDocByIdOrFallbackDirect(col, segs[1], reqOpts);
      return (hit?.data as T | undefined) ?? null;
    }

    if (col === 'orders') {
      const [tradeRaw, ordRaw] = await Promise.all([
        rtdbClientGet<unknown>('tradeOrders', reqOpts),
        rtdbClientGet<unknown>('orders', reqOpts),
      ]);
      return {
        ...normalizeRtdbMap(tradeRaw),
        ...normalizeRtdbMap(ordRaw),
      } as T;
    }

    const raw = await rtdbClientGet<unknown>(col, reqOpts);
    return normalizeRtdbMap(raw) as T;
  } catch (err) {
    throw wrapRtdbClientError(err, clean);
  }
}

async function mongoPut<T>(path: string, data: T): Promise<T> {
  const { clean, segs } = parseLogicalDbPath(path);
  beginUrgentMutation();
  try {
    if (segs.length === 0 || segs[0] === 'app_settings' || segs[0] === 'settings') {
      await writeMergedSettingsDirect('PUT', data, segs[1]);
      return data;
    }

    const root = segs[0];
    if (root === 'used_payment_screenshots' || root === 'payment_screenshots') {
      if (segs.length >= 2) {
        const obj =
          data && typeof data === 'object' && !Array.isArray(data)
            ? { ...(data as Record<string, unknown>), id: (data as Record<string, unknown>).id || segs[1] }
            : data;
        await rtdbClientPut(`used_payment_screenshots/${segs[1]}`, obj);
        return data;
      }
      await rtdbClientPut('used_payment_screenshots', data);
      return data;
    }

    if (root === 'balance_records' || root === 'balanceRecords') {
      if (segs.length >= 3) {
        await writeBalanceRecordForPhoneDirect(
          segs[1],
          segs[2],
          'PUT',
          (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
        );
        return data;
      }
      if (segs.length === 2) {
        await rtdbClientPut(`balance_records/${segs[1]}`, data);
        return data;
      }
      await rtdbClientPatch('balance_records', data as Record<string, unknown>);
      return data;
    }

    if (root === 'user_daily_tasks' && segs.length >= 3) {
      await rtdbClientPut(`user_daily_tasks/${segs[1]}/tasks/${segs[2]}`, data);
      return data;
    }

    if ((root === 'users' || root === 'Users') && segs.length >= 4) {
      await rtdbClientPut(`users/${segs[1]}/${segs[2]}/${segs[3]}`, data);
      return data;
    }

    if (/^user_/i.test(root)) {
      const cleanId = segs[1] || root.replace(/^user_/i, '');
      await rtdbClientPut(`users/${cleanId}`, data);
      return data;
    }

    const col = resolveCollectionAlias(root);
    if (segs.length >= 2) {
      const matched = await findRtdbDocByIdOrFallbackDirect(col, segs[1]).catch(() => null);
      const targetCol = matched?.colName || col;
      const targetKey = matched?.key || segs[1];
      const payload =
        data && typeof data === 'object' && !Array.isArray(data)
          ? { ...(data as Record<string, unknown>), id: (data as Record<string, unknown>).id || targetKey }
          : data;
      await rtdbClientPut(`${targetCol}/${targetKey}`, payload);
      const pairedAutoCol =
        targetCol === 'auto_sell_orders'
          ? 'autoSellOrders'
          : targetCol === 'autoSellOrders'
          ? 'auto_sell_orders'
          : null;
      if (pairedAutoCol) {
        const exists = await rtdbClientShallow(`${pairedAutoCol}/${targetKey}`).catch(() => null);
        if (exists) {
          await rtdbClientPut(`${pairedAutoCol}/${targetKey}`, payload);
        }
      }
      return data;
    }

    await rtdbClientPatch(col, data as Record<string, unknown>);
    return data;
  } catch (err) {
    throw wrapRtdbClientError(err, clean);
  } finally {
    endUrgentMutation();
  }
}

async function mongoPatch(path: string, data: Record<string, unknown>): Promise<void> {
  const { clean, segs } = parseLogicalDbPath(path);
  beginUrgentMutation();
  try {
    if (segs.length === 0 || segs[0] === 'app_settings' || segs[0] === 'settings') {
      await writeMergedSettingsDirect('PATCH', data, segs[1]);
      return;
    }

    const root = segs[0];
    if (root === 'used_payment_screenshots' || root === 'payment_screenshots') {
      if (segs.length >= 2) {
        await rtdbClientPatch(`used_payment_screenshots/${segs[1]}`, data);
        return;
      }
      await rtdbClientPatch('used_payment_screenshots', data);
      return;
    }

    if (root === 'balance_records' || root === 'balanceRecords') {
      if (segs.length >= 3) {
        await writeBalanceRecordForPhoneDirect(segs[1], segs[2], 'PATCH', data);
        return;
      }
      await rtdbClientPatch(clean, data);
      return;
    }

    if (/^user_/i.test(root)) {
      const cleanId = segs[1] || root.replace(/^user_/i, '');
      await rtdbClientPatch(`users/${cleanId}`, data);
      return;
    }

    const col = resolveCollectionAlias(root);
    if (segs.length >= 2) {
      const matched = await findRtdbDocByIdOrFallbackDirect(col, segs[1]).catch(() => null);
      const targetCol = matched?.colName || col;
      const targetKey = matched?.key || segs[1];
      await rtdbClientPatch(`${targetCol}/${targetKey}`, data);
      const pairedAutoCol =
        targetCol === 'auto_sell_orders'
          ? 'autoSellOrders'
          : targetCol === 'autoSellOrders'
          ? 'auto_sell_orders'
          : null;
      if (pairedAutoCol) {
        const exists = await rtdbClientShallow(`${pairedAutoCol}/${targetKey}`).catch(() => null);
        if (exists) {
          await rtdbClientPatch(`${pairedAutoCol}/${targetKey}`, data);
        }
      }
      return;
    }

    await rtdbClientPatch(col, data);
  } catch (err) {
    throw wrapRtdbClientError(err, clean);
  } finally {
    endUrgentMutation();
  }
}

async function mongoDelete(path: string): Promise<void> {
  const { clean, segs } = parseLogicalDbPath(path);
  beginUrgentMutation();
  try {
    const col = resolveCollectionAlias(segs[0] || '');
    if (segs.length >= 2) {
      const matched = await findRtdbDocByIdOrFallbackDirect(col, segs[1]).catch(() => null);
      if (matched) {
        await rtdbClientDelete(`${matched.colName}/${matched.key}`);
      } else {
        await rtdbClientDelete(`${col}/${segs[1]}`);
      }
      return;
    }
    await rtdbClientDelete(clean);
  } catch (err) {
    throw wrapRtdbClientError(err, clean);
  } finally {
    endUrgentMutation();
  }
}

function isFlagTrue(val: unknown): boolean {
  if (val === true || val === 1) return true;
  if (typeof val === 'string') {
    const clean = val.trim().toLowerCase();
    return clean === 'true' || clean === '1' || clean === 'yes';
  }
  return false;
}

export function toTimestampMs(val: unknown): number {
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? 0 : val.getTime();
  }
  if (typeof val === 'number' && Number.isFinite(val)) {
    return val < 1e12 ? val * 1000 : val;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return 0;
    if (/^\d+$/.test(trimmed)) {
      const n = Number(trimmed);
      return n < 1e12 ? n * 1000 : n;
    }
    const ms = Date.parse(trimmed);
    return Number.isNaN(ms) ? 0 : ms;
  }
  if (val && typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (obj.$date !== undefined) return toTimestampMs(obj.$date);
    if (obj.$numberLong !== undefined) return toTimestampMs(obj.$numberLong);
    if (obj.$numberInt !== undefined) return toTimestampMs(obj.$numberInt);
  }
  return 0;
}

export function formatTimestamp(
  val: unknown,
  mode: 'datetime' | 'date' = 'datetime'
): string {
  const ms = toTimestampMs(val);
  if (!ms) return '—';
  const dt = new Date(ms);
  return mode === 'date' ? dt.toLocaleDateString() : dt.toLocaleString();
}

export function normalizeIsoTimestamp(val: unknown): string {
  const ms = toTimestampMs(val);
  return ms ? new Date(ms).toISOString() : '';
}

function normalizeUserRecord(
  raw: UserProfile,
  keyFallback?: string,
  rtdbNodePath?: string
): UserProfile {
  const r = raw as unknown as Record<string, unknown>;
  const cleanFallback = keyFallback ? keyFallback.replace(/^user_/i, '') : '';
  const phone = String(r.phone || r.userPhone || cleanFallback || '');
  const uid = String(r.uid || r.userId || '');
  const fullName = String(r.fullName || r.username || r.name || '');
  const invitedBy = String(r.invitedBy || r.referredBy || '');
  const rawStatus = String(r.status || '').trim().toLowerCase();
  const blocked = isFlagTrue(r.blocked) || rawStatus === 'blocked' || rawStatus === 'suspended';
  const status: UserProfile['status'] =
    rawStatus === 'suspended'
      ? 'suspended'
      : blocked || rawStatus === 'blocked'
      ? 'blocked'
      : 'active';

  const presenceObj =
    r.presence && typeof r.presence === 'object'
      ? (r.presence as Record<string, unknown>)
      : undefined;
  const rawLastSeen =
    r.lastActiveAt ??
    r.lastSeenAt ??
    r.lastHeartbeatAt ??
    r.lastSeen ??
    r.last_seen ??
    r.lastActive ??
    r.last_active_at ??
    r.onlineAt ??
    r.heartbeatAt ??
    presenceObj?.lastActiveAt ??
    presenceObj?.lastSeen ??
    presenceObj?.last_seen;

  let presenceOnline: boolean | undefined;
  if (r.presenceOnline !== undefined) {
    presenceOnline = isFlagTrue(r.presenceOnline);
  } else if (presenceObj && presenceObj.online !== undefined) {
    presenceOnline = isFlagTrue(presenceObj.online);
  } else if (presenceObj && presenceObj.isOnline !== undefined) {
    presenceOnline = isFlagTrue(presenceObj.isOnline);
  } else if (r.online !== undefined) {
    presenceOnline = isFlagTrue(r.online);
  } else if (rawStatus === 'online') {
    presenceOnline = true;
  } else if (rawStatus === 'offline') {
    presenceOnline = false;
  }

  const resolvedNodePath =
    rtdbNodePath ||
    (typeof r.rtdbNodePath === 'string' && r.rtdbNodePath.trim() ? r.rtdbNodePath.trim() : undefined);

  const resolvedDocKey =
    keyFallback ||
    (typeof r.rtdbKey === 'string' && r.rtdbKey.trim()
      ? r.rtdbKey.trim()
      : typeof r._id === 'string' && r._id.trim()
      ? r._id.trim()
      : undefined);

  return {
    ...raw,
    rtdbKey: resolvedDocKey,
    rtdbNodePath: resolvedNodePath,
    phone,
    uid,
    userId: uid,
    myInviteCode: String(r.myInviteCode || ''),
    invitedBy,
    referredBy: invitedBy,
    fullName,
    username: fullName,
    balance: Number(r.balance ?? r.availableBalance ?? r.walletBalance ?? 0),
    availableBalance: Number(r.balance ?? r.availableBalance ?? r.walletBalance ?? 0),
    purchaseAmount: Number(r.purchaseAmount || 0),
    saleAmount: Number(r.saleAmount || 0),
    collectionAmount: Number(r.collectionAmount ?? r.purchaseAmount ?? 0),
    buyBonusTotal: Number(r.buyBonusTotal || 0),
    referralEarnings: Number(r.referralEarnings || 0),
    todaysIncome: Number(r.todaysIncome || 0),
    todaysIncomeManualDate:
      typeof r.todaysIncomeManualDate === 'string' ? r.todaysIncomeManualDate : undefined,
    buyCount: Number(r.buyCount || 0),
    isOnline: r.isOnline !== undefined ? isFlagTrue(r.isOnline) : true,
    lastActiveAt: rawLastSeen ? normalizeIsoTimestamp(rawLastSeen) || undefined : undefined,
    presenceOnline,
    blocked,
    status,
    isAdmin: isFlagTrue(r.isAdmin),
    role: String(r.role || '').trim().toLowerCase() === 'admin' ? 'admin' : 'user',
    canBypassMaintenance: isFlagTrue(r.canBypassMaintenance),
    adminGrantedAt:
      typeof r.adminGrantedAt === 'string' && r.adminGrantedAt.trim()
        ? normalizeIsoTimestamp(r.adminGrantedAt)
        : undefined,
    adminNotes: typeof r.adminNotes === 'string' ? r.adminNotes : '',
    autoSellEnabled:
      r.autoSellEnabled !== undefined ? isFlagTrue(r.autoSellEnabled) : undefined,
    autoSellStartedAt:
      typeof r.autoSellStartedAt === 'string' ? r.autoSellStartedAt : undefined,
    autoSellNextTriggerAt:
      typeof r.autoSellNextTriggerAt === 'number' && Number.isFinite(r.autoSellNextTriggerAt)
        ? r.autoSellNextTriggerAt
        : undefined,
    autoSellCooldownUntil:
      typeof r.autoSellCooldownUntil === 'number' && Number.isFinite(r.autoSellCooldownUntil)
        ? r.autoSellCooldownUntil
        : undefined,
    autoSellCycleCount:
      typeof r.autoSellCycleCount === 'number' && Number.isFinite(r.autoSellCycleCount)
        ? r.autoSellCycleCount
        : undefined,
    qualifiedValid: isFlagTrue(r.qualifiedValid),
    qualifiedValidAt:
      typeof r.qualifiedValidAt === 'string' && r.qualifiedValidAt.trim()
        ? normalizeIsoTimestamp(r.qualifiedValidAt)
        : undefined,
    milestonesAwarded: isFlagTrue(r.milestonesAwarded),
    deleted: isFlagTrue(r.deleted),
    dailyTasks:
      r.dailyTasks && typeof r.dailyTasks === 'object'
        ? (r.dailyTasks as Record<string, DailyTaskClaimRecord>)
        : undefined,
    createdAt: normalizeIsoTimestamp(r.createdAt ?? r.timestamp),
    deletedAt: r.deletedAt ? normalizeIsoTimestamp(r.deletedAt) : undefined,
  };
}

export function isUserPresenceOnline(
  user: UserProfile | null | undefined,
  nowMs = Date.now()
): {
  online: boolean;
  lastSeenMs: number;
  label: 'Online' | 'Offline';
  lastSeenText: string;
} {
  if (!user || user.deleted || isUserBlocked(user)) {
    return {
      online: false,
      lastSeenMs: 0,
      label: 'Offline',
      lastSeenText: 'No activity yet',
    };
  }
  const lastSeenMs = toTimestampMs(user.lastActiveAt);
  const withinWindow =
    lastSeenMs > 0 && nowMs - lastSeenMs <= PRESENCE_ONLINE_WINDOW_MS;
  const rawStatus = String(user.status || '').trim().toLowerCase();
  const online =
    user.presenceOnline !== false &&
    rawStatus !== 'offline' &&
    (withinWindow || (lastSeenMs === 0 && user.presenceOnline === true));
  if (online) {
    return {
      online: true,
      lastSeenMs,
      label: 'Online',
      lastSeenText: 'Active now',
    };
  }
  if (!lastSeenMs) {
    return {
      online: false,
      lastSeenMs: 0,
      label: 'Offline',
      lastSeenText: 'No recent activity',
    };
  }
  const diffSec = Math.max(0, Math.floor((nowMs - lastSeenMs) / 1000));
  let lastSeenText = '';
  if (diffSec < 60) {
    lastSeenText = 'Just went offline';
  } else if (diffSec < 3600) {
    lastSeenText = `${Math.floor(diffSec / 60)}m ago`;
  } else if (diffSec < 86400) {
    lastSeenText = `${Math.floor(diffSec / 3600)}h ago`;
  } else {
    lastSeenText = formatTimestamp(lastSeenMs);
  }
  return {
    online: false,
    lastSeenMs,
    label: 'Offline',
    lastSeenText,
  };
}

export function getClaimExpiresAtMs(
  item: {
    claimExpiresAt?: number | string;
    claimedAt?: string;
    createdAt?: string;
  } | null | undefined
): number {
  if (!item) return 0;
  const explicit = toTimestampMs(item.claimExpiresAt);
  if (explicit > 0) return explicit;
  const claimed = toTimestampMs(item.claimedAt);
  if (claimed > 0) return claimed + CLAIM_TIMEOUT_MS;
  return 0;
}

export function formatRemainingMmSs(expiresAtMs: number, nowMs = Date.now()): string {
  const remainingSec = Math.max(0, Math.ceil((expiresAtMs - nowMs) / 1000));
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function hasCompleteProof(dep: DepositRequest | null | undefined): boolean {
  if (!dep) return false;
  if (dep.hasCompleteProof === false || dep.proofSubmitted === false) return false;
  const tid = String(dep.tid || '').trim();
  const shot = String(dep.screenshotUrl || '').trim();
  return shot.length > 0 && tid.length > 0 && !tid.startsWith('Awaiting');
}

export function hasValidDepositProof(dep: DepositRequest | null | undefined): boolean {
  return hasCompleteProof(dep);
}

export function hasSubmittedPaymentForAdmin(dep: DepositRequest | null | undefined): boolean {
  if (!dep) return false;
  if (hasCompleteProof(dep)) return true;
  if (dep.hasCompleteProof === false || dep.proofSubmitted === false) return false;
  const tid = String(dep.tid || '').trim();
  const shot = String(dep.screenshotUrl || '').trim();
  if (shot.length > 0 && !tid.startsWith('Awaiting')) return true;
  return tid.length > 0 && !tid.startsWith('Awaiting') && tid !== String(dep.id || '').trim();
}

export function hasCompleteOrderProof(order: TradeOrder | null | undefined): boolean {
  if (!order) return false;
  if (order.hasCompleteProof === false) return false;
  const tid = String(order.paymentTxId || '').trim();
  const shot = String(order.paymentProofUrl || '').trim();
  return shot.length > 0 && tid.length > 0 && !tid.startsWith('Awaiting');
}

function normalizeDepositStatusValue(rawStatus: unknown): DepositRequest['status'] {
  const st = String(rawStatus || 'pending').trim().toLowerCase();
  if (
    st === 'approved' ||
    st === 'success' ||
    st === 'completed' ||
    st === 'paid' ||
    st === 'verified'
  ) {
    return 'approved';
  }
  if (st === 'rejected' || st === 'declined') {
    return 'rejected';
  }
  if (st === 'cancelled' || st === 'canceled') {
    return 'cancelled';
  }
  return 'pending';
}

function normalizeTradeOrderStatusValue(rawStatus: unknown): TradeOrder['status'] {
  const st = String(rawStatus || 'available').trim().toLowerCase();
  if (st === 'claimed' || st === 'locked') return 'claimed';
  if (st === 'paid' || st === 'proof_submitted') return 'paid';
  if (st === 'completed') return 'completed';
  if (st === 'success' || st === 'approved') return 'Success';
  if (st === 'cancelled' || st === 'canceled' || st === 'rejected') return 'cancelled';
  return 'available';
}

function normalizeAutoSellStatusValue(rawStatus: unknown): AutoSellOrder['status'] {
  const st = String(rawStatus || 'live').trim().toLowerCase();
  if (st === 'success' || st === 'completed' || st === 'approved') return 'Success';
  if (st === 'paid') return 'Paid';
  if (st === 'cancelled' || st === 'canceled') return 'cancelled';
  if (st === 'rejected') return 'rejected';
  if (st === 'processing') return 'processing';
  if (st === 'claimed') return 'claimed';
  if (st === 'pending') return 'Pending';
  return 'live';
}

function normalizeDepositRecord(raw: DepositRequest): DepositRequest {
  const r = raw as unknown as Record<string, unknown>;
  const amountPkr = Number(r.amountPkr ?? r.amount ?? r.pkrAmount ?? 0);
  const reward = calculateBuyReward(amountPkr);
  const tidStr = String(
    r.tid || r.paymentTxId || r.transactionId || r.txId || r.trxId || r.utr || ''
  ).trim();
  const screenshotRaw =
    r.screenshotUrl ??
    r.paymentProofUrl ??
    r.screenshot ??
    r.proofUrl ??
    r.receiptUrl ??
    r.imageUrl ??
    r.proofImage;
  const screenshotStr = typeof screenshotRaw === 'string' ? screenshotRaw : '';
  const hasExplicitProofFlag = typeof r.proofSubmitted === 'boolean';
  const inferredProof =
    screenshotStr.trim().length > 0 &&
    tidStr.length > 0 &&
    !tidStr.startsWith('Awaiting');
  const resolvedProof = hasExplicitProofFlag ? Boolean(r.proofSubmitted) : inferredProof;
  const resolvedCompleteProof =
    typeof r.hasCompleteProof === 'boolean'
      ? Boolean(r.hasCompleteProof) && inferredProof
      : resolvedProof && inferredProof;

  const rawReqType = String(r.requestType || r.type || r.orderType || '')
    .trim()
    .toLowerCase();
  const requestType: DepositRequest['requestType'] =
    rawReqType === 'sell' || rawReqType === 'withdraw'
      ? 'sell'
      : rawReqType === 'usdt_deposit' || rawReqType === 'usdt'
      ? 'usdt_deposit'
      : rawReqType === 'buy'
      ? 'buy'
      : raw.requestType;

  return {
    ...raw,
    orderNumber:
      typeof r.orderNumber === 'string' && r.orderNumber.trim()
        ? r.orderNumber.trim().toUpperCase()
        : undefined,
    userPhone: String(r.userPhone || r.phone || r.buyerPhone || ''),
    userUid: String(r.userUid || r.uid || r.userId || ''),
    requestType,
    orderId: typeof r.orderId === 'string' ? r.orderId : undefined,
    mode:
      (r.mode as DepositRequest['mode']) ||
      (requestType === 'usdt_deposit' ? 'USDT (BEP-20)' : 'PKR'),
    amountPkr,
    rewardPercent: Number(r.rewardPercent ?? reward.ratePercent),
    baseRewardPkr:
      r.baseRewardPkr !== undefined ? Number(r.baseRewardPkr) : reward.rewardPkr,
    extraBonusUsdt: r.extraBonusUsdt !== undefined ? Number(r.extraBonusUsdt) : 0,
    extraBonusPkr: r.extraBonusPkr !== undefined ? Number(r.extraBonusPkr) : 0,
    rewardPkr: Number(r.rewardPkr ?? reward.rewardPkr),
    tid: tidStr || String(raw.id || ''),
    screenshotUrl: screenshotStr,
    screenshotHash:
      typeof r.screenshotHash === 'string' && r.screenshotHash.trim()
        ? r.screenshotHash.trim()
        : undefined,
    proofSubmitted: resolvedProof,
    hasCompleteProof: resolvedCompleteProof,
    status: normalizeDepositStatusValue(r.status),
    cancelReason:
      typeof r.cancelReason === 'string' && r.cancelReason.trim()
        ? r.cancelReason.trim()
        : undefined,
    claimedAt: r.claimedAt ? normalizeIsoTimestamp(r.claimedAt) : undefined,
    claimExpiresAt:
      r.claimExpiresAt !== undefined && r.claimExpiresAt !== null
        ? (r.claimExpiresAt as number | string)
        : undefined,
    createdAt: normalizeIsoTimestamp(r.createdAt ?? r.timestamp),
    paidAt: r.paidAt ? normalizeIsoTimestamp(r.paidAt) : undefined,
    processedAt: r.processedAt ? normalizeIsoTimestamp(r.processedAt) : undefined,
    deleted: isFlagTrue(r.deleted),
    deletedAt: r.deletedAt ? normalizeIsoTimestamp(r.deletedAt) : undefined,
  };
}

function normalizeOrderRecord(raw: TradeOrder, sourceCollection?: string): TradeOrder {
  const r = raw as unknown as Record<string, unknown>;
  const tx = String(
    r.paymentTxId || r.tid || r.txId || r.transactionId || r.trxId || ''
  ).trim();
  const shotRaw =
    r.paymentProofUrl ?? r.screenshotUrl ?? r.screenshot ?? r.proofUrl ?? r.imageUrl;
  const shot = typeof shotRaw === 'string' ? shotRaw.trim() : '';
  const inferredComplete = shot.length > 0 && tx.length > 0 && !tx.startsWith('Awaiting');
  const rawType = String(r.type || r.orderType || 'buy').trim().toLowerCase();
  const type: TradeOrder['type'] =
    rawType === 'sell' || rawType === 'withdraw' ? 'sell' : 'buy';
  return {
    ...raw,
    sourceCollection:
      sourceCollection ||
      (typeof r.sourceCollection === 'string' && r.sourceCollection.trim()
        ? r.sourceCollection.trim()
        : undefined),
    orderNumber:
      typeof r.orderNumber === 'string' && r.orderNumber.trim()
        ? r.orderNumber.trim().toUpperCase()
        : undefined,
    type,
    currency:
      String(r.currency || 'PKR').trim().toUpperCase() === 'USDT' ? 'USDT' : 'PKR',
    amount: Number(r.amount ?? r.amountPkr ?? 0),
    walletTag: String(r.walletTag || r.walletProvider || r.channel || r.bankName || 'PKR Wallet'),
    sellerPhone:
      typeof (r.sellerPhone || r.userPhone || r.phone) === 'string'
        ? String(r.sellerPhone || r.userPhone || r.phone)
        : undefined,
    sellerUid:
      typeof (r.sellerUid || r.userUid || r.uid || r.userId) === 'string'
        ? String(r.sellerUid || r.userUid || r.uid || r.userId)
        : undefined,
    sellerName:
      typeof (r.sellerName || r.userName) === 'string'
        ? String(r.sellerName || r.userName)
        : undefined,
    sellerUsername: typeof r.sellerUsername === 'string' ? r.sellerUsername : undefined,
    claimedBy:
      typeof (r.claimedBy || r.buyerPhone) === 'string'
        ? String(r.claimedBy || r.buyerPhone)
        : undefined,
    claimedByUid:
      typeof (r.claimedByUid || r.buyerUid) === 'string'
        ? String(r.claimedByUid || r.buyerUid)
        : undefined,
    paymentTxId: tx || undefined,
    paymentProofUrl: shot || undefined,
    isAutoSell: isFlagTrue(r.isAutoSell) || type === 'sell',
    isAdminCatalog: isFlagTrue(r.isAdminCatalog),
    customBonusNote:
      typeof r.customBonusNote === 'string' && r.customBonusNote.trim()
        ? r.customBonusNote.trim()
        : undefined,
    cancelReason:
      typeof r.cancelReason === 'string' && r.cancelReason.trim()
        ? r.cancelReason.trim()
        : undefined,
    claimedAt: r.claimedAt ? normalizeIsoTimestamp(r.claimedAt) : undefined,
    claimExpiresAt:
      r.claimExpiresAt !== undefined && r.claimExpiresAt !== null
        ? (r.claimExpiresAt as number | string)
        : undefined,
    screenshotHash:
      typeof r.screenshotHash === 'string' && r.screenshotHash.trim()
        ? r.screenshotHash.trim()
        : undefined,
    hasCompleteProof:
      typeof r.hasCompleteProof === 'boolean'
        ? Boolean(r.hasCompleteProof) && inferredComplete
        : inferredComplete,
    status: normalizeTradeOrderStatusValue(r.status),
    createdAt: normalizeIsoTimestamp(r.createdAt ?? r.timestamp),
    deleted: isFlagTrue(r.deleted),
    deletedAt: r.deletedAt ? normalizeIsoTimestamp(r.deletedAt) : undefined,
  };
}

function normalizeAutoSellRecord(
  raw: AutoSellOrder,
  sourceCollection?: string
): AutoSellOrder {
  const r = raw as unknown as Record<string, unknown>;
  const amountPkr = Number(r.amountPkr ?? r.amount ?? 0);
  return {
    ...raw,
    sourceCollection:
      sourceCollection ||
      (typeof r.sourceCollection === 'string' && r.sourceCollection.trim()
        ? r.sourceCollection.trim()
        : undefined),
    orderNumber:
      typeof r.orderNumber === 'string' && r.orderNumber.trim()
        ? r.orderNumber.trim().toUpperCase()
        : undefined,
    sellerPhone: String(r.sellerPhone || r.userPhone || r.phone || ''),
    sellerUid: String(r.sellerUid || r.userUid || r.uid || r.userId || ''),
    sellerName:
      typeof (r.sellerName || r.userName) === 'string'
        ? String(r.sellerName || r.userName)
        : undefined,
    sellerUsername:
      typeof (r.sellerUsername || r.username) === 'string'
        ? String(r.sellerUsername || r.username)
        : undefined,
    amountPkr,
    walletTag: String(r.walletTag || r.walletProvider || r.bankName || 'PKR Wallet'),
    accountTitle: String(r.accountTitle || r.walletTitle || ''),
    accountNumber: String(r.accountNumber || r.walletNumber || ''),
    bankName:
      typeof (r.bankName || r.walletProvider) === 'string' &&
      String(r.bankName || r.walletProvider).trim()
        ? String(r.bankName || r.walletProvider).trim()
        : undefined,
    rangeId: (r.rangeId as AutoSellOrder['rangeId']) || matchPkrRangeId(amountPkr),
    status: normalizeAutoSellStatusValue(r.status),
    cancelReason:
      typeof r.cancelReason === 'string' && r.cancelReason.trim()
        ? r.cancelReason.trim()
        : undefined,
    createdAt: normalizeIsoTimestamp(r.createdAt ?? r.timestamp ?? r.date),
    updatedAt: r.updatedAt ? normalizeIsoTimestamp(r.updatedAt) : undefined,
    completedAt: r.completedAt ? normalizeIsoTimestamp(r.completedAt) : undefined,
    paidAt: r.paidAt ? normalizeIsoTimestamp(r.paidAt) : undefined,
    deleted: isFlagTrue(r.deleted),
    deletedAt: r.deletedAt ? normalizeIsoTimestamp(r.deletedAt) : undefined,
  };
}

function normalizeUserEditLogRecord(raw: UserEditLog): UserEditLog {
  const r = raw as unknown as Record<string, unknown>;
  return {
    id: String(r.id || ''),
    uid: String(r.uid || ''),
    userName: String(r.userName || r.username || ''),
    phone: String(r.phone || ''),
    fieldChanged: String(r.fieldChanged || 'Account Detail'),
    oldValue: String(r.oldValue ?? '—'),
    newValue: String(r.newValue ?? '—'),
    timestamp: normalizeIsoTimestamp(r.timestamp ?? r.createdAt),
  };
}

function mapCollection<T extends { id?: string }>(raw: Record<string, T> | null | undefined): T[] {
  if (!raw || typeof raw !== 'object') return [];
  return Object.entries(raw)
    .filter(([, val]) => Boolean(val && typeof val === 'object'))
    .map(([key, val]) => ({ ...val, id: val.id || key }));
}

function normalizeUsersMap(
  raw: Record<string, UserProfile> | null | undefined,
  collectionPath = 'users'
): Record<string, UserProfile> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, UserProfile> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (val && typeof val === 'object') {
      out[key] = normalizeUserRecord(val, key, `${collectionPath}/${key}`);
    }
  }
  return out;
}

function isSingleUserObject(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const r = raw as Record<string, unknown>;
  return (
    typeof r.phone === 'string' ||
    typeof r.uid === 'string' ||
    typeof r.userId === 'string' ||
    typeof r.myInviteCode === 'string' ||
    typeof r.password === 'string' ||
    typeof r.balance === 'number' ||
    typeof r.availableBalance === 'number'
  );
}

function mergeUsersBucketIntoMap(
  target: Record<string, UserProfile>,
  rawNode: unknown,
  rootKey: string,
  overwriteExisting = false
): void {
  if (!rawNode || typeof rawNode !== 'object') return;
  if (isSingleUserObject(rawNode)) {
    const cleanKey = sanitizePhoneKey(rootKey.replace(/^user_/i, '')) || rootKey;
    const normalized = normalizeUserRecord(rawNode as UserProfile, cleanKey, rootKey);
    const storeKey = sanitizePhoneKey(normalized.phone) || cleanKey;
    if (overwriteExisting || !target[storeKey]) {
      target[storeKey] = normalized;
    }
    return;
  }
  const normalizedMap = normalizeUsersMap(rawNode as Record<string, UserProfile>, rootKey);
  for (const [k, u] of Object.entries(normalizedMap)) {
    if (overwriteExisting || !target[k]) {
      target[k] = u;
    }
  }
}

function normalizeDeletedUsersMap(
  raw: Record<string, unknown> | null | undefined,
  sourceCollection: string
): DeletedUserRecord[] {
  if (!raw || typeof raw !== 'object') return [];
  const out: DeletedUserRecord[] = [];
  for (const [key, val] of Object.entries(raw)) {
    if (!val || typeof val !== 'object') continue;
    const r = val as Record<string, unknown>;
    out.push({
      id: key,
      phone: String(r.phone || r.userPhone || key.replace(/^user_/i, '')),
      uid:
        typeof (r.uid || r.userUid || r.userId) === 'string' &&
        String(r.uid || r.userUid || r.userId).trim()
          ? String(r.uid || r.userUid || r.userId).trim()
          : undefined,
      deletedAt: r.deletedAt ? normalizeIsoTimestamp(r.deletedAt) : undefined,
      permanent: isFlagTrue(r.permanent),
      sourceCollection,
    });
  }
  return out;
}

// ---- Random non-sequential IDs ----
const SAFE_ALPHANUM = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomToken(length: number): string {
  const chars: string[] = [];
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const buf = new Uint32Array(length);
    crypto.getRandomValues(buf);
    for (let i = 0; i < length; i++) {
      chars.push(SAFE_ALPHANUM[buf[i] % SAFE_ALPHANUM.length]);
    }
  } else {
    for (let i = 0; i < length; i++) {
      chars.push(SAFE_ALPHANUM[Math.floor(Math.random() * SAFE_ALPHANUM.length)]);
    }
  }
  return chars.join('');
}

export function generateRandomUid(existingUsers: UserProfile[] = []): string {
  const taken = new Set(existingUsers.map((u) => (u.uid || u.userId || '').toUpperCase()));
  for (let i = 0; i < 12; i++) {
    const candidate = `UP-${randomToken(6)}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `UP-${randomToken(8)}`;
}

export function generateRandomInviteCode(existingUsers: UserProfile[] = []): string {
  const taken = new Set(existingUsers.map((u) => (u.myInviteCode || '').toUpperCase()));
  for (let i = 0; i < 12; i++) {
    const candidate = `UP${randomToken(6)}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `UP${randomToken(8)}`;
}

// ---- 50+ PKR Orders Pool per Range (100% Bound to Admin Buy Payment Accounts) ----
export function getActiveBuyPaymentAccounts(
  buyPaymentAccounts?: BuyPaymentAccounts
): BuyPaymentAccountConfig[] {
  const accounts =
    buyPaymentAccounts ||
    readLocalCache().settings.buyPaymentAccounts ||
    DEFAULT_BUY_PAYMENT_ACCOUNTS;
  return (Object.values(accounts) as BuyPaymentAccountConfig[]).filter(
    (c) => c.active && c.accountNumber.trim().length > 0
  );
}

export function hasAnyActiveBuyPaymentAccount(
  buyPaymentAccounts?: BuyPaymentAccounts
): boolean {
  return getActiveBuyPaymentAccounts(buyPaymentAccounts).length > 0;
}

export function matchBuyMethodKey(
  walletTag?: string,
  bankName?: string,
  buyPaymentAccounts?: BuyPaymentAccounts
): BuyPaymentMethodKey {
  const accounts =
    buyPaymentAccounts ||
    readLocalCache().settings.buyPaymentAccounts ||
    DEFAULT_BUY_PAYMENT_ACCOUNTS;
  const tagClean = String(walletTag || '').trim().toLowerCase();
  const bankClean = String(bankName || '').trim().toLowerCase();

  if (tagClean || bankClean) {
    for (const [key, cfg] of Object.entries(accounts)) {
      if (!cfg) continue;
      const m = String(cfg.method || '').trim().toLowerCase();
      const b = String(cfg.bankName || '').trim().toLowerCase();
      const k = key.trim().toLowerCase();
      if (
        (tagClean && (tagClean === k || tagClean === m || (b && tagClean === b))) ||
        (bankClean && (bankClean === k || bankClean === m || (b && bankClean === b)))
      ) {
        return key;
      }
    }
  }

  const txt = `${walletTag || ''} ${bankName || ''}`.toLowerCase();
  for (const [key, cfg] of Object.entries(accounts)) {
    if (!cfg || !cfg.isCustom) continue;
    const m = String(cfg.method || '').trim().toLowerCase();
    const b = String(cfg.bankName || '').trim().toLowerCase();
    if ((m && txt.includes(m)) || (b && txt.includes(b))) {
      return key;
    }
  }

  if (txt.includes('easy')) return 'easypaisa';
  if (txt.includes('jazz')) return 'jazzcash';
  if (txt.includes('upaisa') || txt.includes('u-paisa')) return 'upaisa';
  if (txt.includes('naya')) return 'nayapay';
  if (txt.includes('sada')) return 'sadapay';
  if (txt.includes('meezan')) return 'meezan';
  if (txt.includes('bank') || txt.includes('hbl') || txt.includes('iban')) {
    return 'bank';
  }
  return 'easypaisa';
}

export function isBuyOrderMethodAvailable(
  order: Pick<TradeOrder, 'walletTag' | 'bankName'>,
  buyPaymentAccounts?: BuyPaymentAccounts
): boolean {
  const accounts =
    buyPaymentAccounts ||
    readLocalCache().settings.buyPaymentAccounts ||
    DEFAULT_BUY_PAYMENT_ACCOUNTS;
  const activeConfigs = getActiveBuyPaymentAccounts(accounts);
  if (activeConfigs.length === 0) return false;
  const methodKey = matchBuyMethodKey(order.walletTag, order.bankName, accounts);
  const directCfg = accounts[methodKey];
  if (directCfg && !directCfg.active) return false;
  return Boolean(directCfg && directCfg.active && directCfg.accountNumber.trim().length > 0);
}

export function applyBuyPaymentAccountToOrder(
  order: TradeOrder,
  buyPaymentAccounts?: BuyPaymentAccounts
): TradeOrder {
  const accounts =
    buyPaymentAccounts ||
    readLocalCache().settings.buyPaymentAccounts ||
    DEFAULT_BUY_PAYMENT_ACCOUNTS;
  const activeConfigs = getActiveBuyPaymentAccounts(accounts);
  const methodKey = matchBuyMethodKey(order.walletTag, order.bankName, accounts);
  const directCfg = accounts[methodKey];

  if (activeConfigs.length === 0) {
    return {
      ...order,
      walletTag: directCfg?.method || order.walletTag || 'EasyPaisa',
      accountNumber: '',
      accountTitle: '',
      bankName: directCfg?.bankName || order.bankName || order.walletTag || 'EasyPaisa',
    };
  }

  let chosen: BuyPaymentAccountConfig =
    directCfg && directCfg.active && directCfg.accountNumber.trim().length > 0
      ? directCfg
      : activeConfigs[0];

  if (!(directCfg && directCfg.active && directCfg.accountNumber.trim().length > 0)) {
    let hash = 0;
    for (let i = 0; i < order.id.length; i++) {
      hash = (hash * 31 + order.id.charCodeAt(i)) | 0;
    }
    chosen = activeConfigs[Math.abs(hash) % activeConfigs.length];
  }

  return {
    ...order,
    walletTag: chosen.method,
    accountNumber: chosen.accountNumber.trim(),
    accountTitle: chosen.accountTitle.trim() || chosen.method,
    bankName: chosen.bankName?.trim() || chosen.method,
  };
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function deduplicateOrdersByNumber<
  T extends { id: string; orderNumber?: string }
>(items: T[]): T[] {
  const seenIds = new Set<string>();
  const seenNumbers = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (!item || !item.id) continue;
    const normId = String(item.id).trim().toLowerCase();
    const normNum = item.orderNumber
      ? String(item.orderNumber).trim().toUpperCase()
      : '';
    if (seenIds.has(normId)) continue;
    if (normNum && seenNumbers.has(normNum)) continue;
    seenIds.add(normId);
    if (normNum) seenNumbers.add(normNum);
    out.push(item);
  }
  return out;
}

export function deduplicateActiveDeposits(items: DepositRequest[]): DepositRequest[] {
  const seenIds = new Set<string>();
  const seenPendingNumbers = new Set<string>();
  const out: DepositRequest[] = [];
  for (const dep of items) {
    if (!dep || !dep.id) continue;
    const normId = String(dep.id).trim().toLowerCase();
    if (seenIds.has(normId)) continue;
    if (!dep.deleted && dep.status === 'pending' && dep.orderNumber) {
      const normNum = String(dep.orderNumber).trim().toUpperCase();
      if (seenPendingNumbers.has(normNum)) continue;
      seenPendingNumbers.add(normNum);
    }
    seenIds.add(normId);
    out.push(dep);
  }
  return out;
}

export function generateUniqueOrderNumber(
  existingCollections?: {
    orders?: TradeOrder[];
    buyCatalogOrders?: TradeOrder[];
    autoSellOrders?: AutoSellOrder[];
  }
): string {
  const cache = readLocalCache();
  const taken = new Set<string>();
  const collect = (list: Array<{ id?: string; orderNumber?: string }>) => {
    for (const item of list) {
      if (item.id) taken.add(String(item.id).trim().toUpperCase());
      if (item.orderNumber) taken.add(String(item.orderNumber).trim().toUpperCase());
    }
  };
  collect(existingCollections?.orders || cache.orders);
  collect(existingCollections?.buyCatalogOrders || cache.buyCatalogOrders || []);
  collect(existingCollections?.autoSellOrders || cache.autoSellOrders);

  for (let i = 0; i < 16; i++) {
    const candidate = `ORD-${Date.now().toString().slice(-5)}-${randomToken(4)}`;
    if (!taken.has(candidate.toUpperCase())) return candidate;
  }
  return `ORD-${Date.now()}-${randomToken(6)}`;
}

const RANGE_POOL_COUNTS: Record<PkrRangeId, number> = {
  '500-2k': 10,
  '2k-5k': 10,
  '5k-10k': 18,
  '10k-25k': 30,
  '25k+': 55,
};

// Strictly > 500 PKR and <= 2000 PKR, weighted mostly between 1,000 and 2,000 PKR (10-order pool)
const FIVE_HUNDRED_TO_2K_WEIGHTED_AMOUNTS = [
  1200, 1500, 1800, 1400, 1600, 1100, 1900, 1500, 800, 900,
];

export function getExpectedRangePoolTarget(rangeId: PkrRangeId): number {
  return RANGE_POOL_COUNTS[rangeId] ?? 10;
}

function getSyntheticPoolForRange(
  rangeId: PkrRangeId,
  buyPaymentAccounts?: BuyPaymentAccounts
): TradeOrder[] {
  const activeConfigs = getActiveBuyPaymentAccounts(buyPaymentAccounts);
  const fallbackMethods: BuyPaymentAccountConfig[] =
    activeConfigs.length > 0
      ? activeConfigs
      : [
          { ...DEFAULT_BUY_PAYMENT_ACCOUNTS.easypaisa, accountNumber: '', accountTitle: '', active: false },
          { ...DEFAULT_BUY_PAYMENT_ACCOUNTS.jazzcash, accountNumber: '', accountTitle: '', active: false },
          { ...DEFAULT_BUY_PAYMENT_ACCOUNTS.upaisa, accountNumber: '', accountTitle: '', active: false },
        ];
  const rangeCfg = PKR_ORDER_RANGES.find((r) => r.id === rangeId) || PKR_ORDER_RANGES[0];
  const TARGET_PER_RANGE = RANGE_POOL_COUNTS[rangeId] ?? 10;
  const rangeIndex = PKR_ORDER_RANGES.findIndex((r) => r.id === rangeId);
  const rand = seededRandom(104729 + rangeIndex * 7919);

  const baseTime = Date.UTC(2026, 11, 14, 8, 0, 0);
  const pool: TradeOrder[] = [];
  for (let i = 0; i < TARGET_PER_RANGE; i++) {
    const id = `pkr-pool-${rangeId}-${i + 1}`;
    const orderNumber = `ORD-${rangeId.toUpperCase()}-${String(i + 1).padStart(2, '0')}`;
    let clampedAmt: number;
    if (rangeId === '500-2k') {
      clampedAmt =
        FIVE_HUNDRED_TO_2K_WEIGHTED_AMOUNTS[i % FIVE_HUNDRED_TO_2K_WEIGHTED_AMOUNTS.length];
    } else {
      const effectiveMax = rangeId === '25k+' ? 95000 : rangeCfg.max;
      const span = Math.max(10, effectiveMax - rangeCfg.min);
      const rawAmt = rangeCfg.min + Math.floor(rand() * span);
      const rounded =
        rangeCfg.min >= 5000
          ? Math.max(rangeCfg.min, Math.round(rawAmt / 100) * 100)
          : rangeCfg.min >= 500
          ? Math.max(rangeCfg.min, Math.round(rawAmt / 50) * 50)
          : Math.max(rangeCfg.min, Math.round(rawAmt / 10) * 10);
      clampedAmt = Math.min(effectiveMax, Math.max(rangeCfg.min, rounded));
    }

    const cfg = fallbackMethods[(i + rangeIndex) % fallbackMethods.length];

    pool.push({
      id,
      orderNumber,
      type: 'buy',
      currency: 'PKR',
      amount: clampedAmt,
      rangeId,
      walletTag: cfg.method,
      accountTitle: cfg.accountTitle.trim(),
      accountNumber: cfg.accountNumber.trim(),
      bankName: cfg.bankName?.trim() || cfg.method,
      active: true,
      status: 'available',
      createdAt: new Date(baseTime - (i + 1) * 180_000).toISOString(),
      isSyntheticPool: true,
    });
  }
  return pool;
}

export function buildPkrOrderFeedForRange(
  rangeId: PkrRangeId,
  liveOrders: TradeOrder[],
  autoSellOrders: AutoSellOrder[],
  shuffleSeed: number,
  buyPaymentAccounts?: BuyPaymentAccounts,
  buyCatalogOrders?: TradeOrder[]
): TradeOrder[] {
  const rangeIndex = PKR_ORDER_RANGES.findIndex((r) => r.id === rangeId);
  const cache = readLocalCache();
  const accounts = buyPaymentAccounts || cache.settings.buyPaymentAccounts;
  const catalogSource = deduplicateOrdersByNumber(buyCatalogOrders || cache.buyCatalogOrders || []);

  const liveOrderById = new Map(liveOrders.map((o) => [o.id, o]));

  // Hide claimed, paid, completed, Success, and cancelled orders immediately from public Buy feed
  const isHiddenFromBrowseStatus = (rawStatus: unknown): boolean => {
    const s = String(rawStatus || '').trim().toLowerCase();
    return (
      s === 'claimed' ||
      s === 'paid' ||
      s === 'cancelled' ||
      s === 'canceled' ||
      s === 'rejected' ||
      s === 'completed' ||
      s === 'success' ||
      s === 'approved'
    );
  };

  const liveAutoSellAsOrders: TradeOrder[] = autoSellOrders
    .filter(
      (o) =>
        !o.deleted &&
        !o.completedAt &&
        Number(o.amountPkr || 0) >= MIN_COLLECTION_BALANCE_PKR &&
        !isHiddenFromBrowseStatus(o.status)
    )
    .filter((o) => matchPkrRangeId(o.amountPkr) === rangeId)
    .map((o): TradeOrder | null => {
      const linked = liveOrderById.get(o.id);
      if (linked && (String(linked.status || '').trim().toLowerCase() !== 'available' || Boolean(linked.completedAt))) {
        return null;
      }
      return {
        id: o.id,
        orderNumber: o.orderNumber || linked?.orderNumber,
        type: 'buy',
        currency: 'PKR',
        amount: Number(o.amountPkr),
        rangeId: matchPkrRangeId(o.amountPkr),
        walletTag: o.walletTag || 'EasyPaisa',
        accountTitle: o.accountTitle,
        accountNumber: o.accountNumber,
        bankName: o.bankName,
        sellerPhone: o.sellerPhone,
        sellerUid: o.sellerUid,
        sellerName: o.sellerName,
        sellerUsername: o.sellerUsername,
        isAutoSell: true,
        active: true,
        status: 'available',
        createdAt: o.createdAt,
      };
    })
    .filter((item): item is TradeOrder => item !== null);

  const autoIds = new Set(liveAutoSellAsOrders.map((a) => a.id));
  const allLiveOrderIds = new Set(liveOrders.map((o) => o.id));
  const allLiveOrderNumbers = new Set(
    liveOrders
      .map((o) => (o.orderNumber ? o.orderNumber.trim().toUpperCase() : ''))
      .filter(Boolean)
  );

  const realRtdbOrders = liveOrders.filter(
    (o) =>
      !o.deleted &&
      !o.completedAt &&
      o.type === 'buy' &&
      o.currency === 'PKR' &&
      Number(o.amount || 0) >= MIN_COLLECTION_BALANCE_PKR &&
      o.active !== false &&
      String(o.status || '').trim().toLowerCase() === 'available' &&
      !autoIds.has(o.id) &&
      matchPkrRangeId(o.amount) === rangeId
  );

  const activeCatalogOrders = catalogSource
    .filter(
      (o) =>
        !o.deleted &&
        !o.completedAt &&
        Number(o.amount || 0) >= MIN_COLLECTION_BALANCE_PKR &&
        o.active !== false &&
        String(o.status || '').trim().toLowerCase() === 'available' &&
        !autoIds.has(o.id) &&
        !allLiveOrderIds.has(o.id) &&
        !(o.orderNumber && allLiveOrderNumbers.has(o.orderNumber.trim().toUpperCase())) &&
        matchPkrRangeId(o.amount) === rangeId
    )
    .map((o) => ({ ...o, isAdminCatalog: true }));

  const allLive = deduplicateOrdersByNumber([
    ...liveAutoSellAsOrders,
    ...realRtdbOrders,
    ...activeCatalogOrders,
  ]);

  const realMap = new Map<string, TradeOrder>();
  const realNumbers = new Set<string>();
  for (const item of allLive) {
    realMap.set(item.id, item);
    if (item.orderNumber) realNumbers.add(item.orderNumber.trim().toUpperCase());
  }

  const basePool = getSyntheticPoolForRange(rangeId, accounts);
  let syntheticPool = basePool.filter(
    (o) =>
      !realMap.has(o.id) &&
      !allLiveOrderIds.has(o.id) &&
      !(o.orderNumber && realNumbers.has(o.orderNumber.trim().toUpperCase())) &&
      !(o.orderNumber && allLiveOrderNumbers.has(o.orderNumber.trim().toUpperCase()))
  );

  // Keep 500 - 2K and 2K - 5K capped at 10 orders and never refill slots consumed/completed in this range
  if (rangeId === '500-2k' || rangeId === '2k-5k') {
    const cap = RANGE_POOL_COUNTS[rangeId];
    const consumedIds = new Set<string>();
    for (const o of liveOrders) {
      if (o.deleted || o.type !== 'buy' || o.currency !== 'PKR') continue;
      if (matchPkrRangeId(o.amount) !== rangeId) continue;
      const st = String(o.status || '').trim().toLowerCase();
      if (
        st === 'claimed' ||
        st === 'paid' ||
        st === 'completed' ||
        st === 'success' ||
        st === 'approved' ||
        Boolean(o.completedAt)
      ) {
        consumedIds.add(o.id);
      }
    }
    for (const d of cache.deposits) {
      if (d.deleted || d.mode !== 'PKR' || d.requestType === 'sell') continue;
      if (matchPkrRangeId(d.amountPkr) !== rangeId) continue;
      const dst = String(d.status || '').trim().toLowerCase();
      if (dst === 'approved' || dst === 'success' || dst === 'paid') {
        consumedIds.add(d.orderId || d.id);
      }
    }
    const remainingSlots = Math.max(0, cap - consumedIds.size - allLive.length);
    syntheticPool = syntheticPool.slice(0, remainingSlots);
  }

  const available: TradeOrder[] = [...allLive, ...syntheticPool];

  const shuffleRand = seededRandom(9973 + shuffleSeed * 313 + rangeIndex * 97);
  for (let i = available.length - 1; i > 0; i--) {
    const j = Math.floor(shuffleRand() * (i + 1));
    const tmp = available[i];
    available[i] = available[j];
    available[j] = tmp;
  }

  if (shuffleSeed === 0 && allLive.length > 0) {
    available.sort((a, b) => {
      if (a.isAutoSell && !b.isAutoSell) return -1;
      if (!a.isAutoSell && b.isAutoSell) return 1;
      if (a.isAdminCatalog && !b.isAdminCatalog) return -1;
      if (!a.isAdminCatalog && b.isAdminCatalog) return 1;
      return 0;
    });
  }

  return deduplicateOrdersByNumber(available).map((ord) =>
    applyBuyPaymentAccountToOrder(ord, accounts)
  );
}

/**
 * Lightweight single-pass range counter for BuyTab filter buttons (avoids building/shuffling 5 full arrays).
 */
export function countPkrOrderRanges(
  liveOrders: TradeOrder[],
  autoSellOrders: AutoSellOrder[],
  buyCatalogOrders: TradeOrder[],
  excludePhone?: string,
  excludeUid?: string
): Record<PkrRangeId, number> {
  const counts: Record<PkrRangeId, number> = {
    '500-2k': 0,
    '2k-5k': 0,
    '5k-10k': 0,
    '10k-25k': 0,
    '25k+': 0,
  };
  const cache = readLocalCache();
  const userKey = excludePhone ? sanitizePhoneKey(excludePhone) : '';
  const myUidUpper = (excludeUid || '').trim().toUpperCase();

  const isOwnSellerOrder = (sellerPhone?: string, sellerUid?: string): boolean => {
    if (userKey && sellerPhone && sanitizePhoneKey(sellerPhone) === userKey) return true;
    if (myUidUpper && sellerUid && sellerUid.trim().toUpperCase() === myUidUpper) return true;
    return false;
  };

  const isHiddenStatus = (rawStatus: unknown): boolean => {
    const s = String(rawStatus || '').trim().toLowerCase();
    return (
      s === 'claimed' ||
      s === 'paid' ||
      s === 'cancelled' ||
      s === 'canceled' ||
      s === 'rejected' ||
      s === 'completed' ||
      s === 'success' ||
      s === 'approved'
    );
  };

  const liveOrderById = new Map<string, TradeOrder>();
  const allLiveOrderIds = new Set<string>();
  const allLiveOrderNumbers = new Set<string>();
  for (const o of liveOrders) {
    liveOrderById.set(o.id, o);
    allLiveOrderIds.add(o.id);
    if (o.orderNumber) allLiveOrderNumbers.add(o.orderNumber.trim().toUpperCase());
  }

  const seenIdsPerRange = new Map<PkrRangeId, Set<string>>();
  const seenNumsPerRange = new Map<PkrRangeId, Set<string>>();
  const liveCountPerRange = new Map<PkrRangeId, number>();
  const consumedIdsPerCappedRange: Record<'500-2k' | '2k-5k', Set<string>> = {
    '500-2k': new Set<string>(),
    '2k-5k': new Set<string>(),
  };

  for (const r of PKR_ORDER_RANGES) {
    seenIdsPerRange.set(r.id, new Set<string>());
    seenNumsPerRange.set(r.id, new Set<string>());
    liveCountPerRange.set(r.id, 0);
  }

  const tryAddLive = (
    rangeId: PkrRangeId,
    id: string,
    orderNumber?: string,
    sellerPhone?: string,
    sellerUid?: string
  ) => {
    const ids = seenIdsPerRange.get(rangeId)!;
    const nums = seenNumsPerRange.get(rangeId)!;
    const normId = id.trim().toLowerCase();
    const normNum = orderNumber ? orderNumber.trim().toUpperCase() : '';
    if (ids.has(normId)) return;
    if (normNum && nums.has(normNum)) return;
    ids.add(normId);
    if (normNum) nums.add(normNum);
    if (!isOwnSellerOrder(sellerPhone, sellerUid)) {
      liveCountPerRange.set(rangeId, (liveCountPerRange.get(rangeId) || 0) + 1);
    }
  };

  const autoIds = new Set<string>();
  for (const o of autoSellOrders) {
    if (o.deleted || o.completedAt || Number(o.amountPkr || 0) < MIN_COLLECTION_BALANCE_PKR) continue;
    if (isHiddenStatus(o.status)) continue;
    const linked = liveOrderById.get(o.id);
    if (linked && (String(linked.status || '').trim().toLowerCase() !== 'available' || Boolean(linked.completedAt))) {
      continue;
    }
    autoIds.add(o.id);
    tryAddLive(matchPkrRangeId(o.amountPkr), o.id, o.orderNumber || linked?.orderNumber, o.sellerPhone, o.sellerUid);
  }

  for (const o of liveOrders) {
    if (o.deleted || o.type !== 'buy' || o.currency !== 'PKR') continue;
    const rId = matchPkrRangeId(o.amount);
    const st = String(o.status || '').trim().toLowerCase();
    if (
      (rId === '500-2k' || rId === '2k-5k') &&
      (st === 'claimed' ||
        st === 'paid' ||
        st === 'completed' ||
        st === 'success' ||
        st === 'approved' ||
        Boolean(o.completedAt))
    ) {
      consumedIdsPerCappedRange[rId].add(o.id);
    }
    if (
      o.completedAt ||
      Number(o.amount || 0) < MIN_COLLECTION_BALANCE_PKR ||
      o.active === false ||
      st !== 'available' ||
      autoIds.has(o.id)
    ) {
      continue;
    }
    tryAddLive(rId, o.id, o.orderNumber, o.sellerPhone, o.sellerUid);
  }

  for (const o of deduplicateOrdersByNumber(buyCatalogOrders || cache.buyCatalogOrders || [])) {
    if (
      o.deleted ||
      o.completedAt ||
      Number(o.amount || 0) < MIN_COLLECTION_BALANCE_PKR ||
      o.active === false ||
      String(o.status || '').trim().toLowerCase() !== 'available' ||
      autoIds.has(o.id) ||
      allLiveOrderIds.has(o.id) ||
      (o.orderNumber && allLiveOrderNumbers.has(o.orderNumber.trim().toUpperCase()))
    ) {
      continue;
    }
    tryAddLive(matchPkrRangeId(o.amount), o.id, o.orderNumber, o.sellerPhone, o.sellerUid);
  }

  for (const d of cache.deposits) {
    if (d.deleted || d.mode !== 'PKR' || d.requestType === 'sell') continue;
    const rId = matchPkrRangeId(d.amountPkr);
    if (rId !== '500-2k' && rId !== '2k-5k') continue;
    const dst = String(d.status || '').trim().toLowerCase();
    if (dst === 'approved' || dst === 'success' || dst === 'paid') {
      consumedIdsPerCappedRange[rId].add(d.orderId || d.id);
    }
  }

  for (const r of PKR_ORDER_RANGES) {
    const cap = RANGE_POOL_COUNTS[r.id] ?? 10;
    const liveCount = liveCountPerRange.get(r.id) || 0;
    const ids = seenIdsPerRange.get(r.id)!;
    const nums = seenNumsPerRange.get(r.id)!;
    const prefix = r.id.toUpperCase();
    let availableSynthetic = 0;
    for (let i = 0; i < cap; i++) {
      const synId = `pkr-pool-${r.id}-${i + 1}`;
      const synNum = `ORD-${prefix}-${String(i + 1).padStart(2, '0')}`;
      if (
        !ids.has(synId.toLowerCase()) &&
        !allLiveOrderIds.has(synId) &&
        !nums.has(synNum) &&
        !allLiveOrderNumbers.has(synNum)
      ) {
        availableSynthetic += 1;
      }
    }
    if (r.id === '500-2k' || r.id === '2k-5k') {
      const remainingSlots = Math.max(
        0,
        cap - consumedIdsPerCappedRange[r.id].size - liveCount
      );
      availableSynthetic = Math.min(availableSynthetic, remainingSlots);
    }
    counts[r.id] = liveCount + availableSynthetic;
  }

  return counts;
}

// ---- Subscription Hub (Polling + Instant Local Event Bus) ----
type Listener<T> = (val: T) => void;
type CacheSliceName =
  | 'settings'
  | 'orders'
  | 'buyCatalogOrders'
  | 'autoSellOrders'
  | 'sellItems'
  | 'tutorials'
  | 'deposits'
  | 'transactions'
  | 'userEditLogs'
  | 'users'
  | 'balanceRecords';

const settingsListeners = new Set<Listener<AppSettings>>();
const ordersListeners = new Set<Listener<TradeOrder[]>>();
const buyCatalogListeners = new Set<Listener<TradeOrder[]>>();
const autoSellListeners = new Set<Listener<AutoSellOrder[]>>();
const sellItemsListeners = new Set<Listener<SellItem[]>>();
const tutorialsListeners = new Set<Listener<Tutorial[]>>();
const depositsListeners = new Set<Listener<DepositRequest[]>>();
const usersListeners = new Set<Listener<UserProfile[]>>();
const transactionsListeners = new Set<Listener<BalanceRecord[]>>();
const userEditLogsListeners = new Set<Listener<UserEditLog[]>>();
const singleUserListeners = new Map<string, Set<Listener<UserProfile | null>>>();
const balanceRecordListeners = new Map<string, Set<Listener<BalanceRecord[]>>>();

let adminPortalActive = false;
let lastPolledUsers: UserProfile[] = [];
const lastSliceSignatures = new Map<string, string>();
const lastHeartbeatAtByPhone = new Map<string, { ts: number; online: boolean }>();

export function setAdminPortalActive(active: boolean): void {
  adminPortalActive = active;
}

type RefreshSnapshot = {
  settings: AppSettings;
  orders: TradeOrder[];
  buyCatalogOrders: TradeOrder[];
  autoSellOrders: AutoSellOrder[];
  sellItems: SellItem[];
  tutorials: Tutorial[];
  deposits: DepositRequest[];
  transactions: BalanceRecord[];
  userEditLogs: UserEditLog[];
  user?: UserProfile | null;
  balanceRecords?: BalanceRecord[];
  teamMembers?: TeamMemberProgress[];
};

let inFlightRefreshPromise: Promise<RefreshSnapshot> | null = null;
let lastRefreshCompletedAt = 0;

function computeSliceDigest(sliceKey: string, value: unknown): string {
  if (!Array.isArray(value)) {
    if (!value || typeof value !== 'object') return String(value);
    try {
      return JSON.stringify(value);
    } catch {
      return String(Date.now());
    }
  }

  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const mixStr = (s: string) => {
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193);
      h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
    }
    h1 = Math.imul(h1 ^ 0xff, 0x01000193);
  };

  if (sliceKey === 'orders' || sliceKey === 'buyCatalogOrders') {
    for (const o of value as TradeOrder[]) {
      mixStr(
        `${o.id}|${o.status}|${o.active}|${o.deleted}|${o.claimedBy || ''}|${o.paidAt || ''}|${
          o.completedAt || ''
        }|${o.cancelReason || ''}|${o.depositId || ''}|${o.amount}|${o.accountNumber || ''}|${
          o.walletTag || ''
        }|${o.paymentTxId || ''}|${o.hasCompleteProof ? '1' : '0'}`
      );
    }
  } else if (sliceKey === 'autoSellOrders') {
    for (const a of value as AutoSellOrder[]) {
      mixStr(
        `${a.id}|${a.status}|${a.deleted}|${a.completedAt || ''}|${a.updatedAt || ''}|${
          a.claimedBy || ''
        }|${a.amountPkr}|${a.walletTag}|${a.accountNumber}|${a.cancelReason || ''}`
      );
    }
  } else if (sliceKey === 'deposits') {
    for (const d of value as DepositRequest[]) {
      mixStr(
        `${d.id}|${d.status}|${d.deleted}|${d.tid || ''}|${d.proofSubmitted ? '1' : '0'}|${
          d.hasCompleteProof ? '1' : '0'
        }|${d.processedAt || ''}|${d.paidAt || ''}|${d.amountPkr}|${d.cancelReason || ''}|${
          d.screenshotUrl ? d.screenshotUrl.length : 0
        }`
      );
    }
  } else if (sliceKey === 'users') {
    for (const u of value as UserProfile[]) {
      mixStr(
        `${u.rtdbKey || u.phone}|${u.uid}|${u.fullName || ''}|${u.balance}|${u.purchaseAmount}|${
          u.saleAmount
        }|${u.todaysIncome}|${u.todaysIncomeDate || ''}|${u.referralEarnings || 0}|${
          u.isOnline ? '1' : '0'
        }|${u.autoSellEnabled ? '1' : '0'}|${u.autoSellNextTriggerAt || 0}|${
          u.autoSellCooldownUntil || 0
        }|${u.status}|${u.blocked ? '1' : '0'}|${u.deleted ? '1' : '0'}|${u.buyCount || 0}|${
          u.isAdmin ? '1' : '0'
        }|${u.wallets?.length || 0}|${u.pkrWallet?.accountNumber || ''}`
      );
    }
  } else if (
    sliceKey === 'transactions' ||
    sliceKey === 'userEditLogs' ||
    sliceKey.startsWith('bal:')
  ) {
    for (const item of value as Array<Record<string, unknown>>) {
      mixStr(
        `${String(item.id || '')}|${String(item.status || '')}|${String(item.amount || '')}|${String(
          item.updatedAt || item.timestamp || item.createdAt || ''
        )}|${String(item.title || '')}|${String(item.note || '')}`
      );
    }
  } else {
    try {
      return JSON.stringify(value);
    } catch {
      return String(Date.now());
    }
  }

  return `${value.length}:${(h1 >>> 0).toString(16)}:${(h2 >>> 0).toString(16)}`;
}

function emitIfChanged<T>(sliceKey: string, value: T, cbs: Set<Listener<T>>): void {
  if (cbs.size === 0) return;
  const sig = computeSliceDigest(sliceKey, value);
  if (lastSliceSignatures.get(sliceKey) === sig) return;
  lastSliceSignatures.set(sliceKey, sig);
  cbs.forEach((cb) => cb(value));
}

function emitAllFromCache(
  cache: LocalCacheShape,
  changedSlices?: ReadonlySet<CacheSliceName>
): void {
  const shouldEmit = (name: CacheSliceName) => !changedSlices || changedSlices.has(name);

  if (shouldEmit('settings')) {
    emitIfChanged('settings', cache.settings, settingsListeners);
  }
  if (shouldEmit('orders')) {
    emitIfChanged(
      'orders',
      cache.orders.filter((o) => !o.deleted),
      ordersListeners
    );
  }
  if (shouldEmit('buyCatalogOrders')) {
    emitIfChanged(
      'buyCatalogOrders',
      (cache.buyCatalogOrders || []).filter((o) => !o.deleted),
      buyCatalogListeners
    );
  }
  if (shouldEmit('autoSellOrders')) {
    emitIfChanged(
      'autoSellOrders',
      cache.autoSellOrders.filter((o) => !o.deleted),
      autoSellListeners
    );
  }
  if (shouldEmit('sellItems')) {
    emitIfChanged(
      'sellItems',
      cache.sellItems.filter((s) => !s.deleted),
      sellItemsListeners
    );
  }
  if (shouldEmit('tutorials')) {
    emitIfChanged(
      'tutorials',
      cache.tutorials.filter((t) => !t.deleted),
      tutorialsListeners
    );
  }
  if (shouldEmit('deposits')) {
    emitIfChanged(
      'deposits',
      cache.deposits.filter((d) => !d.deleted),
      depositsListeners
    );
  }
  if (shouldEmit('transactions')) {
    emitIfChanged('transactions', cache.transactions || [], transactionsListeners);
  }
  if (shouldEmit('userEditLogs')) {
    emitIfChanged('userEditLogs', cache.userEditLogs || [], userEditLogsListeners);
  }

  if (shouldEmit('users')) {
    if (usersListeners.size > 0) {
      const userArr = Object.values(cache.users).filter((u) => !u.deleted);
      lastPolledUsers = userArr;
      emitIfChanged('users', userArr, usersListeners);
    }

    singleUserListeners.forEach((cbs, key) => {
      const entry = findUserEntryByPhone(cache.users, key);
      const found = entry && !entry.user.deleted ? entry.user : null;
      emitIfChanged(`user:${key}`, found, cbs);
    });
  }

  if (shouldEmit('balanceRecords')) {
    balanceRecordListeners.forEach((cbs, key) => {
      const recs = cache.balanceRecords[key] || [];
      emitIfChanged(`bal:${key}`, recs, cbs);
    });
  }
}

function findUserEntryByPhone(
  usersMap: Record<string, UserProfile>,
  phoneOrKey: string
): { key: string; user: UserProfile } | null {
  const rawTrimmed = String(phoneOrKey || '').trim();
  const directKey = sanitizePhoneKey(rawTrimmed);
  if (!directKey && !rawTrimmed) return null;
  if (usersMap[rawTrimmed]) {
    return { key: rawTrimmed, user: normalizeUserRecord(usersMap[rawTrimmed], rawTrimmed) };
  }
  if (usersMap[directKey]) {
    return { key: directKey, user: normalizeUserRecord(usersMap[directKey], directKey) };
  }
  const norm = normalizeMobileNumber(rawTrimmed);
  const upperId = rawTrimmed.toUpperCase();
  for (const [k, u] of Object.entries(usersMap)) {
    if (!u) continue;
    if (
      k === rawTrimmed ||
      k === directKey ||
      sanitizePhoneKey(k) === directKey ||
      matchesNormalizedMobile(u.phone, norm) ||
      (u.uid && u.uid.trim().toUpperCase() === upperId)
    ) {
      return { key: k, user: normalizeUserRecord(u, k) };
    }
  }
  return null;
}

// Aggressive setInterval full-collection polling intentionally removed to eliminate
// origin/bandwidth transfer. Initial loads, mutations, and explicit pull-to-refresh update state.
async function syncFromMongoQuietly(): Promise<void> {
  if (adminPortalActive || activeMutationsCount > 0 || Date.now() - lastMutationAt < 3000) return;
  try {
    await refreshLiveAppData(undefined, false);
  } catch {
    // Preserve last verified RTDB snapshot on transient failure
  }
}

export function getInitialLocalSnapshot(sessionPhone: string | null): RefreshSnapshot {
  const cache = readLocalCache();
  const key = sessionPhone ? sanitizePhoneKey(sessionPhone) : '';
  const entry = key ? findUserEntryByPhone(cache.users, key) : null;
  const user = entry && !entry.user.deleted ? entry.user : null;
  const balanceRecords = key ? cache.balanceRecords[key] || [] : [];
  const allUsers = Object.values(cache.users).filter((u) => !u.deleted);
  const teamMembers = user
    ? compute3LevelTeam(
        user.phone,
        user.myInviteCode,
        user.uid || user.userId || '',
        allUsers,
        cache.balanceRecords[key] || [],
        cache.settings
      )
    : [];

  return {
    settings: cache.settings,
    orders: cache.orders.filter((o) => !o.deleted),
    buyCatalogOrders: (cache.buyCatalogOrders || []).filter((o) => !o.deleted),
    autoSellOrders: cache.autoSellOrders.filter((o) => !o.deleted),
    sellItems: cache.sellItems.filter((s) => !s.deleted),
    tutorials: cache.tutorials.filter((t) => !t.deleted),
    deposits: cache.deposits.filter((d) => !d.deleted),
    transactions: cache.transactions || [],
    user,
    balanceRecords,
    teamMembers,
    userEditLogs: (cache.userEditLogs || []).slice(),
  };
}

interface MongoSnapshotResponse {
  settings: Record<string, unknown> | null;
  users: Record<string, UserProfile>;
  orders: Record<string, TradeOrder>;
  auto_sell_orders: Record<string, AutoSellOrder>;
  autoSellOrders: Record<string, AutoSellOrder>;
  deposits: Record<string, DepositRequest>;
  deleted_users: Record<string, Record<string, unknown>>;
  buy_orders_catalog: Record<string, TradeOrder>;
  tutorials: Record<string, Tutorial>;
  transactions: Record<string, BalanceRecord>;
  user_edit_logs: Record<string, UserEditLog>;
  sell_items: Record<string, SellItem>;
  payment_screenshots?: Record<string, UsedPaymentScreenshotRecord & Record<string, unknown>>;
  balanceRecords: Record<string, BalanceRecord> | null;
  allBalanceRecords?: Record<string, BalanceRecord> | null;
}

function normalizeBalanceRecordItem(raw: BalanceRecord): BalanceRecord {
  const r = raw as unknown as Record<string, unknown>;
  const createdAt = normalizeIsoTimestamp(r.createdAt ?? r.timestamp ?? r.date);
  return {
    ...raw,
    userPhone: String(r.userPhone || r.phone || ''),
    userUid:
      typeof (r.userUid || r.uid || r.userId) === 'string'
        ? String(r.userUid || r.uid || r.userId)
        : raw.userUid,
    amount: Number(r.amount ?? r.amountPkr ?? 0),
    createdAt: createdAt || new Date().toISOString(),
    updatedAt: r.updatedAt ? normalizeIsoTimestamp(r.updatedAt) : raw.updatedAt,
  };
}

function hydrateSnapshotCollections(
  fetched: MongoSnapshotResponse,
  existingShots: Record<string, UsedPaymentScreenshotRecord>,
  existingBalanceRecordsByPhone: Record<string, BalanceRecord[]>
): {
  orders: TradeOrder[];
  buyCatalogOrders: TradeOrder[];
  autoSellOrders: AutoSellOrder[];
  deposits: DepositRequest[];
  usedPaymentScreenshots: Record<string, UsedPaymentScreenshotRecord>;
  transactions: BalanceRecord[];
  balanceRecordsByPhone: Record<string, BalanceRecord[]>;
} {
  const usedPaymentScreenshots: Record<string, UsedPaymentScreenshotRecord> = {
    ...existingShots,
  };
  const imageByKey = new Map<string, string>();
  const registerImageKey = (k: unknown, url: string) => {
    const clean = String(k || '').trim();
    if (clean && url && !imageByKey.has(clean)) {
      imageByKey.set(clean, url);
    }
  };

  if (fetched.payment_screenshots && typeof fetched.payment_screenshots === 'object') {
    for (const [key, rawShot] of Object.entries(fetched.payment_screenshots)) {
      if (!rawShot || typeof rawShot !== 'object') continue;
      const r = rawShot as unknown as Record<string, unknown>;
      const hashKey = String(r.hash || key || '').trim();
      if (hashKey) {
        usedPaymentScreenshots[hashKey] = rawShot;
      }
      const imgUrl = String(
        r.screenshotUrl || r.paymentProofUrl || r.imageUrl || r.proofUrl || r.dataUrl || ''
      ).trim();
      // Never eagerly register deferred __rtdb_media__ tokens or large blobs into list items
      if (imgUrl && !imgUrl.startsWith('__rtdb_media__:') && imgUrl.length <= 2048) {
        registerImageKey(key, imgUrl);
        registerImageKey(r.hash, imgUrl);
        registerImageKey(r.rawFileHash, imgUrl);
        registerImageKey(r.pixelHash, imgUrl);
        registerImageKey(r.depositId, imgUrl);
        registerImageKey(r.orderId, imgUrl);
        registerImageKey(r.tid, imgUrl);
      }
    }
  }

  const rawOrders = mapCollection(fetched.orders).map((o) => {
    const r = o as unknown as Record<string, unknown>;
    const existingShot = String(
      r.paymentProofUrl || r.screenshotUrl || r.screenshot || ''
    ).trim();
    if (!existingShot) {
      const matched =
        imageByKey.get(o.id) ||
        imageByKey.get(String(r.depositId || '')) ||
        imageByKey.get(String(r.screenshotHash || '')) ||
        imageByKey.get(String(r.paymentTxId || r.tid || ''));
      if (matched) {
        return normalizeOrderRecord({ ...o, paymentProofUrl: matched }, 'orders');
      }
    }
    return normalizeOrderRecord(o, 'orders');
  });

  const orders = deduplicateOrdersByNumber(rawOrders);

  const buyCatalogOrders = deduplicateOrdersByNumber(
    mapCollection(fetched.buy_orders_catalog).map((o) => ({
      ...normalizeOrderRecord(o, 'buy_orders_catalog'),
      isAdminCatalog: true,
    }))
  );

  const sellOrdersFromOrders: AutoSellOrder[] = orders
    .filter((o) => o.isAutoSell === true || o.type === 'sell')
    .map((o) =>
      normalizeAutoSellRecord(
        {
          id: o.id,
          orderNumber: o.orderNumber,
          sourceCollection: 'orders',
          sellerPhone: o.sellerPhone || '',
          sellerUid: o.sellerUid || '',
          sellerName: o.sellerName,
          sellerUsername: o.sellerUsername,
          amountPkr: Number(o.amount || 0),
          walletTag: o.walletTag || 'PKR Wallet',
          accountTitle: o.accountTitle || '',
          accountNumber: o.accountNumber || '',
          bankName: o.bankName,
          rangeId: o.rangeId || matchPkrRangeId(o.amount),
          status: (o.status as unknown as AutoSellOrder['status']) || 'Pending',
          cancelReason: o.cancelReason,
          claimedBy: o.claimedBy,
          claimedByUid: o.claimedByUid,
          paymentProofUrl: o.paymentProofUrl,
          paymentTxId: o.paymentTxId,
          createdAt: o.createdAt,
          completedAt: o.completedAt,
          paidAt: o.paidAt,
          deleted: o.deleted,
          deletedAt: o.deletedAt,
        },
        'orders'
      )
    );

  const autoSellOrders = deduplicateOrdersByNumber([
    ...mapCollection(fetched.auto_sell_orders).map((a) =>
      normalizeAutoSellRecord(a, 'auto_sell_orders')
    ),
    ...mapCollection(fetched.autoSellOrders).map((a) =>
      normalizeAutoSellRecord(a, 'autoSellOrders')
    ),
    ...sellOrdersFromOrders,
  ]);

  const rawDeposits = mapCollection(fetched.deposits).map((d) => {
    const r = d as unknown as Record<string, unknown>;
    const existingShot = String(
      r.screenshotUrl || r.paymentProofUrl || r.screenshot || ''
    ).trim();
    if (!existingShot) {
      const matched =
        imageByKey.get(d.id) ||
        imageByKey.get(String(r.orderId || '')) ||
        imageByKey.get(String(r.screenshotHash || '')) ||
        imageByKey.get(String(r.tid || r.paymentTxId || ''));
      if (matched) {
        return normalizeDepositRecord({ ...d, screenshotUrl: matched });
      }
    }
    return normalizeDepositRecord(d);
  });
  const deposits = deduplicateActiveDeposits(rawDeposits);

  const txMap = new Map<string, BalanceRecord>();
  for (const r of mapCollection(fetched.transactions)) {
    const norm = normalizeBalanceRecordItem(r);
    if (norm.id) txMap.set(norm.id, norm);
  }
  const balanceRecordsByPhone: Record<string, BalanceRecord[]> = {
    ...existingBalanceRecordsByPhone,
  };
  if (fetched.allBalanceRecords && typeof fetched.allBalanceRecords === 'object') {
    const grouped: Record<string, BalanceRecord[]> = {};
    for (const r of mapCollection(fetched.allBalanceRecords)) {
      const norm = normalizeBalanceRecordItem(r);
      if (norm.id && !txMap.has(norm.id)) {
        txMap.set(norm.id, norm);
      }
      const pKey = sanitizePhoneKey(norm.userPhone);
      if (pKey) {
        if (!grouped[pKey]) grouped[pKey] = [];
        grouped[pKey].push(norm);
      }
    }
    for (const [pKey, recs] of Object.entries(grouped)) {
      balanceRecordsByPhone[pKey] = recs.sort(
        (a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt)
      );
    }
  }

  const transactions = Array.from(txMap.values()).sort(
    (a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt)
  );

  return {
    orders,
    buyCatalogOrders,
    autoSellOrders,
    deposits,
    usedPaymentScreenshots,
    transactions,
    balanceRecordsByPhone,
  };
}

async function fetchMongoSnapshot(
  reqOpts: { timeoutMs?: number; signal?: AbortSignal },
  options?: { includeDeletedUsers?: boolean; phone?: string }
): Promise<MongoSnapshotResponse> {
  const phone = options?.phone ? options.phone.trim() : '';
  const includeDeletedUsers = Boolean(options?.includeDeletedUsers);
  const fetchOpts = {
    timeoutMs: reqOpts.timeoutMs ?? DB_BULK_TIMEOUT_MS,
    signal: reqOpts.signal,
  };

  try {
    // Directly read from Firebase RTDB (bypasses Vercel /api/db/snapshot completely).
    // Intentionally NEVER fetches used_payment_screenshots or payment_screenshots in list queries.
    const [
      settings,
      usersRaw,
      ordersRaw,
      tradeOrdersRaw,
      autoSellRaw,
      autoSellCamelRaw,
      depositsRaw,
      deletedUsersRaw,
      buyCatalogRaw,
      tutorialsRaw,
      transactionsRaw,
      editLogsRaw,
      sellItemsRaw,
      balanceRecords,
      allBalanceRecords,
    ] = await Promise.all([
      readMergedSettingsDirect(fetchOpts),
      rtdbClientGet<unknown>('users', fetchOpts),
      rtdbClientGet<unknown>('orders', fetchOpts),
      rtdbClientGet<unknown>('tradeOrders', fetchOpts),
      rtdbClientGet<unknown>('auto_sell_orders', fetchOpts),
      rtdbClientGet<unknown>('autoSellOrders', fetchOpts),
      rtdbClientGet<unknown>('deposits', fetchOpts),
      includeDeletedUsers ? rtdbClientGet<unknown>('deleted_users', fetchOpts) : Promise.resolve(null),
      rtdbClientGet<unknown>('buy_orders_catalog', fetchOpts),
      rtdbClientGet<unknown>('tutorials', fetchOpts),
      !phone ? rtdbClientGet<unknown>('transactions', fetchOpts) : Promise.resolve(null),
      !phone ? rtdbClientGet<unknown>('user_edit_logs', fetchOpts) : Promise.resolve(null),
      rtdbClientGet<unknown>('sell_items', fetchOpts),
      phone ? readBalanceRecordsForPhoneDirect(phone, fetchOpts) : Promise.resolve(null),
      !phone ? readAllBalanceRecordsDirect(fetchOpts) : Promise.resolve(null),
    ]);

    const mergedOrders = {
      ...normalizeRtdbMap(tradeOrdersRaw),
      ...normalizeRtdbMap(ordersRaw),
    };

    // Strip any legacy inline base64 screenshots from list records immediately;
    // preview modal fetches them strictly on demand via fetchDeferredMediaUrl().
    return {
      settings,
      users: normalizeRtdbMap(usersRaw) as unknown as Record<string, UserProfile>,
      orders: compactInlineMediaInMap(mergedOrders, 'orders') as unknown as Record<string, TradeOrder>,
      auto_sell_orders: compactInlineMediaInMap(
        normalizeRtdbMap(autoSellRaw),
        'auto_sell_orders'
      ) as unknown as Record<string, AutoSellOrder>,
      autoSellOrders: compactInlineMediaInMap(
        normalizeRtdbMap(autoSellCamelRaw),
        'autoSellOrders'
      ) as unknown as Record<string, AutoSellOrder>,
      deposits: compactInlineMediaInMap(
        normalizeRtdbMap(depositsRaw),
        'deposits'
      ) as unknown as Record<string, DepositRequest>,
      deleted_users: normalizeRtdbMap(deletedUsersRaw),
      buy_orders_catalog: compactInlineMediaInMap(
        normalizeRtdbMap(buyCatalogRaw),
        'buy_orders_catalog'
      ) as unknown as Record<string, TradeOrder>,
      tutorials: normalizeRtdbMap(tutorialsRaw) as unknown as Record<string, Tutorial>,
      transactions: normalizeRtdbMap(transactionsRaw) as unknown as Record<string, BalanceRecord>,
      user_edit_logs: normalizeRtdbMap(editLogsRaw) as unknown as Record<string, UserEditLog>,
      sell_items: normalizeRtdbMap(sellItemsRaw) as unknown as Record<string, SellItem>,
      balanceRecords: (balanceRecords as Record<string, BalanceRecord> | null) ?? null,
      allBalanceRecords: (allBalanceRecords as Record<string, BalanceRecord> | null) ?? null,
    };
  } catch (err) {
    throw wrapRtdbClientError(err, 'firebase-rtdb:snapshot');
  }
}

export async function ensureSeedData(): Promise<void> {
  const existingSettings = await mongoGet<Record<string, unknown>>('app_settings');
  if (!existingSettings) {
    await mongoPut('app_settings', {
      ...DEFAULT_SETTINGS,
      hero_image: DEFAULT_SETTINGS.heroImage,
      maintenance: DEFAULT_SETTINGS.maintenanceMode,
      buy_payment_accounts: DEFAULT_BUY_PAYMENT_ACCOUNTS,
    });
  }
}

export async function refreshLiveAppData(
  sessionPhone?: string,
  force = true
): Promise<RefreshSnapshot> {
  const now = Date.now();
  if (!force && (activeMutationsCount > 0 || now - lastMutationAt < 3000)) {
    return getInitialLocalSnapshot(sessionPhone || null);
  }
  if (!force && now - lastRefreshCompletedAt < 10_000) {
    return getInitialLocalSnapshot(sessionPhone || null);
  }
  if (inFlightRefreshPromise) {
    const snap = await inFlightRefreshPromise;
    if (sessionPhone) {
      const k = sanitizePhoneKey(sessionPhone);
      const cacheAfter = readLocalCache();
      if (k && !cacheAfter.balanceRecords[k]) {
        const rawBal = await mongoGet<Record<string, BalanceRecord>>(`balance_records/${k}`).catch(
          () => null
        );
        if (rawBal) {
          const sortedRecs = mapCollection(rawBal)
            .map(normalizeBalanceRecordItem)
            .sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));
          cacheAfter.balanceRecords[k] = sortedRecs;
          writeLocalCache({ balanceRecords: cacheAfter.balanceRecords });
          emitAllFromCache(readLocalCache(), new Set<CacheSliceName>(['balanceRecords']));
          return getInitialLocalSnapshot(sessionPhone);
        }
      }
    }
    return snap;
  }

  let backgroundController: AbortController | null = null;
  if (!force) {
    backgroundController = new AbortController();
    activeBackgroundPollController = backgroundController;
  }
  const reqOpts = backgroundController
    ? { timeoutMs: DB_BULK_TIMEOUT_MS, signal: backgroundController.signal }
    : { timeoutMs: DB_BULK_TIMEOUT_MS };

  const activeKey =
    (sessionPhone ? sanitizePhoneKey(sessionPhone) : '') ||
    Array.from(singleUserListeners.keys())[0] ||
    '';

  const run = async (): Promise<RefreshSnapshot> => {
    const cache = readLocalCache();
    try {
      const fetched = await fetchMongoSnapshot(reqOpts, {
        includeDeletedUsers: false,
        phone: activeKey || undefined,
      });

      const settings = fetched.settings
        ? normalizeSettings(fetched.settings)
        : cache.settings;

      const hydrated = hydrateSnapshotCollections(
        fetched,
        cache.usedPaymentScreenshots || {},
        cache.balanceRecords
      );

      const sellItems = mapCollection(fetched.sell_items);
      const tutorials = mapCollection(fetched.tutorials);
      const users = normalizeUsersMap(fetched.users, 'users');

      const userEditLogs = mapCollection(fetched.user_edit_logs)
        .map(normalizeUserEditLogRecord)
        .sort((a, b) => toTimestampMs(b.timestamp) - toTimestampMs(a.timestamp));

      const balanceRecordsMap = { ...hydrated.balanceRecordsByPhone };
      const resolvedEntry = activeKey ? findUserEntryByPhone(users, activeKey) : null;
      const balKey = resolvedEntry
        ? sanitizePhoneKey(resolvedEntry.user.phone || resolvedEntry.key)
        : activeKey;

      if (activeKey && fetched.balanceRecords) {
        const sortedRecs = mapCollection(fetched.balanceRecords)
          .map(normalizeBalanceRecordItem)
          .sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));
        balanceRecordsMap[activeKey] = sortedRecs;
        if (balKey) balanceRecordsMap[balKey] = sortedRecs;
      }

      if (backgroundController && backgroundController.signal.aborted) {
        return getInitialLocalSnapshot(sessionPhone || null);
      }

      const updatedCache: LocalCacheShape = {
        settings,
        orders: hydrated.orders,
        buyCatalogOrders: hydrated.buyCatalogOrders,
        autoSellOrders: hydrated.autoSellOrders,
        sellItems,
        tutorials,
        deposits: hydrated.deposits,
        users,
        deletedUsers: cache.deletedUsers || [],
        balanceRecords: balanceRecordsMap,
        transactions: hydrated.transactions,
        userEditLogs,
        usedPaymentScreenshots: hydrated.usedPaymentScreenshots,
      };
      writeLocalCache(updatedCache);
      emitAllFromCache(updatedCache);
      lastRefreshCompletedAt = Date.now();

      const activeUsers = Object.values(users).filter((u) => !u.deleted);
      const user =
        resolvedEntry && !resolvedEntry.user.deleted
          ? resolvedEntry.user
          : activeKey
          ? null
          : undefined;
      const balanceRecords = activeKey
        ? balanceRecordsMap[balKey] || balanceRecordsMap[activeKey] || []
        : undefined;
      const teamMembers =
        activeKey && user
          ? compute3LevelTeam(
              user.phone,
              user.myInviteCode,
              user.uid || user.userId || '',
              activeUsers,
              balanceRecords || [],
              settings
            )
          : undefined;

      return {
        settings,
        orders: hydrated.orders.filter((o) => !o.deleted),
        buyCatalogOrders: hydrated.buyCatalogOrders.filter((o) => !o.deleted),
        autoSellOrders: hydrated.autoSellOrders.filter((o) => !o.deleted),
        sellItems: sellItems.filter((s) => !s.deleted),
        tutorials: tutorials.filter((t) => !t.deleted),
        deposits: hydrated.deposits.filter((d) => !d.deleted),
        transactions: hydrated.transactions,
        user,
        balanceRecords,
        teamMembers,
        userEditLogs,
      };
    } catch (err) {
      if (force) {
        throw err;
      }
      return getInitialLocalSnapshot(sessionPhone || null);
    } finally {
      if (backgroundController && activeBackgroundPollController === backgroundController) {
        activeBackgroundPollController = null;
      }
      inFlightRefreshPromise = null;
    }
  };

  inFlightRefreshPromise = run();
  return inFlightRefreshPromise;
}

// ---- Subscriptions (No setInterval full-collection polling!) ----
export function subscribeSettings(cb: Listener<AppSettings>): () => void {
  settingsListeners.add(cb);
  if (!adminPortalActive && Date.now() - lastRefreshCompletedAt > 15_000) {
    void syncFromMongoQuietly();
  }
  return () => settingsListeners.delete(cb);
}

export function subscribeOrders(cb: Listener<TradeOrder[]>): () => void {
  ordersListeners.add(cb);
  return () => ordersListeners.delete(cb);
}

export function subscribeBuyCatalogOrders(cb: Listener<TradeOrder[]>): () => void {
  buyCatalogListeners.add(cb);
  return () => buyCatalogListeners.delete(cb);
}

export function subscribeTransactions(cb: Listener<BalanceRecord[]>): () => void {
  transactionsListeners.add(cb);
  return () => transactionsListeners.delete(cb);
}

export function subscribeAutoSellOrders(cb: Listener<AutoSellOrder[]>): () => void {
  autoSellListeners.add(cb);
  return () => autoSellListeners.delete(cb);
}

export function subscribeSellItems(cb: Listener<SellItem[]>): () => void {
  sellItemsListeners.add(cb);
  return () => sellItemsListeners.delete(cb);
}

export function subscribeTutorials(cb: Listener<Tutorial[]>): () => void {
  tutorialsListeners.add(cb);
  return () => tutorialsListeners.delete(cb);
}

export function subscribeDeposits(cb: Listener<DepositRequest[]>): () => void {
  depositsListeners.add(cb);
  return () => depositsListeners.delete(cb);
}

export function subscribeAllUsers(cb: Listener<UserProfile[]>): () => void {
  usersListeners.add(cb);
  if (!adminPortalActive && Date.now() - lastRefreshCompletedAt > 15_000) {
    void refreshLiveAppData(undefined, false);
  }
  return () => usersListeners.delete(cb);
}

export function subscribeSingleUser(
  phone: string,
  cb: Listener<UserProfile | null>
): () => void {
  const key = sanitizePhoneKey(phone);
  if (!singleUserListeners.has(key)) singleUserListeners.set(key, new Set());
  singleUserListeners.get(key)!.add(cb);
  if (!adminPortalActive) {
    void refreshLiveAppData(phone, Date.now() - lastRefreshCompletedAt > 30_000);
  }
  return () => {
    singleUserListeners.get(key)?.delete(cb);
  };
}

export function subscribeBalanceRecords(
  phone: string,
  cb: Listener<BalanceRecord[]>
): () => void {
  const key = sanitizePhoneKey(phone);
  if (!balanceRecordListeners.has(key)) balanceRecordListeners.set(key, new Set());
  balanceRecordListeners.get(key)!.add(cb);
  return () => {
    balanceRecordListeners.get(key)?.delete(cb);
  };
}

export function subscribeUserEditLogs(cb: Listener<UserEditLog[]>): () => void {
  userEditLogsListeners.add(cb);
  if (!adminPortalActive && Date.now() - lastRefreshCompletedAt > 15_000) {
    void refreshLiveAppData(undefined, false);
  }
  return () => {
    userEditLogsListeners.delete(cb);
  };
}

// ---- 3-Level Referral Tree Helper ----
function matchesInviter(
  memberInvitedBy: string | undefined,
  parentPhone: string,
  parentInviteCode: string,
  parentUid?: string
): boolean {
  if (!memberInvitedBy) return false;
  const inv = memberInvitedBy.trim().toUpperCase();
  if (!inv) return false;
  if (parentInviteCode && inv === parentInviteCode.trim().toUpperCase()) return true;
  if (parentUid && inv === parentUid.trim().toUpperCase()) return true;
  if (parentPhone && sanitizePhoneKey(inv) === sanitizePhoneKey(parentPhone)) return true;
  return false;
}

function evaluateReferralQualification(
  m: UserProfile,
  level: 1 | 2 | 3,
  rootBalanceRecords: BalanceRecord[],
  nowMs: number
): Pick<
  TeamMemberProgress,
  | 'qualificationStatus'
  | 'milestoneEligible'
  | 'milestoneExpired'
  | 'milestoneRewardPkr'
  | 'milestoneAwarded'
  | 'qualifyDeadlineAt'
  | 'remainingMsToQualify'
> {
  const buyCount = Number(m.buyCount || 0);
  const joinedMs = toTimestampMs(m.createdAt);
  const deadlineMs = joinedMs > 0 ? joinedMs + REFERRAL_QUALIFY_WINDOW_MS : 0;
  const remainingMsToQualify = deadlineMs > 0 ? Math.max(0, deadlineMs - nowMs) : 0;
  const milestoneRewardPkr = REFERRAL_MILESTONE_PKR[level];
  const mKey = sanitizePhoneKey(m.phone);
  const awardedInLedger = rootBalanceRecords.some(
    (r) =>
      r.type === 'referral_milestone' &&
      Number(r.level) === level &&
      (sanitizePhoneKey(r.fromPhone || '') === mKey ||
        Boolean(m.uid && (r.fromUid || '').toUpperCase() === m.uid.toUpperCase()))
  );

  // Member starts as Invalid. Promoted to Valid only if 30 completed orders within 3 days (72h).
  const isValidMember =
    Boolean(m.qualifiedValid) ||
    awardedInLedger ||
    (buyCount >= REFERRAL_TARGET_ORDERS && (deadlineMs === 0 || nowMs <= deadlineMs));

  const milestoneExpired = !isValidMember && deadlineMs > 0 && nowMs > deadlineMs;
  const milestoneEligible = isValidMember || !milestoneExpired;

  return {
    qualificationStatus: isValidMember ? 'valid' : 'invalid',
    milestoneEligible,
    milestoneExpired,
    milestoneRewardPkr,
    milestoneAwarded: Boolean(m.milestonesAwarded) || awardedInLedger || isValidMember,
    qualifyDeadlineAt: deadlineMs > 0 ? new Date(deadlineMs).toISOString() : undefined,
    remainingMsToQualify,
  };
}

export function compute3LevelTeam(
  rootPhone: string,
  rootInviteCode: string,
  rootUid: string,
  allUsers: UserProfile[],
  rootBalanceRecords: BalanceRecord[],
  settings: AppSettings
): TeamMemberProgress[] {
  const active = allUsers.filter((u) => !u.deleted);
  const nowMs = Date.now();
  const commissionByFromPhone = new Map<string, number>();
  for (const rec of rootBalanceRecords) {
    if (
      (rec.type === 'referral_commission' || rec.type === 'referral_milestone') &&
      rec.fromPhone
    ) {
      const k = sanitizePhoneKey(rec.fromPhone);
      commissionByFromPhone.set(k, (commissionByFromPhone.get(k) || 0) + Number(rec.amount || 0));
    }
  }

  const result: TeamMemberProgress[] = [];
  const seen = new Set<string>([sanitizePhoneKey(rootPhone)]);

  const level1 = active.filter((u) => {
    const k = sanitizePhoneKey(u.phone);
    if (seen.has(k)) return false;
    return matchesInviter(u.invitedBy, rootPhone, rootInviteCode, rootUid);
  });

  for (const m of level1) {
    seen.add(sanitizePhoneKey(m.phone));
    const directComm = commissionByFromPhone.get(sanitizePhoneKey(m.phone));
    const fallbackComm =
      Math.round((Number(m.purchaseAmount || 0) * (settings.referralL1Percent / 100)) * 100) / 100;
    const qual = evaluateReferralQualification(m, 1, rootBalanceRecords, nowMs);
    result.push({
      phone: m.phone,
      uid: m.uid || m.userId || '',
      fullName: m.fullName || m.username || '',
      level: 1,
      myInviteCode: m.myInviteCode,
      invitedBy: m.invitedBy || rootInviteCode,
      joinedAt: m.createdAt,
      buyCount: Number(m.buyCount || 0),
      purchaseAmount: Number(m.purchaseAmount || 0),
      collectionAmount: Number(m.collectionAmount ?? m.purchaseAmount ?? 0),
      commissionEarned: directComm !== undefined ? directComm : fallbackComm,
      commissionRate: settings.referralL1Percent,
      ...qual,
    });
  }

  const level2: UserProfile[] = [];
  for (const l1 of level1) {
    for (const u of active) {
      const k = sanitizePhoneKey(u.phone);
      if (seen.has(k)) continue;
      if (matchesInviter(u.invitedBy, l1.phone, l1.myInviteCode, l1.uid || l1.userId)) {
        seen.add(k);
        level2.push(u);
        const directComm = commissionByFromPhone.get(k);
        const fallbackComm =
          Math.round((Number(u.purchaseAmount || 0) * (settings.referralL2Percent / 100)) * 100) / 100;
        const qual = evaluateReferralQualification(u, 2, rootBalanceRecords, nowMs);
        result.push({
          phone: u.phone,
          uid: u.uid || u.userId || '',
          fullName: u.fullName || u.username || '',
          level: 2,
          myInviteCode: u.myInviteCode,
          invitedBy: u.invitedBy || l1.myInviteCode,
          joinedAt: u.createdAt,
          buyCount: Number(u.buyCount || 0),
          purchaseAmount: Number(u.purchaseAmount || 0),
          collectionAmount: Number(u.collectionAmount ?? u.purchaseAmount ?? 0),
          commissionEarned: directComm !== undefined ? directComm : fallbackComm,
          commissionRate: settings.referralL2Percent,
          ...qual,
        });
      }
    }
  }

  for (const l2 of level2) {
    for (const u of active) {
      const k = sanitizePhoneKey(u.phone);
      if (seen.has(k)) continue;
      if (matchesInviter(u.invitedBy, l2.phone, l2.myInviteCode, l2.uid || l2.userId)) {
        seen.add(k);
        const directComm = commissionByFromPhone.get(k);
        const fallbackComm =
          Math.round((Number(u.purchaseAmount || 0) * (settings.referralL3Percent / 100)) * 100) / 100;
        const qual = evaluateReferralQualification(u, 3, rootBalanceRecords, nowMs);
        result.push({
          phone: u.phone,
          uid: u.uid || u.userId || '',
          level: 3,
          myInviteCode: u.myInviteCode,
          invitedBy: u.invitedBy || l2.myInviteCode,
          joinedAt: u.createdAt,
          buyCount: Number(u.buyCount || 0),
          purchaseAmount: Number(u.purchaseAmount || 0),
          collectionAmount: Number(u.collectionAmount ?? u.purchaseAmount ?? 0),
          commissionEarned: directComm !== undefined ? directComm : fallbackComm,
          commissionRate: settings.referralL3Percent,
          ...qual,
        });
      }
    }
  }

  return result;
}

export async function refreshInvitedTeam(
  phone: string,
  myInviteCode: string,
  uid?: string
): Promise<TeamMemberProgress[]> {
  try {
    const key = sanitizePhoneKey(phone);
    const [rawUsers, rawSettings, rawBal] = await Promise.all([
      mongoGet<Record<string, UserProfile>>('users').catch(() => null),
      mongoGet<Record<string, unknown>>('app_settings').catch(() => null),
      mongoGet<Record<string, BalanceRecord>>(`balance_records/${key}`).catch(() => null),
    ]);
    const cache = readLocalCache();
    const usersObj = rawUsers ? normalizeUsersMap(rawUsers, 'users') : cache.users;
    const settings = rawSettings ? normalizeSettings(rawSettings) : cache.settings;
    const records = rawBal ? mapCollection(rawBal) : cache.balanceRecords[key] || [];
    const activeUsers = Object.values(usersObj).filter((u) => !u.deleted);
    return compute3LevelTeam(phone, myInviteCode, uid || '', activeUsers, records, settings);
  } catch {
    return [];
  }
}

export function subscribeInvitedTeam(
  phone: string,
  myInviteCode: string,
  cb: Listener<TeamMemberProgress[]>,
  uid?: string
): () => void {
  const run = () => {
    const cache = readLocalCache();
    const key = sanitizePhoneKey(phone);
    const activeUsers = Object.values(cache.users).filter((u) => !u.deleted);
    cb(
      compute3LevelTeam(
        phone,
        myInviteCode,
        uid || '',
        activeUsers,
        cache.balanceRecords[key] || [],
        cache.settings
      )
    );
  };
  run();
  const unsubUsers = subscribeAllUsers(() => run());
  return () => {
    unsubUsers();
  };
}

// ---- Today's Income Helper ----
export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computeTodaysIncome(
  user: UserProfile,
  balanceRecords: BalanceRecord[]
): {
  totalToday: number;
  buyBonusToday: number;
  referralToday: number;
} {
  const today = getTodayDateKey();
  let buyBonusToday = 0;
  let referralToday = 0;
  let matchedRecords = 0;

  for (const r of balanceRecords) {
    const ms = toTimestampMs(r.createdAt);
    if (!ms) continue;
    const dt = new Date(ms);
    const recKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
      dt.getDate()
    ).padStart(2, '0')}`;
    if (recKey !== today) continue;
    if (r.type === 'buy_bonus') {
      buyBonusToday += Number(r.amount || 0);
      matchedRecords++;
    } else if (r.type === 'referral_commission') {
      referralToday += Number(r.amount || 0);
      matchedRecords++;
    }
  }

  if (user.todaysIncomeManualDate === today && user.todaysIncomeDate === today) {
    return {
      totalToday: Math.round(Number(user.todaysIncome || 0) * 100) / 100,
      buyBonusToday: Math.round(buyBonusToday * 100) / 100,
      referralToday: Math.round(referralToday * 100) / 100,
    };
  }

  const sumRecords = Math.round((buyBonusToday + referralToday) * 100) / 100;
  if (matchedRecords > 0) {
    return {
      totalToday: sumRecords,
      buyBonusToday: Math.round(buyBonusToday * 100) / 100,
      referralToday: Math.round(referralToday * 100) / 100,
    };
  }

  const fallback = user.todaysIncomeDate === today ? Number(user.todaysIncome || 0) : 0;
  return {
    totalToday: Math.round(fallback * 100) / 100,
    buyBonusToday: 0,
    referralToday: 0,
  };
}

// ---- Authentication ----
let adminBearerToken = '';

export async function verifyAdminCredentials(
  identifier: string,
  password: string
): Promise<boolean> {
  const id = identifier.trim();
  if (!id || !password) return false;
  const looksLikeAdminId = /[a-zA-Z_]/.test(id);
  const res = await fetchWithTimeout(
    '/api/auth/admin',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: id, password }),
    },
    DB_PREFETCH_TIMEOUT_MS
  );
  if (!res.ok) {
    if (!looksLikeAdminId && res.status === 401) {
      return false;
    }
    throw await parseDatabaseRequestError(
      res,
      'Admin authentication failed',
      '/api/auth/admin'
    );
  }
  const data = (await res.json()) as { authorized?: boolean; token?: string };
  if (data.authorized && data.token) {
    adminBearerToken = data.token;
  }
  return Boolean(data.authorized);
}

export interface AdminDebugCounts {
  ok: boolean;
  status?: number;
  code?: string | null;
  endpoint?: string;
  uriPresent?: boolean;
  configured?: boolean;
  previewFallback?: boolean;
  mode?: string;
  dbName: string;
  database?: string;
  databaseUrl?: string;
  prefix?: string;
  collections: string[];
  counts: Record<string, number>;
  recordCounts: Record<string, number>;
  httpStatus?: number;
  firebaseCode?: string | null;
  message?: string | null;
  error?: string | null;
}

export async function fetchAdminDebugCounts(): Promise<AdminDebugCounts | null> {
  const res = await getClientRtdbDebugCounts();
  return {
    ...res,
    httpStatus: res.status,
    firebaseCode: res.code,
  };
}

export async function loginCustomer(phone: string, password: string): Promise<UserProfile> {
  const normalized = normalizeMobileNumber(phone);
  const key = /^03\d{9}$/.test(normalized) ? normalized : sanitizePhoneKey(phone);
  if (!key || key.length < 7) throw new Error('Please enter a valid phone number.');

  const remoteUser = await mongoGet<UserProfile>(`users/${key}`);
  const cache = readLocalCache();
  let user = remoteUser ? normalizeUserRecord(remoteUser, key, `users/${key}`) : undefined;

  if (!user) {
    const rawUsers = await mongoGet<Record<string, UserProfile>>('users');
    if (rawUsers) {
      const normalizedMap = normalizeUsersMap(rawUsers, 'users');
      cache.users = { ...cache.users, ...normalizedMap };
      for (const [entryKey, entry] of Object.entries(normalizedMap)) {
        if (
          matchesNormalizedMobile(entry.phone, key) ||
          entryKey === key ||
          entryKey === `user_${key}`
        ) {
          user = normalizeUserRecord(entry, entryKey, entry.rtdbNodePath);
          break;
        }
      }
    }
  }

  if (!user || user.deleted) throw new Error('Account not found. Please register first.');
  if (user.password && user.password !== password) {
    throw new Error('Incorrect password.');
  }
  const storeKey = user.rtdbKey || key;
  const nowIso = new Date().toISOString();
  await mongoPatch(`users/${storeKey}`, {
    lastActiveAt: nowIso,
    presenceOnline: true,
  });
  user = { ...user, lastActiveAt: nowIso, presenceOnline: true };
  cache.users[storeKey] = user;
  writeLocalCache({ users: cache.users });
  emitAllFromCache(cache);
  return user;
}

export async function updateUserPresenceHeartbeat(
  phone: string,
  online = true
): Promise<void> {
  const cleanPhone = String(phone || '').trim();
  if (!cleanPhone) return;
  const cache = readLocalCache();
  const entry = findUserEntryByPhone(cache.users, cleanPhone);
  const key = entry?.key || sanitizePhoneKey(cleanPhone);
  if (!key) return;
  const nowMs = Date.now();
  const lastBeat = lastHeartbeatAtByPhone.get(key);
  if (lastBeat && lastBeat.online === online && nowMs - lastBeat.ts < 30_000) {
    return;
  }
  lastHeartbeatAtByPhone.set(key, { ts: nowMs, online });
  const nowIso = new Date(nowMs).toISOString();
  await mongoPatch(`users/${key}`, {
    lastActiveAt: nowIso,
    presenceOnline: online,
  }).catch(() => null);
  if (entry?.user) {
    cache.users[key] = {
      ...entry.user,
      lastActiveAt: nowIso,
      presenceOnline: online,
    };
    writeLocalCache({ users: cache.users });
    emitAllFromCache(cache);
  }
}

export async function registerCustomer(input: {
  phone: string;
  password: string;
  fullName?: string;
  inviteCode?: string;
}): Promise<UserProfile> {
  const mobileCheck = validateSignupMobile(input.phone);
  if (!mobileCheck.valid) {
    throw new Error(
      mobileCheck.error || 'Mobile number must start with 03 and contain exactly 11 digits.'
    );
  }
  const normalizedPhone = mobileCheck.normalized;

  if (!input.password || input.password.length < 6) {
    throw new Error('Password must be at least 6 characters long.');
  }

  const cache = readLocalCache();
  const supportContact = cache.settings.customerServiceContact || '@Aalia211';
  const duplicateMsg = `This mobile number (${normalizedPhone}) is already registered. Please sign in or contact ${supportContact} if you need assistance.`;

  const [
    directRemoteUser,
    directRemoteDeleted,
    rawUsers,
    rawDeletedUsers,
    rawMergedSettings,
  ] = await Promise.all([
    mongoGet<UserProfile>(`users/${normalizedPhone}`),
    mongoGet<Record<string, unknown>>(`deleted_users/${normalizedPhone}`),
    mongoGet<Record<string, UserProfile>>('users'),
    mongoGet<Record<string, Record<string, unknown>>>('deleted_users'),
    mongoGet<Record<string, unknown>>('app_settings'),
  ]);

  if (directRemoteUser || directRemoteDeleted) {
    throw new Error(duplicateMsg);
  }

  const normalizedUsers = rawUsers ? normalizeUsersMap(rawUsers, 'users') : {};
  for (const [k, u] of Object.entries(normalizedUsers)) {
    if (
      matchesNormalizedMobile(k, normalizedPhone) ||
      matchesNormalizedMobile(u?.phone, normalizedPhone)
    ) {
      throw new Error(duplicateMsg);
    }
  }

  if (rawDeletedUsers && typeof rawDeletedUsers === 'object') {
    for (const [k, u] of Object.entries(rawDeletedUsers)) {
      const recPhone = u && typeof u === 'object' ? (u as Record<string, unknown>).phone : '';
      if (
        matchesNormalizedMobile(k, normalizedPhone) ||
        matchesNormalizedMobile(recPhone, normalizedPhone)
      ) {
        throw new Error(duplicateMsg);
      }
    }
  }

  const allUsers = Object.values(normalizedUsers);
  const settings = rawMergedSettings ? normalizeSettings(rawMergedSettings) : cache.settings;
  const bonus = Number(settings.signupBonus ?? 350);

  const uid = generateRandomUid(allUsers);
  const myInviteCode = generateRandomInviteCode(allUsers);
  const now = new Date().toISOString();

  const profile: UserProfile = {
    phone: normalizedPhone,
    uid,
    userId: uid,
    myInviteCode,
    invitedBy: input.inviteCode?.trim().toUpperCase() || '',
    password: input.password,
    fullName: input.fullName?.trim() || '',
    balance: bonus,
    availableBalance: bonus,
    purchaseAmount: 0,
    saleAmount: 0,
    collectionAmount: 0,
    buyBonusTotal: 0,
    referralEarnings: 0,
    todaysIncome: 0,
    todaysIncomeDate: getTodayDateKey(),
    buyCount: 0,
    isOnline: true,
    lastActiveAt: now,
    presenceOnline: true,
    blocked: false,
    status: 'active',
    pkrWallet: null,
    createdAt: now,
    deleted: false,
  };

  await mongoPut(`users/${normalizedPhone}`, profile);

  const bonusRecord: BalanceRecord = {
    id: `rec-signup-${Date.now()}`,
    userPhone: normalizedPhone,
    userUid: uid,
    type: 'signup_bonus',
    title: `Signup Bonus ${bonus}`,
    amount: bonus,
    balanceAfter: bonus,
    createdAt: now,
    updatedAt: now,
  };
  await Promise.all([
    mongoPut(`balance_records/${normalizedPhone}/${bonusRecord.id}`, bonusRecord),
    mongoPut(`transactions/${bonusRecord.id}`, bonusRecord).catch(() => null),
  ]);

  cache.users[normalizedPhone] = profile;
  cache.balanceRecords[normalizedPhone] = [
    bonusRecord,
    ...(cache.balanceRecords[normalizedPhone] || []),
  ];
  writeLocalCache(cache);
  emitAllFromCache(cache);
  return profile;
}

// ---- Balance Record Writer ----
async function appendBalanceRecord(
  phone: string,
  rec: BalanceRecord,
  options?: { skipCachePersist?: boolean }
): Promise<BalanceRecord> {
  const cache = readLocalCache();
  const entry = findUserEntryByPhone(cache.users, phone);
  const key = sanitizePhoneKey(phone);
  const enriched: BalanceRecord = {
    ...rec,
    userUid: rec.userUid || entry?.user.uid,
    updatedAt: rec.updatedAt || rec.createdAt,
  };
  await Promise.all([
    mongoPut(`balance_records/${key}/${enriched.id}`, enriched),
    mongoPut(`transactions/${enriched.id}`, enriched).catch(() => null),
  ]);
  const updatedCache = readLocalCache();
  updatedCache.balanceRecords[key] = [enriched, ...(updatedCache.balanceRecords[key] || [])];
  if (entry?.key && entry.key !== key) {
    updatedCache.balanceRecords[entry.key] = [
      enriched,
      ...(updatedCache.balanceRecords[entry.key] || []),
    ];
  }
  const prevTxs = updatedCache.transactions || [];
  const nextTxs = [enriched, ...prevTxs.filter((t) => t.id !== enriched.id)];
  updatedCache.transactions = nextTxs;
  if (!options?.skipCachePersist) {
    writeLocalCache({ balanceRecords: updatedCache.balanceRecords, transactions: nextTxs });
  }
  return enriched;
}

async function updateLinkedDepositHistoryStatus(
  userPhone: string,
  depositId: string,
  patch: Partial<BalanceRecord>,
  options?: { skipCachePersist?: boolean }
): Promise<void> {
  const cache = readLocalCache();
  const entry = findUserEntryByPhone(cache.users, userPhone);
  const key = sanitizePhoneKey(userPhone);
  const recId = `rec-dep-${depositId}`;
  const altKeys = entry?.key && entry.key !== key ? [key, entry.key] : [key];

  await Promise.all([
    ...altKeys.map((k) =>
      mongoPatch(`balance_records/${k}/${recId}`, patch as Record<string, unknown>).catch(() => null)
    ),
    mongoPatch(`transactions/${recId}`, patch as Record<string, unknown>).catch(() => null),
  ]);

  const updatedCache = readLocalCache();
  for (const k of altKeys) {
    const existingList = updatedCache.balanceRecords[k] || [];
    updatedCache.balanceRecords[k] = existingList.map((r) =>
      r.id === recId || r.depositId === depositId ? { ...r, ...patch } : r
    );
  }
  const nextTxs = (updatedCache.transactions || []).map((r) =>
    r.id === recId || r.depositId === depositId ? { ...r, ...patch } : r
  );
  updatedCache.transactions = nextTxs;
  if (!options?.skipCachePersist) {
    writeLocalCache({ balanceRecords: updatedCache.balanceRecords, transactions: nextTxs });
  }
}

// ---- Buy & Order Claiming / Payment / Release ----
export async function claimTradeOrder(
  order: TradeOrder,
  user: UserProfile
): Promise<TradeOrder> {
  const cache = readLocalCache();
  const userKey = sanitizePhoneKey(user.phone);

  // Enforce 1 pending order lock
  const hasPendingDep = cache.deposits.some(
    (d) => !d.deleted && d.status === 'pending' && sanitizePhoneKey(d.userPhone) === userKey
  );
  const hasPendingOrder = cache.orders.some(
    (o) =>
      !o.deleted &&
      o.type === 'buy' &&
      o.active &&
      o.status === 'claimed' &&
      sanitizePhoneKey(o.claimedBy || '') === userKey
  );
  if (hasPendingDep || hasPendingOrder) {
    throw new Error('You already have a pending order. Please pay or cancel it first.');
  }

  if (Number(order.amount || 0) < MIN_COLLECTION_BALANCE_PKR) {
    throw new Error(
      `Minimum PKR Buy order amount is ${MIN_COLLECTION_BALANCE_PKR.toLocaleString()} PKR.`
    );
  }

  if (order.sellerPhone && sanitizePhoneKey(order.sellerPhone) === userKey) {
    throw new Error('You cannot claim your own selling order.');
  }

  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const claimExpiresAt = nowMs + CLAIM_TIMEOUT_MS;
  const remoteSettings = await mongoGet<Record<string, unknown>>('app_settings', {
    timeoutMs: DB_PREFETCH_TIMEOUT_MS,
  }).catch(() => null);
  const normalizedSettings = remoteSettings ? normalizeSettings(remoteSettings) : cache.settings;
  const liveBuyAccounts = normalizedSettings.buyPaymentAccounts;
  const liveReason =
    normalizedSettings.buyPaymentUnavailableReason ||
    cache.settings.buyPaymentUnavailableReason ||
    'Temporarily Unavailable';

  if (remoteSettings) {
    cache.settings = {
      ...cache.settings,
      buyPaymentAccounts: liveBuyAccounts,
      buyPaymentUnavailableReason: liveReason,
    };
  }

  if (!hasAnyActiveBuyPaymentAccount(liveBuyAccounts)) {
    throw new Error(`Payment method unavailable: ${liveReason}`);
  }
  if (!isBuyOrderMethodAvailable(order, liveBuyAccounts) && !order.isSyntheticPool) {
    throw new Error(`${order.walletTag} is currently OFF: ${liveReason}`);
  }

  const resolvedOrder = applyBuyPaymentAccountToOrder(order, liveBuyAccounts);
  if (!resolvedOrder.accountNumber) {
    throw new Error(`Payment method unavailable: ${liveReason}`);
  }

  const reward = calculateBuyReward(resolvedOrder.amount);
  const depositId = `dep-ord-${resolvedOrder.id}-${nowMs}`;

  const claimedOrder: TradeOrder = {
    ...resolvedOrder,
    isSyntheticPool: false,
    active: true,
    status: 'claimed',
    claimedBy: user.phone,
    claimedByUid: user.uid,
    claimedAt: now,
    claimExpiresAt,
    hasCompleteProof: false,
    depositId,
  };

  const depReq: DepositRequest = {
    id: depositId,
    userPhone: user.phone,
    userUid: user.uid,
    requestType: 'buy',
    orderId: claimedOrder.id,
    orderNumber: claimedOrder.orderNumber,
    mode: 'PKR',
    amountPkr: reward.principal,
    rewardPercent: reward.ratePercent,
    baseRewardPkr: reward.rewardPkr,
    extraBonusUsdt: 0,
    extraBonusPkr: 0,
    rewardPkr: reward.rewardPkr,
    tid: 'Awaiting TID & Proof',
    screenshotUrl: '',
    proofSubmitted: false,
    hasCompleteProof: false,
    walletInfo: `${claimedOrder.walletTag} · ${claimedOrder.accountTitle || ''} · ${
      claimedOrder.accountNumber || ''
    }`,
    status: 'pending',
    claimedAt: now,
    claimExpiresAt,
    createdAt: now,
  };

  await Promise.all([
    mongoPut(`orders/${claimedOrder.id}`, claimedOrder),
    mongoPut(`deposits/${depositId}`, depReq),
  ]);

  if (order.isAutoSell) {
    await mongoPatch(`auto_sell_orders/${order.id}`, {
      status: 'claimed',
      claimedBy: user.phone,
      claimedByUid: user.uid,
      claimedAt: now,
      claimExpiresAt,
      updatedAt: now,
    }).catch(() => null);
  }

  await appendBalanceRecord(user.phone, {
    id: `rec-dep-${depositId}`,
    userPhone: user.phone,
    userUid: user.uid,
    type: 'buy_principal',
    category: 'PKR Buy Order',
    title: `PKR Buy Order (${claimedOrder.walletTag})`,
    note: 'Awaiting Payment Screenshot & TID (15 min timer)',
    status: 'Processing',
    orderId: claimedOrder.id,
    depositId,
    amount: reward.principal,
    orderAmount: reward.principal,
    ratePercent: reward.ratePercent,
    createdAt: now,
    updatedAt: now,
  });

  const updatedCache = readLocalCache();
  const idx = updatedCache.orders.findIndex((o) => o.id === claimedOrder.id);
  if (idx >= 0) updatedCache.orders[idx] = claimedOrder;
  else updatedCache.orders.unshift(claimedOrder);

  updatedCache.deposits.unshift(depReq);

  const autoIdx = updatedCache.autoSellOrders.findIndex((a) => a.id === claimedOrder.id);
  if (autoIdx >= 0) {
    updatedCache.autoSellOrders[autoIdx] = {
      ...updatedCache.autoSellOrders[autoIdx],
      status: 'claimed',
      claimedBy: user.phone,
      claimedByUid: user.uid,
    };
  }

  writeLocalCache(updatedCache);
  emitAllFromCache(updatedCache);
  void updateUserPresenceHeartbeat(user.phone, true);
  return claimedOrder;
}

// ---- Duplicate Payment Screenshot Anti-Fraud Fingerprinting ----
export interface ScreenshotFingerprint {
  primaryHash: string;
  rawFileHash?: string;
  pixelHash?: string;
  metaSignature?: string;
  allKeys: string[];
}

export class DuplicateScreenshotError extends Error {
  readonly isDuplicateScreenshot = true;
  readonly matchedRecord?: UsedPaymentScreenshotRecord;
  constructor(
    message = 'Already Submitted — Duplicate payment screenshot detected. Order cancelled.',
    matchedRecord?: UsedPaymentScreenshotRecord
  ) {
    super(message);
    this.name = 'DuplicateScreenshotError';
    this.matchedRecord = matchedRecord;
  }
}

function fallbackHashHex(bytes: Uint8Array): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < bytes.length; i++) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= bytes[i] ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0') +
    bytes.length.toString(16).padStart(8, '0')
  );
}

async function sha256Hex(input: ArrayBuffer | Uint8Array | string): Promise<string> {
  const bytes =
    typeof input === 'string'
      ? new TextEncoder().encode(input)
      : input instanceof Uint8Array
      ? input
      : new Uint8Array(input);
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle && crypto.subtle.digest) {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback below if WebCrypto unavailable
  }
  return fallbackHashHex(bytes);
}

function computePixelGridHash(dataUrl: string): Promise<string | undefined> {
  if (typeof document === 'undefined' || !dataUrl.startsWith('data:image/')) {
    return Promise.resolve(undefined);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(undefined);
    img.onload = () => {
      try {
        const size = 32;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(undefined);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);
        const grid = new Uint8Array(size * size);
        for (let i = 0; i < size * size; i++) {
          const r = data[i * 4];
          const g = data[i * 4 + 1];
          const b = data[i * 4 + 2];
          const gray = Math.round((0.299 * r + 0.587 * g + 0.114 * b) / 4);
          grid[i] = gray;
        }
        void sha256Hex(grid).then(resolve).catch(() => resolve(undefined));
      } catch {
        resolve(undefined);
      }
    };
    img.src = dataUrl;
  });
}

export async function computeScreenshotFingerprint(
  dataUrl: string,
  file?: File
): Promise<ScreenshotFingerprint> {
  const cleanUrl = String(dataUrl || '').trim();
  const [primaryHash, rawFileHash, pixelHash] = await Promise.all([
    sha256Hex(cleanUrl),
    file
      ? file
          .arrayBuffer()
          .then((buf) => sha256Hex(buf))
          .catch(() => undefined)
      : Promise.resolve(undefined),
    computePixelGridHash(cleanUrl),
  ]);

  const metaSignature = file
    ? `${file.size}_${file.type || 'image'}_${file.name.toLowerCase()}_${file.lastModified}`
    : undefined;

  const keySet = new Set<string>();
  if (primaryHash) keySet.add(`sha_${primaryHash}`);
  if (rawFileHash) keySet.add(`raw_${rawFileHash}`);
  if (pixelHash) keySet.add(`px_${pixelHash}`);

  return {
    primaryHash,
    rawFileHash,
    pixelHash,
    metaSignature,
    allKeys: Array.from(keySet),
  };
}

async function findDuplicateScreenshotMatch(
  fp: ScreenshotFingerprint,
  dataUrl: string
): Promise<{ matchedKey: string; record?: UsedPaymentScreenshotRecord } | null> {
  const cache = readLocalCache();
  try {
    const hit = await checkDuplicateScreenshotDirect(fp.allKeys);
    if (hit) {
      return {
        matchedKey: hit.matchedKey,
        record: hit.record as unknown as UsedPaymentScreenshotRecord,
      };
    }
  } catch {
    // Fall back to loaded deposit/order records below
  }

  const mergedUsed: Record<string, UsedPaymentScreenshotRecord> = {
    ...(cache.usedPaymentScreenshots || {}),
  };

  for (const key of fp.allKeys) {
    if (mergedUsed[key]) {
      return { matchedKey: key, record: mergedUsed[key] };
    }
  }

  const candidateDigests = new Set(
    [fp.primaryHash, fp.rawFileHash, fp.pixelHash].filter((v): v is string => Boolean(v))
  );

  for (const [k, rec] of Object.entries(mergedUsed)) {
    if (!rec) continue;
    if (
      candidateDigests.has(rec.hash) ||
      (rec.rawFileHash && candidateDigests.has(rec.rawFileHash)) ||
      (rec.pixelHash && candidateDigests.has(rec.pixelHash))
    ) {
      return { matchedKey: k, record: rec };
    }
  }

  // Fallback check against existing deposits & orders (in case legacy submissions have no hash index yet)
  const cleanUrl = dataUrl.trim();
  for (const dep of cache.deposits) {
    if (dep.deleted) continue;
    if (
      (dep.screenshotHash && candidateDigests.has(dep.screenshotHash)) ||
      (dep.screenshotUrl && dep.screenshotUrl.trim() === cleanUrl)
    ) {
      return {
        matchedKey: `sha_${dep.screenshotHash || fp.primaryHash}`,
        record: {
          hash: dep.screenshotHash || fp.primaryHash,
          userPhone: dep.userPhone,
          userUid: dep.userUid,
          depositId: dep.id,
          orderId: dep.orderId,
          mode: dep.mode,
          amountPkr: dep.amountPkr,
          tid: dep.tid,
          createdAt: dep.paidAt || dep.createdAt,
        },
      };
    }
  }

  for (const ord of cache.orders) {
    if (ord.deleted) continue;
    if (
      (ord.screenshotHash && candidateDigests.has(ord.screenshotHash)) ||
      (ord.paymentProofUrl && ord.paymentProofUrl.trim() === cleanUrl)
    ) {
      return {
        matchedKey: `sha_${ord.screenshotHash || fp.primaryHash}`,
        record: {
          hash: ord.screenshotHash || fp.primaryHash,
          userPhone: ord.claimedBy || '',
          userUid: ord.claimedByUid || '',
          orderId: ord.id,
          depositId: ord.depositId,
          mode: ord.currency,
          amountPkr: ord.amount,
          tid: ord.paymentTxId,
          createdAt: ord.paidAt || ord.createdAt,
        },
      };
    }
  }

  return null;
}

async function autoCancelDuplicateScreenshotEntry(input: {
  user: UserProfile;
  order?: TradeOrder | null;
  deposit?: DepositRequest | null;
  matchedKey: string;
  matchedRecord?: UsedPaymentScreenshotRecord;
}): Promise<void> {
  const cache = readLocalCache();
  const nowIso = new Date().toISOString();

  const order = input.order
    ? cache.orders.find((o) => o.id === input.order!.id) || input.order
    : input.deposit?.orderId
    ? cache.orders.find((o) => o.id === input.deposit!.orderId) || null
    : null;
  const deposit = input.deposit
    ? cache.deposits.find((d) => d.id === input.deposit!.id) || input.deposit
    : order?.depositId
    ? cache.deposits.find((d) => d.id === order.depositId) || null
    : order
    ? cache.deposits.find(
        (d) =>
          !d.deleted &&
          d.orderId === order.id &&
          d.status === 'pending' &&
          sanitizePhoneKey(d.userPhone) === sanitizePhoneKey(input.user.phone)
      ) || null
    : null;

  if (deposit && deposit.status === 'pending') {
    await mongoPatch(`deposits/${deposit.id}`, {
      status: 'cancelled',
      cancelReason: DUPLICATE_SCREENSHOT_REASON,
      hasCompleteProof: false,
      claimExpiresAt: null,
      processedAt: nowIso,
    }).catch(() => null);
    deposit.status = 'cancelled';
    deposit.cancelReason = DUPLICATE_SCREENSHOT_REASON;
    deposit.hasCompleteProof = false;
    deposit.claimExpiresAt = undefined;
    deposit.processedAt = nowIso;

    await updateLinkedDepositHistoryStatus(input.user.phone, deposit.id, {
      status: 'Cancelled',
      cancelReason: DUPLICATE_SCREENSHOT_REASON,
      note: DUPLICATE_SCREENSHOT_REASON,
      updatedAt: nowIso,
    });
  }

  if (order && (order.status === 'claimed' || order.status === 'paid')) {
    const shouldReleaseBack = Boolean(order.isAutoSell || order.isAdminCatalog);
    if (shouldReleaseBack) {
      // Create a Cancelled deposit log entry if one wasn't already recorded for this buyer's attempt
      if (!deposit) {
        const dupDepId = `dep-dup-${order.id}-${Date.now()}`;
        const reward = calculateBuyReward(order.amount);
        const dupDep: DepositRequest = {
          id: dupDepId,
          orderNumber: order.orderNumber,
          userPhone: input.user.phone,
          userUid: input.user.uid,
          requestType: 'buy',
          orderId: order.id,
          mode: 'PKR',
          amountPkr: reward.principal,
          rewardPercent: reward.ratePercent,
          baseRewardPkr: reward.rewardPkr,
          extraBonusUsdt: 0,
          extraBonusPkr: 0,
          rewardPkr: reward.rewardPkr,
          tid: 'Blocked (Duplicate Screenshot)',
          screenshotUrl: '',
          proofSubmitted: false,
          hasCompleteProof: false,
          walletInfo: `${order.walletTag} · ${order.accountTitle || ''} · ${order.accountNumber || ''}`,
          status: 'cancelled',
          cancelReason: DUPLICATE_SCREENSHOT_REASON,
          createdAt: nowIso,
          processedAt: nowIso,
        };
        await mongoPut(`deposits/${dupDepId}`, dupDep).catch(() => null);
        cache.deposits.unshift(dupDep);
        await appendBalanceRecord(input.user.phone, {
          id: `rec-dep-${dupDepId}`,
          userPhone: input.user.phone,
          userUid: input.user.uid,
          type: 'buy_principal',
          category: 'PKR Buy Order',
          title: `PKR Buy Order (${order.walletTag})`,
          note: DUPLICATE_SCREENSHOT_REASON,
          cancelReason: DUPLICATE_SCREENSHOT_REASON,
          status: 'Cancelled',
          orderId: order.id,
          depositId: dupDepId,
          amount: reward.principal,
          orderAmount: reward.principal,
          ratePercent: reward.ratePercent,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }

      await mongoPatch(`orders/${order.id}`, {
        status: 'available',
        claimedBy: null,
        claimedByUid: null,
        claimedAt: null,
        claimExpiresAt: null,
        hasCompleteProof: null,
        depositId: null,
      }).catch(() => null);
      if (order.isAutoSell) {
        await mongoPatch(`auto_sell_orders/${order.id}`, {
          status: 'live',
          claimedBy: null,
          claimedByUid: null,
          claimedAt: null,
          claimExpiresAt: null,
          updatedAt: nowIso,
        }).catch(() => null);
        const auto = cache.autoSellOrders.find((a) => a.id === order.id);
        if (auto) {
          auto.status = 'live';
          auto.claimedBy = undefined;
          auto.claimedByUid = undefined;
        }
      }
      order.status = 'available';
    } else {
      await mongoPatch(`orders/${order.id}`, {
        status: 'cancelled',
        active: false,
        cancelReason: DUPLICATE_SCREENSHOT_REASON,
        claimedBy: null,
        claimedByUid: null,
        claimedAt: null,
        claimExpiresAt: null,
        hasCompleteProof: false,
        depositId: null,
      }).catch(() => null);
      order.status = 'cancelled';
      order.active = false;
      order.cancelReason = DUPLICATE_SCREENSHOT_REASON;
    }
    order.claimedBy = undefined;
    order.claimedByUid = undefined;
    order.claimedAt = undefined;
    order.claimExpiresAt = undefined;
    order.hasCompleteProof = false;
    order.depositId = undefined;
  }

  // Update repeat offender counter on the matched used_payment_screenshots node
  if (input.matchedKey) {
    const nextCount = Number(input.matchedRecord?.duplicateAttemptsCount || 0) + 1;
    await mongoPatch(`payment_screenshots/${input.matchedKey}`, {
      duplicateAttemptsCount: nextCount,
      lastDuplicateAttemptAt: nowIso,
      lastDuplicateAttemptByUid: input.user.uid,
      lastDuplicateAttemptByPhone: input.user.phone,
    }).catch(() => null);
    if (cache.usedPaymentScreenshots[input.matchedKey]) {
      cache.usedPaymentScreenshots[input.matchedKey] = {
        ...cache.usedPaymentScreenshots[input.matchedKey],
        duplicateAttemptsCount: nextCount,
        lastDuplicateAttemptAt: nowIso,
        lastDuplicateAttemptByUid: input.user.uid,
        lastDuplicateAttemptByPhone: input.user.phone,
      };
    }
  }

  const nextCache = readLocalCache();
  writeLocalCache(nextCache);
  emitAllFromCache(nextCache);

  const priorRef = input.matchedRecord
    ? `${input.matchedRecord.userUid || 'prior user'} (${
        input.matchedRecord.orderId || input.matchedRecord.depositId || input.matchedKey.slice(0, 10)
      })`
    : input.matchedKey.slice(0, 12);

  await logUserEditChange({
    uid: input.user.uid,
    userName: input.user.fullName || input.user.username || input.user.uid,
    phone: input.user.phone,
    fieldChanged: 'Duplicate Screenshot Attempt',
    oldValue: `Reused proof matching ${priorRef}`,
    newValue: `Blocked (${DUPLICATE_SCREENSHOT_REASON})`,
  });
}

export async function verifyUploadedScreenshotNotDuplicate(input: {
  dataUrl: string;
  file?: File;
  user: UserProfile;
  order?: TradeOrder | null;
  deposit?: DepositRequest | null;
}): Promise<ScreenshotFingerprint> {
  const fp = await computeScreenshotFingerprint(input.dataUrl, input.file);
  const match = await findDuplicateScreenshotMatch(fp, input.dataUrl);
  if (match) {
    await autoCancelDuplicateScreenshotEntry({
      user: input.user,
      order: input.order,
      deposit: input.deposit,
      matchedKey: match.matchedKey,
      matchedRecord: match.record,
    });
    throw new DuplicateScreenshotError(
      'Already Submitted — This payment screenshot was already submitted. Order cancelled.',
      match.record
    );
  }
  return fp;
}

async function recordUsedScreenshotFingerprint(
  fp: ScreenshotFingerprint,
  meta: {
    userPhone: string;
    userUid: string;
    orderId?: string;
    depositId?: string;
    mode?: string;
    amountPkr?: number;
    tid?: string;
    createdAt: string;
  }
): Promise<void> {
  const cache = readLocalCache();
  const nextUsed = { ...(cache.usedPaymentScreenshots || {}) };
  const record: UsedPaymentScreenshotRecord = {
    hash: fp.primaryHash,
    rawFileHash: fp.rawFileHash,
    pixelHash: fp.pixelHash,
    metaSignature: fp.metaSignature,
    userPhone: meta.userPhone,
    userUid: meta.userUid,
    orderId: meta.orderId,
    depositId: meta.depositId,
    mode: meta.mode,
    amountPkr: meta.amountPkr,
    tid: meta.tid,
    createdAt: meta.createdAt,
    duplicateAttemptsCount: 0,
  };
  await Promise.all(
    fp.allKeys.map((key) => {
      nextUsed[key] = record;
      return mongoPut(`payment_screenshots/${key}`, record).catch(() => null);
    })
  );
  writeLocalCache({ usedPaymentScreenshots: nextUsed });
}

export async function submitOrderPaymentProof(input: {
  order: TradeOrder;
  user: UserProfile;
  txId: string;
  screenshotUrl: string;
  fingerprint?: ScreenshotFingerprint;
}): Promise<DepositRequest> {
  const cleanTxId = input.txId.trim();
  const cleanShot = (input.screenshotUrl || '').trim();
  if (!cleanShot) {
    throw new Error('Payment Screenshot is required.');
  }
  if (!cleanTxId) {
    throw new Error('Transaction ID (TID) is required.');
  }

  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const reward = calculateBuyReward(input.order.amount);
  const cache = readLocalCache();

  const existingDep =
    (input.order.depositId
      ? cache.deposits.find((d) => d.id === input.order.depositId)
      : undefined) ||
    cache.deposits.find(
      (d) =>
        !d.deleted &&
        d.status === 'pending' &&
        d.orderId === input.order.id &&
        sanitizePhoneKey(d.userPhone) === sanitizePhoneKey(input.user.phone)
    );

  const expiresAtMs =
    getClaimExpiresAtMs(input.order) || getClaimExpiresAtMs(existingDep);
  if (
    expiresAtMs > 0 &&
    nowMs > expiresAtMs &&
    !hasCompleteOrderProof(input.order) &&
    !hasCompleteProof(existingDep)
  ) {
    await autoCancelExpiredClaimEntry({
      order: input.order,
      deposit: existingDep,
    });
    throw new Error(
      '15-minute payment window expired. This order was auto-cancelled.'
    );
  }

  // Enforce duplicate screenshot block right before submitting
  const fp = input.fingerprint || (await computeScreenshotFingerprint(cleanShot));
  const dupMatch = await findDuplicateScreenshotMatch(fp, cleanShot);
  if (dupMatch) {
    await autoCancelDuplicateScreenshotEntry({
      user: input.user,
      order: input.order,
      deposit: existingDep,
      matchedKey: dupMatch.matchedKey,
      matchedRecord: dupMatch.record,
    });
    throw new DuplicateScreenshotError(
      'Already Submitted — This payment screenshot was already submitted. Order cancelled.',
      dupMatch.record
    );
  }

  const depId = existingDep?.id || input.order.depositId || `dep-ord-${input.order.id}-${nowMs}`;

  // Store the base64 proof image strictly in payment_proof_media so list queries stay tiny
  const proofMediaRef = await storeProofMediaSeparately('orders', input.order.id, cleanShot);

  const paidOrder: TradeOrder = {
    ...input.order,
    depositId: depId,
    status: 'paid',
    paymentTxId: cleanTxId,
    paymentProofUrl: proofMediaRef,
    screenshotHash: fp.primaryHash,
    hasCompleteProof: true,
    claimExpiresAt: undefined,
    paidAt: now,
  };
  await mongoPut(`orders/${paidOrder.id}`, {
    ...paidOrder,
    claimExpiresAt: null,
  });

  if (input.order.isAutoSell) {
    await mongoPatch(`auto_sell_orders/${paidOrder.id}`, {
      status: 'paid',
      paymentTxId: cleanTxId,
      paymentProofUrl: proofMediaRef,
      screenshotHash: fp.primaryHash,
      hasCompleteProof: true,
      claimExpiresAt: null,
      updatedAt: now,
    }).catch(() => null);
  }

  const depReq: DepositRequest = {
    ...(existingDep || {}),
    id: depId,
    orderNumber: existingDep?.orderNumber || paidOrder.orderNumber,
    userPhone: input.user.phone,
    userUid: input.user.uid,
    requestType: 'buy',
    orderId: paidOrder.id,
    mode: 'PKR',
    amountPkr: reward.principal,
    rewardPercent: reward.ratePercent,
    baseRewardPkr: reward.rewardPkr,
    extraBonusUsdt: 0,
    extraBonusPkr: 0,
    rewardPkr: reward.rewardPkr,
    tid: cleanTxId,
    screenshotUrl: proofMediaRef,
    screenshotHash: fp.primaryHash,
    proofSubmitted: true,
    hasCompleteProof: true,
    claimExpiresAt: undefined,
    walletInfo: `${paidOrder.walletTag} · ${paidOrder.accountTitle || ''} · ${
      paidOrder.accountNumber || ''
    }`,
    status: 'pending',
    createdAt: existingDep?.createdAt || now,
    paidAt: now,
  };
  await mongoPut(`deposits/${depId}`, {
    ...depReq,
    claimExpiresAt: null,
  });

  await recordUsedScreenshotFingerprint(fp, {
    userPhone: input.user.phone,
    userUid: input.user.uid,
    orderId: paidOrder.id,
    depositId: depId,
    mode: 'PKR',
    amountPkr: reward.principal,
    tid: cleanTxId,
    createdAt: now,
  });

  const recId = `rec-dep-${depId}`;
  const hasRec = (cache.balanceRecords[sanitizePhoneKey(input.user.phone)] || []).some(
    (r) => r.id === recId
  );
  if (hasRec) {
    await updateLinkedDepositHistoryStatus(input.user.phone, depId, {
      status: 'Processing',
      note: `TID: ${cleanTxId} · Proof Submitted`,
      updatedAt: now,
    });
  } else {
    await appendBalanceRecord(input.user.phone, {
      id: recId,
      userPhone: input.user.phone,
      userUid: input.user.uid,
      type: 'buy_principal',
      category: 'PKR Buy Order',
      title: `PKR Buy Order (${paidOrder.walletTag})`,
      note: `TID: ${cleanTxId} · Proof Submitted`,
      status: 'Processing',
      orderId: paidOrder.id,
      depositId: depId,
      amount: reward.principal,
      orderAmount: reward.principal,
      ratePercent: reward.ratePercent,
      createdAt: depReq.createdAt,
      updatedAt: now,
    });
  }

  const nextCache = readLocalCache();
  const oIdx = nextCache.orders.findIndex((o) => o.id === paidOrder.id);
  if (oIdx >= 0) nextCache.orders[oIdx] = paidOrder;
  else nextCache.orders.unshift(paidOrder);

  const dIdx = nextCache.deposits.findIndex((d) => d.id === depId);
  if (dIdx >= 0) nextCache.deposits[dIdx] = depReq;
  else nextCache.deposits.unshift(depReq);

  writeLocalCache(nextCache);
  emitAllFromCache(nextCache);
  void updateUserPresenceHeartbeat(input.user.phone, true);

  return depReq;
}

export async function confirmUsdtDepositOrder(input: {
  user: UserProfile;
  amountUsdt: number;
  usdtRate?: number;
}): Promise<DepositRequest> {
  const cache = readLocalCache();
  const userKey = sanitizePhoneKey(input.user.phone);
  const hasPendingDep = cache.deposits.some(
    (d) => !d.deleted && d.status === 'pending' && sanitizePhoneKey(d.userPhone) === userKey
  );
  const hasPendingOrder = cache.orders.some(
    (o) =>
      !o.deleted &&
      o.type === 'buy' &&
      o.active &&
      o.status === 'claimed' &&
      sanitizePhoneKey(o.claimedBy || '') === userKey
  );
  if (hasPendingDep || hasPendingOrder) {
    throw new Error('You already have a pending order. Cancel or complete it first.');
  }
  if (!input.amountUsdt || input.amountUsdt < MIN_USDT_DEPOSIT) {
    throw new Error(`Minimum USDT (BEP-20) deposit is ${MIN_USDT_DEPOSIT} USDT.`);
  }

  const rate = Number(input.usdtRate || cache.settings.usdtRate || FIXED_USDT_RATE_PKR);
  const calc = calculateUsdtDepositReward(input.amountUsdt, rate);
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const claimExpiresAt = nowMs + CLAIM_TIMEOUT_MS;
  const depId = `dep-usdt-${nowMs}`;

  const req: DepositRequest = {
    id: depId,
    orderNumber: generateUniqueOrderNumber(cache),
    userPhone: input.user.phone,
    userUid: input.user.uid,
    requestType: 'usdt_deposit',
    mode: 'USDT (BEP-20)',
    amountPkr: calc.principalPkr,
    amountUsdt: calc.amountUsdt,
    rewardPercent: calc.ratePercent,
    baseRewardPkr: calc.baseRewardPkr,
    extraBonusUsdt: calc.extraBonusUsdt,
    extraBonusPkr: calc.extraBonusPkr,
    rewardPkr: calc.rewardPkr,
    tid: 'Awaiting TxID & Proof',
    screenshotUrl: '',
    proofSubmitted: false,
    hasCompleteProof: false,
    walletInfo: `BEP-20 (BSC) · ${cache.settings.usdtDepositAddress}`,
    status: 'pending',
    claimedAt: now,
    claimExpiresAt,
    createdAt: now,
  };

  await mongoPut(`deposits/${depId}`, req);

  await appendBalanceRecord(input.user.phone, {
    id: `rec-dep-${depId}`,
    userPhone: input.user.phone,
    userUid: input.user.uid,
    type: 'buy_principal',
    category: 'USDT (BEP-20) Deposit',
    title: `USDT (BEP-20) Deposit (${calc.amountUsdt} USDT)`,
    note:
      calc.extraBonusPkr > 0
        ? `Includes +$${calc.extraBonusUsdt} (${calc.extraBonusPkr.toLocaleString()} PKR) $100+ Bonus · Awaiting TxID & Proof (15 min timer)`
        : 'Awaiting TxID & Proof (15 min timer)',
    status: 'Processing',
    depositId: depId,
    amount: calc.principalPkr,
    extraBonusPkr: calc.extraBonusPkr,
    orderAmount: calc.principalPkr,
    ratePercent: calc.ratePercent,
    createdAt: now,
    updatedAt: now,
  });

  const nextCache = readLocalCache();
  nextCache.deposits.unshift(req);
  writeLocalCache(nextCache);
  emitAllFromCache(nextCache);
  void updateUserPresenceHeartbeat(input.user.phone, true);
  return req;
}

export async function submitUsdtDepositProof(input: {
  depositId: string;
  user: UserProfile;
  txId: string;
  screenshotUrl: string;
  fingerprint?: ScreenshotFingerprint;
}): Promise<DepositRequest> {
  const cleanTxId = input.txId.trim();
  const cleanShot = (input.screenshotUrl || '').trim();
  if (!cleanTxId) {
    throw new Error('Transaction Hash / TxID is required.');
  }
  if (!cleanShot) {
    throw new Error('Payment Screenshot is required.');
  }

  const cache = readLocalCache();
  const remoteDep = await mongoGet<DepositRequest>(`deposits/${input.depositId}`, {
    timeoutMs: DB_PREFETCH_TIMEOUT_MS,
  }).catch(() => null);
  const existing =
    (remoteDep ? normalizeDepositRecord(remoteDep) : null) ||
    cache.deposits.find((d) => d.id === input.depositId);
  if (!existing) {
    throw new Error('Pending USDT deposit not found.');
  }
  if (sanitizePhoneKey(existing.userPhone) !== sanitizePhoneKey(input.user.phone)) {
    throw new Error('Unauthorized deposit submission.');
  }

  const nowMs = Date.now();
  const expiresAtMs = getClaimExpiresAtMs(existing);
  if (expiresAtMs > 0 && nowMs > expiresAtMs && !hasCompleteProof(existing)) {
    await autoCancelExpiredClaimEntry({ deposit: existing });
    throw new Error(
      '15-minute payment window expired. This order was auto-cancelled.'
    );
  }

  // Enforce duplicate screenshot block right before submitting
  const fp = input.fingerprint || (await computeScreenshotFingerprint(cleanShot));
  const dupMatch = await findDuplicateScreenshotMatch(fp, cleanShot);
  if (dupMatch) {
    await autoCancelDuplicateScreenshotEntry({
      user: input.user,
      deposit: existing,
      matchedKey: dupMatch.matchedKey,
      matchedRecord: dupMatch.record,
    });
    throw new DuplicateScreenshotError(
      'Already Submitted — This payment screenshot was already submitted. Order cancelled.',
      dupMatch.record
    );
  }

  const now = new Date(nowMs).toISOString();
  const proofMediaRef = await storeProofMediaSeparately('deposits', input.depositId, cleanShot);
  const updated: DepositRequest = {
    ...existing,
    tid: cleanTxId,
    screenshotUrl: proofMediaRef,
    screenshotHash: fp.primaryHash,
    proofSubmitted: true,
    hasCompleteProof: true,
    claimExpiresAt: undefined,
    paidAt: now,
    status: 'pending',
  };

  await mongoPatch(`deposits/${input.depositId}`, {
    tid: cleanTxId,
    screenshotUrl: proofMediaRef,
    screenshotHash: fp.primaryHash,
    proofSubmitted: true,
    hasCompleteProof: true,
    claimExpiresAt: null,
    paidAt: now,
  });

  await recordUsedScreenshotFingerprint(fp, {
    userPhone: input.user.phone,
    userUid: input.user.uid,
    depositId: input.depositId,
    mode: 'USDT (BEP-20)',
    amountPkr: existing.amountPkr,
    tid: cleanTxId,
    createdAt: now,
  });

  await updateLinkedDepositHistoryStatus(input.user.phone, input.depositId, {
    status: 'Processing',
    note: `TxID: ${cleanTxId} · Proof Submitted`,
    updatedAt: now,
  });

  const nextCache = readLocalCache();
  const dIdx = nextCache.deposits.findIndex((d) => d.id === input.depositId);
  if (dIdx >= 0) nextCache.deposits[dIdx] = updated;
  else nextCache.deposits.unshift(updated);

  writeLocalCache(nextCache);
  emitAllFromCache(nextCache);
  void updateUserPresenceHeartbeat(input.user.phone, true);
  return updated;
}

export async function submitUsdtDepositRequest(input: {
  user: UserProfile;
  amountUsdt: number;
  usdtRate: number;
  txId: string;
  screenshotUrl?: string;
}): Promise<DepositRequest> {
  const cleanTxId = input.txId.trim();
  const cleanShot = (input.screenshotUrl || '').trim();
  if (!cleanTxId) {
    throw new Error('Transaction Hash / TxID is required.');
  }
  if (!cleanShot) {
    throw new Error('Payment Screenshot is required.');
  }
  const confirmed = await confirmUsdtDepositOrder({
    user: input.user,
    amountUsdt: input.amountUsdt,
    usdtRate: input.usdtRate,
  });
  return submitUsdtDepositProof({
    depositId: confirmed.id,
    user: input.user,
    txId: cleanTxId,
    screenshotUrl: cleanShot,
  });
}

export async function cancelPendingDeposit(
  depositId: string,
  userPhone: string,
  isAdmin = false
): Promise<void> {
  const cache = readLocalCache();
  const dep = cache.deposits.find((d) => d.id === depositId);
  if (dep && !isAdmin && sanitizePhoneKey(dep.userPhone) !== sanitizePhoneKey(userPhone)) {
    throw new Error('Unauthorized to cancel this order.');
  }
  const now = new Date().toISOString();
  await mongoPatch(`deposits/${depositId}`, { status: 'cancelled', processedAt: now }).catch(
    () => null
  );
  if (dep) {
    dep.status = 'cancelled';
    dep.processedAt = now;
  }

  // Release any linked claimed TradeOrder back to pool
  const linkedOrder = cache.orders.find(
    (o) =>
      o.depositId === depositId ||
      (dep?.orderId && o.id === dep.orderId)
  );
  if (linkedOrder && (linkedOrder.status === 'claimed' || linkedOrder.status === 'paid')) {
    await mongoPatch(`orders/${linkedOrder.id}`, {
      status: 'available',
      claimedBy: null,
      claimedByUid: null,
      claimedAt: null,
      claimExpiresAt: null,
      hasCompleteProof: null,
      depositId: null,
    }).catch(() => null);
    if (linkedOrder.isAutoSell) {
      await mongoPatch(`auto_sell_orders/${linkedOrder.id}`, {
        status: 'live',
        claimedBy: null,
        claimedByUid: null,
        claimedAt: null,
        claimExpiresAt: null,
        updatedAt: now,
      }).catch(() => null);
      const auto = cache.autoSellOrders.find((a) => a.id === linkedOrder.id);
      if (auto) {
        auto.status = 'live';
        auto.claimedBy = undefined;
        auto.claimedByUid = undefined;
      }
    }
    linkedOrder.status = 'available';
    linkedOrder.claimedBy = undefined;
    linkedOrder.claimedByUid = undefined;
    linkedOrder.claimedAt = undefined;
    linkedOrder.claimExpiresAt = undefined;
    linkedOrder.hasCompleteProof = false;
    linkedOrder.depositId = undefined;
  }

  const targetPhone = dep?.userPhone || userPhone;
  if (targetPhone) {
    await updateLinkedDepositHistoryStatus(targetPhone, depositId, {
      status: 'Cancelled',
      note: 'Cancelled by user',
      updatedAt: now,
    });
  }

  const nextCache = readLocalCache();
  writeLocalCache(nextCache);
  emitAllFromCache(nextCache);
}

export async function releaseTradeOrder(
  orderId: string,
  userPhone: string,
  isAdmin = false
): Promise<void> {
  const cache = readLocalCache();
  const order = cache.orders.find((o) => o.id === orderId);
  if (
    order &&
    !isAdmin &&
    sanitizePhoneKey(order.claimedBy || '') !== sanitizePhoneKey(userPhone)
  ) {
    throw new Error('Unauthorized to release this order.');
  }

  const now = new Date().toISOString();
  const buyerPhone = order?.claimedBy || userPhone;
  const linkedDeposit =
    (order?.depositId
      ? cache.deposits.find((d) => d.id === order.depositId && d.status === 'pending')
      : undefined) ||
    cache.deposits.find((d) => d.orderId === orderId && d.status === 'pending');

  await mongoPatch(`orders/${orderId}`, {
    status: 'available',
    claimedBy: null,
    claimedByUid: null,
    claimedAt: null,
    claimExpiresAt: null,
    hasCompleteProof: null,
    depositId: null,
  }).catch(() => null);

  if (order?.isAutoSell) {
    await mongoPatch(`auto_sell_orders/${orderId}`, {
      status: 'live',
      claimedBy: null,
      claimedByUid: null,
      claimedAt: null,
      claimExpiresAt: null,
      updatedAt: now,
    }).catch(() => null);
  }

  if (linkedDeposit) {
    await mongoPatch(`deposits/${linkedDeposit.id}`, {
      status: 'cancelled',
      claimExpiresAt: null,
      processedAt: now,
    }).catch(() => null);
    linkedDeposit.status = 'cancelled';
    linkedDeposit.claimExpiresAt = undefined;
    linkedDeposit.processedAt = now;
    if (buyerPhone) {
      await updateLinkedDepositHistoryStatus(buyerPhone, linkedDeposit.id, {
        status: 'Cancelled',
        note: 'Order cancelled & released',
        updatedAt: now,
      });
    }
  }

  if (order) {
    order.status = 'available';
    order.claimedBy = undefined;
    order.claimedByUid = undefined;
    order.claimedAt = undefined;
    order.claimExpiresAt = undefined;
    order.hasCompleteProof = false;
    order.depositId = undefined;
  }
  const auto = cache.autoSellOrders.find((a) => a.id === orderId);
  if (auto) {
    auto.status = 'live';
    auto.claimedBy = undefined;
    auto.claimedByUid = undefined;
  }
  const nextCache = readLocalCache();
  writeLocalCache(nextCache);
  emitAllFromCache(nextCache);
}

const expiringClaimLocks = new Set<string>();

async function autoCancelExpiredClaimEntry(input: {
  order?: TradeOrder | null;
  deposit?: DepositRequest | null;
}): Promise<boolean> {
  const cache = readLocalCache();
  const order = input.order
    ? cache.orders.find((o) => o.id === input.order!.id) || input.order
    : input.deposit?.orderId
    ? cache.orders.find((o) => o.id === input.deposit!.orderId) || null
    : null;
  const deposit = input.deposit
    ? cache.deposits.find((d) => d.id === input.deposit!.id) || input.deposit
    : order?.depositId
    ? cache.deposits.find((d) => d.id === order.depositId) || null
    : order
    ? cache.deposits.find((d) => !d.deleted && d.orderId === order.id && d.status === 'pending') ||
      null
    : null;

  const lockKey = order?.id || deposit?.id || '';
  if (!lockKey || expiringClaimLocks.has(lockKey)) return false;
  if (deposit && hasCompleteProof(deposit)) return false;
  if (order && hasCompleteOrderProof(order)) return false;

  expiringClaimLocks.add(lockKey);
  try {
    const nowIso = new Date().toISOString();
    const buyerPhone = deposit?.userPhone || order?.claimedBy || '';

    if (deposit && deposit.status === 'pending') {
      await mongoPatch(`deposits/${deposit.id}`, {
        status: 'cancelled',
        cancelReason: AUTO_CANCEL_TIMEOUT_REASON,
        hasCompleteProof: false,
        claimExpiresAt: null,
        processedAt: nowIso,
      }).catch(() => null);
      deposit.status = 'cancelled';
      deposit.cancelReason = AUTO_CANCEL_TIMEOUT_REASON;
      deposit.hasCompleteProof = false;
      deposit.claimExpiresAt = undefined;
      deposit.processedAt = nowIso;

      if (buyerPhone) {
        await updateLinkedDepositHistoryStatus(buyerPhone, deposit.id, {
          status: 'Cancelled',
          cancelReason: AUTO_CANCEL_TIMEOUT_REASON,
          note: AUTO_CANCEL_TIMEOUT_REASON,
          updatedAt: nowIso,
        });
      }
    }

    if (order && order.status === 'claimed') {
      const shouldReleaseBack = Boolean(order.isAutoSell || order.isAdminCatalog);
      if (shouldReleaseBack) {
        await mongoPatch(`orders/${order.id}`, {
          status: 'available',
          claimedBy: null,
          claimedByUid: null,
          claimedAt: null,
          claimExpiresAt: null,
          hasCompleteProof: null,
          depositId: null,
        }).catch(() => null);
        if (order.isAutoSell) {
          await mongoPatch(`auto_sell_orders/${order.id}`, {
            status: 'live',
            claimedBy: null,
            claimedByUid: null,
            claimedAt: null,
            claimExpiresAt: null,
            updatedAt: nowIso,
          }).catch(() => null);
          const auto = cache.autoSellOrders.find((a) => a.id === order.id);
          if (auto) {
            auto.status = 'live';
            auto.claimedBy = undefined;
            auto.claimedByUid = undefined;
          }
        }
        order.status = 'available';
      } else {
        await mongoPatch(`orders/${order.id}`, {
          status: 'cancelled',
          active: false,
          cancelReason: AUTO_CANCEL_TIMEOUT_REASON,
          claimedBy: null,
          claimedByUid: null,
          claimedAt: null,
          claimExpiresAt: null,
          hasCompleteProof: false,
          depositId: null,
        }).catch(() => null);
        order.status = 'cancelled';
        order.active = false;
        order.cancelReason = AUTO_CANCEL_TIMEOUT_REASON;
      }
      order.claimedBy = undefined;
      order.claimedByUid = undefined;
      order.claimedAt = undefined;
      order.claimExpiresAt = undefined;
      order.hasCompleteProof = false;
      order.depositId = undefined;
    }

    const updatedCache = readLocalCache();
    writeLocalCache(updatedCache);
    emitAllFromCache(updatedCache);
    return true;
  } finally {
    expiringClaimLocks.delete(lockKey);
  }
}

export async function sweepExpiredClaimedOrders(targetPhone?: string): Promise<number> {
  const cache = readLocalCache();
  const nowMs = Date.now();
  const phoneKey = targetPhone ? sanitizePhoneKey(targetPhone) : '';
  let cancelledCount = 0;

  for (const ord of [...cache.orders]) {
    if (ord.deleted || ord.status !== 'claimed' || hasCompleteOrderProof(ord)) continue;
    if (phoneKey && sanitizePhoneKey(ord.claimedBy || '') !== phoneKey) continue;
    const expiresAt = getClaimExpiresAtMs(ord);
    if (expiresAt > 0 && nowMs >= expiresAt) {
      const ok = await autoCancelExpiredClaimEntry({ order: ord });
      if (ok) cancelledCount += 1;
    }
  }

  const freshCache = readLocalCache();
  for (const dep of [...freshCache.deposits]) {
    if (dep.deleted || dep.status !== 'pending' || hasCompleteProof(dep)) continue;
    if (phoneKey && sanitizePhoneKey(dep.userPhone || '') !== phoneKey) continue;
    const linkedOrder = dep.orderId
      ? freshCache.orders.find((o) => o.id === dep.orderId)
      : undefined;
    const expiresAt = getClaimExpiresAtMs(dep) || getClaimExpiresAtMs(linkedOrder);
    if (expiresAt > 0 && nowMs >= expiresAt) {
      const ok = await autoCancelExpiredClaimEntry({ deposit: dep, order: linkedOrder });
      if (ok) cancelledCount += 1;
    }
  }

  return cancelledCount;
}

export function getUserPayoutWallets(user: UserProfile): PayoutWallet[] {
  if (Array.isArray(user.wallets) && user.wallets.length > 0) {
    return user.wallets;
  }
  if (
    user.pkrWallet &&
    (user.pkrWallet.accountNumber ||
      user.pkrWallet.walletType === 'Meezan Bank' ||
      user.pkrWallet.accountTitle)
  ) {
    return [
      {
        id: 'wallet-primary',
        ...user.pkrWallet,
        isOnline: Boolean(user.pkrWallet.accountNumber) && user.isOnline !== false,
      },
    ];
  }
  return [];
}

function randomBetweenMinutesMs(minMinutes: number, maxMinutes: number): number {
  const span = Math.max(0, maxMinutes - minMinutes);
  return Math.round((minMinutes + Math.random() * span) * 60_000);
}

function hasActiveSellerAutoSellOrder(
  autoSellOrders: AutoSellOrder[],
  sellerPhone: string
): boolean {
  const sellerNorm = sanitizePhoneKey(sellerPhone);
  return autoSellOrders.some(
    (o) =>
      !o.deleted &&
      sanitizePhoneKey(o.sellerPhone) === sellerNorm &&
      (o.status === 'Pending' ||
        o.status === 'pending' ||
        o.status === 'live' ||
        o.status === 'processing' ||
        o.status === 'claimed' ||
        o.status === 'paid')
  );
}

function computeNextSilentTriggerAt(
  user: UserProfile,
  autoSellOrders: AutoSellOrder[],
  nowMs = Date.now(),
  deposits?: DepositRequest[],
  settings?: AppSettings
): number | undefined {
  if (!hasCompletedFirstDeposit(user, deposits, settings)) {
    return undefined;
  }
  const availableBal = Number(user.balance || 0);
  if (availableBal <= USER_START_SELLING_THRESHOLD_PKR) {
    return undefined;
  }
  if (availableBal * 0.2 < MIN_SELL_ORDER_PKR) {
    return undefined;
  }
  if (hasActiveSellerAutoSellOrder(autoSellOrders, user.phone)) {
    return undefined;
  }
  const cooldown = Number(user.autoSellCooldownUntil || 0);
  if (cooldown > nowMs) {
    return cooldown;
  }
  const existingTrigger = Number(user.autoSellNextTriggerAt || 0);
  if (existingTrigger > nowMs) {
    return existingTrigger;
  }
  return nowMs + randomBetweenMinutesMs(10, 20);
}

// ---- User Edit Audit Logging & Unique Wallet Enforcement ----
export async function logUserEditChange(input: {
  uid: string;
  userName: string;
  phone: string;
  fieldChanged: string;
  oldValue: string;
  newValue: string;
}): Promise<UserEditLog> {
  const now = new Date().toISOString();
  const id = `uedit-${Date.now()}-${randomToken(4)}`;
  const entry: UserEditLog = {
    id,
    uid: input.uid || 'N/A',
    userName: input.userName || input.phone || 'Member',
    phone: input.phone,
    fieldChanged: input.fieldChanged,
    oldValue: input.oldValue || '—',
    newValue: input.newValue || '—',
    timestamp: now,
  };
  await mongoPut(`user_edit_logs/${id}`, entry).catch(() => null);
  const cache = readLocalCache();
  const nextLogs = [entry, ...(cache.userEditLogs || [])];
  writeLocalCache({ userEditLogs: nextLogs });
  emitAllFromCache({ ...cache, userEditLogs: nextLogs });
  return entry;
}

export async function userUpdateProfileDetails(
  phone: string,
  updates: { fullName: string }
): Promise<UserProfile> {
  const cache = readLocalCache();
  const found = findUserEntryByPhone(cache.users, phone);
  if (!found) throw new Error('User profile not found.');
  const { key, user } = found;

  const cleanName = updates.fullName.trim();
  if (!cleanName) {
    throw new Error('Full Name cannot be empty.');
  }
  const prevName = (user.fullName || user.username || '').trim();
  if (cleanName === prevName) {
    return user;
  }

  await mongoPatch(`users/${key}`, {
    fullName: cleanName,
    username: cleanName,
  });

  const updatedUser: UserProfile = {
    ...user,
    rtdbKey: key,
    fullName: cleanName,
    username: cleanName,
  };

  const nextCache = readLocalCache();
  nextCache.users[key] = updatedUser;
  writeLocalCache({ users: nextCache.users });
  emitAllFromCache(nextCache);

  await logUserEditChange({
    uid: updatedUser.uid || '',
    userName: cleanName,
    phone: updatedUser.phone,
    fieldChanged: 'Profile Full Name',
    oldValue: prevName || '(Not Set)',
    newValue: cleanName,
  });

  return updatedUser;
}

function extractWalletKeysFromUnknownUser(raw: unknown): string[] {
  if (!raw || typeof raw !== 'object') return [];
  const rec = raw as Record<string, unknown>;
  const keys: string[] = [];
  if (Array.isArray(rec.wallets)) {
    for (const w of rec.wallets) {
      if (w && typeof w === 'object') {
        const acc = (w as Record<string, unknown>).accountNumber;
        if (typeof acc === 'string') {
          const nk = normalizeWalletAccountKey(acc);
          if (nk) keys.push(nk);
        }
      }
    }
  }
  if (rec.pkrWallet && typeof rec.pkrWallet === 'object') {
    const acc = (rec.pkrWallet as Record<string, unknown>).accountNumber;
    if (typeof acc === 'string') {
      const nk = normalizeWalletAccountKey(acc);
      if (nk) keys.push(nk);
    }
  }
  return keys;
}

async function assertUniquePayoutWallet(
  accountNumber: string,
  excludeUser?: { key?: string; uid?: string; phone?: string },
  allowSameUserDuplicate = false
): Promise<void> {
  const targetNorm = normalizeWalletAccountKey(accountNumber);
  if (!targetNorm || targetNorm.length < 5) {
    throw new Error('Enter a valid wallet / bank account number.');
  }

  const excludeKey = excludeUser?.key || '';
  const excludeUid = (excludeUser?.uid || '').trim().toUpperCase();
  const excludePhone = sanitizePhoneKey(excludeUser?.phone || '');

  const isSameOwner = (k: string, u?: Partial<UserProfile> | Record<string, unknown> | null) => {
    if (excludeKey && k === excludeKey) return true;
    const uPhone = sanitizePhoneKey(String((u as Record<string, unknown> | null)?.phone || ''));
    if (excludePhone && (uPhone === excludePhone || sanitizePhoneKey(k) === excludePhone)) {
      return true;
    }
    const uUid = String(
      (u as Record<string, unknown> | null)?.uid || (u as Record<string, unknown> | null)?.userId || ''
    )
      .trim()
      .toUpperCase();
    if (excludeUid && uUid && uUid === excludeUid) return true;
    return false;
  };

  const conflictMsg =
    'This wallet account number is already linked to another ID. Each payout wallet can only be bound to one account.';
  const selfDuplicateMsg = 'This wallet account number is already connected to your ID.';

  const cache = readLocalCache();
  for (const [k, u] of Object.entries(cache.users)) {
    const wKeys = getUserPayoutWallets(u).map((w) => normalizeWalletAccountKey(w.accountNumber));
    if (wKeys.includes(targetNorm)) {
      if (isSameOwner(k, u)) {
        if (!allowSameUserDuplicate) throw new Error(selfDuplicateMsg);
      } else {
        throw new Error(conflictMsg);
      }
    }
  }

  const [rawUsers, rawDeletedUsers] = await Promise.all([
    mongoGet<Record<string, UserProfile>>('users').catch(() => null),
    mongoGet<Record<string, Record<string, unknown>>>('deleted_users').catch(() => null),
  ]);

  if (rawUsers && typeof rawUsers === 'object') {
    for (const [k, rawU] of Object.entries(rawUsers)) {
      const wKeys = extractWalletKeysFromUnknownUser(rawU);
      if (wKeys.includes(targetNorm)) {
        if (isSameOwner(k, rawU)) {
          if (!allowSameUserDuplicate) throw new Error(selfDuplicateMsg);
        } else {
          throw new Error(conflictMsg);
        }
      }
    }
  }

  if (rawDeletedUsers && typeof rawDeletedUsers === 'object') {
    for (const [k, rawDel] of Object.entries(rawDeletedUsers)) {
      const wKeys = extractWalletKeysFromUnknownUser(rawDel);
      if (wKeys.includes(targetNorm)) {
        if (!isSameOwner(k, rawDel)) {
          throw new Error(conflictMsg);
        }
      }
    }
  }
}

const STANDARD_REQUIRED_NUMBER_WALLETS = new Set([
  'jazzcash',
  'easypaisa',
  'upaisa',
  'nayapay',
  'sadapay',
]);

function isAccountNumberOptionalForWallet(walletType: string): boolean {
  const clean = String(walletType || '').trim().toLowerCase();
  return !STANDARD_REQUIRED_NUMBER_WALLETS.has(clean);
}

export async function addUserPayoutWallet(
  phone: string,
  wallet: PkrWalletInfo
): Promise<UserProfile> {
  const cache = readLocalCache();
  const found = findUserEntryByPhone(cache.users, phone);
  if (!found) throw new Error('User profile not found.');
  const { key, user } = found;

  const cleanType = String(wallet.walletType || '').trim();
  const cleanNumber = wallet.accountNumber.trim();
  const cleanTitle = wallet.accountTitle.trim();
  const cleanBank = (wallet.bankName || cleanType).trim();
  if (!cleanType) {
    throw new Error('Wallet / Bank name is required.');
  }
  const canDeferNumber = isAccountNumberOptionalForWallet(cleanType);
  if (!cleanTitle) {
    throw new Error('Account Title is required.');
  }
  if (!canDeferNumber && !cleanNumber) {
    throw new Error('Account Number is required.');
  }
  if (cleanType === 'Bank Transfer' && !wallet.bankName?.trim()) {
    throw new Error('Please enter the exact Bank Name (e.g. Zindigi, Meezan Bank, HBL).');
  }

  // Enforce strict one-wallet-per-ID across all active and deleted accounts when number is provided
  if (cleanNumber) {
    await assertUniquePayoutWallet(cleanNumber, {
      key,
      uid: user.uid,
      phone: user.phone,
    });
  }

  const existing = getUserPayoutWallets(user);
  if (existing.length >= MAX_PAYOUT_WALLETS) {
    throw new Error(`Maximum ${MAX_PAYOUT_WALLETS} payout wallets can be linked per ID.`);
  }
  const now = new Date().toISOString();
  const newWallet: PayoutWallet = {
    id: `w-${Date.now()}-${randomToken(3)}`,
    walletType: cleanType,
    accountTitle: cleanTitle,
    accountNumber: cleanNumber,
    bankName: cleanBank,
    connectedAt: now,
    isOnline: false,
  };
  const nextWallets = [newWallet, ...existing];
  const anyOnline = nextWallets.some((w) => w.isOnline);
  const primaryWallet = nextWallets.find((w) => w.isOnline) || nextWallets[0];

  const updatedUser: UserProfile = {
    ...user,
    rtdbKey: key,
    wallets: nextWallets,
    pkrWallet: primaryWallet,
    isOnline: anyOnline,
  };

  cache.users[key] = updatedUser;
  writeLocalCache({ users: cache.users });
  emitAllFromCache(cache);

  await mongoPatch(`users/${key}`, {
    wallets: nextWallets,
    pkrWallet: primaryWallet,
    isOnline: anyOnline,
  });

  await logUserEditChange({
    uid: updatedUser.uid || '',
    userName: updatedUser.fullName || updatedUser.username || cleanTitle || updatedUser.phone,
    phone: updatedUser.phone,
    fieldChanged: `Wallet Connected (${newWallet.walletType})`,
    oldValue: existing.length > 0 ? `${existing.length} wallet(s)` : 'None',
    newValue: `${newWallet.walletType} · ${newWallet.bankName || newWallet.walletType} · ${newWallet.accountTitle} (${newWallet.accountNumber || 'Account Pending'})`,
  });

  return updatedUser;
}

export async function updateUserPayoutWalletDetails(
  phone: string,
  walletId: string,
  updates: { accountTitle: string; accountNumber: string; bankName?: string }
): Promise<UserProfile> {
  const cache = readLocalCache();
  const found = findUserEntryByPhone(cache.users, phone);
  if (!found) throw new Error('User profile not found.');
  const { key, user } = found;

  const existing = getUserPayoutWallets(user);
  const target = existing.find((w) => w.id === walletId);
  if (!target) throw new Error('Wallet not found.');

  const cleanNumber = updates.accountNumber.trim();
  const cleanTitle = updates.accountTitle.trim();
  const cleanBank = (updates.bankName || target.bankName || target.walletType).trim();
  if (!cleanTitle) {
    throw new Error('Account Title is required.');
  }
  if (!cleanNumber && !isAccountNumberOptionalForWallet(target.walletType)) {
    throw new Error('Account Number is required.');
  }
  if (cleanNumber) {
    await assertUniquePayoutWallet(
      cleanNumber,
      { key, uid: user.uid, phone: user.phone },
      true
    );
  }

  const nextWallets = existing.map((w) =>
    w.id === walletId
      ? {
          ...w,
          accountTitle: cleanTitle,
          accountNumber: cleanNumber,
          bankName: cleanBank,
          isOnline: cleanNumber ? w.isOnline : false,
        }
      : w
  );
  const anyOnline = nextWallets.some((w) => w.isOnline);
  const primaryWallet = nextWallets.find((w) => w.isOnline) || nextWallets[0] || null;

  const updatedUser: UserProfile = {
    ...user,
    rtdbKey: key,
    wallets: nextWallets,
    pkrWallet: primaryWallet,
    isOnline: anyOnline,
  };

  cache.users[key] = updatedUser;
  writeLocalCache({ users: cache.users });
  emitAllFromCache(cache);

  await mongoPatch(`users/${key}`, {
    wallets: nextWallets,
    pkrWallet: primaryWallet,
    isOnline: anyOnline,
  });

  await logUserEditChange({
    uid: updatedUser.uid || '',
    userName: updatedUser.fullName || updatedUser.username || cleanTitle || updatedUser.phone,
    phone: updatedUser.phone,
    fieldChanged: `Wallet Updated (${target.walletType})`,
    oldValue: `${target.accountTitle} (${target.accountNumber || 'Empty'})`,
    newValue: `${cleanTitle} (${cleanNumber || 'Empty'})`,
  });

  return updatedUser;
}

export async function toggleUserPayoutWalletOnline(
  phone: string,
  walletId: string,
  nextOnline: boolean
): Promise<UserProfile> {
  beginUrgentMutation();
  try {
    const cache = readLocalCache();
    const found = findUserEntryByPhone(cache.users, phone);
    if (!found) throw new Error('User profile not found.');
    const { key, user } = found;

    const [remoteUser, remoteMaintCycle, remoteMaintAt] = await Promise.all([
      mongoGet<UserProfile>(`users/${key}`, {
        timeoutMs: DB_PREFETCH_TIMEOUT_MS,
      }).catch(() => null),
      mongoGet<string>('app_settings/maintenanceCycleId', {
        timeoutMs: DB_PREFETCH_TIMEOUT_MS,
      }).catch(() => null),
      mongoGet<string>('app_settings/lastMaintenanceAt', {
        timeoutMs: DB_PREFETCH_TIMEOUT_MS,
      }).catch(() => null),
    ]);
    const latest = remoteUser ? normalizeUserRecord(remoteUser, key) : user;
    const depList = cache.deposits;
    const activeSettings: AppSettings = {
      ...cache.settings,
      ...(typeof remoteMaintCycle === 'string' ? { maintenanceCycleId: remoteMaintCycle } : {}),
      ...(typeof remoteMaintAt === 'string' ? { lastMaintenanceAt: remoteMaintAt } : {}),
    };

    const current = getUserPayoutWallets(latest);
    const targetWallet = current.find((w) => w.id === walletId);
    if (current.length === 0 || !targetWallet) {
      throw new Error('Connect a PKR payout wallet first before starting collection.');
    }
    if (nextOnline && !targetWallet.accountNumber.trim()) {
      throw new Error('Please fill in the Account / IBAN Number on this wallet before going Online.');
    }

    const hasFirstDep = hasCompletedFirstDeposit(latest, depList, activeSettings);
    const availableBal = Number(latest.balance || 0);
    if (nextOnline && !hasFirstDep) {
      throw new Error(
        activeSettings.maintenanceCycleId
          ? 'Complete your first verified deposit (Success) after maintenance before you can Start Selling / Collection.'
          : 'Complete your first deposit (Success) before you can Start Selling / Collection.'
      );
    }
    if (nextOnline && availableBal <= USER_START_SELLING_THRESHOLD_PKR) {
      throw new Error(
        `Available wallet balance must be above ${USER_START_SELLING_THRESHOLD_PKR.toLocaleString()} PKR to Start Selling / Collection.`
      );
    }

    const nextWallets = current.map((w) =>
      w.id === walletId ? { ...w, isOnline: nextOnline } : w
    );
    const anyOnline = nextWallets.some((w) => w.isOnline);
    const canAutoSell = anyOnline && hasFirstDep && availableBal > USER_START_SELLING_THRESHOLD_PKR;
    const primaryWallet = nextWallets.find((w) => w.isOnline) || nextWallets[0] || null;
    const nowIso = new Date().toISOString();
    const nowMs = Date.now();

    const nextTriggerAt = canAutoSell
      ? computeNextSilentTriggerAt(latest, cache.autoSellOrders, nowMs, depList, activeSettings)
      : undefined;

    const updatedUser: UserProfile = {
      ...latest,
      rtdbKey: key,
      wallets: nextWallets,
      pkrWallet: primaryWallet,
      isOnline: anyOnline,
      autoSellEnabled: canAutoSell,
      autoSellStartedAt: canAutoSell ? latest.autoSellStartedAt || nowIso : latest.autoSellStartedAt,
      autoSellNextTriggerAt: nextTriggerAt,
    };

    cache.users[key] = updatedUser;
    writeLocalCache({ users: cache.users });
    emitAllFromCache(cache, new Set<CacheSliceName>(['users']));

    await mongoPatch(`users/${key}`, {
      wallets: nextWallets,
      pkrWallet: primaryWallet,
      isOnline: anyOnline,
      autoSellEnabled: canAutoSell,
      autoSellStartedAt: updatedUser.autoSellStartedAt || null,
      autoSellNextTriggerAt: nextTriggerAt ?? null,
    });

    return updatedUser;
  } finally {
    endUrgentMutation();
  }
}

async function applyAutoSellSuccessState(
  orderId: string,
  sellerPhoneHint?: string,
  options?: { deferEmit?: boolean }
): Promise<void> {
  beginUrgentMutation();
  try {
    const now = new Date().toISOString();
    const cache = readLocalCache();
    const auto = cache.autoSellOrders.find((a) => a.id === orderId);
    const ord = cache.orders.find((o) => o.id === orderId);
    const sellerPhone = sellerPhoneHint || auto?.sellerPhone || ord?.sellerPhone || '';
    const sellerEntry = sellerPhone ? findUserEntryByPhone(cache.users, sellerPhone) : null;
    const balKey = sellerPhone ? sanitizePhoneKey(sellerPhone) : '';
    const altKeys =
      balKey && sellerEntry?.key && sellerEntry.key !== balKey
        ? [balKey, sellerEntry.key]
        : balKey
        ? [balKey]
        : [];

    const autoColPatch =
      auto?.sourceCollection === 'orders'
        ? Promise.resolve(null)
        : mongoPatch(`${auto?.sourceCollection === 'autoSellOrders' ? 'autoSellOrders' : 'auto_sell_orders'}/${orderId}`, {
            status: 'Success',
            completedAt: now,
            paidAt: auto?.paidAt || now,
            updatedAt: now,
          });
    const ordColPatch =
      ord || auto?.sourceCollection === 'orders'
        ? mongoPatch(`orders/${orderId}`, {
            status: 'completed',
            active: false,
            completedAt: now,
          })
        : Promise.resolve(null);

    const [, , ...rawMaps] = await Promise.all([
      autoColPatch,
      ordColPatch,
      ...altKeys.map((k) =>
        mongoGet<Record<string, BalanceRecord>>(`balance_records/${k}`, {
          timeoutMs: DB_PREFETCH_TIMEOUT_MS,
        }).catch(() => null)
      ),
    ]);

    if (auto) {
      auto.status = 'Success';
      auto.completedAt = now;
      auto.paidAt = auto.paidAt || now;
      auto.updatedAt = now;
    }
    if (ord) {
      ord.status = 'completed';
      ord.active = false;
      ord.completedAt = now;
    }

    if (sellerPhone) {
      const mergedById = new Map<string, BalanceRecord>();
      for (const r of cache.balanceRecords[balKey] || []) mergedById.set(r.id, r);
      for (const rawBal of rawMaps) {
        if (!rawBal) continue;
        for (const r of mapCollection(rawBal)) mergedById.set(r.id, r);
      }

      const patchPromises: Promise<unknown>[] = [];
      const updatedRecs: BalanceRecord[] = [];
      const patchedIds = new Set<string>();
      for (const rec of mergedById.values()) {
        if (
          rec.orderId === orderId ||
          (rec.type === 'auto_sell_deduct' &&
            rec.status !== 'Success' &&
            rec.createdAt === (auto?.createdAt || ord?.createdAt))
        ) {
          const nextRec: BalanceRecord = {
            ...rec,
            status: 'Success',
            title: 'Auto Selling · Success',
            updatedAt: now,
          };
          updatedRecs.push(nextRec);
          patchedIds.add(rec.id);
          for (const k of altKeys) {
            patchPromises.push(
              mongoPatch(`balance_records/${k}/${rec.id}`, {
                status: 'Success',
                title: 'Auto Selling · Success',
                updatedAt: now,
              }).catch(() => null)
            );
          }
          patchPromises.push(
            mongoPatch(`transactions/${rec.id}`, {
              status: 'Success',
              title: 'Auto Selling · Success',
              updatedAt: now,
            }).catch(() => null)
          );
        } else {
          updatedRecs.push(rec);
        }
      }

      const sorted = updatedRecs.sort(
        (a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt)
      );
      for (const k of altKeys) {
        cache.balanceRecords[k] = sorted;
      }
      if (patchedIds.size > 0 && Array.isArray(cache.transactions)) {
        cache.transactions = cache.transactions.map((t) =>
          patchedIds.has(t.id)
            ? { ...t, status: 'Success', title: 'Auto Selling · Success', updatedAt: now }
            : t
        );
      }

      // Schedule 40 to 60 minute cooldown before next auto-selling cycle can trigger
      if (sellerEntry) {
        const { key: sKey, user: seller } = sellerEntry;
        const cooldownUntil = Date.now() + randomBetweenMinutesMs(40, 60);
        const nextTriggerAt = seller.autoSellEnabled ? cooldownUntil : undefined;

        patchPromises.push(
          mongoPatch(`users/${sKey}`, {
            autoSellCooldownUntil: cooldownUntil,
            autoSellNextTriggerAt: nextTriggerAt ?? null,
          }).catch(() => null)
        );

        cache.users[sKey] = {
          ...seller,
          autoSellCooldownUntil: cooldownUntil,
          autoSellNextTriggerAt: nextTriggerAt,
        };
      }

      if (patchPromises.length > 0) {
        await Promise.all(patchPromises);
      }
    }

    if (!options?.deferEmit) {
      writeLocalCache(cache);
      emitAllFromCache(
        cache,
        new Set<CacheSliceName>([
          'autoSellOrders',
          'orders',
          'balanceRecords',
          'transactions',
          'users',
        ])
      );
    }
  } finally {
    endUrgentMutation();
  }
}

export async function adminMarkAutoSellSuccess(orderId: string): Promise<void> {
  const remoteAuto = await mongoGet<AutoSellOrder>(`auto_sell_orders/${orderId}`, {
    timeoutMs: DB_PREFETCH_TIMEOUT_MS,
  }).catch(() => null);
  const cache = readLocalCache();
  const existing = cache.autoSellOrders.find((a) => a.id === orderId);
  const sellerPhone = remoteAuto?.sellerPhone || existing?.sellerPhone;

  if (!remoteAuto && !existing) {
    throw new Error('Auto-sell order not found.');
  }

  await applyAutoSellSuccessState(orderId, sellerPhone);
}

export async function confirmIncomingCollectionPaid(
  orderId: string,
  sellerPhone: string
): Promise<void> {
  const cache = readLocalCache();
  const order = cache.orders.find((o) => o.id === orderId);
  if (
    order &&
    order.sellerPhone &&
    sanitizePhoneKey(order.sellerPhone) !== sanitizePhoneKey(sellerPhone)
  ) {
    throw new Error('Unauthorized collection confirmation.');
  }
  await applyAutoSellSuccessState(orderId, sellerPhone);
}

// ---- Silent Background Auto-Selling Scheduler (10-20m Delay, 10-20% Slice, 40-60m Cooldown) ----
const autoSellTickLocks = new Set<string>();

export async function processSilentAutoSellSchedule(phone: string): Promise<boolean> {
  const lockKey = sanitizePhoneKey(phone);
  if (!lockKey || autoSellTickLocks.has(lockKey)) return false;
  if (activeMutationsCount > 0) return false;
  autoSellTickLocks.add(lockKey);

  try {
    const cache = readLocalCache();
    if (cache.settings.maintenanceMode) return false;

    const localEntry = findUserEntryByPhone(cache.users, phone);
    if (!localEntry) return false;
    const cachedUser = localEntry.user;

    // Fast in-memory gate BEFORE making any network calls (eliminates periodic RTDB bloat)
    if (
      cachedUser.deleted ||
      cachedUser.blocked ||
      cachedUser.status === 'blocked' ||
      cachedUser.status === 'suspended' ||
      cachedUser.isOnline === false ||
      !cachedUser.autoSellEnabled
    ) {
      return false;
    }
    const cachedWallets = getUserPayoutWallets(cachedUser);
    if (!cachedWallets.some((w) => w.isOnline)) return false;
    if (!hasCompletedFirstDeposit(cachedUser, cache.deposits, cache.settings)) return false;

    const cachedBal = Number(cachedUser.balance || 0);
    if (cachedBal <= USER_START_SELLING_THRESHOLD_PKR || cachedBal * 0.2 < MIN_SELL_ORDER_PKR) {
      return false;
    }
    if (hasActiveSellerAutoSellOrder(cache.autoSellOrders, cachedUser.phone)) {
      return false;
    }

    const preNowMs = Date.now();
    const cachedTriggerAt = Number(cachedUser.autoSellNextTriggerAt || 0);
    const cachedCooldownUntil = Number(cachedUser.autoSellCooldownUntil || 0);
    if (cachedTriggerAt > 0 && preNowMs < cachedTriggerAt) return false;
    if (cachedCooldownUntil > 0 && preNowMs < cachedCooldownUntil) return false;

    // Only hit MongoDB when we actually need to assign a trigger timestamp OR fire a due auto-sell order
    const userKey = localEntry.key;
    const [remoteUser, remoteMaintMode, remoteMaintCycle] = await Promise.all([
      mongoGet<UserProfile>(`users/${userKey}`).catch(() => null),
      mongoGet<boolean>('app_settings/maintenanceMode').catch(() => null),
      mongoGet<string>('app_settings/maintenanceCycleId').catch(() => null),
    ]);

    const activeSettings: AppSettings = {
      ...cache.settings,
      ...(typeof remoteMaintMode === 'boolean' ? { maintenanceMode: remoteMaintMode } : {}),
      ...(typeof remoteMaintCycle === 'string' ? { maintenanceCycleId: remoteMaintCycle } : {}),
    };
    if (activeSettings.maintenanceMode) return false;

    const latest = remoteUser
      ? normalizeUserRecord(remoteUser, userKey)
      : cachedUser;

    if (!latest || latest.deleted || latest.blocked || latest.status === 'blocked' || latest.status === 'suspended') {
      return false;
    }

    const wallets = getUserPayoutWallets(latest);
    const onlineWallet = wallets.find((w) => w.isOnline);
    if (!onlineWallet || latest.isOnline === false || !latest.autoSellEnabled) {
      return false;
    }

    if (!hasCompletedFirstDeposit(latest, cache.deposits, activeSettings)) {
      return false;
    }

    const availableBal = Number(latest.balance || 0);
    // Strict Rule: User Auto Sell requires balance > 1,000 PKR and max 20% slice >= 500 PKR
    if (availableBal <= USER_START_SELLING_THRESHOLD_PKR || availableBal * 0.2 < MIN_SELL_ORDER_PKR) {
      return false;
    }

    const nowMs = Date.now();
    const triggerAt = Number(latest.autoSellNextTriggerAt || 0);
    const cooldownUntil = Number(latest.autoSellCooldownUntil || 0);

    // If online with autoSellEnabled and eligible balance, silently schedule 10-20m when no trigger timestamp exists
    if (!triggerAt) {
      const scheduledAt = Math.max(nowMs + randomBetweenMinutesMs(10, 20), cooldownUntil || 0);
      await mongoPatch(`users/${userKey}`, { autoSellNextTriggerAt: scheduledAt }).catch(
        () => null
      );
      cache.users[userKey] = { ...latest, autoSellNextTriggerAt: scheduledAt };
      writeLocalCache({ users: cache.users });
      emitAllFromCache(cache, new Set<CacheSliceName>(['users']));
      return false;
    }

    if (nowMs < triggerAt || (cooldownUntil > 0 && nowMs < cooldownUntil)) {
      return false;
    }

    // Confirm no live auto-sell already active before placing
    const remoteAutoSell = await mongoGet<Record<string, AutoSellOrder>>('auto_sell_orders').catch(
      () => null
    );
    const autoSellList = remoteAutoSell
      ? mapCollection(remoteAutoSell).map((a) => normalizeAutoSellRecord(a, 'auto_sell_orders'))
      : cache.autoSellOrders;

    if (hasActiveSellerAutoSellOrder(autoSellList, latest.phone)) {
      return false;
    }

    // Deduct random 10% to 20% of available PKR balance silently; never allow < 500 PKR order
    const sliceRatio = 0.1 + Math.random() * 0.1;
    const amt = Math.min(availableBal, Math.round(availableBal * sliceRatio));

    if (amt < MIN_SELL_ORDER_PKR || amt <= 0) return false;

    const nowIso = new Date().toISOString();
    const newBalance = Math.max(0, Math.round((availableBal - amt) * 100) / 100);
    const newSaleAmount = Math.round((Number(latest.saleAmount || 0) + amt) * 100) / 100;
    const rangeId = matchPkrRangeId(amt);
    const orderId = `autosell-${Date.now()}-${randomToken(4)}`;
    const orderNumber = generateUniqueOrderNumber(cache);
    const nextCycleCount = Number(latest.autoSellCycleCount || 0) + 1;
    const sellerFullName = (latest.fullName || latest.username || onlineWallet.accountTitle || '').trim();
    const sellerUser = (latest.username || latest.fullName || '').trim();
    const exactBankName = (onlineWallet.bankName || onlineWallet.walletType).trim();

    const autoOrder: AutoSellOrder = {
      id: orderId,
      orderNumber,
      sellerPhone: latest.phone,
      sellerUid: latest.uid,
      sellerName: sellerFullName,
      sellerUsername: sellerUser,
      amountPkr: amt,
      walletTag: onlineWallet.walletType,
      accountTitle: onlineWallet.accountTitle,
      accountNumber: onlineWallet.accountNumber,
      bankName: exactBankName,
      rangeId,
      status: 'live',
      createdAt: nowIso,
      deleted: false,
    };

    const tradeOrder: TradeOrder = {
      id: orderId,
      orderNumber,
      type: 'buy',
      currency: 'PKR',
      amount: amt,
      rangeId,
      walletTag: onlineWallet.walletType,
      accountTitle: onlineWallet.accountTitle,
      accountNumber: onlineWallet.accountNumber,
      bankName: exactBankName,
      sellerPhone: latest.phone,
      sellerUid: latest.uid,
      sellerName: sellerFullName,
      sellerUsername: sellerUser,
      isAutoSell: true,
      active: true,
      status: 'available',
      createdAt: nowIso,
      deleted: false,
    };

    await Promise.all([
      mongoPatch(`users/${userKey}`, {
        balance: newBalance,
        availableBalance: newBalance,
        saleAmount: newSaleAmount,
        autoSellNextTriggerAt: null,
        autoSellCycleCount: nextCycleCount,
      }),
      mongoPut(`auto_sell_orders/${orderId}`, autoOrder),
      mongoPut(`orders/${orderId}`, tradeOrder),
    ]);

    await appendBalanceRecord(latest.phone, {
      id: `rec-sell-${Date.now()}-${randomToken(2)}`,
      userPhone: latest.phone,
      userUid: latest.uid,
      type: 'auto_sell_deduct',
      title: 'Auto Selling',
      status: 'Processing',
      orderId,
      amount: -amt,
      orderAmount: amt,
      balanceAfter: newBalance,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    const updatedCache = readLocalCache();
    updatedCache.users[userKey] = {
      ...latest,
      balance: newBalance,
      availableBalance: newBalance,
      saleAmount: newSaleAmount,
      autoSellNextTriggerAt: undefined,
      autoSellCycleCount: nextCycleCount,
    };
    updatedCache.autoSellOrders.unshift(autoOrder);
    updatedCache.orders.unshift(tradeOrder);
    writeLocalCache(updatedCache);
    emitAllFromCache(updatedCache);
    return true;
  } finally {
    autoSellTickLocks.delete(lockKey);
  }
}

export async function adminAdjustUserSellSchedule(
  userOrPhone: UserProfile | string,
  options: { deltaSeconds?: number; setSecondsFromNow?: number }
): Promise<UserProfile> {
  const cache = readLocalCache();
  const identifier =
    typeof userOrPhone === 'string'
      ? userOrPhone
      : userOrPhone.rtdbKey || userOrPhone.phone;
  const entry = findUserEntryByPhone(cache.users, identifier);
  const userKey =
    entry?.key ||
    (typeof userOrPhone === 'string' ? sanitizePhoneKey(userOrPhone) : resolveUserRtdbKey(userOrPhone));

  const [remote, remoteMaintCycle, remoteMaintAt] = await Promise.all([
    mongoGet<UserProfile>(`users/${userKey}`).catch(() => null),
    mongoGet<string>('app_settings/maintenanceCycleId').catch(() => null),
    mongoGet<string>('app_settings/lastMaintenanceAt').catch(() => null),
  ]);
  const latest = remote
    ? normalizeUserRecord(remote, userKey)
    : entry?.user || (typeof userOrPhone === 'string' ? null : userOrPhone);
  const depList = cache.deposits;
  const activeSettings: AppSettings = {
    ...cache.settings,
    ...(typeof remoteMaintCycle === 'string' ? { maintenanceCycleId: remoteMaintCycle } : {}),
    ...(typeof remoteMaintAt === 'string' ? { lastMaintenanceAt: remoteMaintAt } : {}),
  };

  if (!latest) {
    throw new Error('User profile not found.');
  }

  const wallets = getUserPayoutWallets(latest);
  if (wallets.length === 0) {
    throw new Error('User must connect a payout wallet before scheduling selling.');
  }
  if (!hasCompletedFirstDeposit(latest, depList, activeSettings)) {
    throw new Error(
      activeSettings.maintenanceCycleId
        ? 'User must complete a verified first deposit (Success) after maintenance before scheduling selling.'
        : 'User must complete their first deposit (Success) before scheduling or triggering selling.'
    );
  }
  const availableBal = Number(latest.balance || 0);
  if (availableBal <= USER_START_SELLING_THRESHOLD_PKR) {
    throw new Error(
      `Cannot schedule selling: available balance (${availableBal.toLocaleString()} PKR) must be above ${USER_START_SELLING_THRESHOLD_PKR.toLocaleString()} PKR.`
    );
  }
  if (availableBal * 0.2 < MIN_SELL_ORDER_PKR) {
    throw new Error(
      `Cannot schedule auto sell: 10%–20% of balance (${availableBal.toLocaleString()} PKR) is below the ${MIN_SELL_ORDER_PKR} PKR minimum order.`
    );
  }

  const nowMs = Date.now();
  const currentTarget = Math.max(
    nowMs,
    Number(latest.autoSellNextTriggerAt || latest.autoSellCooldownUntil || nowMs)
  );

  let nextTriggerAt: number;
  if (typeof options.setSecondsFromNow === 'number') {
    nextTriggerAt = nowMs + Math.max(0, Math.round(options.setSecondsFromNow * 1000));
  } else {
    const deltaMs = Math.round((options.deltaSeconds || 0) * 1000);
    nextTriggerAt = Math.max(nowMs, currentTarget + deltaMs);
  }

  const existingCooldown = Number(latest.autoSellCooldownUntil || 0);
  const nextCooldown =
    existingCooldown > 0 && nextTriggerAt <= existingCooldown ? nextTriggerAt : existingCooldown || undefined;

  await mongoPatch(`users/${userKey}`, {
    autoSellEnabled: true,
    autoSellStartedAt: latest.autoSellStartedAt || new Date(nowMs).toISOString(),
    autoSellNextTriggerAt: nextTriggerAt,
    autoSellCooldownUntil: nextCooldown ?? null,
  });

  const updatedProfile: UserProfile = {
    ...latest,
    rtdbKey: userKey,
    autoSellEnabled: true,
    autoSellStartedAt: latest.autoSellStartedAt || new Date(nowMs).toISOString(),
    autoSellNextTriggerAt: nextTriggerAt,
    autoSellCooldownUntil: nextCooldown,
  };

  const nextCache = readLocalCache();
  nextCache.users[userKey] = updatedProfile;
  writeLocalCache({ users: nextCache.users });
  emitAllFromCache(nextCache, new Set<CacheSliceName>(['users']));
  return updatedProfile;
}

export async function adminTriggerManualSellNow(
  userOrPhone: UserProfile | string,
  options: { mode: 'auto_slice' | 'custom'; customAmountPkr?: number }
): Promise<{ updatedUser: UserProfile; order: AutoSellOrder }> {
  const identifier =
    typeof userOrPhone === 'string'
      ? userOrPhone
      : userOrPhone.rtdbKey || userOrPhone.phone;
  const cacheBefore = readLocalCache();
  const entry = findUserEntryByPhone(cacheBefore.users, identifier);
  const userKey =
    entry?.key ||
    (typeof userOrPhone === 'string' ? sanitizePhoneKey(userOrPhone) : resolveUserRtdbKey(userOrPhone));

  const lockKey = sanitizePhoneKey(entry?.user.phone || identifier);
  if (lockKey && autoSellTickLocks.has(lockKey)) {
    throw new Error('A selling operation is already in progress for this user.');
  }
  if (lockKey) autoSellTickLocks.add(lockKey);
  beginUrgentMutation();

  try {
    const [remote, remoteMaintCycle, remoteMaintAt] = await Promise.all([
      mongoGet<UserProfile>(`users/${userKey}`).catch(() => null),
      mongoGet<string>('app_settings/maintenanceCycleId').catch(() => null),
      mongoGet<string>('app_settings/lastMaintenanceAt').catch(() => null),
    ]);
    const latest = remote
      ? normalizeUserRecord(remote, userKey)
      : entry?.user || (typeof userOrPhone === 'string' ? null : userOrPhone);
    const depList = cacheBefore.deposits;
    const activeSettings: AppSettings = {
      ...cacheBefore.settings,
      ...(typeof remoteMaintCycle === 'string' ? { maintenanceCycleId: remoteMaintCycle } : {}),
      ...(typeof remoteMaintAt === 'string' ? { lastMaintenanceAt: remoteMaintAt } : {}),
    };

    if (!latest || latest.deleted) {
      throw new Error('User profile not found.');
    }

    const availableBal = Number(latest.balance || 0);
    if (options.mode !== 'custom' && !hasCompletedFirstDeposit(latest, depList, activeSettings)) {
      throw new Error(
        activeSettings.maintenanceCycleId
          ? 'Cannot trigger auto slice sell: user must complete a post-maintenance first deposit (Success).'
          : 'Cannot trigger auto slice sell: user has not completed their first deposit (Success).'
      );
    }

    if (options.mode === 'custom') {
      if (availableBal < ADMIN_MIN_CUSTOM_SELL_PKR) {
        throw new Error(
          `Cannot place withdrawal: available wallet balance (${availableBal.toLocaleString()} PKR) is below ${ADMIN_MIN_CUSTOM_SELL_PKR} PKR.`
        );
      }
    } else if (availableBal <= USER_START_SELLING_THRESHOLD_PKR) {
      throw new Error(
        `Cannot trigger 10%–20% slice: available wallet balance (${availableBal.toLocaleString()} PKR) must be above ${USER_START_SELLING_THRESHOLD_PKR.toLocaleString()} PKR.`
      );
    }

    const wallets = getUserPayoutWallets(latest);
    const chosenWallet =
      wallets.find((w) => w.isOnline && w.accountNumber?.trim()) ||
      wallets.find((w) => w.accountNumber?.trim()) ||
      latest.pkrWallet;
    const payoutWallet =
      chosenWallet && chosenWallet.accountNumber?.trim()
        ? chosenWallet
        : {
            walletType: chosenWallet?.walletType || ('EasyPaisa' as const),
            accountTitle:
              chosenWallet?.accountTitle ||
              latest.fullName ||
              latest.username ||
              latest.uid ||
              'Member Payout',
            accountNumber: latest.phone,
            bankName: chosenWallet?.bankName || chosenWallet?.walletType || 'EasyPaisa',
          };

    let amt = 0;
    if (options.mode === 'custom') {
      const requested = Math.round((Number(options.customAmountPkr) || 0) * 100) / 100;
      if (!Number.isFinite(requested) || requested < ADMIN_MIN_CUSTOM_SELL_PKR) {
        throw new Error(
          `Minimum admin custom withdrawal/sell amount is ${ADMIN_MIN_CUSTOM_SELL_PKR} PKR.`
        );
      }
      if (requested > availableBal) {
        throw new Error(
          `Custom amount (${requested.toLocaleString()} PKR) exceeds available balance (${availableBal.toLocaleString()} PKR).`
        );
      }
      amt = requested;
    } else {
      const sliceRatio = 0.1 + Math.random() * 0.1;
      const computed = Math.min(availableBal, Math.round(availableBal * sliceRatio));
      if (computed < MIN_SELL_ORDER_PKR) {
        throw new Error(
          `Calculated 10%–20% slice (${computed.toLocaleString()} PKR) is below the ${MIN_SELL_ORDER_PKR} PKR minimum auto-slice. Use Custom PKR Amount (>= ${ADMIN_MIN_CUSTOM_SELL_PKR} PKR) instead.`
        );
      }
      amt = computed;
    }

    if (amt < ADMIN_MIN_CUSTOM_SELL_PKR) {
      throw new Error(`Selling amount must be at least ${ADMIN_MIN_CUSTOM_SELL_PKR} PKR.`);
    }

    const nowIso = new Date().toISOString();
    const newBalance = Math.max(0, Math.round((availableBal - amt) * 100) / 100);
    const newSaleAmount = Math.round((Number(latest.saleAmount || 0) + amt) * 100) / 100;
    const rangeId = matchPkrRangeId(amt);
    const orderId = `autosell-${Date.now()}-${randomToken(4)}`;
    const orderNumber = generateUniqueOrderNumber(cacheBefore);
    const nextCycleCount = Number(latest.autoSellCycleCount || 0) + 1;
    const sellerFullName = (latest.fullName || latest.username || payoutWallet.accountTitle || '').trim();
    const sellerUser = (latest.username || latest.fullName || '').trim();
    const exactBankName = (payoutWallet.bankName || payoutWallet.walletType).trim();

    const autoOrder: AutoSellOrder = {
      id: orderId,
      orderNumber,
      sellerPhone: latest.phone,
      sellerUid: latest.uid,
      sellerName: sellerFullName,
      sellerUsername: sellerUser,
      amountPkr: amt,
      walletTag: payoutWallet.walletType,
      accountTitle: payoutWallet.accountTitle,
      accountNumber: payoutWallet.accountNumber,
      bankName: exactBankName,
      rangeId,
      status: 'live',
      createdAt: nowIso,
      deleted: false,
    };

    const tradeOrder: TradeOrder = {
      id: orderId,
      orderNumber,
      type: 'buy',
      currency: 'PKR',
      amount: amt,
      rangeId,
      walletTag: payoutWallet.walletType,
      accountTitle: payoutWallet.accountTitle,
      accountNumber: payoutWallet.accountNumber,
      bankName: exactBankName,
      sellerPhone: latest.phone,
      sellerUid: latest.uid,
      sellerName: sellerFullName,
      sellerUsername: sellerUser,
      isAutoSell: true,
      active: true,
      status: 'available',
      createdAt: nowIso,
      deleted: false,
    };

    await Promise.all([
      mongoPatch(`users/${userKey}`, {
        balance: newBalance,
        availableBalance: newBalance,
        saleAmount: newSaleAmount,
        autoSellNextTriggerAt: null,
        autoSellCooldownUntil: null,
        autoSellCycleCount: nextCycleCount,
      }),
      mongoPut(`auto_sell_orders/${orderId}`, autoOrder),
      mongoPut(`orders/${orderId}`, tradeOrder),
      appendBalanceRecord(
        latest.phone,
        {
          id: `rec-sell-${Date.now()}-${randomToken(2)}`,
          userPhone: latest.phone,
          userUid: latest.uid,
          type: 'auto_sell_deduct',
          title: 'Auto Selling',
          status: 'Processing',
          orderId,
          amount: -amt,
          orderAmount: amt,
          balanceAfter: newBalance,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        { skipCachePersist: true }
      ),
    ]);

    const updatedUser: UserProfile = {
      ...latest,
      rtdbKey: userKey,
      balance: newBalance,
      availableBalance: newBalance,
      saleAmount: newSaleAmount,
      autoSellNextTriggerAt: undefined,
      autoSellCooldownUntil: undefined,
      autoSellCycleCount: nextCycleCount,
    };

    const updatedCache = readLocalCache();
    updatedCache.users[userKey] = updatedUser;
    updatedCache.autoSellOrders.unshift(autoOrder);
    updatedCache.orders.unshift(tradeOrder);
    writeLocalCache(updatedCache);
    emitAllFromCache(
      updatedCache,
      new Set<CacheSliceName>(['users', 'autoSellOrders', 'orders', 'balanceRecords', 'transactions'])
    );
    return { updatedUser, order: autoOrder };
  } finally {
    if (lockKey) autoSellTickLocks.delete(lockKey);
    endUrgentMutation();
  }
}

// ---- PKR-Only Sell & Auto-Selling Balance Deduction ----
export async function saveUserPkrWallet(
  phone: string,
  wallet: PkrWalletInfo
): Promise<UserProfile> {
  return addUserPayoutWallet(phone, wallet);
}

export async function startAutoSellingPkr(
  user: UserProfile,
  amountPkr: number,
  minSellThreshold = MIN_SELL_ORDER_PKR
): Promise<{ updatedUser: UserProfile; order: AutoSellOrder }> {
  beginUrgentMutation();
  try {
    const cache = readLocalCache();
    const entry = findUserEntryByPhone(cache.users, user.phone);
    const key = entry?.key || resolveUserRtdbKey(user);
    const [remoteUser, remoteMaintCycle, remoteMaintAt] = await Promise.all([
      mongoGet<UserProfile>(`users/${key}`).catch(() => null),
      mongoGet<string>('app_settings/maintenanceCycleId').catch(() => null),
      mongoGet<string>('app_settings/lastMaintenanceAt').catch(() => null),
    ]);
    const latest = remoteUser ? normalizeUserRecord(remoteUser, key) : entry?.user || user;
    const depList = cache.deposits;
    const activeSettings: AppSettings = {
      ...cache.settings,
      ...(typeof remoteMaintCycle === 'string' ? { maintenanceCycleId: remoteMaintCycle } : {}),
      ...(typeof remoteMaintAt === 'string' ? { lastMaintenanceAt: remoteMaintAt } : {}),
    };

    if (latest.blocked || latest.status === 'blocked') {
      throw new Error('Account is restricted.');
    }
    if (!hasCompletedFirstDeposit(latest, depList, activeSettings)) {
      throw new Error(
        activeSettings.maintenanceCycleId
          ? 'Complete your first verified deposit (Success) after maintenance before you can start selling.'
          : 'Complete your first deposit (Success) before you can start selling.'
      );
    }
    const wallets = getUserPayoutWallets(latest);
    const activeWallet = wallets.find((w) => w.isOnline) || wallets[0] || latest.pkrWallet;
    if (!activeWallet || !activeWallet.accountNumber) {
      throw new Error('Connect your PKR wallet first before starting Auto selling.');
    }
    const availableBal = Number(latest.balance || 0);
    if (availableBal <= USER_START_SELLING_THRESHOLD_PKR) {
      throw new Error(
        `Available wallet balance must be above ${USER_START_SELLING_THRESHOLD_PKR.toLocaleString()} PKR for selling.`
      );
    }
    const effectiveMinSell = Math.max(MIN_SELL_ORDER_PKR, Number(minSellThreshold) || MIN_SELL_ORDER_PKR);
    const amt = Math.round(Number(amountPkr) * 100) / 100;
    if (!amt || amt < effectiveMinSell) {
      throw new Error(`Minimum sell order amount is ${effectiveMinSell} PKR.`);
    }
    if (availableBal < amt) {
      throw new Error('Insufficient Available Wallet Balance.');
    }

    const now = new Date().toISOString();
    const newBalance = Math.round((Number(latest.balance || 0) - amt) * 100) / 100;
    const newSaleAmount = Math.round((Number(latest.saleAmount || 0) + amt) * 100) / 100;
    const rangeId = matchPkrRangeId(amt);
    const orderId = `autosell-${Date.now()}-${randomToken(4)}`;
    const orderNumber = generateUniqueOrderNumber(cache);
    const sellerFullName = (latest.fullName || latest.username || activeWallet.accountTitle || '').trim();
    const sellerUser = (latest.username || latest.fullName || '').trim();
    const exactBankName = (activeWallet.bankName || activeWallet.walletType).trim();

    const autoOrder: AutoSellOrder = {
      id: orderId,
      orderNumber,
      sellerPhone: latest.phone,
      sellerUid: latest.uid,
      sellerName: sellerFullName,
      sellerUsername: sellerUser,
      amountPkr: amt,
      walletTag: activeWallet.walletType,
      accountTitle: activeWallet.accountTitle,
      accountNumber: activeWallet.accountNumber,
      bankName: exactBankName,
      rangeId,
      status: 'live',
      createdAt: now,
      deleted: false,
    };

    const tradeOrder: TradeOrder = {
      id: orderId,
      orderNumber,
      type: 'buy',
      currency: 'PKR',
      amount: amt,
      rangeId,
      walletTag: activeWallet.walletType,
      accountTitle: activeWallet.accountTitle,
      accountNumber: activeWallet.accountNumber,
      bankName: exactBankName,
      sellerPhone: latest.phone,
      sellerUid: latest.uid,
      sellerName: sellerFullName,
      sellerUsername: sellerUser,
      isAutoSell: true,
      active: true,
      status: 'available',
      createdAt: now,
      deleted: false,
    };

    await Promise.all([
      mongoPatch(`users/${key}`, {
        balance: newBalance,
        availableBalance: newBalance,
        saleAmount: newSaleAmount,
      }),
      mongoPut(`auto_sell_orders/${orderId}`, autoOrder),
      mongoPut(`orders/${orderId}`, tradeOrder),
      appendBalanceRecord(
        latest.phone,
        {
          id: `rec-sell-${Date.now()}`,
          userPhone: latest.phone,
          type: 'auto_sell_deduct',
          title: 'Auto Selling',
          status: 'Processing',
          orderId,
          amount: -amt,
          orderAmount: amt,
          createdAt: now,
        },
        { skipCachePersist: true }
      ),
    ]);

    const updatedUser: UserProfile = {
      ...latest,
      balance: newBalance,
      availableBalance: newBalance,
      saleAmount: newSaleAmount,
    };

    const nextCache = readLocalCache();
    nextCache.users[key] = updatedUser;
    nextCache.autoSellOrders.unshift(autoOrder);
    nextCache.orders.unshift(tradeOrder);
    writeLocalCache(nextCache);
    emitAllFromCache(
      nextCache,
      new Set<CacheSliceName>(['users', 'autoSellOrders', 'orders', 'balanceRecords', 'transactions'])
    );

    return { updatedUser, order: autoOrder };
  } finally {
    endUrgentMutation();
  }
}

export async function cancelAutoSellOrder(
  orderId: string,
  userPhone: string,
  isAdmin = false
): Promise<void> {
  beginUrgentMutation();
  try {
    const cache = readLocalCache();
    const auto = cache.autoSellOrders.find((a) => a.id === orderId);
    if (!auto) throw new Error('Selling order not found.');
    if (!isAdmin && sanitizePhoneKey(auto.sellerPhone) !== sanitizePhoneKey(userPhone)) {
      throw new Error('Unauthorized.');
    }
    if (auto.status !== 'live' && auto.status !== 'Pending' && auto.status !== 'pending') {
      throw new Error('Only unclaimed pending selling orders can be cancelled.');
    }

    const sellerEntry = findUserEntryByPhone(cache.users, auto.sellerPhone);
    const sellerKey = sellerEntry?.key || sanitizePhoneKey(auto.sellerPhone);
    const remoteSeller = await mongoGet<UserProfile>(`users/${sellerKey}`).catch(() => null);
    const seller = remoteSeller ? normalizeUserRecord(remoteSeller, sellerKey) : sellerEntry?.user;
    const now = new Date().toISOString();

    const writes: Promise<unknown>[] = [
      mongoPatch(`auto_sell_orders/${orderId}`, { status: 'cancelled', updatedAt: now }),
      mongoPatch(`orders/${orderId}`, { status: 'cancelled', active: false }),
    ];

    if (seller) {
      const refundedBal = Math.round((Number(seller.balance || 0) + auto.amountPkr) * 100) / 100;
      const reducedSale = Math.max(0, Math.round((Number(seller.saleAmount || 0) - auto.amountPkr) * 100) / 100);
      writes.push(
        mongoPatch(`users/${sellerKey}`, {
          balance: refundedBal,
          availableBalance: refundedBal,
          saleAmount: reducedSale,
        }),
        appendBalanceRecord(
          seller.phone,
          {
            id: `rec-sell-refund-${Date.now()}`,
            userPhone: seller.phone,
            userUid: seller.uid,
            type: 'auto_sell_refund',
            title: 'Auto Sell Cancelled (Refund)',
            status: 'Cancelled',
            orderId,
            amount: auto.amountPkr,
            orderAmount: auto.amountPkr,
            balanceAfter: refundedBal,
            createdAt: now,
            updatedAt: now,
          },
          { skipCachePersist: true }
        )
      );
      cache.users[sellerKey] = {
        ...seller,
        balance: refundedBal,
        availableBalance: refundedBal,
        saleAmount: reducedSale,
      };
    }

    await Promise.all(writes);

    auto.status = 'cancelled';
    const ord = cache.orders.find((o) => o.id === orderId);
    if (ord) {
      ord.status = 'cancelled';
      ord.active = false;
    }

    writeLocalCache(cache);
    emitAllFromCache(
      cache,
      new Set<CacheSliceName>(['autoSellOrders', 'orders', 'users', 'balanceRecords', 'transactions'])
    );
  } finally {
    endUrgentMutation();
  }
}

// ---- Online / Offline Status Toggle ----
export async function updateUserOnlineStatus(
  phone: string,
  isOnline: boolean
): Promise<void> {
  beginUrgentMutation();
  try {
    const cache = readLocalCache();
    const entry = findUserEntryByPhone(cache.users, phone);
    const key = entry?.key || sanitizePhoneKey(phone);
    const cachedUser = entry?.user;
    if (!cachedUser) {
      await mongoPatch(`users/${key}`, { isOnline });
      return;
    }

    const [remoteUser, remoteMaintCycle, remoteMaintAt] = await Promise.all([
      mongoGet<UserProfile>(`users/${key}`).catch(() => null),
      mongoGet<string>('app_settings/maintenanceCycleId').catch(() => null),
      mongoGet<string>('app_settings/lastMaintenanceAt').catch(() => null),
    ]);
    const user = remoteUser ? normalizeUserRecord(remoteUser, key) : cachedUser;
    const depList = cache.deposits;
    const activeSettings: AppSettings = {
      ...cache.settings,
      ...(typeof remoteMaintCycle === 'string' ? { maintenanceCycleId: remoteMaintCycle } : {}),
      ...(typeof remoteMaintAt === 'string' ? { lastMaintenanceAt: remoteMaintAt } : {}),
    };

    const wallets = getUserPayoutWallets(user);
    const hasConnectedWallet = wallets.some((w) => w.accountNumber?.trim().length > 0);
    const hasFirstDep = hasCompletedFirstDeposit(user, depList, activeSettings);
    const availableBal = Number(user.balance || 0);
    const canStartCollection =
      hasConnectedWallet && hasFirstDep && availableBal > USER_START_SELLING_THRESHOLD_PKR;
    const nowMs = Date.now();
    const nowIso = new Date().toISOString();

    let nextWallets = wallets;
    if (wallets.length > 0) {
      if (isOnline && canStartCollection && !wallets.some((w) => w.isOnline)) {
        let activatedOne = false;
        nextWallets = wallets.map((w) => {
          if (!activatedOne && w.accountNumber?.trim()) {
            activatedOne = true;
            return { ...w, isOnline: true };
          }
          return w;
        });
      } else if (!isOnline || !canStartCollection) {
        nextWallets = wallets.map((w) => ({ ...w, isOnline: false }));
      }
    }

    const enableAutoSell = isOnline && canStartCollection;
    const nextTriggerAt = enableAutoSell
      ? computeNextSilentTriggerAt(user, cache.autoSellOrders, nowMs, depList, activeSettings)
      : undefined;

    await mongoPatch(`users/${key}`, {
      isOnline: isOnline && (canStartCollection || !hasConnectedWallet),
      wallets: nextWallets,
      pkrWallet: nextWallets.find((w) => w.isOnline) || nextWallets[0] || null,
      autoSellEnabled: enableAutoSell,
      autoSellStartedAt: enableAutoSell ? user.autoSellStartedAt || nowIso : user.autoSellStartedAt || null,
      autoSellNextTriggerAt: nextTriggerAt ?? null,
    });

    cache.users[key] = {
      ...user,
      isOnline: isOnline && (canStartCollection || !hasConnectedWallet),
      wallets: nextWallets,
      pkrWallet: nextWallets.find((w) => w.isOnline) || nextWallets[0] || null,
      autoSellEnabled: enableAutoSell,
      autoSellStartedAt: enableAutoSell ? user.autoSellStartedAt || nowIso : user.autoSellStartedAt,
      autoSellNextTriggerAt: nextTriggerAt,
    };
    writeLocalCache({ users: cache.users });
    emitAllFromCache(cache, new Set<CacheSliceName>(['users']));
  } finally {
    endUrgentMutation();
  }
}

// ---- Admin Deposit Approval (Credits Principal to Purchase + Tiered % Bonus + 3-Level Commissions to Today's Income) ----
export async function approveDepositRequest(depositId: string): Promise<void> {
  beginUrgentMutation();
  try {
    const cache = readLocalCache();
    // Targeted single-doc read of this deposit + rate/cycle fields
    const [remoteDep, remoteUsdtRate, remoteMaintCycle] = await Promise.all([
      mongoGet<DepositRequest>(`deposits/${depositId}`, {
        timeoutMs: DB_PREFETCH_TIMEOUT_MS,
      }).catch(() => null),
      mongoGet<number>('app_settings/usdtRate', {
        timeoutMs: DB_PREFETCH_TIMEOUT_MS,
      }).catch(() => null),
      mongoGet<string>('app_settings/maintenanceCycleId', {
        timeoutMs: DB_PREFETCH_TIMEOUT_MS,
      }).catch(() => null),
    ]);

    const settings: AppSettings = {
      ...cache.settings,
      ...(typeof remoteUsdtRate === 'number' && remoteUsdtRate > 0 && remoteUsdtRate !== 282
        ? { usdtRate: remoteUsdtRate }
        : {}),
      ...(typeof remoteMaintCycle === 'string'
        ? { maintenanceCycleId: remoteMaintCycle }
        : {}),
    };

    const cachedDep = cache.deposits.find((d) => d.id === depositId);
    const dep = (remoteDep ? normalizeDepositRecord(remoteDep) : null) || cachedDep;
    if (!dep) throw new Error('Deposit request not found.');
    if (dep.status === 'approved') throw new Error('Already approved.');
    if (dep.status === 'cancelled') throw new Error('This order was cancelled.');

    // Resolve buyer key from cache first or targeted RTDB read (fallback to full /users only on cache miss)
    let usersMap = cache.users;
    let buyerEntry = findUserEntryByPhone(usersMap, dep.userPhone);
    if (!buyerEntry && dep.userUid) {
      const uidUpper = dep.userUid.trim().toUpperCase();
      for (const [k, u] of Object.entries(usersMap)) {
        if (u && (u.uid || u.userId || '').trim().toUpperCase() === uidUpper) {
          buyerEntry = { key: k, user: normalizeUserRecord(u, k) };
          break;
        }
      }
    }
    if (!buyerEntry) {
      const candidateKey = sanitizePhoneKey(dep.userPhone);
      const directBuyer = candidateKey
        ? await mongoGet<UserProfile>(`users/${candidateKey}`).catch(() => null)
        : null;
      if (directBuyer) {
        const normalizedBuyer = normalizeUserRecord(directBuyer, candidateKey);
        usersMap[candidateKey] = normalizedBuyer;
        buyerEntry = { key: candidateKey, user: normalizedBuyer };
      } else {
        const rawUsers = await mongoGet<Record<string, UserProfile>>('users').catch(() => null);
        if (rawUsers) {
          usersMap = normalizeUsersMap(rawUsers);
          cache.users = usersMap;
          buyerEntry = findUserEntryByPhone(usersMap, dep.userPhone);
          if (!buyerEntry && dep.userUid) {
            const uidUpper = dep.userUid.trim().toUpperCase();
            for (const [k, u] of Object.entries(usersMap)) {
              if (u && (u.uid || u.userId || '').trim().toUpperCase() === uidUpper) {
                buyerEntry = { key: k, user: normalizeUserRecord(u, k) };
                break;
              }
            }
          }
        }
      }
    }
    if (!buyerEntry) throw new Error('Buyer profile not found.');

    const buyerKey = buyerEntry.key;
    const bKey = sanitizePhoneKey(buyerEntry.user.phone || dep.userPhone);
    const recId = `rec-dep-${depositId}`;

    // Pre-resolve L1, L2, L3 upline keys before parallel fetch
    const findUplineMatch = (
      invitedByCode?: string
    ): { key: string; user: UserProfile } | undefined => {
      if (!invitedByCode) return undefined;
      const target = invitedByCode.trim().toUpperCase();
      for (const [k, u] of Object.entries(usersMap)) {
        if (!u || u.deleted) continue;
        if (
          u.myInviteCode?.toUpperCase() === target ||
          u.uid?.toUpperCase() === target ||
          sanitizePhoneKey(u.phone) === sanitizePhoneKey(target)
        ) {
          return { key: k, user: normalizeUserRecord(u, k) };
        }
      }
      return undefined;
    };

    const cachedBuyer = buyerEntry.user;
    const levelRates: Array<{ level: 1 | 2 | 3; pct: number }> = [
      { level: 1, pct: Number(settings.referralL1Percent ?? 3) },
      { level: 2, pct: Number(settings.referralL2Percent ?? 2) },
      { level: 3, pct: Number(settings.referralL3Percent ?? 1) },
    ];

    const uplineChain: Array<{ level: 1 | 2 | 3; pct: number; key: string; user: UserProfile }> = [];
    let cursorForChain: UserProfile | undefined = cachedBuyer;
    for (const lr of levelRates) {
      const m = findUplineMatch(cursorForChain?.invitedBy);
      if (!m || m.user.phone === cachedBuyer.phone) break;
      uplineChain.push({ level: lr.level, pct: lr.pct, key: m.key, user: m.user });
      cursorForChain = m.user;
    }

    const cachedLinkedOrder =
      dep.orderId || dep.id.startsWith('dep-ord-')
        ? cache.orders.find(
            (o) =>
              (dep.orderId && o.id === dep.orderId) ||
              o.depositId === depositId ||
              o.paymentTxId === dep.tid ||
              dep.id.includes(o.id)
          )
        : undefined;
    const targetOrderId = cachedLinkedOrder?.id || dep.orderId;

    // Parallel targeted fetch: fresh buyer, fresh L1-L3 uplines, existing deposit rec, milestone recs, linked order
    const fastPrefetch = {
      timeoutMs: DB_PREFETCH_TIMEOUT_MS,
    };
    const [freshBuyerRaw, existingRec, remoteLinkedOrd, remoteLinkedAuto, ...uplineAndMilestoneRaw] =
      await Promise.all([
        mongoGet<UserProfile>(`users/${buyerKey}`, fastPrefetch).catch(() => null),
        mongoGet<BalanceRecord>(`balance_records/${bKey}/${recId}`, fastPrefetch).catch(() => null),
        targetOrderId && !cachedLinkedOrder
          ? mongoGet<TradeOrder>(`orders/${targetOrderId}`, fastPrefetch).catch(() => null)
          : Promise.resolve(cachedLinkedOrder || null),
        targetOrderId
          ? mongoGet<AutoSellOrder>(`auto_sell_orders/${targetOrderId}`, fastPrefetch).catch(() => null)
          : Promise.resolve(null),
        ...uplineChain.map((u) => mongoGet<UserProfile>(`users/${u.key}`, fastPrefetch).catch(() => null)),
        ...uplineChain.map((u) => {
          const uBalKey = sanitizePhoneKey(u.user.phone);
          const milestoneRecId = `rec-milestone-${bKey}-l${u.level}`;
          return mongoGet<BalanceRecord>(
            `balance_records/${uBalKey}/${milestoneRecId}`,
            fastPrefetch
          ).catch(() => null);
        }),
      ]);

    const buyer = freshBuyerRaw ? normalizeUserRecord(freshBuyerRaw, buyerKey) : cachedBuyer;
    const now = new Date().toISOString();
    const today = getTodayDateKey();
    const principal = Math.max(0, Number(dep.amountPkr || 0));
    const baseReward = calculateBuyReward(principal);
    const ratePercent = Number(dep.rewardPercent ?? baseReward.ratePercent);
    const baseRewardPkr = Number(dep.baseRewardPkr ?? baseReward.rewardPkr);
    const usdtRate = Number(settings.usdtRate || FIXED_USDT_RATE_PKR);
    const inferredExtraUsdt =
      dep.mode === 'USDT (BEP-20)' && Number(dep.amountUsdt || 0) >= 100 ? 4 : 0;
    const extraBonusUsdt = Number(dep.extraBonusUsdt ?? inferredExtraUsdt);
    const extraBonusPkr = Number(
      dep.extraBonusPkr ?? Math.round(extraBonusUsdt * usdtRate * 100) / 100
    );
    const totalRewardPkr = Math.round((baseRewardPkr + extraBonusPkr) * 100) / 100;
    const totalCreditPkr = Math.round((principal + totalRewardPkr) * 100) / 100;

    const prevIncomeToday = buyer.todaysIncomeDate === today ? Number(buyer.todaysIncome || 0) : 0;
    const newBuyerBalance =
      Math.round((Number(buyer.balance || 0) + totalCreditPkr) * 100) / 100;
    const newPurchase =
      Math.round((Number(buyer.purchaseAmount || 0) + principal) * 100) / 100;
    const newCollection =
      Math.round((Number(buyer.collectionAmount || 0) + principal) * 100) / 100;
    const newBuyBonusTotal =
      Math.round((Number(buyer.buyBonusTotal || 0) + totalRewardPkr) * 100) / 100;
    const newTodaysIncome = Math.round((prevIncomeToday + totalRewardPkr) * 100) / 100;
    const newBuyCount = Number(buyer.buyCount || 0) + 1;
    const joinedMs = toTimestampMs(buyer.createdAt);
    const qualifyDeadlineMs = joinedMs > 0 ? joinedMs + REFERRAL_QUALIFY_WINDOW_MS : 0;
    const completedWithin3Days = qualifyDeadlineMs === 0 || Date.now() <= qualifyDeadlineMs;
    const qualifiesNowValid =
      newBuyCount >= REFERRAL_TARGET_ORDERS && completedWithin3Days;
    const markQualifiedValid = Boolean(buyer.qualifiedValid) || qualifiesNowValid;
    const shouldAwardMilestonesNow = markQualifiedValid && !buyer.milestonesAwarded;

    // Prepare L1-L3 commission & milestone writes cleanly
    const freshUplinesRaw = uplineAndMilestoneRaw.slice(0, uplineChain.length) as Array<
      UserProfile | null
    >;
    const existingMilestones = uplineAndMilestoneRaw.slice(uplineChain.length) as Array<
      BalanceRecord | null
    >;

    const uplineWrites: Promise<unknown>[] = [];
    const updatedUplineProfiles: Array<{ key: string; user: UserProfile; recs: BalanceRecord[] }> = [];
    let anyMilestoneCredited = false;
    const baseTs = Date.now();

    for (let i = 0; i < uplineChain.length; i++) {
      const link = uplineChain[i];
      const freshU = freshUplinesRaw[i];
      const upline = freshU ? normalizeUserRecord(freshU, link.key) : link.user;
      if (upline.blocked || upline.status === 'blocked') continue;

      const comm = link.pct > 0 ? Math.round(principal * (link.pct / 100) * 100) / 100 : 0;
      const milestoneRecId = `rec-milestone-${bKey}-l${link.level}`;
      const milestoneAmt =
        shouldAwardMilestonesNow && !existingMilestones[i]
          ? REFERRAL_MILESTONE_PKR[link.level]
          : 0;
      const totalUplineCredit = Math.round((comm + milestoneAmt) * 100) / 100;
      if (totalUplineCredit <= 0) continue;

      const uPrevToday = upline.todaysIncomeDate === today ? Number(upline.todaysIncome || 0) : 0;
      const updatedUplineBal =
        Math.round((Number(upline.balance || 0) + totalUplineCredit) * 100) / 100;
      const updatedRefEarn =
        Math.round((Number(upline.referralEarnings || 0) + totalUplineCredit) * 100) / 100;
      const updatedToday = Math.round((uPrevToday + totalUplineCredit) * 100) / 100;

      uplineWrites.push(
        mongoPatch(`users/${link.key}`, {
          balance: updatedUplineBal,
          availableBalance: updatedUplineBal,
          referralEarnings: updatedRefEarn,
          todaysIncome: updatedToday,
          todaysIncomeDate: today,
        })
      );

      const createdRecs: BalanceRecord[] = [];
      if (comm > 0) {
        uplineWrites.push(
          appendBalanceRecord(
            upline.phone,
            {
              id: `rec-ref-l${link.level}-${baseTs}-${link.level}`,
              userPhone: upline.phone,
              userUid: upline.uid,
              type: 'referral_commission',
              title: `L${link.level} Commission (${link.pct}%) from ${buyer.uid}`,
              status: 'Success',
              amount: comm,
              level: link.level,
              fromUid: buyer.uid,
              fromPhone: buyer.phone,
              orderAmount: principal,
              ratePercent: link.pct,
              createdAt: now,
              updatedAt: now,
            },
            { skipCachePersist: true }
          ).then((r) => {
            createdRecs.push(r);
          })
        );
      }

      if (milestoneAmt > 0) {
        anyMilestoneCredited = true;
        uplineWrites.push(
          appendBalanceRecord(
            upline.phone,
            {
              id: milestoneRecId,
              userPhone: upline.phone,
              userUid: upline.uid,
              type: 'referral_milestone',
              title: `L${link.level} ${REFERRAL_TARGET_ORDERS}-Order 3-Day Milestone (${milestoneAmt.toLocaleString()} PKR) · ${buyer.uid}`,
              note: `Member ${buyer.uid} completed ${REFERRAL_TARGET_ORDERS} orders within 3 days`,
              status: 'Success',
              amount: milestoneAmt,
              level: link.level,
              fromUid: buyer.uid,
              fromPhone: buyer.phone,
              createdAt: now,
              updatedAt: now,
            },
            { skipCachePersist: true }
          ).then((r) => {
            createdRecs.push(r);
          })
        );
      }

      updatedUplineProfiles.push({
        key: link.key,
        user: {
          ...upline,
          balance: updatedUplineBal,
          availableBalance: updatedUplineBal,
          referralEarnings: updatedRefEarn,
          todaysIncome: updatedToday,
          todaysIncomeDate: today,
        },
        recs: createdRecs,
      });
    }

    const markMilestonesAwarded = anyMilestoneCredited || shouldAwardMilestonesNow;
    const buyerPatch: Record<string, unknown> = {
      balance: newBuyerBalance,
      availableBalance: newBuyerBalance,
      purchaseAmount: newPurchase,
      collectionAmount: newCollection,
      buyBonusTotal: newBuyBonusTotal,
      todaysIncome: newTodaysIncome,
      todaysIncomeDate: today,
      buyCount: newBuyCount,
      hasPostMaintenanceFirstDeposit: true,
      postMaintenanceDepositAt: now,
      ...(settings.maintenanceCycleId
        ? { lastMaintenanceCycleDeposit: settings.maintenanceCycleId }
        : {}),
      ...(qualifiesNowValid && !buyer.qualifiedValid
        ? { qualifiedValid: true, qualifiedValidAt: now }
        : {}),
      ...(markMilestonesAwarded
        ? {
            qualifiedValid: true,
            qualifiedValidAt: buyer.qualifiedValidAt || now,
            milestonesAwarded: true,
          }
        : {}),
    };

    const principalWritePromise = existingRec
      ? updateLinkedDepositHistoryStatus(
          buyer.phone,
          depositId,
          {
            status: 'Success',
            title: `${dep.mode} Buy Principal · Success`,
            note:
              extraBonusPkr > 0
                ? `Credited +${principal.toLocaleString()} PKR + ${baseRewardPkr.toFixed(
                    2
                  )} PKR + $${extraBonusUsdt} (${extraBonusPkr.toLocaleString()} PKR) Extra Bonus`
                : `Credited +${principal.toLocaleString()} PKR + ${baseRewardPkr.toFixed(
                    2
                  )} PKR Reward`,
            cancelReason: undefined,
            balanceAfter: newBuyerBalance,
            updatedAt: now,
          },
          { skipCachePersist: true }
        )
      : appendBalanceRecord(
          buyer.phone,
          {
            id: `rec-prin-${baseTs}`,
            userPhone: buyer.phone,
            userUid: buyer.uid,
            type: 'buy_principal',
            title: `${dep.mode} Buy Principal · Success`,
            status: 'Success',
            depositId,
            amount: principal,
            orderAmount: principal,
            balanceAfter: newBuyerBalance,
            createdAt: now,
            updatedAt: now,
          },
          { skipCachePersist: true }
        );

    const bonusWritePromise = appendBalanceRecord(
      buyer.phone,
      {
        id: `rec-bonus-${baseTs + 1}`,
        userPhone: buyer.phone,
        userUid: buyer.uid,
        type: 'buy_bonus',
        title:
          extraBonusPkr > 0
            ? `Buy Reward (${ratePercent.toFixed(2)}%) + $${extraBonusUsdt} Bonus`
            : `Buy Reward (${ratePercent.toFixed(2)}%)`,
        note:
          extraBonusPkr > 0
            ? `Base ${baseRewardPkr.toFixed(2)} PKR + $100+ Extra ${extraBonusPkr.toLocaleString()} PKR`
            : undefined,
        status: 'Success',
        depositId,
        amount: totalRewardPkr,
        extraBonusPkr,
        orderAmount: principal,
        ratePercent,
        createdAt: now,
        updatedAt: now,
      },
      { skipCachePersist: true }
    );

    const isAutoOrder = Boolean(
      cachedLinkedOrder?.isAutoSell || remoteLinkedOrd?.isAutoSell || remoteLinkedAuto
    );
    const linkedOrderWritePromise = targetOrderId
      ? isAutoOrder
        ? applyAutoSellSuccessState(
            targetOrderId,
            cachedLinkedOrder?.sellerPhone ||
              remoteLinkedOrd?.sellerPhone ||
              remoteLinkedAuto?.sellerPhone,
            { deferEmit: true }
          )
        : mongoPatch(`orders/${targetOrderId}`, {
            status: 'completed',
            active: false,
            completedAt: now,
          })
      : Promise.resolve(null);

    // Execute ALL MongoDB writes in a single parallel batch
    await Promise.all([
      mongoPatch(`users/${buyerKey}`, buyerPatch),
      mongoPatch(`deposits/${depositId}`, {
        status: 'approved',
        cancelReason: null,
        processedAt: now,
        rewardPkr: totalRewardPkr,
        baseRewardPkr,
        extraBonusUsdt,
        extraBonusPkr,
      }),
      principalWritePromise,
      bonusWritePromise,
      linkedOrderWritePromise,
      ...uplineWrites,
    ]);

    const nextCache = readLocalCache();
    nextCache.users[buyerKey] = {
      ...buyer,
      balance: newBuyerBalance,
      availableBalance: newBuyerBalance,
      purchaseAmount: newPurchase,
      collectionAmount: newCollection,
      buyBonusTotal: newBuyBonusTotal,
      todaysIncome: newTodaysIncome,
      todaysIncomeDate: today,
      buyCount: newBuyCount,
      hasPostMaintenanceFirstDeposit: true,
      postMaintenanceDepositAt: now,
      ...(settings.maintenanceCycleId
        ? { lastMaintenanceCycleDeposit: settings.maintenanceCycleId }
        : {}),
      ...(qualifiesNowValid && !buyer.qualifiedValid
        ? { qualifiedValid: true, qualifiedValidAt: now }
        : {}),
      ...(markMilestonesAwarded
        ? {
            qualifiedValid: true,
            qualifiedValidAt: buyer.qualifiedValidAt || now,
            milestonesAwarded: true,
          }
        : {}),
    };
    for (const up of updatedUplineProfiles) {
      nextCache.users[up.key] = up.user;
    }

    const updatedDepRecord: DepositRequest = {
      ...dep,
      status: 'approved',
      cancelReason: undefined,
      processedAt: now,
      rewardPkr: totalRewardPkr,
      baseRewardPkr,
      extraBonusUsdt,
      extraBonusPkr,
    };
    const depIdx = nextCache.deposits.findIndex((d) => d.id === depositId);
    if (depIdx >= 0) {
      nextCache.deposits[depIdx] = updatedDepRecord;
    } else {
      nextCache.deposits.unshift(updatedDepRecord);
    }
    if (targetOrderId) {
      const ordIdx = nextCache.orders.findIndex(
        (o) =>
          o.id === targetOrderId ||
          o.depositId === depositId ||
          (dep.tid && o.paymentTxId === dep.tid)
      );
      if (ordIdx >= 0 && !isAutoOrder) {
        nextCache.orders[ordIdx] = {
          ...nextCache.orders[ordIdx],
          status: 'completed',
          active: false,
          completedAt: now,
        };
      }
    }

    writeLocalCache(nextCache);
    emitAllFromCache(
      nextCache,
      new Set<CacheSliceName>([
        'users',
        'deposits',
        'orders',
        'autoSellOrders',
        'balanceRecords',
        'transactions',
      ])
    );
  } finally {
    endUrgentMutation();
  }
}

export async function adminCancelDepositWithReason(
  depositId: string,
  reason: string
): Promise<void> {
  beginUrgentMutation();
  try {
    const cleanReason = reason.trim() || 'Cancelled by Admin';
    const now = new Date().toISOString();
    const cache = readLocalCache();
    const remoteDep = await mongoGet<DepositRequest>(`deposits/${depositId}`, {
      timeoutMs: DB_PREFETCH_TIMEOUT_MS,
    }).catch(() => null);
    const dep =
      (remoteDep ? normalizeDepositRecord(remoteDep) : null) ||
      cache.deposits.find((d) => d.id === depositId);

    const writes: Promise<unknown>[] = [
      mongoPatch(`deposits/${depositId}`, {
        status: 'cancelled',
        cancelReason: cleanReason,
        processedAt: now,
      }),
    ];

    if (dep) {
      const linkedOrder = cache.orders.find(
        (o) => o.depositId === depositId || (dep.orderId && o.id === dep.orderId)
      );
      if (linkedOrder && (linkedOrder.status === 'claimed' || linkedOrder.status === 'paid')) {
        writes.push(
          mongoPatch(`orders/${linkedOrder.id}`, {
            status: 'available',
            claimedBy: null,
            claimedByUid: null,
            claimedAt: null,
            depositId: null,
          }).catch(() => null)
        );
        linkedOrder.status = 'available';
        linkedOrder.claimedBy = undefined;
        linkedOrder.claimedByUid = undefined;
        linkedOrder.claimedAt = undefined;
        linkedOrder.depositId = undefined;
        if (linkedOrder.isAutoSell) {
          writes.push(
            mongoPatch(`auto_sell_orders/${linkedOrder.id}`, {
              status: 'live',
              claimedBy: null,
              claimedByUid: null,
              updatedAt: now,
            }).catch(() => null)
          );
          const autoItem = cache.autoSellOrders.find((a) => a.id === linkedOrder.id);
          if (autoItem) {
            autoItem.status = 'live';
            autoItem.claimedBy = undefined;
            autoItem.claimedByUid = undefined;
            autoItem.updatedAt = now;
          }
        }
      }
      writes.push(
        updateLinkedDepositHistoryStatus(
          dep.userPhone,
          depositId,
          {
            status: 'Cancelled',
            cancelReason: cleanReason,
            note: `Reason: ${cleanReason}`,
            updatedAt: now,
          },
          { skipCachePersist: true }
        )
      );
    }

    await Promise.all(writes);

    const nextCache = readLocalCache();
    const dIdx = nextCache.deposits.findIndex((d) => d.id === depositId);
    if (dIdx >= 0) {
      nextCache.deposits[dIdx] = {
        ...nextCache.deposits[dIdx],
        status: 'cancelled',
        cancelReason: cleanReason,
        processedAt: now,
      };
    }
    writeLocalCache(nextCache);
    emitAllFromCache(
      nextCache,
      new Set<CacheSliceName>([
        'deposits',
        'orders',
        'autoSellOrders',
        'balanceRecords',
        'transactions',
      ])
    );
  } finally {
    endUrgentMutation();
  }
}

export async function adminSetDepositPending(depositId: string): Promise<void> {
  beginUrgentMutation();
  try {
    const now = new Date().toISOString();
    const cache = readLocalCache();
    const remoteDep = await mongoGet<DepositRequest>(`deposits/${depositId}`).catch(() => null);
    const dep = (remoteDep ? normalizeDepositRecord(remoteDep) : null) || cache.deposits.find((d) => d.id === depositId);
    if (!dep) throw new Error('Deposit request not found.');
    if (dep.status === 'approved') {
      throw new Error('Completed (Success) deposits cannot be reverted to Pending because funds were already credited.');
    }

    await Promise.all([
      mongoPatch(`deposits/${depositId}`, {
        status: 'pending',
        cancelReason: null,
        processedAt: null,
      }),
      updateLinkedDepositHistoryStatus(
        dep.userPhone,
        depositId,
        {
          status: 'Processing',
          cancelReason: undefined,
          note: 'Set to Pending by Admin',
          updatedAt: now,
        },
        { skipCachePersist: true }
      ),
    ]);

    const nextCache = readLocalCache();
    const dIdx = nextCache.deposits.findIndex((d) => d.id === depositId);
    if (dIdx >= 0) {
      nextCache.deposits[dIdx] = {
        ...nextCache.deposits[dIdx],
        status: 'pending',
        cancelReason: undefined,
        processedAt: undefined,
      };
    }
    writeLocalCache(nextCache);
    emitAllFromCache(
      nextCache,
      new Set<CacheSliceName>(['deposits', 'balanceRecords', 'transactions'])
    );
  } finally {
    endUrgentMutation();
  }
}

export async function rejectDepositRequest(
  depositId: string,
  reason = 'Cancelled by Admin'
): Promise<void> {
  await adminCancelDepositWithReason(depositId, reason);
}

export async function adminCancelAutoSellWithReason(
  orderId: string,
  reason: string
): Promise<void> {
  beginUrgentMutation();
  try {
    const cleanReason = reason.trim() || 'Cancelled by Admin';
    const now = new Date().toISOString();
    const cache = readLocalCache();
    const fastPrefetch = {
      timeoutMs: DB_PREFETCH_TIMEOUT_MS,
    };
    const [remoteAuto, remoteOrd] = await Promise.all([
      mongoGet<AutoSellOrder>(`auto_sell_orders/${orderId}`, fastPrefetch).catch(() => null),
      mongoGet<TradeOrder>(`orders/${orderId}`, fastPrefetch).catch(() => null),
    ]);
    const auto =
      (remoteAuto ? normalizeAutoSellRecord(remoteAuto, 'auto_sell_orders') : null) ||
      cache.autoSellOrders.find((a) => a.id === orderId) ||
      (remoteOrd
        ? normalizeAutoSellRecord(
            {
              id: remoteOrd.id,
              orderNumber: remoteOrd.orderNumber,
              sourceCollection: 'orders',
              sellerPhone: remoteOrd.sellerPhone || '',
              sellerUid: remoteOrd.sellerUid || '',
              amountPkr: Number(remoteOrd.amount || 0),
              walletTag: remoteOrd.walletTag || 'PKR Wallet',
              accountTitle: remoteOrd.accountTitle || '',
              accountNumber: remoteOrd.accountNumber || '',
              rangeId: remoteOrd.rangeId || matchPkrRangeId(remoteOrd.amount),
              status: (remoteOrd.status as unknown as AutoSellOrder['status']) || 'Pending',
              createdAt: remoteOrd.createdAt,
            },
            'orders'
          )
        : undefined);
    if (!auto) throw new Error('Selling order not found.');
    const autoStLower = String(auto.status || '').trim().toLowerCase();
    if (autoStLower === 'cancelled' || autoStLower === 'canceled' || autoStLower === 'rejected') {
      throw new Error('This selling order is already cancelled.');
    }

    const sellerEntry = findUserEntryByPhone(cache.users, auto.sellerPhone);
    const sellerKey = sellerEntry?.key || sanitizePhoneKey(auto.sellerPhone);
    const sBalKey = sanitizePhoneKey(auto.sellerPhone);

    const [remoteSeller, rawBal] = await Promise.all([
      mongoGet<UserProfile>(`users/${sellerKey}`, fastPrefetch).catch(() => null),
      mongoGet<Record<string, BalanceRecord>>(`balance_records/${sBalKey}`, fastPrefetch).catch(() => null),
    ]);
    const seller = remoteSeller ? normalizeUserRecord(remoteSeller, sellerKey) : sellerEntry?.user;

    const writes: Promise<unknown>[] = [];
    if (auto.sourceCollection !== 'orders') {
      writes.push(
        mongoPatch(
          `${auto.sourceCollection === 'autoSellOrders' ? 'autoSellOrders' : 'auto_sell_orders'}/${orderId}`,
          {
            status: 'cancelled',
            cancelReason: cleanReason,
            updatedAt: now,
          }
        )
      );
    }
    if (remoteOrd || auto.sourceCollection === 'orders' || cache.orders.some((o) => o.id === orderId)) {
      writes.push(
        mongoPatch(`orders/${orderId}`, {
          status: 'cancelled',
          active: false,
          cancelReason: cleanReason,
        }).catch(() => null)
      );
    }

    // Cancel any pending buyer deposit claimed on this auto-sell order
    const pendingBuyerDep = cache.deposits.find(
      (d) => !d.deleted && d.orderId === orderId && d.status === 'pending'
    );
    if (pendingBuyerDep) {
      writes.push(
        mongoPatch(`deposits/${pendingBuyerDep.id}`, {
          status: 'cancelled',
          cancelReason: cleanReason,
          processedAt: now,
        }).catch(() => null),
        updateLinkedDepositHistoryStatus(
          pendingBuyerDep.userPhone,
          pendingBuyerDep.id,
          {
            status: 'Cancelled',
            cancelReason: cleanReason,
            note: `Cancelled: ${cleanReason}`,
            updatedAt: now,
          },
          { skipCachePersist: true }
        )
      );
    }

    // Refund PKR amount to seller if order was not already completed/refunded + update deduct record in parallel
    let refundedBalValue: number | undefined;
    let reducedSaleValue: number | undefined;
    if (seller && auto.status !== 'Success') {
      refundedBalValue = Math.round((Number(seller.balance || 0) + auto.amountPkr) * 100) / 100;
      reducedSaleValue = Math.max(
        0,
        Math.round((Number(seller.saleAmount || 0) - auto.amountPkr) * 100) / 100
      );
      writes.push(
        mongoPatch(`users/${sellerKey}`, {
          balance: refundedBalValue,
          availableBalance: refundedBalValue,
          saleAmount: reducedSaleValue,
        }),
        appendBalanceRecord(
          seller.phone,
          {
            id: `rec-sell-refund-${Date.now()}-${randomToken(2)}`,
            userPhone: seller.phone,
            userUid: seller.uid,
            type: 'auto_sell_refund',
            title: 'Selling Cancelled (Refund)',
            note: `Reason: ${cleanReason}`,
            cancelReason: cleanReason,
            status: 'Cancelled',
            orderId,
            amount: auto.amountPkr,
            orderAmount: auto.amountPkr,
            balanceAfter: refundedBalValue,
            createdAt: now,
            updatedAt: now,
          },
          { skipCachePersist: true }
        )
      );
    }

    const recs = rawBal ? mapCollection(rawBal) : cache.balanceRecords[sBalKey] || [];
    const deductPatchIds = new Set<string>();
    for (const r of recs) {
      if (r.orderId === orderId && r.type === 'auto_sell_deduct') {
        deductPatchIds.add(r.id);
        writes.push(
          mongoPatch(`balance_records/${sBalKey}/${r.id}`, {
            status: 'Cancelled',
            cancelReason: cleanReason,
            note: `Reason: ${cleanReason}`,
            updatedAt: now,
          }).catch(() => null),
          mongoPatch(`transactions/${r.id}`, {
            status: 'Cancelled',
            cancelReason: cleanReason,
            note: `Reason: ${cleanReason}`,
            updatedAt: now,
          }).catch(() => null)
        );
      }
    }

    await Promise.all(writes);

    const nextCache = readLocalCache();
    const autoIdx = nextCache.autoSellOrders.findIndex((a) => a.id === orderId);
    if (autoIdx >= 0) {
      nextCache.autoSellOrders[autoIdx] = {
        ...nextCache.autoSellOrders[autoIdx],
        status: 'cancelled',
        cancelReason: cleanReason,
        updatedAt: now,
      };
    }
    const ordIdx = nextCache.orders.findIndex((o) => o.id === orderId);
    if (ordIdx >= 0) {
      nextCache.orders[ordIdx] = {
        ...nextCache.orders[ordIdx],
        status: 'cancelled',
        active: false,
        cancelReason: cleanReason,
      };
    }
    if (pendingBuyerDep) {
      const depIdx = nextCache.deposits.findIndex((d) => d.id === pendingBuyerDep.id);
      if (depIdx >= 0) {
        nextCache.deposits[depIdx] = {
          ...nextCache.deposits[depIdx],
          status: 'cancelled',
          cancelReason: cleanReason,
          processedAt: now,
        };
      }
    }
    if (seller && refundedBalValue !== undefined && reducedSaleValue !== undefined) {
      nextCache.users[sellerKey] = {
        ...seller,
        balance: refundedBalValue,
        availableBalance: refundedBalValue,
        saleAmount: reducedSaleValue,
      };
    }
    if (deductPatchIds.size > 0) {
      if (nextCache.balanceRecords[sBalKey]) {
        nextCache.balanceRecords[sBalKey] = nextCache.balanceRecords[sBalKey].map((r) =>
          deductPatchIds.has(r.id)
            ? { ...r, status: 'Cancelled', cancelReason: cleanReason, note: `Reason: ${cleanReason}`, updatedAt: now }
            : r
        );
      }
      nextCache.transactions = (nextCache.transactions || []).map((t) =>
        deductPatchIds.has(t.id)
          ? { ...t, status: 'Cancelled', cancelReason: cleanReason, note: `Reason: ${cleanReason}`, updatedAt: now }
          : t
      );
    }

    writeLocalCache(nextCache);
    emitAllFromCache(
      nextCache,
      new Set<CacheSliceName>([
        'autoSellOrders',
        'orders',
        'deposits',
        'users',
        'balanceRecords',
        'transactions',
      ])
    );
  } finally {
    endUrgentMutation();
  }
}

export async function adminSetAutoSellPending(orderId: string): Promise<void> {
  beginUrgentMutation();
  try {
    const now = new Date().toISOString();
    const cache = readLocalCache();
    const remoteAuto = await mongoGet<AutoSellOrder>(`auto_sell_orders/${orderId}`).catch(() => null);
    const auto = (remoteAuto ? normalizeAutoSellRecord(remoteAuto) : null) || cache.autoSellOrders.find((a) => a.id === orderId);
    if (!auto) throw new Error('Selling order not found.');

    const sBalKey = sanitizePhoneKey(auto.sellerPhone);
    let nextSellerSnapshot: { key: string; user: UserProfile } | null = null;
    const writes: Promise<unknown>[] = [];

    // If moving from Cancelled back to Live/Pending, re-lock amount from seller wallet safely
    if (auto.status === 'cancelled' || auto.status === 'rejected') {
      const sellerEntry = findUserEntryByPhone(cache.users, auto.sellerPhone);
      const sellerKey = sellerEntry?.key || sanitizePhoneKey(auto.sellerPhone);
      const remoteSeller = await mongoGet<UserProfile>(`users/${sellerKey}`).catch(() => null);
      const seller = remoteSeller ? normalizeUserRecord(remoteSeller, sellerKey) : sellerEntry?.user;
      if (!seller) throw new Error('Seller profile not found.');
      const curBal = Number(seller.balance || 0);
      if (curBal < auto.amountPkr) {
        throw new Error(
          `Cannot move cancelled order back to Pending: seller balance (${curBal.toLocaleString()} PKR) is below ${auto.amountPkr.toLocaleString()} PKR.`
        );
      }
      const nextBal = Math.round((curBal - auto.amountPkr) * 100) / 100;
      const nextSale = Math.round((Number(seller.saleAmount || 0) + auto.amountPkr) * 100) / 100;
      writes.push(
        mongoPatch(`users/${sellerKey}`, {
          balance: nextBal,
          availableBalance: nextBal,
          saleAmount: nextSale,
        })
      );
      nextSellerSnapshot = {
        key: sellerKey,
        user: { ...seller, balance: nextBal, availableBalance: nextBal, saleAmount: nextSale },
      };
    }

    writes.push(
      mongoPatch(`auto_sell_orders/${orderId}`, {
        status: 'live',
        cancelReason: null,
        claimedBy: null,
        claimedByUid: null,
        updatedAt: now,
      }),
      mongoPatch(`orders/${orderId}`, {
        status: 'available',
        active: true,
        cancelReason: null,
        claimedBy: null,
        claimedByUid: null,
      }).catch(() => null)
    );

    const rawBal = await mongoGet<Record<string, BalanceRecord>>(`balance_records/${sBalKey}`).catch(() => null);
    const recs = rawBal ? mapCollection(rawBal) : cache.balanceRecords[sBalKey] || [];
    for (const r of recs) {
      if (r.orderId === orderId && r.type === 'auto_sell_deduct') {
        writes.push(
          mongoPatch(`balance_records/${sBalKey}/${r.id}`, {
            status: 'Processing',
            title: 'Auto Selling',
            cancelReason: null,
            note: null,
            updatedAt: now,
          }).catch(() => null)
        );
      }
    }

    await Promise.all(writes);

    const nextCache = readLocalCache();
    if (nextSellerSnapshot) {
      nextCache.users[nextSellerSnapshot.key] = nextSellerSnapshot.user;
    }
    const autoIdx = nextCache.autoSellOrders.findIndex((a) => a.id === orderId);
    if (autoIdx >= 0) {
      nextCache.autoSellOrders[autoIdx] = {
        ...nextCache.autoSellOrders[autoIdx],
        status: 'live',
        cancelReason: undefined,
        claimedBy: undefined,
        claimedByUid: undefined,
        updatedAt: now,
      };
    }
    const ordIdx = nextCache.orders.findIndex((o) => o.id === orderId);
    if (ordIdx >= 0) {
      nextCache.orders[ordIdx] = {
        ...nextCache.orders[ordIdx],
        status: 'available',
        active: true,
        cancelReason: undefined,
        claimedBy: undefined,
        claimedByUid: undefined,
      };
    }
    writeLocalCache(nextCache);
    emitAllFromCache(
      nextCache,
      new Set<CacheSliceName>(['users', 'autoSellOrders', 'orders', 'balanceRecords'])
    );
  } finally {
    endUrgentMutation();
  }
}

export async function adminApproveTradeOrder(orderId: string): Promise<void> {
  beginUrgentMutation();
  try {
    const now = new Date().toISOString();
    const cache = readLocalCache();
    const cachedOrd = cache.orders.find((o) => o.id === orderId);
    const fastPrefetch = {
      timeoutMs: DB_PREFETCH_TIMEOUT_MS,
    };
    const remoteOrd = await mongoGet<TradeOrder>(`orders/${orderId}`, fastPrefetch).catch(() => null);
    const order = (remoteOrd ? normalizeOrderRecord(remoteOrd) : null) || cachedOrd;
    if (!order) throw new Error('Order not found.');
    const stLower = String(order.status || '').trim().toLowerCase();
    if (
      stLower === 'completed' ||
      stLower === 'success' ||
      stLower === 'approved' ||
      Boolean(order.completedAt)
    ) {
      throw new Error('This order is already completed / paid.');
    }
    if (stLower === 'cancelled' || stLower === 'canceled' || stLower === 'rejected') {
      throw new Error('Cancelled order cannot be approved.');
    }

    // Targeted deposit lookup
    let linkedPendingDep = cache.deposits.find(
      (d) =>
        !d.deleted &&
        d.status === 'pending' &&
        ((order.depositId && d.id === order.depositId) || d.orderId === orderId)
    );
    if (!linkedPendingDep && order.depositId) {
      const remoteDep = await mongoGet<DepositRequest>(
        `deposits/${order.depositId}`,
        fastPrefetch
      ).catch(() => null);
      if (remoteDep) {
        const normDep = normalizeDepositRecord(remoteDep);
        if (!normDep.deleted && normDep.status === 'pending') {
          linkedPendingDep = normDep;
        }
      }
    }

    if (linkedPendingDep) {
      await approveDepositRequest(linkedPendingDep.id);
      return;
    }

    if (stLower === 'paid') {
      throw new Error('This order is already marked Paid.');
    }

    if (order.isAutoSell) {
      await applyAutoSellSuccessState(order.id, order.sellerPhone);
      return;
    }

    await mongoPatch(`orders/${orderId}`, {
      status: 'completed',
      active: false,
      completedAt: now,
    });
    const nextCache = readLocalCache();
    const ordIdx = nextCache.orders.findIndex((o) => o.id === orderId);
    if (ordIdx >= 0) {
      nextCache.orders[ordIdx] = {
        ...nextCache.orders[ordIdx],
        status: 'completed',
        active: false,
        completedAt: now,
      };
    }
    writeLocalCache(nextCache);
    emitAllFromCache(nextCache, new Set<CacheSliceName>(['orders']));
  } finally {
    endUrgentMutation();
  }
}

export async function adminCancelTradeOrderWithReason(
  orderId: string,
  reason: string
): Promise<void> {
  beginUrgentMutation();
  try {
    const cleanReason = reason.trim() || 'Cancelled by Admin';
    const now = new Date().toISOString();
    const cache = readLocalCache();
    const fastPrefetch = {
      timeoutMs: DB_PREFETCH_TIMEOUT_MS,
    };
    const [remoteOrd, remoteAuto] = await Promise.all([
      mongoGet<TradeOrder>(`orders/${orderId}`, fastPrefetch).catch(() => null),
      mongoGet<AutoSellOrder>(`auto_sell_orders/${orderId}`, fastPrefetch).catch(() => null),
    ]);
    const order = (remoteOrd ? normalizeOrderRecord(remoteOrd) : null) || cache.orders.find((o) => o.id === orderId);
    if (!order) throw new Error('Order not found.');
    if (order.status === 'completed' || order.status === 'Success') {
      throw new Error('Completed order cannot be cancelled.');
    }
    if (order.status === 'cancelled') {
      throw new Error('This order is already cancelled.');
    }

    const auto =
      (remoteAuto ? normalizeAutoSellRecord(remoteAuto) : null) ||
      cache.autoSellOrders.find((a) => a.id === orderId);
    if ((order.isAutoSell || auto) && auto && auto.status !== 'cancelled' && auto.status !== 'rejected') {
      await adminCancelAutoSellWithReason(orderId, cleanReason);
      return;
    }

    // Targeted linked pending deposit lookup
    let linkedPendingDep = cache.deposits.find(
      (d) =>
        !d.deleted &&
        d.status === 'pending' &&
        ((order.depositId && d.id === order.depositId) || d.orderId === orderId)
    );
    if (!linkedPendingDep && order.depositId) {
      const remoteDep = await mongoGet<DepositRequest>(`deposits/${order.depositId}`).catch(
        () => null
      );
      if (remoteDep) {
        const normDep = normalizeDepositRecord(remoteDep);
        if (!normDep.deleted && normDep.status === 'pending') {
          linkedPendingDep = normDep;
        }
      }
    }

    const writes: Promise<unknown>[] = [
      mongoPatch(`orders/${orderId}`, {
        status: 'cancelled',
        active: false,
        cancelReason: cleanReason,
        claimedBy: null,
        claimedByUid: null,
        claimedAt: null,
        claimExpiresAt: null,
        depositId: null,
      }),
    ];

    if (linkedPendingDep) {
      writes.push(
        mongoPatch(`deposits/${linkedPendingDep.id}`, {
          status: 'cancelled',
          cancelReason: cleanReason,
          processedAt: now,
        }).catch(() => null),
        updateLinkedDepositHistoryStatus(
          linkedPendingDep.userPhone,
          linkedPendingDep.id,
          {
            status: 'Cancelled',
            cancelReason: cleanReason,
            note: `Cancelled: ${cleanReason}`,
            updatedAt: now,
          },
          { skipCachePersist: true }
        )
      );
    }

    await Promise.all(writes);

    const nextCache = readLocalCache();
    const ordIdx = nextCache.orders.findIndex((o) => o.id === orderId);
    if (ordIdx >= 0) {
      nextCache.orders[ordIdx] = {
        ...nextCache.orders[ordIdx],
        status: 'cancelled',
        active: false,
        cancelReason: cleanReason,
        claimedBy: undefined,
        claimedByUid: undefined,
        claimedAt: undefined,
        claimExpiresAt: undefined,
        depositId: undefined,
      };
    }
    if (linkedPendingDep) {
      const depIdx = nextCache.deposits.findIndex((d) => d.id === linkedPendingDep.id);
      if (depIdx >= 0) {
        nextCache.deposits[depIdx] = {
          ...nextCache.deposits[depIdx],
          status: 'cancelled',
          cancelReason: cleanReason,
          processedAt: now,
        };
      }
    }
    writeLocalCache(nextCache);
    emitAllFromCache(
      nextCache,
      new Set<CacheSliceName>(['orders', 'deposits', 'balanceRecords', 'transactions'])
    );
  } finally {
    endUrgentMutation();
  }
}

// ---- Admin Settings & Content Folders & Hero Image (/app_settings/hero_image) ----
export async function saveAdminSettings(
  next: AppSettings,
  options?: { rotateMaintenanceCycle?: boolean }
): Promise<AppSettings> {
  const cache = readLocalCache();
  const prevMaint = Boolean(cache.settings.maintenanceMode);
  const nextMaint = Boolean(next.maintenanceMode);
  const shouldRotateCycle =
    options?.rotateMaintenanceCycle === true || nextMaint !== prevMaint;
  const nowIso = new Date().toISOString();
  const resolvedCycleId = shouldRotateCycle
    ? `maint-${Date.now()}`
    : (next.maintenanceCycleId || cache.settings.maintenanceCycleId || '').trim() || undefined;
  const resolvedLastMaintAt = shouldRotateCycle
    ? nowIso
    : next.lastMaintenanceAt || cache.settings.lastMaintenanceAt || undefined;

  const cleanReason =
    (next.buyPaymentUnavailableReason || '').trim() || 'Temporarily Unavailable';
  const buyAccountsPayload = {
    ...next.buyPaymentAccounts,
    unavailableReason: cleanReason,
  };
  const payload = {
    ...next,
    maintenanceCycleId: resolvedCycleId ?? null,
    lastMaintenanceAt: resolvedLastMaintAt ?? null,
    buyPaymentUnavailableReason: cleanReason,
    hero_image: next.heroImage,
    maintenance: next.maintenanceMode,
    buy_payment_accounts: buyAccountsPayload,
  };
  await mongoPut('app_settings', payload);
  await Promise.all([
    mongoPut('app_settings/hero_image', next.heroImage),
    mongoPut('app_settings/buy_payment_accounts', buyAccountsPayload),
  ]);
  const normalizedNext: AppSettings = {
    ...next,
    maintenanceCycleId: resolvedCycleId,
    lastMaintenanceAt: resolvedLastMaintAt,
    buyPaymentUnavailableReason: cleanReason,
  };
  cache.settings = normalizedNext;
  writeLocalCache({ settings: normalizedNext });
  emitAllFromCache(cache);
  return normalizedNext;
}

export async function saveBuyPaymentAccounts(
  accounts: BuyPaymentAccounts,
  unavailableReason?: string
): Promise<BuyPaymentAccounts> {
  const normalized = normalizeBuyPaymentAccounts(accounts);
  const cache = readLocalCache();
  const cleanReason =
    (unavailableReason !== undefined
      ? unavailableReason
      : cache.settings.buyPaymentUnavailableReason || ''
    ).trim() || 'Temporarily Unavailable';
  const payloadWithReason = {
    ...normalized,
    unavailableReason: cleanReason,
  };

  await Promise.all([
    mongoPut('app_settings/buy_payment_accounts', payloadWithReason),
    mongoPatch('app_settings', {
      buyPaymentAccounts: normalized,
      buy_payment_accounts: payloadWithReason,
      buyPaymentUnavailableReason: cleanReason,
    }),
  ]);
  cache.settings = {
    ...cache.settings,
    buyPaymentAccounts: normalized,
    buyPaymentUnavailableReason: cleanReason,
  };
  writeLocalCache({ settings: cache.settings });
  emitAllFromCache(cache);
  return normalized;
}

export async function updateHeroImageSetting(heroImageUrl: string): Promise<void> {
  const clean = heroImageUrl.trim() || DEFAULT_SETTINGS.heroImage;
  await Promise.all([
    mongoPut('app_settings/hero_image', clean),
    mongoPatch('app_settings', { heroImage: clean, hero_image: clean }),
  ]);
  const cache = readLocalCache();
  cache.settings = { ...cache.settings, heroImage: clean };
  writeLocalCache({ settings: cache.settings });
  emitAllFromCache(cache);
}

// ---- Admin User Actions ----
export interface AdminSaveUserInput {
  fullName: string;
  phone: string;
  password: string;
  uid: string;
  myInviteCode: string;
  invitedBy: string;
  balance: number;
  purchaseAmount: number;
  saleAmount: number;
  todaysIncome: number;
  referralEarnings: number;
  wallets: PayoutWallet[];
  status: 'active' | 'blocked' | 'suspended';
  adminNotes: string;
}

function resolveUserRtdbKey(user: Pick<UserProfile, 'rtdbKey' | 'phone'>): string {
  if (user.rtdbKey && user.rtdbKey.trim()) return user.rtdbKey.trim();
  const normalized = normalizeMobileNumber(user.phone);
  return /^03\d{9}$/.test(normalized) ? normalized : sanitizePhoneKey(user.phone);
}

export async function adminSaveUserFull(
  originalUser: UserProfile,
  updates: AdminSaveUserInput
): Promise<UserProfile> {
  const mobileCheck = validateSignupMobile(updates.phone);
  if (!mobileCheck.valid) {
    throw new Error(
      mobileCheck.error || 'Mobile number must start with 03 and contain exactly 11 digits.'
    );
  }
  const normalizedPhone = mobileCheck.normalized;

  if (!updates.password || updates.password.length < 6) {
    throw new Error('Password must be at least 6 characters long.');
  }

  const cleanUid = updates.uid.trim();
  if (!cleanUid) {
    throw new Error('UID cannot be empty.');
  }

  const originalKey = resolveUserRtdbKey(originalUser);
  const originalNormalizedPhone = normalizeMobileNumber(originalUser.phone);
  const cache = readLocalCache();

  // If mobile number changed, verify uniqueness across /users and /deleted_users
  if (normalizedPhone !== originalNormalizedPhone) {
    const duplicateMsg = `Mobile number ${normalizedPhone} is already assigned to another account.`;
    for (const [k, u] of Object.entries(cache.users)) {
      if (k === originalKey || (u?.uid && u.uid === originalUser.uid)) continue;
      if (
        matchesNormalizedMobile(k, normalizedPhone) ||
        matchesNormalizedMobile(u?.phone, normalizedPhone)
      ) {
        throw new Error(duplicateMsg);
      }
    }

    const [rawUsers, rawDeletedUsers] = await Promise.all([
      mongoGet<Record<string, UserProfile>>('users').catch(() => null),
      mongoGet<Record<string, Record<string, unknown>>>('deleted_users').catch(() => null),
    ]);

    if (rawUsers && typeof rawUsers === 'object') {
      for (const [k, u] of Object.entries(rawUsers)) {
        if (k === originalKey || (u?.uid && u.uid === originalUser.uid)) continue;
        if (
          matchesNormalizedMobile(k, normalizedPhone) ||
          matchesNormalizedMobile((u as UserProfile | undefined)?.phone, normalizedPhone)
        ) {
          throw new Error(duplicateMsg);
        }
      }
    }

    if (rawDeletedUsers && typeof rawDeletedUsers === 'object') {
      for (const [k, u] of Object.entries(rawDeletedUsers)) {
        if (k === originalKey) continue;
        const recPhone = u && typeof u === 'object' ? (u as Record<string, unknown>).phone : '';
        if (
          matchesNormalizedMobile(k, normalizedPhone) ||
          matchesNormalizedMobile(recPhone, normalizedPhone)
        ) {
          throw new Error(duplicateMsg);
        }
      }
    }
  }

  const nextBalance = Math.max(0, Math.round((Number(updates.balance) || 0) * 100) / 100);
  const canCollect =
    hasCompletedFirstDeposit(originalUser, cache.deposits, cache.settings) &&
    nextBalance > USER_START_SELLING_THRESHOLD_PKR;

  const cleanWallets: PayoutWallet[] = updates.wallets
    .filter(
      (w) =>
        (w.accountNumber.trim() && w.accountTitle.trim()) ||
        (isAccountNumberOptionalForWallet(w.walletType) && w.accountTitle.trim())
    )
    .map((w) => {
      const cleanAcc = w.accountNumber.trim();
      return {
        id: w.id || `w-${Date.now()}-${randomToken(3)}`,
        walletType: w.walletType.trim() || 'JazzCash',
        accountTitle: w.accountTitle.trim(),
        accountNumber: cleanAcc,
        bankName: (w.bankName || w.walletType).trim(),
        connectedAt: w.connectedAt || new Date().toISOString(),
        isOnline: canCollect && cleanAcc.length > 0 ? Boolean(w.isOnline) : false,
      };
    });

  const seenEditedWallets = new Set<string>();
  for (const cw of cleanWallets) {
    if (!cw.accountNumber) continue;
    const nk = normalizeWalletAccountKey(cw.accountNumber);
    if (seenEditedWallets.has(nk)) {
      throw new Error(`Duplicate wallet account number (${cw.accountNumber}) on the same user.`);
    }
    seenEditedWallets.add(nk);
    await assertUniquePayoutWallet(
      cw.accountNumber,
      { key: originalKey, uid: cleanUid, phone: normalizedPhone },
      true
    );
  }

  const anyOnline = canCollect && cleanWallets.some((w) => w.isOnline);
  const primaryWallet = cleanWallets.find((w) => w.isOnline) || cleanWallets[0] || null;
  const today = getTodayDateKey();
  const nextPurchase = Math.max(0, Math.round((Number(updates.purchaseAmount) || 0) * 100) / 100);
  const nextSale = Math.max(0, Math.round((Number(updates.saleAmount) || 0) * 100) / 100);
  const nextTodaysIncome = Math.max(0, Math.round((Number(updates.todaysIncome) || 0) * 100) / 100);
  const nextRefEarnings = Math.max(
    0,
    Math.round((Number(updates.referralEarnings) || 0) * 100) / 100
  );
  const cleanName = updates.fullName.trim();
  const cleanInvitedBy = updates.invitedBy.trim().toUpperCase();
  const todaysIncomeEdited =
    Math.abs(nextTodaysIncome - Number(originalUser.todaysIncome || 0)) > 0.001;

  const phoneChangedOnPhoneKeyedNode =
    normalizedPhone !== originalNormalizedPhone && originalKey === originalNormalizedPhone;
  const targetKey = phoneChangedOnPhoneKeyedNode ? normalizedPhone : originalKey;

  const updatedProfile: UserProfile = {
    ...originalUser,
    rtdbKey: targetKey,
    fullName: cleanName,
    username: cleanName,
    phone: normalizedPhone,
    password: updates.password,
    uid: cleanUid,
    userId: cleanUid,
    myInviteCode: updates.myInviteCode.trim().toUpperCase() || originalUser.myInviteCode,
    invitedBy: cleanInvitedBy,
    referredBy: cleanInvitedBy,
    balance: nextBalance,
    availableBalance: nextBalance,
    purchaseAmount: nextPurchase,
    collectionAmount: nextPurchase,
    saleAmount: nextSale,
    todaysIncome: nextTodaysIncome,
    todaysIncomeDate: today,
    todaysIncomeManualDate: todaysIncomeEdited
      ? today
      : originalUser.todaysIncomeManualDate,
    referralEarnings: nextRefEarnings,
    wallets: cleanWallets,
    pkrWallet: primaryWallet,
    isOnline: anyOnline,
    autoSellEnabled: anyOnline,
    autoSellNextTriggerAt: anyOnline ? originalUser.autoSellNextTriggerAt : undefined,
    status: updates.status,
    blocked: updates.status !== 'active',
    adminNotes: updates.adminNotes,
  };

  // Persist directly to UnlimitedPay.users in MongoDB Atlas
  await mongoPut(`users/${targetKey}`, updatedProfile);

  const prevBalance = Number(originalUser.balance || 0);
  const balDelta = Math.round((nextBalance - prevBalance) * 100) / 100;
  if (Math.abs(balDelta) > 0.001) {
    const nowIso = new Date().toISOString();
    await appendBalanceRecord(normalizedPhone, {
      id: `rec-edit-${Date.now()}-${randomToken(2)}`,
      userPhone: normalizedPhone,
      userUid: cleanUid,
      type: 'admin_adjust',
      title: balDelta >= 0 ? 'Admin Balance Credit' : 'Admin Balance Deduction',
      amount: balDelta,
      balanceAfter: nextBalance,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }

  if (targetKey !== originalKey) {
    const oldRecords = await mongoGet<Record<string, BalanceRecord>>(
      `balance_records/${originalKey}`
    ).catch(() => null);
    if (oldRecords && Object.keys(oldRecords).length > 0) {
      await mongoPut(`balance_records/${targetKey}`, oldRecords).catch(() => null);
    }
    await mongoDelete(`users/${originalKey}`).catch(() => null);
    delete cache.users[originalKey];
    if (cache.balanceRecords[originalKey]) {
      cache.balanceRecords[targetKey] = cache.balanceRecords[originalKey];
    }
  }

  const afterSaveCache = readLocalCache();
  afterSaveCache.users[targetKey] = updatedProfile;
  writeLocalCache({
    users: afterSaveCache.users,
    balanceRecords: afterSaveCache.balanceRecords,
  });
  emitAllFromCache(afterSaveCache);
  return updatedProfile;
}

export async function adminSetUserAdminRole(
  targetUser: UserProfile,
  grantAdmin: boolean,
  grantedBy = 'Madni_Admin'
): Promise<UserProfile> {
  const userKey = resolveUserRtdbKey(targetUser);
  const remote = await mongoGet<UserProfile>(`users/${userKey}`).catch(() => null);
  const cacheBefore = readLocalCache();
  const latest = remote
    ? normalizeUserRecord(remote, userKey)
    : cacheBefore.users[userKey] || targetUser;

  if (!latest) {
    throw new Error('Target user not found.');
  }

  const wasAdmin = Boolean(
    latest.isAdmin === true || latest.role === 'admin' || latest.canBypassMaintenance === true
  );
  if (wasAdmin === grantAdmin) {
    return latest;
  }

  const nowIso = new Date().toISOString();
  const patchPayload: Record<string, unknown> = grantAdmin
    ? {
        isAdmin: true,
        role: 'admin',
        canBypassMaintenance: true,
        adminGrantedAt: nowIso,
      }
    : {
        isAdmin: false,
        role: 'user',
        canBypassMaintenance: false,
        adminGrantedAt: null,
      };

  await mongoPatch(`users/${userKey}`, patchPayload);

  const updatedUser: UserProfile = {
    ...latest,
    rtdbKey: userKey,
    isAdmin: grantAdmin,
    role: grantAdmin ? 'admin' : 'user',
    canBypassMaintenance: grantAdmin,
    adminGrantedAt: grantAdmin ? nowIso : undefined,
  };

  const afterCache = readLocalCache();
  afterCache.users[userKey] = updatedUser;
  writeLocalCache({ users: afterCache.users });
  emitAllFromCache(afterCache);

  await logUserEditChange({
    uid: latest.uid || latest.userId || userKey,
    userName: latest.fullName || latest.username || latest.phone || 'Member',
    phone: latest.phone || userKey,
    fieldChanged: `Admin Access (${grantedBy})`,
    oldValue: wasAdmin
      ? 'Admin (isAdmin: true, role: admin, canBypassMaintenance: true)'
      : 'Standard User (isAdmin: false)',
    newValue: grantAdmin
      ? 'Admin Granted (isAdmin: true, role: admin, canBypassMaintenance: true)'
      : 'Admin Revoked (isAdmin: false, role: user, canBypassMaintenance: false)',
  });

  return updatedUser;
}

export async function adminUpdateUser(
  phone: string,
  patch: Partial<UserProfile>
): Promise<void> {
  const cache = readLocalCache();
  const entry = findUserEntryByPhone(cache.users, phone);
  const key = entry ? entry.key : sanitizePhoneKey(phone);
  await mongoPatch(`users/${key}`, patch as Record<string, unknown>);
  if (cache.users[key]) {
    cache.users[key] = { ...cache.users[key], ...patch };
    writeLocalCache({ users: cache.users });
    emitAllFromCache(cache);
  }
}

export async function adminAdjustUserBalance(
  phone: string,
  deltaAmount: number,
  reason: string
): Promise<void> {
  const cache = readLocalCache();
  const entry = findUserEntryByPhone(cache.users, phone);
  const key = entry ? entry.key : sanitizePhoneKey(phone);
  const remote = await mongoGet<UserProfile>(`users/${key}`).catch(() => null);
  const user = remote ? normalizeUserRecord(remote, key) : entry?.user || cache.users[key];
  if (!user) throw new Error('User not found.');
  const nextBal = Math.max(0, Math.round((Number(user.balance || 0) + deltaAmount) * 100) / 100);
  const nowIso = new Date().toISOString();
  await mongoPatch(`users/${key}`, { balance: nextBal, availableBalance: nextBal });
  await appendBalanceRecord(user.phone, {
    id: `rec-admin-${Date.now()}`,
    userPhone: user.phone,
    userUid: user.uid,
    type: 'admin_adjust',
    title: reason || (deltaAmount >= 0 ? 'Admin Credit' : 'Admin Deduction'),
    amount: deltaAmount,
    balanceAfter: nextBal,
    createdAt: nowIso,
    updatedAt: nowIso,
  });
  const nextCache = readLocalCache();
  nextCache.users[key] = { ...user, balance: nextBal, availableBalance: nextBal };
  writeLocalCache({ users: nextCache.users, balanceRecords: nextCache.balanceRecords });
  emitAllFromCache(nextCache);
}

export async function adminSendDailySalary(
  targetUser: UserProfile,
  amountPkr: number,
  note?: string
): Promise<UserProfile> {
  const amt = Math.round((Number(amountPkr) || 0) * 100) / 100;
  if (!Number.isFinite(amt) || amt <= 0) {
    throw new Error('Enter a valid Daily Salary amount greater than 0 PKR.');
  }

  const userKey = resolveUserRtdbKey(targetUser);
  const remote = await mongoGet<UserProfile>(`users/${userKey}`).catch(() => null);
  const cacheBefore = readLocalCache();
  const latest = remote
    ? normalizeUserRecord(remote, userKey)
    : cacheBefore.users[userKey] || targetUser;

  if (!latest) {
    throw new Error('Target user not found.');
  }

  const nextBalance = Math.round((Number(latest.balance || 0) + amt) * 100) / 100;
  const now = new Date().toISOString();
  const cleanNote = (note || '').trim();

  await mongoPatch(`users/${userKey}`, {
    balance: nextBalance,
    availableBalance: nextBalance,
  });

  const salaryRecord: BalanceRecord = {
    id: `rec-salary-${Date.now()}-${randomToken(3)}`,
    userPhone: latest.phone,
    userUid: latest.uid,
    type: 'daily_salary',
    category: 'Daily Salary',
    title: cleanNote ? `Daily Salary · ${cleanNote}` : 'Daily Salary',
    note: cleanNote || undefined,
    amount: amt,
    balanceAfter: nextBalance,
    createdAt: now,
    updatedAt: now,
  };

  await appendBalanceRecord(latest.phone, salaryRecord);

  const updatedProfile: UserProfile = {
    ...latest,
    rtdbKey: userKey,
    balance: nextBalance,
    availableBalance: nextBalance,
  };

  const cacheAfter = readLocalCache();
  cacheAfter.users[userKey] = updatedProfile;
  writeLocalCache({
    users: cacheAfter.users,
    balanceRecords: cacheAfter.balanceRecords,
  });
  emitAllFromCache(cacheAfter);

  return updatedProfile;
}

// ---- Admin Tutorial Actions ----
export async function saveTutorial(tut: Tutorial): Promise<void> {
  await mongoPut(`tutorials/${tut.id}`, tut);
  const cache = readLocalCache();
  const nextTutorials = cache.tutorials.slice();
  const idx = nextTutorials.findIndex((t) => t.id === tut.id);
  if (idx >= 0) nextTutorials[idx] = tut;
  else nextTutorials.unshift(tut);
  writeLocalCache({ tutorials: nextTutorials });
  emitAllFromCache(readLocalCache());
}

// ---- Admin Buy Orders Manager (/buy_orders_catalog) ----
export async function adminAddBuyCatalogOrder(input: {
  amountPkr: number;
  walletTag: string;
  customBonusNote?: string;
}): Promise<TradeOrder> {
  const amt = Math.round(Number(input.amountPkr) || 0);
  if (!Number.isFinite(amt) || amt < MIN_PKR_DEPOSIT) {
    throw new Error(`Buy order amount must be at least ${MIN_PKR_DEPOSIT.toLocaleString()} PKR.`);
  }
  const now = new Date().toISOString();
  const id = `buy-cat-${Date.now()}-${randomToken(4)}`;
  const walletTag = input.walletTag.trim() || 'EasyPaisa';
  const cache = readLocalCache();
  const orderNumber = generateUniqueOrderNumber(cache);
  const baseOrder: TradeOrder = {
    id,
    orderNumber,
    type: 'buy',
    currency: 'PKR',
    amount: amt,
    rangeId: matchPkrRangeId(amt),
    walletTag,
    bankName: walletTag,
    isAdminCatalog: true,
    customBonusNote: input.customBonusNote?.trim() || undefined,
    active: true,
    status: 'available',
    createdAt: now,
    deleted: false,
  };
  const resolved = applyBuyPaymentAccountToOrder(baseOrder, cache.settings.buyPaymentAccounts);
  await mongoPut(`buy_orders_catalog/${id}`, resolved);
  const nextCatalog = deduplicateOrdersByNumber([resolved, ...(cache.buyCatalogOrders || [])]);
  writeLocalCache({ buyCatalogOrders: nextCatalog });
  emitAllFromCache(readLocalCache());
  return resolved;
}

export async function adminUpdateBuyCatalogOrder(
  orderId: string,
  updates: {
    amount?: number;
    walletTag?: string;
    customBonusNote?: string;
    active?: boolean;
  }
): Promise<void> {
  const cache = readLocalCache();
  const existingCat = (cache.buyCatalogOrders || []).find((o) => o.id === orderId);
  const existingOrd = !existingCat ? cache.orders.find((o) => o.id === orderId) : undefined;
  const existing = existingCat || existingOrd;
  const nextAmount =
    updates.amount !== undefined ? Math.round(Number(updates.amount) || 0) : existing?.amount || 0;
  if (updates.amount !== undefined && nextAmount < MIN_PKR_DEPOSIT) {
    throw new Error(`Buy order amount must be at least ${MIN_PKR_DEPOSIT.toLocaleString()} PKR.`);
  }
  const nextWallet = updates.walletTag?.trim() || existing?.walletTag || 'EasyPaisa';
  const patchObj: Record<string, unknown> = {};
  if (updates.amount !== undefined) {
    patchObj.amount = nextAmount;
    patchObj.rangeId = matchPkrRangeId(nextAmount);
  }
  if (updates.walletTag !== undefined) {
    patchObj.walletTag = nextWallet;
    patchObj.bankName = nextWallet;
  }
  if (updates.customBonusNote !== undefined) {
    patchObj.customBonusNote = updates.customBonusNote.trim() || null;
  }
  if (updates.active !== undefined) {
    patchObj.active = updates.active;
  }

  const targetCol = existing?.sourceCollection || (existingOrd ? 'orders' : 'buy_orders_catalog');
  await mongoPatch(`${targetCol}/${orderId}`, patchObj);
  const applyOrderPatch = (o: TradeOrder): TradeOrder =>
    o.id === orderId
      ? {
          ...o,
          amount: updates.amount !== undefined ? nextAmount : o.amount,
          rangeId: updates.amount !== undefined ? matchPkrRangeId(nextAmount) : o.rangeId,
          walletTag: updates.walletTag !== undefined ? nextWallet : o.walletTag,
          bankName: updates.walletTag !== undefined ? nextWallet : o.bankName,
          customBonusNote:
            updates.customBonusNote !== undefined
              ? updates.customBonusNote.trim() || undefined
              : o.customBonusNote,
          active: updates.active !== undefined ? updates.active : o.active,
        }
      : o;
  const nextCatalog = (cache.buyCatalogOrders || []).map(applyOrderPatch);
  const nextOrders = existingOrd ? cache.orders.map(applyOrderPatch) : cache.orders;
  writeLocalCache({ buyCatalogOrders: nextCatalog, orders: nextOrders });
  emitAllFromCache(readLocalCache());
}

export async function adminDeleteBuyCatalogOrder(orderId: string): Promise<void> {
  const cache = readLocalCache();
  const existingCat = (cache.buyCatalogOrders || []).find((o) => o.id === orderId);
  const existingOrd = !existingCat ? cache.orders.find((o) => o.id === orderId) : undefined;
  const targetCol =
    existingCat?.sourceCollection ||
    existingOrd?.sourceCollection ||
    (existingOrd ? 'orders' : 'buy_orders_catalog');
  await mongoDelete(`${targetCol}/${orderId}`);
  const nextCatalog = (cache.buyCatalogOrders || []).filter((o) => o.id !== orderId);
  const nextOrders = existingOrd ? cache.orders.filter((o) => o.id !== orderId) : cache.orders;
  writeLocalCache({ buyCatalogOrders: nextCatalog, orders: nextOrders });
  emitAllFromCache(readLocalCache());
}

export async function adminPlaceOrder(input:
  | {
      orderType: 'buy_order';
      amountPkr: number;
      walletTag: string;
      accountNumber?: string;
      accountTitle?: string;
      customBonusNote?: string;
    }
  | {
      orderType: 'sell_order';
      userIdentifier: string;
      amountPkr: number;
    }
): Promise<TradeOrder> {
  if (input.orderType === 'sell_order') {
    const res = await adminTriggerManualSellNow(input.userIdentifier, {
      mode: 'custom',
      customAmountPkr: input.amountPkr,
    });
    const cache = readLocalCache();
    const createdTrade =
      cache.orders.find((o) => o.id === res.order.id) || {
        id: res.order.id,
        orderNumber: res.order.orderNumber,
        type: 'buy',
        currency: 'PKR',
        amount: res.order.amountPkr,
        rangeId: res.order.rangeId,
        walletTag: res.order.walletTag,
        accountTitle: res.order.accountTitle,
        accountNumber: res.order.accountNumber,
        bankName: res.order.bankName,
        sellerPhone: res.order.sellerPhone,
        sellerUid: res.order.sellerUid,
        sellerName: res.order.sellerName,
        isAutoSell: true,
        active: true,
        status: 'available',
        createdAt: res.order.createdAt,
        deleted: false,
      };
    return createdTrade;
  }

  const amt = Math.round(Number(input.amountPkr) || 0);
  if (!Number.isFinite(amt) || amt < MIN_PKR_DEPOSIT) {
    throw new Error(`Buy order amount must be at least ${MIN_PKR_DEPOSIT.toLocaleString()} PKR.`);
  }
  const now = new Date().toISOString();
  const id = `ord-admin-${Date.now()}-${randomToken(4)}`;
  const walletTag = input.walletTag.trim() || 'EasyPaisa';
  const cache = readLocalCache();
  const orderNumber = generateUniqueOrderNumber(cache);
  const baseOrder: TradeOrder = {
    id,
    orderNumber,
    type: 'buy',
    currency: 'PKR',
    amount: amt,
    rangeId: matchPkrRangeId(amt),
    walletTag,
    bankName: walletTag,
    accountNumber: input.accountNumber?.trim() || undefined,
    accountTitle: input.accountTitle?.trim() || undefined,
    isAdminCatalog: true,
    customBonusNote: input.customBonusNote?.trim() || undefined,
    active: true,
    status: 'available',
    createdAt: now,
    deleted: false,
  };
  const applied = applyBuyPaymentAccountToOrder(baseOrder, cache.settings.buyPaymentAccounts);
  const resolved: TradeOrder = {
    ...applied,
    accountNumber: input.accountNumber?.trim() || applied.accountNumber,
    accountTitle: input.accountTitle?.trim() || applied.accountTitle,
  };
  await mongoPut(`orders/${id}`, resolved);
  const nextOrders = deduplicateOrdersByNumber([resolved, ...cache.orders]);
  writeLocalCache({ orders: nextOrders });
  emitAllFromCache(readLocalCache());
  return resolved;
}

// ---- Daily Tasks / Task Bonus System ----
export interface DailyTaskStatusItem {
  task: DailyTaskDefinition;
  current: number;
  progressPct: number;
  completed: boolean;
  claimed: boolean;
  claimedAt?: string;
}

export function computeDailyTasksStatus(
  user: UserProfile,
  deposits: DepositRequest[]
): {
  totalUsdtDeposited: number;
  totalBuyOrdersCompleted: number;
  items: DailyTaskStatusItem[];
} {
  const userKey = sanitizePhoneKey(user.phone);
  const userUidUpper = (user.uid || user.userId || '').toUpperCase();

  let approvedUsdtTotal = 0;
  let approvedBuyOrdersCount = 0;

  for (const dep of deposits) {
    if (dep.deleted || dep.status !== 'approved') continue;
    const sameUser =
      sanitizePhoneKey(dep.userPhone) === userKey ||
      (userUidUpper && (dep.userUid || '').toUpperCase() === userUidUpper);
    if (!sameUser) continue;

    approvedBuyOrdersCount += 1;
    if (dep.mode === 'USDT (BEP-20)') {
      const usdtAmt =
        Number(dep.amountUsdt || 0) > 0
          ? Number(dep.amountUsdt)
          : Number(dep.amountPkr || 0) / FIXED_USDT_RATE_PKR;
      approvedUsdtTotal += usdtAmt;
    }
  }

  const totalUsdtDeposited = Math.round(approvedUsdtTotal * 100) / 100;
  const totalBuyOrdersCompleted = Math.max(Number(user.buyCount || 0), approvedBuyOrdersCount);
  const claims = user.dailyTasks || {};

  const items: DailyTaskStatusItem[] = DAILY_TASKS_CATALOG.map((task) => {
    const currentRaw =
      task.category === 'deposit_usdt' ? totalUsdtDeposited : totalBuyOrdersCompleted;
    const current = Math.min(task.target, currentRaw);
    const progressPct = Math.min(100, Math.round((currentRaw / task.target) * 100));
    const claimRec = claims[task.id];
    const claimed = Boolean(claimRec && claimRec.claimedAt);
    const completed = currentRaw >= task.target;
    return {
      task,
      current,
      progressPct,
      completed,
      claimed,
      claimedAt: claimRec?.claimedAt,
    };
  });

  return {
    totalUsdtDeposited,
    totalBuyOrdersCompleted,
    items,
  };
}

export async function claimDailyTaskReward(
  phone: string,
  taskId: string
): Promise<{ updatedUser: UserProfile; rewardPkr: number }> {
  const taskDef = DAILY_TASKS_CATALOG.find((t) => t.id === taskId);
  if (!taskDef) throw new Error('Task not found.');

  const cache = readLocalCache();
  const found = findUserEntryByPhone(cache.users, phone);
  if (!found) throw new Error('User account not found.');
  const { key: userKey, user: cachedUser } = found;

  beginUrgentMutation();
  try {
    const [remoteUser, remoteDeposits] = await Promise.all([
      mongoGet<UserProfile>(`users/${userKey}`).catch(() => null),
      cache.deposits.length > 0
        ? Promise.resolve(null)
        : mongoGet<Record<string, DepositRequest>>('deposits').catch(() => null),
    ]);
    const latest = remoteUser ? normalizeUserRecord(remoteUser, userKey) : cachedUser;
    const depList = remoteDeposits
      ? mapCollection(remoteDeposits).map(normalizeDepositRecord)
      : cache.deposits;

    if (latest.dailyTasks && latest.dailyTasks[taskId]?.claimedAt) {
      throw new Error('This task reward has already been claimed.');
    }

    const status = computeDailyTasksStatus(latest, depList);
    const item = status.items.find((i) => i.task.id === taskId);
    if (!item || !item.completed) {
      throw new Error(
        `Complete ${taskDef.target} ${taskDef.unitLabel} first to unlock ${taskDef.title}.`
      );
    }

    const now = new Date().toISOString();
    const today = getTodayDateKey();
    const rewardPkr = taskDef.rewardPkr;
    const newBalance = Math.round((Number(latest.balance || 0) + rewardPkr) * 100) / 100;
    const prevIncomeToday = latest.todaysIncomeDate === today ? Number(latest.todaysIncome || 0) : 0;
    const newTodaysIncome = Math.round((prevIncomeToday + rewardPkr) * 100) / 100;

    const claimRecord: DailyTaskClaimRecord = {
      taskId: taskDef.id,
      title: taskDef.title,
      rewardPkr,
      claimedAt: now,
    };
    const nextDailyTasks = {
      ...(latest.dailyTasks || {}),
      [taskDef.id]: claimRecord,
    };

    await Promise.all([
      mongoPatch(`users/${userKey}`, {
        balance: newBalance,
        availableBalance: newBalance,
        todaysIncome: newTodaysIncome,
        todaysIncomeDate: today,
      }),
      mongoPut(`users/${userKey}/dailyTasks/${taskDef.id}`, claimRecord),
      latest.uid
        ? mongoPut(`user_daily_tasks/${latest.uid}/${taskDef.id}`, claimRecord).catch(() => null)
        : Promise.resolve(null),
      appendBalanceRecord(
        latest.phone,
        {
          id: `rec-task-${taskDef.id}-${Date.now()}`,
          userPhone: latest.phone,
          userUid: latest.uid,
          type: 'task_bonus',
          category: 'Daily Task Bonus',
          title: `Task Reward · ${taskDef.title}`,
          note: `Claimed +${rewardPkr.toLocaleString()} PKR (${taskDef.title})`,
          status: 'Success',
          amount: rewardPkr,
          balanceAfter: newBalance,
          createdAt: now,
          updatedAt: now,
        },
        { skipCachePersist: true }
      ),
    ]);

    const updatedUser: UserProfile = {
      ...latest,
      rtdbKey: userKey,
      balance: newBalance,
      availableBalance: newBalance,
      todaysIncome: newTodaysIncome,
      todaysIncomeDate: today,
      dailyTasks: nextDailyTasks,
    };

    const nextCache = readLocalCache();
    nextCache.users[userKey] = updatedUser;
    writeLocalCache({ users: nextCache.users, balanceRecords: nextCache.balanceRecords });
    emitAllFromCache(nextCache, new Set<CacheSliceName>(['users', 'balanceRecords']));

    return { updatedUser, rewardPkr };
  } finally {
    endUrgentMutation();
  }
}

// ---- Per-User Complete Earnings & Withdrawal Breakdown (O(N) Indexed Lookups) ----
export interface UserWithdrawalSummary {
  todayWithdrawal: number;
  yesterdayWithdrawal: number;
  last30DaysWithdrawal: number;
  totalWithdrawal: number;
  todayWithdrawalCount: number;
  totalWithdrawalCount: number;
  todayDeposit: number;
  totalDeposit: number;
  todayDepositCount: number;
}

export interface UserEarningsSummary extends UserWithdrawalSummary {
  total: number;
  today: number;
  yesterday: number;
  last30Days: number;
  completedOrders: number;
}

const EARNING_RECORD_TYPES = new Set<BalanceRecord['type']>([
  'buy_bonus',
  'referral_commission',
  'referral_milestone',
  'daily_salary',
  'task_bonus',
]);

function resolveWithdrawalTimestampMs(rec: unknown): number {
  if (!rec || typeof rec !== 'object') return 0;
  const r = rec as Record<string, unknown>;
  const candidates = [
    r.completedAt,
    r.processedAt,
    r.approvedAt,
    r.paidAt,
    r.updatedAt,
    r.createdAt,
    r.timestamp,
    r.date,
  ];
  for (const val of candidates) {
    const ms = toTimestampMs(val);
    if (ms > 0) return ms;
  }
  return 0;
}

function isCompletedAutoSellStatus(status: unknown): boolean {
  const s = String(status || '').trim().toLowerCase();
  return s === 'success' || s === 'completed' || s === 'paid' || s === 'approved';
}

function isCompletedWithdrawalTxStatus(status: unknown): boolean {
  const s = String(status || '').trim().toLowerCase();
  return s === 'success' || s === 'completed' || s === 'paid' || s === 'approved';
}

export function computeUserWithdrawalSummaries(
  users: UserProfile[],
  autoSellOrders: AutoSellOrder[],
  transactions: BalanceRecord[] = [],
  deposits: DepositRequest[] = []
): Map<string, UserWithdrawalSummary> {
  const result = new Map<string, UserWithdrawalSummary>();

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yesterdayStart = todayStart - 86_400_000;
  const last30Start = todayStart - 30 * 86_400_000;

  const phoneByUid = new Map<string, string>();
  for (const u of users) {
    const pKey = sanitizePhoneKey(u.phone);
    if (!pKey) continue;
    if (u.uid) phoneByUid.set(u.uid.trim().toUpperCase(), pKey);
    result.set(pKey, {
      todayWithdrawal: 0,
      yesterdayWithdrawal: 0,
      last30DaysWithdrawal: 0,
      totalWithdrawal: 0,
      todayWithdrawalCount: 0,
      totalWithdrawalCount: 0,
      todayDeposit: 0,
      totalDeposit: 0,
      todayDepositCount: 0,
    });
  }

  const seenOrderIds = new Set<string>();
  const seenTxIds = new Set<string>();
  const seenDepositIds = new Set<string>();

  const addWithdrawal = (pKey: string, amt: number, ms: number) => {
    if (!pKey || amt <= 0) return;
    const entry = result.get(pKey);
    if (!entry) return;
    entry.totalWithdrawal += amt;
    entry.totalWithdrawalCount += 1;
    if (ms >= todayStart) {
      entry.todayWithdrawal += amt;
      entry.todayWithdrawalCount += 1;
    } else if (ms >= yesterdayStart && ms < todayStart) {
      entry.yesterdayWithdrawal += amt;
    }
    if (ms >= last30Start) {
      entry.last30DaysWithdrawal += amt;
    }
  };

  const addDeposit = (pKey: string, amt: number, ms: number) => {
    if (!pKey || amt <= 0) return;
    const entry = result.get(pKey);
    if (!entry) return;
    entry.totalDeposit += amt;
    if (ms >= todayStart) {
      entry.todayDeposit += amt;
      entry.todayDepositCount += 1;
    }
  };

  // 1. Primary source: Completed / Paid AutoSell & Withdraw orders (auto_sell_orders)
  for (const o of autoSellOrders) {
    if (!o || o.deleted) continue;
    if (!isCompletedAutoSellStatus(o.status)) continue;
    const oid = String(o.id || '').trim();
    if (oid) {
      if (seenOrderIds.has(oid)) continue;
      seenOrderIds.add(oid);
    }
    const amt = Math.abs(Number(o.amountPkr || 0));
    if (amt <= 0) continue;
    const pKey =
      sanitizePhoneKey(o.sellerPhone) ||
      (o.sellerUid ? phoneByUid.get(o.sellerUid.trim().toUpperCase()) || '' : '');
    const ms = resolveWithdrawalTimestampMs(o);
    addWithdrawal(pKey, amt, ms);
  }

  // 2. Primary source: Approved / Paid Deposits & sell-type DepositRequest rows
  for (const d of deposits) {
    if (!d || d.deleted) continue;
    const statusLower = String(d.status || '').trim().toLowerCase();
    if (
      statusLower !== 'approved' &&
      statusLower !== 'success' &&
      statusLower !== 'paid' &&
      statusLower !== 'completed'
    ) {
      continue;
    }
    const amt = Math.abs(Number(d.amountPkr || 0));
    if (amt <= 0) continue;
    const pKey =
      sanitizePhoneKey(d.userPhone) ||
      (d.userUid ? phoneByUid.get(d.userUid.trim().toUpperCase()) || '' : '');
    const ms = resolveWithdrawalTimestampMs(d);

    if (d.requestType === 'sell') {
      const linkedOrderId = String(d.orderId || d.id || '').trim();
      if (linkedOrderId) {
        if (seenOrderIds.has(linkedOrderId)) continue;
        seenOrderIds.add(linkedOrderId);
      }
      addWithdrawal(pKey, amt, ms);
    } else {
      const depId = String(d.id || '').trim();
      if (depId) {
        if (seenDepositIds.has(depId)) continue;
        seenDepositIds.add(depId);
      }
      addDeposit(pKey, amt, ms);
    }
  }

  // 3. Fallback source: Completed withdrawal & buy_principal transactions not already counted
  for (const tx of transactions) {
    if (!tx) continue;
    const txId = String(tx.id || '').trim();
    if (txId) {
      if (seenTxIds.has(txId)) continue;
      seenTxIds.add(txId);
    }
    if (!isCompletedWithdrawalTxStatus(tx.status)) continue;
    const typeLower = String(tx.type || '').trim().toLowerCase();
    const pKey =
      sanitizePhoneKey(tx.userPhone) ||
      (tx.userUid ? phoneByUid.get(tx.userUid.trim().toUpperCase()) || '' : '');
    const ms = resolveWithdrawalTimestampMs(tx);

    if (typeLower === 'auto_sell_deduct' || typeLower === 'withdraw' || typeLower === 'withdrawal') {
      const linkedOrderId = String(tx.orderId || '').trim();
      if (linkedOrderId) {
        if (seenOrderIds.has(linkedOrderId)) continue;
        seenOrderIds.add(linkedOrderId);
      }
      const amt = Math.abs(Number(tx.orderAmount ?? tx.amount ?? 0));
      if (amt > 0) addWithdrawal(pKey, amt, ms);
    } else if (typeLower === 'buy_principal') {
      const linkedDepId = String(tx.depositId || tx.orderId || txId).trim();
      if (linkedDepId) {
        if (seenDepositIds.has(linkedDepId)) continue;
        seenDepositIds.add(linkedDepId);
      }
      const amt = Math.abs(Number(tx.orderAmount ?? tx.amount ?? 0));
      if (amt > 0) addDeposit(pKey, amt, ms);
    }
  }

  for (const entry of result.values()) {
    entry.todayWithdrawal = Math.round(entry.todayWithdrawal * 100) / 100;
    entry.yesterdayWithdrawal = Math.round(entry.yesterdayWithdrawal * 100) / 100;
    entry.last30DaysWithdrawal = Math.round(entry.last30DaysWithdrawal * 100) / 100;
    entry.totalWithdrawal = Math.round(entry.totalWithdrawal * 100) / 100;
    entry.todayDeposit = Math.round(entry.todayDeposit * 100) / 100;
    entry.totalDeposit = Math.round(entry.totalDeposit * 100) / 100;
  }

  return result;
}

export function computeTodaysWithdrawal(
  user: UserProfile,
  autoSellOrders: AutoSellOrder[],
  balanceRecords: BalanceRecord[] = []
): UserWithdrawalSummary {
  const map = computeUserWithdrawalSummaries([user], autoSellOrders, balanceRecords, []);
  return (
    map.get(sanitizePhoneKey(user.phone)) || {
      todayWithdrawal: 0,
      yesterdayWithdrawal: 0,
      last30DaysWithdrawal: 0,
      totalWithdrawal: 0,
      todayWithdrawalCount: 0,
      totalWithdrawalCount: 0,
      todayDeposit: 0,
      totalDeposit: 0,
      todayDepositCount: 0,
    }
  );
}

export function computeUserEarningsSummaries(
  users: UserProfile[],
  transactions: BalanceRecord[],
  deposits: DepositRequest[],
  autoSellOrders: AutoSellOrder[] = []
): Map<string, UserEarningsSummary> {
  const result = new Map<string, UserEarningsSummary>();
  const withdrawalMap = computeUserWithdrawalSummaries(
    users,
    autoSellOrders,
    transactions,
    deposits
  );

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yesterdayStart = todayStart - 86_400_000;
  const last30Start = todayStart - 30 * 86_400_000;

  const phoneByUid = new Map<string, string>();
  for (const u of users) {
    const pKey = sanitizePhoneKey(u.phone);
    if (u.uid) phoneByUid.set(u.uid.toUpperCase(), pKey);
    const w = withdrawalMap.get(pKey) || {
      todayWithdrawal: 0,
      yesterdayWithdrawal: 0,
      last30DaysWithdrawal: 0,
      totalWithdrawal: 0,
      todayWithdrawalCount: 0,
      totalWithdrawalCount: 0,
      todayDeposit: 0,
      totalDeposit: 0,
      todayDepositCount: 0,
    };
    result.set(pKey, {
      total: 0,
      today: 0,
      yesterday: 0,
      last30Days: 0,
      completedOrders: Number(u.buyCount || 0),
      ...w,
    });
  }

  const approvedCountByPhone = new Map<string, number>();
  for (const d of deposits) {
    if (d.deleted || d.status !== 'approved') continue;
    const pKey =
      sanitizePhoneKey(d.userPhone) ||
      (d.userUid ? phoneByUid.get(d.userUid.toUpperCase()) || '' : '');
    if (!pKey) continue;
    approvedCountByPhone.set(pKey, (approvedCountByPhone.get(pKey) || 0) + 1);
  }

  for (const [pKey, count] of approvedCountByPhone.entries()) {
    const cur = result.get(pKey);
    if (cur && count > cur.completedOrders) {
      cur.completedOrders = count;
    }
  }

  const seenTxIds = new Set<string>();
  for (const tx of transactions) {
    if (!tx || (tx.id && seenTxIds.has(tx.id))) continue;
    if (tx.id) seenTxIds.add(tx.id);
    if (!EARNING_RECORD_TYPES.has(tx.type)) continue;
    if (tx.status && tx.status !== 'Success') continue;
    const amt = Number(tx.amount || 0);
    if (amt <= 0) continue;

    const pKey =
      sanitizePhoneKey(tx.userPhone) ||
      (tx.userUid ? phoneByUid.get(tx.userUid.toUpperCase()) || '' : '');
    if (!pKey) continue;
    const entry = result.get(pKey);
    if (!entry) continue;

    const ms = toTimestampMs(tx.createdAt);
    entry.total += amt;
    if (ms >= todayStart) {
      entry.today += amt;
    } else if (ms >= yesterdayStart && ms < todayStart) {
      entry.yesterday += amt;
    }
    if (ms >= last30Start) {
      entry.last30Days += amt;
    }
  }

  for (const u of users) {
    const pKey = sanitizePhoneKey(u.phone);
    const entry = result.get(pKey);
    if (!entry) continue;
    const minTotalFromProfile =
      Number(u.buyBonusTotal || 0) + Number(u.referralEarnings || 0);
    if (entry.total === 0 && minTotalFromProfile > 0) {
      entry.total = minTotalFromProfile;
      entry.last30Days = Math.max(entry.last30Days, minTotalFromProfile);
    }
    const todayKey = getTodayDateKey();
    if (u.todaysIncomeDate === todayKey && Number(u.todaysIncome || 0) > entry.today) {
      entry.today = Number(u.todaysIncome || 0);
    }
    entry.total = Math.round(entry.total * 100) / 100;
    entry.today = Math.round(entry.today * 100) / 100;
    entry.yesterday = Math.round(entry.yesterday * 100) / 100;
    entry.last30Days = Math.round(entry.last30Days * 100) / 100;
  }

  return result;
}

// ---- Soft Delete -> "Deleted" Section & Restore/Undelete ----
export type SoftDeletableKind = 'user' | 'order' | 'auto_sell' | 'deposit' | 'tutorial';

function nodePathForKind(kind: SoftDeletableKind, id: string): string {
  switch (kind) {
    case 'user': {
      const cache = readLocalCache();
      const entry = findUserEntryByPhone(cache.users, id);
      if (entry?.user.rtdbNodePath) return entry.user.rtdbNodePath;
      if (entry) return `users/${entry.key}`;
      return `users/${sanitizePhoneKey(id)}`;
    }
    case 'order': {
      const cache = readLocalCache();
      const ord = cache.orders.find((o) => o.id === id);
      return `${ord?.sourceCollection || 'orders'}/${id}`;
    }
    case 'auto_sell':
      return `auto_sell_orders/${id}`;
    case 'deposit':
      return `deposits/${id}`;
    case 'tutorial':
      return `tutorials/${id}`;
  }
}

function applyDeletedFlagToCache(
  kind: SoftDeletableKind,
  id: string,
  deleted: boolean,
  deletedAt?: string
): void {
  const cache = readLocalCache();
  if (kind === 'user') {
    const entry = findUserEntryByPhone(cache.users, id);
    const key = entry?.key || sanitizePhoneKey(id);
    if (cache.users[key]) {
      cache.users[key] = { ...cache.users[key], deleted, deletedAt };
    }
    const norm = normalizeMobileNumber(entry?.user.phone || id) || sanitizePhoneKey(id);
    if (!deleted) {
      cache.deletedUsers = (cache.deletedUsers || []).filter(
        (d) =>
          d.id !== id &&
          d.id !== key &&
          d.phone !== id &&
          d.phone !== norm &&
          !matchesNormalizedMobile(d.phone, norm)
      );
    }
  } else if (kind === 'order') {
    const idx = cache.orders.findIndex((o) => o.id === id);
    if (idx >= 0) cache.orders[idx] = { ...cache.orders[idx], deleted, deletedAt };
  } else if (kind === 'auto_sell') {
    const idx = cache.autoSellOrders.findIndex((a) => a.id === id);
    if (idx >= 0) cache.autoSellOrders[idx] = { ...cache.autoSellOrders[idx], deleted, deletedAt };
  } else if (kind === 'deposit') {
    const idx = cache.deposits.findIndex((d) => d.id === id);
    if (idx >= 0) cache.deposits[idx] = { ...cache.deposits[idx], deleted, deletedAt };
  } else if (kind === 'tutorial') {
    const idx = cache.tutorials.findIndex((t) => t.id === id);
    if (idx >= 0) cache.tutorials[idx] = { ...cache.tutorials[idx], deleted, deletedAt };
  }
  writeLocalCache(cache);
  emitAllFromCache(cache);
}

export async function softDeleteEntity(kind: SoftDeletableKind, id: string): Promise<void> {
  const path = nodePathForKind(kind, id);
  const now = new Date().toISOString();
  await mongoPatch(path, {
    deleted: true,
    deletedAt: now,
  });
  if (kind === 'user') {
    const cache = readLocalCache();
    const entry = findUserEntryByPhone(cache.users, id);
    const normalized =
      normalizeMobileNumber(entry?.user.phone || id) || sanitizePhoneKey(id);
    if (normalized) {
      await mongoPut(`deleted_users/${normalized}`, {
        phone: normalized,
        uid: entry?.user.uid || '',
        wallets: entry ? getUserPayoutWallets(entry.user) : [],
        deletedAt: now,
      }).catch(() => null);
    }
  }
  applyDeletedFlagToCache(kind, id, true, now);
}

export async function restoreEntity(kind: SoftDeletableKind, id: string): Promise<void> {
  if (kind === 'user') {
    const cache = readLocalCache();
    const entry = findUserEntryByPhone(cache.users, id);
    const delRec = (cache.deletedUsers || []).find(
      (d) =>
        d.id === id ||
        d.phone === id ||
        matchesNormalizedMobile(d.phone, id)
    );
    if (entry) {
      const path = nodePathForKind('user', id);
      await mongoPatch(path, {
        deleted: false,
        deletedAt: null,
      });
    }
    const normalized =
      normalizeMobileNumber(entry?.user.phone || delRec?.phone || id) || sanitizePhoneKey(id);
    const deleteTasks: Promise<unknown>[] = [];
    if (normalized) {
      deleteTasks.push(mongoDelete(`deleted_users/${normalized}`).catch(() => null));
      deleteTasks.push(mongoDelete(`deletedUsers/${normalized}`).catch(() => null));
    }
    if (delRec?.id && delRec.id !== normalized) {
      deleteTasks.push(
        mongoDelete(`${delRec.sourceCollection || 'deleted_users'}/${delRec.id}`).catch(() => null)
      );
    }
    await Promise.all(deleteTasks);
    applyDeletedFlagToCache('user', id, false, undefined);
    return;
  }
  const path = nodePathForKind(kind, id);
  await mongoPatch(path, {
    deleted: false,
    deletedAt: null,
  });
  applyDeletedFlagToCache(kind, id, false, undefined);
}

export async function permanentlyDeleteEntity(
  kind: SoftDeletableKind,
  id: string
): Promise<void> {
  if (kind === 'user') {
    const cache = readLocalCache();
    const entry = findUserEntryByPhone(cache.users, id);
    const delRec = (cache.deletedUsers || []).find(
      (d) => d.id === id || d.phone === id || matchesNormalizedMobile(d.phone, id)
    );
    const normalized =
      normalizeMobileNumber(entry?.user.phone || delRec?.phone || id) || sanitizePhoneKey(id);
    if (entry) {
      if (normalized) {
        await mongoPut(`deleted_users/${normalized}`, {
          phone: normalized,
          uid: entry.user.uid || '',
          wallets: getUserPayoutWallets(entry.user),
          deletedAt: new Date().toISOString(),
          permanent: true,
        }).catch(() => null);
      }
      const path = nodePathForKind('user', id);
      await mongoDelete(path);
      delete cache.users[entry.key];
    } else if (delRec) {
      await mongoDelete(`${delRec.sourceCollection || 'deleted_users'}/${delRec.id}`).catch(
        () => null
      );
    }
    cache.deletedUsers = (cache.deletedUsers || []).filter(
      (d) =>
        d.id !== id &&
        d.phone !== id &&
        (!normalized || (d.id !== normalized && !matchesNormalizedMobile(d.phone, normalized)))
    );
    writeLocalCache(cache);
    emitAllFromCache(cache);
    return;
  }
  const path = nodePathForKind(kind, id);
  await mongoDelete(path);
  const cache = readLocalCache();
  if (kind === 'order') {
    cache.orders = cache.orders.filter((o) => o.id !== id);
  } else if (kind === 'auto_sell') {
    cache.autoSellOrders = cache.autoSellOrders.filter((a) => a.id !== id);
  } else if (kind === 'deposit') {
    cache.deposits = cache.deposits.filter((d) => d.id !== id);
  } else if (kind === 'tutorial') {
    cache.tutorials = cache.tutorials.filter((t) => t.id !== id);
  }
  writeLocalCache(cache);
  emitAllFromCache(cache);
}

export function getCachedEntitiesIncludingDeleted(): {
  users: UserProfile[];
  deletedUsers: DeletedUserRecord[];
  orders: TradeOrder[];
  buyCatalogOrders: TradeOrder[];
  autoSellOrders: AutoSellOrder[];
  deposits: DepositRequest[];
  tutorials: Tutorial[];
  transactions: BalanceRecord[];
  userEditLogs: UserEditLog[];
} {
  const cache = readLocalCache();
  return {
    users: Object.values(cache.users),
    deletedUsers: (cache.deletedUsers || []).slice(),
    orders: cache.orders,
    buyCatalogOrders: cache.buyCatalogOrders || [],
    autoSellOrders: cache.autoSellOrders,
    deposits: cache.deposits,
    tutorials: cache.tutorials,
    transactions: cache.transactions || [],
    userEditLogs: (cache.userEditLogs || []).slice(),
  };
}

let inFlightAdminFetch: Promise<{
  users: UserProfile[];
  deletedUsers: DeletedUserRecord[];
  orders: TradeOrder[];
  buyCatalogOrders: TradeOrder[];
  autoSellOrders: AutoSellOrder[];
  deposits: DepositRequest[];
  tutorials: Tutorial[];
  transactions: BalanceRecord[];
  userEditLogs: UserEditLog[];
}> | null = null;

export async function fetchAllEntitiesIncludingDeleted(options?: {
  quiet?: boolean;
}): Promise<{
  users: UserProfile[];
  deletedUsers: DeletedUserRecord[];
  orders: TradeOrder[];
  buyCatalogOrders: TradeOrder[];
  autoSellOrders: AutoSellOrder[];
  deposits: DepositRequest[];
  tutorials: Tutorial[];
  transactions: BalanceRecord[];
  userEditLogs: UserEditLog[];
}> {
  if (options?.quiet && (activeMutationsCount > 0 || Date.now() - lastMutationAt < 3000)) {
    return getCachedEntitiesIncludingDeleted();
  }
  if (inFlightAdminFetch) return inFlightAdminFetch;

  let backgroundController: AbortController | null = null;
  if (options?.quiet) {
    backgroundController = new AbortController();
    activeBackgroundPollController = backgroundController;
  }
  const reqOpts = backgroundController
    ? { timeoutMs: DB_BULK_TIMEOUT_MS, signal: backgroundController.signal }
    : { timeoutMs: DB_BULK_TIMEOUT_MS };

  inFlightAdminFetch = (async () => {
    const fetched = await fetchMongoSnapshot(reqOpts, { includeDeletedUsers: true });
    if (backgroundController && backgroundController.signal.aborted) {
      return getCachedEntitiesIncludingDeleted();
    }
    const cache = readLocalCache();
    const settings = fetched.settings ? normalizeSettings(fetched.settings) : cache.settings;
    const usersMap = normalizeUsersMap(fetched.users, 'users');
    const deletedUsers = normalizeDeletedUsersMap(fetched.deleted_users, 'deleted_users');

    const hydrated = hydrateSnapshotCollections(
      fetched,
      cache.usedPaymentScreenshots || {},
      cache.balanceRecords
    );

    const tutorials = mapCollection(fetched.tutorials);
    const userEditLogs = mapCollection(fetched.user_edit_logs)
      .map(normalizeUserEditLogRecord)
      .sort((a, b) => toTimestampMs(b.timestamp) - toTimestampMs(a.timestamp));

    const nextCache: LocalCacheShape = {
      ...cache,
      settings,
      users: usersMap,
      deletedUsers,
      orders: hydrated.orders,
      buyCatalogOrders: hydrated.buyCatalogOrders,
      autoSellOrders: hydrated.autoSellOrders,
      deposits: hydrated.deposits,
      tutorials,
      transactions: hydrated.transactions,
      balanceRecords: hydrated.balanceRecordsByPhone,
      usedPaymentScreenshots: hydrated.usedPaymentScreenshots,
      userEditLogs,
    };

    writeLocalCache(nextCache);
    emitAllFromCache(nextCache);

    return {
      users: Object.values(nextCache.users),
      deletedUsers: nextCache.deletedUsers || [],
      orders: nextCache.orders,
      buyCatalogOrders: nextCache.buyCatalogOrders,
      autoSellOrders: nextCache.autoSellOrders,
      deposits: nextCache.deposits,
      tutorials: nextCache.tutorials,
      transactions: nextCache.transactions,
      userEditLogs: nextCache.userEditLogs,
    };
  })().finally(() => {
    if (backgroundController && activeBackgroundPollController === backgroundController) {
      activeBackgroundPollController = null;
    }
    inFlightAdminFetch = null;
  });

  return inFlightAdminFetch;
}

export function getCachedUsersSnapshot(): UserProfile[] {
  return lastPolledUsers.length ? lastPolledUsers : Object.values(readLocalCache().users);
}

export async function fetchDeferredMediaUrl(mediaToken: string): Promise<string> {
  return fetchDeferredMediaDirect(mediaToken);
}

// ---- Image Compression Utility for Payment Screenshots & Hero Image Upload ----
export function compressImageFileToDataUrl(
  file: File,
  maxDimension = 960,
  quality = 0.72
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
