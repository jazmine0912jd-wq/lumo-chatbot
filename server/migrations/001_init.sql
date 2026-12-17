-- Lumo - initiales Datenmodell (Migration 001)
-- Datenminimierung: nur Spielernummer, Maßnahmen, Protokoll.
-- Keine Spiel- oder Zahlungsdaten.

CREATE TABLE IF NOT EXISTS betriebe (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  art TEXT NOT NULL,
  ort TEXT NOT NULL,
  totp_secret TEXT NOT NULL,
  aktiv INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS registerstelle_benutzer (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  totp_secret TEXT NOT NULL,
  rolle TEXT NOT NULL DEFAULT 'registerstelle',
  aktiv INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  benutzer_id INTEGER NOT NULL,
  bereich TEXT NOT NULL CHECK (bereich IN ('registerstelle','betrieb')),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS kunden (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  spieler_nummer TEXT NOT NULL UNIQUE CHECK (spieler_nummer GLOB 'LUMO-[0-9][0-9][0-9][0-9]-[0-9]'),
  status TEXT NOT NULL DEFAULT 'aktiv' CHECK (status IN ('aktiv','befristet_gesperrt','frist_abgelaufen','endgueltig_gesperrt')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS sperren (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kunde_id INTEGER NOT NULL REFERENCES kunden(id),
  dauer TEXT NOT NULL CHECK (dauer IN ('1m','3m','unbestimmt')),
  von TEXT NOT NULL,
  bis TEXT,                                   -- NULL bei unbestimmter Zeit
  status TEXT NOT NULL DEFAULT 'aktiv' CHECK (status IN ('aktiv','aufgehoben','abgelaufen')),
  beratungsnachweis_datum TEXT,
  beratungsnachweis_fachstelle TEXT,
  beratungsnachweis_art TEXT,
  aufgehoben_am TEXT,
  aufgehoben_von TEXT,
  rechtsgrundlage TEXT NOT NULL,
  vorgangs_nummer TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS limits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kunde_id INTEGER NOT NULL REFERENCES kunden(id),
  schluessel TEXT NOT NULL,                  -- einer der 7 Limit-Schlüssel
  wert REAL,                                  -- aktuell wirksamer Wert (NULL = kein Limit)
  wert_ausstehend REAL,                       -- Erhöhung in Bedenkfrist
  ausstehend_wirksam_ab TEXT,                 -- UTC-Zeitpunkt der automatischen Wirksamkeit
  vorgangs_nummer TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (kunde_id, schluessel)
);

CREATE TABLE IF NOT EXISTS synchronisationen (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  vorgangs_nummer TEXT NOT NULL,
  betrieb_id INTEGER NOT NULL REFERENCES betriebe(id),
  status TEXT NOT NULL DEFAULT 'offen' CHECK (status IN ('offen','bestaetigt','fehlgeschlagen')),
  versuche INTEGER NOT NULL DEFAULT 0,
  letzter_versuch TEXT,
  naechster_versuch TEXT,
  bestaetigt_am TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS protokoll (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  zeitstempel TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ausloeser TEXT NOT NULL CHECK (ausloeser IN ('lumo-kunde','register-automatisch','registerstelle')),
  aktion TEXT NOT NULL,
  spieler_nummer TEXT,
  rechtsgrundlage TEXT NOT NULL,
  vorgangs_nummer TEXT NOT NULL UNIQUE,       -- Idempotenz
  details TEXT
);

-- Protokoll ist unveränderlich: UPDATE und DELETE werden verhindert.
CREATE TRIGGER IF NOT EXISTS protokoll_immutable_update
BEFORE UPDATE ON protokoll BEGIN SELECT RAISE(ABORT, 'Protokoll ist unveränderlich'); END;
CREATE TRIGGER IF NOT EXISTS protokoll_immutable_delete
BEFORE DELETE ON protokoll BEGIN SELECT RAISE(ABORT, 'Protokoll ist unveränderlich'); END;

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  zeitstempel TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  bereich TEXT,
  benutzer TEXT,
  aktion TEXT NOT NULL,
  ressource TEXT,
  ip TEXT
);

CREATE INDEX IF NOT EXISTS idx_kunden_nummer ON kunden(spieler_nummer);
CREATE INDEX IF NOT EXISTS idx_sperren_kunde ON sperren(kunde_id);
CREATE INDEX IF NOT EXISTS idx_limits_kunde ON limits(kunde_id);
CREATE INDEX IF NOT EXISTS idx_sync_vorgang ON synchronisationen(vorgangs_nummer);
CREATE INDEX IF NOT EXISTS idx_protokoll_spieler ON protokoll(spieler_nummer);
CREATE INDEX IF NOT EXISTS idx_audit_zeit ON audit_log(zeitstempel);
