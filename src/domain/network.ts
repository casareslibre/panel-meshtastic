import { Protobuf } from "@meshtastic/core";
import { modemPresetLabel, regionLabel } from "./describe";

export interface NetworkProfile {
  region: Protobuf.Config.Config_LoRaConfig_RegionCode;
  modemPreset: Protobuf.Config.Config_LoRaConfig_ModemPreset;
  hopLimit: number;
}

export const CASARES_LIBRE: NetworkProfile = {
  region: Protobuf.Config.Config_LoRaConfig_RegionCode.US,
  modemPreset: Protobuf.Config.Config_LoRaConfig_ModemPreset.LONG_FAST,
  hopLimit: 3,
};

export type Mismatch = { field: "region" | "modemPreset" | "hopLimit" | "frequency" | "channel"; expected: string; actual: string };

/** Clave pública por defecto de Meshtastic: abreviada (índice 1) o completa. No es un secreto. */
const DEFAULT_PSK = [0xd4, 0xf1, 0xbb, 0x3a, 0x20, 0x29, 0x07, 0x59, 0xf0, 0xbc, 0xff, 0xab, 0xcf, 0x4e, 0x69, 0x01];
/** Canal de radio que US + LONG_FAST usa cuando está en automático (0). */
const DEFAULT_SLOT = 20;

function isDefaultChannel(channel: Protobuf.Channel.Channel): boolean {
  const name = channel.settings?.name ?? "";
  const psk = [...(channel.settings?.psk ?? [])];
  const defaultKey = (psk.length === 1 && psk[0] === 1) || (psk.length === 16 && psk.every((b, i) => b === DEFAULT_PSK[i]));
  return (name === "" || name === "LongFast") && defaultKey;
}

/** true si lo que se manda por ese canal lo puede leer cualquiera: sin clave, o con una de las que trae Meshtastic. */
export function isPublicChannel(channel: Protobuf.Channel.Channel, primary?: Protobuf.Channel.Channel): boolean {
  const own = [...(channel.settings?.psk ?? [])];
  // Un canal secundario sin clave usa la del principal.
  const inherits = own.length === 0 && channel.role === Protobuf.Channel.Channel_Role.SECONDARY && primary;
  const psk = inherits ? [...(primary.settings?.psk ?? [])] : own;
  return psk.length <= 1 || (psk.length === 16 && psk.every((b, i) => b === DEFAULT_PSK[i]));
}

/** Diferencias con la red. Nunca incluye la clave del canal. */
export function checkNetwork(lora: Protobuf.Config.Config_LoRaConfig, channel: Protobuf.Channel.Channel, profile: NetworkProfile = CASARES_LIBRE): Mismatch[] {
  const out: Mismatch[] = [];
  if (lora.region !== profile.region) out.push({ field: "region", expected: regionLabel(profile.region), actual: regionLabel(lora.region) });
  if (!lora.usePreset || lora.modemPreset !== profile.modemPreset) {
    out.push({ field: "modemPreset", expected: modemPresetLabel(profile.modemPreset), actual: lora.usePreset ? modemPresetLabel(lora.modemPreset) : "ajustes hechos a mano" });
  }
  if (lora.hopLimit !== profile.hopLimit) out.push({ field: "hopLimit", expected: String(profile.hopLimit), actual: String(lora.hopLimit) });
  if (lora.overrideFrequency || (lora.channelNum && lora.channelNum !== DEFAULT_SLOT)) {
    out.push({ field: "frequency", expected: "la automática", actual: "una elegida a mano" });
  }
  if (!isDefaultChannel(channel)) out.push({ field: "channel", expected: "el canal público por defecto", actual: "otro nombre u otra clave" });
  return out;
}
