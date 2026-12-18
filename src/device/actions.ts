import { create } from "@bufbuild/protobuf";
import { Protobuf, type MeshDevice } from "@meshtastic/core";

// Los esquemas existen en runtime pero los tipos de @meshtastic/protobufs vienen incompletos.
const Schemas = {
  Config: (Protobuf.Config as any).ConfigSchema,
  Device: (Protobuf.Config as any).Config_DeviceConfigSchema,
  LoRa: (Protobuf.Config as any).Config_LoRaConfigSchema,
  User: (Protobuf.Mesh as any).UserSchema,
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
