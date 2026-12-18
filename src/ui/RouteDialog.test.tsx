import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/preact";
import { create, toBinary } from "@bufbuild/protobuf";
import { Protobuf } from "@meshtastic/core";
import { fakeBoard, loadEvents, mockSerial, removeSerial } from "../test/fakeBoard";
import { App } from "./App";

beforeEach(() => { mockSerial(); localStorage.clear(); vi.useFakeTimers(); });
afterEach(() => { cleanup(); removeSerial(); vi.useRealTimers(); });

const click = async (el: HTMLElement) => { await act(async () => { fireEvent.click(el); }); };
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const dialog = () => within(screen.getByRole("dialog"));
const S = (Protobuf.Mesh as any).RouteDiscoverySchema;

async function ask(name = "CasaresLibre") {
  const b = fakeBoard(loadEvents());
  render(<App connectFn={b.connect} />);
  await click(screen.getByRole("button", { name: /conectar/i }));
  await click(screen.getByRole("tab", { name: "Placas" }));
  await click(screen.getByRole("button", { name: `Ver por dónde llega a ${name}` }));
  return b;
}
const answer = (b: Awaited<ReturnType<typeof ask>>, route: object, p: { from?: number; requestId?: number } = {}) => act(async () => {
  b.device.handleMeshPacket({ id: 9, from: p.from ?? 1002, to: 1001, rxRssi: 0, hopStart: 0, hopLimit: 0, payloadVariant: { case: "decoded", value: { portnum: 70, payload: toBinary(S, create(S, route)), requestId: p.requestId ?? b.sentPacket().id } } } as any);
  await vi.advanceTimersByTimeAsync(10);
});

test("muestra la cadena de placas con la señal en palabras", async () => {
  const b = await ask();
  expect(b.sentPacket()).toMatchObject({ to: 1002, payloadVariant: { value: { portnum: 70, wantResponse: true } } });
  await answer(b, { route: [1003, 0xffffffff], snrTowards: [-8, -70, -128], snrBack: [-40] });
  const [there, back] = dialog().getAllByRole("list").map((l) => within(l).getAllByRole("listitem").map((i) => i.textContent));
  expect(there[0]).toMatch(/Tu placa/);
  expect(there[1]).toMatch(/Placa Tres.*Buena/);
  expect(there[2]).toMatch(/no se identificó.*Justa/);
  expect(there[3]).toMatch(/CasaresLibre.*Sin datos/);
  expect(back[1]).toMatch(/Tu placa.*Regular/);
});
test("ignora la respuesta de otra placa o de otro pedido", async () => {
  const b = await ask();
  await answer(b, { snrTowards: [4] }, { from: 1003 });
  await answer(b, { snrTowards: [4] }, { requestId: 3 });
  expect(dialog().getByText(/Preguntando/)).toBeInTheDocument();
});
test("el botón espera 30 segundos entre pedidos, también con otra placa", async () => {
  const b = await ask();
  await answer(b, { snrTowards: [4] });
  expect(dialog().getByRole("button", { name: /Preguntar de nuevo/ })).toBeDisabled();
  await click(dialog().getByRole("button", { name: "Cerrar" }));
  await click(screen.getByRole("button", { name: "Ver por dónde llega a Placa Tres" }));
  expect(b.device.sendRaw).toHaveBeenCalledTimes(1);
  expect(dialog().getByRole("button", { name: /Preguntar/ })).toBeDisabled();
  await pass(30_500); // la placa cuenta desde que lo recibe: justo a los 30 podría descartarlo
  expect(dialog().getByRole("button", { name: /Preguntar/ })).toBeDisabled();
  await pass(2_500);
  await click(dialog().getByRole("button", { name: "Preguntar" }));
  expect(b.sentPacket(1).to).toBe(1003);
});
test("sin respuesta no dice que la placa está apagada", async () => {
  await ask();
  await pass(61_000);
  expect(dialog().getByText(/No llegó respuesta/)).toBeInTheDocument();
  expect(dialog().getByText(/no quiere decir que esté apagada/)).toBeInTheDocument();
});
test("si la placa no pudo mandarlo, lo dice", async () => {
  const b = fakeBoard(loadEvents());
  b.device.sendRaw.mockRejectedValueOnce({ id: 1, error: 9 });
  render(<App connectFn={b.connect} />);
  await click(screen.getByRole("button", { name: /conectar/i }));
  await click(screen.getByRole("tab", { name: "Placas" }));
  await click(screen.getByRole("button", { name: "Ver por dónde llega a CasaresLibre" }));
  await pass(10);
  expect(dialog().getByText(/no pudo mandar el pedido/)).toBeInTheDocument();
});
