/** Lo que entra en un paquete de radio, con margen para el cifrado. */
export const MAX_MESSAGE_BYTES = 200;

export function messageBytes(s: string): number {
  return new TextEncoder().encode(s).length;
}

export function validateMessage(s: string): string | null {
  if (!s.trim()) return "Escribí un mensaje.";
  if (messageBytes(s) > MAX_MESSAGE_BYTES) return "Es muy largo: acortalo un poco.";
  return null;
}
