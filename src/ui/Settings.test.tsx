import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/preact";
import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import { Protobuf } from "@meshtastic/core";
import type { BoardEvent } from "../device/state";
import { sectionMessage } from "../device/actions";
import { SECTIONS } from "../domain/settings";
import { fakeBoard, loadEvents, mockSerial, removeSerial } from "../test/fakeBoard";
import { MY_NUM } from "../test/fixtures";
import { App } from "./App";

beforeEach(() => { mockSerial(); localStorage.clear(); });
afterEach(() => { cleanup(); removeSerial(); });

const click = async (el: HTMLElement) => { await act(async () => { fireEvent.click(el); }); };
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const choose = (label: RegExp, value: number) => act(async () => { fireEvent.change(screen.getByLabelText(label), { target: { value: String(value) } }); });
const type = (label: RegExp | string, value: string) => act(async () => { fireEvent.input(screen.getByLabelText(label), { target: { value } }); });
const dialog = () => within(screen.getByRole("dialog"));
const conf = (id: string, value: object): BoardEvent => ({ kind: "config", config: { payloadVariant: { case: id, value } } as any });
const mod = (id: string, value: object): BoardEvent => ({ kind: "moduleConfig", config: { payloadVariant: { case: id, value } } as any });
const BASE = [conf("bluetooth", { enabled: true, mode: 0, fixedPin: 123456 }), conf("display", { screenOnSecs: 60, flipScreen: false }), conf("network", { wifiEnabled: false, wifiSsid: "Casa", wifiPsk: "secreta-123" }), conf("security", { serialEnabled: true, adminKey: [] }), mod("cannedMessage", {}), mod("mqtt", { encryptionEnabled: true })];

const admins = [new Uint8Array(32).fill(5)];
const saved = (b: ReturnType<typeof fakeBoard>) => b.orders().filter((o) => /^set(Config|ModuleConfig|Canned)/.test(o.case));

async function open(section: string, extra: BoardEvent[] = []) {
  const b = fakeBoard([...loadEvents().slice(0, -1), ...BASE, ...extra, loadEvents().at(-1)!]);
  render(<App connectFn={b.connect} />);
  await click(button(/conectar/i));
  await click(screen.getByRole("tab", { name: "Ajustes" }));
  if (section) await click(button(new RegExp(`^${section}`)));
  return b;
}

test("conserva los campos que la librería todavía no conoce", () => {
  const S = (Protobuf.Config as any).Config_DisplayConfigSchema;
  const current = fromBinary(S, new Uint8Array([8, 60, 0xf8, 1, 7]));
  const C = (Protobuf.Config as any).ConfigSchema;
  const sent: any = fromBinary(C, toBinary(C, sectionMessage(SECTIONS[0], current, { screenOnSecs: 30 })));
  expect(sent.payloadVariant.value.screenOnSecs).toBe(30);
  expect(sent.payloadVariant.value.$unknown).toHaveLength(1);
  expect(create(C, {} as any)).toBeDefined();
});

test("guarda en un solo mensaje, con lo editado y el resto como estaba", async () => {
  const b = await open("Pantalla");
  expect(button("Guardar")).toBeDisabled();
  await choose(/^Apagar la pantalla/, 300);
  await click(button("Guardar"));
  expect(b.orders().filter((o) => o.case !== "setTimeOnly")).toMatchObject([{ case: "setConfig", value: { payloadVariant: { case: "display", value: { screenOnSecs: 300, flipScreen: false } } } }]);
  expect(b.device.commitEditSettings).not.toHaveBeenCalled();
  expect(await screen.findByText(/Guardado: Pantalla/)).toBeInTheDocument();
});
test("si la placa cambió otra cosa mientras editabas, no la pisa", async () => {
  const b = await open("Pantalla");
  await choose(/^Apagar la pantalla/, 300);
  await act(async () => b.emit(conf("display", { screenOnSecs: 60, flipScreen: true })));
  await click(button("Guardar"));
  expect(b.orders().at(-1)!.value.payloadVariant.value).toMatchObject({ screenOnSecs: 300, flipScreen: true });
});
test("avisa si la placa dejó otro valor", async () => {
  const b = await open("Equipo");
  b.reload.mockImplementation(async () => { b.emit(conf("device", { nodeInfoBroadcastSecs: 7200 })); b.emit(loadEvents().at(-1)!); return true; });
  await choose(/^Presentarse a la red/, 3600);
  await click(button("Guardar"));
  await waitFor(() => expect(screen.getByText(/La placa ajustó lo que pediste: «Presentarse a la red cada» quedó en 2 horas/)).toBeInTheDocument());
  expect(screen.getByLabelText(/^Presentarse a la red/)).toHaveValue("7200");
});
test("lo sin guardar no se pierde al cambiar de pestaña ni de sección", async () => {
  await open("Pantalla");
  await choose(/^Apagar la pantalla/, 300);
  await click(screen.getByRole("tab", { name: "Mapa" }));
  await click(screen.getByRole("tab", { name: "Ajustes" }));
  expect(screen.getByLabelText(/^Apagar la pantalla/)).toHaveValue("300");
  await click(button(/Todos los ajustes/));
  expect(button(/^Pantalla/)).toHaveTextContent("Sin guardar");
});
test("una contraseña no se ve hasta tocar Mostrar, ni en la confirmación", async () => {
  await open("WiFi");
  const psk = screen.getByLabelText(/^Contraseña/);
  expect(psk).toHaveAttribute("type", "password");
  await click(button("Mostrar contraseña"));
  expect(psk).toHaveAttribute("type", "text");
  await type(/^Contraseña/, "otra-clave-456");
  await click(screen.getByLabelText(/^WiFi prendido/));
  await click(button("Guardar"));
  expect(screen.getByRole("dialog").textContent).not.toMatch(/secreta|otra-clave/);
  expect(dialog().getByText(/Se apaga el Bluetooth/)).toBeInTheDocument();
});
test("lo peligroso no se manda hasta confirmar", async () => {
  const b = await open("Seguridad");
  await click(screen.getByLabelText(/^Permitir el manejo por USB/));
  await click(button("Guardar"));
  expect(dialog().getByText(/no va a poder volver a entrar/)).toBeInTheDocument();
  expect(b.orders().some((o) => o.case === "setConfig")).toBe(false);
  await click(dialog().getByRole("button", { name: "Cancelar" }));
  expect(b.orders().some((o) => o.case === "setConfig")).toBe(false);
});
test("no se puede dejar solo a administradores que no existen, y la clave privada no aparece", async () => {
  await open("Seguridad", [conf("security", { serialEnabled: true, adminKey: [], privateKey: new Uint8Array(32).fill(77) })]);
  await click(screen.getByLabelText(/^Solo la manejan/));
  expect(screen.getByText(/nadie podría manejarla/)).toBeInTheDocument();
  expect(button("Guardar")).toBeDisabled();
  expect(document.body.innerHTML).not.toMatch(/privateKey|TU1NTU1N|4d4d4d|77,77/i);
});
test("una función que la placa no trae no se puede abrir", async () => {
  await open("", [{ kind: "metadata", metadata: { firmwareVersion: "2.7.26", hwModel: 67, excludedModules: 128 } as any }]);
  expect(button(/^Voz/)).toBeDisabled();
  expect(button(/^Voz/)).toHaveTextContent("Tu placa no trae esta función");
});
test("si la placa rechaza el cambio, lo editado queda", async () => {
  const b = await open("Pantalla");
  await choose(/^Apagar la pantalla/, 300);
  b.device.sendPacket.mockRejectedValueOnce({ id: 1, error: 32 });
  await click(button("Guardar"));
  expect(screen.getByLabelText(/^Apagar la pantalla/)).toHaveValue("300");
  expect(screen.queryByText(/Guardado/)).toBeNull();
});

describe("mensajes rápidos", () => {
  test("se piden a la placa y se guardan unidos", async () => {
    const b = await open("Mensajes rápidos");
    await act(async () => b.answerQuick("De otra", 1002));
    expect(screen.queryByLabelText(/uno por renglón/)).toBeNull();
    await act(async () => b.answerQuick("Hola|Voy"));
    expect(await screen.findByLabelText(/uno por renglón/)).toHaveValue("Hola\nVoy");
    await type(/uno por renglón/, "Hola\n\nLlegué ");
    await click(button("Guardar mensajes"));
    expect(b.orders().at(-1)).toMatchObject({ case: "setCannedMessageModuleMessages", value: "Hola|Llegué" });
  });
  test("límites", async () => {
    const b = await open("Mensajes rápidos");
    await act(async () => b.answerQuick("Hola"));
    await screen.findByLabelText(/uno por renglón/);
    for (const [text, why] of [["a|b", /signo \|/], ["ñ".repeat(101), /No entran/], ["", /al menos uno/]] as const) {
      await type(/uno por renglón/, text);
      expect(screen.getByText(why)).toBeInTheDocument();
      expect(button("Guardar mensajes")).toBeDisabled();
    }
  });
});

describe("cuando algo sale mal", () => {
  const TIMEOUT = { id: 1, error: 3 };
  test("si la placa no confirma, lo editado queda y no dice que guardó", async () => {
    const b = await open("Pantalla");
    await choose(/^Apagar la pantalla/, 300);
    b.device.sendPacket.mockRejectedValueOnce(TIMEOUT);
    await click(button("Guardar"));
    await waitFor(() => expect(screen.getByText(/no confirmó/)).toBeInTheDocument());
    expect(screen.getByLabelText(/^Apagar la pantalla/)).toHaveValue("300");
    expect(button("Guardar")).toBeEnabled();
  });
  test("si el cambio no quedó, lo dice y conserva lo editado", async () => {
    const b = await open("Pantalla");
    b.reload.mockImplementation(async () => { b.emit(loadEvents().at(-1)!); return true; });
    await choose(/^Apagar la pantalla/, 300);
    await click(button("Guardar"));
    await waitFor(() => expect(screen.getByText(/no quedó guardado/)).toBeInTheDocument());
    expect(screen.queryByText(/Guardado:/)).toBeNull();
    expect(screen.getByLabelText(/^Apagar la pantalla/)).toHaveValue("300");
  });
  test("se corta el cable al guardar: al volver no dice que la placa lo ajustó ni pierde lo nuevo", async () => {
    const b = await open("Pantalla");
    let fail: (e: unknown) => void = () => {};
    b.device.sendPacket.mockImplementationOnce(() => new Promise((_, r) => { fail = r; }));
    await choose(/^Apagar la pantalla/, 300);
    await click(button("Guardar"));
    await act(async () => b.unplug());
    await click(button(/conectar/i));
    expect(screen.getByText(/no quedó guardado/)).toBeInTheDocument();
    await choose(/^Apagar la pantalla/, 600);
    await act(async () => fail(TIMEOUT));
    expect(screen.getByLabelText(/^Apagar la pantalla/)).toHaveValue("600");
  });
  test("después de guardar bien no queda nada sin guardar", async () => {
    const b = await open("Pantalla");
    b.reload.mockImplementation(async () => { b.emit(conf("display", { screenOnSecs: 300, flipScreen: false })); b.emit(loadEvents().at(-1)!); return true; });
    await choose(/^Apagar la pantalla/, 300);
    await click(button("Guardar"));
    expect(await screen.findByText(/Guardado: Pantalla/)).toBeInTheDocument();
    // Si después otro la cambia, se ve lo que tiene la placa y no lo viejo.
    await act(async () => b.emit(conf("display", { screenOnSecs: 60 })));
    expect(screen.getByLabelText(/^Apagar la pantalla/)).toHaveValue("60");
  });
  test("una corrección que la placa hace recién al arrancar también se avisa", async () => {
    const b = await open("Equipo");
    b.reload.mockImplementation(async () => { b.emit(conf("device", { nodeInfoBroadcastSecs: 3600 })); b.emit(loadEvents().at(-1)!); return true; });
    await choose(/^Presentarse a la red/, 3600);
    await click(button("Guardar"));
    await screen.findByText(/Guardado: Equipo/);
    await act(async () => b.unplug());
    await act(async () => { const e = new Event("connect"); Object.defineProperty(e, "target", { value: {} }); (navigator as any).serial.dispatchEvent(e); });
    await waitFor(() => expect(screen.getByText(/sigue en 3 horas/)).toBeInTheDocument());
  });
});

describe("una placa que solo obedece a sus administradores", () => {
  test("avisa y no deja cambiar nada: la placa confirmaría sin hacerlo", async () => {
    const b = await open("", [conf("security", { serialEnabled: true, isManaged: true, adminKey: admins })]);
    expect(screen.getByText(/solo obedece a sus administradores/)).toBeInTheDocument();
    await click(button(/^Mantenimiento/));
    expect(button("Borrar todo")).toBeDisabled();
    await click(screen.getByRole("tab", { name: "Mi placa" }));
    expect(button("Reiniciar placa")).toBeDisabled();
    expect(saved(b)).toEqual([]);
  });
});

describe("cerrar el USB", () => {
  const off = async () => { await click(screen.getByLabelText(/^Permitir el manejo por USB/)); };
  test.each([["sin Bluetooth", conf("bluetooth", { enabled: false })], ["con WiFi, que apaga el Bluetooth", conf("network", { wifiEnabled: true, wifiSsid: "Casa" })]])("no se puede %s", async (_n, ev) => {
    await open("Seguridad", [ev]);
    await off();
    expect(screen.getByText(/no habría forma de volver a entrar/)).toBeInTheDocument();
    expect(button("Guardar")).toBeDisabled();
  });
  test("al terminar se despide, sin pedir que la vuelvas a conectar", async () => {
    const b = await open("Seguridad");
    await off();
    await click(button("Guardar"));
    expect(dialog().getByText(/Antes.*probá que tu celular/)).toBeInTheDocument();
    await click(dialog().getByRole("button", { name: "Sí, guardar" }));
    await waitFor(() => expect(screen.getByText(/ya no se maneja por USB/)).toBeInTheDocument());
    expect(b.disconnect).toHaveBeenCalled();
    expect(b.reload).not.toHaveBeenCalled();
  });
});
test("los mensajes rápidos sin guardar no se pierden al cambiar de pestaña, ni se dan por guardados sin confirmación", async () => {
  const b = await open("Mensajes rápidos");
  await act(async () => b.answerQuick("Hola"));
  await screen.findByLabelText(/uno por renglón/);
  await type(/uno por renglón/, "Chau");
  await click(screen.getByRole("tab", { name: "Mapa" }));
  await click(screen.getByRole("tab", { name: "Ajustes" }));
  await act(async () => b.answerQuick("Hola"));
  expect(await screen.findByLabelText(/uno por renglón/)).toHaveValue("Chau");
  b.device.sendPacket.mockRejectedValueOnce({ id: 1, error: 3 });
  await click(button("Guardar mensajes"));
  await waitFor(() => expect(button("Guardar mensajes")).toBeEnabled());
});
test("al abrir una sección y al volver, el cursor queda en el título", async () => {
  await open("Pantalla");
  expect(screen.getByRole("heading", { name: "Pantalla" })).toHaveFocus();
  await click(button(/Todos los ajustes/));
  expect(screen.getByRole("heading", { name: "Ajustes" })).toHaveFocus();
});
test("informar el estado: se puede prender aunque la librería no conozca ese campo", async () => {
  const b = await open("Estado y sensores", [mod("telemetry", { deviceUpdateInterval: 2147483647 })]);
  expect(screen.getByLabelText(/^Informar el estado cada/)).toHaveDisplayValue("Nunca");
  const on = screen.getByLabelText(/^Compartir el estado/);
  expect(on).not.toBeChecked();
  await click(on);
  await click(button("Guardar"));
  expect(saved(b)[0].value.payloadVariant.value.$unknown).toMatchObject([{ no: 14, wireType: 0 }]);
});
test("los datos de prueba son de la placa propia", () => expect(MY_NUM).toBe(1001));
