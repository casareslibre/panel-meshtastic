import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { channelConversation, conversationOf, unread, type ConversationId, type StoredMessage } from "../device/messages";
import type { BoardState } from "../device/state";
import { isActive } from "../domain/channels";
import { MAX_MESSAGE_BYTES, messageBytes, validateMessage } from "../domain/messageText";
import { isPublicChannel } from "../domain/network";
import { deliveryText, nodeName } from "../domain/nodes";
import { ConfirmDialog } from "./ConfirmDialog";
import type { Board } from "./useBoard";
import type { View } from "./view";

const COUNTER_FROM = 150;

/** Placa de un directo; undefined si es un canal. */
const directTo = (c: ConversationId) => (c.startsWith("nodo:") ? Number(c.slice(5)) : undefined);
const channelOf = (c: ConversationId, state: BoardState) => Object.values(state.channels).find((ch) => isActive(ch) && channelConversation(ch) === c);
const mainChannel = (state: BoardState): ConversationId => (state.primaryChannel ? channelConversation(state.primaryChannel) : "canal:#0");

function title(c: ConversationId, { state, messages }: Board): string {
  const num = directTo(c);
  if (num !== undefined) return nodeName(num, state.nodes[num]);
  if (c === mainChannel(state)) return "Canal general";
  const ch = channelOf(c, state);
  if (ch) return ch.settings?.name || `Canal ${ch.index}`;
  const old = messages.find((m) => conversationOf(m, state.myNodeNum ?? 0) === c);
  return `${old?.channelName || (c.startsWith("canal:#") ? `Canal ${c.slice(7)}` : "Canal general anterior")} (canal que ya no está)`;
}

/** Quién puede leer lo que se escribe acá, y si se puede escribir. */
function privacy(c: ConversationId, state: BoardState): { canWrite: boolean; text?: string } {
  const num = directTo(c);
  if (num === undefined) {
    const ch = channelOf(c, state);
    if (!ch) return { canWrite: false, text: "Este canal no está activo en tu placa." };
    return { canWrite: true, text: isPublicChannel(ch, state.primaryChannel) ? "Lo puede leer cualquiera que tenga una placa Meshtastic cerca." : "Lo pueden leer las placas que tengan la clave de este canal." };
  }
  const user = state.nodes[num]?.user;
  if (user?.isUnmessagable) return { canWrite: false, text: "Esta placa no recibe mensajes." };
  const me = state.myNodeNum === undefined ? undefined : state.nodes[state.myNodeNum];
  if (me?.user?.isLicensed) return { canWrite: true, text: "Sin cifrar: en modo radioaficionado los mensajes directos los puede leer cualquiera." };
  if (!user?.publicKey?.length) return { canWrite: false, text: "Todavía no le podés escribir en privado: falta que tu placa reciba su clave. Se consigue sola cuando la escucha." };
  return { canWrite: true, text: "Privado: solo lo puede leer esa placa." };
}

/** Canal general, los demás canales activos y después lo último que se habló. */
function conversations(board: Board, conversation: ConversationId, drafts: View["drafts"]): ConversationId[] {
  const { state, messages } = board;
  const last = new Map<ConversationId, number>();
  for (const m of messages) last.set(conversationOf(m, state.myNodeNum ?? 0), m.at);
  for (const ch of Object.values(state.channels)) {
    const id = channelConversation(ch);
    if (isActive(ch) && !last.has(id)) last.set(id, 0);
  }
  const open = Object.keys(drafts).filter((c) => drafts[c as ConversationId].trim()) as ConversationId[];
  for (const c of [conversation, ...open]) if (!last.has(c)) last.set(c, Infinity);
  const main = mainChannel(state);
  last.delete(main);
  return [main, ...[...last].sort((a, b) => b[1] - a[1]).map(([id]) => id)];
}

// Se crean una sola vez: armar el formato en cada mensaje hacía lento al panel.
const TIME = new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false });
const DAY = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "numeric" });

function when(at: number): string {
  const d = new Date(at);
  return d.toDateString() === new Date().toDateString() ? TIME.format(d) : `${DAY.format(d)} ${TIME.format(d)}`;
}

function Bubble({ m, all, me, sender }: { m: StoredMessage; all: StoredMessage[]; me: number; sender: string }) {
  const mine = m.from === me;
  const direct = directTo(conversationOf(m, me)) !== undefined;
  const target = m.replyId === undefined ? undefined : all.find((x) => x.id === m.replyId);
  const quoted = target ? `«${target.text}»` : "un mensaje anterior";
  return (
    <div class={`globo${mine ? " propio" : ""}`}>
      {m.replyId !== undefined && !m.emoji && <p class="cita">{`Responde a ${quoted}`}</p>}
      <p>{m.emoji ? `reaccionó ${m.text} a ${quoted}` : m.text}</p>
      <div class="datos">
        <span>{mine ? "Vos" : sender}</span>
        <time dateTime={new Date(m.at).toISOString()}>{when(m.at)}</time>
        {direct && !mine && !m.encrypted && <span>sin cifrar</span>}
        {mine && <span class={m.delivery === "fallo" ? "fallo" : ""}>{deliveryText(m)}</span>}
      </div>
    </div>
  );
}

interface Props {
  board: Board;
  active: boolean;
  view: View;
  focusRequest: number;
  onSelect(c: ConversationId): void;
  onDraft(c: ConversationId, text: string): void;
}

export function Messages({ board, active, view, focusRequest, onSelect, onDraft }: Props) {
  const { state, messages, markRead } = board;
  const { conversation = mainChannel(state), drafts } = view;
  const me = state.myNodeNum ?? 0;
  const [confirming, setConfirming] = useState(false);
  const [visible, setVisible] = useState(!document.hidden);
  const list = useMemo(() => messages.filter((m) => conversationOf(m, me) === conversation), [messages, me, conversation]);
  const pending = unread(messages, me);

  useEffect(() => {
    const onChange = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);

  // Baja sola con cada mensaje, salvo que se esté leyendo más arriba.
  const logRef = useRef<HTMLDivElement>(null);
  const [atBottom, setAtBottom] = useState(true);
  useLayoutEffect(() => { setAtBottom(true); }, [conversation, active]);
  useLayoutEffect(() => {
    const el = logRef.current;
    if (el && active && atBottom) el.scrollTop = el.scrollHeight;
  }, [list, active, conversation, atBottom]);

  // Cuenta como leído solo si se está viendo.
  const toRead = active && visible && atBottom && !!pending[conversation];
  useEffect(() => { if (toRead) markRead(conversation); }, [toRead, conversation, markRead]);

  const fieldRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (focusRequest) fieldRef.current?.focus(); }, [focusRequest]);

  // Los globos solo se rearman si cambian los mensajes o los nombres, no con cada placa que se escucha.
  const names = new Map(list.map((m) => [m.from, nodeName(m.from, state.nodes[m.from])]));
  const bubbles = useMemo(
    () => active && list.map((m) => <Bubble key={`${m.from}-${m.id}`} m={m} all={list} me={me} sender={names.get(m.from) ?? ""} />),
    [active, list, me, JSON.stringify([...names])],
  );

  const draft = drafts[conversation] ?? "";
  const setDraft = (text: string) => onDraft(conversation, text);
  const bytes = messageBytes(draft.trim());
  const { canWrite, text: notice } = privacy(conversation, state);
  const ready = state.status === "listo" && !board.saving;
  const canSend = canWrite && ready && validateMessage(draft.trim()) === null;

  const send = () => {
    if (!canSend) return;
    setAtBottom(true);
    board.sendText(conversation, draft.trim());
    setDraft("");
    fieldRef.current?.focus();
  };

  return (
    <section class="tarjeta chat" aria-labelledby="t-chat">
      <nav class="conversaciones" aria-label="Conversaciones">
        {conversations(board, conversation, drafts).map((c) => (
          <button key={c} aria-current={c === conversation} onClick={() => onSelect(c)}>
            <span>{title(c, board)}</span>
            {!!pending[c] && <span class="globito" aria-label={`${pending[c]} sin leer`}>{pending[c]}</span>}
          </button>
        ))}
      </nav>
      <div>
        <div class="titulo-chat">
          <h2 id="t-chat">{title(conversation, board)}</h2>
          {list.length > 0 && <button class="discreto" onClick={() => setConfirming(true)}>Borrar conversación</button>}
        </div>
        {notice && <p class="ayuda">{notice}</p>}
        <div key={conversation} class="registro" role="log" aria-label="Mensajes de la conversación" aria-live="polite" ref={logRef} tabIndex={0}
          onScroll={(e) => { const el = e.currentTarget; setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 40); }}>
          {list.length === 0 && <p class="ayuda">Todavía no hay mensajes. Los que lleguen quedan guardados en esta compu.</p>}
          {bubbles}
        </div>
        {!atBottom && !!pending[conversation] && <button onClick={() => setAtBottom(true)}>Ver mensajes nuevos</button>}
        {canWrite && (
          <form onSubmit={(e) => { e.preventDefault(); send(); }}>
            <label for="mensaje">Mensaje</label>
            <textarea ref={fieldRef} id="mensaje" rows={2} value={draft} aria-invalid={bytes > MAX_MESSAGE_BYTES} onInput={(e) => setDraft(e.currentTarget.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } }} />
            {bytes >= COUNTER_FROM && <p class="ayuda">{`${bytes} de ${MAX_MESSAGE_BYTES}`}</p>}
            {bytes > MAX_MESSAGE_BYTES && <p class="error-campo">{validateMessage(draft.trim())} Los acentos y emojis ocupan más.</p>}
            <div class="acciones"><button class="principal" type="submit" disabled={!canSend}>Mandar</button></div>
          </form>
        )}
      </div>
      {confirming && (
        <ConfirmDialog title="¿Borrar esta conversación?" confirmText="Sí, borrar"
          consequence="Se borra solo en esta compu. En las demás placas y celulares no cambia nada."
          onCancel={() => setConfirming(false)}
          onConfirm={() => { setConfirming(false); board.clearConversation(conversation); }} />
      )}
    </section>
  );
}
