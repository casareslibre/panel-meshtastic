import { Protobuf } from "@meshtastic/core";
import { BROADCAST } from "../device/packets";
import type { StoredMessage } from "../device/messages";

type NodeInfo = Protobuf.Mesh.NodeInfo;
type Position = Protobuf.Mesh.Position;

const coma = (n: number, d: number) => n.toFixed(d).replace(".", ",");

export function nodeName(num: number, node?: NodeInfo): string {
  return node?.user?.longName || `Placa ${num.toString(16).padStart(4, "0").slice(-4)}`;
}

/** Límites para LONG_FAST, que se deja de entender cerca de −17,5 dB. */
const GOOD_SNR = -7;
const FAIR_SNR = -15;

export function describeSignal(o: { snr?: number; rssi?: number; hops?: number; viaMqtt?: boolean }): { word: "Buena" | "Regular" | "Justa" | "Sin datos"; detail: string } {
  if (o.snr === undefined || o.viaMqtt) return { word: "Sin datos", detail: "" };
  const detail = [`SNR ${coma(o.snr, 1)} dB`];
  if (o.rssi !== undefined) detail.push(`RSSI ${o.rssi} dBm`);
  if (o.hops) detail.push("medida desde la última placa que lo repitió");
  return { word: o.snr >= GOOD_SNR ? "Buena" : o.snr >= FAIR_SNR ? "Regular" : "Justa", detail: detail.join(" · ") };
}

export function describeHops(hops?: number, viaMqtt?: boolean): string {
  if (viaMqtt) return "Por internet";
  if (hops === undefined) return "Sin datos";
  if (hops === 0) return "Directo";
  return `Pasa por ${hops} ${hops === 1 ? "placa" : "placas"}`;
}

export function describeLastHeard(seconds: number | undefined, nowMs: number): string {
  if (!seconds) return "Sin datos";
  const min = Math.floor((nowMs / 1000 - seconds) / 60);
  if (min < 2) return "Recién";
  if (min < 60) return `Hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `Hace ${h} h`;
  const d = Math.floor(h / 24);
  return `Hace ${d} ${d === 1 ? "día" : "días"}`;
}

function coords(p?: Position): [number, number] | undefined {
  // 0/0 es lo que manda una placa que todavía no sabe dónde está.
  if (!p || (!p.latitudeI && !p.longitudeI)) return undefined;
  const rad = Math.PI / 180 / 1e7;
  return [(p.latitudeI ?? 0) * rad, (p.longitudeI ?? 0) * rad];
}

export function distanceKm(a?: Position, b?: Position): number | undefined {
  const p = coords(a), q = coords(b);
  if (!p || !q) return undefined;
  const h = Math.sin((q[0] - p[0]) / 2) ** 2 + Math.cos(p[0]) * Math.cos(q[0]) * Math.sin((q[1] - p[1]) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export function describeDistance(km?: number): string {
  if (km === undefined) return "Sin ubicación";
  const m = Math.round(km * 100) * 10;
  return m < 1000 ? `${m} m` : `${coma(km, 1)} km`;
}

const E = Protobuf.Mesh.Routing_Error;
/** El firmware 2.7 se niega a mandar un directo sin la clave del destinatario; la librería todavía no nombra este código. */
const NO_PUBLIC_KEY = 39;

export function deliveryText(m: StoredMessage): string {
  switch (m.delivery) {
    case undefined: return "";
    case "enviando": return "Enviando…";
    case "en-la-red": return m.to === BROADCAST ? "Salió a la red" : "Salió a la red, falta que confirme";
    case "entregado": return "Entregado";
    case "sin-eco": return "Salió, pero ninguna placa lo repitió";
    case "sin-confirmar": return "Sin confirmación: puede que no haya llegado";
    case "fallo":
      if (m.error === E.DUTY_CYCLE_LIMIT) return "No salió: la placa ya transmitió mucho, esperá un rato";
      if (m.error === E.PKI_FAILED) return "No salió: no se pudo cifrar para esa placa";
      if (m.error === E.PKI_UNKNOWN_PUBKEY) return "No llegó: esa placa todavía no tenía tu clave. Probá de nuevo en un rato";
      if (m.error === NO_PUBLIC_KEY) return "No salió: falta la clave de esa placa";
      return "No llegó";
  }
}

/** Favoritas primero y después las más recientes, sin la propia. */
export function sortNodes(nodes: NodeInfo[], me: number): NodeInfo[] {
  return nodes
    .filter((n) => n.num !== me)
    .sort((a, b) => Number(!!b.isFavorite) - Number(!!a.isFavorite) || (b.lastHeard ?? 0) - (a.lastHeard ?? 0));
}
