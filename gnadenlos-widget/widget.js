// GNADENLOS Clans: Kriegsstand je Clan (CK oder CWL-Tag), CWL-Woche und CK-Monat. Tippen wechselt den Clan.
const API = "https://gnadenlos-tm.de/api/widget";
const P = (light, dark) => ({ light, dark });
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const system = ({ ground = { light: "#FFFFFF", dark: "#1F1F1F" }, well = { light: "#F4F4F4", dark: "#2C2C2C" }, ink = { light: "#1A1A1A", dark: "#EFEFEF" }, gray = { light: "#1A1A1AB3", dark: "#EFEFEFB3" }, accent = ink, muted = { light: "#1A1A1A9E", dark: "#EFEFEF8C" } } = {}) => {
  const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: ink, lineLimit: 1, ...o }), pill = (label, color, { icon, font = 15, ...o }) => HStack({ spacing: 6, clip: "capsule", ...o }, icon ? Icon(icon, { font: 17, weight: "semibold", color }) : null, t(label, font, "semibold", { color, padding: { trailing: icon ? 4 : 0 } }));
  return { ground, well, ink, gray, accent, muted, t, second: (s, font = 15, o = {}) => t(s, font, "regular", { color: gray, ...o }),
    main: (label, action, args, o = {}) => Button({ action, args }, pill(label, ground, { height: 40, padding: { horizontal: 16 }, background: ink, ...o })),
    quiet: (label, action, args, o = {}) => Button({ action, args }, pill(label, ink, { height: 32, padding: { horizontal: 12 }, border: { color: { color: ink, opacity: 0.2 }, width: 1 }, ...o })),
    round: (icon, label, action, args, o = {}) => Button({ action, args }, Icon(icon, { label, font: 17, color: gray, width: 32, height: 32, ...o })),
    tile: (name, o = {}) => Icon(name, { font: 20, color: accent, width: 36, height: 36, background: well, cornerRadius: 12, ...o }),
    hero: (label, value, font = 34, o = {}) => VStack({ align: "leading", spacing: 2 }, t(label, 15, "regular", { color: gray }), t(value, font, "bold", { contentTransition: "numericText", accentable: true, ...o })),
    pair: (title, line, font = 15, o = {}) => VStack({ align: "leading", spacing: font > 13 ? 6 : 4, maxWidth: "infinity", frameAlign: "leading" }, t(title, font, "semibold", o), line ? t(line, font, "regular", { color: gray, ...o }) : null),
    chip: (value, font = 15, o = {}) => t(value, font, "bold", { color: ground, background: accent, cornerRadius: 10, height: 36, padding: { horizontal: 8 }, ...o }),
    box: (o, ...kids) => VStack({ align: "leading", spacing: 6, padding: 12, background: well, cornerRadius: 16, ...o }, kids),
    root: { containerBackground: { linear: [ground, ground] }, tint: accent, color: ink, lineGap: 3, padding: 4, ...FULL } }; };

const INK = "#FFFFFF", ACC = "#8AB4FF";
const { t, second, round, quiet, well, root: base } = system({ ground: P("#0E1530", "#0B1022"), well: P("#1B2547", "#18203D"), ink: INK, gray: "#FFFFFFB3", accent: ACC, muted: "#FFFFFF8C" });
const MUTED = "#FFFFFF8C", LEFT = { maxWidth: "infinity", frameAlign: "leading" };
const num = (ctx, x, d = 1) => new Intl.NumberFormat(ctx.locale, { maximumFractionDigits: d }).format(x ?? 0);
const monthName = (ctx, key) => { const m = /^(\d{4})-(\d{2})/.exec(key || ""); return m ? new Intl.DateTimeFormat(ctx.locale, { month: "long", timeZone: "UTC" }).format(Date.UTC(+m[1], +m[2] - 1, 1)) : ""; };

function pick(ctx) {
  const clans = ctx.state.data?.clans || [];
  let i = clans.findIndex(c => c.tag === ctx.state.tag);
  if (i < 0) i = 0;
  return { clans, clan: clans[i] || null, i };
}
function phase(ctx, w) {
  if (!w) return "none";
  if (w.state === "warEnded" || (w.endTime && ctx.now >= w.endTime)) return "ended";
  if (w.state === "preparation" && !(w.startTime && ctx.now >= w.startTime)) return "prep";
  return "war";
}
const kind = w => !w ? "Clankrieg" : w.type === "cwl" ? "CWL-Tag " + (w.day || "") : "Clankrieg";
const score = w => (w?.stars?.[0] ?? 0) + " : " + (w?.stars?.[1] ?? 0);
const verdict = w => { const [a, b] = w.stars || [0, 0], [da, db] = w.destruction || [0, 0]; return a > b || (a === b && da > db) ? "Sieg" : a < b || da < db ? "Niederlage" : "Unentschieden"; };
const record = ck => ck ? ck.wins + " S · " + ck.losses + " N · " + ck.draws + " U" : "";
const timer = ms => Text({ date: ms, style: "timer", font: 15, weight: "semibold", color: INK, monospacedDigit: true, fixedSize: true });

// The line under the score: time left, start, verdict or CK record.
function status(ctx, clan) {
  const w = clan.war, p = phase(ctx, w);
  if (p === "war" && w.endTime) return HStack({ spacing: 4 }, second("noch", 15, { fixedSize: true }), timer(w.endTime));
  if (p === "prep" && w.startTime) return HStack({ spacing: 4 }, second("Start in", 15, { fixedSize: true }), timer(w.startTime));
  if (p === "ended") { const v = verdict(w); return HStack({ spacing: 4 }, Icon(v === "Sieg" ? "trophy" : v === "Niederlage" ? "x-circle" : "equals", { font: 17, color: v === "Sieg" ? ACC : MUTED, style: "fill" }), t(v, 15, "semibold", { color: v === "Sieg" ? ACC : INK })); }
  return second(clan.ck ? "CK: " + record(clan.ck) : "Wartet auf den Krieg", 15, { minScale: 0.8 });
}
function heroBlock(ctx, clan, small) {
  const w = clan.war, p = phase(ctx, w);
  const label = p === "none" ? "Clankrieg" : p === "prep" ? (small ? "Vorbereitung" : kind(w) + " · Vorbereitung") : kind(w) + (!small && w.days ? " von " + w.days : "");
  return VStack({ align: "leading", spacing: 4, ...LEFT },
    second(label, 15, small ? {} : { minScale: 0.8 }),
    p === "none" ? t("Kein Krieg", small ? 17 : 20, "bold", { height: small ? 34 : 41, frameAlign: "leading" })
      : t(score(w), small ? 28 : 34, "bold", { contentTransition: "numericText", accentable: true, height: small ? 34 : 41, frameAlign: "leading" }),
    status(ctx, clan));
}
// Right column: opponent, attacks with bar, destruction. Or the CK month with no war.
function facts(ctx, clan, w) {
  const war = clan.war, p = phase(ctx, war);
  if (p === "none") return VStack({ align: "leading", spacing: 4, ...LEFT },
    t(clan.ck ? "CK " + monthName(ctx, clan.ck.month) : "CK-Monat", 15, "semibold"),
    second(clan.ck ? count(clan.ck.wars, "Krieg", "Kriege") : "Noch keine Daten", 13),
    second(clan.ck ? record(clan.ck) : "", 13));
  const [used, total] = war.attacks || [0, 0], share = total > 0 ? Math.min(1, used / total) : 0;
  return VStack({ align: "leading", spacing: 8, ...LEFT },
    t("gegen " + (war.opponent || "?"), 15, "semibold", { minScale: 0.8 }),
    HStack({ spacing: 4 }, second("Zerstörung", 13), Spacer({ minLength: 0 }), t(num(ctx, war.destruction?.[0]) + " %", 13, "semibold", { monospacedDigit: true })),
    VStack({ align: "leading", spacing: 4 },
      HStack({ spacing: 4 }, second("Angriffe", 13), Spacer({ minLength: 0 }), t(used + " / " + total, 13, "semibold", { monospacedDigit: true })),
      ZStack({ align: "leading", width: w, height: 8 }, Capsule({ fill: { color: INK, opacity: 0.18 }, width: w, height: 8 }), Capsule({ fill: ACC, width: Math.max(8, share * w), height: 8, hidden: !used }))));
}
const count = (n, one, many) => n + " " + (n === 1 ? one : many);
const refreshBtn = () => round("arrow-clockwise", "Aktualisieren", "refresh", undefined, { frameAlign: "trailing" });
function header(ctx, clan, i, n, small, noRefresh) {
  const pos = n > 1 ? (i + 1) + "/" + n : "";
  if (small) return Button({ action: "next", hidden: n < 2 }, HStack({ spacing: 4, height: 32, maxWidth: "infinity" }, t(clan.name, 15, "semibold", { minScale: 0.87, ...LEFT }), Icon("swap", { font: 17, weight: "semibold", color: ACC, label: "Nächster Clan" })));
  return HStack({ spacing: 8, height: 32 }, t(clan.name, 17, "semibold", { minScale: 0.8, ...LEFT }), second(pos, 13, { color: MUTED, fixedSize: true }),
    quiet("Clan", "next", undefined, { icon: "swap", hidden: n < 2 }), noRefresh ? null : refreshBtn());
}
// CWL week: stars per day as bars.
function cwlBlock(ctx, clan, h, extra) {
  const c = clan.cwl, today = (clan.war?.type === "cwl" ? clan.war.day : 0) - 1, max = (clan.war?.teamSize || 15) * 3;
  return VStack({ align: "leading", spacing: 4, maxWidth: "infinity", height: h },
    HStack({ spacing: 8 }, t("CWL " + monthName(ctx, c.season), 17, "semibold", LEFT), second(c.stars + " ★ · " + count(c.wins, "Sieg", "Siege"), 15, { fixedSize: true }), extra || null),
    Chart({ type: "bar", data: c.days.map((v, i) => ({ x: "T" + (i + 1), y: v ?? 0 })), color: ACC, domain: [0, max], yAxis: false, barRadius: 4, highlight: today >= 0 ? today : undefined, axisColor: MUTED, maxWidth: "infinity", maxHeight: "infinity" }));
}
// CK month: top players by points.
function ckList(ctx, clan, rowH, extra) {
  const ck = clan.ck, head = Header({ height: 32 }, t(ck ? "CK " + monthName(ctx, ck.month) + " · " + record(ck) : "CK-Monat", 17, "semibold", { minScale: 0.8, ...LEFT }), extra || null);
  if (!ck?.top?.length) return VStack({ align: "leading", spacing: 8, ...FULL }, HStack({ height: 32 }, t("CK-Monat", 17, "semibold", LEFT), extra || null), Spacer({ minLength: 0 }), Icon("sword", { font: 28, style: "duotone", color: INK, fill: ACC }), second("Noch keine CK-Punkte", 15), Spacer({ minLength: 0 }));
  return List({ id: "ck-" + clan.tag, spacing: 0 }, head, ck.top.slice(0, 10).map((p, k) => HStack({ spacing: 8, height: rowH, maxWidth: "infinity" },
    t(k + 1, 15, "semibold", { color: k === 0 ? ACC : MUTED, width: 20, frameAlign: "leading", monospacedDigit: true }), t(p.name, 15, "regular", LEFT), t(p.points + " P", 15, "semibold", { monospacedDigit: true, fixedSize: true }))));
}
function tiles(ctx, clan, w, size = 20) {
  const ck = clan.ck || { wins: 0, losses: 0, draws: 0 }, cell = (n, label) => VStack({ align: "leading", spacing: 6, padding: 12, width: (w - 16) / 3, background: well, cornerRadius: 16 }, t(n, size, "bold", { monospacedDigit: true }), second(label, 13));
  return VStack({ align: "leading", spacing: 8 }, t("CK " + (monthName(ctx, clan.ck?.month) || "Monat"), 17, "semibold"), HStack({ spacing: 8 }, cell(ck.wins, "Siege"), cell(ck.losses, "Niederl."), cell(ck.draws, "Unentsch.")));
}
function empty(ctx) {
  return VStack({ ...base, design: "rounded", spacing: 6 }, Icon("sword", { font: 34, style: "duotone", color: INK, fill: ACC }), t("GNADENLOS", 17, "semibold"), second("Keine Daten", 15));
}

widget = {
  layout: 2,
  initialState: { data: null, tag: null },
  refreshMinutes: 15,
  leftOut: { small: ["refresh"] },
  async load(ctx) {
    const r = await fetch(API);
    if (!r.ok) throw new Error("HTTP " + r.status + " for widget: " + (await r.text()).slice(0, 200));
    const j = await r.json();
    if (!j || !Array.isArray(j.clans)) throw new Error("bad shape for widget");
    ctx.state.data = { at: ctx.now, clans: j.clans.slice(0, 12).map(c => ({ tag: c.tag, name: c.name || c.tag, war: c.war || null, cwl: c.cwl && Array.isArray(c.cwl.days) ? c.cwl : null, ck: c.ck ? { ...c.ck, top: (c.ck.top || []).slice(0, 10) } : null })) };
  },
  actions: {
    next(ctx) { const { clans, i } = pick(ctx); if (clans.length) ctx.state.tag = clans[(i + 1) % clans.length].tag; },
    async refresh(ctx) { await widget.load(ctx); },
  },
  timeline(ctx) {
    const w = pick(ctx).clan?.war;
    return [w?.startTime, w?.endTime].filter(x => x && x > ctx.now).map(at => ({ at: at + 1000, state: {} }));
  },
  relevantNow(ctx) { const w = pick(ctx).clan?.war; return phase(ctx, w) === "war" && !!w.endTime && w.endTime - ctx.now < 3 * 3600000; },
  render(ctx) {
    const { clans, clan, i } = pick(ctx), f = ctx.family;
    if (!clan) return empty(ctx);
    const root = { ...base, design: "rounded" }, n = clans.length;
    if (f === "small") return VStack({ ...root, spacing: 4 }, header(ctx, clan, i, n, true), Spacer({ minLength: 0 }), heroBlock(ctx, clan, true));
    const W = ctx.width - 40;
    const top = (cw, noRefresh) => VStack({ spacing: 8 }, header(ctx, clan, i, n, false, noRefresh), HStack({ spacing: 16, align: "top", height: 82 }, VStack({ width: 140 }, heroBlock(ctx, clan)), facts(ctx, clan, cw - 156)));
    if (f === "medium") return VStack({ ...root, spacing: 0 }, top(W));
    const H = ctx.height - 40, used = 122 + 16;
    if (f === "extraWide") {
      const cw = (W - 32) / 2;
      return HStack({ ...root, spacing: 32, align: "top" }, VStack({ spacing: 16, width: cw, maxHeight: "infinity" }, top(cw, true), tiles(ctx, clan, cw, 15), Spacer({ minLength: 0 })),
        VStack({ width: cw, maxHeight: "infinity" }, clan.cwl ? cwlBlock(ctx, clan, H, refreshBtn()) : ckList(ctx, clan, (H - 36) / 7, refreshBtn())));
    }
    if (f === "large") return VStack({ ...root, spacing: 16 }, top(W), clan.cwl ? cwlBlock(ctx, clan, H - used) : ckList(ctx, clan, (H - used - 36) / 4));
    const block = clan.cwl ? 150 : 90;
    return VStack({ ...root, spacing: 16 }, top(W), clan.cwl ? cwlBlock(ctx, clan, block) : tiles(ctx, clan, W), ckList(ctx, clan, (H - used - block - 16 - 36) / 7));
  },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => { const c = pick(ctx).clan, w = c?.war, p = phase(ctx, w); return VStack({ spacing: 0 }, Icon("sword", { font: 15 }), Text(!c ? "–" : p === "none" ? "–" : score(w).replace(/ /g, ""), { font: 15, weight: "semibold", lineLimit: 1, minScale: 0.6 })); },
    rectangular: ctx => { const c = pick(ctx).clan, w = c?.war, p = phase(ctx, w);
      return VStack({ align: "leading", spacing: 0, maxWidth: "infinity", frameAlign: "leading" },
        Text(c ? c.name : "GNADENLOS", { font: 15, weight: "semibold", lineLimit: 1 }),
        Text(!c ? "Noch keine Daten" : p === "none" ? "Kein Krieg" : kind(w) + " · " + score(w) + " ★", { font: 15, lineLimit: 1, minScale: 0.6 }),
        p === "war" && w.endTime ? HStack({ spacing: 4 }, Text("noch", { font: 15, color: "secondary" }), Text({ date: w.endTime, style: "timer", font: 15, fixedSize: true }))
          : Text(p === "ended" ? verdict(w) : p === "prep" ? "Vorbereitung" : c?.ck ? "CK: " + record(c.ck) : " ", { font: 15, color: "secondary", lineLimit: 1 })); },
    inline: ctx => { const c = pick(ctx).clan, w = c?.war, p = phase(ctx, w); return Text(!c ? "GNADENLOS" : p === "none" ? "Kein Krieg" : score(w).replace(/ /g, "") + " ★ · " + kind(w), { lineLimit: 1 }); },
  },
};
