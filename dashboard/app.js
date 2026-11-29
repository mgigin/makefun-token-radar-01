
const D = window.RADAR;
const $ = (id) => document.getElementById(id);
const CATS = D.cats.split("|"), CHAINS = D.chains.split("|");
const CONF = ["confirmed", "likely", "needs-check"];
const EFF = ["low", "med", "high"];
const MEDIAN_AGE = 677, MAX_AGE = 1095;
const SIG_NAMES = ["S1: name suggests a wrapper/asset",
  "S2: category suggests a wrapped asset",
  "S3: name hints at a stablecoin", "S4: name carries a version"];
function titleSlug(slug) {
  return slug.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}
function decRow(a, i) {
  const sig = [];
  for (let b = 0; b < 4; b++) if (a[11] & (1 << b)) sig.push(SIG_NAMES[b]);
  return { rank: i + 1, slug: a[0], name: a[1] === null ? titleSlug(a[0]) : a[1],
    catIdx: a[2], category: a[2] === -1 ? null : CATS[a[2]],
    chains: a[3] === "" ? [] : a[3].split(",").map((x) => CHAINS[+x]),
    tvl: a[4], chg: a[5], age: a[6], wl: !!a[7], conf: CONF[a[8]],
    mid: a[9], low: Math.round(a[9] * D.meta.bandLo), high: Math.round(a[9] * D.meta.bandHi),
    odds: a[10] / 10000, signals: sig };
}
const ROWS = D.rows.map(decRow);
const BY_SLUG = new Map(ROWS.map((r) => [r.slug, r]));

const PLAYBOOK_HOURS = { dex: 1, lending: 0.75, perps: 1, yld: 0.5, rwa: 1.5,
  cdp: 0.75, chain: 2, staking: 0.5, activity: 1 };
const SCEN = { ticket: 1000, drop: 0.07, horizon: 12 };
function verdictFor(r, sc) {
  const p = r.plan, gas = p.cost - depositFor(r.tvl);
  const drop = r.mid * sc.drop * (sc.ticket / r.tvl) * r.odds;
  const charge = sc.ticket * 0.04 * (sc.horizon / 52);
  const net = drop - gas - charge, hrs = PLAYBOOK_HOURS[p.playbook] || 1, netHr = net / hrs;
  return { drop: drop, gas: gas, charge: charge, net: net, netHr: netHr,
    verdict: net > 0 && netHr >= 25 ? "FARM" : net > 0 ? "MARGINAL" : "SKIP" };
}
function applyVerdicts() { ROWS.forEach(function (r) { r.v = verdictFor(r, SCEN); }); }

function recomputeValue(r) {
  const catEff = r.category === null ? 1 : (D.catEff[r.catIdx] || 1);
  const growth = r.chg === null ? 1 : Math.min(2, Math.max(0.5, 1 + r.chg / 100));
  const fitted = Math.pow(10, D.meta.curveA + D.meta.curveB * Math.log10(Math.max(r.tvl, 1))) * catEff * growth;
  const mid = Math.round(fitted);
  return { fitted: fitted, mid: mid, low: Math.round(mid * D.meta.bandLo),
    high: Math.round(mid * D.meta.bandHi), catEff: catEff,
    catN: r.catIdx < 0 ? 0 : (D.catN[r.catIdx] || 0), growth: growth };
}

const CONF_LAUNCH = { confirmed: 1, likely: 0.85, "needs-check": 0.6 };
(function applyRankScores() {
  const mids = ROWS.map((r) => r.mid);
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
const MAXSCORE = Math.max.apply(null, ROWS.map((r) => r.rankScore));

function fmt(n) { return "$" + Math.round(n).toLocaleString("en-US"); }
function stat(k, v, s) { return '<div class="stat"><span class="k">' + k + '</span><span class="v">' + v +
  '</span>' + (s === undefined ? '' : '<span class="s">' + s + '</span>') + '</div>'; }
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


const CATEGORY_PLAYBOOK = { Dexs: "dex", "Liquidity Manager": "dex",
  Lending: "lending", "Uncollateralized Lending": "lending", "Collateral Markets": "lending",
  Derivatives: "perps", "Basis Trading": "perps", "Interest Rate Derivatives": "perps",
  "Options Vault": "perps", Yield: "yld", "Yield Aggregator": "yld",
  "Leveraged Farming": "yld", Farm: "yld", RWA: "rwa",
  "Onchain Capital Allocator": "rwa", "Risk Curators": "rwa",
  CDP: "cdp", "CDP Manager": "cdp", "Dual-Token Stablecoin": "cdp",
  "Stablecoin Wrapper": "cdp", Chain: "chain", "Staking Pool": "staking",
  Restaking: "staking" };
const PLAYBOOK_LABEL = { "dex": "DEX LP", lending: "Lending",
  perps: "Perpetuals", "yld": "Yield vault",
  "rwa": "RWA vault", "cdp": "CDP",
  "chain": "Chain-native", staking: "Staking",
  activity: "Activity" };
const PLAYBOOK_EFFORT = { "dex": "med", lending: "med", perps: "high",
  "yld": "low", "rwa": "low", "cdp": "med",
  "chain": "med", staking: "low", activity: "med" };
const PLAYBOOK_CADENCE = { "dex": "Weekly: check impermanent loss, volume and fees; rebalance monthly.",
  lending: "Weekly: check the health factor and borrow rate.",
  perps: "Daily: check funding rates and stops; close the position weekly.",
  "yld": "Weekly: harvest and compound; monthly: compare with its category.",
  "rwa": "Monthly: check the net asset value and allocation.",
  "cdp": "Weekly: check the collateral ratio.",
  "chain": "Weekly: one transaction set per week for four weeks.",
  staking: "Weekly: check rewards; monthly: compound into the stake.",
  activity: "Weekly: repeat the core action; monthly: review the activity log." };

const PLAYBOOK_TIME = { "dex": "~1 hr", lending: "~45 min", perps: "~1 hr",
  "yld": "~30 min", "rwa": "~1-2 hrs", "cdp": "~45 min",
  "chain": "~2 hrs / 4 wks", staking: "~30 min", activity: "~1 hr / 4 wks" };
const PLAYBOOK_RISKS = { "dex": ["Impermanent loss if the volatile side moves.",
    "Smart-contract risk in the pool and router."],
  lending: ["Liquidation if collateral falls and health drops.",
    "Borrow rates can rise faster than supply yield."],
  perps: ["Leverage magnifies losses; stops can slip.",
    "Funding can turn against you for days at a time."],
  "yld": ["The vault's strategy can change; yield is not guaranteed.",
    "Risk stacks: the vault plus each protocol it routes to."],
  "rwa": ["Redemption may be gated or delayed by the lockup.",
    "Off-chain assets depend on the issuer's reporting."],
  "cdp": ["Liquidation if the collateral ratio falls below the minimum.",
    "The minted stablecoin can depeg."],
  "chain": ["Bridge risk on the way in and out.", "A new chain's apps can be unaudited."],
  staking: ["Slashing or validator downtime cuts rewards.",
    "Unbonding locks funds for a period."],
  activity: ["Rewards may change without notice.",
    "Smart-contract risk in the core contracts."] };
const PLAYBOOK_ASSETS = { "dex": (c) => [c.native, "USDC"],
  lending: (c) => [c.native, "USDC"],
  perps: () => ["USDC"],
  "yld": () => ["USDC"],
  "rwa": () => ["USDC"],
  "cdp": (c) => [c.native, "USDC"],
  "chain": (c) => [c.native, "USDC"],
  staking: (c) => [c.native],
  activity: () => ["USDC"] };

const ACTIVITY_CORE = {
  "Prediction Market": c=>"Place a small prediction trade on a market you follow on " + c.name + ", staking " + fmt(c.deposit / 5) + " of USDC on the outcome you researched.",
  "OTC Marketplace": c=>"List a small over-the-counter order of " + fmt(c.deposit / 2) + " of USDC on " + c.name + " and fill one counterparty order at a fair price.",
  Insurance: c=>"Buy cover worth " + fmt(c.deposit) + " of USDC for a protocol you already use, through " + c.name + " on " + c.primary + ".",
  Payments: c=>"Pay a real invoice of " + fmt(c.deposit / 5) + " of USDC through " + c.name + " on " + c.primary + ", and keep the receipt.",
  "Governance Incentives": c=>"Vote on one active proposal through " + c.name + " and stake " + fmt(c.deposit / 2) + " of USDC for the governance incentives it pays.",
  "Crypto Card Issuer": c=>"Top up the " + c.name + " card with " + fmt(c.deposit / 2) + " of USDC and spend it on two ordinary purchases this week.",
  Privacy: c=>"Move " + fmt(c.deposit / 2) + " of USDC through " + c.name + "'s shielded pool on " + c.primary + ", then withdraw it to a fresh address.",
  Indexes: c=>"Buy " + fmt(c.deposit) + " of the " + c.name + " index token on " + c.primary + " and hold it as a single diversified position.",
  CeDeFi: c=>"Deposit " + fmt(c.deposit) + " of USDC into " + c.name + "'s custodial yield product on " + c.primary + "; note the stated rate and lockup.",
};
function activityCore(c) {
  const fn = c.category !== null ? ACTIVITY_CORE[c.category] : undefined;
  if (fn) return fn(c);
  return "Use " + c.name + "'s core product on " + c.primary + " with " + fmt(c.deposit / 2) + " of USDC, and record what you did and what it cost.";
}
const PLAYBOOK_STEPS = {
  dex: [c=>"Bridge " + fmt(c.deposit) + " USDC + " + fmt(20) + " " + c.native + " gas to " + c.primary + "; open " + c.name + "'s swap page.", c=>"Swap half the USDC into " + c.native + " for both sides of the " + c.name + " pool.", c=>"Add both assets to " + c.name + "'s deepest pool on " + c.primary + "; keep the LP receipt.", c=>"Check weekly: impermanent loss, pool volume, your fee share; top up only when volume is rising.",],
  lending: [c=>"Deposit " + fmt(c.deposit) + " USDC as supply collateral into " + c.name + " on " + c.primary + "; confirm the supply receipt.", c=>"Borrow " + fmt(c.deposit * 0.4) + " of " + c.native + " against the deposit at a loan-to-value below 50 percent.", c=>"Re-supply the borrowed " + c.native + " into " + c.name + " to loop once; keep the health factor above 2.", c=>"Check the health factor and borrow rate weekly; repay part of the loan if the factor drops under 1.8.",],
  perps: [c=>"Deposit " + fmt(c.deposit) + " USDC as margin into " + c.name + " on " + c.primary + "; keep half unallocated as a buffer.", c=>"Open a small perpetual position of " + fmt(c.deposit * 2) + " notional, leverage at most 3x, stop-loss 5 percent away.", c=>"Check funding rates daily; close the position if funding turns against you for three days in a row.", c=>"Close the position and withdraw the margin at the end of the week; never leave leverage unattended over a weekend.",],
  yld: [c=>"Deposit " + fmt(c.deposit) + " USDC into " + c.name + "'s highest-TVL vault on " + c.primary + "; confirm the vault share token.", c=>"Read the vault's strategy note and which protocols it routes to before adding more.", c=>"Harvest rewards weekly and compound them back while its 7-day TVL is not falling.", c=>"Compare the vault's yield with the category median monthly; rotate only after two weak months.",],
  rwa: [c=>"Check whether " + c.name + " on " + c.primary + " needs KYC or an allowlist; complete it before depositing.", c=>"Deposit " + fmt(c.deposit) + " USDC into " + c.name + "'s vault; keep the receipt token.", c=>"Read the latest allocation report and confirm the underlying assets match what the vault claims to hold.", c=>"Redeem in tranches at the end of the lockup; record the realised yield for tax.",],
  cdp: [c=>"Deposit " + fmt(c.deposit) + " of " + c.native + " as collateral into " + c.name + " on " + c.primary + "; confirm the vault is open.", c=>"Mint " + fmt(c.deposit * 0.4) + " of the protocol's stablecoin at a collateral ratio above 200 percent.", c=>"Check the collateral ratio weekly; top up collateral if the ratio falls under 180 percent.", c=>"Repay the minted stablecoin and close the vault to reclaim the collateral.",],
  chain: [c=>"Bridge " + fmt(c.deposit) + " USDC plus gas to " + c.primary + " on the chain's official bridge; confirm the funds arrive.", c=>"Use " + c.name + "'s flagship apps weekly: one swap, one liquidity or staking action, one governance vote if offered.", c=>"Stake " + fmt(c.deposit / 2) + " of the chain's native token with a reputable validator if staking is live.", c=>"Keep a regular transaction cadence for four weeks, then review which apps you use and drop the rest.",],
  staking: [c=>"Stake " + fmt(c.deposit) + " of " + c.native + " with " + c.name + " on " + c.primary + "; keep the staking receipt token.", c=>"If restaking is offered, restake the receipt once to a single operator with a public track record.", c=>"Check validator performance and rewards weekly; switch operators only if rewards miss for two weeks.", c=>"Plan the unstake in advance: note the unbonding period and start it before you need the funds.",],
  activity: [c=>"Create your " + c.name + " account on " + c.primary + " and fund it with " + fmt(c.deposit) + " of USDC.", c=>activityCore(c), c=>"Repeat the core action weekly for four weeks, keeping a simple log of dates and amounts.", c=>"Review your activity log monthly; stop any action that costs more in fees than it earns in rewards.",],
};
function bumpEffort(base, steps) {
  return EFF[Math.min(2, EFF.indexOf(base) + steps)];
}

function derivePlan(r) {
  const primary = r.chains[0] || "Ethereum";
  const ctx = { name: r.name, slug: r.slug, category: r.category, chains: r.chains,
    primary: primary, native: nativeAsset(primary), deposit: depositFor(r.tvl),
    tvl: r.tvl, change7d: r.chg === null ? 0 : r.chg,
    ageDaysEff: r.age === null ? MEDIAN_AGE : r.age, confidence: r.conf };
  const playbook = (r.category !== null && CATEGORY_PLAYBOOK[r.category]) || "activity";
  const steps = PLAYBOOK_STEPS[playbook].map((fn) => fn(ctx).trim());
  const gasTotal = gasPerTx(primary) * steps.length;
  const cost = Math.max(1, Math.round((ctx.deposit + gasTotal) * 100) / 100);
  const costBreakdown = "\u2248" + fmt(cost) + " total: " + fmt(ctx.deposit) +
    " deposit + ~" + fmt(gasTotal) + " gas across " + steps.length +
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

ROWS.forEach(function (r) { r.plan = derivePlan(r); });
applyVerdicts();

const state = { sortKey: "rank", sortDir: 1, q: "", cat: "", chain: "", tvl: "", conf: "", lane: "all" };
const TVL_BUCKETS = { lt10: (v) => v < 1e7,
  b10_50: (v) => v >= 1e7 && v < 5e7,
  b50_250: (v) => v >= 5e7 && v < 25e7,
  b250_1b: (v) => v >= 25e7 && v < 1e9,
  gt1b: (v) => v >= 1e9 };
function filteredRows() {
  const q = state.q.trim().toLowerCase();
  return ROWS.filter(function (r) {
    if (state.lane === "farm" && r.v.verdict !== "FARM") return false;
    if (state.lane === "marginal" && r.v.verdict !== "MARGINAL") return false;
    if (state.lane === "skip" && r.v.verdict !== "SKIP") return false;
    if (state.lane === "watchlist" && !r.wl) return false;
    if (q && (r.name.toLowerCase().indexOf(q) === -1 && r.slug.indexOf(q) === -1 &&
        (r.category || "").toLowerCase().indexOf(q) === -1)) return false;
    if (state.cat && r.category !== state.cat) return false;
    if (state.chain && r.chains.indexOf(state.chain) === -1) return false;
    if (state.tvl && !TVL_BUCKETS[state.tvl](r.tvl)) return false;
    if (state.conf && r.conf !== state.conf) return false;
    return true;
  });
}
const VD_ORDER = { FARM: 0, MARGINAL: 1, SKIP: 2 };
const SORT_VAL = { rank: (r) => r.rank,
  name: (r) => r.name.toLowerCase(),
  category: (r) => (r.category || "").toLowerCase(),
  chain: (r) => r.chains[0] || "",
  tvl: (r) => r.tvl,
  mid: (r) => r.mid,
  odds: (r) => r.odds,
  verdict: (r) => VD_ORDER[r.v.verdict],
  netHr: (r) => r.v.netHr };
function sortedRows(list) {
  const k = state.sortKey, dir = state.sortDir, f = SORT_VAL[k];
  return list.slice().sort(function (a, b) {
    const va = f(a), vb = f(b);
    const d = va < vb ? -1 : va > vb ? 1 : a.rank - b.rank;
    return d * dir;
  });
}

const GMIN = Math.min.apply(null, ROWS.map((r) => r.low));
const GMAX = Math.max.apply(null, ROWS.map((r) => r.high));
const LMIN = Math.log10(GMIN), LMAX = Math.log10(GMAX);
function pct(v) { return ((Math.log10(v) - LMIN) / (LMAX - LMIN)) * 100; }
function valueBar(r) {
  const a = pct(r.low).toFixed(1), b = pct(r.high).toFixed(1), m = pct(r.mid).toFixed(1);
  return '<span class="vbar"><span class="vfill" style="left:' + a + '%;width:' + (b - a).toFixed(1) + '%"></span>' +
    '<span class="vmid" style="left:' + m + '%"></span></span>' +
    '<span class="vmid-txt">' + fmtShort(r.mid) + '</span>';
}

function rowHtml(r) {
  const chg = r.chg === null ? '<span class="muted">n/a</span>' :
    '<span class="' + (r.chg >= 0 ? "up" : "down") + '">' + (r.chg >= 0 ? "+" : "") + r.chg.toFixed(1) + '%</span>';
  const cc = state.chain && r.chains.indexOf(state.chain) > 0 ?
    [state.chain].concat(r.chains.filter((c) => c !== state.chain)) : r.chains;
  const chainCell = esc(cc[0] || "") +
    (cc.length > 1 ? ' <span class="muted">+' + (cc.length - 1) + '</span>' : "");
  const vc = r.v.verdict === "FARM" ? "farm" : r.v.verdict === "MARGINAL" ? "marg" : "skip";
  const net = r.v.netHr;
  const netCell = '<span class="' + (net > 0 ? "up" : net < 0 ? "down" : "mut") + '">' +
    (net >= 0 ? "+" : "") + "$" + net.toFixed(2) + '</span>';
  return '<tr tabindex="0" data-slug="' + esc(r.slug) + '" aria-label="' + esc(r.name) + ', rank ' + r.rank + '">' +
    '<td class="num">' + r.rank + '</td>' +
    '<td><span class="nm">' + esc(r.name) + '</span>' +
    (r.wl ? ' <span class="wl" title="On the watchlist">W</span>' : '') + '</td>' +
    '<td>' + esc(r.category || "") + '</td>' +
    '<td>' + chainCell + '</td>' +
    '<td class="num">' + fmtShort(r.tvl) + ' <span class="chg">' + chg + '</span></td>' +
    '<td>' + valueBar(r) + '</td>' +
    '<td class="num">' + Math.round(r.odds * 100) + '%</td>' +
    '<td><span class="vd ' + vc + '">' + r.v.verdict + '</span></td>' +
    '<td class="num">' + netCell + '</td></tr>';
}
function renderTable() {
  const list = sortedRows(filteredRows());
  $("rows").innerHTML = list.map(rowHtml).join("") ||
    '<tr><td colspan="9" class="empty">No protocols match the current filters.</td></tr>';
  $("count").textContent = "Showing " + list.length + " of " + ROWS.length + " rows";
  document.querySelectorAll("#board th[data-k]").forEach(function (th) {
    th.setAttribute("aria-sort", th.dataset.k === state.sortKey ?
      (state.sortDir === 1 ? "ascending" : "descending") : "none");
    th.classList.toggle("sorted", th.dataset.k === state.sortKey);
  });
}

function renderKpis() {
  const vc = { FARM: 0, MARGINAL: 0, SKIP: 0 };
  ROWS.forEach(function (r) { vc[r.v.verdict]++; });
  const kpi = [["Ranked", "" + ROWS.length, "watchlist 40 / 40"],
    ["Implied total", fmtShort(D.meta.impliedTotal), "203 rows"],
    ["Walk-forward miss", "×" + D.ev[4][1].toFixed(2), "leave-one-out ×" + D.ev[4][0].toFixed(2)],
    ["Range holds", D.range[0] + "% / " + D.range[1] + "%", "p25–p75 / p10–p90, LOO"],
    ["Token odds Brier", D.meta.brier.toFixed(3), "vs " + D.meta.baseBrier.toFixed(3) + " base rate"],
    ["Worth farming", vc.FARM + " FARM", vc.MARGINAL + " marginal · " + vc.SKIP + " skip"]];
  $("kpis").innerHTML = kpi.map((s) => stat(s[0], s[1], s[2])).join("");
  $("formula").textContent = "Implied value = 10^(" + D.meta.curveA.toFixed(2) + " + " +
    D.meta.curveB.toFixed(2) + "·log10 TVL) × category × growth · token odds (peers' record) · " +
    "verdict = drop − fees − T-bill charge";
}
function renderAccounting() {
  const a = D.acct;
  const segs = [["Ranked", a[0], "a-ranked"], ["Token recorded", a[2], "a-token"],
    ["Bridge", a[3], "a-bridge"], ["CEX", a[4], "a-cex"], ["Liquid / staked", a[5], "a-liq"],
    ["BTC wrappers", a[6], "a-btc"], ["Name keyword", a[7], "a-name"]];
  $("acctbar").innerHTML = segs.map((s) => '<i class="' + s[2] + '" style="width:' + (s[1] / 758 * 100).toFixed(1) + '%"></i>').join("");
  $("acctlegend").textContent = "Ranked " + a[0] + " (watchlist " + a[1] + ") · Token recorded " +
    a[2] + " · Bridge " + a[3] + " · CEX " + a[4] + " · Liquid/staked " + a[5] +
    " · BTC wrappers " + a[6] + " · Name keyword " + a[7] + " — 758 of 758 accounted for";
}

const LADDER_LABELS = ["Flat median multiple", "+ Size curve", "+ Category effect", "+ 7-day growth",
  "+ Category + growth", "+ Age", "+ Chain count"];
const VD_LABEL = ["Baseline", "Kept", "Kept (jointly)", "Tested, not kept"];
const VD_CLASS = ["", "kpt", "kptj", "nkt"];
function renderEvidence() {
  $("ladderrows").innerHTML = D.ev.map((e, i) => '<tr><td>' + LADDER_LABELS[i] + '</td><td class="num">×' + e[0].toFixed(2) +
      ' (MdAPE ' + e[2].toFixed(1) + '%)</td><td class="num">×' + e[1].toFixed(2) +
      ' (MdAPE ' + e[3].toFixed(1) + '%)</td><td class="' + VD_CLASS[e[4]] + '">' + VD_LABEL[e[4]] + '</td></tr>').join("");
  const oddsLabels = ["0–1y", "1–2y", "2–3y", "3+y", "Global base"];
  $("oddsrows").innerHTML = D.odds.map((o, i) => '<tr><td>' + oddsLabels[i] + '</td><td class="num">' + D.oddsN[i] +
      '</td><td class="num">' + (o * 100).toFixed(1) + '%</td></tr>').join("") + '<tr><td colspan="3" class="muted">Brier score ' + D.meta.brier.toFixed(3) +
    ' vs ' + D.meta.baseBrier.toFixed(3) + ' for the base rate — buckets kept.</td></tr>';
  $("rangerows").innerHTML = '<tr><td>Inside p25–p75 (stated 50%)</td><td class="num">' + D.range[0] +
    '%</td><td class="num">' + D.range[2] + '%</td></tr>' +
    '<tr><td>Inside p10–p90 (stated 80%)</td><td class="num">' + D.range[1] +
    '%</td><td class="num">' + D.range[3] + '%</td></tr>';
  $("scattercap").textContent = "203 board rows (blue); gold = fitted curve, dashed = residual band p25–p75. Log scales.";
  drawScatter();
}
function drawScatter() {
  const cv = $("scatter");
  if (!cv || !cv.getContext) return;
  const ctx = cv.getContext("2d"), W = cv.width, H = cv.height;
  const bx = ROWS.map((r) => Math.log10(Math.max(r.tvl, 1)));
  const by = ROWS.map((r) => Math.log10(Math.max(r.mid, 1)));
  const x0 = Math.floor(Math.min.apply(null, bx));
  const x1 = Math.ceil(Math.max.apply(null, bx));
  const y0 = Math.floor(Math.min.apply(null, by));
  const y1 = Math.ceil(Math.max.apply(null, by));
  const L = 46, R = 10, T = 10, B = 26;
  const X = (v) => L + (v - x0) / (x1 - x0) * (W - L - R);
  const Y = (v) => H - B - (v - y0) / (y1 - y0) * (H - T - B);
  ctx.clearRect(0, 0, W, H);
  ctx.strokeStyle = "#232c35"; ctx.fillStyle = "#8296a5";
  ctx.font = "11px sans-serif"; ctx.textAlign = "center";
  let g;
  for (g = x0; g <= x1; g++) {
    ctx.beginPath(); ctx.moveTo(X(g), T); ctx.lineTo(X(g), H - B); ctx.stroke();
    ctx.fillText(fmtShort(Math.pow(10, g)), X(g), H - 8);
  }
  ctx.textAlign = "right";
  for (g = y0; g <= y1; g++) {
    ctx.beginPath(); ctx.moveTo(L, Y(g)); ctx.lineTo(W - R, Y(g)); ctx.stroke();
    ctx.fillText(fmtShort(Math.pow(10, g)), L - 4, Y(g) + 4);
  }
  ctx.strokeStyle = "rgba(232,182,76,.45)"; ctx.setLineDash([4, 4]);
  ctx.beginPath();
  for (let x = x0; x <= x1; x += 0.05) {
    const y = D.meta.curveA + D.meta.curveB * x + Math.log10(D.meta.bandLo);
    if (x === x0) ctx.moveTo(X(x), Y(y)); else ctx.lineTo(X(x), Y(y));
  }
  ctx.stroke(); ctx.beginPath();
  for (let x = x0; x <= x1; x += 0.05) {
    const y = D.meta.curveA + D.meta.curveB * x + Math.log10(D.meta.bandHi);
    if (x === x0) ctx.moveTo(X(x), Y(y)); else ctx.lineTo(X(x), Y(y));
  }
  ctx.stroke(); ctx.setLineDash([]);
  ctx.strokeStyle = "#e8b64c"; ctx.lineWidth = 2; ctx.beginPath();
  for (let x = x0; x <= x1; x += 0.05) {
    const y = D.meta.curveA + D.meta.curveB * x;
    if (x === x0) ctx.moveTo(X(x), Y(y)); else ctx.lineTo(X(x), Y(y));
  }
  ctx.stroke(); ctx.lineWidth = 1;
  ctx.fillStyle = "#6cb6ff";
  for (let i = 0; i < bx.length; i++) { ctx.beginPath(); ctx.arc(X(bx[i]), Y(by[i]), 2, 0, 6.29); ctx.fill(); }
}

function renderLanes() {
  const vc = { FARM: 0, MARGINAL: 0, SKIP: 0 };
  ROWS.forEach(function (r) { vc[r.v.verdict]++; });
  const wl = ROWS.filter((r) => r.wl).length;
  const lanes = [["all", "All " + ROWS.length], ["farm", "FARM " + vc.FARM],
    ["marginal", "MARGINAL " + vc.MARGINAL], ["skip", "SKIP " + vc.SKIP],
    ["watchlist", "Watchlist " + wl]];
  $("lanes").innerHTML = lanes.map((l) => '<button type="button" role="tab" data-lane="' + l[0] + '" aria-selected="' +
      (state.lane === l[0]) + '">' + l[1] + '</button>').join("");
  $("lanes").querySelectorAll("button").forEach(function (b) {
    b.addEventListener("click", function () {
      state.lane = b.dataset.lane; renderLanes(); renderTable();
    });
  });
}
function onScenario() {
  SCEN.ticket = +$("sTicket").value; SCEN.drop = +$("sDrop").value; SCEN.horizon = +$("sHorizon").value;
  applyVerdicts(); renderKpis(); renderLanes(); renderTable();
  if (!$("detail").hidden && lastRow) openDetail(lastRow, true);
}

let lastRow = null;
function openDetail(slug, keep) {
  const r = BY_SLUG.get(slug);
  if (!r) return;
  lastRow = slug;
  const p = r.plan, v = recomputeValue(r), vd = r.v;
  const listed = r.age === null ? "not reported" : Math.round(r.age) + " days";
  const sig = r.signals.length ?
    r.signals.map((s) => '<span class="sig">' + esc(s) + '</span>').join("") : "none";
  const catTxt = v.catN === 0 ? "no effect" :
    "×" + v.catEff.toFixed(3) + " [" + esc(r.category || "") + " n=" + v.catN + "]";
  const vc = vd.verdict === "FARM" ? "farm" : vd.verdict === "MARGINAL" ? "marg" : "skip";
  const el = $("detail");
  el.innerHTML =
    '<div class="dhead"><div><h2 tabindex="-1" id="dtitle">#' + r.rank + ' ' + esc(r.name) + '</h2>' +
    '<div class="dsub">' + esc(r.category || "") + ' · ' + r.chains.map(esc).join(", ") +
    (r.wl ? ' · <span class="wl" title="On the watchlist">WATCHLIST</span>' : "") + '</div></div>' +
    '<button id="dclose" type="button" aria-label="Close detail">×</button></div>' +
    '<div class="dgrid">' + stat("TVL", fmt(r.tvl)) +
    stat("7-day change", r.chg === null ? "n/a" : (r.chg >= 0 ? "+" : "") + r.chg.toFixed(2) + "%") +
    stat("Age", listed) + stat("Token odds", Math.round(r.odds * 100) + "%") +
    stat("Rank score", r.rankScore.toFixed(2) + " / " + MAXSCORE.toFixed(2)) +
    stat("Launch likelihood", Math.round(r.launch * 100) + "%") +
    stat("Farm ease", Math.round(r.ease * 100) + "%") + '</div>' +
    '<h3>Verdict — ' + esc(vd.verdict) + '</h3>' +
    '<div class="verd"><span class="vd ' + vc + '">' + vd.verdict + '</span> ' +
    '<span class="net">' + (vd.net >= 0 ? "+" : "") + "$" + vd.net.toFixed(2) + ' net</span>' +
    '<div class="dgrid">' + stat("Expected drop", "$" + vd.drop.toFixed(2)) +
    stat("Fees (gas)", "$" + vd.gas.toFixed(2)) +
    stat("Capital charge", "$" + vd.charge.toFixed(2)) +
    stat("Net / hour", (vd.netHr >= 0 ? "+" : "") + "$" + vd.netHr.toFixed(2)) + '</div>' +
    '<p class="muted">Ticket $' + SCEN.ticket.toLocaleString("en-US") + ' · drop ' + Math.round(SCEN.drop * 100) +
    '% · ' + SCEN.horizon + ' wk · T-bill 4%/yr. Expected drop = implied × drop share × ticket/TVL × token odds. The deposit is recovered on exit.</p></div>' +
    '<h3>Implied value</h3>' + valueBar(r) +
    '<div class="valrow"><span>Low <b>' + fmt(r.low) + '</b></span><span>Mid <b>' + fmt(r.mid) + '</b></span><span>High <b>' + fmt(r.high) + '</b></span></div>' +
    '<p class="formula">10^(' + D.meta.curveA.toFixed(4) + ' + ' + D.meta.curveB.toFixed(4) +
    '·log10 TVL) × category ' + catTxt + ' × growth ' + v.growth.toFixed(3) +
    ' = <b>' + fmt(r.mid) + '</b></p>' +
    '<p class="muted">Fitted to the 128 traded tokens (log-log OLS, R² ' + D.meta.curveR2.toFixed(3) +
    '). The range is the model’s own leave-one-out residual spread (p25–p75).</p>' +
    '<h3>Why it passed the filter</h3>' +
    '<ul><li>Records no token in the snapshot (gecko_id and symbol both null) — a record, not proof.</li>' +
    '<li>Not a wrapped, staked, liquid or receipt product of a tokened protocol.</li>' +
    '<li>Confidence <b>' + r.conf + '</b> — soft signals: ' + sig + '.</li>' +
    (r.wl ? '<li>On the house watchlist (40 protocols).</li>' : "") + '</ul>' +
    '<h3>Farm plan — ' + esc(p.label) + '</h3>' +
    '<div class="planmeta"><span>Cost <b>' + esc(p.costBreakdown) + '</b></span>' +
    '<span>Effort <b>' + p.effort + '</b></span>' +
    '<span>Time <b>' + esc(p.time) + '</b></span>' +
    '<span>Cadence <b>' + esc(p.cadence) + '</b></span>' +
    '<span>Chains <b>' + p.chains.map(esc).join(", ") + '</b></span>' +
    '<span>Assets <b>' + p.assets.map(esc).join(", ") + '</b></span></div>' +
    '<ol class="steps">' + p.steps.map((s) => "<li>" + esc(s) + "</li>").join("") + '</ol>' +
    '<h3>Risks</h3><ul>' + p.risks.map((s) => "<li>" + esc(s) + "</li>").join("") + '</ul>';
  el.hidden = false;
  $("dclose").addEventListener("click", closeDetail);
  if (!keep) { $("dtitle").focus(); el.scrollIntoView({ block: "nearest" }); }
}
function closeDetail() {
  const el = $("detail");
  el.hidden = true;
  el.innerHTML = "";
  if (lastRow) {
    const tr = document.querySelector('tr[data-slug="' + lastRow + '"]');
    if (tr) tr.focus();
  }
}

if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", function () {
    const fillSel = (id, list) => { const s = $(id); list.forEach((c) => { const o = document.createElement("option"); o.value = c; o.textContent = c; s.appendChild(o); }); };
    fillSel("fCat", CATS); fillSel("fChain", CHAINS);
    const bind = (id, ev, key) => $(id).addEventListener(ev, (e) => { state[key] = e.target.value; renderTable(); });
    bind("q", "input", "q"); bind("fCat", "change", "cat"); bind("fChain", "change", "chain");
    bind("fTvl", "change", "tvl"); bind("fConf", "change", "conf");
    document.querySelectorAll("#board th[data-k]").forEach(function (th) {
      th.addEventListener("click", function () {
        const k = th.dataset.k;
        if (state.sortKey === k) state.sortDir = -state.sortDir;
        else { state.sortKey = k; state.sortDir = 1; }
        renderTable();
      });
    });
    $("rows").addEventListener("click", function (e) {
      const tr = e.target.closest("tr[data-slug]");
      if (tr) openDetail(tr.dataset.slug);
    });
    $("rows").addEventListener("keydown", function (e) {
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
      if (e.key === "Escape" && !$("detail").hidden) closeDetail();
    });
    $("sTicket").addEventListener("change", onScenario);
    $("sDrop").addEventListener("change", onScenario);
    $("sHorizon").addEventListener("change", onScenario);
    $("scennote").textContent = "Defaults $1,000 / 7% / 12 wk — change to re-price every row.";
    renderKpis(); renderAccounting(); renderEvidence(); renderLanes(); renderTable();
  });
}
if (typeof window !== "undefined") {
  window.RADAR_DEBUG = { rows: ROWS, derivePlan: derivePlan, verdictFor: verdictFor,
    recomputeValue: recomputeValue };
}
