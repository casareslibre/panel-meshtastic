import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import { Protobuf, type MeshDevice } from "@meshtastic/core";
import type { SharedNetwork } from "../domain/channelLink";
import { cleanSettings } from "../domain/channels";
import type { RouteDiscovery } from "../domain/route";
import type { Section } from "../domain/settings";

// Los esquemas existen en runtime pero los tipos de @meshtastic/protobufs vienen incompletos.
const Schemas = {
  Config: (Protobuf.Config as any).ConfigSchema,
  Device: (Protobuf.Config as any).Config_DeviceConfigSchema,
  LoRa: (Protobuf.Config as any).Config_LoRaConfigSchema,
  User: (Protobuf.Mesh as any).UserSchema,
  Packet: (Protobuf.Mesh as any).MeshPacketSchema,
  Data: (Protobuf.Mesh as any).DataSchema,
  ToRadio: (Protobuf.Mesh as any).ToRadioSchema,
  Route: (Protobuf.Mesh as any).RouteDiscoverySchema,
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

/** Error con un texto para mostrar tal cual. */
export class SaveError extends Error {}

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
async function admin(device: MeshDevice, kase: string, value: unknown): Promise<void> {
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

const channel = (index: number, role: Protobuf.Channel.Channel_Role, settings?: Protobuf.Channel.ChannelSettings) =>
  create((Protobuf.Channel as any).ChannelSchema, { index, role, settings } as any) as Protobuf.Channel.Channel;
const Role = Protobuf.Channel.Channel_Role;

/** Guarda canales de a uno. Sin commit: no hace falta y reiniciaría la placa. Corta en el primer error. */
export async function saveChannels(device: MeshDevice, list: Protobuf.Channel.Channel[]): Promise<SaveResult> {
  for (const [i, c] of list.entries()) {
    try {
      await device.setChannel(channel(c.index, c.role, c.settings));
    } catch (e) {
      if (i === 0) throw e;
      throw new SaveError(`Se guardó ${i} de ${list.length}. Probá de nuevo: lo que ya está no se duplica.`);
    }
  }
  return "confirmado";
}

export async function removeChannel(device: MeshDevice, index: number): Promise<SaveResult> {
  if (index === 0) throw new Error("El canal principal no se borra");
  return saveChannels(device, [channel(index, Role.DISABLED)]);
}

const precisionOf = (c: Protobuf.Channel.Channel) => c.settings?.moduleSettings?.positionPrecision ?? 0;
const withPrecision = (c: Protobuf.Channel.Channel, positionPrecision: number) => {
  const moduleSettings = create((Protobuf.Channel as any).ModuleSettingsSchema, { ...c.settings!.moduleSettings, positionPrecision });
  return channel(c.index, c.role, { ...c.settings, moduleSettings } as Protobuf.Channel.ChannelSettings);
};
const inUse = (channels: Protobuf.Channel.Channel[]) => channels.filter((c) => c.role !== Role.DISABLED && c.settings);

/** Pasa la placa a otra red: radio y canal principal. Conserva la potencia y el resto, y deja de compartir la ubicación. */
export async function saveNetwork(device: MeshDevice, current: Protobuf.Config.Config_LoRaConfig, channels: Protobuf.Channel.Channel[], net: SharedNetwork, waitMs = COMMIT_WAIT_MS): Promise<SaveResult> {
  const { lora, channels: [primary] } = net;
  if (!lora || !primary) throw new Error("La red no trae datos de radio");
  const config = (fields: object) => create(Schemas.Config, { payloadVariant: { case: "lora", value: create(Schemas.LoRa, { ...current, ...fields }) } }) as Protobuf.Config.Config;
  const before = inUse(channels).find((c) => c.role === Role.PRIMARY);
  const loud = inUse(channels).filter((c) => c.role !== Role.PRIMARY && precisionOf(c));
  try {
    await device.setConfig(config({ usePreset: true, region: lora.region, modemPreset: lora.modemPreset, hopLimit: lora.hopLimit, channelNum: lora.channelNum, overrideFrequency: 0 }));
    await device.setChannel(channel(0, Role.PRIMARY, cleanSettings(primary.name, primary.psk)));
    for (const c of loud) await device.setChannel(withPrecision(c, 0));
  } catch {
    // Guardar la mitad la dejaría fuera de las dos redes.
    try {
      await device.setConfig(config({}));
      if (before) await device.setChannel(channel(0, Role.PRIMARY, before.settings));
    } catch {
      throw new SaveError("No se pudo cambiar de red y el cambio quedó a medias, sin guardar. Reiniciala para que vuelva a como estaba.");
    }
    await commit(device, waitMs).catch(() => {});
    throw new SaveError("No se pudo cambiar de red. Tu placa sigue en la red de antes. Si se reinicia, es normal.");
  }
  return commit(device, waitMs);
}

/** Cierra una edición que quedó abierta: mientras siga así, la placa confirma los cambios pero no los guarda. */
export const closeEdit = (device: MeshDevice, waitMs = COMMIT_WAIT_MS) => commit(device, waitMs);

/** Precisión con la que se comparte: 0 no se comparte, 32 exacta. */
export type Sharing = 0 | 13 | 15 | 32;

/** Cuánto se comparte en cada canal: lo elegido en el principal y nada en los demás. Los demás van primero. */
function sharingPlan(channels: Protobuf.Channel.Channel[], sharing: Sharing) {
  const target = (c: Protobuf.Channel.Channel) => (c.role === Role.PRIMARY ? sharing : 0);
  const changed = inUse(channels).filter((c) => precisionOf(c) !== target(c)).sort((a, b) => b.role - a.role);
  return { less: changed.filter((c) => target(c) < precisionOf(c)), more: changed.filter((c) => target(c) > precisionOf(c)), target };
}

const apart = async (device: MeshDevice, list: Protobuf.Channel.Channel[], target: (c: Protobuf.Channel.Channel) => number) => {
  for (const c of list) await device.setChannel(withPrecision(c, target(c)));
};

/** Baja la precisión donde haga falta. Si falla, no se puede prometer que la ubicación dejó de compartirse. */
async function lower(device: MeshDevice, list: Protobuf.Channel.Channel[], target: (c: Protobuf.Channel.Channel) => number) {
  try {
    await apart(device, list, target);
  } catch {
    throw new SaveError("No se pudo guardar: tu placa puede seguir compartiendo la ubicación como antes. Probá de nuevo.");
  }
}

async function position(change: () => Promise<unknown>): Promise<SaveResult> {
  try {
    await change();
    return "confirmado";
  } catch (e) {
    if (e instanceof SaveError) throw e;
    throw new SaveError("No se pudo guardar todo. Tu ubicación no se comparte con más precisión de la que elegiste. Probá de nuevo.");
  }
}

/**
 * Fija dónde está la placa, que la transmite en el momento. Si se va a compartir menos, primero baja la precisión;
 * si se va a compartir más, primero cambia el lugar: así la ubicación anterior nunca sale más precisa.
 */
export function savePosition(device: MeshDevice, channels: Protobuf.Channel.Channel[], lat: number, lon: number, sharing: Sharing): Promise<SaveResult> {
  const { less, more, target } = sharingPlan(channels, sharing);
  return position(async () => {
    await lower(device, less, target);
    await device.setFixedPosition(lat, lon);
    if (!more.length) return;
    await apart(device, more, target);
    await device.setFixedPosition(lat, lon); // para que salga ya con la precisión nueva
  });
}

/** Cambia cuánto se comparte, sin tocar la ubicación guardada. */
export function saveSharing(device: MeshDevice, channels: Protobuf.Channel.Channel[], sharing: Sharing): Promise<SaveResult> {
  const { less, more, target } = sharingPlan(channels, sharing);
  return position(async () => {
    await lower(device, less, target);
    await apart(device, more, target);
  });
}

/** Deja de compartir y borra la ubicación: si la placa tiene GPS, podría volver a tener una. */
export function clearPosition(device: MeshDevice, channels: Protobuf.Channel.Channel[]): Promise<SaveResult> {
  return position(async () => {
    await saveSharing(device, channels, 0);
    await device.removeFixedPosition();
  });
}

const schemaOf = (s: Section) => (s.kind === "config" ? Schemas.Config : (Protobuf.ModuleConfig as any).ModuleConfigSchema);

/** La sección completa con los cambios puestos. Conserva también los campos que la librería todavía no conoce. */
export function sectionMessage(section: Section, current: any, changes: Record<string, unknown>): any {
  const field = schemaOf(section).fields.find((f: any) => f.localName === section.id);
  const value: any = create(field.message, { ...current, ...changes });
  for (const { name, unknownNo: no } of section.fields) {
    if (!no || !(name in changes)) continue;
    value.$unknown = [...(value.$unknown ?? []).filter((u: any) => u.no !== no), { no, wireType: 0, data: new Uint8Array([changes[name] ? 1 : 0]) }];
  }
  return create(schemaOf(section), { payloadVariant: { case: section.id, value } } as any);
}

const isTimeout = (e: any) => e?.error === Protobuf.Mesh.Routing_Error.TIMEOUT;

async function confirmed(order: Promise<void>): Promise<SaveResult> {
  try {
    await order;
    return "confirmado";
  } catch (e) {
    if (isTimeout(e)) return "sin-confirmar";
    throw e;
  }
}

/**
 * Guarda una sección en un solo mensaje, sin abrir una edición: así no puede quedar a medias. Según el ajuste,
 * la placa se reinicia. No usa setConfig de la librería porque abre una edición sola.
 */
export function saveSection(device: MeshDevice, section: Section, current: any, changes: Record<string, unknown>): Promise<SaveResult> {
  return confirmed(admin(device, section.kind === "config" ? "setConfig" : "setModuleConfig", sectionMessage(section, current, changes)));
}

/** Lo que entra en la placa, contando los separadores. */
export const QUICK_BYTES = 200;
const QUICK_WAIT_MS = 45_000;

export function readQuickMessages(device: MeshDevice, waitMs = QUICK_WAIT_MS): Promise<string[]> {
  const me = (device as unknown as { myNodeInfo: { myNodeNum: number } }).myNodeInfo.myNodeNum;
  return new Promise((resolve, reject) => {
    const end = (f: () => void) => { clearTimeout(timer); stop(); f(); };
    const timer = setTimeout(() => end(() => reject(new SaveError("La placa no contestó."))), waitMs);
    const stop = device.events.onCannedMessageModulePacket.subscribe((m) => {
      if (m.from === me) end(() => resolve(m.data.split("|").filter(Boolean)));
    });
    admin(device, "getCannedMessageModuleMessagesRequest", true).catch((e) => { if (!isTimeout(e)) end(() => reject(e)); });
  });
}

export function saveQuickMessages(device: MeshDevice, list: string[]): Promise<SaveResult> {
  return confirmed(admin(device, "setCannedMessageModuleMessages", list.join("|")));
}

export type Upkeep = "apagar" | "olvidar-placas" | "restaurar-ajustes" | "borrar-todo";
const UPKEEP: Record<Upkeep, [kase: string, value: number]> = {
  apagar: ["shutdownSeconds", 2],
  "olvidar-placas": ["nodedbReset", 1], // 1: conserva las favoritas
  "restaurar-ajustes": ["factoryResetConfig", 1],
  "borrar-todo": ["factoryResetDevice", 1],
};

export async function upkeep(device: MeshDevice, what: Upkeep): Promise<SaveResult> {
  // La copia de seguridad que otra app pudo dejar en la placa tiene las claves y las contraseñas, y no se borra sola.
  if (what === "borrar-todo") await admin(device, "removeBackupPreferences", 0);
  return confirmed(admin(device, ...UPKEEP[what]));
}

/** Con las claves vacías, la placa genera un par al arrancar. No se reinicia sola, y hasta entonces queda sin claves. */
export async function newKeys(device: MeshDevice, security: Section, current: any): Promise<SaveResult> {
  const result = await saveSection(device, security, current, { privateKey: new Uint8Array(), publicKey: new Uint8Array() });
  try {
    await device.reboot(2);
  } catch {
    throw new SaveError("La placa va a generar las claves cuando arranque, pero no se pudo reiniciar sola: desenchufala y volvé a enchufarla. Hasta entonces no puede cifrar mensajes directos.");
  }
  return result;
}

const ROUTE_WAIT_MS = 60_000;

/** Pregunta por dónde pasan los mensajes hasta una placa. Devuelve nada si no contestó. La placa acepta un pedido cada 30 segundos. */
export function requestRoute(device: MeshDevice, dest: number, channel: number, waitMs = ROUTE_WAIT_MS): Promise<RouteDiscovery | undefined> {
  const { myNodeInfo, generateRandId } = device as unknown as { myNodeInfo: { myNodeNum: number }; generateRandId(): number };
  const id = generateRandId.call(device);
  const portnum = Protobuf.Portnums.PortNum.TRACEROUTE_APP;
  const value = create(Schemas.Data, { portnum, wantResponse: true, payload: toBinary(Schemas.Route, create(Schemas.Route, {})) } as any);
  const packet = create(Schemas.Packet, { id, from: myNodeInfo.myNodeNum, to: dest, channel, wantAck: true, payloadVariant: { case: "decoded", value } } as any);
  return new Promise((resolve, reject) => {
    const end = (f: () => void) => { clearTimeout(timer); stop(); f(); };
    const timer = setTimeout(() => end(() => resolve(undefined)), waitMs);
    const stop = device.events.onMeshPacket.subscribe((p) => {
      const data = p.payloadVariant.case === "decoded" ? p.payloadVariant.value : undefined;
      if (p.from !== dest || data?.portnum !== portnum || data.requestId !== id) return;
      let route: RouteDiscovery;
      try { route = fromBinary(Schemas.Route, data.payload) as unknown as RouteDiscovery; } catch { return; }
      end(() => resolve(route));
    });
    const E = Protobuf.Mesh.Routing_Error;
    device.sendRaw(toBinary(Schemas.ToRadio, create(Schemas.ToRadio, { payloadVariant: { case: "packet", value: packet } } as any)), id)
      // Sin confirmación, la respuesta todavía puede llegar.
      .catch((e) => { if (![E.TIMEOUT, E.MAX_RETRANSMIT, E.NO_RESPONSE].includes(e?.error)) end(() => reject(e)); });
  });
}
