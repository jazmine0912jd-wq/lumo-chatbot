# Lumo – Zentrales Sperr- und Limitregister (fiktive Demonstration ohne Echtgeld)

Lumo ist ein niederschwelliger, mobiler Begleiter für Menschen mit Glücksspielbelastung: kein Kontrolleur,
sondern eine Brücke zu Fachstellen. Eine Maßnahme, die ein Kunde auslöst, gilt automatisch in allen
angeschlossenen Betrieben.

Rechtlicher Rahmen: österreichisches GSpG mit Novelle 2026 – Spielersperre nach § 25 GSpG, zentrales
Sperrregister gemäß § 31g GSpG (Entwurfsfassung; Instrumente ab 1. Jänner 2027). Paragraphenangaben sind
als Konfigurationskonstanten in `server/src/config/index.ts` zentral anpassbar.

## Start

```bash
npm install
npm run build        # Frontend bauen
npm run dev          # Server auf http://localhost:3000 (liefert auch das Frontend aus web/dist)
```

Dev-Alternative Frontend: `npx vite --config web/vite.config.ts` (Port 5173, proxied /api auf 3000).

## Tests

```bash
npm test             # 14 Tests: Unit (Spielernummer, Fristen), Integration (alle Automatikregeln), E2E über HTTP
```

## Seed-Daten (realistische Testdaten, keine echten personenbezogenen Daten)

- Betriebe: `casino-01`, `automaten-01`, `online-01` (TOTP-Login; Test-Secret nur mit `LUMO_TEST_SECRETS=1`)
- Testkunden: `LUMO-1234-6`, `LUMO-5678-0`
- Registerstelle: `registerstelle-demo` (TOTP-2FA)

## Architektur

```
server/src/
  config/index.ts          Zentrale Konfiguration (Rechtstexte, Hotlines, Fristen, Farben, Adapter-Wahl)
  db/index.ts              DB-Connection (node:sqlite), Migrations-Runner, UTC-/Kalender-Helfer
  db/seed.ts               Seed-Daten (3 Betriebe, 2 Testkunden, Registerstelle-Benutzer)
  services/spieler-nummer.ts  Format LUMO-XXXX-X + Luhn-Prüfziffer
  services/totp.ts         RFC 6238 TOTP (2FA)
  services/massnahmen.ts   Automatikregeln: Sperre, Limits, Bedenkfrist, Aufhebung, Sync, Protokoll
  adapters/register-adapter.ts  Interface + Mock-Adapter (aktiv) + Behörden-Adapter (Gerüst)
  index.ts                 Fastify-API: /api/kunden/*, /api/registerstelle/*, /api/betrieb/*
server/migrations/001_init.sql  Datenmodell (Protokoll per Trigger unveränderlich)
server/test/                 Unit-, Integrations- und E2E-Tests (vitest)
web/src/                     React-Frontend (mobile-first): Kundenansicht, Registerstelle, Betrieb
```

Drei rollenbasierte Bereiche; Zeitstempel serverseitig UTC, Ausgabe de-AT (Europe/Vienna);
Fristen kalendergenau (Monatsende/Schaltjahr getestet).

## Datenschutz

Datenminimierung (nur Spielernummer, Maßnahmen, Protokoll), Rechtsgrundlagen als Konfiguration
(Art. 6 Abs. 1 lit. b/c/f/a DSGVO), Audit-Log aller Zugriffe (Art. 32 DSGVO), Betroffenenrechte
(Art. 15–21 DSGVO) in der Kundenansicht ausgewiesen, DSFA-Feld (Art. 35 DSGVO) in der Projektdokumentation
vorgesehen. TLS/Verschlüsselung im Produktivbetrieb; hier Demonstration auf Loopback.
