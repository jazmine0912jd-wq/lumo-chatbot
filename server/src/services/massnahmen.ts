import { randomUUID } from 'node:crypto';
import { getDb, utcNow, addDaysUtc, addMonthsUtc } from '../db/index.js';
import { LEGAL, RULES, ADAPTER } from '../config/index.js';
import { createRegisterAdapter } from '../adapters/register-adapter.js';

/**
 * Automatikregeln (Kernlogik):
 * - Limit-Senkung: sofort und überall wirksam + Sync + Protokoll.
 * - Limit-Erhöhung: ausstehend, automatisch wirksam nach 24h (kalendergenau),
 *   kurz vor Wirksamwerden keine Löschung; Protokoll bei Einleitung und Wirksamwerden.
 * - Sperrung: sofort in allen Betrieben; Marketing-Abmeldung; Auszahlungsfreigabe;
 *   Sync mit Bestätigung je Betrieb; Protokoll je Schritt.
 * - Aufhebung befristeter Sperren: nur Registerstelle, nur nach Fristablauf,
 *   nur mit Beratungsnachweis; unbefristete Sperren technisch ausgeschlossen.
 * - Jede Aktion: genau ein unveränderlicher Protokolleintrag (UTC, Auslöser,
 *   Aktion, Spielerbezug, Rechtsgrundlage, Vorgangsnummer zur Idempotenz).
 * - Fehlgeschlagene Syncs: exponentielles Backoff; offene Syncs bleiben sichtbar.
 */

export type Ausloeser = 'lumo-kunde' | 'register-automatisch' | 'registerstelle';
export type SperrDauer = '1m' | '3m' | 'unbestimmt';

const adapter = createRegisterAdapter();

export function protokollEintrag(
  ausloeser: Ausloeser,
  aktion: string,
  spielerNummer: string | null,
  rechtsgrundlage: string,
  vorgangsNummer: string,
  details?: unknown
): void {
  const db = getDb();
  const existing = db
    .prepare('SELECT id FROM protokoll WHERE vorgangs_nummer = ?')
    .get(vorgangsNummer) as any;
  if (existing) return; // Idempotenz: Doppelübermittlung erzeugt keinen zweiten Eintrag
  db.prepare(
    `INSERT INTO protokoll (zeitstempel, ausloeser, aktion, spieler_nummer, rechtsgrundlage, vorgangs_nummer, details)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    utcNow(),
    ausloeser,
    aktion,
    spielerNummer,
    rechtsgrundlage,
    vorgangsNummer,
    details ? JSON.stringify(details) : null
  );
}

function kundeByNummer(spielerNummer: string): any {
  const db = getDb();
  const k = db.prepare('SELECT * FROM kunden WHERE spieler_nummer = ?').get(spielerNummer) as any;
  if (!k) throw new Error(`Unbekannte zentrale Spielernummer: ${spielerNummer}`);
  return k;
}

function betriebeAlle(): any[] {
  return getDb().prepare('SELECT * FROM betriebe WHERE aktiv = 1').all() as any[];
}

/** Legt für einen Vorgang je Betrieb eine offene Synchronisation an. */
function syncAnlegen(vorgangsNummer: string, aktion: string): void {
  const db = getDb();
  const ins = db.prepare(
    `INSERT INTO synchronisationen (vorgangs_nummer, betrieb_id, status, naechster_versuch)
     VALUES (?, ?, 'offen', ?)`
  );
  for (const b of betriebeAlle()) ins.run(vorgangsNummer, b.id, utcNow());
  protokollEintragSafe('register-automatisch', `sync-angelegt:${aktion}`, null, vorgangsNummer);
}

function protokollEintragSafe(
  ausloeser: Ausloeser,
  aktion: string,
  spielerNummer: string | null,
  vorgangsNummer: string
): void {
  protokollEintrag(ausloeser, aktion, spielerNummer, LEGAL.zentralesSperrregister, vorgangsNummer);
}

/** Verteilt eine Maßnahme an alle Betriebe und bestätigt den Empfang je Betrieb. */
export async function syncAusfuehren(vorgangsNummer: string): Promise<void> {
  const db = getDb();
  const rows = db
    .prepare("SELECT s.*, b.key AS betrieb_key FROM synchronisationen s JOIN betriebe b ON b.id = s.betrieb_id WHERE s.vorgangs_nummer = ? AND s.status = 'offen'")
    .all(vorgangsNummer) as any[];
  for (const s of rows) {
    const nachricht = db
      .prepare('SELECT * FROM protokoll WHERE vorgangs_nummer = ?')
      .get(vorgangsNummer) as any;
    try {
      await adapter.s5MassnahmeAnBetrieb(s.betrieb_key, {
        vorgangsNummer,
        spielerNummer: nachricht?.spieler_nummer ?? '',
        massnahme: nachricht?.aktion ?? '',
        ausloeser: nachricht?.ausloeser ?? 'register-automatisch',
        zeitstempel: nachricht?.zeitstempel ?? utcNow(),
        rechtsgrundlage: nachricht?.rechtsgrundlage ?? LEGAL.zentralesSperrregister,
      });
      db.prepare(
        "UPDATE synchronisationen SET status = 'bestaetigt', bestaetigt_am = ?, letzter_versuch = ? WHERE id = ?"
      ).run(utcNow(), utcNow(), s.id);
    } catch {
      const versuche = s.versuche + 1;
      const backoffMs = Math.min(2 ** versuche * 1000, 60_000);
      const naechster = new Date(Date.now() + backoffMs).toISOString();
      db.prepare(
        "UPDATE synchronisationen SET status = 'fehlgeschlagen', versuche = ?, letzter_versuch = ?, naechster_versuch = ? WHERE id = ?"
      ).run(versuche, utcNow(), naechster, s.id);
    }
  }
}

/** Verarbeitet fällige Synchronisationen (exponentieller Backoff). */
export async function syncDueAusfuehren(now: Date = new Date()): Promise<number> {
  const db = getDb();
  const due = db
    .prepare(
      "SELECT DISTINCT vorgangs_nummer FROM synchronisationen WHERE status IN ('offen','fehlgeschlagen') AND naechster_versuch <= ?"
    ).all(now.toISOString()) as any[];
  for (const d of due) {
    await syncAusfuehren(d.vorgangs_nummer);
  }
  return due.length;
}

function dauerBis(dauer: SperrDauer, von: string): string | null {
  if (dauer === 'unbestimmt') return null;
  if (dauer === '1m') return addMonthsUtc(von, 1);
  return addMonthsUtc(von, 3);
}

export async function sperreAusloesen(
  spielerNummer: string,
  dauer: SperrDauer,
  ausloeser: Ausloeser = 'lumo-kunde'
): Promise<{ vorgangsNummer: string; von: string; bis: string | null }> {
  const db = getDb();
  const kunde = kundeByNummer(spielerNummer);
  const vorgang = randomUUID();
  const von = utcNow();
  const bis = dauerBis(dauer, von);
  const rechtsgrundlage = LEGAL.spielersperre;

  db.prepare(
    `INSERT INTO sperren (kunde_id, dauer, von, bis, status, rechtsgrundlage, vorgangs_nummer)
     VALUES (?, ?, ?, ?, 'aktiv', ?, ?)`
  ).run(kunde.id, dauer, von, bis, rechtsgrundlage, vorgang);

  const neuerStatus =
    dauer === 'unbestimmt' ? 'endgueltig_gesperrt' : 'befristet_gesperrt';
  db.prepare('UPDATE kunden SET status = ?, updated_at = ? WHERE id = ?').run(
    neuerStatus,
    utcNow(),
    kunde.id
  );

  protokollEintrag(ausloeser, 'sperre-ausgeloest', spielerNummer, rechtsgrundlage, vorgang, {
    dauer,
    von,
    bis,
    marketingAbmeldung: true,
    auszahlungsfreigabeRestguthaben: true,
    unwiderruflich: dauer === 'unbestimmt',
  });
  // Automatik: sofort wirksam in allen Betrieben, Marketing-Abmeldung, Auszahlungsfreigabe
  protokollEintrag('register-automatisch', 'marketing-abmeldung', spielerNummer, rechtsgrundlage, randomUUID(), { vorgangSperre: vorgang });
  protokollEintrag('register-automatisch', 'auszahlungsfreigabe-restguthaben', spielerNummer, rechtsgrundlage, randomUUID(), { vorgangSperre: vorgang });
  syncAnlegen(vorgang, 'sperre');
  await syncAusfuehren(vorgang);
  return { vorgangsNummer: vorgang, von, bis };
}

export async function limitSetzen(
  spielerNummer: string,
  schluessel: string,
  wert: number | null,
  ausloeser: Ausloeser = 'lumo-kunde'
): Promise<{ vorgangsNummer: string; sofort: boolean; wirksamAb: string | null }> {
  const db = getDb();
  const kunde = kundeByNummer(spielerNummer);
  if (!RULES.limitKategorien.some((k) => k.werte.some((w) => w.key === schluessel)))
    throw new Error(`Unbekannter Limit-Schlüssel: ${schluessel}`);

  const row = db
    .prepare('SELECT * FROM limits WHERE kunde_id = ? AND schluessel = ?')
    .get(kunde.id, schluessel) as any;
  const aktuell = row?.wert ?? null;
  const vorgang = randomUUID();
  const now = utcNow();
  const rechtsgrundlage = LEGAL.zentralesSperrregister;

  const senkung = wert === null || aktuell === null || wert <= aktuell;
  if (senkung) {
    // Senkung (oder Ersterfassung): sofort und überall wirksam
    db.prepare(
      `INSERT INTO limits (kunde_id, schluessel, wert, vorgangs_nummer) VALUES (?, ?, ?, ?)
       ON CONFLICT (kunde_id, schluessel) DO UPDATE SET wert = excluded.wert, wert_ausstehend = NULL, ausstehend_wirksam_ab = NULL, vorgangs_nummer = excluded.vorgangs_nummer`
    ).run(kunde.id, schluessel, wert, vorgang);
    protokollEintrag(ausloeser, 'limit-senkung-sofort', spielerNummer, rechtsgrundlage, vorgang, {
      schluessel,
      alt: aktuell,
      neu: wert,
      wirksamAb: now,
    });
    syncAnlegen(vorgang, 'limit-senkung');
    await syncAusfuehren(vorgang);
    return { vorgangsNummer: vorgang, sofort: true, wirksamAb: now };
  }

  // Erhöhung: ausstehend, wirksam nach 24h Bedenkfrist (kalendergenau, UTC)
  const fristMs = RULES.bedenkfristStunden * 3_600_000;
  const wirksamAb = ADAPTER.zeitrafferSekunden > 0
    ? new Date(Date.now() + (fristMs / 1000) * 0 + ADAPTER.zeitrafferSekunden * 1000).toISOString()
    : addDaysUtc(now, 1);
  db.prepare(
    `INSERT INTO limits (kunde_id, schluessel, wert, wert_ausstehend, ausstehend_wirksam_ab, vorgangs_nummer)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (kunde_id, schluessel) DO UPDATE SET
       wert_ausstehend = excluded.wert_ausstehend,
       ausstehend_wirksam_ab = excluded.ausstehend_wirksam_ab,
       vorgangs_nummer = excluded.vorgangs_nummer`
  ).run(kunde.id, schluessel, aktuell, wert, wirksamAb, vorgang);
  protokollEintrag(ausloeser, 'limit-erhoehung-eingeleitet', spielerNummer, rechtsgrundlage, vorgang, {
    schluessel,
    alt: aktuell,
    neu: wert,
    bedenkfristStunden: RULES.bedenkfristStunden,
    wirksamAb,
  });
  return { vorgangsNummer: vorgang, sofort: false, wirksamAb };
}

/** Wird regelmäßig aufgerufen: Erhöhungen nach Ablauf der Bedenkfrist automatisch wirksam. */
export async function pendingLimitsWirksamMachen(now: Date = new Date()): Promise<number> {
  const db = getDb();
  const faellig = db
    .prepare(
      'SELECT l.*, k.spieler_nummer FROM limits l JOIN kunden k ON k.id = l.kunde_id WHERE l.wert_ausstehend IS NOT NULL AND l.ausstehend_wirksam_ab <= ?'
    ).all(now.toISOString()) as any[];
  for (const l of faellig) {
    const vorgang = randomUUID();
    db.prepare(
      'UPDATE limits SET wert = wert_ausstehend, wert_ausstehend = NULL, ausstehend_wirksam_ab = NULL WHERE id = ?'
    ).run(l.id);
    protokollEintrag('register-automatisch', 'limit-erhoehung-wirksam', l.spieler_nummer, LEGAL.zentralesSperrregister, vorgang, {
      schluessel: l.schluessel,
      neu: l.wert_ausstehend,
      wirksamAb: now.toISOString(),
    });
    syncAnlegen(vorgang, 'limit-erhoehung-wirksam');
    await syncAusfuehren(vorgang);
  }
  return faellig.length;
}

/** Befristete Sperren nach Fristablauf als abgelaufen markieren. */
export function sperrenAblaufenMachen(now: Date = new Date()): number {
  const db = getDb();
  const rows = db
    .prepare("SELECT s.*, k.spieler_nummer FROM sperren s JOIN kunden k ON k.id = s.kunde_id WHERE s.status = 'aktiv' AND s.bis IS NOT NULL AND s.bis <= ?")
    .all(now.toISOString()) as any[];
  for (const s of rows) {
    db.prepare("UPDATE sperren SET status = 'abgelaufen' WHERE id = ?").run(s.id);
    db.prepare("UPDATE kunden SET status = 'frist_abgelaufen', updated_at = ? WHERE id = ?").run(
      now.toISOString(),
      s.kunde_id
    );
    protokollEintrag('register-automatisch', 'sperre-frist-abgelaufen', s.spieler_nummer, s.rechtsgrundlage, randomUUID(), {
      dauer: s.dauer,
      bis: s.bis,
    });
  }
  return rows.length;
}

export function beratungsnachweisErfassen(
  sperreId: number,
  datum: string,
  fachstelle: string,
  art: string
): void {
  const db = getDb();
  const s = db.prepare('SELECT * FROM sperren WHERE id = ?').get(sperreId) as any;
  if (!s) throw new Error('Sperre nicht gefunden');
  if (s.dauer === 'unbestimmt')
    throw new Error('Unbefristete Sperren sind endgültig; kein Beratungsnachweis möglich');
  db.prepare(
    `UPDATE sperren SET beratungsnachweis_datum = ?, beratungsnachweis_fachstelle = ?, beratungsnachweis_art = ? WHERE id = ?`
  ).run(datum, fachstelle, art, sperreId);
  const k = db.prepare('SELECT spieler_nummer FROM kunden WHERE id = ?').get(s.kunde_id) as any;
  protokollEintrag('registerstelle', 'beratungsnachweis-erfasst', k.spieler_nummer, s.rechtsgrundlage, randomUUID(), {
    sperreId,
    datum,
    fachstelle,
    art,
  });
}

/**
 * Aufhebung befristeter Sperren: nur Registerstelle, nur nach Fristablauf,
 * nur mit Beratungsnachweis. Unbefristete Sperren sind technisch ausgeschlossen.
 */
export async function sperreAufheben(
  sperreId: number,
  registerstelleBenutzer: string
): Promise<{ vorgangsNummer: string }> {
  const db = getDb();
  const s = db.prepare('SELECT * FROM sperren WHERE id = ?').get(sperreId) as any;
  if (!s) throw new Error('Sperre nicht gefunden');
  if (s.dauer === 'unbestimmt')
    throw new Error('Unbefristete Sperrung ist endgültig und technisch nicht aufhebbar');
  if (s.status !== 'abgelaufen')
    throw new Error('Aufhebung erst nach Ablauf der Frist möglich');
  if (!s.beratungsnachweis_datum || !s.beratungsnachweis_fachstelle)
    throw new Error('Aufhebung nur mit vorgelegtem Fachstellen-Beratungsnachweis möglich');

  const vorgang = randomUUID();
  const now = utcNow();
  db.prepare(
    "UPDATE sperren SET status = 'aufgehoben', aufgehoben_am = ?, aufgehoben_von = ? WHERE id = ?"
  ).run(now, registerstelleBenutzer, sperreId);
  db.prepare("UPDATE kunden SET status = 'aktiv', updated_at = ? WHERE id = ?").run(now, s.kunde_id);
  const k = db.prepare('SELECT spieler_nummer FROM kunden WHERE id = ?').get(s.kunde_id) as any;
  protokollEintrag('registerstelle', 'sperre-aufgehoben', k.spieler_nummer, s.rechtsgrundlage, vorgang, {
    sperreId,
    aufgehobenVon: registerstelleBenutzer,
    nachweis: {
      datum: s.beratungsnachweis_datum,
      fachstelle: s.beratungsnachweis_fachstelle,
      art: s.beratungsnachweis_art,
    },
  });
  syncAnlegen(vorgang, 'sperre-aufgehoben');
  await syncAusfuehren(vorgang);
  return { vorgangsNummer: vorgang };
}

export function kundenStatus(spielerNummer: string): any {
  const db = getDb();
  const k = db.prepare('SELECT * FROM kunden WHERE spieler_nummer = ?').get(spielerNummer) as any;
  if (!k) return null;
  const sperren = db.prepare('SELECT * FROM sperren WHERE kunde_id = ? ORDER BY created_at DESC').all(k.id);
  const limits = db.prepare('SELECT * FROM limits WHERE kunde_id = ?').all(k.id);
  const verlauf = db
    .prepare('SELECT zeitstempel, ausloeser, aktion, rechtsgrundlage, vorgangs_nummer FROM protokoll WHERE spieler_nummer = ? ORDER BY zeitstempel DESC LIMIT 100')
    .all(spielerNummer);
  return { ...k, sperren, limits, verlauf };
}

export function betriebsSyncStand(betriebId: number): any[] {
  const db = getDb();
  return db
    .prepare(
      `SELECT s.vorgangs_nummer, s.status, s.versuche, s.bestaetigt_am, s.letzter_versuch, s.naechster_versuch,
              p.aktion, p.spieler_nummer, p.zeitstempel, p.rechtsgrundlage
       FROM synchronisationen s LEFT JOIN protokoll p ON p.vorgangs_nummer = s.vorgangs_nummer
       WHERE s.betrieb_id = ? ORDER BY s.created_at DESC LIMIT 200`
    ).all(betriebId);
}
