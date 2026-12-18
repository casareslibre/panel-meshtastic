import { Protobuf } from "@meshtastic/core";

const Region = Protobuf.Config.Config_LoRaConfig_RegionCode;
const Preset = Protobuf.Config.Config_LoRaConfig_ModemPreset;
type RegionCode = Protobuf.Config.Config_LoRaConfig_RegionCode;
type ModemPreset = Protobuf.Config.Config_LoRaConfig_ModemPreset;

const coma = (n: number, d: number) => n.toFixed(d).replace(".", ",");

export function describeBattery(b?: { level: number; voltage: number }): string {
  if (!b) return "Sin datos";
  if (b.level > 100) return `Enchufada (${coma(b.voltage, 2)} V)`;
  if (b.level <= 20) return `${b.level} % (baja)`;
  return `${b.level} %`;
}

export function describeChannelUse(pct?: number): string {
  if (pct === undefined) return "Sin datos";
  if (pct < 10) return `La red está tranquila (${coma(pct, 1)} %)`;
  if (pct < 25) return `La red tiene movimiento (${coma(pct, 1)} %)`;
  return `La red está ocupada (${coma(pct, 1)} %)`;
}

const REGION_NAMES: Partial<Record<number, string>> = {
  [Region.US]: "Américas 915 MHz",
  [Region.ANZ]: "Australia/NZ 915–928 MHz",
  [Region.EU_868]: "Europa 868 MHz",
  [Region.EU_433]: "Europa 433 MHz",
  [Region.UNSET]: "Sin elegir",
  [Region.CN]: "China",
  [Region.JP]: "Japón",
  [Region.KR]: "Corea del Sur",
  [Region.TW]: "Taiwán",
  [Region.RU]: "Rusia",
  [Region.IN]: "India",
  [Region.NZ_865]: "Nueva Zelanda 865 MHz",
  [Region.TH]: "Tailandia",
  [Region.LORA_24]: "Banda de 2,4 GHz",
  [Region.UA_433]: "Ucrania 433 MHz",
  [Region.UA_868]: "Ucrania 868 MHz",
  [Region.MY_433]: "Malasia 433 MHz",
  [Region.MY_919]: "Malasia 919 MHz",
  [Region.SG_923]: "Singapur 923 MHz",
  [Region.PH_433]: "Filipinas 433 MHz",
  [Region.PH_868]: "Filipinas 868 MHz",
  [Region.PH_915]: "Filipinas 915 MHz",
  [Region.ANZ_433]: "Australia/NZ 433 MHz",
};

export function regionLabel(r: RegionCode): string {
  const tech = Region[r] ?? String(r);
  return REGION_NAMES[r] ? `${REGION_NAMES[r]} (${tech})` : tech;
}

const PRESET_NAMES: Partial<Record<number, string>> = {
  [Preset.LONG_FAST]: "Largo alcance, rápido",
  [Preset.LONG_SLOW]: "Largo alcance, lento",
  [Preset.LONG_MODERATE]: "Largo alcance, moderado",
  [Preset.VERY_LONG_SLOW]: "Muy largo alcance, muy lento",
  [Preset.MEDIUM_FAST]: "Alcance medio, rápido",
  [Preset.MEDIUM_SLOW]: "Alcance medio, lento",
  [Preset.SHORT_FAST]: "Corto alcance, rápido",
  [Preset.SHORT_SLOW]: "Corto alcance, lento",
  [Preset.SHORT_TURBO]: "Corto alcance, turbo",
};

export function modemPresetLabel(p: ModemPreset): string {
  const tech = Preset[p] ?? String(p);
  return PRESET_NAMES[p] ? `${PRESET_NAMES[p]} (${tech})` : tech;
}
