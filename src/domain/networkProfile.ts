import { decodeNetwork, encodeNetwork } from "./channelLink";
import { CASARES_LIBRE, profileOf, type NetworkProfile } from "./network";

// Queda solo en este navegador. Lleva el canal principal, no los demás.
const KEY = "panel.red.v1";

const encode = ({ primary, ...radio }: NetworkProfile) => encodeNetwork({ channels: [primary], lora: { ...radio, usePreset: true } as any });

export function loadProfile(storage?: Storage): NetworkProfile {
  try {
    const raw = (storage ?? localStorage).getItem(KEY);
    const r = raw ? decodeNetwork(raw) : undefined;
    return (r?.ok && profileOf(r.network)) || CASARES_LIBRE;
  } catch {
    return CASARES_LIBRE;
  }
}

export function saveProfile(p: NetworkProfile, storage?: Storage): void {
  try {
    const s = storage ?? localStorage;
    if (encode(p) === encode(CASARES_LIBRE)) s.removeItem(KEY);
    else s.setItem(KEY, encode(p));
  } catch {
    // Guardado bloqueado: vale hasta cerrar la página.
  }
}
