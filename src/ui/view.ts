import type { ConversationId } from "../device/messages";

export type TabId = "placa" | "mensajes" | "placas";

/** Lo que se estaba haciendo en el panel. Vive en App para sobrevivir a un reinicio de la placa. */
export interface View {
  tab: TabId;
  conversation: ConversationId;
  drafts: Record<ConversationId, string>;
}

export const GENERAL: ConversationId = "canal:0";
export const initialView: View = { tab: "placa", conversation: GENERAL, drafts: {} };
