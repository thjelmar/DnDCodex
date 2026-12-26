// Ambiguous characters (I/O/0/1/L) removed so codes are easy to read aloud.
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const JOIN_CODE_LENGTH = 10

// Bytes at or above this are skipped, so every character is equally likely.
const BYTE_LIMIT = 256 - (256 % CODE_ALPHABET.length)

/** A new invite code. Codes made earlier are shorter and keep working. */
export function generateJoinCode(): string {
  let code = ''
  while (code.length < JOIN_CODE_LENGTH) {
    for (const byte of crypto.getRandomValues(new Uint8Array(JOIN_CODE_LENGTH))) {
      if (byte < BYTE_LIMIT && code.length < JOIN_CODE_LENGTH) code += CODE_ALPHABET[byte % CODE_ALPHABET.length]
    }
  }
  return code
}
