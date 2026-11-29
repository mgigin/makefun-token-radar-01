"use strict";
/* Token Radar dashboard. Data: window.RADAR (data.js) from out/board.json.
   Model (D4/D11/D16-D18, D23) ported from main.ts. No network, no CDN. */
const D = window.RADAR;
D.cats = D.cats.split("|"); D.chains = D.chains.split("|"); // stored pipe-joined to save bytes
const CONF = ["confirmed", "likely", "needs-check"];
const EFF = ["low", "med", "high"];
const MEDIAN_AGE = 677, MAX_AGE = 1095;
const CONF_F = { confirmed: 1, likely: 0.95, "needs-check": 0.85 };

/* decode compact rows */
function titleSlug(slug) {
  return slug.split("-").map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1); }).join(" ");
}
function decComp(c) {
  return { level: ["category", "chain", "global"][c[0]],
    key: c[0] === 0 ? D.cats[c[1]] : c[0] === 1 ? D.chains[c[1]] : "all",
    n: c[2], p25: c[3], med: c[4], p75: c[5] };
}
function decRow(a, i) {
  return { rank: i + 1, slug: a[0], name: a[1] === null ? titleSlug(a[0]) : a[1],
    catIdx: a[2], category: D.cats[a[2]],
    chains: a[3].map(function (x) { return D.chains[x]; }).sort(),
    tvl: a[4], chg: a[5], age: a[6], wl: !!a[7], conf: CONF[a[8]],
    low: a[9], mid: a[10], high: a[11], comp: decComp(D.comps[a[12]]) };
}
const ROWS = D.rows.map(decRow);
const BY_SLUG = new Map(ROWS.map(function (r) { return [r.slug, r]; }));

/* rank score (D14, ported from main.ts) */
const CONF_LAUNCH = { confirmed: 1, likely: 0.85, "needs-check": 0.6 };
(function applyRankScores() {
  const mids = ROWS.map(function (r) { return r.mid; });
  const logMin = Math.log10(Math.min.apply(null, mids));
  const logMax = Math.log10(Math.max.apply(null, mids));
  const span = logMax - logMin;
  ROWS.forEach(function (r) {
    const valueNorm = span > 0 ?
      Math.min(1, Math.max(0.05, (Math.log10(r.mid) - logMin) / span)) : 1;
    const ageEff = r.age === null ? MEDIAN_AGE : r.age;
    const ageC = 0.5 + 0.5 * (Math.min(ageEff, MAX_AGE) / MAX_AGE);
    const launch = 0.4 * ageC + 0.3 * CONF_LAUNCH[r.conf] + 0.3 * D.catRate[r.catIdx];
    const chainsC = Math.min(r.chains.length, 5) / 5;
    const tvlC = 1 - Math.min(Math.abs(Math.log10(Math.max(r.tvl, 1)) - Math.log10(D.meta.medTvl)) / 2, 1);
    const ease = 0.5 * chainsC + 0.5 * tvlC;
    r.valueNorm = valueNorm; r.launch = launch; r.ease = ease;
    r.rankScore = valueNorm * launch * ease;
  });
})();
const MAXSCORE = Math.max.apply(null, ROWS.map(function (r) { return r.rankScore; }));

/* formatting */
function fmt(n) { return "$" + Math.round(n).toLocaleString("en-US"); }
function fmtShort(n) {
  if (n >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
  if (n >= 1e6) return "$" + (n / 1e6).toFixed(1) + "M";
  if (n >= 1e3) return "$" + (n / 1e3).toFixed(0) + "K";
  return "$" + Math.round(n);
}
function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/* model data ported from main.ts (D16-D18) */
const NATIVE_ASSET = { Ethereum: "ETH", Base: "ETH", Arbitrum: "ETH", Optimism: "ETH",
  Unichain: "ETH", Linea: "ETH", Binance: "BNB", Solana: "SOL", Avalanche: "AVAX",
  Polygon: "POL", Sui: "SUI", Monad: "MON", "Hyperliquid L1": "HYPE", Bitcoin: "BTC",
  CORE: "CORE", Berachain: "BERA", Mantle: "MNT", Celo: "CELO", Stellar: "XLM",
  Starknet: "STRK", "Bifrost Network": "BNC", Hemi: "HEMI" };
const GAS_PER_TX = { Ethereum: 8, Base: 0.5, Arbitrum: 0.5, Optimism: 0.5,
  Polygon: 0.5, Avalanche: 0.5, Binance: 0.3, Solana: 0.05, Sui: 0.05,
  Monad: 0.1, "Hyperliquid L1": 0.1 };
function nativeAsset(c) { return NATIVE_ASSET[c] || "the chain's native gas token"; }
function gasPerTx(c) { return GAS_PER_TX[c] === undefined ? 1 : GAS_PER_TX[c]; }
function depositFor(tvl) {
  if (tvl < 1e7) return 250;
  if (tvl < 5e7) return 500;
  if (tvl < 25e7) return 1000;
  return 2000;
}
function money(n) { return "$" + Math.round(n).toLocaleString("en-US"); }

const CATEGORY_PLAYBOOK = { Dexs: "dex", "Liquidity Manager": "dex",
  Lending: "lending", "Uncollateralized Lending": "lending", "Collateral Markets": "lending",
  Derivatives: "perps", "Basis Trading": "perps", "Interest Rate Derivatives": "perps",
  "Options Vault": "perps", Yield: "yld", "Yield Aggregator": "yld",
  "Leveraged Farming": "yld", Farm: "yld", RWA: "rwa",
  "Onchain Capital Allocator": "rwa", "Risk Curators": "rwa",
  CDP: "cdp", "CDP Manager": "cdp", "Dual-Token Stablecoin": "cdp",
  "Stablecoin Wrapper": "cdp", Chain: "chain", "Staking Pool": "staking",
  Restaking: "staking" };
const PLAYBOOK_LABEL = { "dex": "DEX liquidity", lending: "Lending loop",
  perps: "Perpetuals / basis", "yld": "Yield vault",
  "rwa": "RWA / allocator vault", "cdp": "CDP stablecoin",
  "chain": "Chain-native activity", staking: "Stake / restake",
  activity: "Product activity" };
const PLAYBOOK_EFFORT = { "dex": "med", lending: "med", perps: "high",
  "yld": "low", "rwa": "low", "cdp": "med",
  "chain": "med", staking: "low", activity: "med" };
const PLAYBOOK_CADENCE = { "dex": "Weekly: check impermanent loss, pool volume and fees; rebalance monthly.",
  lending: "Weekly: check the health factor and borrow rate.",
  perps: "Daily: check funding rates and stops; close the position weekly.",
  "yld": "Weekly: harvest and compound; monthly: compare the vault with its category.",
  "rwa": "Monthly: check the net asset value and allocation reports.",
  "cdp": "Weekly: check the collateral ratio.",
  "chain": "Weekly: one set of transactions per week for four weeks.",
  staking: "Weekly: check rewards; monthly: compound back into the stake.",
  activity: "Weekly: repeat the core action; monthly: review the activity log." };
/* D23: estimated active work to run a playbook once (an estimate, not measured data). */
const PLAYBOOK_TIME = { "dex": "~1 hr", lending: "~45 min", perps: "~1 hr",
  "yld": "~30 min", "rwa": "~1-2 hrs", "cdp": "~45 min",
  "chain": "~2 hrs / 4 wks", staking: "~30 min", activity: "~1 hr / 4 wks" };
const PLAYBOOK_RISKS = { "dex": ["Impermanent loss if the volatile side moves sharply.",
    "Smart-contract risk in the pool and router."],
  lending: ["Liquidation if collateral falls and the health factor drops.",
    "Borrow rates can rise faster than supply yield."],
  perps: ["Leverage magnifies losses; stops can slip in a fast move.",
    "Funding can turn against you for days at a time."],
  "yld": ["The vault's strategy can change; yield is not guaranteed.",
    "Risk stacks: the vault plus each protocol it routes to."],
  "rwa": ["Redemption may be gated or delayed by the lockup.",
    "Off-chain assets depend on the issuer's reporting."],
  "cdp": ["Liquidation if the collateral ratio falls below the minimum.",
    "The minted stablecoin can depeg from $1."],
  "chain": ["Bridge risk on the way in and out.", "A new chain's apps can be unaudited."],
  staking: ["Slashing or validator downtime cuts rewards.",
    "Unbonding locks funds for a period."],
  activity: ["Rewards may change without notice.",
    "Smart-contract risk in the core contracts."] };
const PLAYBOOK_ASSETS = { "dex": function (c) { return [c.native, "USDC"]; },
  lending: function (c) { return [c.native, "USDC"]; },
  perps: function () { return ["USDC"]; },
  "yld": function () { return ["USDC"]; },
  "rwa": function () { return ["USDC"]; },
  "cdp": function (c) { return [c.native, "USDC"]; },
  "chain": function (c) { return [c.native, "USDC"]; },
  staking: function (c) { return [c.native]; },
  activity: function () { return ["USDC"]; } };

/* activity core + step templates (D16, ported from main.ts) */
const ACTIVITY_CORE = {
  "Prediction Market": function (c) { return "Place a small prediction trade on a market you follow on " + c.name + ", staking " + money(c.deposit / 5) + " of USDC on the outcome you have researched."; },
  "OTC Marketplace": function (c) { return "List a small over-the-counter order of " + money(c.deposit / 2) + " of USDC on " + c.name + " and fill one counterparty order at a fair price."; },
  Insurance: function (c) { return "Buy cover worth " + money(c.deposit) + " of USDC for a protocol you already use, through " + c.name + " on " + c.primary + "."; },
  Payments: function (c) { return "Pay a real invoice or subscription of " + money(c.deposit / 5) + " of USDC through " + c.name + " on " + c.primary + ", and keep the receipt."; },
  "Governance Incentives": function (c) { return "Vote on one active proposal through " + c.name + " and stake " + money(c.deposit / 2) + " of USDC for the governance incentives it pays."; },
  "Crypto Card Issuer": function (c) { return "Top up the " + c.name + " card with " + money(c.deposit / 2) + " of USDC and spend it on two ordinary purchases this week."; },
  Privacy: function (c) { return "Move " + money(c.deposit / 2) + " of USDC through " + c.name + "'s shielded pool on " + c.primary + ", then withdraw it to a fresh address."; },
  Indexes: function (c) { return "Buy " + money(c.deposit) + " of the " + c.name + " index token on " + c.primary + " and hold it as a single diversified position."; },
  CeDeFi: function (c) { return "Deposit " + money(c.deposit) + " of USDC into " + c.name + "'s custodial yield product on " + c.primary + " and note the stated rate and lockup."; }
};
function activityCore(c) {
  const fn = c.category !== null ? ACTIVITY_CORE[c.category] : undefined;
  if (fn) return fn(c);
  return "Use " + c.name + "'s core product on " + c.primary + " with " + money(c.deposit / 2) + " of USDC, and record what you did and what it cost.";
}
const PLAYBOOK_STEPS = {
  "dex": [
    function (c) { return "Bridge " + money(c.deposit) + " of USDC plus " + money(20) + " of " + c.native + " for gas to " + c.primary + ", then open " + c.name + "'s swap page."; },
    function (c) { return "Swap half of the USDC into " + c.native + " so you hold both sides of the " + c.name + " pool."; },
    function (c) { return "Add both assets as liquidity to " + c.name + "'s deepest pool on " + c.primary + " and keep the LP receipt in your wallet."; },
    function (c) { return "If " + c.name + " offers staking or a gauge for the LP receipt, stake it there; otherwise hold the receipt."; },
    function (c) { return "Check the position weekly: impermanent loss, pool volume and your share of fees, and top up only when volume is rising."; },
    function (c) { return "Compound claimed fees back into the pool once a month, and exit in tranches if the pool's TVL falls three weeks in a row."; }
  ],
  lending: [
    function (c) { return "Deposit " + money(c.deposit) + " of USDC as supply collateral into " + c.name + " on " + c.primary + "; confirm the supply receipt in your wallet."; },
    function (c) { return "Borrow " + money(c.deposit * 0.4) + " of " + c.native + " against the deposit at a loan-to-value below 50 percent."; },
    function (c) { return "Re-supply the borrowed " + c.native + " into " + c.name + " to loop once, no more; keep the health factor above 2."; },
    function (c) { return "Check the health factor and the borrow rate every week; repay part of the loan if the factor drops under 1.8."; },
    function (c) { return "Harvest any supply rewards weekly and re-supply them instead of selling them."; },
    function (c) { return "Unwind in reverse when you exit: repay the loan first, then withdraw the deposit."; }
  ],
  perps: [
    function (c) { return "Deposit " + money(c.deposit) + " of USDC as margin into " + c.name + " on " + c.primary + "; keep half of it unallocated as a buffer."; },
    function (c) { return "Open a small perpetual position of " + money(c.deposit * 2) + " notional with leverage at most 3x, and set a stop-loss 5 percent away."; },
    function (c) { return "If " + c.name + " runs a basis or funding vault, allocate " + money(c.deposit / 2) + " of USDC to it instead of a second directional trade."; },
    function (c) { return "Check funding rates daily; close the position if funding turns against you for three days in a row."; },
    function (c) { return "Take profit in tranches at 10 and 20 percent, moving the stop to breakeven after the first take."; },
    function (c) { return "Close the position and withdraw the margin at the end of the week; never leave a leveraged position unattended over a weekend."; }
  ],
  "yld": [
    function (c) { return "Deposit " + money(c.deposit) + " of USDC into " + c.name + "'s highest-TVL vault on " + c.primary + "; confirm the vault share token in your wallet."; },
    function (c) { return "Read the vault's strategy note and which protocols it routes to before adding more."; },
    function (c) { return "Harvest rewards weekly and compound them back into the same vault while its 7-day TVL is not falling."; },
    function (c) { return "Compare the vault's yield with the same category's median each month; rotate to a better vault only after two weak months."; },
    function (c) { return "Set a calendar reminder to review the vault's strategy changes and withdraw if the strategy changes without notice."; }
  ],
  "rwa": [
    function (c) { return "Check whether " + c.name + " on " + c.primary + " requires KYC or an allowlist, and complete it before depositing anything."; },
    function (c) { return "Deposit " + money(c.deposit) + " of USDC into " + c.name + "'s vault; keep the receipt token and the deposit confirmation."; },
    function (c) { return "Read the latest allocation report and confirm the underlying assets match what the vault claims to hold."; },
    function (c) { return "Hold through the vault's stated lockup; check the net asset value monthly against the report."; },
    function (c) { return "Redeem in tranches at the end of the lockup and record the realised yield for tax purposes."; }
  ],
  "cdp": [
    function (c) { return "Deposit " + money(c.deposit) + " worth of " + c.native + " as collateral into " + c.name + " on " + c.primary + "; confirm the vault is open."; },
    function (c) { return "Mint " + money(c.deposit * 0.4) + " of the protocol's stablecoin at a collateral ratio above 200 percent."; },
    function (c) { return "Use the minted stablecoin in " + c.name + "'s own liquidity pool or hold it; do not spend it as if it were free money."; },
    function (c) { return "Check the collateral ratio weekly; top up collateral if the ratio falls under 180 percent."; },
    function (c) { return "Repay the minted stablecoin and close the vault to reclaim the collateral when you exit."; }
  ],
  "chain": [
    function (c) { return "Bridge " + money(c.deposit) + " of USDC plus gas to " + c.primary + " using the chain's official bridge; confirm the funds arrive."; },
    function (c) { return "Swap a small amount on the chain's leading DEX to learn its fees and set up your wallet there."; },
    function (c) { return "Use " + c.name + "'s flagship apps weekly: one swap, one liquidity or staking action, and one governance vote if offered."; },
    function (c) { return "Stake " + money(c.deposit / 2) + " of the chain's native token with a reputable validator if staking is live."; },
    function (c) { return "Keep a regular cadence of transactions for four weeks, then review which apps you actually use and drop the rest."; }
  ],
  staking: [
    function (c) { return "Stake " + money(c.deposit) + " of " + c.native + " with " + c.name + " on " + c.primary + "; keep the staking receipt token in your wallet."; },
    function (c) { return "If restaking is offered, restake the receipt once to a single operator with a public track record."; },
    function (c) { return "Check validator performance and rewards weekly; switch operators only if rewards miss for two weeks."; },
    function (c) { return "Compound staking rewards monthly back into the stake."; },
    function (c) { return "Plan the unstake in advance: note the unbonding period and start it before you need the funds."; }
  ],
  activity: [
    function (c) { return "Create your " + c.name + " account on " + c.primary + " and fund it with " + money(c.deposit) + " of USDC."; },
    function (c) { return activityCore(c); },
    function (c) { return "Repeat the core action weekly for four weeks, keeping a simple log of dates and amounts."; },
    function (c) { return "Join the protocol's governance or community channel and vote on one proposal if voting is live."; },
    function (c) { return "Review your activity log monthly; stop any action that costs more in fees than it earns in rewards."; }
  ]
};
function bumpEffort(base, steps) {
  return EFF[Math.min(2, EFF.indexOf(base) + steps)];
}
/* Derive the full farm plan for a decoded row (D16-D18). */
function derivePlan(r) {
  const primary = r.chains[0] || "Ethereum";
  const ctx = { name: r.name, slug: r.slug, category: r.category, chains: r.chains,
    primary: primary, native: nativeAsset(primary), deposit: depositFor(r.tvl),
    tvl: r.tvl, change7d: r.chg === null ? 0 : r.chg,
    ageDaysEff: r.age === null ? MEDIAN_AGE : r.age, confidence: r.conf };
  const playbook = (r.category !== null && CATEGORY_PLAYBOOK[r.category]) || "activity";
  const steps = PLAYBOOK_STEPS[playbook].map(function (fn) { return fn(ctx).trim(); });
  const gasTotal = gasPerTx(primary) * steps.length;
  const cost = Math.max(1, Math.round(ctx.deposit + gasTotal));
  const costBreakdown = "\u2248" + money(cost) + " total: " + money(ctx.deposit) +
    " deposit + ~" + money(gasTotal) + " gas across " + steps.length +
    " transactions on " + primary + ".";
  let bump = 0;
  if (r.chains.length >= 4) bump++;
  if (r.conf === "needs-check") bump++;
  const effort = bumpEffort(PLAYBOOK_EFFORT[playbook], bump);
  const risks = PLAYBOOK_RISKS[playbook].slice();
  if (r.conf === "needs-check") risks.push("Record ambiguity: the snapshot cannot prove this protocol has no token.");
  if (ctx.change7d < -20) risks.push("TVL fell sharply over the last 7 days.");
  if (ctx.ageDaysEff < 180) risks.push("Young protocol: less than 6 months of track record.");
  if (r.chains.length === 1) risks.push("Single-chain exposure.");
  let cadence = PLAYBOOK_CADENCE[playbook];
  if (ctx.change7d < -20) cadence += " Check more often while TVL is falling.";
  const assets = Array.from(new Set(PLAYBOOK_ASSETS[playbook](ctx))).sort();
  return { playbook: playbook, label: PLAYBOOK_LABEL[playbook],
    chains: r.chains.slice(0, 3), assets: assets, cost: cost,
    costBreakdown: costBreakdown, effort: effort, risks: risks.slice(0, 5),
    cadence: cadence, time: PLAYBOOK_TIME[playbook], steps: steps };
}

/* filter confidence, soft signals (D4, ported from main.ts) */
const SOFT_CATEGORIES = new Set(["Staking Pool", "Stablecoin Wrapper", "Restaking",
  "Token Locker", "CDP Manager", "Options Vault", "Stablecoin Issuer",
  "Dual-Token Stablecoin", "Algo-Stables", "Reserve Currency", "Liquidity Manager",
  "Leveraged Farming", "Farm", "Launchpad", "CeDeFi", "Yield Aggregator"]);
const SOFT_SUBSTR = ["vault", "earn", "pool", "farm", "lock", "liquid", "stake",
  "wrap", "bridge", "receipt", "restak", "yield"];
const ASSET_TICKERS = ["BTC", "ETH", "SOL", "USDC", "USDT", "AVAX", "BNB"];
const VERSION_RE = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
function softSignals(name, category) {
  const s = [];
  const low = name.toLowerCase();
  if (SOFT_SUBSTR.some(function (w) { return low.indexOf(w) !== -1; })) s.push("name-substring");
  if (category !== null && SOFT_CATEGORIES.has(category)) s.push("soft-category: " + category);
  if (new RegExp("\\b(" + ASSET_TICKERS.join("|") + ")\\b", "i").test(name)) s.push("asset-ticker");
  if (VERSION_RE.test(name)) s.push("version-marker");
  return s;
}
function confidenceOf(signals) {
  return signals.length === 0 ? "confirmed" : signals.length === 1 ? "likely" : "needs-check";
}

/* valuation adjustments (D11, ported from main.ts) */
function adjustmentsFor(r) {
  const chg = r.chg === null ? 0 : r.chg;
  const ageEff = r.age === null ? MEDIAN_AGE : r.age;
  return {
    growth: Math.min(2, Math.max(0.5, 1 + chg / 100)),
    age: 0.9 + 0.2 * (Math.min(ageEff, MAX_AGE) / MAX_AGE),
    chains: 1 + 0.05 * Math.min(Math.max(r.chains.length - 1, 0), 4),
    confidence: CONF_F[r.conf]
  };
}
function multiplier(a) { return a.growth * a.age * a.chains * a.confidence; }
function recomputeValue(r) {
  const a = adjustmentsFor(r);
  const m = multiplier(a);
  const tvl = Math.max(r.tvl, 1);
  let low = Math.max(1, Math.round(tvl * r.comp.p25 * m));
  let mid = Math.max(1, Math.round(tvl * r.comp.med * m));
  let high = Math.max(1, Math.round(tvl * r.comp.p75 * m));
  if (low > mid) low = mid;
  if (high < mid) high = mid;
  return { adj: a, mult: m, low: low, mid: mid, high: high };
}

/* precompute plans + signals (cheap, 203 rows) */
ROWS.forEach(function (r) { r.plan = derivePlan(r); r.signals = softSignals(r.name, r.category); });

/* state + filtering + sorting */
const state = { sortKey: "rank", sortDir: 1, q: "", cat: "", chain: "", tvl: "", conf: "" };
const TVL_BUCKETS = { lt10: function (v) { return v < 1e7; },
  b10_50: function (v) { return v >= 1e7 && v < 5e7; },
  b50_250: function (v) { return v >= 5e7 && v < 25e7; },
  b250_1b: function (v) { return v >= 25e7 && v < 1e9; },
  gt1b: function (v) { return v >= 1e9; } };
function filteredRows() {
  const q = state.q.trim().toLowerCase();
  return ROWS.filter(function (r) {
    if (q && (r.name.toLowerCase().indexOf(q) === -1 && r.slug.indexOf(q) === -1 &&
        (r.category || "").toLowerCase().indexOf(q) === -1)) return false;
    if (state.cat && r.category !== state.cat) return false;
    if (state.chain && r.chains.indexOf(state.chain) === -1) return false;
    if (state.tvl && !TVL_BUCKETS[state.tvl](r.tvl)) return false;
    if (state.conf && r.conf !== state.conf) return false;
    return true;
  });
}
const SORT_VAL = { rank: function (r) { return r.rank; },
  name: function (r) { return r.name.toLowerCase(); },
  category: function (r) { return (r.category || "").toLowerCase(); },
  chain: function (r) { return r.chains[0] || ""; },
  tvl: function (r) { return r.tvl; },
  mid: function (r) { return r.mid; },
  conf: function (r) { return CONF.indexOf(r.conf); },
  effort: function (r) { return EFF.indexOf(r.plan.effort); } };
function sortedRows(list) {
  const k = state.sortKey, dir = state.sortDir, f = SORT_VAL[k];
  return list.slice().sort(function (a, b) {
    const va = f(a), vb = f(b);
    const d = va < vb ? -1 : va > vb ? 1 : a.rank - b.rank;
    return d * dir;
  });
}

/* value range bar (global log scale) */
const GMIN = Math.min.apply(null, ROWS.map(function (r) { return r.low; }));
const GMAX = Math.max.apply(null, ROWS.map(function (r) { return r.high; }));
const LMIN = Math.log10(GMIN), LMAX = Math.log10(GMAX);
function pct(v) { return ((Math.log10(v) - LMIN) / (LMAX - LMIN)) * 100; }
function valueBarInner(r) {
  const a = pct(r.low).toFixed(1), b = pct(r.high).toFixed(1), m = pct(r.mid).toFixed(1);
  return '<span class="vfill" style="left:' + a + '%;width:' + (b - a).toFixed(1) + '%"></span>' +
    '<span class="vmid" style="left:' + m + '%"></span>';
}
function valueBar(r) {
  return '<span class="vbar">' +
    valueBarInner(r) + '</span>' +
    '<span class="vmid-txt">' + fmtShort(r.mid) + '</span>';
}

/* table render */
function rowHtml(r) {
  const chg = r.chg === null ? '<span class="muted">n/a</span>' :
    '<span class="' + (r.chg >= 0 ? "up" : "down") + '">' + (r.chg >= 0 ? "+" : "") + r.chg.toFixed(1) + '%</span>';
  const cc = state.chain && r.chains.indexOf(state.chain) > 0 ?
    [state.chain].concat(r.chains.filter(function (c) { return c !== state.chain; })) : r.chains;
  const chainCell = esc(cc[0] || "") +
    (cc.length > 1 ? ' <span class="muted">+' + (cc.length - 1) + '</span>' : "");
  return '<tr tabindex="0" data-slug="' + esc(r.slug) + '" aria-label="' + esc(r.name) + ', rank ' + r.rank + '">' +
    '<td class="num">' + r.rank + '</td>' +
    '<td><span class="nm">' + esc(r.name) + '</span>' +
    (r.wl ? ' <span class="wl" title="On the watchlist">W</span>' : '') + '</td>' +
    '<td>' + esc(r.category || "") + '</td>' +
    '<td>' + chainCell + '</td>' +
    '<td class="num">' + fmtShort(r.tvl) + ' <span class="chg">' + chg + '</span></td>' +
    '<td>' + valueBar(r) + '</td>' +
    '<td><span class="badge ' + r.conf + '">' + r.conf + '</span></td>' +
    '<td><span class="eff ' + r.plan.effort + '">' + r.plan.effort + '</span></td></tr>';
}
function renderTable() {
  const list = sortedRows(filteredRows());
  document.getElementById("rows").innerHTML = list.map(rowHtml).join("") ||
    '<tr><td colspan="8" class="empty">No protocols match the current filters.</td></tr>';
  document.getElementById("count").textContent =
    "Showing " + list.length + " of " + ROWS.length + " rows";
  document.querySelectorAll("#board th[data-k]").forEach(function (th) {
    th.setAttribute("aria-sort", th.dataset.k === state.sortKey ?
      (state.sortDir === 1 ? "ascending" : "descending") : "none");
    th.classList.toggle("sorted", th.dataset.k === state.sortKey);
  });
}

/* value-range chart (inline SVG, log scale over all rows' low..high).
   The band is the peer interquartile range (low..high); the gold tick is mid. */
function rangeChart(r) {
  const W = 520, H = 130, x0 = 30, x1 = W - 30, yB = 60;
  const X = function (v) { return x0 + (pct(v) / 100) * (x1 - x0); };
  const a = X(r.low), b = X(r.high), m = X(r.mid);
  const chgTxt = r.chg === null ? "no 7-day change reported" :
    (r.chg >= 0 ? "+" : "") + r.chg.toFixed(1) + "% in 7 days";
  return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Implied value range">' +
    '<line x1="' + x0 + '" y1="' + yB + '" x2="' + x1 + '" y2="' + yB + '" stroke="#2e3945" stroke-width="8"/>' +
    '<line x1="' + a.toFixed(1) + '" y1="' + yB + '" x2="' + b.toFixed(1) + '" y2="' + yB + '" stroke="#6cb6ff" stroke-width="8" opacity="0.55"/>' +
    '<line x1="' + m.toFixed(1) + '" y1="' + (yB - 10) + '" x2="' + m.toFixed(1) + '" y2="' + (yB + 10) + '" stroke="#e8b64c" stroke-width="2"/>' +
    '<text x="' + m.toFixed(1) + '" y="' + (yB - 20) + '" class="clab" text-anchor="middle">Mid ' + fmtShort(r.mid) + '</text>' +
    '<text x="' + a.toFixed(1) + '" y="' + (yB + 26) + '" class="clab" text-anchor="start">Low ' + fmtShort(r.low) + '</text>' +
    '<text x="' + b.toFixed(1) + '" y="' + (yB + 44) + '" class="clab" text-anchor="end">High ' + fmtShort(r.high) + '</text>' +
    '<text x="' + (W / 2) + '" y="' + (H - 8) + '" class="caxis" text-anchor="middle">TVL ' + fmt(r.tvl) + ' · ' + chgTxt + ' · band = peer p25–p75</text></svg>';
}

/* detail view */
let lastRow = null;
function openDetail(slug) {
  const r = BY_SLUG.get(slug);
  if (!r) return;
  lastRow = slug;
  const p = r.plan;
  const v = recomputeValue(r);
  const listed = r.age === null ? "not reported" : Math.round(r.age) + " days";
  const sig = r.signals.length ? r.signals.map(esc).join(", ") : "none";
  const el = document.getElementById("detail");
  el.innerHTML =
    '<div class="dhead"><div><h2 tabindex="-1" id="dtitle">#' + r.rank + ' ' + esc(r.name) + '</h2>' +
    '<div class="dsub">' + esc(r.category || "") + ' · ' + r.chains.map(esc).join(", ") +
    (r.wl ? ' · <span class="wl" title="On the watchlist">WATCHLIST</span>' : "") + '</div></div>' +
    '<button id="dclose" type="button" aria-label="Close detail">×</button></div>' +
    '<div class="dgrid">' +
    '<div class="stat"><span class="k">TVL</span><span class="v">' + fmt(r.tvl) + '</span></div>' +
    '<div class="stat"><span class="k">7-day change</span><span class="v">' + (r.chg === null ? "n/a" : (r.chg >= 0 ? "+" : "") + r.chg.toFixed(2) + "%") + '</span></div>' +
    '<div class="stat"><span class="k">Age</span><span class="v">' + listed + '</span></div>' +
    '<div class="stat"><span class="k">Rank score</span><span class="v">' + r.rankScore.toFixed(2) + ' / ' + MAXSCORE.toFixed(2) + '</span></div>' +
    '<div class="stat"><span class="k">Launch likelihood</span><span class="v">' + Math.round(r.launch * 100) + '%</span></div>' +
    '<div class="stat"><span class="k">Farm ease</span><span class="v">' + Math.round(r.ease * 100) + '%</span></div>' +
    '</div>' +
    '<h3>Implied value — range (log scale)</h3>' + rangeChart(r) +
    '<h3>Implied value</h3>' +
    '<div class="valrow"><span>Low <b>' + fmt(r.low) + '</b></span><span>Mid <b>' + fmt(r.mid) + '</b></span><span>High <b>' + fmt(r.high) + '</b></span></div>' +
    '<p class="formula">TVL ' + fmt(r.tvl) + ' × median FDV/TVL ' + r.comp.med.toFixed(4) +
    ' [' + r.comp.level + ': ' + esc(r.comp.key) + ', n=' + r.comp.n +
    ', p25 ' + r.comp.p25.toFixed(4) + ', p75 ' + r.comp.p75.toFixed(4) + ']' +
    ' × growth ' + v.adj.growth.toFixed(3) + ' × age ' + v.adj.age.toFixed(3) +
    ' × chains ' + v.adj.chains.toFixed(2) + ' × confidence ' + v.adj.confidence.toFixed(2) +
    ' = <b>' + fmt(r.mid) + '</b></p>' +
    '<p class="muted">Comparables are tokened protocols (FDV proxied by market cap); peers fall back category → chain → global when a group has too few.</p>' +
    '<h3>Why it passed the filter</h3>' +
    '<ul><li>Records no token in the snapshot (gecko_id and symbol both null) — a record, not proof.</li>' +
    '<li>Not a wrapped, staked, liquid or receipt product of a protocol whose token trades.</li>' +
    '<li>Confidence <b>' + r.conf + '</b> — soft signals: ' + sig + '.</li>' +
    (r.wl ? '<li>On the house watchlist (40 protocols).</li>' : "") + '</ul>' +
    '<h3>Farm plan — ' + esc(p.label) + '</h3>' +
    '<div class="planmeta"><span>Cost <b>' + esc(p.costBreakdown) + '</b></span>' +
    '<span>Effort <b>' + p.effort + '</b></span>' +
    '<span>Time <b>' + esc(p.time) + '</b></span>' +
    '<span>Cadence <b>' + esc(p.cadence) + '</b></span>' +
    '<span>Chains <b>' + p.chains.map(esc).join(", ") + '</b></span>' +
    '<span>Assets <b>' + p.assets.map(esc).join(", ") + '</b></span></div>' +
    '<ol class="steps">' + p.steps.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") + '</ol>' +
    '<h3>Risks</h3><ul>' + p.risks.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") + '</ul>';
  el.hidden = false;
  document.getElementById("dclose").addEventListener("click", closeDetail);
  document.getElementById("dtitle").focus();
  el.scrollIntoView({ block: "nearest" });
}
function closeDetail() {
  const el = document.getElementById("detail");
  el.hidden = true;
  el.innerHTML = "";
  if (lastRow) {
    const tr = document.querySelector('tr[data-slug="' + lastRow + '"]');
    if (tr) tr.focus();
  }
}

/* init (browser only; Node test harness evals this file for the model) */
if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", function () {
    const catSel = document.getElementById("fCat");
    D.cats.forEach(function (c) {
      const o = document.createElement("option"); o.value = c; o.textContent = c; catSel.appendChild(o);
    });
    const chainSel = document.getElementById("fChain");
    D.chains.forEach(function (c) {
      const o = document.createElement("option"); o.value = c; o.textContent = c; chainSel.appendChild(o);
    });
    document.getElementById("q").addEventListener("input", function (e) { state.q = e.target.value; renderTable(); });
    catSel.addEventListener("change", function (e) { state.cat = e.target.value; renderTable(); });
    chainSel.addEventListener("change", function (e) { state.chain = e.target.value; renderTable(); });
    document.getElementById("fTvl").addEventListener("change", function (e) { state.tvl = e.target.value; renderTable(); });
    document.getElementById("fConf").addEventListener("change", function (e) { state.conf = e.target.value; renderTable(); });
    document.querySelectorAll("#board th[data-k]").forEach(function (th) {
      th.addEventListener("click", function () {
        const k = th.dataset.k;
        if (state.sortKey === k) state.sortDir = -state.sortDir;
        else { state.sortKey = k; state.sortDir = 1; }
        renderTable();
      });
    });
    document.getElementById("rows").addEventListener("click", function (e) {
      const tr = e.target.closest("tr[data-slug]");
      if (tr) openDetail(tr.dataset.slug);
    });
    document.getElementById("rows").addEventListener("keydown", function (e) {
      const tr = e.target.closest("tr[data-slug]");
      if (!tr) return;
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openDetail(tr.dataset.slug); }
      else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const next = e.key === "ArrowDown" ? tr.nextElementSibling : tr.previousElementSibling;
        if (next && next.dataset.slug) next.focus();
      }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !document.getElementById("detail").hidden) closeDetail();
    });
    var kpi = [["Ranked", "" + ROWS.length],
      ["Watchlist", ROWS.filter(function (r) { return r.wl; }).length + " / 40"],
      ["FDV/TVL med", D.comps.filter(function (c) { return c[0] === 2; })[0][4].toFixed(2)],
      ["MdAPE", "91.6%"]];
    document.getElementById("kpis").innerHTML = kpi.map(function (s) { return '<div class="stat"><span class="k">' + s[0] + '</span><span class="v">' + s[1] + '</span></div>'; }).join("");
    renderTable();
  });
}
if (typeof window !== "undefined") {
  window.RADAR_DEBUG = { rows: ROWS, derivePlan: derivePlan, softSignals: softSignals,
    confidenceOf: confidenceOf, adjustmentsFor: adjustmentsFor, recomputeValue: recomputeValue };
}
