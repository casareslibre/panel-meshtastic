import { Protobuf } from "@meshtastic/core";
import { channelId, isActive } from "../domain/channels";
import { BROADCAST, type ChatMessage, type PacketEvent } from "./packets";

/**
 * en-la-red: se escuchó a otra placa repetirlo. entregado: confirmó el destinatario.
 * sin-eco: salió por el canal y nadie lo repitió. sin-confirmar: no se sabe si llegó.
 */
export type Delivery = "enviando" | "en-la-red" | "entregado" | "sin-eco" | "sin-confirmar" | "fallo";

export interface StoredMessage extends ChatMessage {
  /** Solo en los propios. */
  delivery?: Delivery;
  error?: number;
  read: boolean;
  /** Identidad del canal: el número puede pasar a ser de otro. Falta si no se conoce. */
  channelId?: string;
  channelName?: string;
}

/** `canal:<channelId>`, o `canal:#<número>` si no se sabe qué canal era. */
export type ConversationId = `canal:${string}` | `nodo:${number}`;

export type MessageEvent =
  | PacketEvent
  | { kind: "sendFailed"; id: number; error?: number }
  | { kind: "read"; conversation: ConversationId }
  | { kind: "clear"; conversation: ConversationId }
  | { kind: "connectionLost" };

const E = Protobuf.Mesh.Routing_Error;

export function conversationOf(m: ChatMessage & { channelId?: string }, me: number): ConversationId {
  if (m.to === BROADCAST) return `canal:${m.channelId ?? `#${m.channel}`}`;
  return `nodo:${m.from === me ? m.to : m.from}`;
}

type Channels = Record<number, Protobuf.Channel.Channel>;

export function channelConversation(ch: Protobuf.Channel.Channel): ConversationId {
  return `canal:${ch.settings ? channelId(ch.settings) : `#${ch.index}`}`;
}

/** Anota a qué canal pertenece, según los canales de ahora. */
export function stampChannel<T extends ChatMessage & { channelId?: string }>(m: T, channels: Channels): T {
  const ch = channels[m.channel];
  if (m.to !== BROADCAST || m.channelId || !ch) return m;
  // Ese lugar está vacío: queda marcado para que no pase a un canal que se cree después.
  if (!isActive(ch) || !ch.settings) return { ...m, channelId: `#${m.channel}` };
  return { ...m, channelId: channelId(ch.settings), channelName: ch.settings.name };
}

function nextDelivery(m: StoredMessage, confirmedBy: number | undefined, error: number | undefined): Delivery {
  const direct = m.to !== BROADCAST;
  const now = m.delivery ?? "enviando";
  if (now === "entregado") return now;
  if (error === 0) return direct && confirmedBy === m.to ? "entregado" : "en-la-red";
  if (error === E.TIMEOUT) return now === "enviando" ? "sin-confirmar" : now;
  if (error === E.MAX_RETRANSMIT) {
    // En un directo se pudo haber perdido la confirmación y no el mensaje.
    if (direct) return "sin-confirmar";
    return now === "en-la-red" ? now : "sin-eco";
  }
  return "fallo";
}

/** Cambia los mensajes elegidos; si ninguno cambia devuelve la misma lista. */
function update(list: StoredMessage[], change: (m: StoredMessage) => StoredMessage): StoredMessage[] {
  const next = list.map(change);
  return next.every((m, i) => m === list[i]) ? list : next;
}

export function reduceMessages(list: StoredMessage[], ev: MessageEvent, me: number): StoredMessage[] {
  switch (ev.kind) {
    case "message": {
      const m = ev.message;
      // La placa reenvía lo que tenía guardado: cada mensaje se suma una sola vez.
      if (list.some((x) => x.id === m.id && x.from === m.from)) return list;
      const mine = m.from === me;
      const stored: StoredMessage = { ...m, read: mine, ...(mine && { delivery: "enviando" as const }) };
      let i = list.length;
      while (i > 0 && list[i - 1].at > m.at) i--;
      return [...list.slice(0, i), stored, ...list.slice(i)];
    }
    case "ack":
    case "sendFailed":
      return update(list, (m) => {
        if (m.id !== ev.id || m.from !== me) return m;
        const delivery = nextDelivery(m, ev.kind === "ack" ? ev.from : undefined, ev.error);
        const error = delivery === "fallo" ? ev.error : undefined;
        return delivery === m.delivery && error === m.error ? m : { ...m, delivery, error };
      });
    case "connectionLost":
      return update(list, (m) => (m.delivery === "enviando" ? { ...m, delivery: "sin-confirmar" } : m));
    case "read":
      return update(list, (m) => (!m.read && conversationOf(m, me) === ev.conversation ? { ...m, read: true } : m));
    case "clear":
      return list.filter((m) => conversationOf(m, me) !== ev.conversation);
    case "heard":
      return list;
  }
}

export function unread(list: StoredMessage[], me: number): Record<ConversationId, number> {
  const out: Record<ConversationId, number> = {};
  for (const m of list) {
    if (m.read || m.from === me) continue;
    const c = conversationOf(m, me);
    out[c] = (out[c] ?? 0) + 1;
  }
  return out;
}
