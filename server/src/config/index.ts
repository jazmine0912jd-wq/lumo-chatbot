/**
 * Zentrale Konfiguration für Lumo.
 * Rechtstexte, Paragraphen, Hotlines, Fristen, Farben und Adapter-Wahl
 * liegen hier gesammelt; keine hartkodierten Rechtstexte im Streukode.
 *
 * Paragraphenangaben sind Konfigurationskonstanten, damit sie bei
 * Verlautbarung der konsolidierten Fassung zentral anpassbar sind.
 */

export const LEGAL = {
  spielersperre: '§ 25 GSpG',
  zentralesSperrregister: '§ 31g GSpG (Entwurfsfassung, GSpG-Novelle 2026)',
  inkrafttreten: '1. Jänner 2027',
  dsgvoRechtsgrundlagen: [
    'Art. 6 Abs. 1 lit. b DSGVO',
    'Art. 6 Abs. 1 lit. c DSGVO',
    'Art. 6 Abs. 1 lit. f DSGVO',
    'Art. 6 Abs. 1 lit. a DSGVO (nur optionales Marketing)',
  ],
  dsgvoSicherheit: 'Art. 32 DSGVO',
  dsgvoBetroffenenrechte: 'Art. 15 bis 21 DSGVO',
  dsgvoDSFA: 'Art. 35 DSGVO (Datenschutz-Folgenabschätzung - Feld in Projektdokumentation vorgesehen)',
} as const;

export const UI = {
  warnleiste:
    'Glücksspiel kann süchtig machen. Spielteilnahme ab 18 Jahren. Glücksspielsucht-Hotline: 0800 / 20 52 42',
  hilfsangebote: {
    spielsuchtHotline: '0800 / 20 52 42 (MedUni Wien)',
    telefonseelsorge: '142',
    spielsuchthilfeWien: '01 / 544 13 57',
    gesundheit: 'gesundheit.gv.at',
    suizidPraevention: 'suizid-praevention.gv.at (bei Krisenbezug)',
  },
  demoKennzeichnung: 'Fiktive Demonstration ohne Echtgeld.',
  farben: {
    gruenDunkel: '#0e1512',
    gruen: '#182622',
    elfenbein: '#f3eee2',
    gold: '#c5a55a',
  },
  schrift: {
    ueberschriften: 'Georgia, serif',
    fliesstext: 'system-ui, sans-serif',
  },
} as const;

export const RULES = {
  bedenkfristStunden: 24,
  sperrDauern: [
    { key: '1m', label: '1 Monat' },
    { key: '3m', label: '3 Monate' },
    { key: 'unbestimmt', label: 'Unbestimmte Zeit (endgültig)' },
  ] as const,
  limitKategorien: [
    {
      key: 'intensitaet',
      label: 'Intensität',
      werte: [{ key: 'spielzeit_pro_tag_stunden', label: 'Spielzeit (Stunden pro Tag)', einheit: 'h/Tag' }],
    },
    {
      key: 'haeufigkeit',
      label: 'Häufigkeit',
      werte: [
        { key: 'spieltage_pro_woche', label: 'Spieltage pro Woche', einheit: 'Tage/Woche' },
        { key: 'spieltage_pro_monat', label: 'Spieltage pro Monat', einheit: 'Tage/Monat' },
      ],
    },
    {
      key: 'verlust',
      label: 'Verlust',
      werte: [
        { key: 'verlust_pro_woche_eur', label: 'Verlust pro Woche', einheit: 'EUR/Woche' },
        { key: 'verlust_pro_monat_eur', label: 'Verlust pro Monat', einheit: 'EUR/Monat' },
      ],
    },
    {
      key: 'einsatz',
      label: 'Einsatz',
      werte: [
        { key: 'einsatz_pro_stunde_eur', label: 'Einsatz pro Stunde', einheit: 'EUR/Stunde' },
        { key: 'einsatz_pro_tag_eur', label: 'Einsatz pro Tag', einheit: 'EUR/Tag' },
      ],
    },
  ],
} as const;

export const LIMIT_KEYS = RULES.limitKategorien.flatMap((k) => k.werte.map((w) => w.key));

export const ADAPTER = {
  aktiv: 'mock' as 'mock' | 'behoerde',
  zeitrafferSekunden: 0, // > 0 beschleunigt die 24h-Bedenkfrist für Tests
  behoerde: {
    basisUrl: 'https://register.example.invalid/api',
    mtls: true,
    oauth2: true,
  },
} as const;

export const SPIELER_NUMMER = {
  prefix: 'LUMO',
  regex: /^LUMO-\d{4}-\d$/,
};

export const DB_PATH = process.env.LUMO_DB_PATH ?? new URL('../../lumo.db', import.meta.url).pathname;
