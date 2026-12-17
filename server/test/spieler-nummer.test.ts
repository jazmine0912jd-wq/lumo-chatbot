import { describe, it, expect } from 'vitest';
import { isValid, generiere, pruefziffer } from '../src/services/spieler-nummer.js';

describe('Zentrale Spielernummer LUMO-XXXX-X', () => {
  it('akzeptiert gültige Nummern mit korrekter Prüfziffer', () => {
    expect(isValid(generiere('1234'))).toBe(true);
    expect(isValid(generiere('0000'))).toBe(true);
    expect(isValid(generiere('9999'))).toBe(true);
  });
  it('lehnt ungültige Prüfziffer ab', () => {
    expect(isValid('LUMO-1234-0')).toBe(false);
    expect(isValid('LUMO-1234-9')).toBe(pruefziffer('1234') === 9);
  });
  it('lehnt falsche Formate ab', () => {
    expect(isValid('LUMO-123-4')).toBe(false);
    expect(isValid('LUMO-12345-6')).toBe(false);
    expect(isValid('1234-5')).toBe(false);
    expect(isValid('')).toBe(false);
  });
});
