import type { StoredMessage } from "./messages";

// Los mensajes quedan solo en este navegador, separados por placa.
const MAX = 1000;
const key = (me: number) => `panel.mensajes.v1.${me}`;

const isMessage = (m: any): m is StoredMessage =>
  !!m && typeof m === "object" && typeof m.text === "string" && [m.id, m.from, m.to, m.channel, m.at].every((n) => typeof n === "number");

export function loadMessages(me: number, storage?: Storage): StoredMessage[] {
  try {
    const raw: unknown = JSON.parse((storage ?? localStorage).getItem(key(me)) ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw.filter(isMessage).map((m) => (m.delivery === "enviando" ? { ...m, delivery: "sin-confirmar" } : m));
  } catch {
    return [];
  }
}

/** Si el navegador no deja guardar, el chat sigue funcionando sin historial. */
export function saveMessages(me: number, list: StoredMessage[], storage?: Storage): void {
  try {
    const s = storage ?? localStorage;
    if (list.length === 0) s.removeItem(key(me));
    else s.setItem(key(me), JSON.stringify(list.slice(-MAX)));
  } catch {
    // Sin espacio o guardado bloqueado.
  }
}
