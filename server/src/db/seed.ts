import { getDb, migrate } from './index.js';
import { generiere } from '../services/spieler-nummer.js';
import { newSecret } from '../services/totp.js';

/**
 * Seed-Daten (realistische Testdaten, keine echten personenbezogenen Daten):
 * - drei Betriebe: Casino, Automaten, Online
 * - zwei Testkunden mit gültigen LUMO-Nummern
 * - ein Registerstelle-Benutzer und ein Betriebs-Login je Betrieb (TOTP-2FA)
 */

const TEST_SECRETS = process.env.LUMO_TEST_SECRETS === '1';

export const SEED = {
  betriebe: [
    { key: 'casino-01', name: 'Casino Seefeld (Demo)', art: 'Casino', ort: 'Seefeld' },
    { key: 'automaten-01', name: 'Automatenlokal Innsbruck (Demo)', art: 'Automaten', ort: 'Innsbruck' },
    { key: 'online-01', name: 'Online-Anbieter (Demo)', art: 'Online', ort: 'Wien' },
  ],
  kunden: [generiere('1234'), generiere('5678')],
  registerstelle: { name: 'registerstelle-demo', secret: TEST_SECRETS ? 'JBSWY3DPEHPK3PXP' : newSecret() },
  betriebsSecrets: {} as Record<string, string>,
};

export function seed(): void {
  migrate();
  const db = getDb();
  const exists = db.prepare('SELECT COUNT(*) AS c FROM betriebe').get() as any;
  if (Number(exists.c) > 0) return;

  const insBetrieb = db.prepare(
    'INSERT INTO betriebe (key, name, art, ort, totp_secret) VALUES (?, ?, ?, ?, ?)'
  );
  for (const b of SEED.betriebe) {
    const secret = TEST_SECRETS ? 'JBSWY3DPEHPK3PXP' : newSecret();
    insBetrieb.run(b.key, b.name, b.art, b.ort, secret);
    SEED.betriebsSecrets[b.key] = secret;
  }

  const insKunde = db.prepare('INSERT INTO kunden (spieler_nummer) VALUES (?)');
  for (const nr of SEED.kunden) insKunde.run(nr);

  db.prepare('INSERT INTO registerstelle_benutzer (name, totp_secret) VALUES (?, ?)').run(
    SEED.registerstelle.name,
    SEED.registerstelle.secret
  );
}

if (process.argv[1] && process.argv[1].endsWith('seed.ts')) {
  seed();
  console.log('Seed-Daten angelegt:');
  console.log('  Testkunden:', SEED.kunden.join(', '));
  console.log('  Registerstelle-Benutzer:', SEED.registerstelle.name);
  console.log('  Betriebe:', SEED.betriebe.map((b) => b.key).join(', '));
}
