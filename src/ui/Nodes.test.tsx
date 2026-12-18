import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/preact";
import { App } from "./App";
import type { BoardEvent } from "../device/state";
import { fakeBoard, loadEvents, mockSerial, removeSerial } from "../test/fakeBoard";
import { MY_NUM } from "../test/fixtures";

beforeEach(() => { mockSerial(); localStorage.clear(); });
afterEach(() => { cleanup(); removeSerial(); vi.useRealTimers(); });

const click = async (el: HTMLElement) => { await act(async () => { fireEvent.click(el); }); };
const node = (num: number, longName: string, p = {}, user = {}): BoardEvent => ({ kind: "nodeInfo", node: { num, user: { longName, shortName: `C${num}`, publicKey: new Uint8Array(32), ...user }, snr: 0, ...p } as any });
const ago = (min: number) => Math.floor(Date.now() / 1000) - min * 60;
async function open(extra: BoardEvent[] = [], events = loadEvents()) {
  const b = fakeBoard([...events, ...extra]);
  render(<App connectFn={b.connect} />);
  await click(screen.getByRole("button", { name: /conectar/i }));
  await click(screen.getByRole("tab", { name: "Placas" }));
  return b;
}
const items = () => screen.getAllByRole("listitem");
const item = (name: string) => within(items().find((i) => within(i).queryByText(name))!);

test("lista las otras placas, favoritas primero, sin la propia", async () => {
  await open([node(1002, "Tanque", { lastHeard: ago(5) }), node(1003, "Club", { lastHeard: ago(90), isFavorite: true })]);
  expect(items().map((i) => within(i).getByRole("heading").textContent)).toEqual(["Club", "Tanque"]);
});
test("muestra señal, saltos, batería y última vez", async () => {
  await open([node(1002, "Tanque", { lastHeard: ago(5), snr: -9.5, hopsAway: 0, deviceMetrics: { batteryLevel: 80, voltage: 4 } })]);
  const t = item("Tanque");
  expect(t.getByText("Hace 5 min")).toBeInTheDocument();
  expect(t.getByText("Regular")).toBeInTheDocument();
  expect(t.getByText("SNR -9,5 dB")).toBeInTheDocument();
  expect(t.getByText("Directo")).toBeInTheDocument();
  expect(t.getByText("80 %")).toBeInTheDocument();
});
test("una señal en 0 es que la placa no la midió", async () => {
  await open([node(1002, "Tanque", { snr: 0 })]);
  expect(item("Tanque").queryByText("Buena")).toBeNull();
});
test("busca por nombre o nombre corto sin distinguir acentos ni mayúsculas", async () => {
  await open([node(1002, "Estación Ñandú"), node(1003, "Club")]);
  const search = screen.getByLabelText("Buscar placa");
  fireEvent.input(search, { target: { value: "ESTACION" } });
  expect(items()).toHaveLength(1);
  fireEvent.input(search, { target: { value: "c1003" } });
  expect(item("Club").getByText("Club")).toBeInTheDocument();
  fireEvent.input(search, { target: { value: "zzz" } });
  expect(screen.getByText("Ninguna placa coincide con la búsqueda.")).toBeInTheDocument();
});
test("con ubicación propia muestra distancias; sin ella lo dice una sola vez", async () => {
  const b = await open([node(1002, "Tanque", { position: { latitudeI: -356200000, longitudeI: -613600000 } })]);
  expect(screen.getAllByText(/no tiene ubicación/)).toHaveLength(1);
  expect(screen.queryByText("Sin ubicación")).toBeNull();
  await act(async () => b.emit({ kind: "position", num: MY_NUM, position: { latitudeI: -356200000, longitudeI: -613500000 } as any }));
  expect(screen.queryByText(/no tiene ubicación/)).toBeNull();
  expect(item("Tanque").getByText("900 m")).toBeInTheDocument();
});
test("Mandar mensaje abre esa conversación", async () => {
  await open([node(1002, "Tanque")]);
  await click(item("Tanque").getByRole("button", { name: "Mandar mensaje a Tanque" }));
  expect(screen.getByRole("tab", { name: /Mensajes/ })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("heading", { name: "Tanque" })).toBeInTheDocument();
});
test("una placa que no recibe mensajes no tiene el botón", async () => {
  await open([node(1002, "Tanque", {}, { isUnmessagable: true })]);
  expect(item("Tanque").queryByRole("button", { name: /Mandar mensaje/ })).toBeNull();
});
test("la estrella marca la favorita y avisa su estado", async () => {
  const b = await open([node(1002, "Tanque")]);
  const star = () => item("Tanque").getByRole("button", { name: "Favorita: Tanque" });
  expect(star()).toHaveAttribute("aria-pressed", "false");
  await click(star());
  expect(star()).toHaveAttribute("aria-pressed", "true");
  expect(b.device.sendPacket).toHaveBeenCalled();
});
test("sin otras placas explica qué hacer", async () => {
  await open([], loadEvents().filter((e) => e.kind !== "nodeInfo" || e.node.num === MY_NUM));
  expect(screen.getByText(/Todavía no escuchó a ninguna otra placa/)).toBeInTheDocument();
});
test("el tiempo se actualiza solo", async () => {
  vi.useFakeTimers();
  await open([node(1002, "Tanque", { lastHeard: ago(5) })]);
  await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
  expect(item("Tanque").getByText("Hace 6 min")).toBeInTheDocument();
});
