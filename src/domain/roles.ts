import { Protobuf } from "@meshtastic/core";

const R = Protobuf.Config.Config_DeviceConfig_Role;
export type Role = Protobuf.Config.Config_DeviceConfig_Role;

export interface RoleOption {
  id: "llevo" | "llevo-sin-repetir" | "fijo-alto" | "rastreador";
  title: string;
  help: string;
  role: Role;
  warning?: string;
  recommended: boolean;
}

export const ROLE_OPTIONS: RoleOption[] = [
  { id: "llevo", role: R.CLIENT, recommended: true,
    title: "La llevo conmigo y mando mensajes desde el celu",
    help: "Manda y recibe mensajes y ayuda a que lleguen más lejos." },
  { id: "llevo-sin-repetir", role: R.CLIENT_MUTE, recommended: false,
    title: "Mando mensajes pero no ayudo a repetir",
    help: "Útil si hay muchas placas juntas en el mismo lugar." },
  { id: "fijo-alto", role: R.ROUTER, recommended: false,
    title: "Queda fija en un lugar alto (techo, tanque) para extender la red",
    help: "Repite todos los mensajes para cubrir más distancia.",
    warning: "Solo para nodos fijos en lugares altos acordados con el resto de la red: demasiados routers saturan la red." },
  { id: "rastreador", role: R.TRACKER, recommended: false,
    title: "La uso para saber dónde está algo (rastreador)",
    help: "Prioriza mandar su posición." },
];

export const ADVANCED_ROLES: Role[] = [R.CLIENT_HIDDEN, R.SENSOR, R.TAK, R.TAK_TRACKER, R.LOST_AND_FOUND, R.ROUTER_LATE];

const LABELS: Record<number, string> = {
  [R.CLIENT]: "Uso personal (cliente)",
  [R.CLIENT_MUTE]: "Uso personal, sin repetir",
  [R.ROUTER]: "Nodo fijo que extiende la red (router)",
  [R.ROUTER_CLIENT]: "Router y cliente (obsoleto)",
  [R.REPEATER]: "Repetidor (obsoleto)",
  [R.TRACKER]: "Rastreador",
  [R.SENSOR]: "Sensor",
  [R.TAK]: "Para apps TAK",
  [R.CLIENT_HIDDEN]: "Cliente oculto",
  [R.LOST_AND_FOUND]: "Objeto perdido (avisa dónde está)",
  [R.TAK_TRACKER]: "Rastreador TAK",
  [R.ROUTER_LATE]: "Router de respaldo (repite último)",
};

export function roleLabel(role: Role): string {
  return LABELS[role] ?? `Rol ${R[role] ?? role}`;
}

/** Nombre técnico original, para mostrar en letra chica. */
export function roleTechName(role: Role): string {
  return R[role] ?? String(role);
}

export function isDangerousRole(role: Role): boolean {
  return role === R.ROUTER || role === R.ROUTER_LATE || role === R.REPEATER;
}
