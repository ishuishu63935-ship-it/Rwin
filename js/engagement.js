export const XP_PER_ROUND = 10;
export const LEVEL_UP_COINS = 75;
export const MAX_LEVEL = 40;
export const MAX_XP = 200000;

export const ACHIEVEMENTS = [
  { id: "first_bet", name: "First Bet", blurb: "Place your first practice bet." },
  { id: "first_win", name: "First Win", blurb: "Win a practice round." },
  { id: "explorer", name: "Table Hopper", blurb: "Play 5 different games." },
  { id: "daily_claim", name: "Daily Guest", blurb: "Claim a daily login bonus." },
  { id: "streak_3", name: "Warm Streak", blurb: "Reach a 3-day login streak." },
  { id: "streak_7", name: "Week Flame", blurb: "Reach a 7-day login streak." },
  { id: "level_5", name: "Level 5", blurb: "Reach player level 5." },
  { id: "level_10", name: "Level 10", blurb: "Reach player level 10." },
  { id: "rounds_10", name: "Regular", blurb: "Finish 10 practice rounds." },
  { id: "rounds_50", name: "Floor Regular", blurb: "Finish 50 practice rounds." },
  { id: "high_roller", name: "High Roller", blurb: "Place a 1,000-coin practice bet." },
  { id: "aviator_5x", name: "Sky Five", blurb: "Cash out Aviator at 5x or higher." }
];

export function istDateString(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(now);
}

export function previousIstDate(dateStr) {
  const [year, month, day] = String(dateStr).split("-").map(Number);
  const utc = Date.UTC(year, month - 1, day) - 24 * 60 * 60 * 1000;
  return new Date(utc).toISOString().slice(0, 10);
}

export function bonusForStreak(streak) {
  const day = Math.max(1, Math.min(7, Math.floor(Number(streak) || 1)));
  return day >= 7 ? 1200 : 500 + (day - 1) * 100;
}

export function nextStreak(lastBonusDate, streak, today = istDateString()) {
  if (!lastBonusDate) return 1;
  if (lastBonusDate === today) return Math.max(1, Math.floor(Number(streak) || 1));
  if (lastBonusDate === previousIstDate(today)) return Math.max(1, Math.floor(Number(streak) || 0) + 1);
  return 1;
}

export function canClaimBonus(lastBonusDate, today = istDateString()) {
  return lastBonusDate !== today;
}

export function bonusModalState(lastBonusDate, streak, today = istDateString()) {
  const claimed = !canClaimBonus(lastBonusDate, today);
  const next = claimed ? Math.max(1, Math.floor(Number(streak) || 1)) : nextStreak(lastBonusDate, streak, today);
  return {
    claimed,
    streak: next,
    bonus: bonusForStreak(next),
    buttonLabel: claimed ? "Claimed today" : "Claim bonus",
    detail: claimed
      ? `Already claimed for ${today} IST. Next bonus unlocks after midnight IST.`
      : `Streak day ${Math.min(next, 7)}. Virtual coins only — no real money.`
  };
}

export function createRoundTracker() {
  let open = null;

  function settle(balanceAfter) {
    if (!open) return null;
    const stake = Math.max(0, open.balanceBefore - open.afterBet);
    const payout = Math.max(0, balanceAfter - open.afterBet);
    const result = {
      stake,
      payout,
      balanceBefore: open.balanceBefore,
      balanceAfter,
      won: payout > stake || balanceAfter > open.balanceBefore
    };
    open = null;
    return result;
  }

  function note(previous, next) {
    const before = Math.max(0, Math.floor(Number(previous) || 0));
    const after = Math.max(0, Math.floor(Number(next) || 0));
    if (after < before) {
      const settled = open ? settle(before) : null;
      open = { balanceBefore: before, afterBet: after };
      return { type: "bet", settled, stake: before - after };
    }
    if (after > before && open) return { type: "win", settled: settle(after) };
    return { type: "none", settled: null };
  }

  return { note, flush: settle, current: () => open };
}

export function levelFromXp(xp) {
  let level = 1;
  let need = 40;
  let remaining = Math.max(0, Math.floor(Number(xp) || 0));
  while (remaining >= need && level < MAX_LEVEL) {
    remaining -= need;
    level += 1;
    need += 15;
  }
  return level;
}

export function xpIntoLevel(xp) {
  let level = 1;
  let need = 40;
  let remaining = Math.max(0, Math.floor(Number(xp) || 0));
  while (remaining >= need && level < MAX_LEVEL) {
    remaining -= need;
    level += 1;
    need += 15;
  }
  return { level, current: remaining, need: level >= MAX_LEVEL ? 0 : need };
}

export function maskEmail(email) {
  const value = String(email || "player");
  const [name, domain] = value.split("@");
  if (!domain) return `${value.slice(0, 2)}***`;
  const visible = name.slice(0, 2) || "pl";
  return `${visible}***@${domain}`;
}

export function weekIdIst(now = new Date()) {
  const ist = istDateString(now);
  const [year, month, day] = ist.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const weekday = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - weekday);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((date - yearStart) / 86400000) + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export function normalizeProgress(data = {}) {
  const achievements = Array.isArray(data.achievements) ? data.achievements.filter((id) => typeof id === "string") : [];
  const gamesPlayed = Array.isArray(data.gamesPlayed) ? data.gamesPlayed.filter((id) => typeof id === "string") : [];
  const xp = Math.max(0, Math.min(MAX_XP, Math.floor(Number(data.xp) || 0)));
  return {
    lastBonusDate: typeof data.lastBonusDate === "string" ? data.lastBonusDate : "",
    streak: Math.max(0, Math.floor(Number(data.streak) || 0)),
    xp,
    level: Math.max(1, Math.floor(Number(data.level) || levelFromXp(xp))),
    achievements,
    gamesPlayed,
    roundsPlayed: Math.max(0, Math.floor(Number(data.roundsPlayed) || 0)),
    weeklyXp: Math.max(0, Math.floor(Number(data.weeklyXp) || 0)),
    weekId: typeof data.weekId === "string" ? data.weekId : weekIdIst()
  };
}

export function unlockAchievements(progress, event = {}) {
  const have = new Set(progress.achievements || []);
  const unlocked = [];
  const grant = (id) => {
    if (!have.has(id)) {
      have.add(id);
      unlocked.push(id);
    }
  };
  if ((progress.roundsPlayed || 0) >= 1 || event.bet) grant("first_bet");
  if (event.win) grant("first_win");
  if ((progress.gamesPlayed || []).length >= 5) grant("explorer");
  if (progress.lastBonusDate) grant("daily_claim");
  if ((progress.streak || 0) >= 3) grant("streak_3");
  if ((progress.streak || 0) >= 7) grant("streak_7");
  if ((progress.level || 1) >= 5) grant("level_5");
  if ((progress.level || 1) >= 10) grant("level_10");
  if ((progress.roundsPlayed || 0) >= 10) grant("rounds_10");
  if ((progress.roundsPlayed || 0) >= 50) grant("rounds_50");
  if (event.stake >= 1000) grant("high_roller");
  if (event.gameId === "aviator" && event.multiplier >= 5) grant("aviator_5x");
  return { achievements: [...have], unlocked };
}

export function applyRound(progress, { gameId, stake, payout, balanceBefore, balanceAfter }) {
  const next = normalizeProgress(progress);
  const week = weekIdIst();
  if (next.weekId !== week) {
    next.weekId = week;
    next.weeklyXp = 0;
  }
  if (gameId && !next.gamesPlayed.includes(gameId)) next.gamesPlayed.push(gameId);
  next.roundsPlayed += 1;
  next.xp = Math.min(MAX_XP, next.xp + XP_PER_ROUND);
  next.weeklyXp += XP_PER_ROUND;
  const prevLevel = next.level;
  next.level = levelFromXp(next.xp);
  const won = balanceAfter > balanceBefore - stake && payout > 0;
  const multiplier = stake > 0 ? payout / stake : 0;
  const badges = unlockAchievements(next, {
    bet: true,
    win: won || payout > stake,
    stake,
    gameId,
    multiplier
  });
  next.achievements = badges.achievements;
  return {
    progress: next,
    leveledUp: next.level > prevLevel,
    unlocked: badges.unlocked,
    won: payout > stake || (balanceAfter > balanceBefore),
    multiplier
  };
}
