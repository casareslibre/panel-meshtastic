const bytes = (s: string) => new TextEncoder().encode(s).length;
const chars = (s: string) => [...s].length;

export function validateLongName(s: string): string | null {
  if (!s.trim()) return "Poné un nombre.";
  if (bytes(s) > 39) return "Es muy largo: usá hasta 39 letras (los acentos y emojis ocupan más).";
  return null;
}

export function validateShortName(s: string): string | null {
  if (!s.trim()) return "Poné un nombre corto.";
  if (chars(s) > 4 || bytes(s) > 4) return "Usá hasta 4 letras o números (un emoji cuenta como 4).";
  return null;
}
