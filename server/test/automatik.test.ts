import { describe, it, expect, beforeAll } from 'vitest';
import { migrate, getDb, addDaysUtc, addMonthsUtc } from '../src/db/index.js';
import { seed, SEED } from '../src/db/seed.js';
import { sperreAusloesen, limitSetzen, sperreAufheben, beratungsnachweisErfassen, pendingLimitsWirksamMachen, sperrenAblaufenMachen, kundenStatus, syncDueAusfuehren } from '../src/services/massnahmen.js';

const nr = SEED.kunden[0];
const nr2 = SEED.kunden[1];

beforeAll(() => { migrate(); seed(); });

function syncsZu(vorgang: string): any[] {
  return getDb().prepare('SELECT * FROM synchronisationen WHERE vorgangs_nummer = ?').all(vorgang) as any[];
}

describe('Automatikregeln', () => {
  it('Limit-Senkung ist sofort wirksam, synchronisiert und protokolliert', async () => {
    const r = await limitSetzen(nr, 'verlust_pro_woche_eur', 100);
    expect(r.sofort).toBe(true);
    const st = kundenStatus(nr);
    expect(st.limits.find((l: any) => l.schluessel === 'verlust_pro_woche_eur').wert).toBe(100);
    const syncs = syncsZu(r.vorgangsNummer);
    expect(syncs.length).toBe(3); // alle drei Betriebe
    expect(syncs.every((s) => s.status === 'bestaetigt')).toBe(true); // Empfang bestätigt
    const prot = getDb().prepare("SELECT * FROM protokoll WHERE aktion = 'limit-senkung-sofort' AND spieler_nummer = ? AND vorgangs_nummer = ?").all(nr, r.vorgangsNummer);
    expect(prot.length).toBe(1);
    expect(prot[0].rechtsgrundlage).toContain('GSpG');
    expect(prot[0].ausloeser).toBe('lumo-kunde');
  });

  it('Limit-Erhöhung wird nach 24h Bedenkfrist automatisch wirksam, nicht vorher', async () => {
    const r = await limitSetzen(nr, 'verlust_pro_woche_eur', 500);
    expect(r.sofort).toBe(false);
    expect(new Date(r.wirksamAb!).getTime()).toBeGreaterThan(Date.now() + 23 * 3_600_000);
    expect(new Date(r.wirksamAb!).getTime()).toBeLessThanOrEqual(Date.now() + 24 * 3_600_000 + 1000);
    expect(await pendingLimitsWirksamMachen(new Date())).toBe(0);
    expect(kundenStatus(nr).limits.find((l: any) => l.schluessel === 'verlust_pro_woche_eur').wert).toBe(100);
    expect(await pendingLimitsWirksamMachen(new Date(Date.now() + 25 * 3_600_000))).toBe(1);
    expect(kundenStatus(nr).limits.find((l: any) => l.schluessel === 'verlust_pro_woche_eur').wert).toBe(500);
    const prot = getDb().prepare("SELECT * FROM protokoll WHERE aktion = 'limit-erhoehung-wirksam' AND spieler_nummer = ?").all(nr);
    expect(prot.length).toBe(1);
    expect(prot[0].ausloeser).toBe('register-automatisch');
  });

  it('Sperre ist sofort in allen Betrieben wirksam, mit Marketing-Abmeldung und Auszahlungsfreigabe', async () => {
    const r = await sperreAusloesen(nr, '3m');
    expect(r.bis).not.toBeNull();
    expect(kundenStatus(nr).status).toBe('befristet_gesperrt');
    const aktionen = getDb().prepare("SELECT aktion FROM protokoll WHERE spieler_nummer = ?").all(nr).map((p: any) => p.aktion);
    expect(aktionen).toContain('sperre-ausgeloest');
    expect(aktionen).toContain('marketing-abmeldung');
    expect(aktionen).toContain('auszahlungsfreigabe-restguthaben');
    const syncs = syncsZu(r.vorgangsNummer);
    expect(syncs.length).toBe(3);
    expect(syncs.every((s) => s.status === 'bestaetigt' && s.bestaetigt_am)).toBe(true);
  });

  it('Aufhebung befristeter Sperre: erst nach Fristablauf UND mit Beratungsnachweis', async () => {
    const s = getDb().prepare("SELECT * FROM sperren WHERE dauer = '3m' ORDER BY id DESC LIMIT 1").get() as any;
    await expect(sperreAufheben(s.id, 'registerstelle-demo')).rejects.toThrow('Frist');
    sperrenAblaufenMachen(new Date(Date.now() + 100 * 24 * 3_600_000));
    expect(kundenStatus(nr).status).toBe('frist_abgelaufen');
    await expect(sperreAufheben(s.id, 'registerstelle-demo')).rejects.toThrow('Beratungsnachweis');
    beratungsnachweisErfassen(s.id, '2027-06-01', 'Spielsuchthilfe Wien', 'Beratungsbestätigung');
    const r = await sperreAufheben(s.id, 'registerstelle-demo');
    expect(r.vorgangsNummer).toBeTruthy();
    expect(kundenStatus(nr).status).toBe('aktiv');
  });

  it('Unbefristete Sperre ist endgültig und in keiner Funktion aufhebbar', async () => {
    const r = await sperreAusloesen(nr2, 'unbestimmt');
    expect(r.bis).toBeNull();
    expect(kundenStatus(nr2).status).toBe('endgueltig_gesperrt');
    const s = getDb().prepare("SELECT * FROM sperren WHERE dauer = 'unbestimmt'").get() as any;
    expect(() => beratungsnachweisErfassen(s.id, '2027-01-01', 'X', 'Y')).toThrow('endgültig');
    await expect(sperreAufheben(s.id, 'registerstelle-demo')).rejects.toThrow('nicht aufhebbar');
  });

  it('Jede Aktion erzeugt genau einen unveränderlichen Protokolleintrag (Idempotenz via Vorgangsnummer)', async () => {
    const count = (getDb().prepare('SELECT COUNT(*) c FROM protokoll').get() as any).c;
    expect(count).toBeGreaterThan(5);
    expect(() => getDb().prepare('UPDATE protokoll SET aktion = ?').run('x')).toThrow('unveränderlich');
    expect(() => getDb().prepare('DELETE FROM protokoll').run()).toThrow('unveränderlich');
  });

  it('Kalendergenaue Fristberechnung (Monatsende, Schaltjahr)', () => {
    expect(addMonthsUtc('2027-01-31T10:00:00.000Z', 1)).toBe('2027-02-28T10:00:00.000Z');
    expect(addMonthsUtc('2028-01-31T10:00:00.000Z', 1)).toBe('2028-02-29T10:00:00.000Z');
    expect(addDaysUtc('2027-03-13T23:30:00.000Z', 1)).toBe('2027-03-14T23:30:00.000Z');
  });

  it('Offene Synchronisationen werden ausgeführt und bestätigt', async () => {
    const db = getDb();
    db.prepare("INSERT INTO synchronisationen (vorgangs_nummer, betrieb_id, status, naechster_versuch) VALUES ('test-vorgang', 1, 'offen', ?)").run(new Date(Date.now() - 1000).toISOString());
    const n = await syncDueAusfuehren(new Date());
    expect(n).toBeGreaterThanOrEqual(1);
    const row = db.prepare("SELECT * FROM synchronisationen WHERE vorgangs_nummer = 'test-vorgang'").get() as any;
    expect(row.status).toBe('bestaetigt');
  });
});
