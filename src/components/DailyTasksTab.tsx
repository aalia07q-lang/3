import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Coins,
  ExternalLink,
  Gift,
  MessageCircle,
  ShoppingBag,
  Sparkles,
  Wallet,
} from 'lucide-react';
import {
  DEFAULT_WHATSAPP_CHANNEL_URL,
  type AppSettings,
  type DepositRequest,
  type UserProfile,
} from '../types';
import { claimDailyTaskReward, computeDailyTasksStatus, type DailyTaskStatusItem } from '../lib/database';
import { ActionConfirmModal } from './ActionConfirmModal';

interface DailyTasksTabProps {
  user: UserProfile;
  deposits: DepositRequest[];
  settings: AppSettings;
  onUserUpdated: (user: UserProfile) => void;
  onOpenBuy: (mode?: 'pkr' | 'usdt') => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const DailyTasksTab: React.FC<DailyTasksTabProps> = ({
  user,
  deposits,
  settings,
  onUserUpdated,
  onOpenBuy,
  onToast,
}) => {
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [confirmTaskItem, setConfirmTaskItem] = useState<DailyTaskStatusItem | null>(null);

  const taskSummary = useMemo(
    () => computeDailyTasksStatus(user, deposits),
    [user, deposits]
  );

  const depositTasks = useMemo(
    () => taskSummary.items.filter((i) => i.task.category === 'deposit_usdt'),
    [taskSummary.items]
  );
  const buyTasks = useMemo(
    () => taskSummary.items.filter((i) => i.task.category === 'buy_orders'),
    [taskSummary.items]
  );

  const claimedStats = useMemo(() => {
    let count = 0;
    let earnedPkr = 0;
    for (const item of taskSummary.items) {
      if (item.claimed) {
        count += 1;
        earnedPkr += item.task.rewardPkr;
      }
    }
    return { count, earnedPkr };
  }, [taskSummary.items]);

  const whatsappUrl =
    (settings.whatsappChannelLink || '').trim() || DEFAULT_WHATSAPP_CHANNEL_URL;

  const executeReceive = async () => {
    const item = confirmTaskItem;
    if (!item || claimingId || item.claimed || !item.completed) return;
    setClaimingId(item.task.id);
    try {
      const res = await claimDailyTaskReward(user.phone, item.task.id);
      onUserUpdated(res.updatedUser);
      setConfirmTaskItem(null);
      onToast(
        'success',
        `Received +${res.rewardPkr.toLocaleString()} PKR for "${item.task.title}"!`
      );
    } catch (err) {
      onToast('error', (err as Error).message || 'Could not claim task bonus.');
    } finally {
      setClaimingId(null);
    }
  };

  const renderTaskRow = (item: DailyTaskStatusItem) => {
    const isBusy = claimingId === item.task.id;
    const isDeposit = item.task.category === 'deposit_usdt';
    const currentFormatted = isDeposit
      ? Number(item.current.toFixed(2))
      : Math.floor(item.current);

    return (
      <div
        key={item.task.id}
        className="rounded-2xl border border-[#f2e4e7] bg-[#fbf5f6]/60 p-3.5 transition hover:border-[#e6cdd2]"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-bold text-[#1f1216]">{item.task.title}</p>
              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                +{item.task.rewardPkr.toLocaleString()} PKR
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-[#6d545c]">{item.task.subtitle}</p>
          </div>

          <div className="shrink-0 flex flex-col items-end gap-1.5">
            {item.claimed ? (
              <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-600/10 border border-emerald-200 px-3 py-1.5 text-xs font-bold text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Received
              </span>
            ) : item.completed ? (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setConfirmTaskItem(item)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#c81e3a] hover:bg-[#a6162e] disabled:opacity-60 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm transition cursor-pointer"
              >
                <Gift className="w-3.5 h-3.5" />
                {isBusy ? 'Receiving...' : 'Receive'}
              </button>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onOpenBuy(isDeposit ? 'usdt' : 'pkr')}
                  className="rounded-xl border border-[#e6cdd2] bg-white hover:bg-[#fbf5f6] px-2.5 py-1.5 text-[11px] font-semibold text-[#c81e3a] transition cursor-pointer"
                >
                  {isDeposit ? 'Deposit' : 'Buy'}
                </button>
                <button
                  type="button"
                  disabled
                  className="rounded-xl bg-[#e9d7db] px-3 py-1.5 text-xs font-bold text-[#8a7078] cursor-not-allowed"
                >
                  Receive
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="mt-2.5 flex items-center gap-2.5">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#eedcdf]">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                item.claimed || item.completed ? 'bg-emerald-500' : 'bg-[#c81e3a]'
              }`}
              style={{ width: `${item.progressPct}%` }}
            />
          </div>
          <span className="font-mono text-[11px] font-bold text-[#1f1216] shrink-0">
            {currentFormatted}/{item.task.target}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Task Bonus Hero Card */}
      <div className="rounded-3xl bg-gradient-to-br from-[#c81e3a] via-[#b01630] to-[#7e0e21] text-white p-5 shadow-md">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white/95">
              <Sparkles className="w-3.5 h-3.5" />
              Unlimited Pay Task Bonus
            </div>
            <h2 className="mt-2 text-xl font-extrabold tracking-tight">
              Daily Tasks & Rewards
            </h2>
            <p className="mt-1 text-xs text-white/85">
              Complete USDT deposits and Buy orders to unlock instant PKR bonus rewards.
            </p>
          </div>
          <div className="rounded-2xl bg-white/15 p-3 text-right shrink-0">
            <p className="text-[10px] uppercase tracking-wider text-white/75">Claimed</p>
            <p className="text-lg font-extrabold">
              {claimedStats.count}/{taskSummary.items.length}
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2.5">
          <div className="rounded-2xl bg-white/10 p-2.5">
            <p className="text-[10px] text-white/75">USDT Deposited</p>
            <p className="mt-0.5 text-sm font-extrabold font-mono">
              ${taskSummary.totalUsdtDeposited.toLocaleString()}
            </p>
          </div>
          <div className="rounded-2xl bg-white/10 p-2.5">
            <p className="text-[10px] text-white/75">Completed Buys</p>
            <p className="mt-0.5 text-sm font-extrabold font-mono">
              {taskSummary.totalBuyOrdersCompleted}
            </p>
          </div>
          <div className="rounded-2xl bg-white/10 p-2.5">
            <p className="text-[10px] text-white/75">Task Bonus Earned</p>
            <p className="mt-0.5 text-sm font-extrabold font-mono">
              {claimedStats.earnedPkr.toLocaleString()} PKR
            </p>
          </div>
        </div>
      </div>

      {/* Deposit Tasks */}
      <section className="rounded-3xl bg-white border border-[#f2e4e7] p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#fbf5f6] border border-[#f2e4e7] flex items-center justify-center text-[#c81e3a]">
              <Coins className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#1f1216]">Deposit Tasks (USDT BEP-20)</h3>
              <p className="text-[11px] text-[#6d545c]">
                Verified USDT deposits count automatically toward milestones
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenBuy('usdt')}
            className="inline-flex items-center gap-1 rounded-xl bg-[#fbf5f6] hover:bg-[#f4e5e8] border border-[#f2e4e7] px-2.5 py-1.5 text-[11px] font-semibold text-[#c81e3a] transition cursor-pointer"
          >
            <Wallet className="w-3.5 h-3.5" />
            Deposit USDT
          </button>
        </div>

        <div className="space-y-2.5">{depositTasks.map(renderTaskRow)}</div>
      </section>

      {/* Buy Order Tasks */}
      <section className="rounded-3xl bg-white border border-[#f2e4e7] p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#fbf5f6] border border-[#f2e4e7] flex items-center justify-center text-[#c81e3a]">
              <ShoppingBag className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#1f1216]">Buy Order Tasks</h3>
              <p className="text-[11px] text-[#6d545c]">
                Complete verified Buy orders (Success) to unlock higher bonuses
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenBuy('pkr')}
            className="inline-flex items-center gap-1 rounded-xl bg-[#fbf5f6] hover:bg-[#f4e5e8] border border-[#f2e4e7] px-2.5 py-1.5 text-[11px] font-semibold text-[#c81e3a] transition cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            Buy Orders
          </button>
        </div>

        <div className="space-y-2.5">{buyTasks.map(renderTaskRow)}</div>
      </section>

      {/* Official WhatsApp Channel */}
      <a
        href={whatsappUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center justify-between gap-3 rounded-3xl border border-emerald-200 bg-emerald-50/90 hover:bg-emerald-100/80 p-4 shadow-sm transition"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <MessageCircle className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-emerald-950">
              Join Official WhatsApp Channel
            </p>
            <p className="text-[11px] text-emerald-800 truncate">
              Get daily task alerts, bonus updates & official announcements
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shrink-0">
          Join <ExternalLink className="w-3.5 h-3.5" />
        </span>
      </a>

      <ActionConfirmModal
        open={Boolean(confirmTaskItem)}
        tone="primary"
        badgeText="Daily Task Bonus"
        title="Claim task bonus reward?"
        subtitle="Confirm to credit this unlocked milestone reward to your Available Wallet balance."
        details={
          confirmTaskItem
            ? [
                { label: 'Task', value: confirmTaskItem.task.title },
                {
                  label: 'Completed Progress',
                  value: `${
                    confirmTaskItem.task.category === 'deposit_usdt'
                      ? Number(confirmTaskItem.current.toFixed(2))
                      : Math.floor(confirmTaskItem.current)
                  }/${confirmTaskItem.task.target}`,
                  mono: true,
                },
                {
                  label: 'Bonus Credit',
                  value: `+${confirmTaskItem.task.rewardPkr.toLocaleString()} PKR`,
                  mono: true,
                  accent: true,
                },
              ]
            : []
        }
        note="Each task reward can be claimed once per milestone."
        confirmLabel="Confirm & Receive"
        cancelLabel="Cancel"
        busy={Boolean(claimingId)}
        onConfirm={() => void executeReceive()}
        onCancel={() => {
          if (!claimingId) setConfirmTaskItem(null);
        }}
      />
    </div>
  );
};
