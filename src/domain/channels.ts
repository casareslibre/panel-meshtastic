import { create } from "@bufbuild/protobuf";
import { Protobuf } from "@meshtastic/core";
import { MAX_CHANNELS, MAX_NAME_BYTES, hash32, type SharedNetwork } from "./channelLink";

type Channel = Protobuf.Channel.Channel;
type Settings = Protobuf.Channel.ChannelSettings;
const Role = Protobuf.Channel.Channel_Role;
const SettingsSchema = (Protobuf.Channel as any).ChannelSettingsSchema;

/** Clave pública que traen todas las placas. No es un secreto. */
export const DEFAULT_PSK = [0xd4, 0xf1, 0xbb, 0x3a, 0x20, 0x29, 0x07, 0x59, 0xf0, 0xbc, 0xff, 0xab, 0xcf, 0x4e, 0x69, 0x01];
export const DEFAULT_NAME = "LongFast";

/** La clave de un solo byte es una abreviatura de la pública. */
export function fullKey(psk: Uint8Array): number[] {
  if (psk.length !== 1) return [...psk];
  return psk[0] === 0 ? [] : [...DEFAULT_PSK.slice(0, -1), (DEFAULT_PSK[15] + psk[0] - 1) & 0xff];
}

/** Identifica un canal aunque cambie de número. Lleva un resumen corto de la clave, que no permite recuperarla. */
export function channelId(s: Settings): string {
  return `${s.name || DEFAULT_NAME}~${hash32(fullKey(s.psk ?? new Uint8Array())).toString(36)}`;
}

export const isActive = (c: Channel | undefined): c is Channel => !!c && c.role !== Role.DISABLED;

export function validateChannelName(name: string): string | undefined {
  const bytes = new TextEncoder().encode(name.trim()).length;
  if (bytes === 0) return "Poné un nombre.";
  if (bytes > MAX_NAME_BYTES) return "Es muy largo: hasta 11 letras. Los acentos, la ñ y los emojis ocupan más.";
  return undefined;
}

/** Canal sin MQTT y sin compartir la ubicación. */
export const cleanSettings = (name: string, psk: Uint8Array): Settings => create(SettingsSchema, { name, psk, moduleSettings: { positionPrecision: 0 } }) as Settings;

export const newKey = () => crypto.getRandomValues(new Uint8Array(32));
export const newChannel = (name: string): Settings => cleanSettings(name.trim(), newKey());

export function freeIndex(channels: Record<number, Channel>): number | undefined {
  for (let i = 1; i < MAX_CHANNELS; i++) if (!isActive(channels[i])) return i;
  return undefined;
}

export interface ImportItem { settings: Settings; status: "nuevo" | "ya-esta" | "sin-lugar"; index?: number }

/** Qué pasaría al agregar los canales de un link. No reemplaza ninguno. */
export function planImport(net: SharedNetwork, channels: Record<number, Channel>): ImportItem[] {
  const now = { ...channels };
  const mainKey = Object.values(channels).find((c) => c.role === Role.PRIMARY)?.settings?.psk;
  const idOf = ({ settings: s }: Channel) => s && channelId(s.psk?.length || !mainKey ? s : ({ ...s, psk: mainKey } as Settings));
  return net.channels.map((c) => {
    // Sin clave propia, en su red usa la del principal: acá el principal puede ser otro.
    const item = cleanSettings(c.name, c.psk.length ? c.psk : net.channels[0].psk);
    const same = Object.values(now).find((x) => isActive(x) && idOf(x) === channelId(item));
    if (same) return { settings: item, status: "ya-esta", index: same.index };
    const index = freeIndex(now);
    if (index === undefined) return { settings: item, status: "sin-lugar" };
    now[index] = { index, role: Role.SECONDARY, settings: item } as Channel;
    return { settings: item, status: "nuevo", index };
  });
}
