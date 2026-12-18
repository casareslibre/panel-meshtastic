import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/preact";
import { App } from "./App";
import { loadMessages } from "../device/messageStore";
import { readPacket } from "../device/packets";
import type { BoardEvent } from "../device/state";
import { fakeBoard, loadEvents, mockSerial, removeSerial } from "../test/fakeBoard";
import { MY_NUM, textPacket } from "../test/fixtures";

beforeEach(() => { mockSerial(); localStorage.clear(); });
afterEach(() => { cleanup(); removeSerial(); });

const incoming = (p: Parameters<typeof textPacket>[0]) => readPacket(textPacket(p)).find((e) => e.kind === "message") as BoardEvent;
const withKey = (num: number, longName: string, user = {}): BoardEvent => ({ kind: "nodeInfo", node: { num, user: { longName, shortName: "X", publicKey: new Uint8Array(32).fill(1), ...user } } as any });
const click = async (el: HTMLElement) => { await act(async () => { fireEvent.click(el); }); };
const tab = (name: RegExp) => screen.getByRole("tab", { name });
const field = () => screen.getByLabelText("Mensaje") as HTMLTextAreaElement;
const write = (value: string) => act(async () => { fireEvent.input(field(), { target: { value } }); });
const log = () => within(screen.getByRole("log"));
const pick = (name: RegExp) => click(within(screen.getByRole("navigation", { name: "Conversaciones" })).getByRole("button", { name }));

async function open(extra: BoardEvent[] = [], events = loadEvents()) {
  const b = fakeBoard([...events, ...extra]);
  render(<App connectFn={b.connect} />);
  await click(screen.getByRole("button", { name: /conectar/i }));
  return b;
}
async function chat(extra: BoardEvent[] = [], events = loadEvents()) {
  const b = await open(extra, events);
  await click(tab(/Mensajes/));
  return b;
}

describe("leer", () => {
  test("muestra el canal general con quién escribió y cuándo", async () => {
    const now = new Date();
    await chat([incoming({ text: "¡Hola red!", rxTime: Math.floor(now.getTime() / 1000) })]);
    expect(screen.getByRole("heading", { name: "Canal general" })).toBeInTheDocument();
    expect(log().getByText("¡Hola red!")).toBeInTheDocument();
    expect(log().getByText("CasaresLibre")).toBeInTheDocument();
    expect(log().getByText(now.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false }))).toBeInTheDocument();
  });
  test("no leídos en la pestaña y en el título, y se borran al abrir", async () => {
    await open([incoming({ id: 1 }), incoming({ id: 2 })]);
    expect(tab(/Mensajes/)).toHaveTextContent("2");
    expect(document.title).toBe("(2) Panel Meshtastic");
    await click(tab(/Mensajes/));
    expect(document.title).toBe("Panel Meshtastic");
    expect(tab(/Mensajes/)).not.toHaveTextContent("2");
  });
  test("un mensaje que llega con la conversación abierta queda leído; en otra, no", async () => {
    const b = await chat();
    await act(async () => { b.emit(incoming({ id: 1 })); b.emit(incoming({ id: 2, to: MY_NUM })); });
    expect(loadMessages(MY_NUM).map((m) => m.read)).toEqual([true, false]);
    expect(tab(/Mensajes/)).toHaveTextContent("1");
  });
  test("el HTML se ve como texto", async () => {
    await chat([incoming({ text: "<img src=x onerror=alert(1)>" })]);
    expect(log().getByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();
  });
  test("una reacción y una respuesta muestran a qué mensaje", async () => {
    await chat([incoming({ id: 1, text: "¿llega?" }), incoming({ id: 2, text: "👍", emoji: 1, replyId: 1 }), incoming({ id: 3, text: "sí", replyId: 1 }), incoming({ id: 4, text: "❤️", emoji: 1, replyId: 99 })]);
    expect(log().getByText("reaccionó 👍 a «¿llega?»")).toBeInTheDocument();
    expect(log().getByText("Responde a «¿llega?»")).toBeInTheDocument();
    expect(log().getByText("reaccionó ❤️ a un mensaje anterior")).toBeInTheDocument();
  });
  test("sin mensajes lo dice", async () => {
    await chat();
    expect(screen.getByText(/Todavía no hay mensajes/)).toBeInTheDocument();
  });
});

describe("mandar", () => {
  test("manda, limpia el campo y muestra el estado de entrega", async () => {
    const b = await chat();
    await write("hola");
    await click(screen.getByRole("button", { name: "Mandar" }));
    expect(b.device.sendText).toHaveBeenCalledWith("hola", "broadcast", true, 0);
    expect(field().value).toBe("");
    expect(log().getByText("Enviando…")).toBeInTheDocument();
    await act(async () => b.emit({ kind: "ack", id: 501, from: MY_NUM, error: 0 }));
    expect(log().getByText("Salió a la red")).toBeInTheDocument();
  });
  test("muestra Entregado cuando confirma el destinatario", async () => {
    const b = await chat([withKey(1002, "Tanque"), incoming({ to: MY_NUM })]);
    await pick(/Tanque/);
    await write("hola");
    await click(screen.getByRole("button", { name: "Mandar" }));
    expect(b.sentPacket()).toMatchObject({ to: 1002, pkiEncrypted: true });
    await act(async () => b.emit({ kind: "ack", id: 501, from: 1002, error: 0 }));
    expect(log().getByText("Entregado")).toBeInTheDocument();
  });
  test("Enter manda; Shift+Enter y la composición de acentos, no", async () => {
    const b = await chat();
    await write("hola");
    fireEvent.keyDown(field(), { key: "Enter", shiftKey: true });
    fireEvent.keyDown(field(), { key: "Enter", isComposing: true });
    expect(b.device.sendText).not.toHaveBeenCalled();
    await act(async () => { fireEvent.keyDown(field(), { key: "Enter" }); });
    expect(b.device.sendText).toHaveBeenCalledTimes(1);
  });
  test("un mensaje muy largo deshabilita Mandar y lo explica", async () => {
    const b = await chat();
    await write("a".repeat(201));
    expect(screen.getByRole("button", { name: "Mandar" })).toBeDisabled();
    expect(screen.getByText(/Es muy largo/)).toBeInTheDocument();
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(b.device.sendText).not.toHaveBeenCalled();
    await write("a".repeat(160));
    expect(screen.getByText("160 de 200")).toBeInTheDocument();
  });
  test("cambiar de pestaña no borra el borrador ni el nombre a medio escribir", async () => {
    await open();
    fireEvent.input(screen.getByLabelText(/Nombre corto/), { target: { value: "TST" } });
    await click(tab(/Mensajes/));
    await write("a medias");
    await click(tab(/Mi placa/));
    expect(screen.getByLabelText(/Nombre corto/)).toHaveValue("TST");
    await click(tab(/Mensajes/));
    expect(field().value).toBe("a medias");
  });
  test("cada conversación tiene su propio borrador", async () => {
    await chat([withKey(1002, "Tanque"), incoming({ to: MY_NUM })]);
    await write("para todos");
    await pick(/Tanque/);
    expect(field().value).toBe("");
    await pick(/Canal general/);
    expect(field().value).toBe("para todos");
  });
});

describe("avisos de quién puede leer", () => {
  const direct = incoming({ to: MY_NUM });
  test("canal con la clave por defecto", async () => {
    await chat();
    expect(within(screen.getByRole("tabpanel", { name: /Mensajes/ })).getByText("Lo puede leer cualquiera que tenga una placa Meshtastic cerca.")).toBeInTheDocument();
  });
  test("canal con clave propia", async () => {
    await chat([], loadEvents({ psk: new Array(32).fill(7) }));
    expect(screen.getByText("Lo pueden leer las placas que tengan la clave de este canal.")).toBeInTheDocument();
  });
  test("directo con clave conocida", async () => {
    await chat([withKey(1002, "Tanque"), direct]);
    await pick(/Tanque/);
    expect(screen.getByText("Privado: solo lo puede leer esa placa.")).toBeInTheDocument();
  });
  test("directo sin clave: no se puede escribir", async () => {
    await chat([direct]);
    await pick(/CasaresLibre/);
    expect(screen.getByText(/Todavía no le podés escribir en privado/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Mensaje")).toBeNull();
  });
  test("placa que no recibe mensajes", async () => {
    await chat([withKey(1002, "Tanque", { isUnmessagable: true }), direct]);
    await pick(/Tanque/);
    expect(screen.getByText("Esta placa no recibe mensajes.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Mensaje")).toBeNull();
  });
  test("modo radioaficionado: los directos no van cifrados", async () => {
    await chat([withKey(MY_NUM, "Yo", { isLicensed: true }), withKey(1002, "Tanque"), direct]);
    await pick(/Tanque/);
    expect(screen.getByText(/Sin cifrar: en modo radioaficionado/)).toBeInTheDocument();
  });
  test("un directo recibido sin cifrar lo dice", async () => {
    await chat([withKey(1002, "Tanque"), direct, incoming({ id: 2, to: MY_NUM, text: "secreto", pkiEncrypted: true })]);
    await pick(/Tanque/);
    expect(log().getAllByText("sin cifrar")).toHaveLength(1);
  });
});

test("borrar la conversación pide confirmación y aclara que se borra solo en esta compu", async () => {
  await chat([incoming({})]);
  await click(screen.getByRole("button", { name: "Borrar conversación" }));
  const d = within(screen.getByRole("dialog"));
  expect(d.getByText(/solo en esta compu/)).toBeInTheDocument();
  await click(d.getByRole("button", { name: "Cancelar" }));
  expect(log().getByText("hola")).toBeInTheDocument();
  await click(screen.getByRole("button", { name: "Borrar conversación" }));
  await click(within(screen.getByRole("dialog")).getByRole("button", { name: "Sí, borrar" }));
  expect(loadMessages(MY_NUM)).toEqual([]);
});
test("muestra los otros canales activos", async () => {
  await chat([{ kind: "channel", channel: { index: 1, role: 2, settings: { name: "Clima", psk: new Uint8Array(32).fill(6) } } as any }, { kind: "channel", channel: { index: 2, role: 0 } as any }]);
  const nav = within(screen.getByRole("navigation", { name: "Conversaciones" }));
  expect(nav.getAllByRole("button")).toHaveLength(2);
  expect(nav.getByRole("button", { name: /Clima/ })).toBeInTheDocument();
});
test("las pestañas se recorren con las flechas", async () => {
  await open();
  fireEvent.keyDown(tab(/Mi placa/), { key: "ArrowRight" });
  expect(await screen.findByRole("tab", { name: /Mensajes/, selected: true })).toHaveFocus();
});

describe("detalles de uso", () => {
  test("el borrador, la pestaña y la conversación sobreviven a un reinicio de la placa", async () => {
    const b = await chat([withKey(1002, "Tanque"), incoming({ to: MY_NUM })]);
    await pick(/Tanque/);
    await write("a medias");
    await act(async () => b.unplug());
    await click(screen.getByRole("button", { name: "Volver a conectar" }));
    expect(tab(/Mensajes/)).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("heading", { name: "Tanque" })).toBeInTheDocument();
    expect(field().value).toBe("a medias");
  });
  test("una conversación nueva con borrador sigue en la lista", async () => {
    await open([withKey(1002, "Tanque")]);
    await click(tab(/Placas/));
    await click(screen.getByRole("button", { name: "Mandar mensaje a Tanque" }));
    await write("a medias");
    await pick(/Canal general/);
    await pick(/Tanque/);
    expect(field().value).toBe("a medias");
  });
  test("Mandar mensaje deja el cursor listo para escribir", async () => {
    await open([withKey(1002, "Tanque")]);
    await click(tab(/Placas/));
    await click(screen.getByRole("button", { name: "Mandar mensaje a Tanque" }));
    expect(field()).toHaveFocus();
  });
  test("los espacios del final no cuentan para el largo", async () => {
    await chat();
    await write("a".repeat(195) + " ".repeat(10));
    expect(screen.queryByText(/Es muy largo/)).toBeNull();
    expect(screen.getByRole("button", { name: "Mandar" })).toBeEnabled();
  });
  test("con la ventana oculta no marca como leído; al volver, sí", async () => {
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    const b = await chat();
    await act(async () => b.emit(incoming({})));
    expect(tab(/Mensajes/)).toHaveTextContent("1");
    hidden.mockReturnValue(false);
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(tab(/Mensajes/)).not.toHaveTextContent("1");
    hidden.mockRestore();
  });
  test("leyendo más arriba no baja solo ni marca leído, y ofrece ir a lo nuevo", async () => {
    const b = await chat([incoming({ id: 1 })]);
    const el = screen.getByRole("log");
    Object.defineProperties(el, { scrollHeight: { value: 1000, configurable: true }, clientHeight: { value: 100, configurable: true } });
    el.scrollTop = 200;
    await act(async () => { fireEvent.scroll(el); });
    await act(async () => b.emit(incoming({ id: 2, text: "nuevo" })));
    expect(el.scrollTop).toBe(200);
    expect(tab(/Mensajes/)).toHaveTextContent("1");
    await click(screen.getByRole("button", { name: "Ver mensajes nuevos" }));
    expect(el.scrollTop).toBe(1000);
    expect(tab(/Mensajes/)).not.toHaveTextContent("1");
    await act(async () => b.emit(incoming({ id: 3 })));
    expect(el.scrollTop).toBe(1000);
  });
  test("con 1000 mensajes, escuchar una placa no redibuja el chat", async () => {
    const many = Array.from({ length: 1000 }, (_, i) => incoming({ id: i + 1, text: `m${i}` }));
    const b = await chat(many);
    const spy = vi.spyOn(Date.prototype, "toDateString");
    await act(async () => b.emit({ kind: "heard", num: 1003, at: Date.now(), snr: -3, viaMqtt: false }));
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    await click(tab(/Mi placa/));
    expect(document.querySelectorAll(".globo")).toHaveLength(0);
  });
});

test("un canal reemplazado conserva sus mensajes aparte y no deja escribir", async () => {
  const channel = (name: string, k: number): BoardEvent => ({ kind: "channel", channel: { index: 1, role: 2, settings: { name, psk: new Uint8Array(32).fill(k) } } as any });
  const b = await chat([channel("Clima", 1), incoming({ channel: 1, text: "llueve" })]);
  await act(async () => b.emit(channel("Vecinos", 2)));
  await pick(/Clima/);
  expect(screen.getByRole("heading", { name: "Clima (canal que ya no está)" })).toBeInTheDocument();
  expect(log().getByText("llueve")).toBeInTheDocument();
  expect(screen.queryByLabelText("Mensaje")).toBeNull();
  await pick(/Vecinos/);
  expect(log().queryByText("llueve")).toBeNull();
  expect(field()).toBeInTheDocument();
});
