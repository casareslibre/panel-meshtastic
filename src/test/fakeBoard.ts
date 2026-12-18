// Placa falsa para probar la UI sin hardware.
import { fromBinary } from "@bufbuild/protobuf";
import { Protobuf, Types } from "@meshtastic/core";
import type { ConnectDeps, ConnectResult } from "../device/connection";
import type { BoardEvent } from "../device/state";
import { BROADCAST, readPacket } from "../device/packets";
import { MY_NUM, config, deviceConfig, loraConfig, nodeInfo, primaryChannel, textPacket } from "./fixtures";

const S = Types.DeviceStatusEnum;

export function loadEvents(o: { role?: number; region?: number; firmware?: string; psk?: number[] | null } = {}): BoardEvent[] {
  return [
    { kind: "status", status: S.DeviceConfiguring },
    { kind: "myNodeInfo", info: { myNodeNum: MY_NUM } as Protobuf.Mesh.MyNodeInfo },
    { kind: "metadata", metadata: { firmwareVersion: o.firmware ?? "2.7.26.54e0d8d", hwModel: 67 } as Protobuf.Mesh.DeviceMetadata },
    { kind: "nodeInfo", node: nodeInfo({ num: MY_NUM, longName: "Placa de Prueba", shortName: "PRU", battery: 101, voltage: 4.259, channelUtilization: 3.4 }) },
    { kind: "nodeInfo", node: nodeInfo({ num: 1002, longName: "CasaresLibre", shortName: "DOS" }) },
    { kind: "nodeInfo", node: nodeInfo({ num: 1003, longName: "Placa Tres", shortName: "TRES" }) },
    { kind: "config", config: config("device", deviceConfig({ role: o.role ?? 0 })) },
    { kind: "config", config: config("lora", loraConfig({ region: o.region ?? 1 })) },
    ...(o.psk === null ? [] : [{ kind: "channel", channel: primaryChannel(o.psk) } as BoardEvent]),
    { kind: "status", status: S.DeviceConfigured },
  ];
}

export function fakeBoard(events: BoardEvent[] = loadEvents()) {
  let emit: (ev: BoardEvent) => void = () => {};
  /** Un emisor por conexión, para simular eventos tardíos de una conexión vieja. */
  const connections: ((ev: BoardEvent) => void)[] = [];
  const subs = new Set<(p: Protobuf.Mesh.MeshPacket) => void>();
  /** Ajustes que aceptó: los cuenta al releerla. */
  const applied: BoardEvent[] = [];
  const canned = new Set<(m: any) => void>();
  let nextId = 500;
  const device = {
    events: { onCannedMessageModulePacket: { subscribe: (f: (m: any) => void) => { canned.add(f); return () => canned.delete(f); } }, onMeshPacket: { subscribe: (f: (p: Protobuf.Mesh.MeshPacket) => void) => { subs.add(f); return () => subs.delete(f); } } },
    /** Como la librería: primero devuelve el mensaje propio y después espera la confirmación. */
    sendText: vi.fn((text: string, to: number | "broadcast", _ack?: boolean, channel = 0): Promise<number> => {
      const p = textPacket({ id: ++nextId, from: MY_NUM, to: to === "broadcast" ? BROADCAST : to, channel, text, rxTime: Math.floor(Date.now() / 1000) });
      subs.forEach((f) => f(p));
      readPacket(p).filter((e) => e.kind === "message").forEach((e) => emit(e));
      return new Promise(() => {});
    }),
    myNodeInfo: { myNodeNum: MY_NUM },
    generateRandId: () => ++nextId,
    handleMeshPacket: (p: Protobuf.Mesh.MeshPacket) => { subs.forEach((f) => f(p)); readPacket(p).filter((e) => e.kind === "message").forEach((e) => emit(e)); },
    /** Los directos se arman a mano y salen por acá. */
    sendRaw: vi.fn((_bytes: Uint8Array, _id?: number): Promise<number> => new Promise(() => {})),
    sendPacket: vi.fn(async (...a: unknown[]) => {
      const v = a[1] === 6 ? (fromBinary((Protobuf.Admin as any).AdminMessageSchema, a[0] as Uint8Array) as any).payloadVariant : undefined;
      if (v?.case === "setConfig") applied.push({ kind: "config", config: v.value });
      if (v?.case === "setModuleConfig") applied.push({ kind: "moduleConfig", config: v.value });
      return 1;
    }),
    configure: vi.fn(async () => 1),
    setConfig: vi.fn(async (_c: unknown) => 1),
    /** La placa real lo cuenta al releer la configuración. */
    setChannel: vi.fn(async (channel: Protobuf.Channel.Channel) => { emit({ kind: "channel", channel }); return 1; }),
    setFixedPosition: vi.fn(async (_lat: number, _lon: number) => 1),
    removeFixedPosition: vi.fn(async () => 1),
    setOwner: vi.fn(async (_u: unknown) => 1),
    commitEditSettings: vi.fn(async () => 1),
    reboot: vi.fn(async (_s: number) => 1),
  };
  const disconnect = vi.fn(async () => {});
  /** Como la real: al terminar de releer avisa que está lista. */
  const reload = vi.fn(async () => { applied.splice(0).forEach((e) => emit(e)); emit({ kind: "status", status: S.DeviceConfigured }); return true; });
  const connect = vi.fn(async (onEvent: (ev: BoardEvent) => void, _deps?: ConnectDeps): Promise<ConnectResult> => {
    emit = onEvent;
    connections.push(onEvent);
    events.forEach(onEvent);
    return { ok: true, session: { device: device as any, disconnect, reload } };
  });
  const sentPacket = (i = 0): any => (fromBinary((Protobuf.Mesh as any).ToRadioSchema, device.sendRaw.mock.calls[i][0]) as any).payloadVariant.value;
  /** Órdenes de administración que salieron por sendPacket. */
  const orders = (): { case: string; value: any }[] => device.sendPacket.mock.calls.filter((c) => c[1] === 6).map((c) => (fromBinary((Protobuf.Admin as any).AdminMessageSchema, c[0] as Uint8Array) as any).payloadVariant);
  const answerQuick = (data: string, from = MY_NUM) => canned.forEach((f) => f({ from, data }));
  /** Lo que va a contar en la próxima conexión. */
  const next = (list: BoardEvent[]) => { events = list; };
  return { next, orders, answerQuick, connect, device, disconnect, reload, connections, sentPacket, emit: (ev: BoardEvent) => emit(ev), unplug: () => emit({ kind: "status", status: S.DeviceDisconnected }) };
}

/** Simula la presencia de Web Serial en el navegador. */
export function mockSerial() {
  const target = new EventTarget();
  Object.defineProperty(navigator, "serial", { value: target, configurable: true });
  return target;
}
export function removeSerial() {
  delete (navigator as any).serial;
}
