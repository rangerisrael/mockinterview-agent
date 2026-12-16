/**
 * Access codes for shared reports: 8 characters from an alphabet without look-alikes
 * (no 0/O, 1/I/L), shown as XXXX-XXXX. About 40 bits, so guessing is impractical with the
 * server's attempt limit, and slow offline against the PBKDF2-encrypted #r= links.
 */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const CODE_LENGTH = 8;

export function newAccessCode(): string {
  const out: string[] = [];
  // Rejection sampling, so every character is equally likely.
  while (out.length < CODE_LENGTH) {
    for (const b of crypto.getRandomValues(new Uint8Array(16))) {
      if (b < 248 && out.length < CODE_LENGTH) out.push(ALPHABET[b % ALPHABET.length]);
    }
  }
  return out.join("");
}

/** Accepts any case, spaces and dashes. */
export const normalizeCode = (input: string): string => input.toUpperCase().replace(/[^0-9A-Z]/g, "");

export const isCodeShape = (code: string) => code.length === CODE_LENGTH && [...code].every((c) => ALPHABET.includes(c));

export const formatCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;
