import { SPIELER_NUMMER } from '../config/index.js';

/**
 * Zentrale Spielernummer: Format LUMO-XXXX-X (vier Ziffern, Bindestrich, eine Prüfziffer).
 * Prüfziffer: Luhn-Prüfziffer über die vier Ziffern.
 */

export function pruefziffer(vierZiffern: string): number {
  const digits = vierZiffern.split('').map(Number);
  let sum = 0;
  // Luhn: von rechts, jede zweite Ziffer verdoppeln (hier: Index 1 und 3 von links verdoppeln)
  for (let i = 0; i < digits.length; i++) {
    let n = digits[i];
    if ((digits.length - i) % 2 === 0) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
  }
  return (10 - (sum % 10)) % 10;
}

export function generiere( vierZiffern: string): string {
  if (!/^\d{4}$/.test(vierZiffern)) throw new Error('Vier Ziffern erforderlich');
  return `${SPIELER_NUMMER.prefix}-${vierZiffern}-${pruefziffer(vierZiffern)}`;
}

export function isValid(nummer: string): boolean {
  if (!SPIELER_NUMMER.regex.test(nummer)) return false;
  const vier = nummer.slice(5, 9);
  const pruef = Number(nummer.slice(10, 11));
  return pruefziffer(vier) === pruef;
}
