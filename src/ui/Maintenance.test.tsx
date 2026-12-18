import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/preact";
import type { BoardEvent } from "../device/state";
import { fakeBoard, loadEvents, mockSerial, removeSerial } from "../test/fakeBoard";
import { App } from "./App";

beforeEach(() => { mockSerial(); localStorage.clear(); });
afterEach(() => { cleanup(); removeSerial(); });

const click = async (el: HTMLElement) => { await act(async () => { fireEvent.click(el); }); };
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const dialog = () => within(screen.getByRole("dialog"));
const security = (value = {}): BoardEvent => ({ kind: "config", config: { payloadVariant: { case: "security", value: { serialEnabled: true, adminKey: [new Uint8Array(32).fill(5)], publicKey: new Uint8Array(32).fill(8), privateKey: new Uint8Array(32).fill(77), ...value } } } as any });

async function open(events = loadEvents(), section = "Mantenimiento") {
  const b = fakeBoard([...events.slice(0, -1), security(), events.at(-1)!]);
  render(<App connectFn={b.connect} />);
  await click(button(/conectar/i));
  await click(screen.getByRole("tab", { name: "Ajustes" }));
  await click(button(new RegExp(`^${section}`)));
  return b;
}
const orders = (b: Awaited<ReturnType<typeof open>>) => b.orders().filter((o) => o.case !== "setTimeOnly");

test("apagar aclara cómo prenderla, y cuando se va no dice que se está reiniciando", async () => {
  const b = await open();
  await click(button("Apagar la placa"));
  expect(dialog().getByText(/Para volver a prenderla hay que tocar/)).toBeInTheDocument();
  expect(orders(b)).toEqual([]);
  await click(dialog().getByRole("button", { name: "Sí, apagar" }));
  expect(orders(b)).toMatchObject([{ case: "shutdownSeconds", value: 2 }]);
  await waitFor(() => expect(screen.getByText(/La placa se apagó/)).toBeInTheDocument());
  await act(async () => b.unplug());
  expect(screen.queryByText(/reiniciando/)).toBeNull();
});
test("olvidar placas conserva las favoritas", async () => {
  const b = await open();
  await click(button("Olvidar las placas"));
  expect(dialog().getByText(/favoritas/)).toBeInTheDocument();
  await click(dialog().getByRole("button", { name: "Sí, olvidarlas" }));
  expect(orders(b)).toMatchObject([{ case: "nodedbReset", value: 1 }]);
});
test("restaurar ajustes aclara que se pierden los canales", async () => {
  const b = await open();
  await click(button("Restaurar los ajustes"));
  expect(dialog().getByText(/se pierden.*canales/i)).toBeInTheDocument();
  await click(dialog().getByRole("button", { name: "Sí, restaurar" }));
  expect(orders(b)).toMatchObject([{ case: "factoryResetConfig" }]);
});
test("borrar todo pide escribir BORRAR", async () => {
  const b = await open();
  await click(button("Borrar todo"));
  const yes = dialog().getByRole("button", { name: "Sí, borrar todo" });
  expect(yes).toBeDisabled();
  await act(async () => { fireEvent.input(dialog().getByLabelText(/BORRAR/), { target: { value: "borrar " } }); });
  expect(yes).toBeEnabled();
  await click(yes);
  expect(orders(b)).toMatchObject([{ case: "removeBackupPreferences", value: 0 }, { case: "factoryResetDevice" }]);
});
/** La placa se reinicia y vuelve con esta configuración. */
async function comeBack(b: Awaited<ReturnType<typeof open>>, extra: BoardEvent[]) {
  await act(async () => b.unplug());
  b.next([...loadEvents().slice(0, -1), ...extra, loadEvents().at(-1)!]);
  await act(async () => { const e = new Event("connect"); Object.defineProperty(e, "target", { value: {} }); (navigator as any).serial.dispatchEvent(e); });
}
test("no dice que borró hasta ver la placa vacía", async () => {
  const b = await open();
  await click(button("Restaurar los ajustes"));
  await click(dialog().getByRole("button", { name: "Sí, restaurar" }));
  await act(async () => b.emit(loadEvents().at(-1)!));
  expect(screen.queryByText(/de fábrica y/)).toBeNull();
  await comeBack(b, []);
  await waitFor(() => expect(screen.getByText(/La placa sigue con sus ajustes/)).toBeInTheDocument());
});
test("cuando vuelve vacía, lo confirma", async () => {
  const b = await open();
  await click(button("Restaurar los ajustes"));
  await click(dialog().getByRole("button", { name: "Sí, restaurar" }));
  await comeBack(b, loadEvents({ region: 0 }).filter((e) => e.kind === "config"));
  await waitFor(() => expect(screen.getByText(/ajustes de fábrica\./)).toBeInTheDocument());
});

describe("claves nuevas", () => {
  test("aclara que se pierde el manejo a distancia de otras placas, y deja que la placa genere el par", async () => {
    const b = await open(undefined, "Seguridad");
    await click(button("Generar claves nuevas"));
    expect(dialog().getByText(/a distancia/)).toBeInTheDocument();
    expect(dialog().getByText(/borren tu placa de su lista/)).toBeInTheDocument();
    await click(dialog().getByRole("button", { name: "Sí, generar" }));
    const sent = orders(b)[0].value.payloadVariant.value;
    // La placa no las usa hasta volver a arrancar.
    await waitFor(() => expect(b.device.reboot).toHaveBeenCalled());
    expect(screen.queryByText(/tiene claves nuevas/)).toBeNull();
    await comeBack(b, [security({ publicKey: new Uint8Array(32).fill(9) })]);
    await waitFor(() => expect(screen.getByText(/tiene claves nuevas/)).toBeInTheDocument());
    expect([sent.privateKey.length, sent.publicKey.length, sent.adminKey.length, sent.serialEnabled]).toEqual([0, 0, 1, true]);
  });
  test("si vuelve con las de antes o sin claves, lo dice", async () => {
    const b = await open(undefined, "Seguridad");
    await click(button("Generar claves nuevas"));
    await click(dialog().getByRole("button", { name: "Sí, generar" }));
    await waitFor(() => expect(b.device.reboot).toHaveBeenCalled());
    await comeBack(b, [security()]);
    await waitFor(() => expect(screen.getByText(/no cambió sus claves/)).toBeInTheDocument());
  });
  test("si no se pudo reiniciar, avisa que hay que hacerlo a mano", async () => {
    const b = await open(undefined, "Seguridad");
    b.device.reboot.mockRejectedValueOnce({ id: 1, error: 3 });
    await click(button("Generar claves nuevas"));
    await click(dialog().getByRole("button", { name: "Sí, generar" }));
    await waitFor(() => expect(screen.getByText(/desenchufala y volvé a enchufarla/)).toBeInTheDocument());
  });
  test("sin región elegida no se ofrece: la placa se quedaría sin claves", async () => {
    await open(loadEvents({ region: 0 }), "Seguridad");
    expect(button("Generar claves nuevas")).toBeDisabled();
  });
});
