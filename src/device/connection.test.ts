import { fromBinary } from "@bufbuild/protobuf";
import { Protobuf, Types } from "@meshtastic/core";
import type { MeshDevice } from "@meshtastic/core";
import { connectBoard, quietDevice } from "./connection";
import type { BoardEvent } from "./state";
import { textPacket } from "../test/fixtures";

/** MeshDevice falso con despachadores de eventos reales en miniatura. */
function fakeDevice() {
  const mk = () => { const subs: ((v: any) => void)[] = []; return { subscribe: (f: (v: any) => void) => subs.push(f), dispatch: (v: any) => subs.forEach((f) => f(v)) }; };
  const events = {
    onDeviceStatus: mk(), onMyNodeInfo: mk(), onConfigPacket: mk(), onNodeInfoPacket: mk(),
    onChannelPacket: mk(), onDeviceMetadataPacket: mk(), onModuleConfigPacket: mk(),
    onMeshPacket: mk(), onUserPacket: mk(), onPositionPacket: mk(), onTelemetryPacket: mk(),
  };
  const dev = {
    events,
    configure: vi.fn(async () => 1),
    setHeartbeatInterval: vi.fn(),
    disconnect: vi.fn(async () => {}),
  };
  return dev;
}
/** La placa contesta y termina de mandar su configuración. */
function answer(dev: ReturnType<typeof fakeDevice>) {
  dev.events.onMyNodeInfo.dispatch({ myNodeNum: 42 });
  dev.events.onDeviceStatus.dispatch(Types.DeviceStatusEnum.DeviceConfigured);
}
const transport = { toDevice: new WritableStream(), fromDevice: new ReadableStream(), disconnect: async () => {} } as Types.Transport;

test("si el usuario cierra el selector de puerto → cancelado", async () => {
  const r = await connectBoard(() => {}, { createTransport: () => Promise.reject(new DOMException("No port selected", "NotFoundError")) });
  expect(r).toMatchObject({ ok: false, reason: "cancelado" });
});

test("si el puerto no contesta como Meshtastic → no-es-meshtastic y desconecta", async () => {
  const dev = fakeDevice();
  const r = await connectBoard(() => {}, { createTransport: async () => transport, createDevice: () => dev as unknown as MeshDevice, timeoutMs: 50 });
  expect(r).toMatchObject({ ok: false, reason: "no-es-meshtastic" });
  if (!r.ok) expect(r.message).toBe("Ese puerto no parece una placa Meshtastic. Probá con el otro.");
  expect(dev.disconnect).toHaveBeenCalled();
});

test("otro error al abrir el puerto → error con mensaje", async () => {
  const r = await connectBoard(() => {}, { createTransport: () => Promise.reject(new DOMException("Failed to open serial port.", "NetworkError")) });
  expect(r).toMatchObject({ ok: false, reason: "error" });
});

test("conexión exitosa: traduce eventos, configura y arranca el latido", async () => {
  const dev = fakeDevice();
  const got: BoardEvent[] = [];
  dev.configure.mockImplementation(async () => {
    dev.events.onDeviceStatus.dispatch(Types.DeviceStatusEnum.DeviceConfiguring);
    dev.events.onMyNodeInfo.dispatch({ myNodeNum: 42 });
    dev.events.onDeviceMetadataPacket.dispatch({ id: 1, data: { firmwareVersion: "2.7.26" } });
    dev.events.onChannelPacket.dispatch({ index: 0, role: Protobuf.Channel.Channel_Role.PRIMARY });
    dev.events.onDeviceStatus.dispatch(Types.DeviceStatusEnum.DeviceConfigured);
    return 1;
  });
  const r = await connectBoard((e) => got.push(e), { createTransport: async () => transport, createDevice: () => dev as unknown as MeshDevice, timeoutMs: 1000 });
  expect(r.ok).toBe(true);
  expect(got.map((e) => e.kind)).toEqual(["status", "myNodeInfo", "metadata", "channel", "status"]);
  expect(got[2]).toMatchObject({ kind: "metadata", metadata: { firmwareVersion: "2.7.26" } });
  expect(dev.setHeartbeatInterval).toHaveBeenCalled();
  if (r.ok) { await r.session.disconnect(); expect(dev.disconnect).toHaveBeenCalled(); }
});

test("si la placa se estaba reiniciando, vuelve a pedir la configuración hasta que conteste", async () => {
  const dev = fakeDevice();
  let n = 0;
  dev.configure.mockImplementation(async () => { if (++n === 3) answer(dev); return 1; });
  const r = await connectBoard(() => {}, { createTransport: async () => transport, createDevice: () => dev as unknown as MeshDevice, timeoutMs: 1000, retryMs: 20 });
  expect(r.ok).toBe(true);
  expect(n).toBe(3);
  await new Promise((res) => setTimeout(res, 60));
  expect(n).toBe(3); // deja de insistir una vez conectada
});

test("al desconectar una placa ya desenchufada, igual libera el puerto", async () => {
  const dev = fakeDevice();
  dev.configure.mockImplementation(async () => { answer(dev); return 1; });
  dev.disconnect.mockRejectedValue(new Error("stream roto"));
  const closed = vi.fn(async () => {});
  const r = await connectBoard(() => {}, { createTransport: async () => ({ ...transport, disconnect: closed }), createDevice: () => dev as unknown as MeshDevice, timeoutMs: 1000 });
  if (!r.ok) throw new Error("debía conectar");
  await expect(r.session.disconnect()).resolves.toBeUndefined();
  expect(closed).toHaveBeenCalled();
});

test("si empieza a contestar pero no termina, lo explica y libera el puerto", async () => {
  const dev = fakeDevice();
  dev.configure.mockImplementation(async () => { dev.events.onMyNodeInfo.dispatch({ myNodeNum: 42 }); return 1; });
  const r = await connectBoard(() => {}, { createTransport: async () => transport, createDevice: () => dev as unknown as MeshDevice, timeoutMs: 40 });
  expect(r).toMatchObject({ ok: false, reason: "error" });
  if (!r.ok) expect(r.message).toContain("no terminó de mandar su configuración");
  expect(dev.disconnect).toHaveBeenCalled();
});

test("los logs de la librería no fallan en el navegador, donde Buffer no existe", () => {
  const d = quietDevice({ toDevice: new WritableStream(), fromDevice: new ReadableStream(), disconnect: async () => {} } as Types.Transport);
  vi.stubGlobal("Buffer", undefined);
  try {
    expect(() => d.log.warn("config desconocida", { a: 1 })).not.toThrow();
  } finally {
    vi.unstubAllGlobals();
  }
});

test("por defecto espera más de los ~20 s que la placa real tarda en volver a contestar", async () => {
  vi.useFakeTimers();
  try {
    const dev = fakeDevice();
    setTimeout(() => answer(dev), 30_000);
    const p = connectBoard(() => {}, { createTransport: async () => transport, createDevice: () => dev as unknown as MeshDevice });
    await vi.advanceTimersByTimeAsync(31_000);
    expect((await p).ok).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

test("traduce mensajes, nombres, posiciones y telemetría; lo propio no cuenta como escuchado", async () => {
  const dev = fakeDevice();
  dev.configure.mockImplementation(async () => { answer(dev); return 1; });
  const got: BoardEvent[] = [];
  await connectBoard((e) => got.push(e), { createTransport: async () => transport, createDevice: () => dev as unknown as MeshDevice, timeoutMs: 1000 });
  got.length = 0;
  dev.events.onMeshPacket.dispatch(textPacket({ text: "hola" }));
  dev.events.onMeshPacket.dispatch(textPacket({ from: 42, text: "yo" }));
  dev.events.onUserPacket.dispatch({ from: 1002, data: { longName: "A" } });
  dev.events.onPositionPacket.dispatch({ from: 1002, data: { latitudeI: 1 } });
  dev.events.onTelemetryPacket.dispatch({ from: 1002, data: { variant: { case: "deviceMetrics", value: { batteryLevel: 9 } } } });
  dev.events.onTelemetryPacket.dispatch({ from: 1002, data: { variant: { case: "environmentMetrics", value: {} } } });
  expect(got.map((e) => e.kind)).toEqual(["heard", "message", "message", "user", "position", "telemetry"]);
});

test("al desconectar le avisa a la placa, para que guarde los mensajes que lleguen después", async () => {
  const dev = fakeDevice();
  dev.configure.mockImplementation(async () => { answer(dev); return 1; });
  const order: string[] = [];
  const written: Uint8Array[] = [];
  const t = { ...transport, toDevice: new WritableStream<Uint8Array>({ write(b) { written.push(b); order.push("aviso"); } }), disconnect: async () => { order.push("cierre"); } };
  const r = await connectBoard(() => {}, { createTransport: async () => t, createDevice: () => dev as unknown as MeshDevice, timeoutMs: 1000 });
  if (!r.ok) throw new Error("debía conectar");
  await r.session.disconnect();
  expect(order).toEqual(["aviso", "cierre"]);
  expect((fromBinary((Protobuf.Mesh as any).ToRadioSchema, written[0]) as any).payloadVariant).toEqual({ case: "disconnect", value: true });
});

describe("ajustes de otra placa", () => {
  async function board() {
    const dev = fakeDevice();
    const got: BoardEvent[] = [];
    dev.configure = vi.fn(async () => { answer(dev); return 1; });
    const r = await connectBoard((e) => got.push(e), { createTransport: async () => transport, createDevice: () => dev as unknown as MeshDevice });
    if (!r.ok) throw new Error(r.message);
    got.length = 0;
    /** Como la librería: avisa el paquete y enseguida, en el mismo paso, lo que traía. */
    const from = (num: number) => {
      dev.events.onMeshPacket.dispatch({ ...textPacket({ from: num }), payloadVariant: { case: "encrypted", value: new Uint8Array() } });
      dev.events.onConfigPacket.dispatch({ payloadVariant: { case: "lora", value: { region: 3 } } });
      dev.events.onModuleConfigPacket.dispatch({ payloadVariant: { case: "mqtt", value: { enabled: true } } });
      dev.events.onChannelPacket.dispatch({ index: 0 });
      dev.events.onDeviceMetadataPacket.dispatch({ data: { firmwareVersion: "1" } });
      return got.filter((e) => e.kind !== "heard").map((e) => e.kind);
    };
    return { dev, got, from };
  }
  test("no pisan los propios", async () => {
    expect((await board()).from(1002)).toEqual([]);
  });
  test("los de la propia placa sí entran", async () => {
    expect((await board()).from(42)).toEqual(["config", "moduleConfig", "channel", "metadata"]);
  });
  test("lo que llega suelto después también", async () => {
    const b = await board();
    b.from(1002);
    await Promise.resolve();
    b.dev.events.onConfigPacket.dispatch({ payloadVariant: { case: "lora", value: { region: 1 } } });
    expect(b.got.filter((e) => e.kind === "config")).toHaveLength(1);
  });
});
