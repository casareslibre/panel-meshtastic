import { act, cleanup, renderHook } from "@testing-library/preact";
import { fromBinary } from "@bufbuild/protobuf";
import { Protobuf } from "@meshtastic/core";
import { useBoard } from "./useBoard";
import { loadMessages, saveMessages } from "../device/messageStore";
import { readPacket } from "../device/packets";
import type { BoardEvent } from "../device/state";
import { fakeBoard, loadEvents, mockSerial, removeSerial } from "../test/fakeBoard";
import { channelId } from "../domain/channels";
import { MY_NUM, primaryChannel, textPacket } from "../test/fixtures";

const GENERAL = `canal:${channelId(primaryChannel().settings!)}` as const;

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
  await act(async () => board().sendText(GENERAL, "hola"));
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
  await act(async () => board().sendText(GENERAL, "hola"));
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
  await act(async () => { board().sendText(GENERAL, "hola"); });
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
  await act(async () => board().markRead(GENERAL));
  expect(loadMessages(MY_NUM)[0].read).toBe(true);
  await act(async () => board().clearConversation(GENERAL));
  expect(loadMessages(MY_NUM)).toEqual([]);
});

describe("canales e historial", () => {
  const settings = (name: string, k = 1) => ({ name, psk: new Uint8Array(32).fill(k) }) as any;
  const channel = (index: number, name: string, k = 1, role = 2): BoardEvent => ({ kind: "channel", channel: { index, role, settings: settings(name, k) } as any });
  const id = (name: string, k = 1) => `canal:${channelId(settings(name, k))}` as const;

  test("un mensaje que llega antes que los canales queda en el suyo", async () => {
    const ev = loadEvents();
    const { board } = await open(fakeBoard([ev[1], incoming({ channel: 1, text: "temprano" }), ...ev.slice(2, -1), channel(1, "Clima"), ev[ev.length - 1]]));
    expect(board().messages[0]).toMatchObject({ channelId: channelId(settings("Clima")), channelName: "Clima" });
  });
  test("el historial de la etapa 2 se asigna al canal que hoy tiene ese número", async () => {
    saveMessages(MY_NUM, [{ ...stored("viejo"), channel: 1 }, stored("general")]);
    const { board } = await open(fakeBoard([...loadEvents().slice(0, -1), channel(1, "Clima"), loadEvents().at(-1)!]));
    expect(board().messages.map((m) => m.channelId)).toEqual([channelId(settings("Clima")), channelId(primaryChannel().settings!)]);
    expect(loadMessages(MY_NUM)[0].channelName).toBe("Clima");
  });
  test("al reemplazar un canal, los mensajes nuevos van aparte y se manda por el número actual", async () => {
    const { b, board } = await open();
    await act(async () => { b.emit(channel(1, "Clima")); b.emit(incoming({ id: 1, channel: 1 })); b.emit(channel(1, "Otro", 2)); b.emit(incoming({ id: 2, channel: 1 })); b.emit(channel(2, "Clima")); });
    expect(board().messages.map((m) => m.channelName)).toEqual(["Clima", "Otro"]);
    await act(async () => board().sendText(id("Clima"), "hola"));
    expect(b.device.sendText).toHaveBeenCalledWith("hola", "broadcast", true, 2);
  });
  test("lo guardado de un lugar vacío nunca pasa a un canal creado después", async () => {
    saveMessages(MY_NUM, [{ ...stored("viejo"), channel: 1 }]);
    const ev = [...loadEvents().slice(0, -1), channel(1, "", 1, 0), loadEvents().at(-1)!];
    const first = await open(fakeBoard(ev));
    await act(async () => first.b.emit(incoming({ id: 9, channel: 1, text: "suelto" })));
    await act(async () => { await first.board().disconnect(); });
    cleanup();
    const { board } = await open(fakeBoard([...loadEvents().slice(0, -1), channel(1, "Privado"), loadEvents().at(-1)!]));
    expect(board().messages.map((m) => m.channelId)).toEqual(["#1", "#1"]);
  });
  test("no manda por un canal que ya no está", async () => {
    const { b, board } = await open();
    await act(async () => board().sendText(id("Clima"), "hola"));
    expect(b.device.sendText).not.toHaveBeenCalled();
  });
});

describe("guardar y reinicios", () => {
  const never = () => new Promise<never>(() => {});
  const withReboots = (n: number) => loadEvents().map((e) => (e.kind === "myNodeInfo" ? { ...e, info: { ...e.info, rebootCount: n } as any } : e));
  test("cortar el cable al guardar un canal no dice que se está reiniciando", async () => {
    const { b, board } = await open();
    await act(async () => { void board().save(never, "ok", { reboots: false }); });
    await act(async () => b.unplug());
    expect(board().message?.text).toMatch(/a mitad de un cambio/);
  });
  test("si un cambio falló pero la placa se reinicia igual, lo explica", async () => {
    const { b, board } = await open();
    await act(async () => { await board().save(async () => { throw new Error("x"); }, "ok"); });
    await act(async () => b.unplug());
    expect(board().message?.text).toMatch(/reiniciando/);
  });
  test("con una edición que quedó abierta, la cierra antes de guardar un canal", async () => {
    const first = await open(fakeBoard(withReboots(5)));
    await act(async () => { void first.board().save(never, "ok"); });
    await act(async () => first.b.unplug());
    cleanup();
    const { b, board } = await open(fakeBoard(withReboots(5)));
    const action = vi.fn(async () => "confirmado" as const);
    await act(async () => { expect(await board().save(action, "ok", { reboots: false })).toBe(false); });
    expect(action).not.toHaveBeenCalled();
    expect(b.device.commitEditSettings).toHaveBeenCalled();
    expect(board().message?.text).toMatch(/cambio anterior/);
  });
  test("si en el medio se reinició, no hace falta", async () => {
    const first = await open(fakeBoard(withReboots(5)));
    await act(async () => { void first.board().save(never, "ok"); });
    await act(async () => first.b.unplug());
    cleanup();
    const { board } = await open(fakeBoard(withReboots(6)));
    await act(async () => { expect(await board().save(async () => "confirmado", "ok", { reboots: false })).toBe(true); });
  });
});
