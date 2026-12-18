import type { ConversationId } from "../device/messages";

export type TabId = "placa" | "mensajes" | "placas" | "canales" | "mapa";

/** Lo que se estaba haciendo en el panel. Vive en App para sobrevivir a un reinicio de la placa. */
export interface View {
  tab: TabId;
  /** Sin elegir: el canal principal. */
  conversation?: ConversationId;
  drafts: Record<ConversationId, string>;
}

export const initialView: View = { tab: "placa", drafts: {} };
