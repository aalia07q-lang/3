export type CustomerTab = 'home' | 'buy' | 'invite' | 'sell' | 'mine' | 'tasks';

export type PkrRangeId =
  | '500-2k'
  | '2k-5k'
  | '5k-10k'
  | '10k-25k'
  | '25k+';

export interface PkrRangeConfig {
  id: PkrRangeId;
  label: string;
  min: number;
  max: number;
}

export const PKR_ORDER_RANGES: PkrRangeConfig[] = [
  { id: '500-2k', label: '500 - 2K', min: 501, max: 2000 },
  { id: '2k-5k', label: '2K - 5K', min: 2001, max: 5000 },
  { id: '5k-10k', label: '5K - 10K', min: 5001, max: 10000 },
  { id: '10k-25k', label: '10K - 25K', min: 10001, max: 25000 },
  { id: '25k+', label: '25K+', min: 25001, max: 1000000 },
];

export const DEFAULT_WHATSAPP_CHANNEL_URL =
  'https://whatsapp.com/channel/0029VbEdQQL4o7qN4bKtEN3Z';

export const MIN_PKR_DEPOSIT = 500;
export const MIN_PKR_SELL = 500;
export const USER_SELL_MIN_BALANCE_EXCLUSIVE = 1000;
export const ADMIN_CUSTOM_SELL_MIN_PKR = 100;
export const MIN_USDT_DEPOSIT = 25;
export const MAX_PAYOUT_WALLETS = 5;

export const REFERRAL_QUALIFY_WINDOW_MS = 3 * 24 * 60 * 60 * 1000; // 72 hours (3 days)
export const REFERRAL_TARGET_ORDERS = 30;
export const REFERRAL_MILESTONE_PKR: Record<1 | 2 | 3, number> = {
  1: 2000,
  2: 1000,
  3: 500,
};

export const CLAIM_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes (900 seconds)
export const PRESENCE_ONLINE_WINDOW_MS = 150 * 1000; // 2.5 minutes active window
export const AUTO_CANCEL_TIMEOUT_REASON =
  'Auto-cancelled: Screenshot and details not submitted within 15 minutes';
export const DUPLICATE_SCREENSHOT_REASON =
  'Duplicate payment screenshot — Already Submitted';

export interface UsedPaymentScreenshotRecord {
  hash: string;
  rawFileHash?: string;
  pixelHash?: string;
  metaSignature?: string;
  userPhone: string;
  userUid: string;
  orderId?: string;
  depositId?: string;
  mode?: string;
  amountPkr?: number;
  tid?: string;
  createdAt: string;
  duplicateAttemptsCount?: number;
  lastDuplicateAttemptAt?: string;
  lastDuplicateAttemptByUid?: string;
  lastDuplicateAttemptByPhone?: string;
}

export interface DailyTaskDefinition {
  id: string;
  category: 'deposit_usdt' | 'buy_orders';
  title: string;
  subtitle: string;
  target: number;
  unitLabel: string;
  rewardPkr: number;
}

export const DAILY_TASKS_CATALOG: DailyTaskDefinition[] = [
  {
    id: 'deposit_usdt_50',
    category: 'deposit_usdt',
    title: 'Deposit 50 USDT',
    subtitle: 'Complete 50 USDT (BEP-20) verified deposits',
    target: 50,
    unitLabel: 'USDT',
    rewardPkr: 350,
  },
  {
    id: 'deposit_usdt_100',
    category: 'deposit_usdt',
    title: 'Deposit 100 USDT',
    subtitle: 'Complete 100 USDT (BEP-20) verified deposits',
    target: 100,
    unitLabel: 'USDT',
    rewardPkr: 750,
  },
  {
    id: 'deposit_usdt_300',
    category: 'deposit_usdt',
    title: 'Deposit 300 USDT',
    subtitle: 'Complete 300 USDT (BEP-20) verified deposits',
    target: 300,
    unitLabel: 'USDT',
    rewardPkr: 2200,
  },
  {
    id: 'deposit_usdt_500',
    category: 'deposit_usdt',
    title: 'Deposit 500 USDT',
    subtitle: 'Complete 500 USDT (BEP-20) verified deposits',
    target: 500,
    unitLabel: 'USDT',
    rewardPkr: 4000,
  },
  {
    id: 'deposit_usdt_1000',
    category: 'deposit_usdt',
    title: 'Deposit 1000 USDT',
    subtitle: 'Complete 1,000 USDT (BEP-20) verified deposits',
    target: 1000,
    unitLabel: 'USDT',
    rewardPkr: 8500,
  },
  {
    id: 'buy_orders_10',
    category: 'buy_orders',
    title: '"Buy" 10 orders',
    subtitle: 'Complete 10 verified Buy orders (Success)',
    target: 10,
    unitLabel: 'orders',
    rewardPkr: 300,
  },
  {
    id: 'buy_orders_20',
    category: 'buy_orders',
    title: '"Buy" 20 orders',
    subtitle: 'Complete 20 verified Buy orders (Success)',
    target: 20,
    unitLabel: 'orders',
    rewardPkr: 700,
  },
  {
    id: 'buy_orders_30',
    category: 'buy_orders',
    title: '"Buy" 30 orders',
    subtitle: 'Complete 30 verified Buy orders (Success)',
    target: 30,
    unitLabel: 'orders',
    rewardPkr: 1350,
  },
  {
    id: 'buy_orders_50',
    category: 'buy_orders',
    title: '"Buy" 50 orders',
    subtitle: 'Complete 50 verified Buy orders (Success)',
    target: 50,
    unitLabel: 'orders',
    rewardPkr: 2600,
  },
];

export interface DailyTaskClaimRecord {
  taskId: string;
  title: string;
  rewardPkr: number;
  claimedAt: string;
}

export interface BuyRewardTier {
  label: string;
  min: number;
  max: number | null;
  ratePercent: number;
}

export const BUY_REWARD_TIERS: BuyRewardTier[] = [
  { label: 'Below 1,000 PKR', min: 0, max: 999.99, ratePercent: 2.0 },
  { label: '1,000 – 5,000 PKR', min: 1000, max: 5000, ratePercent: 2.5 },
  { label: '5,001 – 15,000 PKR', min: 5001, max: 15000, ratePercent: 3.0 },
  { label: '15,001 – 50,000 PKR', min: 15001, max: 50000, ratePercent: 3.5 },
  { label: 'Above 50,000 PKR', min: 50000.01, max: null, ratePercent: 4.0 },
];

export function getBuyRewardRate(amountPkr: number): number {
  const amt = Number(amountPkr) || 0;
  if (amt < 1000) return 2.0;
  if (amt <= 5000) return 2.5;
  if (amt <= 15000) return 3.0;
  if (amt <= 50000) return 3.5;
  return 4.0;
}

export function calculateBuyReward(amountPkr: number): {
  principal: number;
  ratePercent: number;
  rewardPkr: number;
  totalCreditPkr: number;
} {
  const principal = Math.max(0, Number(amountPkr) || 0);
  const ratePercent = getBuyRewardRate(principal);
  const rewardPkr = Math.round(principal * (ratePercent / 100) * 100) / 100;
  const totalCreditPkr = Math.round((principal + rewardPkr) * 100) / 100;
  return { principal, ratePercent, rewardPkr, totalCreditPkr };
}

export function calculateUsdtDepositReward(
  amountUsdt: number,
  usdtRate = 299
): {
  amountUsdt: number;
  principalPkr: number;
  ratePercent: number;
  baseRewardPkr: number;
  extraBonusUsdt: number;
  extraBonusPkr: number;
  rewardPkr: number;
  totalCreditPkr: number;
} {
  const cleanUsdt = Math.max(0, Number(amountUsdt) || 0);
  const rate = Number(usdtRate) > 0 ? Number(usdtRate) : 299;
  const principalPkr = Math.round(cleanUsdt * rate * 100) / 100;
  const base = calculateBuyReward(principalPkr);
  const extraBonusUsdt = cleanUsdt >= 100 ? 4 : 0;
  const extraBonusPkr = Math.round(extraBonusUsdt * rate * 100) / 100;
  const rewardPkr = Math.round((base.rewardPkr + extraBonusPkr) * 100) / 100;
  const totalCreditPkr = Math.round((principalPkr + rewardPkr) * 100) / 100;
  return {
    amountUsdt: cleanUsdt,
    principalPkr,
    ratePercent: base.ratePercent,
    baseRewardPkr: base.rewardPkr,
    extraBonusUsdt,
    extraBonusPkr,
    rewardPkr,
    totalCreditPkr,
  };
}

export function matchPkrRangeId(amountPkr: number): PkrRangeId {
  const amt = Number(amountPkr) || 0;
  if (amt <= 2000) return '500-2k';
  if (amt <= 5000) return '2k-5k';
  if (amt <= 10000) return '5k-10k';
  if (amt <= 25000) return '10k-25k';
  return '25k+';
}

export interface PkrWalletInfo {
  walletType:
    | 'JazzCash'
    | 'Easypaisa'
    | 'SadaPay'
    | 'NayaPay'
    | 'Meezan Bank'
    | 'Bank Transfer'
    | (string & {});
  accountTitle: string;
  accountNumber: string;
  bankName?: string;
  connectedAt?: string;
}

export interface PayoutWallet extends PkrWalletInfo {
  id: string;
  isOnline: boolean;
}

export interface UserProfile {
  phone: string;
  uid: string;
  userId?: string;
  rtdbKey?: string;
  rtdbNodePath?: string;
  myInviteCode: string;
  invitedBy?: string;
  referredBy?: string;
  password?: string;
  fullName?: string;
  username?: string;
  balance: number;
  availableBalance?: number;
  purchaseAmount: number;
  saleAmount: number;
  collectionAmount?: number;
  buyBonusTotal?: number;
  referralEarnings?: number;
  todaysIncome?: number;
  todaysIncomeDate?: string;
  todaysIncomeManualDate?: string;
  buyCount: number;
  isOnline?: boolean;
  lastActiveAt?: string;
  presenceOnline?: boolean;
  blocked?: boolean;
  status?: 'active' | 'blocked' | 'suspended';
  isAdmin?: boolean;
  role?: 'admin' | 'user';
  canBypassMaintenance?: boolean;
  adminGrantedAt?: string;
  adminNotes?: string;
  pkrWallet?: PkrWalletInfo | null;
  wallets?: PayoutWallet[];
  usdtAddress?: string;
  dailyTasks?: Record<string, DailyTaskClaimRecord>;
  autoSellEnabled?: boolean;
  autoSellStartedAt?: string;
  autoSellNextTriggerAt?: number;
  autoSellCooldownUntil?: number;
  autoSellCycleCount?: number;
  qualifiedValid?: boolean;
  qualifiedValidAt?: string;
  milestonesAwarded?: boolean;
  hasPostMaintenanceFirstDeposit?: boolean;
  lastMaintenanceCycleDeposit?: string;
  postMaintenanceDepositAt?: string;
  createdAt: string;
  deleted?: boolean;
  deletedAt?: string;
}

export interface DeletedUserRecord {
  id: string;
  phone: string;
  uid?: string;
  deletedAt?: string;
  permanent?: boolean;
  sourceCollection?: string;
}

export function isUserBlocked(user: UserProfile | null | undefined): boolean {
  if (!user) return false;
  return Boolean(user.blocked) || user.status === 'blocked' || user.status === 'suspended';
}

export function isPromotedAdmin(user: UserProfile | null | undefined): boolean {
  if (!user || user.deleted || isUserBlocked(user)) return false;
  return Boolean(
    user.isAdmin === true || user.role === 'admin' || user.canBypassMaintenance === true
  );
}

export interface TradeOrder {
  id: string;
  orderNumber?: string;
  sourceCollection?: string;
  type: 'buy' | 'sell';
  currency: 'PKR' | 'USDT';
  amount: number;
  usdtAmount?: number;
  rate?: number;
  rangeId?: PkrRangeId;
  walletTag: string;
  accountTitle?: string;
  accountNumber?: string;
  bankName?: string;
  sellerPhone?: string;
  sellerUid?: string;
  sellerName?: string;
  sellerUsername?: string;
  isAutoSell?: boolean;
  isAdminCatalog?: boolean;
  customBonusNote?: string;
  active: boolean;
  status: 'available' | 'claimed' | 'paid' | 'completed' | 'Success' | 'cancelled';
  cancelReason?: string;
  claimedBy?: string;
  claimedByUid?: string;
  claimedAt?: string;
  claimExpiresAt?: number | string;
  depositId?: string;
  paymentProofUrl?: string;
  paymentTxId?: string;
  screenshotHash?: string;
  hasCompleteProof?: boolean;
  paidAt?: string;
  completedAt?: string;
  createdAt: string;
  deleted?: boolean;
  deletedAt?: string;
  isSyntheticPool?: boolean;
}

export interface AutoSellOrder {
  id: string;
  orderNumber?: string;
  sourceCollection?: string;
  sellerPhone: string;
  sellerUid: string;
  sellerName?: string;
  sellerUsername?: string;
  amountPkr: number;
  walletTag: string;
  accountTitle: string;
  accountNumber: string;
  bankName?: string;
  rangeId: PkrRangeId;
  status:
    | 'Pending'
    | 'pending'
    | 'live'
    | 'processing'
    | 'claimed'
    | 'paid'
    | 'Paid'
    | 'completed'
    | 'Success'
    | 'cancelled'
    | 'rejected';
  cancelReason?: string;
  claimedBy?: string;
  claimedByUid?: string;
  paymentProofUrl?: string;
  paymentTxId?: string;
  createdAt: string;
  updatedAt?: string;
  completedAt?: string;
  paidAt?: string;
  deleted?: boolean;
  deletedAt?: string;
}

export interface SellItem {
  id: string;
  title: string;
  walletType: string;
  minAmount: number;
  maxAmount: number;
  rate: number;
  active: boolean;
  deleted?: boolean;
  deletedAt?: string;
}

export interface DepositRequest {
  id: string;
  orderNumber?: string;
  userPhone: string;
  userUid: string;
  requestType?: 'buy' | 'sell' | 'usdt_deposit';
  orderId?: string;
  mode: 'PKR' | 'USDT (BEP-20)';
  amountPkr: number;
  amountUsdt?: number;
  rewardPercent: number;
  baseRewardPkr?: number;
  extraBonusUsdt?: number;
  extraBonusPkr?: number;
  rewardPkr: number;
  tid: string;
  screenshotUrl?: string;
  screenshotHash?: string;
  proofSubmitted?: boolean;
  hasCompleteProof?: boolean;
  walletInfo?: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  cancelReason?: string;
  claimedAt?: string;
  claimExpiresAt?: number | string;
  createdAt: string;
  paidAt?: string;
  processedAt?: string;
  deleted?: boolean;
  deletedAt?: string;
}

export interface BalanceRecord {
  id: string;
  userPhone: string;
  type:
    | 'signup_bonus'
    | 'buy_principal'
    | 'buy_bonus'
    | 'referral_commission'
    | 'referral_milestone'
    | 'task_bonus'
    | 'auto_sell_deduct'
    | 'auto_sell_refund'
    | 'admin_adjust'
    | 'daily_salary';
  category?: string;
  title: string;
  note?: string;
  cancelReason?: string;
  status?: 'Processing' | 'Success' | 'Cancelled';
  orderId?: string;
  depositId?: string;
  amount: number;
  extraBonusPkr?: number;
  level?: 1 | 2 | 3;
  fromUid?: string;
  fromPhone?: string;
  orderAmount?: number;
  ratePercent?: number;
  userUid?: string;
  balanceAfter?: number;
  createdAt: string;
  updatedAt?: string;
}

export interface Tutorial {
  id: string;
  title: string;
  summary: string;
  steps: string[];
  category: string;
  active: boolean;
  createdAt: string;
  deleted?: boolean;
  deletedAt?: string;
}

export interface TeamMemberProgress {
  phone: string;
  uid: string;
  fullName?: string;
  level: 1 | 2 | 3;
  myInviteCode: string;
  invitedBy: string;
  joinedAt: string;
  buyCount: number;
  purchaseAmount: number;
  collectionAmount: number;
  commissionEarned: number;
  commissionRate: number;
  qualificationStatus: 'valid' | 'invalid';
  milestoneEligible: boolean;
  milestoneExpired: boolean;
  milestoneRewardPkr: number;
  milestoneAwarded: boolean;
  qualifyDeadlineAt?: string;
  remainingMsToQualify: number;
}

export interface UserEditLog {
  id: string;
  uid: string;
  userName: string;
  phone: string;
  fieldChanged: string;
  oldValue: string;
  newValue: string;
  timestamp: string;
}

export interface AppContentFolders {
  landingAuthTexts: {
    headline: string;
    subheadline: string;
    loginButton: string;
    registerButton: string;
    bonusHighlight: string;
    inviteHint: string;
  };
  buySellTexts: {
    buyTitle: string;
    pkrTabLabel: string;
    usdtTabLabel: string;
    claimOrderLabel: string;
    yourSellingOrderLabel: string;
    sellTitle: string;
    startAutoSellLabel: string;
    minSellNotice: string;
  };
  referralRewardsTexts: {
    inviteTitle: string;
    inviteSubtitle: string;
    commissionSummary: string;
    rewardTiersHeading: string;
  };
  warningsSupportTexts: {
    wrongTransferWarningEn: string;
    wrongTransferWarningUr: string;
    supportGreeting: string;
    maintenanceTitle: string;
    maintenanceSubtitle: string;
  };
}

export type DefaultBuyPaymentMethodKey =
  | 'easypaisa'
  | 'jazzcash'
  | 'upaisa'
  | 'nayapay'
  | 'sadapay'
  | 'meezan'
  | 'bank';

export type BuyPaymentMethodKey = DefaultBuyPaymentMethodKey | (string & {});

export interface BuyPaymentAccountConfig {
  method: string;
  accountNumber: string;
  accountTitle: string;
  bankName?: string;
  active: boolean;
  isCustom?: boolean;
}

export type BuyPaymentAccounts = Record<string, BuyPaymentAccountConfig>;

export interface AppSettings {
  appName: string;
  heroImage: string;
  usdtRate: number;
  usdtDepositAddress: string;
  usdtNetwork: string;
  signupBonus: number;
  minAutoSell: number;
  referralL1Percent: number;
  referralL2Percent: number;
  referralL3Percent: number;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  maintenanceCycleId?: string;
  lastMaintenanceAt?: string;
  customerServiceLink: string;
  customerServiceContact: string;
  whatsappChannelLink: string;
  buyPaymentAccounts: BuyPaymentAccounts;
  buyPaymentUnavailableReason?: string;
  contentFolders: AppContentFolders;
}
