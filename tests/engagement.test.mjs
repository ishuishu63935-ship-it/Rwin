import test from "node:test";
import assert from "node:assert/strict";
import {
  applyRound,
  bonusForStreak,
  canClaimBonus,
  levelFromXp,
  nextStreak,
  previousIstDate
} from "../js/engagement.js";

test("daily bonus grows with streak and caps at day 7", () => {
  assert.equal(bonusForStreak(1), 500);
  assert.equal(bonusForStreak(2), 600);
  assert.equal(bonusForStreak(7), 1200);
  assert.equal(bonusForStreak(12), 1200);
});

test("streak continues only on the next IST day", () => {
  assert.equal(previousIstDate("2027-01-02"), "2027-01-01");
  assert.equal(nextStreak("2027-01-01", 3, "2027-01-02"), 4);
  assert.equal(nextStreak("2026-12-30", 6, "2027-01-02"), 1);
  assert.equal(canClaimBonus("2027-01-02", "2027-01-02"), false);
  assert.equal(canClaimBonus("2027-01-01", "2027-01-02"), true);
});

test("xp raises level and unlocks round achievements", () => {
  assert.equal(levelFromXp(0), 1);
  assert.ok(levelFromXp(400) >= 5);
  const result = applyRound({}, {
    gameId: "aviator",
    stake: 100,
    payout: 600,
    balanceBefore: 10000,
    balanceAfter: 10500
  });
  assert.equal(result.progress.roundsPlayed, 1);
  assert.equal(result.progress.xp, 10);
  assert.equal(result.unlocked.includes("first_bet"), true);
  assert.equal(result.unlocked.includes("aviator_5x"), true);
  assert.equal(result.multiplier, 6);
});
