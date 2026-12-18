// Placa falsa para probar la UI sin hardware.
import { Protobuf, Types } from "@meshtastic/core";
import type { ConnectDeps, ConnectResult } from "../device/connection";
import type { BoardEvent } from "../device/state";
import { MY_NUM, config, deviceConfig, loraConfig, nodeInfo, primaryChannel } from "./fixtures";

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
  const device = {
    configure: vi.fn(async () => 1),
    setConfig: vi.fn(async (_c: unknown) => 1),
    setOwner: vi.fn(async (_u: unknown) => 1),
    commitEditSettings: vi.fn(async () => 1),
    reboot: vi.fn(async (_s: number) => 1),
  };
  const disconnect = vi.fn(async () => {});
  const reload = vi.fn(async () => true);
  const connect = vi.fn(async (onEvent: (ev: BoardEvent) => void, _deps?: ConnectDeps): Promise<ConnectResult> => {
    emit = onEvent;
    events.forEach(onEvent);
    return { ok: true, session: { device: device as any, disconnect, reload } };
  });
  return { connect, device, disconnect, reload, emit: (ev: BoardEvent) => emit(ev), unplug: () => emit({ kind: "status", status: S.DeviceDisconnected }) };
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
