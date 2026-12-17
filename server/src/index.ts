import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import { randomUUID } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDb, migrate, utcNow } from './db/index.js';
import { seed } from './db/seed.js';
import { isValid } from './services/spieler-nummer.js';
import { verifyTotp } from './services/totp.js';
import {
  sperreAusloesen,
  limitSetzen,
  sperreAufheben,
  beratungsnachweisErfassen,
  kundenStatus,
  betriebsSyncStand,
  pendingLimitsWirksamMachen,
  sperrenAblaufenMachen,
  syncDueAusfuehren,
  protokollEintrag,
} from './services/massnahmen.js';
import { LEGAL } from './config/index.js';

const here = dirname(fileURLToPath(import.meta.url));

migrate();
seed();

const server = Fastify({ logger: true });
await server.register(fastifyStatic, {
  root: join(here, '../../web/dist'),
  prefix: '/',
  decorateReply: false,
});
server.setNotFoundHandler((req, reply) => {
  if (!req.url.startsWith('/api/')) {
    reply.sendFile('index.html');
  } else {
    reply.code(404).send({ error: 'Nicht gefunden' });
  }
});

function audit(bereich: string | null, benutzer: string | null, aktion: string, ressource?: string, ip?: string): void {
  getDb().prepare('INSERT INTO audit_log (zeitstempel, bereich, benutzer, aktion, ressource, ip) VALUES (?, ?, ?, ?, ?, ?)')
    .run(utcNow(), bereich, benutzer, aktion, ressource ?? null, ip ?? null);
}

async function authRegisterstelle(req: any): Promise<string | null> {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return null;
  const s = getDb().prepare(
    "SELECT s.*, u.name FROM sessions s JOIN registerstelle_benutzer u ON u.id = s.benutzer_id WHERE s.token = ? AND s.bereich = 'registerstelle' AND s.expires_at > ?"
  ).get(token, utcNow()) as any;
  return s?.name ?? null;
}

async function authBetrieb(req: any): Promise<{ name: string; betriebId: number } | null> {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return null;
  const s = getDb().prepare(
    "SELECT s.*, b.key, b.id AS betrieb_id FROM sessions s JOIN betriebe b ON b.id = s.benutzer_id WHERE s.token = ? AND s.bereich = 'betrieb' AND s.expires_at > ?"
  ).get(token, utcNow()) as any;
  if (!s) return null;
  return { name: s.key, betriebId: s.betrieb_id };
}

// ---------- Öffentliche Kundenansicht (kein Login) ----------

server.post('/api/kunden/validate', async (req, reply) => {
  const { spielerNummer } = req.body as any;
  if (!spielerNummer || !isValid(spielerNummer)) {
    return reply.code(400).send({ valid: false, error: 'Format LUMO-XXXX-X erforderlich (vier Ziffern, Bindestrich, Prüfziffer)' });
  }
  const status = kundenStatus(spielerNummer);
  audit(null, null, 'kundenabfrage', spielerNummer, req.ip);
  if (!status) return reply.code(404).send({ valid: false, error: 'Spielernummer nicht vergeben' });
  return { valid: true, status };
});

server.post('/api/kunden/sperre', async (req, reply) => {
  const { spielerNummer, dauer, bestaetigtUnbefristet } = req.body as any;
  if (!isValid(spielerNummer)) return reply.code(400).send({ error: 'Ungültige Spielernummer' });
  if (!['1m', '3m', 'unbestimmt'].includes(dauer)) return reply.code(400).send({ error: 'Ungültige Sperrdauer' });
  if (dauer === 'unbestimmt' && bestaetigtUnbefristet !== true) {
    return reply.code(400).send({
      error: 'Unbefristete Sperrung nur mit ausdrücklicher Bestätigung; sie ist endgültig und unwiderruflich.',
      erfordertBestaetigung: true,
    });
  }
  try {
    const erg = await sperreAusloesen(spielerNummer, dauer, 'lumo-kunde');
    audit(null, null, 'sperre-ausgeloest', spielerNummer, req.ip);
    return { ok: true, ...erg, rechtsgrundlage: LEGAL.spielersperre };
  } catch (e: any) {
    return reply.code(400).send({ error: e.message });
  }
});

server.post('/api/kunden/limits', async (req, reply) => {
  const { spielerNummer, schluessel, wert } = req.body as any;
  if (!isValid(spielerNummer)) return reply.code(400).send({ error: 'Ungültige Spielernummer' });
  try {
    const erg = await limitSetzen(spielerNummer, schluessel, wert === null ? null : Number(wert), 'lumo-kunde');
    audit(null, null, 'limit-gesetzt', `${spielerNummer}:${schluessel}`, req.ip);
    return { ok: true, ...erg };
  } catch (e: any) {
    return reply.code(400).send({ error: e.message });
  }
});

// ---------- Registerstelle (2FA) ----------

server.post('/api/registerstelle/login', async (req, reply) => {
  const { name, code } = req.body as any;
  const u = getDb().prepare('SELECT * FROM registerstelle_benutzer WHERE name = ? AND aktiv = 1').get(name) as any;
  if (!u || !verifyTotp(u.totp_secret, String(code ?? ''))) {
    audit('registerstelle', name ?? null, 'login-fehlgeschlagen', undefined, req.ip);
    return reply.code(401).send({ error: 'Anmeldung fehlgeschlagen' });
  }
  const token = randomUUID();
  const expires = new Date(Date.now() + 8 * 3_600_000).toISOString();
  getDb().prepare('INSERT INTO sessions (token, benutzer_id, bereich, expires_at) VALUES (?, ?, ?, ?)')
    .run(token, u.id, 'registerstelle', expires);
  audit('registerstelle', u.name, 'login-ok', undefined, req.ip);
  return { token };
});

server.get('/api/registerstelle/kunden', async (req, reply) => {
  const user = await authRegisterstelle(req);
  if (!user) return reply.code(401).send({ error: 'Nicht angemeldet' });
  const filter = (req.query as any).spielerNummer ?? '';
  audit('registerstelle', user, 'kundenliste', filter, req.ip);
  const rows = getDb()
    .prepare('SELECT * FROM kunden WHERE spieler_nummer LIKE ? ORDER BY created_at DESC')
    .all(`%${filter}%`);
  return { kunden: rows };
});

server.get('/api/registerstelle/akte/:spielerNummer', async (req, reply) => {
  const user = await authRegisterstelle(req);
  if (!user) return reply.code(401).send({ error: 'Nicht angemeldet' });
  const nr = (req.params as any).spielerNummer;
  audit('registerstelle', user, 'akte', nr, req.ip);
  const status = kundenStatus(nr);
  if (!status) return reply.code(404).send({ error: 'Nicht gefunden' });
  const db = getDb();
  const syncs = db.prepare(
    `SELECT s.*, b.name AS betrieb_name FROM synchronisationen s JOIN betriebe b ON b.id = s.betrieb_id
     WHERE s.vorgangs_nummer IN (SELECT vorgangs_nummer FROM protokoll WHERE spieler_nummer = ?) ORDER BY s.created_at DESC`
  ).all(nr);
  return { ...status, synchronisationen: syncs };
});

server.post('/api/registerstelle/beratungsnachweis', async (req, reply) => {
  const user = await authRegisterstelle(req);
  if (!user) return reply.code(401).send({ error: 'Nicht angemeldet' });
  const { sperreId, datum, fachstelle, art } = req.body as any;
  try {
    beratungsnachweisErfassen(Number(sperreId), datum, fachstelle, art);
    audit('registerstelle', user, 'beratungsnachweis', String(sperreId), req.ip);
    return { ok: true };
  } catch (e: any) {
    return reply.code(400).send({ error: e.message });
  }
});

server.post('/api/registerstelle/sperre-aufheben', async (req, reply) => {
  const user = await authRegisterstelle(req);
  if (!user) return reply.code(401).send({ error: 'Nicht angemeldet' });
  const { sperreId } = req.body as any;
  try {
    const erg = await sperreAufheben(Number(sperreId), user);
    audit('registerstelle', user, 'sperre-aufgehoben', String(sperreId), req.ip);
    return { ok: true, ...erg };
  } catch (e: any) {
    return reply.code(400).send({ error: e.message });
  }
});

server.get('/api/registerstelle/protokoll', async (req, reply) => {
  const user = await authRegisterstelle(req);
  if (!user) return reply.code(401).send({ error: 'Nicht angemeldet' });
  const q = req.query as any;
  let sql = 'SELECT * FROM protokoll WHERE 1=1';
  const params: any[] = [];
  if (q.von) { sql += ' AND zeitstempel >= ?'; params.push(q.von); }
  if (q.bis) { sql += ' AND zeitstempel <= ?'; params.push(q.bis); }
  if (q.ausloeser) { sql += ' AND ausloeser = ?'; params.push(q.ausloeser); }
  if (q.spieler) { sql += ' AND spieler_nummer LIKE ?'; params.push(`%${q.spieler}%`); }
  sql += ' ORDER BY zeitstempel DESC LIMIT 500';
  audit('registerstelle', user, 'protokoll-abfrage', undefined, req.ip);
  return { protokoll: getDb().prepare(sql).all(...params) };
});

server.get('/api/registerstelle/protokoll/export.csv', async (req, reply) => {
  const user = await authRegisterstelle(req);
  if (!user) return reply.code(401).send({ error: 'Nicht angemeldet' });
  audit('registerstelle', user, 'protokoll-export', undefined, req.ip);
  const rows = getDb().prepare('SELECT zeitstempel, ausloeser, aktion, spieler_nummer, rechtsgrundlage, vorgangs_nummer FROM protokoll ORDER BY zeitstempel DESC').all() as any[];
  const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = ['zeitstempel,ausloeser,aktion,spieler_nummer,rechtsgrundlage,vorgangs_nummer',
    ...rows.map((r) => [r.zeitstempel, r.ausloeser, r.aktion, r.spieler_nummer, r.rechtsgrundlage, r.vorgangs_nummer].map(esc).join(','))].join('\n');
  reply.header('Content-Type', 'text/csv; charset=utf-8');
  return csv;
});

// ---------- Betriebe (2FA) ----------

server.post('/api/betrieb/login', async (req, reply) => {
  const { betriebKey, code } = req.body as any;
  const b = getDb().prepare('SELECT * FROM betriebe WHERE key = ? AND aktiv = 1').get(betriebKey) as any;
  if (!b || !verifyTotp(b.totp_secret, String(code ?? ''))) {
    audit('betrieb', betriebKey ?? null, 'login-fehlgeschlagen', undefined, req.ip);
    return reply.code(401).send({ error: 'Anmeldung fehlgeschlagen' });
  }
  const token = randomUUID();
  const expires = new Date(Date.now() + 8 * 3_600_000).toISOString();
  getDb().prepare('INSERT INTO sessions (token, benutzer_id, bereich, expires_at) VALUES (?, ?, ?, ?)')
    .run(token, b.id, 'betrieb', expires);
  audit('betrieb', b.key, 'login-ok', undefined, req.ip);
  return { token };
});

server.get('/api/betrieb/syncs', async (req, reply) => {
  const b = await authBetrieb(req);
  if (!b) return reply.code(401).send({ error: 'Nicht angemeldet' });
  audit('betrieb', b.name, 'sync-ansicht', undefined, req.ip);
  return { betriebe: b.name, syncs: betriebsSyncStand(b.betriebId) };
});

// ---------- Hintergrund-Ticker (Bedenkfrist, Fristablauf, Sync-Backoff) ----------

export function startTicker(): void {
  setInterval(async () => {
    await pendingLimitsWirksamMachen();
    sperrenAblaufenMachen();
    await syncDueAusfuehren();
  }, 5_000).unref();
}

const port = Number(process.env.PORT ?? 3000);
server.listen({ port, host: '0.0.0.0' }).then(() => {
  startTicker();
  server.log.info(`Lumo läuft auf http://localhost:${port}`);
});

export { server };
