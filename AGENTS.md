# Lumo – Architektur-Invarianten (unveränderlich)

Diese Regeln sind zentrale, dokumentierte Invarianten des Systems. Keine Änderung darf sie verletzen.

1. Drei getrennte, rollenbasierte Bereiche: Lumo-Kundenansicht (öffentlich), Registerstelle (geschützt, 2FA), Betriebs-Datenbanken (geschützt, je Betrieb, 2FA).
2. Kundenidentifikation ausschließlich über die zentrale Spielernummer `LUMO-XXXX-X` (vier Ziffern, Bindestrich, Luhn-Prüfziffer), ohne Login, als Ein-Klick-Aktion.
3. Sperrdauern: 1 Monat, 3 Monate, unbestimmte Zeit. Unbefristete Sperrung nur mit ausdrücklicher Bestätigung; endgültig und in keiner Rolle aufhebbar (technisch erzwungen in `sperreAufheben`).
4. Limits: genau vier Kategorien mit sieben Werten (Intensität, Häufigkeit, Verlust, Einsatz – siehe `config.RULES.limitKategorien`).
5. Automatik: Senkungen sofort und überall wirksam; Erhöhungen nach 24-stündiger Bedenkfrist automatisch wirksam; Sperrungen sofort in allen Betrieben inkl. Marketing-Abmeldung und Auszahlungsfreigabe des Restguthabens.
6. Betriebe sehen zentrale Maßnahmen als verbindliche Vorgabe; keine Aufhebungs-, Abänderungs- oder Abwendungsfunktion existiert im Betriebsbereich.
7. Aufhebung befristeter Sperren ausschließlich durch die Registerstelle, nur nach Fristablauf und nur mit Fachstellen-Beratungsnachweis.
8. Jede Aktion erzeugt genau einen unveränderlichen Protokolleintrag (UTC-Zeitstempel, Auslöser, Aktion, Spielerbezug, Rechtsgrundlage, Vorgangsnummer zur Idempotenz). Unveränderlichkeit per SQLite-Trigger erzwungen.

## Konfiguration
Rechtstexte/Paragraphen, Hotlines, Farben, Fristen und Adapter-Wahl liegen zentral in `server/src/config/index.ts`. Keine hartkodierten Rechtstexte im Streukode.

## Datenminimierung
Nur Spielernummer, Maßnahmen und Protokoll werden gespeichert – keine Spiel- oder Zahlungsdaten (siehe Migration `001_init.sql`).
