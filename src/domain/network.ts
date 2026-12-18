import { Protobuf } from "@meshtastic/core";
import type { SharedNetwork } from "./channelLink";
import { DEFAULT_NAME, DEFAULT_PSK, channelId, cleanSettings, fullKey, isActive } from "./channels";
import { modemPresetLabel, regionLabel } from "./describe";

export interface NetworkProfile {
  region: Protobuf.Config.Config_LoRaConfig_RegionCode;
  modemPreset: Protobuf.Config.Config_LoRaConfig_ModemPreset;
  hopLimit: number;
  /** 0: automático. */
  channelNum: number;
  primary: Protobuf.Channel.ChannelSettings;
}

export const CASARES_LIBRE: NetworkProfile = {
  region: Protobuf.Config.Config_LoRaConfig_RegionCode.US,
  modemPreset: Protobuf.Config.Config_LoRaConfig_ModemPreset.LONG_FAST,
  hopLimit: 3,
  channelNum: 0,
  primary: cleanSettings("", new Uint8Array([1])),
};

export type Mismatch = { field: "region" | "modemPreset" | "hopLimit" | "frequency" | "channel"; expected: string; actual: string };

const { Config_LoRaConfig_RegionCode: Region, Config_LoRaConfig_ModemPreset: Preset } = Protobuf.Config;
/** Nombre que el firmware le da al canal sin nombre, y ancho de banda (kHz) de cada modo. */
const MODES: Record<number, [name: string, khz: number]> = {
  [Preset.LONG_FAST]: ["LongFast", 250], [Preset.LONG_SLOW]: ["LongSlow", 125], [Preset.LONG_MODERATE]: ["LongMod", 125],
  [Preset.MEDIUM_SLOW]: ["MediumSlow", 250], [Preset.MEDIUM_FAST]: ["MediumFast", 250],
  [Preset.SHORT_SLOW]: ["ShortSlow", 250], [Preset.SHORT_FAST]: ["ShortFast", 250], [Preset.SHORT_TURBO]: ["ShortTurbo", 500],
};
/** Ancho de la banda en kHz. En otras regiones no se comparan un canal de radio elegido a mano y uno automático. */
const BAND_KHZ: Record<number, number> = { [Region.US]: 26_000 };

interface Radio { region: number; modemPreset: number; channelNum?: number }
const nameIn = (modemPreset: number, s?: Protobuf.Channel.ChannelSettings) => s?.name || MODES[modemPreset]?.[0] || DEFAULT_NAME;

/** Canal de radio: el elegido, o el que el firmware saca del nombre del canal principal. */
function slot(r: Radio, primary?: Protobuf.Channel.ChannelSettings): number | undefined {
  if (r.channelNum) return r.channelNum;
  const band = BAND_KHZ[r.region];
  const mode = MODES[r.modemPreset];
  if (!band || !mode) return undefined;
  let h = 5381;
  for (const b of new TextEncoder().encode(nameIn(r.modemPreset, primary))) h = (Math.imul(h, 33) + b) >>> 0;
  return (h % Math.floor(band / mode[1])) + 1;
}

/** Lo que hay que compartir para que otra placa quede en la misma red. */
export function networkOf(lora: Protobuf.Config.Config_LoRaConfig | undefined, channels: Protobuf.Channel.Channel[]): SharedNetwork {
  const active = channels.filter((c) => isActive(c) && c.settings).sort((a, b) => a.role - b.role || a.index - b.index);
  const main = active[0]?.settings?.psk;
  // Un canal sin clave usa la del principal: suelto, no se entendería.
  return { lora, channels: active.map(({ settings: s }) => (s!.psk?.length || !main ? s! : { ...s!, psk: main })) };
}

/** Perfil de red; undefined si la radio tiene ajustes hechos a mano. */
export function profileOf({ lora, channels: [primary] }: SharedNetwork): NetworkProfile | undefined {
  if (!lora?.usePreset || !lora.region || lora.overrideFrequency || !primary) return undefined;
  return { region: lora.region, modemPreset: lora.modemPreset, hopLimit: lora.hopLimit, channelNum: lora.channelNum ?? 0, primary: cleanSettings(primary.name, primary.psk) };
}

/** true si lo que se manda por ese canal lo puede leer cualquiera: sin clave, o con una de las que trae Meshtastic. */
export function isPublicChannel(channel: Protobuf.Channel.Channel, primary?: Protobuf.Channel.Channel): boolean {
  const own = [...(channel.settings?.psk ?? [])];
  // Un canal secundario sin clave usa la del principal.
  const inherits = own.length === 0 && channel.role === Protobuf.Channel.Channel_Role.SECONDARY && primary;
  const psk = inherits ? [...(primary.settings?.psk ?? [])] : own;
  // Las demás claves que trae Meshtastic solo cambian el último byte.
  return psk.length <= 1 || psk.every((b) => b === 0) || (psk.length === 16 && psk.slice(0, 15).every((b, i) => b === DEFAULT_PSK[i]));
}

/** Diferencias con la red. Nunca incluye la clave del canal. */
export function checkNetwork(lora: Protobuf.Config.Config_LoRaConfig, channel: Protobuf.Channel.Channel, profile: NetworkProfile = CASARES_LIBRE): Mismatch[] {
  const out: Mismatch[] = [];
  if (lora.region !== profile.region) out.push({ field: "region", expected: regionLabel(profile.region), actual: regionLabel(lora.region) });
  if (!lora.usePreset || lora.modemPreset !== profile.modemPreset) {
    out.push({ field: "modemPreset", expected: modemPresetLabel(profile.modemPreset), actual: lora.usePreset ? modemPresetLabel(lora.modemPreset) : "ajustes hechos a mano" });
  }
  if (lora.hopLimit !== profile.hopLimit) out.push({ field: "hopLimit", expected: String(profile.hopLimit), actual: String(lora.hopLimit) });
  const auto = (n?: number) => (n ? "una elegida a mano" : "la automática");
  // Si el canal principal es otro, la diferencia de frecuencia automática ya queda explicada por el canal.
  const sameSlot = (!lora.channelNum && !profile.channelNum) || slot(lora, channel.settings) === slot(profile, profile.primary);
  if (lora.overrideFrequency || !sameSlot) {
    const both = !!lora.channelNum && !!profile.channelNum;
    out.push({ field: "frequency", expected: both ? `el canal de radio ${profile.channelNum}` : auto(profile.channelNum), actual: lora.overrideFrequency ? auto(1) : both ? `el ${lora.channelNum}` : auto(lora.channelNum) });
  }
  const same = channel.settings && nameIn(lora.modemPreset, channel.settings) === nameIn(profile.modemPreset, profile.primary) && String(fullKey(channel.settings.psk)) === String(fullKey(profile.primary.psk));
  // Con otro modo, el nombre automático también cambia: alcanza con avisar del modo.
  const sameAuto = channel.settings && lora.modemPreset !== profile.modemPreset && channelId(channel.settings) === channelId(profile.primary);
  if (!same && !sameAuto) {
    const standard = channelId(profile.primary) === channelId(CASARES_LIBRE.primary);
    const actual = channel.settings && channelId(channel.settings) === channelId(CASARES_LIBRE.primary) ? "el público por defecto" : "otro nombre u otra clave";
    out.push({ field: "channel", expected: standard ? "el canal público por defecto" : `«${nameIn(profile.modemPreset, profile.primary)}»`, actual: standard ? "otro nombre u otra clave" : actual });
  }
  return out;
}
