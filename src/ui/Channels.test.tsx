import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/preact";
import { officialLink, panelLink, readLink } from "../domain/channelLink";
import type { BoardEvent } from "../device/state";
import { fakeBoard, loadEvents, mockSerial, removeSerial } from "../test/fakeBoard";
import { loraConfig, primaryChannel } from "../test/fixtures";
import { App } from "./App";

beforeEach(() => { mockSerial(); localStorage.clear(); location.hash = ""; });
afterEach(() => { cleanup(); removeSerial(); delete (navigator as any).mediaDevices; delete (navigator as any).clipboard; });

const key = (n: number) => new Uint8Array(32).fill(n);
const settings = (name: string, k = 1) => ({ name, psk: key(k) }) as any;
const channel = (index: number, name: string, k = 1): BoardEvent => ({ kind: "channel", channel: { index, role: 2, settings: settings(name, k) } as any });
const click = async (el: HTMLElement) => { await act(async () => { fireEvent.click(el); }); };
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const type = (label: string | RegExp, value: string) => act(async () => { fireEvent.input(screen.getByLabelText(label), { target: { value } }); });
const card = (name: string) => within(screen.getByRole("heading", { name, level: 3 }).closest("li")!);
const dialog = () => within(screen.getByRole("dialog"));

async function connect(extra: BoardEvent[] = []) {
  const b = fakeBoard([...loadEvents(), ...extra]);
  render(<App connectFn={b.connect} />);
  await click(button(/conectar/i));
  return b;
}
async function open(extra: BoardEvent[] = []) {
  const b = await connect(extra);
  await click(screen.getByRole("tab", { name: "Canales" }));
  return b;
}
async function paste(link: string) {
  await type("Link que te pasaron", link);
  await click(button("Ver qué trae"));
}
const clipboard = () => { const writeText = vi.fn(async (_t: string) => {}); Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true }); return writeText; };

describe("lista", () => {
  test("dice quién puede leer cada canal y esconde la clave", async () => {
    await open([channel(1, "Vecinos")]);
    expect(card("Canal general").getByText(/Lo puede leer cualquiera/)).toBeInTheDocument();
    expect(card("Vecinos").getByText(/Privado/)).toBeInTheDocument();
    const b64 = btoa(String.fromCharCode(...key(1)));
    expect(document.body.innerHTML).not.toContain(b64);
    await click(card("Vecinos").getByRole("button", { name: /Mostrar clave/ }));
    expect(card("Vecinos").getByText(b64)).toBeInTheDocument();
  });
  test("borra con confirmación, y el principal no se puede", async () => {
    const b = await open([channel(1, "Vecinos")]);
    expect(card("Canal general").queryByRole("button", { name: /Borrar/ })).toBeNull();
    await click(card("Vecinos").getByRole("button", { name: /Borrar/ }));
    expect(b.device.setChannel).not.toHaveBeenCalled();
    await click(button("Sí, borrar"));
    expect(b.device.setChannel.mock.calls[0][0]).toMatchObject({ index: 1, role: 0 });
  });
});

describe("crear y editar", () => {
  test("crea un canal privado con solo el nombre y ofrece compartirlo", async () => {
    const b = await open();
    await type("Nombre del canal nuevo", "Vecinos");
    await click(button("Crear canal privado"));
    const c = b.device.setChannel.mock.calls[0][0] as any;
    expect(c).toMatchObject({ index: 1, role: 2, settings: { name: "Vecinos" } });
    expect(c.settings.psk).toHaveLength(32);
    await click(await screen.findByRole("button", { name: "Compartir Vecinos ahora" }));
    expect(dialog().getByRole("img", { name: /QR/ })).toBeInTheDocument();
  });
  test("un nombre largo se explica y no se manda", async () => {
    const b = await open();
    await type("Nombre del canal nuevo", "ñandúes azules");
    expect(screen.getByText(/Es muy largo/)).toBeInTheDocument();
    expect(button("Crear canal privado")).toBeDisabled();
    expect(b.device.setChannel).not.toHaveBeenCalled();
  });
  test("con los 8 lugares ocupados lo dice", async () => {
    await open([1, 2, 3, 4, 5, 6, 7].map((i) => channel(i, `C${i}`)));
    expect(screen.getByText(/No entran más canales/)).toBeInTheDocument();
  });
  test("una clave nueva avisa que los demás dejan de leerte y conserva el resto", async () => {
    const b = await open([channel(1, "Vecinos")]);
    await click(card("Vecinos").getByRole("button", { name: /Editar/ }));
    await click(card("Vecinos").getByRole("button", { name: "Generar clave nueva" }));
    expect(dialog().getByText(/Los demás dejan de leerte en este canal hasta que les pases el link nuevo/)).toBeInTheDocument();
    await click(button("Sí, cambiar"));
    const s = (b.device.setChannel.mock.calls[0][0] as any).settings;
    expect(s.name).toBe("Vecinos");
    expect([...s.psk]).not.toEqual([...key(1)]);
  });
  test("cambiar el nombre", async () => {
    const b = await open([channel(1, "Vecinos")]);
    await click(card("Vecinos").getByRole("button", { name: /Editar/ }));
    await act(async () => { fireEvent.input(card("Vecinos").getByLabelText("Nombre"), { target: { value: "Barrio" } }); });
    await click(card("Vecinos").getByRole("button", { name: "Guardar nombre" }));
    expect(dialog().getByText("Barrio")).toBeInTheDocument();
    await click(button("Sí, cambiar"));
    expect((b.device.setChannel.mock.calls[0][0] as any).settings).toMatchObject({ name: "Barrio", psk: key(1) });
  });
});

describe("compartir", () => {
  test("un canal solo: avisa de la clave y copia el link del panel", async () => {
    const writeText = clipboard();
    await open([channel(1, "Vecinos")]);
    await click(card("Vecinos").getByRole("button", { name: /Compartir/ }));
    expect(dialog().getByText(/Quien tenga este link puede leer y escribir en el canal/)).toBeInTheDocument();
    await click(button("Copiar link"));
    const r = readLink(writeText.mock.calls[0][0]);
    expect(writeText.mock.calls[0][0]).toContain("#red=");
    expect(r.ok && r.network.channels.map((c) => c.name)).toEqual(["Vecinos"]);
    expect(r.ok && r.network.lora).toBeUndefined();
    expect(screen.getByText("Link copiado.")).toBeInTheDocument();
  });
  test("la red completa lleva la radio y todos los canales", async () => {
    const writeText = clipboard();
    await open([channel(1, "Vecinos")]);
    await click(button("Compartir la red completa"));
    await click(button("Copiar link"));
    const r = readLink(writeText.mock.calls[0][0]);
    expect(r.ok && r.network.channels.map((c) => c.name)).toEqual(["", "Vecinos"]);
    expect(r.ok && r.network.lora).toMatchObject({ region: 1 });
  });
  test("si el navegador no deja copiar, muestra el link para copiarlo a mano", async () => {
    await open([channel(1, "Vecinos")]);
    await click(card("Vecinos").getByRole("button", { name: /Compartir/ }));
    await click(button("Copiar link"));
    expect((dialog().getByLabelText("Link") as HTMLInputElement).value).toContain("#red=");
  });
});

describe("sumarse", () => {
  test("muestra qué agrega antes de tocar la placa", async () => {
    const b = await open([channel(1, "Vecinos")]);
    await paste(officialLink({ channels: [primaryChannel().settings!, settings("Vecinos"), settings("Clima", 2)] }, true));
    const box = within(screen.getByRole("region", { name: "Red compartida" }));
    expect(box.getByText(/Clima/).closest("li")).toHaveTextContent("se agrega");
    expect(box.getByText(/Vecinos/).closest("li")).toHaveTextContent("ya lo tenés");
    expect(b.device.setChannel).not.toHaveBeenCalled();
    await click(button("Agregar 1 canal"));
    expect(b.device.setChannel).toHaveBeenCalledTimes(1);
    expect(b.device.setChannel.mock.calls[0][0]).toMatchObject({ index: 2, settings: { name: "Clima" } });
    expect(box.getByText(/Ya tenés todos/)).toBeInTheDocument();
  });
  test("un link malo se explica", async () => {
    await open();
    await paste("https://ejemplo.org/hola");
    expect(screen.getByText(/está cortado/)).toBeInTheDocument();
  });
  test("si se corta a la mitad dice cuántos quedaron y relee la placa", async () => {
    const b = await open();
    const real = b.device.setChannel.getMockImplementation()!;
    b.device.setChannel.mockImplementationOnce(real).mockRejectedValueOnce(new Error("x"));
    await paste(officialLink({ channels: [settings("A"), settings("B", 2)] }, true));
    await click(button("Agregar 2 canales"));
    expect(await screen.findByText(/Se guardó 1 de 2/)).toBeInTheDocument();
    expect(b.reload).toHaveBeenCalled();
    expect(button("Agregar 1 canal")).toBeInTheDocument();
  });
  test("el link del panel espera a que se conecte la placa y sale de la barra", async () => {
    location.hash = panelLink({ channels: [settings("Vecinos")] }, "").slice(0);
    const b = fakeBoard();
    render(<App connectFn={b.connect} />);
    expect(location.hash).toBe("");
    expect(screen.getByText(/Te compartieron una red/)).toBeInTheDocument();
    await click(button(/conectar/i));
    expect(screen.getByRole("tab", { name: "Canales" })).toHaveAttribute("aria-selected", "true");
    expect(button("Agregar 1 canal")).toBeInTheDocument();
    expect(b.device.setChannel).not.toHaveBeenCalled();
  });
  test("un link roto abierto desde afuera también avisa", async () => {
    location.hash = "#red=zzz";
    render(<App connectFn={fakeBoard().connect} />);
    expect(location.hash).toBe("");
    expect(screen.getByText(/está cortado/)).toBeInTheDocument();
  });
  test("si la red usa otra radio, ofrece cambiarla aparte y con confirmación", async () => {
    const b = await open();
    await paste(officialLink({ channels: [primaryChannel().settings!], lora: loraConfig({ region: 3 }) }, false));
    await click(button("Usar la configuración de esta red"));
    expect(b.device.setConfig).not.toHaveBeenCalled();
    expect(dialog().getByText(/Antes/)).toBeInTheDocument();
    await click(button("Sí, cambiar"));
    expect((b.device.setConfig.mock.calls[0][0] as any).payloadVariant.value.region).toBe(3);
  });
  test("con la misma radio no ofrece cambiarla", async () => {
    await open();
    await paste(officialLink({ channels: [primaryChannel().settings!], lora: loraConfig() }, false));
    expect(screen.queryByRole("button", { name: "Usar la configuración de esta red" })).toBeNull();
  });
  test("cámara negada o ausente", async () => {
    await open();
    await click(button("Escanear un QR"));
    await waitFor(() => expect(screen.getByText("No pude usar la cámara. Pegá el link.")).toBeInTheDocument());
  });
  test("la cámara se apaga al cerrar y al cambiar de pestaña", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    const stop = vi.fn();
    Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: async () => ({ getTracks: () => [{ stop }] }) }, configurable: true });
    await open();
    await click(button("Escanear un QR"));
    await click(button("Cerrar cámara"));
    expect(stop).toHaveBeenCalledTimes(1);
    await click(button("Escanear un QR"));
    await click(screen.getByRole("tab", { name: "Placas" }));
    expect(stop).toHaveBeenCalledTimes(2);
  });
});

describe("la red", () => {
  test("se puede tomar la de esta placa y volver a la original", async () => {
    const b = await open();
    await act(async () => b.emit({ kind: "config", config: { payloadVariant: { case: "lora", value: loraConfig({ region: 3 }) } } as any }));
    expect(screen.getByText(/No coincide con la red/)).toBeInTheDocument();
    await click(button("Usar la de esta placa como la de la red"));
    await click(button("Sí, cambiar"));
    expect(screen.getByText(/Configurada para la red/)).toBeInTheDocument();
    await click(button("Volver a la original"));
    await click(button("Sí, cambiar"));
    expect(screen.getByText(/No coincide con la red/)).toBeInTheDocument();
  });
});
test("otro link que aparece mientras se revisa uno no lo reemplaza", async () => {
  await open();
  await paste(officialLink({ channels: [settings("Vecinos")] }, true));
  await act(async () => { location.hash = panelLink({ channels: [settings("Ajeno", 9)] }, ""); window.dispatchEvent(new Event("hashchange")); });
  const box = within(screen.getByRole("region", { name: "Red compartida" }));
  expect(box.getByText("Vecinos")).toBeInTheDocument();
  expect(screen.queryByText("Ajeno")).toBeNull();
  expect(screen.getByText(/Se abrió otro link/)).toBeInTheDocument();
  expect(location.hash).toBe("");
});

test("una red con radio que no se puede usar lo avisa", async () => {
  await open();
  const { create, toBinary } = await import("@bufbuild/protobuf");
  const { Protobuf } = await import("@meshtastic/core");
  const S = Protobuf.AppOnly.ChannelSetSchema as any;
  const data = btoa(String.fromCharCode(...toBinary(S, create(S, { settings: [settings("Red")], loraConfig: { usePreset: false, region: 1, hopLimit: 3 } } as any)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  await paste(`https://meshtastic.org/e/#${data}`);
  expect(screen.getByText(/ajustes de radio que el panel no sabe copiar/)).toBeInTheDocument();
});
test("el foco queda en el diálogo y vuelve al botón al cerrarlo", async () => {
  await open([channel(1, "Vecinos")]);
  const share = card("Vecinos").getByRole("button", { name: /Compartir/ });
  share.focus();
  await click(share);
  expect(screen.getByRole("dialog")).toContainElement(document.activeElement as HTMLElement);
  await act(async () => { fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" }); });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(share).toHaveFocus();
});
