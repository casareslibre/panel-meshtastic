import type { Protobuf } from "@meshtastic/core";
import { describeLastHeard, nodeName } from "./nodes";

export const CASARES: [number, number] = [-35.62, -61.36];

export interface MapPoint { num: number; name: string; lat: number; lon: number; mine: boolean; lastHeard: string; /** Margen para cada lado, en grados: la placa está en algún lugar de ese cuadrado. */ errorDegrees?: number }

export const validCoords = (lat: number, lon: number) =>
  Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0);

/** Con menos bits, la placa publica el centro de un cuadrado cada vez más grande. Devuelve medio lado, en grados. */
export function precisionDegrees(bits: number | undefined): number | undefined {
  return !bits || bits >= 32 ? undefined : 2 ** (31 - bits) * 1e-7;
}

const trailingZeros = (n: number) => (n === 0 ? 32 : 31 - Math.clz32(n & -n));

/** La placa guarda las posiciones sin su precisión, pero las redondeadas terminan en el mismo patrón de bits. */
function precisionBits(p: Protobuf.Mesh.Position): number | undefined {
  if (p.precisionBits) return p.precisionBits;
  const [a, b] = [trailingZeros(p.latitudeI ?? 0), trailingZeros(p.longitudeI ?? 0)];
  return a === b && a >= 8 && a < 32 ? 31 - a : undefined;
}

export function mapPoints(nodes: Record<number, Protobuf.Mesh.NodeInfo>, me: number, now: number): MapPoint[] {
  return Object.values(nodes)
    .flatMap((n) => {
      const lat = (n.position?.latitudeI ?? NaN) * 1e-7;
      const lon = (n.position?.longitudeI ?? NaN) * 1e-7;
      if (!validCoords(lat, lon)) return [];
      return [{ num: n.num, name: nodeName(n.num, n), lat, lon, mine: n.num === me, lastHeard: describeLastHeard(n.lastHeard, now), errorDegrees: n.position && precisionDegrees(precisionBits(n.position)) }];
    })
    .sort((a, b) => Number(a.mine) - Number(b.mine));
}
