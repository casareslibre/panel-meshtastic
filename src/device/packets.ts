import { fromBinary } from "@bufbuild/protobuf";
import { Protobuf } from "@meshtastic/core";

export interface ChatMessage {
  id: number;
  from: number;
  to: number;
  channel: number;
  text: string;
  /** Milisegundos. */
  at: number;
  /** El texto es una reacción a `replyId`. */
  emoji: boolean;
  replyId?: number;
  /** Llegó cifrado con la clave de la placa, no con la del canal. */
  encrypted: boolean;
}

export type PacketEvent =
  | { kind: "message"; message: ChatMessage }
  /** error 0 = confirmado */
  | { kind: "ack"; id: number; from: number; error: number }
  | { kind: "heard"; num: number; at: number; snr?: number; rssi?: number; hops?: number; viaMqtt: boolean };

export const BROADCAST = 0xffffffff;

/** Traduce un paquete de radio. Nunca falla: lo que no se entiende se ignora. */
export function readPacket(p: Protobuf.Mesh.MeshPacket, now = Date.now()): PacketEvent[] {
  // Una placa sin hora manda rxTime 0; una con la hora adelantada desordenaría el chat.
  const at = p.rxTime ? Math.min(p.rxTime * 1000, now) : now;
  // Sin RSSI no hubo recepción por radio: el SNR 0 no es un dato.
  const radio = p.rxRssi !== 0;
  const events: PacketEvent[] = [{
    kind: "heard",
    num: p.from,
    at,
    snr: radio ? p.rxSnr : undefined,
    rssi: radio ? p.rxRssi : undefined,
    hops: p.hopStart > 0 && p.hopStart >= p.hopLimit ? p.hopStart - p.hopLimit : undefined,
    viaMqtt: p.viaMqtt,
  }];
  if (p.payloadVariant.case !== "decoded") return events;
  const data = p.payloadVariant.value;
  const Port = Protobuf.Portnums.PortNum;
  if (data.portnum === Port.TEXT_MESSAGE_APP) {
    const message: ChatMessage = { id: p.id, from: p.from, to: p.to, channel: p.channel, text: new TextDecoder().decode(data.payload), at, emoji: data.emoji !== 0, encrypted: p.pkiEncrypted };
    if (data.replyId) message.replyId = data.replyId;
    events.push({ kind: "message", message });
  } else if (data.portnum === Port.ROUTING_APP && data.requestId) {
    try {
      const routing: any = fromBinary((Protobuf.Mesh as any).RoutingSchema, data.payload);
      if (routing.variant.case === "errorReason") events.push({ kind: "ack", id: data.requestId, from: p.from, error: routing.variant.value });
    } catch {
      // Confirmación ilegible: se ignora.
    }
  }
  return events;
}
