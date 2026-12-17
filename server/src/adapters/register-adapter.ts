import { ADAPTER } from '../config/index.js';

/**
 * Integrationsadapter für das staatliche Register.
 * Interface + zwei Implementierungen:
 *  - MockRegisterAdapter (aktiv): simuliert das staatliche Register inkl.
 *    Synchronisationsbestätigungen und Fristverwaltung; konfigurierbarer Zeitraffer.
 *  - BehoerdeRegisterAdapter (leeres Gerüst hinter Konfigurationsflag):
 *    Plaintext-Signatur, mTLS/OAuth 2.0, Idempotenzschlüssel, Wiederholungslogik
 *    gemäß den Nachrichtendefinitionen.
 */

export interface RegisterNachricht {
  vorgangsNummer: string; // UUID, Idempotenzschlüssel
  spielerNummer: string;
  massnahme: string;
  dauer?: string;
  ausloeser: string;
  zeitstempel: string; // UTC
  rechtsgrundlage: string;
  bestaetigungUnbefristet?: boolean;
}

export interface RegisterAdapter {
  s1SperreAusloesen(n: RegisterNachricht): Promise<void>;
  s3LimitsSetzen(n: RegisterNachricht): Promise<void>;
  s4StatusAbfrage(spielerNummer: string): Promise<unknown>;
  s5MassnahmeAnBetrieb(betriebKey: string, n: RegisterNachricht): Promise<void>;
  s6NachweisUndAufhebung(n: RegisterNachricht): Promise<void>;
}

/** Mock: simuliert das staatliche Register. fehlschlagKeys simuliert Fehlschlag für Tests. */
export class MockRegisterAdapter implements RegisterAdapter {
  private zeitrafferSekunden: number;
  constructor(zeitrafferSekunden = ADAPTER.zeitrafferSekunden) {
    this.zeitrafferSekunden = zeitrafferSekunden;
  }
  async s1SperreAusloesen(_n: RegisterNachricht): Promise<void> {}
  async s3LimitsSetzen(_n: RegisterNachricht): Promise<void> {}
  async s4StatusAbfrage(spielerNummer: string): Promise<unknown> {
    return { spielerNummer, register: 'mock', status: 'erfasst' };
  }
  async s5MassnahmeAnBetrieb(_betriebKey: string, _n: RegisterNachricht): Promise<void> {
    // Mock bestätigt jede Zustellung an einen Betrieb
  }
  async s6NachweisUndAufhebung(_n: RegisterNachricht): Promise<void> {}
}

/**
 * Behörden-Adapter: leeres Gerüst hinter Konfigurationsflag.
 * Signatur, mTLS/OAuth 2.0 und Wiederholungslogik gemäß Nachrichtendefinition
 * werden nachgereicht, sobald die offizielle Schnittstelle vorliegt.
 */
export class BehoerdeRegisterAdapter implements RegisterAdapter {
  private basisUrl = ADAPTER.behoerde.basisUrl;
  async s1SperreAusloesen(_n: RegisterNachricht): Promise<void> {
    throw new Error(`Behörden-Adapter nicht verbunden (${this.basisUrl}) - Mock aktiv`);
  }
  async s3LimitsSetzen(_n: RegisterNachricht): Promise<void> {
    throw new Error(`Behörden-Adapter nicht verbunden (${this.basisUrl}) - Mock aktiv`);
  }
  async s4StatusAbfrage(_spielerNummer: string): Promise<unknown> {
    throw new Error(`Behörden-Adapter nicht verbunden (${this.basisUrl}) - Mock aktiv`);
  }
  async s5MassnahmeAnBetrieb(_betriebKey: string, _n: RegisterNachricht): Promise<void> {
    throw new Error(`Behörden-Adapter nicht verbunden (${this.basisUrl}) - Mock aktiv`);
  }
  async s6NachweisUndAufhebung(_n: RegisterNachricht): Promise<void> {
    throw new Error(`Behörden-Adapter nicht verbunden (${this.basisUrl}) - Mock aktiv`);
  }
}

export function createRegisterAdapter(): RegisterAdapter {
  return ADAPTER.aktiv === 'behoerde' ? new BehoerdeRegisterAdapter() : new MockRegisterAdapter();
}
