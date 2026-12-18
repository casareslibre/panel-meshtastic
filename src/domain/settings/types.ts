import type { SectionId } from "../../device/state";

/** Todos los ajustes de la placa, para las reglas que cruzan secciones. */
export type AllSettings = Partial<Record<SectionId, any>>;

interface Base {
  /** Nombre del campo en el protocolo. */
  name: string;
  label: string;
  help: string;
  /** Valor que conviene en la red, si hay uno. */
  recommended?: unknown;
  advanced?: boolean;
  /** Consecuencia de un cambio peligroso, o nada si ese cambio no lo es. */
  danger?(next: any, current: any, ctx: { /** La sección como quedaría. */ value: any; all: AllSettings }): string | undefined;
  /** Número del campo (sí o no) si la librería todavía no lo conoce: viaja aparte. */
  unknownNo?: number;
}
export type Field = Base & (
  | { type: "switch" }
  | { type: "choice"; options: [value: number, label: string][] }
  /** Se elige de una lista. `zero` es lo que significa 0; sin él, no se ofrece. */
  | { type: "seconds"; min?: number; max?: number; zero?: string; extra?: [number, string][] }
  | { type: "number"; min: number; max: number; unit?: string; decimals?: boolean; zero?: string }
  | { type: "text"; maxBytes: number }
  | { type: "secret"; maxBytes: number }
  | { type: "pin" }
  | { type: "flags"; options: [bit: number, label: string][] }
);

export interface Section {
  id: SectionId;
  kind: "config" | "module";
  title: string;
  help: string;
  fields: Field[];
  /** Bit de ExcludedModules: el firmware de la placa no trae esta función. */
  excludedBit?: number;
  /** Reglas entre campos: campo → error. Recibe la sección completa como quedaría. */
  check?(value: any, all: AllSettings): Record<string, string>;
}
