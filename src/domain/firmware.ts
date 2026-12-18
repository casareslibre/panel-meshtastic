export const FLASHER_URL = "https://flasher.meshtastic.org";

/** true si la versión es 2.7.0 o más nueva. */
export function isFirmwareSupported(version: string): boolean {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(version);
  if (!m) return false;
  const [maj, min] = [Number(m[1]), Number(m[2])];
  return maj > 2 || (maj === 2 && min >= 7);
}
