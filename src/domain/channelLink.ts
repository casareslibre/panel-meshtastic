import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import { Protobuf } from "@meshtastic/core";

type Settings = Protobuf.Channel.ChannelSettings;
type LoRa = Protobuf.Config.Config_LoRaConfig;

/** El primer canal es el principal de la red. */
export interface SharedNetwork { channels: Settings[]; lora?: LoRa; /** Traía una radio que no se puede copiar. */ radioProblem?: boolean }
export type LinkResult = { ok: true; network: SharedNetwork } | { ok: false; message: string };

const Schemas = {
  Set: (Protobuf.AppOnly as any).ChannelSetSchema,
  Settings: (Protobuf.Channel as any).ChannelSettingsSchema,
  LoRa: (Protobuf.Config as any).Config_LoRaConfigSchema,
};
export const MAX_CHANNELS = 8;
export const MAX_NAME_BYTES = 11;
const MAX_SLOT = 255;
const { Config_LoRaConfig_RegionCode: Region, Config_LoRaConfig_ModemPreset: Preset } = Protobuf.Config;
const KEY_SIZES = [0, 1, 16, 32];
const BAD: LinkResult = { ok: false, message: "Ese link no es de una red Meshtastic o está cortado. Pedí que te lo manden de nuevo." };

const toBase64Url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromBase64Url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/** Solo lo que el resto necesita para entenderse. Con ajustes a mano no alcanza, así que no se comparte. */
function sharedLora(l: LoRa | undefined): LoRa | undefined {
  if (!l?.usePreset || !l.region || l.overrideFrequency) return undefined;
  // Un link puede traer cualquier cosa: valores desconocidos dejarían la placa muda.
  if (!(l.region in Region) || !(l.modemPreset in Preset) || l.hopLimit < 1 || l.hopLimit > 7 || (l.channelNum ?? 0) > MAX_SLOT) return undefined;
  // txEnabled tiene que ir: omitido vale false y la app que lo importe apagaría el transmisor.
  return create(Schemas.LoRa, { usePreset: true, region: l.region, modemPreset: l.modemPreset, hopLimit: l.hopLimit, channelNum: l.channelNum, txEnabled: true }) as LoRa;
}

/** Solo nombre y clave: ni MQTT ni la precisión con la que cada uno comparte su ubicación. El 0 va escrito. */
const sharedSettings = (c: Settings): Settings =>
  create(Schemas.Settings, { name: c.name, psk: c.psk, moduleSettings: { positionPrecision: 0 } }) as Settings;

export function encodeNetwork({ channels, lora }: SharedNetwork): string {
  const settings = channels.map(sharedSettings);
  return toBase64Url(toBinary(Schemas.Set, create(Schemas.Set, { settings, loraConfig: sharedLora(lora) } as any)));
}

/** Para la app de Meshtastic. Sin `add`, la app reemplaza los canales que tenga. */
export const officialLink = (n: SharedNetwork, add: boolean) => `https://meshtastic.org/e/${add ? "?add=true" : ""}#${encodeNetwork(n)}`;
/** Lo que va después de # no viaja al servidor. La suma del final delata un link cortado. */
export const panelLink = (n: SharedNetwork, base: string) => { const data = encodeNetwork(n); return `${base}#red=${data}.${checksum(data)}`; };

const checksum = (data: string) => hash32(new TextEncoder().encode(data)).toString(36).padStart(7, "0");

/** FNV-1a. No es criptográfico. */
export function hash32(bytes: Iterable<number>): number {
  let h = 0x811c9dc5;
  for (const b of bytes) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return h;
}

export function decodeNetwork(data: string): LinkResult {
  try {
    const set = fromBinary(Schemas.Set, fromBase64Url(data)) as any;
    const channels: Settings[] = set.settings;
    const valid = channels.every((c) => new TextEncoder().encode(c.name).length <= MAX_NAME_BYTES && KEY_SIZES.includes(c.psk.length));
    if (!channels.length || channels.length > MAX_CHANNELS || !valid) return BAD;
    const lora = sharedLora(set.loraConfig);
    return { ok: true, network: { channels: channels.map(sharedSettings), lora, ...(set.loraConfig && !lora && { radioProblem: true }) } };
  } catch {
    return BAD;
  }
}

export function readLink(text: string): LinkResult {
  const own = /#red=([\w-]*)(?:\.(\w+))?/.exec(text);
  if (own) return own[2] === checksum(own[1]) ? decodeNetwork(own[1]) : BAD;
  const data = /meshtastic\.org\/[ed]\/?(?:\?[^#\s]*)?#([\w-]+)/i.exec(text);
  return data ? decodeNetwork(data[1]) : BAD;
}
