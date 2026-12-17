// GNADENLOS – öffentlicher, nur lesbarer Widget-Endpoint
// -----------------------------------------------------------------------------
// Liefert unter GET /api/widget eine kompakte JSON-Übersicht aller Clans:
// laufender Krieg (CK oder CWL-Kriegstag), CWL-Saisonstand und CK-Monatsstand.
//
// Einbau in den bestehenden cwl-panel-Prozess (Express):
//
//   const { createWidgetRouter } = require('./gnadenlos-widget-api/widget-route');
//   app.use(createWidgetRouter({
//     cocToken: process.env.COC_API_TOKEN,      // derselbe IP-gebundene Schlüssel
//     getClans: () => db.prepare('SELECT tag, name, color FROM clans WHERE active = 1').all(),
//     getCkSummary: (clanTag, monthKey) => ...  // siehe unten, optional
//   }));
//
// WICHTIG: Die Route muss VOR der Login-Middleware registriert werden – sie ist
// bewusst öffentlich. Sie gibt nur Daten heraus, die auch im Spiel öffentlich
// sind (Kriegsstände, Clan- und Spielernamen) plus die CK-Punkte-Rangliste.
// Kein Token, keine IDs von Discord, keine Admin-Daten.
// -----------------------------------------------------------------------------

const express = require('express');

const COC = 'https://api.clashofclans.com/v1';
const CACHE_MS = 60 * 1000;          // höchstens 1 Abruf-Runde pro Minute
const MAX_CLANS = 12;

function createWidgetRouter({ cocToken, getClans, getCkSummary }) {
  if (!cocToken) throw new Error('widget-route: cocToken fehlt');
  const router = express.Router();
  let cache = { at: 0, body: null, pending: null };
  const ownWarTag = new Map();   // season+clan+runde -> warTag
  const endedWars = new Map();   // warTag -> beendeter Krieg

  async function coc(path) {
    const res = await fetch(COC + path, { headers: { Authorization: 'Bearer ' + cocToken } });
    if (res.status === 404 || res.status === 403) return null; // Kriegslog privat / keine CWL
    if (!res.ok) throw new Error('Clash-API ' + res.status + ' für ' + path);
    return res.json();
  }

  const enc = (tag) => encodeURIComponent(tag.startsWith('#') ? tag : '#' + tag);
  // Clash-API-Zeit "20261217T183000.000Z" -> ms
  const t = (s) => s ? Date.parse(s.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/, '$1-$2-$3T$4:$5:$6')) : null;

  function shapeWar(war, ownTag, type, extra = {}) {
    if (!war || !war.state || war.state === 'notInWar') return null;
    // In CWL-Kriegen steht der eigene Clan mal in clan, mal in opponent
    const own = war.clan?.tag === ownTag ? war.clan : war.opponent;
    const opp = war.clan?.tag === ownTag ? war.opponent : war.clan;
    const perMember = war.attacksPerMember || 1;
    const used = (own.members || []).reduce((n, m) => n + (m.attacks?.length || 0), 0);
    return {
      type,                                   // "ck" | "cwl"
      state: war.state,                       // preparation | inWar | warEnded
      opponent: opp?.name || '?',
      stars: [own.stars || 0, opp?.stars || 0],
      destruction: [round1(own.destructionPercentage), round1(opp?.destructionPercentage)],
      attacks: [used, (war.teamSize || 0) * perMember],
      teamSize: war.teamSize || 0,
      startTime: t(war.startTime),
      endTime: t(war.endTime),
      ...extra,
    };
  }
  const round1 = (x) => Math.round((x || 0) * 10) / 10;

  async function cwlFor(clan) {
    const group = await coc(`/clans/${enc(clan.tag)}/currentwar/leaguegroup`);
    if (!group || !group.rounds || group.state === 'notInWar') return { cwl: null, war: null };
    const ownTag = normTag(clan.tag);
    const days = [];        // Sterne je Kriegstag (null = noch nicht begonnen)
    let liveWar = null;
    let starsTotal = 0, wins = 0;
    for (let i = 0; i < group.rounds.length; i++) {
      const tags = (group.rounds[i].warTags || []).filter((w) => w && w !== '#0');
      const key = group.season + ownTag + i;
      let found = null;
      // Welcher der 4 Kriege einer Runde unserer ist, ändert sich nie -> merken
      const known = ownWarTag.get(key);
      for (const wt of known ? [known] : tags) {
        const w = endedWars.get(wt) || await coc(`/clanwarleagues/wars/${enc(wt)}`);
        if (w && (w.clan?.tag === ownTag || w.opponent?.tag === ownTag)) {
          found = w; ownWarTag.set(key, wt);
          if (w.state === 'warEnded') endedWars.set(wt, w); // beendete Kriege nie neu abrufen
          break;
        }
      }
      if (!found) { days.push(null); continue; }
      const own = found.clan.tag === ownTag ? found.clan : found.opponent;
      const opp = found.clan.tag === ownTag ? found.opponent : found.clan;
      if (found.state === 'preparation') { days.push(null); }
      else {
        days.push(own.stars || 0);
        starsTotal += own.stars || 0;
        if (found.state === 'warEnded' && (own.stars > opp.stars || (own.stars === opp.stars && own.destructionPercentage > opp.destructionPercentage))) wins++;
      }
      // laufender Tag = der Krieg "inWar", sonst der jüngste in Vorbereitung
      if (found.state === 'inWar' || (!liveWar && found.state === 'preparation')) {
        liveWar = shapeWar(found, ownTag, 'cwl', { day: i + 1, days: group.rounds.length });
      }
    }
    if (ownWarTag.size > 2000) { ownWarTag.clear(); endedWars.clear(); } // alte Saisons vergessen
    return {
      cwl: { season: group.season, state: group.state, days, stars: starsTotal, wins, rounds: group.rounds.length },
      war: liveWar,
    };
  }

  const normTag = (tag) => (tag.startsWith('#') ? tag : '#' + tag).toUpperCase();

  async function build() {
    const clans = (await getClans()).slice(0, MAX_CLANS);
    const monthKey = new Date().toISOString().slice(0, 7);
    const out = [];
    for (const c of clans) {
      const clan = { tag: normTag(c.tag), name: c.name, color: c.color || null };
      let war = null, cwl = null;
      try {
        const r = await cwlFor(clan);
        cwl = r.cwl; war = r.war;
        if (!war) war = shapeWar(await coc(`/clans/${enc(clan.tag)}/currentwar`), clan.tag, 'ck');
      } catch (e) { clan.error = 'api'; }
      let ck = null;
      if (getCkSummary) { try { ck = await getCkSummary(clan.tag, monthKey); } catch { ck = null; } }
      out.push({ ...clan, war, cwl, ck });
    }
    return { updatedAt: Date.now(), clans: out };
  }

  router.get('/api/widget', async (req, res) => {
    res.set('Cache-Control', 'public, max-age=60');
    res.set('Access-Control-Allow-Origin', '*');
    try {
      if (!cache.body || Date.now() - cache.at > CACHE_MS) {
        cache.pending = cache.pending || build().finally(() => { cache.pending = null; });
        cache.body = await cache.pending;
        cache.at = Date.now();
      }
      res.json(cache.body);
    } catch (e) {
      if (cache.body) return res.json(cache.body); // lieber alte Daten als gar keine
      res.status(503).json({ error: 'unavailable' });
    }
  });

  return router;
}

// -----------------------------------------------------------------------------
// Beispiel für getCkSummary – an die echten Tabellen des Panels anpassen.
// Erwartete Rückgabe:
//   { month: "2026-12", wars: 5, wins: 3, losses: 1, draws: 1,
//     top: [{ name: "Spieler", points: 42 }, ...]  // absteigend, max. 10 }
//
// function makeCkSummary(db) {
//   return (clanTag, monthKey) => {
//     const wars = db.prepare(`SELECT result FROM ck_wars WHERE clan_tag = ? AND month_key = ?`).all(clanTag, monthKey);
//     const top = db.prepare(`
//       SELECT p.name AS name, SUM(r.points) AS points
//       FROM ck_results r JOIN players p ON p.tag = r.player_tag
//       WHERE r.clan_tag = ? AND r.month_key = ?
//       GROUP BY p.tag ORDER BY points DESC LIMIT 10`).all(clanTag, monthKey);
//     const n = (x) => wars.filter((w) => w.result === x).length;
//     return { month: monthKey, wars: wars.length, wins: n('win'), losses: n('lose'), draws: n('tie'), top };
//   };
// }
// -----------------------------------------------------------------------------

module.exports = { createWidgetRouter };
