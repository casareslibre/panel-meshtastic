import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/preact";
import type { BoardEvent } from "../device/state";
import { fakeBoard, loadEvents, mockSerial, removeSerial } from "../test/fakeBoard";
import { MY_NUM } from "../test/fixtures";
import { App } from "./App";

beforeEach(() => { mockSerial(); localStorage.clear(); });
afterEach(() => { cleanup(); removeSerial(); });

const click = async (el: HTMLElement) => { await act(async () => { fireEvent.click(el); }); };
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const input = (label: string, value: string) => act(async () => { fireEvent.input(screen.getByLabelText(label), { target: { value } }); });
const at = (num: number, longName: string, position: object | undefined = { latitudeI: -356200000, longitudeI: -613600000 }): BoardEvent => ({ kind: "nodeInfo", node: { num, user: { longName, shortName: "X", publicKey: new Uint8Array(32).fill(1) }, position } as any });
const dialog = () => within(screen.getByRole("dialog"));

async function open(extra: BoardEvent[] = []) {
  const b = fakeBoard([...loadEvents(), ...extra]);
  render(<App connectFn={b.connect} />);
  await click(button(/conectar/i));
  expect(document.querySelector(".leaflet-container")).toBeNull();
  await click(screen.getByRole("tab", { name: "Mapa" }));
  await waitFor(() => expect(document.querySelector(".leaflet-container")).not.toBeNull());
  return b;
}
async function mark() { await input("Latitud", "-35,62"); await input("Longitud", "-61.36"); }

test("el mapa se carga recién al abrirlo y muestra la atribución", async () => {
  await open([at(1002, "Tanque")]);
  expect(screen.getByRole("link", { name: /OpenStreetMap/ })).toBeInTheDocument();
});
test("lista las placas del mapa y lleva a su conversación", async () => {
  await open([at(1002, "Tanque")]);
  const list = within(screen.getByRole("list", { name: "Placas en el mapa" }));
  expect(list.getByText("Tanque")).toBeInTheDocument();
  await click(list.getByRole("button", { name: "Mandar mensaje a Tanque" }));
  expect(screen.getByRole("heading", { name: "Tanque" })).toBeInTheDocument();
});
test("un nombre con HTML se ve como texto", async () => {
  const evil = '<img src=x onerror="alert(1)">';
  await open([at(1002, evil)]);
  await waitFor(() => expect(document.querySelector(".leaflet-tooltip")).toHaveTextContent(evil));
  expect(document.querySelector(".leaflet-container img[src=x]")).toBeNull();
});
test("sin ubicaciones explica cómo aparecen", async () => {
  await open();
  expect(screen.getByText(/Todavía ninguna placa compartió su ubicación/)).toBeInTheDocument();
});

describe("mi ubicación", () => {
  test("no manda nada hasta confirmar, y por defecto es aproximada", async () => {
    const b = await open();
    await mark();
    expect(screen.getByRole("radio", { name: /Aproximada/ })).toBeChecked();
    await click(button("Guardar ubicación"));
    expect(dialog().getByText(/canal general/i)).toHaveTextContent(/cualquiera/);
    expect(dialog().getByText(/canal general/i)).toHaveTextContent("-35.62, -61.36");
    expect(b.device.setFixedPosition).not.toHaveBeenCalled();
    await click(button("Sí, guardar"));
    expect(b.device.setFixedPosition).toHaveBeenCalledWith(-35.62, -61.36);
    expect((b.device.setChannel.mock.calls.at(-1)![0] as any).settings.moduleSettings.positionPrecision).toBe(13);
  });
  test("sin compartir", async () => {
    const b = await open();
    await mark();
    await click(screen.getByRole("radio", { name: /No compartirla/ }));
    await click(button("Guardar ubicación"));
    expect(dialog().getByText(/No se manda/)).toBeInTheDocument();
    await click(button("Sí, guardar"));
    expect(b.device.setFixedPosition).toHaveBeenCalled();
    for (const [c] of b.device.setChannel.mock.calls) expect((c as any).settings.moduleSettings.positionPrecision).toBe(0);
  });
  test("con la placa ya ubicada se puede dejar de compartir sin volver a marcarla", async () => {
    const loud: BoardEvent = { kind: "channel", channel: { index: 0, role: 1, settings: { name: "", psk: new Uint8Array([1]), moduleSettings: { positionPrecision: 32 } } } as any };
    const b = await open([at(MY_NUM, "Yo"), loud]);
    expect(button("Guardar ubicación")).toBeDisabled();
    await click(screen.getByRole("radio", { name: /No compartirla/ }));
    await click(button("Guardar ubicación"));
    await click(button("Sí, guardar"));
    expect((b.device.setChannel.mock.calls[0][0] as any).settings.moduleSettings.positionPrecision).toBe(0);
    expect(b.device.setFixedPosition).not.toHaveBeenCalled();
  });
  test("exacta avisa que no conviene para una casa", async () => {
    await open();
    expect(screen.getByText(/Conviene solo para nodos fijos, no para tu casa/)).toBeInTheDocument();
  });
  test.each([["", ""], ["95", "10"], ["-35.6", "abc"], ["0", "0"]])("coordenadas inválidas (%s, %s)", async (lat, lon) => {
    await open();
    await input("Latitud", lat);
    await input("Longitud", lon);
    expect(button("Guardar ubicación")).toBeDisabled();
  });
  test("tocar el mapa llena las coordenadas sin mandar nada", async () => {
    const b = await open();
    await act(async () => { fireEvent.click(document.querySelector(".leaflet-container")!, { clientX: 0, clientY: 0 }); });
    await waitFor(() => expect((screen.getByLabelText("Latitud") as HTMLInputElement).value).toMatch(/^-35\.\d+/));
    expect(b.device.setFixedPosition).not.toHaveBeenCalled();
  });
  test("quitar aclara que las demás pueden seguir mostrándola", async () => {
    const b = await open([at(MY_NUM, "Yo")]);
    await click(button("Quitar ubicación"));
    expect(dialog().getByText(/pueden seguir mostrando/)).toBeInTheDocument();
    await click(button("Sí, quitar"));
    await waitFor(() => expect(b.device.removeFixedPosition).toHaveBeenCalled());
  });
});
