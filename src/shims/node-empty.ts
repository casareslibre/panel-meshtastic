// Reemplazos mínimos de módulos de Node que @meshtastic/core (vía tslog) importa
// pero que no existen en el navegador.
export const hostname = (): string => "";
export const normalize = (p: string): string => p;
const text = (a: unknown): string => {
  if (typeof a !== "object" || a === null) return String(a);
  try {
    return JSON.stringify(a);
  } catch {
    return String(a);
  }
};
export const formatWithOptions = (_opts: unknown, ...args: unknown[]): string => args.map(text).join(" ");
export const types = {};
export default { hostname, normalize, formatWithOptions, types };
