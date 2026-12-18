import { act, cleanup, renderHook } from "@testing-library/preact";
import { fromBinary } from "@bufbuild/protobuf";
import { Protobuf } from "@meshtastic/core";
import { useBoard } from "./useBoard";
import { loadMessages, saveMessages } from "../device/messageStore";
import { readPacket } from "../device/packets";
import type { BoardEvent } from "../device/state";
import { fakeBoard, loadEvents, mockSerial, removeSerial } from "../test/fakeBoard";
import { MY_NUM, textPacket } from "../test/fixtures";

beforeEach(() => { mockSerial(); localStorage.clear(); });
afterEach(() => { cleanup(); removeSerial(); });

const incoming = (p: Parameters<typeof textPacket>[0]) => readPacket(textPacket(p)).find((e) => e.kind === "message") as BoardEvent;
async function open(b = fakeBoard()) {
  const h = renderHook(() => useBoard(b.connect));
  await act(async () => { await h.result.current.connect(); });
  return { b, board: () => h.result.current };
}
const stored = (text: string) => ({ id: 7, from: 1002, to: 0xffffffff, channel: 0, text, at: 1, emoji: false, encrypted: false, read: true });
const adminCases = (b: ReturnType<typeof fakeBoard>) => b.device.sendPacket.mock.calls.map((c) => (fromBinary((Protobuf.Admin as any).AdminMessageSchema, c[0] as Uint8Array) as any).payloadVariant.case);

test("carga el historial de la placa conectada y no el de otra", async () => {
  saveMessages(MY_NUM, [stored("mío")]);
  saveMessages(4444, [stored("ajeno")]);
  const { board } = await open();
  expect(board().messages.map((m) => m.text)).toEqual(["mío"]);
});
test("un mensaje que llega antes de conocer la placa propia no se pierde", async () => {
  const { board } = await open(fakeBoard([incoming({ text: "temprano" }), ...loadEvents()]));
  expect(board().messages.map((m) => m.text)).toEqual(["temprano"]);
});
test("un mensaje recibido se guarda, y sigue después de volver a conectar sin repetirse", async () => {
  const { b, board } = await open();
  await act(async () => b.emit(incoming({ text: "hola" })));
  expect(loadMessages(MY_NUM)).toHaveLength(1);
  await act(async () => { await board().disconnect(); });
  await act(async () => { await board().connect(); });
  await act(async () => b.emit(incoming({ text: "hola" })));
  expect(board().messages).toHaveLength(1);
});
test("al desenchufar, lo que estaba enviando queda sin confirmar", async () => {
  const { b, board } = await open();
  await act(async () => board().sendText("canal:0", "hola"));
  expect(board().messages[0].delivery).toBe("enviando");
  await act(async () => b.unplug());
  expect(loadMessages(MY_NUM)[0].delivery).toBe("sin-confirmar");
});
test("un directo va por el canal de esa placa", async () => {
  const { b, board } = await open();
  await act(async () => b.emit({ kind: "nodeInfo", node: { num: 1002, channel: 2 } as any }));
  await act(async () => board().sendText("nodo:1002", "hola"));
  expect(b.device.sendText).toHaveBeenCalledWith("hola", 1002, true, 2);
});
test("un directo se cifra con la clave conocida, salvo en modo radioaficionado", async () => {
  const { b, board } = await open();
  const node = (num: number, user: object) => b.emit({ kind: "nodeInfo", node: { num, user } as any });
  await act(async () => node(1002, { longName: "T", publicKey: new Uint8Array(32).fill(4) }));
  await act(async () => board().sendText("nodo:1002", "hola"));
  expect(b.sentPacket()).toMatchObject({ to: 1002, pkiEncrypted: true });
  await act(async () => node(MY_NUM, { longName: "Yo", isLicensed: true }));
  await act(async () => board().sendText("nodo:1002", "hola"));
  expect(b.device.sendText).toHaveBeenCalledWith("hola", 1002, true, 0);
});
test("los eventos y fallos tardíos de una conexión vieja no tocan la nueva", async () => {
  const { b, board } = await open();
  let reject!: (e: unknown) => void;
  const real = b.device.sendText.getMockImplementation()!;
  b.device.sendText.mockImplementationOnce((...a) => { void real(...a); return new Promise((_r, rej) => { reject = rej; }); });
  await act(async () => board().sendText("canal:0", "hola"));
  await act(async () => { await board().disconnect(); });
  await act(async () => { await board().connect(); });
  await act(async () => { reject({ error: 9 }); b.connections[0](incoming({ id: 70, text: "viejo" })); });
  expect(board().messages.map((m) => [m.text, m.delivery])).toEqual([["hola", "sin-confirmar"]]);
});
test("al cerrar la pestaña libera la placa", async () => {
  const { b } = await open();
  await act(async () => { window.dispatchEvent(new Event("pagehide")); });
  expect(b.disconnect).toHaveBeenCalled();
});
test("si el puerto falla, el mensaje queda como no enviado", async () => {
  const { b, board } = await open();
  const real = b.device.sendText.getMockImplementation()!;
  b.device.sendText.mockImplementation((...a) => { void real(...a); return Promise.reject(new Error("puerto")); });
  await act(async () => { board().sendText("canal:0", "hola"); });
  expect(board().messages[0].delivery).toBe("fallo");
});
test("al conectar pone en hora la placa una vez, y si falla no molesta", async () => {
  const b = fakeBoard();
  b.device.sendPacket.mockRejectedValue(new Error("no"));
  const { board } = await open(b);
  await act(async () => loadEvents().forEach(b.emit));
  expect(adminCases(b)).toEqual(["setTimeOnly"]);
  expect(board().message).toBeUndefined();
});
test("favorita: se marca, y si la placa no acepta vuelve atrás y avisa", async () => {
  const { b, board } = await open();
  await act(async () => { await board().toggleFavorite(1002); });
  expect(board().state.nodes[1002].isFavorite).toBe(true);
  expect(adminCases(b)).toContain("setFavoriteNode");
  b.device.sendPacket.mockRejectedValue({ id: 1, error: 3 });
  await act(async () => { await board().toggleFavorite(1002); });
  expect(board().state.nodes[1002].isFavorite).toBe(true);
  expect(board().message).toMatchObject({ kind: "error" });
});
test("leer y borrar una conversación se guarda", async () => {
  const { b, board } = await open();
  await act(async () => b.emit(incoming({})));
  await act(async () => board().markRead("canal:0"));
  expect(loadMessages(MY_NUM)[0].read).toBe(true);
  await act(async () => board().clearConversation("canal:0"));
  expect(loadMessages(MY_NUM)).toEqual([]);
});
