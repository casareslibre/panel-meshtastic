import type { ConversationId } from "../device/messages";
import type { SectionId } from "../device/state";
import type { Draft } from "../domain/settings";

export type TabId = "placa" | "mensajes" | "placas" | "canales" | "mapa" | "ajustes";

/** Lo que se estaba haciendo en el panel. Vive en App para sobrevivir a un reinicio de la placa. */
export interface View {
  tab: TabId;
  /** Sin elegir: el canal principal. */
  conversation?: ConversationId;
  drafts: Record<ConversationId, string>;
  /** Sección de ajustes abierta. */
  section?: SectionId | "mantenimiento";
  /** Ajustes sin guardar, por placa y sección: lo de una placa no pasa a otra. */
  settings: Record<string, Draft>;
  /** Mensajes rápidos sin guardar, por placa. */
  quick: Record<number, string>;
}

export const initialView: View = { tab: "placa", drafts: {}, settings: {}, quick: {} };
