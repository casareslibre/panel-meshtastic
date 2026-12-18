import { conversationOf, reduceMessages, unread, type MessageEvent, type StoredMessage } from "./messages";
import { BROADCAST, type ChatMessage } from "./packets";

const ME = 1001, OTHER = 1002;
const msg = (p: Partial<ChatMessage> = {}): ChatMessage => ({ id: 1, from: OTHER, to: BROADCAST, channel: 0, text: "hola", at: 1000, emoji: false, encrypted: false, ...p });
const run = (evs: MessageEvent[], list: StoredMessage[] = []) => evs.reduce((l, e) => reduceMessages(l, e, ME), list);
const got = (p: Partial<ChatMessage> = {}): MessageEvent => ({ kind: "message", message: msg(p) });
const ack = (from: number, error = 0): MessageEvent => ({ kind: "ack", id: 1, from, error });
const toChannel = got({ from: ME }), toNode = got({ from: ME, to: OTHER });

describe("estado de entrega", () => {
  test.each<[string, MessageEvent[], string]>([
    ["canal recién mandado", [toChannel], "enviando"],
    ["canal repetido", [toChannel, ack(ME)], "en-la-red"],
    ["canal sin eco", [toChannel, ack(ME, 5)], "sin-eco"],
    ["canal sin respuesta", [toChannel, { kind: "sendFailed", id: 1, error: 3 }], "sin-confirmar"],
    ["canal con otro error", [toChannel, ack(ME, 9)], "fallo"],
    ["directo repetido", [toNode, ack(ME)], "en-la-red"],
    ["directo entregado", [toNode, ack(ME), ack(OTHER)], "entregado"],
    ["directo agotado", [toNode, ack(ME, 5)], "sin-confirmar"],
    ["directo repetido y después agotado", [toNode, ack(ME), ack(ME, 5)], "sin-confirmar"],
    ["directo sin respuesta", [toNode, { kind: "sendFailed", id: 1, error: 3 }], "sin-confirmar"],
    ["directo sin clave", [toNode, ack(ME, 39)], "fallo"],
    ["error del puerto", [toNode, { kind: "sendFailed", id: 1 }], "fallo"],
    ["se corta la conexión", [toNode, { kind: "connectionLost" }], "sin-confirmar"],
    ["cortar no toca lo confirmado", [toNode, ack(ME), { kind: "connectionLost" }], "en-la-red"],
    ["entregado no retrocede", [toNode, ack(OTHER), ack(ME), ack(ME, 5), { kind: "sendFailed", id: 1, error: 3 }], "entregado"],
    ["una confirmación tardía mejora sin-confirmar", [toNode, { kind: "sendFailed", id: 1, error: 3 }, ack(OTHER)], "entregado"],
    ["una confirmación tardía mejora sin-eco", [toChannel, ack(ME, 5), ack(ME)], "en-la-red"],
    ["el canal repetido no pasa a sin eco", [toChannel, ack(ME), ack(ME, 5)], "en-la-red"],
  ])("%s", (_n, evs, expected) => { expect(run(evs)[0].delivery).toBe(expected); });

  test("guarda el motivo del fallo y lo borra si después llega", () => {
    expect(run([toNode, ack(ME, 9)])[0].error).toBe(9);
    expect(run([toNode, ack(ME, 9), ack(OTHER)])[0].error).toBeUndefined();
  });
  test("una confirmación no toca el mensaje de otra placa con el mismo id", () => {
    expect(run([got(), ack(ME)])[0].delivery).toBeUndefined();
  });
});

describe("lista", () => {
  test("el mismo mensaje dos veces queda una vez y conserva leído", () => {
    const l = run([got(), { kind: "read", conversation: "canal:#0" }, got()]);
    expect(l).toHaveLength(1);
    expect(l[0].read).toBe(true);
  });
  test("mismo id de otra placa es otro mensaje", () => { expect(run([got(), got({ from: 1003 })])).toHaveLength(2); });
  test("ordena por hora", () => {
    expect(run([got({ id: 1, at: 5 }), got({ id: 2, at: 3 }), got({ id: 3, at: 5 })]).map((m) => m.id)).toEqual([2, 1, 3]);
  });
  test("directo recibido y enviado caen en la misma conversación", () => {
    expect(conversationOf(msg({ from: ME, to: OTHER }), ME)).toBe("nodo:1002");
    expect(conversationOf(msg({ from: OTHER, to: ME }), ME)).toBe("nodo:1002");
    expect(conversationOf(msg({ channel: 2 }), ME)).toBe("canal:#2");
    expect(conversationOf({ ...msg({ channel: 2 }), channelId: "Clima~a1" } as any, ME)).toBe("canal:Clima~a1");
  });
  test("cuenta no leídos por conversación, sin los propios", () => {
    const l = run([got({ id: 1 }), got({ id: 2 }), got({ id: 3, to: ME }), got({ id: 4, from: ME })]);
    expect(unread(l, ME)).toEqual({ "canal:#0": 2, "nodo:1002": 1 });
  });
  test("clear borra solo esa conversación", () => {
    expect(run([got({ id: 1 }), got({ id: 2, to: ME }), { kind: "clear", conversation: "canal:#0" }]).map((m) => m.id)).toEqual([2]);
  });
  test("si nada cambia devuelve la misma lista", () => {
    const l = run([got()]);
    for (const e of [got(), ack(ME), { kind: "connectionLost" }, { kind: "heard", num: 1, at: 1, viaMqtt: false }] as MessageEvent[]) expect(reduceMessages(l, e, ME)).toBe(l);
  });
});
