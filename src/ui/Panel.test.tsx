import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/preact";
import { Types } from "@meshtastic/core";
import { App } from "./App";
import { ConfirmDialog } from "./ConfirmDialog";
import { fakeBoard, loadEvents, mockSerial, removeSerial } from "../test/fakeBoard";

let serial: EventTarget;
beforeEach(() => { serial = mockSerial(); });
afterEach(() => { cleanup(); removeSerial(); });

async function open(b = fakeBoard()) {
  render(<App connectFn={b.connect} />);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /conectar/i })); });
  return b;
}
const click = async (el: HTMLElement) => { await act(async () => { fireEvent.click(el); }); };
const section = (name: RegExp) => within(screen.getByRole("region", { name }));
const sentConfig = (b: ReturnType<typeof fakeBoard>) => (b.device.setConfig.mock.calls[0][0] as any).payloadVariant;

describe("resumen", () => {
  test("muestra los datos de la placa en palabras simples", async () => {
    await open();
    const s = section(/tu placa/i);
    expect(s.getByText("Placa de Prueba")).toBeInTheDocument();
    expect(s.getByText(/Uso personal \(cliente\)/)).toBeInTheDocument();
    expect(s.getByText("Enchufada (4,26 V)")).toBeInTheDocument();
    expect(s.getByText("Ve 3 placas (contando esta)")).toBeInTheDocument();
    expect(s.getByText(/Configurada para la red CasaresLibre/)).toBeInTheDocument();
    expect(screen.queryByText(/flasher/)).toBeNull();
  });
  test("avisa si la región no coincide con la red", async () => {
    await open(fakeBoard(loadEvents({ region: 6 })));
    expect(screen.getByText(/No coincide con la red CasaresLibre/)).toBeInTheDocument();
  });
  test("con otra clave de canal no dice que está en la red", async () => {
    await open(fakeBoard(loadEvents({ psk: [9, 9] })));
    expect(screen.queryByText(/Configurada para la red/)).toBeNull();
    expect(screen.getByText(/No coincide con la red CasaresLibre/)).toBeInTheDocument();
  });
  test("si no llegó el canal, no afirma nada", async () => {
    await open(fakeBoard(loadEvents({ psk: null })));
    expect(screen.queryByText(/Configurada para la red/)).toBeNull();
    expect(screen.getByText(/No pudimos comprobar/)).toBeInTheDocument();
  });
  test("firmware viejo → aviso con enlace al flasher", async () => {
    await open(fakeBoard(loadEvents({ firmware: "2.6.11.60ec05e" })));
    expect(screen.getByRole("link", { name: /flasher\.meshtastic\.org/ })).toHaveAttribute("href", "https://flasher.meshtastic.org");
  });
});

describe("asistente de rol", () => {
  test("rol seguro se guarda sin diálogo", async () => {
    const b = await open(fakeBoard(loadEvents({ role: 1 })));
    const s = section(/para qué vas a usar/i);
    await click(s.getByLabelText(/La llevo conmigo/));
    await click(s.getByRole("button", { name: "Guardar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(sentConfig(b)).toMatchObject({ case: "device", value: { role: 0, nodeInfoBroadcastSecs: 10800 } });
    expect(await screen.findByText(/^Guardado/)).toBeInTheDocument();
  });
  test("router pide confirmación; cancelar no guarda, confirmar sí", async () => {
    const b = await open();
    const s = section(/para qué vas a usar/i);
    await click(s.getByLabelText(/Queda fija en un lugar alto/));
    await click(s.getByRole("button", { name: "Guardar" }));
    const d = within(screen.getByRole("dialog"));
    expect(d.getByText(/demasiados routers saturan la red/)).toBeInTheDocument();
    await click(d.getByRole("button", { name: "Cancelar" }));
    expect(b.device.setConfig).not.toHaveBeenCalled();
    await click(s.getByRole("button", { name: "Guardar" }));
    await click(within(screen.getByRole("dialog")).getByRole("button", { name: /Sí/ }));
    expect(sentConfig(b).value.role).toBe(2);
  });
  test("los roles poco comunes están en Avanzado y se ve el nombre técnico", async () => {
    await open();
    const s = section(/para qué vas a usar/i);
    const adv = s.getByText("Avanzado").closest("details")!;
    expect(adv.open).toBe(false);
    expect(within(adv).getByText("ROUTER_LATE")).toBeInTheDocument();
    expect(s.getByText("CLIENT")).toBeInTheDocument();
  });
  test("sin cambios, Guardar está deshabilitado", async () => {
    await open();
    expect(section(/para qué vas a usar/i).getByRole("button", { name: "Guardar" })).toBeDisabled();
  });
});

describe("nombres", () => {
  test("nombre corto inválido muestra el error y bloquea Guardar", async () => {
    await open();
    const s = section(/nombre/i);
    fireEvent.input(s.getByLabelText(/Nombre corto/), { target: { value: "ABCDE" } });
    expect(s.getByText(/Usá hasta 4 letras/)).toBeInTheDocument();
    expect(s.getByRole("button", { name: "Guardar" })).toBeDisabled();
  });
  test("guarda los nombres", async () => {
    const b = await open();
    const s = section(/nombre/i);
    fireEvent.input(s.getByLabelText(/Nombre corto/), { target: { value: "TST" } });
    await click(s.getByRole("button", { name: "Guardar" }));
    expect(b.device.setOwner.mock.calls[0][0]).toMatchObject({ longName: "Placa de Prueba", shortName: "TST" });
  });
});

describe("región", () => {
  test("siempre confirma mostrando antes → después y la consecuencia", async () => {
    const b = await open();
    const s = section(/región/i);
    const select = s.getByLabelText(/Región/) as HTMLSelectElement;
    expect([...select.options].some((o) => /UNSET/.test(o.text))).toBe(false);
    fireEvent.change(select, { target: { value: "6" } });
    await click(s.getByRole("button", { name: "Guardar" }));
    const d = within(screen.getByRole("dialog"));
    expect(d.getByText(/\(US\)/)).toBeInTheDocument();
    expect(d.getByText(/\(ANZ\)/)).toBeInTheDocument();
    expect(d.getByText(/deja de comunicarse con la red/)).toBeInTheDocument();
    await click(d.getByRole("button", { name: /Sí/ }));
    expect(sentConfig(b)).toMatchObject({ case: "lora", value: { region: 6, hopLimit: 3, txPower: 30 } });
  });
});

describe("reinicio y estados", () => {
  test("reiniciar pide confirmación", async () => {
    const b = await open();
    await click(screen.getByRole("button", { name: "Reiniciar placa" }));
    expect(b.device.reboot).not.toHaveBeenCalled();
    await click(within(screen.getByRole("dialog")).getByRole("button", { name: /Sí/ }));
    expect(b.device.reboot).toHaveBeenCalledWith(2);
  });
  test("mientras la placa no está lista, no se puede guardar ni reiniciar", async () => {
    const b = await open(fakeBoard(loadEvents({ role: 1 })));
    await click(screen.getByLabelText(/La llevo conmigo/));
    await act(async () => b.emit({ kind: "status", status: Types.DeviceStatusEnum.DeviceConfiguring }));
    for (const btn of screen.getAllByRole("button", { name: /Guardar|Reiniciar placa/ })) expect(btn).toBeDisabled();
  });
  test("si la placa rechaza el cambio lo dice", async () => {
    const b = fakeBoard();
    b.device.reboot.mockRejectedValue({ error: 1 });
    await open(b);
    await click(screen.getByRole("button", { name: "Reiniciar placa" }));
    await click(within(screen.getByRole("dialog")).getByRole("button", { name: /Sí/ }));
    expect(screen.getByRole("alert")).toHaveTextContent("no aceptó el cambio");
  });
  test("si se reinicia tras guardar, lo explica y se reconecta sola", async () => {
    const b = await open();
    await click(screen.getByRole("button", { name: "Reiniciar placa" }));
    await click(within(screen.getByRole("dialog")).getByRole("button", { name: /Sí/ }));
    await act(async () => b.unplug());
    expect(screen.getByText(/se está reiniciando/)).toBeInTheDocument();
    await act(async () => { serial.dispatchEvent(new Event("connect")); });
    expect(b.connect).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Placa de Prueba")).toBeInTheDocument();
  });
});

describe("guardado sin confirmar y reconexión", () => {
  const reboot = async () => {
    await click(screen.getByRole("button", { name: "Reiniciar placa" }));
    await click(within(screen.getByRole("dialog")).getByRole("button", { name: /Sí/ }));
  };
  test("si la placa no confirma el guardado, no dice Guardado", async () => {
    const b = fakeBoard(loadEvents({ role: 1 }));
    await open(b);
    b.device.commitEditSettings.mockImplementation(() => new Promise<number>(() => {}));
    vi.useFakeTimers();
    try {
      await click(screen.getByLabelText(/La llevo conmigo/));
      await click(section(/para qué vas a usar/i).getByRole("button", { name: "Guardar" }));
      await act(async () => { await vi.advanceTimersByTimeAsync(16_000); });
      expect(screen.queryByText(/^Guardado/)).toBeNull();
      expect(screen.getByRole("alert")).toHaveTextContent("no confirmó el cambio");
    } finally { vi.useRealTimers(); }
  });
  test("si no contesta al releer, lo explica", async () => {
    const b = fakeBoard();
    b.reload.mockResolvedValue(false);
    await open(b);
    await reboot();
    expect(await screen.findByRole("alert")).toHaveTextContent("dejó de contestar");
  });
  test("si el puerto se vuelve a caer durante el reinicio, sigue esperando", async () => {
    const b = await open();
    await reboot();
    await act(async () => b.unplug());
    b.connect.mockResolvedValueOnce({ ok: false, reason: "desconectada", message: "x" });
    await act(async () => { serial.dispatchEvent(new Event("connect")); });
    expect(screen.getByText(/se está reiniciando/)).toBeInTheDocument();
    await act(async () => { serial.dispatchEvent(new Event("connect")); });
    expect(screen.getByText("Placa de Prueba")).toBeInTheDocument();
  });
});

test("ConfirmDialog: Escape cancela", () => {
  const onCancel = vi.fn();
  render(<ConfirmDialog title="¿Seguro?" before="a" after="b" consequence="c" onConfirm={() => {}} onCancel={onCancel} />);
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  expect(onCancel).toHaveBeenCalled();
});
