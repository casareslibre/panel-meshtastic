import { create, toBinary } from "@bufbuild/protobuf";
import { Protobuf, type MeshDevice } from "@meshtastic/core";

// Los esquemas existen en runtime pero los tipos de @meshtastic/protobufs vienen incompletos.
const Schemas = {
  Config: (Protobuf.Config as any).ConfigSchema,
  Device: (Protobuf.Config as any).Config_DeviceConfigSchema,
  LoRa: (Protobuf.Config as any).Config_LoRaConfigSchema,
  User: (Protobuf.Mesh as any).UserSchema,
  Packet: (Protobuf.Mesh as any).MeshPacketSchema,
  Data: (Protobuf.Mesh as any).DataSchema,
  ToRadio: (Protobuf.Mesh as any).ToRadioSchema,
  Admin: (Protobuf.Admin as any).AdminMessageSchema,
};

/** Config completa con el rol cambiado (copia la actual, no la modifica). */
export function roleConfig(current: Protobuf.Config.Config_DeviceConfig, role: Protobuf.Config.Config_DeviceConfig_Role): Protobuf.Config.Config {
  const value = create(Schemas.Device, { ...current, role });
  return create(Schemas.Config, { payloadVariant: { case: "device", value } }) as Protobuf.Config.Config;
}

/** Config de radio con la región cambiada (copia la actual, no la modifica). */
export function regionConfig(current: Protobuf.Config.Config_LoRaConfig, region: Protobuf.Config.Config_LoRaConfig_RegionCode): Protobuf.Config.Config {
  const value = create(Schemas.LoRa, { ...current, region });
  return create(Schemas.Config, { payloadVariant: { case: "lora", value } }) as Protobuf.Config.Config;
}

/** Nombres nuevos, conservando los otros datos del dueño que la placa aplica del mismo mensaje. */
export function ownerMessage(current: Protobuf.Mesh.User | undefined, longName: string, shortName: string): Protobuf.Mesh.User {
  return create(Schemas.User, { longName, shortName, isLicensed: current?.isLicensed, isUnmessagable: current?.isUnmessagable }) as Protobuf.Mesh.User;
}

const COMMIT_WAIT_MS = 15_000;

export type SaveResult = "confirmado" | "sin-confirmar";

/** Pide guardar los cambios. Si la placa los rechaza, propaga el error. */
async function commit(device: MeshDevice, waitMs: number): Promise<SaveResult> {
  const ack = device.commitEditSettings().then(() => "confirmado" as const);
  ack.catch(() => {});
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([ack, new Promise<SaveResult>((r) => (timer = setTimeout(() => r("sin-confirmar"), waitMs)))]);
  } finally {
    clearTimeout(timer);
  }
}

async function apply(device: MeshDevice, change: () => Promise<unknown>, waitMs: number): Promise<SaveResult> {
  try {
    await change();
  } catch (e) {
    // Cierra la edición que pudo quedar abierta: si no, los próximos cambios no se guardarían.
    await commit(device, waitMs).catch(() => {});
    throw e;
  }
  return commit(device, waitMs);
}

export function saveRole(device: MeshDevice, current: Protobuf.Config.Config_DeviceConfig, role: Protobuf.Config.Config_DeviceConfig_Role, waitMs = COMMIT_WAIT_MS): Promise<SaveResult> {
  return apply(device, () => device.setConfig(roleConfig(current, role)), waitMs);
}

export function saveRegion(device: MeshDevice, current: Protobuf.Config.Config_LoRaConfig, region: Protobuf.Config.Config_LoRaConfig_RegionCode, waitMs = COMMIT_WAIT_MS): Promise<SaveResult> {
  return apply(device, () => device.setConfig(regionConfig(current, region)), waitMs);
}

export function saveNames(device: MeshDevice, current: Protobuf.Mesh.User | undefined, longName: string, shortName: string, waitMs = COMMIT_WAIT_MS): Promise<SaveResult> {
  return apply(device, () => device.setOwner(ownerMessage(current, longName, shortName)), waitMs);
}

export async function rebootBoard(device: MeshDevice): Promise<SaveResult> {
  await device.reboot(2);
  return "confirmado";
}

/**
 * Manda un mensaje. El propio mensaje llega enseguida por onMeshPacket, y su confirmación más tarde por el mismo camino.
 * Con `publicKey`, la placa lo cifra para ese destinatario o lo rechaza: nunca lo manda con la clave del canal.
 * `onFail` avisa si la placa lo rechazó, no contestó o se cortó el puerto (en ese caso, sin código de error).
 */
export function sendMessage(device: MeshDevice, text: string, to: number | "broadcast", channel: number, onFail: (id: number, error?: number) => void, publicKey?: Uint8Array): void {
  let id: number | undefined;
  // La librería emite el mensaje propio antes de escribirlo en el puerto: de ahí sale el id.
  const stop = device.events.onMeshPacket.subscribe((p) => { id ??= p.id; });
  const sent = publicKey && to !== "broadcast" ? sendEncrypted(device, text, to, channel, publicKey) : device.sendText(text, to, true, channel);
  stop();
  sent.catch((e: { error?: unknown } | undefined) => {
    if (id !== undefined) onFail(id, typeof e?.error === "number" ? e.error : undefined);
  });
}

/** Como sendText, pero exigiendo el cifrado: la librería no permite pedirlo. */
async function sendEncrypted(device: MeshDevice, text: string, to: number, channel: number, publicKey: Uint8Array): Promise<number> {
  const { myNodeInfo, generateRandId } = device as unknown as { myNodeInfo: { myNodeNum: number }; generateRandId(): number };
  const id = generateRandId.call(device);
  const value = create(Schemas.Data, { portnum: Protobuf.Portnums.PortNum.TEXT_MESSAGE_APP, payload: new TextEncoder().encode(text) });
  const packet: any = create(Schemas.Packet, { id, from: myNodeInfo.myNodeNum, to, channel, wantAck: true, pkiEncrypted: true, publicKey, payloadVariant: { case: "decoded", value } });
  const bytes = toBinary(Schemas.ToRadio, create(Schemas.ToRadio, { payloadVariant: { case: "packet", value: packet } }));
  device.handleMeshPacket({ ...packet, rxTime: Math.floor(Date.now() / 1000) });
  return device.sendRaw(bytes, id);
}

/** Orden a la propia placa que la librería no trae como método. */
async function admin(device: MeshDevice, kase: string, value: number): Promise<void> {
  const bytes = toBinary(Schemas.Admin, create(Schemas.Admin, { payloadVariant: { case: kase, value } }));
  await device.sendPacket(bytes, Protobuf.Portnums.PortNum.ADMIN_APP, "self");
}

export function setFavorite(device: MeshDevice, num: number, favorite: boolean): Promise<void> {
  return admin(device, favorite ? "setFavoriteNode" : "removeFavoriteNode", num);
}

/** Pone la placa en hora con la de la compu, para que los mensajes tengan fecha. */
export function setBoardTime(device: MeshDevice, nowMs = Date.now()): Promise<void> {
  return admin(device, "setTimeOnly", Math.floor(nowMs / 1000));
}
