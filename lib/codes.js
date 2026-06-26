// lib/codes.js — anonymous voucher-code generation.
import { randomBytes } from "node:crypto";

// No ambiguous characters (no 0/O, 1/I/L) so codes are easy to read & type.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

// Returns a code like "BB-7K2P-9XQM".
export function generateCode() {
  const bytes = randomBytes(8);
  let s = "";
  for (let i = 0; i < 8; i++) s += ALPHABET[bytes[i] % ALPHABET.length];
  return `BB-${s.slice(0, 4)}-${s.slice(4, 8)}`;
}

// The credit packs sold on the site. amount is in CENTAVOS (PayMongo expects
// the smallest currency unit). Keep these in sync with the cards in index.html.
export const PACKS = {
  starter:      { name: "Starter — 10 Impact Credits",            credits: 10,  amount: 20000 },  // ₱200
  community:    { name: "Community Builder — 30 Impact Credits",  credits: 30,  amount: 50000 },  // ₱500
  champion:     { name: "Impact Champion — 75 Impact Credits",    credits: 75,  amount: 100000 }, // ₱1,000
  organization: { name: "Organization Pack — 250 Impact Credits", credits: 250, amount: 250000 }  // ₱2,500
};
