import { CONFIG_SECTIONS } from "./config";
import { MODULE_SECTIONS } from "./modules";
import type { AllSettings, Field, Section } from "./types";
export type { AllSettings, Field, Section } from "./types";

export const SECTIONS: Section[] = [...CONFIG_SECTIONS, ...MODULE_SECTIONS];

const OLD = "El firmware 2.7 ya no lo usa.";
const FIXED_IP = "La dirección fija se configura mejor en el módem.";
/** Campos del protocolo que no se ofrecen, y por qué. */
export const NOT_OFFERED: Record<string, string> = {
  "device.role": "Está en Mi placa.", "device.serialEnabled": OLD, "device.isManaged": OLD,
  "position.fixedPosition": "Se marca en la pestaña Mapa.", "position.gpsEnabled": OLD, "position.gpsAttemptTime": OLD,
  "power.lsSecs": "La placa no dice cuánto tiene puesto: siempre informa el valor de fábrica.", "power.powermonEnables": "Solo para quienes programan el firmware.",
  "network.addressMode": FIXED_IP, "network.ipv4Config": FIXED_IP,
  "display.gpsFormat": OLD, "display.compassNorthTop": OLD,
  "lora.region": "Está en Mi placa.", "lora.ignoreIncoming": "Es para pruebas: hace que la placa ignore a otras.",
  "security.publicKey": "La genera la placa.", "security.privateKey": "No se muestra nunca.", "security.adminKey": "Se administra aparte.",
  "mqtt.jsonEnabled": OLD, "mqtt.mapReportingEnabled": "Publica la ubicación en un mapa de internet: se activa desde la app.", "mqtt.mapReportSettings": "Va con el anterior.",
  "cannedMessage.enabled": "La placa la prende sola cuando hay mensajes.", "cannedMessage.allowInputSource": OLD,
  "remoteHardware.availablePins": "La lista de pines se carga desde la app.",
};

const UNITS: [number, string, string][] = [[86400, "día", "días"], [3600, "hora", "horas"], [60, "minuto", "minutos"], [1, "segundo", "segundos"]];
export function duration(seconds: number): string {
  const [size, one, many] = UNITS.find(([s]) => seconds >= s && seconds % s === 0) ?? UNITS[3];
  const n = seconds / size;
  return `${n} ${n === 1 ? one : many}`;
}

const STEPS = [10, 30, 60, 300, 600, 900, 1800, 3600, 7200, 10800, 14400, 21600, 43200, 86400];
/** Opciones de un campo que se elige de una lista. Siempre incluye el valor actual, aunque no sea de los previstos. */
export function optionsOf(f: Field, current: number): [number, string][] {
  const list: [number, string][] = f.type === "choice" ? f.options : f.type === "seconds"
    ? [...(f.zero ? [[0, f.zero] as [number, string]] : []), ...STEPS.filter((s) => s >= (f.min ?? 0) && s <= (f.max ?? Infinity)).map((s): [number, string] => [s, duration(s)]), ...(f.extra ?? [])] : [];
  if (list.some(([v]) => v === current)) return list;
  return [[current, f.type === "seconds" && current ? duration(current) : `Otro valor (${current})`], ...list];
}

const num = (n: unknown) => String(Math.round(Number(n ?? 0) * 1e4) / 1e4).replace(".", ",");

/** Un valor en palabras. Los secretos no se muestran. */
export function describeValue(f: Field, value: any): string {
  switch (f.type) {
    case "switch": return value ? "Sí" : "No";
    case "choice": case "seconds": return optionsOf(f, value ?? 0).find(([v]) => v === (value ?? 0))![1];
    case "number": return `${num(value)}${f.unit ? ` ${f.unit}` : ""}`;
    case "text": return value || "(vacío)";
    case "secret": case "pin": return value ? "(guardado)" : "(vacío)";
    case "flags": return f.options.filter(([bit]) => (value ?? 0) & bit).map(([, l]) => l).join(", ") || "Ninguno";
  }
}

/** Lo que se escribe en el formulario para un valor de la placa. */
export const toDraft = (f: Field, value: any): unknown =>
  f.type === "number" ? num(value) : f.type === "pin" ? (value ? String(value).padStart(6, "0") : "") : f.type === "switch" ? !!value : value ?? (f.type === "text" || f.type === "secret" ? "" : 0);

/** Del formulario a un valor para la placa, o el motivo por el que no sirve. */
export function parse(f: Field, draft: any): { value: unknown } | { error: string } {
  switch (f.type) {
    case "number": {
      const text = String(draft).trim().replace(",", ".");
      const n = Number(text);
      const range = `Tiene que ser un número ${f.decimals ? "" : "entero "}de ${num(f.min)} a ${num(f.max)}${f.zero ? ", o 0" : ""}.`;
      if (!text || !Number.isFinite(n) || (!f.decimals && !Number.isInteger(n))) return { error: range };
      if (f.zero && n === 0) return { value: 0 };
      return n < f.min || n > f.max ? { error: range } : { value: n };
    }
    case "text": case "secret": {
      const bytes = new TextEncoder().encode(String(draft)).length;
      return bytes > f.maxBytes ? { error: `Es muy largo: entran ${f.maxBytes} letras, y las que llevan acento o la ñ cuentan doble.` } : { value: String(draft) };
    }
    case "pin":
      // Con un cero adelante, la placa lo guardaría con menos cifras.
      return /^[1-9]\d{5}$/.test(String(draft)) ? { value: Number(draft) } : { error: "Tienen que ser seis números, sin empezar con cero." };
    default:
      return { value: draft };
  }
}

// La placa guarda los decimales con menos precisión: 2,1 vuelve como 2,0999999.
const same = (a: any, b: any) => (typeof a === "number" && typeof b === "number" ? Math.fround(a) === Math.fround(b) : (a ?? "") === (b ?? ""));
/** Igual a lo que tiene la placa, donde un campo sin mandar vale 0, "" o false. */
const unchanged = (f: Field, current: any, value: any) => same(toPlain(f, current), value);
const toPlain = (f: Field, v: any) => v ?? (f.type === "switch" ? false : f.type === "text" || f.type === "secret" ? "" : 0);

/** Lo que mandó la placa, sumando los campos que la librería todavía no conoce. */
export function readSection(section: Section, raw: any): any {
  const extra = section.fields.filter((f) => f.unknownNo).map((f) => [f.name, !!raw?.$unknown?.some((u: any) => u.no === f.unknownNo && u.data[0])]);
  return extra.length && raw ? { ...raw, ...Object.fromEntries(extra) } : raw;
}

export type Draft = Record<string, unknown>;
export interface Review { changes: Record<string, unknown>; errors: Record<string, string>; dangers: string[] }

/** Qué cambia de verdad, qué está mal escrito y qué hay que confirmar. */
export function review(section: Section, current: any, draft: Draft, all: AllSettings = {}): Review {
  const r: Review = { changes: {}, errors: {}, dangers: [] };
  for (const f of section.fields) {
    if (!(f.name in draft) || draft[f.name] === toDraft(f, current?.[f.name])) continue;
    const p = parse(f, draft[f.name]);
    if ("error" in p) { r.errors[f.name] = p.error; continue; }
    if (unchanged(f, current?.[f.name], p.value)) continue;
    r.changes[f.name] = p.value;
  }
  const value = { ...current, ...r.changes };
  for (const f of section.fields) {
    const danger = f.name in r.changes ? f.danger?.(r.changes[f.name], current?.[f.name], { value, all }) : undefined;
    if (danger && !r.dangers.includes(danger)) r.dangers.push(danger);
  }
  if (Object.keys(r.changes).length) {
    for (const [name, error] of Object.entries(section.check?.(value, all) ?? {})) r.errors[name] ??= error;
  }
  return r;
}

/** Compara lo pedido con lo que quedó. `settled`: los cambios que la placa tomó, tal cual o ajustados. */
export function adjusted(section: Section, before: any, after: any, changes: Record<string, unknown>): { text?: string; settled: string[] } {
  const asked = section.fields.filter((f) => f.name in changes);
  const ignored = asked.filter((f) => !unchanged(f, after?.[f.name], changes[f.name]) && unchanged(f, before?.[f.name], toPlain(f, after?.[f.name])));
  const settled = asked.filter((f) => !ignored.includes(f));
  const changed = settled.filter((f) => !unchanged(f, after?.[f.name], changes[f.name]));
  const list = (fields: Field[], verb: string) => fields.map((f) => `«${f.label}» ${verb} en ${describeValue(f, after?.[f.name])}`).join("; ");
  const text = [ignored.length && `El cambio no quedó guardado: ${list(ignored, "sigue")}.`, changed.length && `La placa ajustó lo que pediste: ${list(changed, "quedó")}.`].filter(Boolean).join(" ");
  return { text: text || undefined, settled: settled.map((f) => f.name) };
}
