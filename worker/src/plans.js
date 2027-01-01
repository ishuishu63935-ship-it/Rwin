export const PLANS = {
  Starter: { plan: "Starter", days: 15, titles: ["rwin starter vip pass"], serviceIds: [2436715], prices: [9] },
  Pro: { plan: "Pro", days: 180, titles: ["rwin pro vip (6 months)"], serviceIds: [2436784], prices: [99] },
  Elite: { plan: "Elite", days: 365, titles: ["rwin elite vip (1 year)"], serviceIds: [2436785], prices: [499] }
};

export function planFromPurchase({ title, price, plan, serviceId }) {
  const named = String(plan || "").trim();
  const namedHit = Object.values(PLANS).find((item) => item.plan.toLowerCase() === named.toLowerCase());
  if (namedHit) return { plan: namedHit.plan, days: namedHit.days };

  const cleanTitle = String(title || "").trim().toLowerCase();
  for (const item of Object.values(PLANS)) {
    if (item.titles.includes(cleanTitle)) return { plan: item.plan, days: item.days };
  }

  const id = Number(serviceId);
  for (const item of Object.values(PLANS)) {
    if (item.serviceIds.includes(id)) return { plan: item.plan, days: item.days };
  }

  const paid = Number(price);
  for (const item of Object.values(PLANS)) {
    if (item.prices.includes(paid)) return { plan: item.plan, days: item.days };
  }

  if (cleanTitle.includes("elite") || cleanTitle.includes("1 year")) return { plan: "Elite", days: 365 };
  if (cleanTitle.includes("pro") || cleanTitle.includes("6 month")) return { plan: "Pro", days: 180 };
  return { plan: "Starter", days: 15 };
}

export function nextExpiryIso(currentExpiry, days, nowMs = Date.now()) {
  const currentMs = currentExpiry ? Date.parse(currentExpiry) : NaN;
  const base = Number.isFinite(currentMs) && currentMs > nowMs ? currentMs : nowMs;
  return new Date(base + Number(days) * 24 * 60 * 60 * 1000).toISOString();
}
