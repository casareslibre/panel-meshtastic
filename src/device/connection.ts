import { MeshDevice, Types } from "@meshtastic/core";
import { requestSerialTransport } from "./serialTransport";
import type { BoardEvent } from "./state";

export interface BoardSession {
  device: MeshDevice;
  disconnect(): Promise<void>;
  /** Vuelve a pedir la configuración. false si la placa no contestó. */
  reload(): Promise<boolean>;
}

export type ConnectResult =
  | { ok: true; session: BoardSession }
  | { ok: false; reason: "cancelado" | "no-es-meshtastic" | "desconectada" | "error"; message: string };

export interface ConnectDeps {
  createTransport?: () => Promise<Types.Transport>;
  createDevice?: (t: Types.Transport) => MeshDevice;
  /** Cuánto esperar la respuesta. Medido en la E213: tras cerrar una conexión tarda ~19 s en volver a contestar. */
  timeoutMs?: number;
  /** Cada cuánto volver a pedir la configuración si todavía no contestó. */
  retryMs?: number;
}

const HEARTBEAT_MS = 60_000;
/**
 * MeshDevice sin logs. El logger de la librería depende de Buffer (no existe en el
 * navegador): un simple aviso cortaba la lectura. Además los logs incluyen datos de la placa.
 */
export function quietDevice(t: Types.Transport): MeshDevice {
  const device = new MeshDevice(t);
  const nada = () => undefined;
  device.log = { silly: nada, trace: nada, debug: nada, info: nada, warn: nada, error: nada, fatal: nada } as unknown as MeshDevice["log"];
  return device;
}

const DISCONNECT_MS = 2_000;

/** Una promesa que se cumple desde afuera. */
function signal() {
  let fire!: () => void;
  let done = false;
  const promise = new Promise<void>((r) => (fire = () => { done = true; r(); }));
  return { promise, fire, fired: () => done };
}

/** true si la promesa se cumple antes de ms. */
async function within(p: Promise<unknown>, ms: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const done = await Promise.race([p.then(() => true), new Promise<boolean>((r) => (timer = setTimeout(() => r(false), ms)))]);
  clearTimeout(timer);
  return done;
}

/** Cierra la conexión sin fallar ni colgarse, aunque la placa ya no esté. */
async function safeDisconnect(device: MeshDevice, transport: Types.Transport): Promise<void> {
  // Corta el latido y la cola de la librería; el puerto lo libera el transporte.
  device.disconnect().catch(() => {});
  await within(transport.disconnect().catch(() => {}), DISCONNECT_MS);
}

export async function connectBoard(onEvent: (ev: BoardEvent) => void, deps: ConnectDeps = {}): Promise<ConnectResult> {
  const createTransport = deps.createTransport ?? requestSerialTransport;
  const createDevice = deps.createDevice ?? quietDevice;
  const timeoutMs = deps.timeoutMs ?? 45_000;
  const retryMs = deps.retryMs ?? 4_000;

  let transport: Types.Transport;
  try {
    transport = await createTransport();
  } catch (e) {
    if (e instanceof DOMException && e.name === "NotFoundError") {
      return { ok: false, reason: "cancelado", message: "" };
    }
    return {
      ok: false,
      reason: "error",
      message: "No se pudo abrir el puerto. Si la app de Meshtastic u otro programa está usando la placa, cerralo y probá de nuevo.",
    };
  }

  const device = createDevice(transport);
  const myInfo = signal();
  const lost = signal();
  let configured = signal();

  const ev = device.events;
  ev.onDeviceStatus.subscribe((status) => {
    if (status === Types.DeviceStatusEnum.DeviceConfigured) configured.fire();
    if (status === Types.DeviceStatusEnum.DeviceDisconnected) lost.fire();
    onEvent({ kind: "status", status });
  });
  ev.onMyNodeInfo.subscribe((info) => { myInfo.fire(); onEvent({ kind: "myNodeInfo", info }); });
  ev.onConfigPacket.subscribe((config) => onEvent({ kind: "config", config }));
  ev.onNodeInfoPacket.subscribe((node) => onEvent({ kind: "nodeInfo", node }));
  ev.onChannelPacket.subscribe((channel) => onEvent({ kind: "channel", channel }));
  ev.onDeviceMetadataPacket.subscribe((m) => onEvent({ kind: "metadata", metadata: m.data }));

  /** Pide la configuración hasta que se cumpla `goal`: los primeros pedidos se pueden perder. */
  const askUntil = async (goal: Promise<void>): Promise<"ok" | "perdida" | "sin-respuesta"> => {
    const ask = () => device.configure().catch((e: unknown) => onEvent({ kind: "error", message: String(e) }));
    const retry = setInterval(ask, retryMs);
    void ask();
    let result: "ok" | "perdida" | "sin-respuesta" = "sin-respuesta";
    await within(Promise.race([goal.then(() => { result = "ok"; }), lost.promise.then(() => { result = "perdida"; })]), timeoutMs);
    clearInterval(retry);
    return result;
  };

  const fail = async (reason: "no-es-meshtastic" | "desconectada" | "error", message: string): Promise<ConnectResult> => {
    await safeDisconnect(device, transport);
    return { ok: false, reason, message };
  };
  const unplugged = () => fail("desconectada", "Se desconectó la placa mientras se estaba conectando. Revisá el cable y probá de nuevo.");

  const answer = await askUntil(myInfo.promise);
  if (answer === "perdida") return unplugged();
  if (answer === "sin-respuesta") return fail("no-es-meshtastic", "Ese puerto no parece una placa Meshtastic. Probá con el otro.");

  const loaded = await within(Promise.race([configured.promise, lost.promise]), timeoutMs);
  if (lost.fired()) return unplugged();
  if (!loaded) return fail("error", "La placa contestó pero no terminó de mandar su configuración. Desenchufala, volvé a enchufarla y probá de nuevo.");

  device.setHeartbeatInterval(HEARTBEAT_MS);
  return {
    ok: true,
    session: {
      device,
      disconnect: () => safeDisconnect(device, transport),
      reload: async () => {
        configured = signal();
        return (await askUntil(configured.promise)) === "ok";
      },
    },
  };
}
