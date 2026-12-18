import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import type { MeshDevice } from "@meshtastic/core";
import { SaveError, closeEdit, sendMessage, setBoardTime, setFavorite, type SaveResult } from "../device/actions";
import { connectBoard, type BoardSession, type ConnectDeps } from "../device/connection";
import { channelConversation, reduceMessages, stampChannel, type ConversationId, type MessageEvent, type StoredMessage } from "../device/messages";
import { loadMessages, saveMessages } from "../device/messageStore";
import { initialState, reduce, type BoardEvent, type BoardState } from "../device/state";
import { isActive } from "../domain/channels";
import { clearEdit, markEdit, mayHaveOpenEdit } from "../device/openEdit";
import { openSerialTransport } from "../device/serialTransport";

export interface Message { kind: "error" | "info"; text: string }

export interface SaveOptions {
  /** false: un cambio que no reinicia la placa. */
  reboots?: boolean;
  /** false: se guarda en un solo mensaje, sin abrir una edición. Por defecto, igual que `reboots`. */
  edit?: boolean;
  /** Compara lo que quedó en la placa con lo pedido. Devuelve qué decir si es distinto. */
  verify?(state: BoardState): string | undefined;
  /** El resultado recién se puede comprobar cuando la placa vuelve a arrancar. */
  verifyAfterReboot?: boolean;
  /** El cambio termina la conexión: se despide con este texto en vez de releer la placa. */
  farewell?: { text: string; /** Va a volver a aparecer sola. */ comesBack: boolean };
}

export interface Board {
  state: BoardState;
  /** La configuración ya se cargó al menos una vez en esta conexión. */
  loaded: boolean;
  connecting: boolean;
  /** Hubo una conexión y se perdió o se cerró. */
  wasConnected: boolean;
  saving: boolean;
  message?: Message;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  /** Ejecuta un cambio en la placa y después relee la configuración. Devuelve si salió bien. */
  save(action: (device: MeshDevice) => Promise<SaveResult>, okText: string, options?: SaveOptions): Promise<boolean>;
  ask<T>(question: (device: MeshDevice) => Promise<T>): Promise<T>;
  /** Historial de la placa conectada, guardado en este navegador. */
  messages: StoredMessage[];
  sendText(conversation: ConversationId, text: string): void;
  markRead(conversation: ConversationId): void;
  clearConversation(conversation: ConversationId): void;
  toggleFavorite(num: number): Promise<void>;
}

/** El firmware reinicia unos segundos después de guardar. */
const REBOOT_WINDOW_MS = 20_000;

export const REBOOT_TEXT = "La placa se está reiniciando para aplicar el cambio. Esperá un momento: el panel se reconecta solo. Cuando vuelva, revisá que el cambio haya quedado.";

const CHECKING_TEXT = "La placa recibió el cambio. Comprobando cómo quedó…";
export const MANAGED_TEXT = "Esta placa solo obedece a sus administradores, a distancia. Desde acá podés ver cómo está y usar los mensajes, pero no cambiarle nada.";

const UNCONFIRMED_TEXT = "La placa no confirmó el cambio. Reiniciala, volvé a conectarla y fijate si quedó guardado.";
const REJECTED_TEXT = "La placa no aceptó el cambio. Probá de nuevo.";
const CUT_TEXT = "Se desconectó la placa a mitad de un cambio. Volvé a conectarla y fijate qué quedó guardado.";
const OPEN_EDIT_TEXT = "La placa tenía un cambio anterior sin terminar y se está reiniciando para cerrarlo. Cuando vuelva, probá de nuevo.";
const SILENT_TEXT = "La placa dejó de contestar. Tocá Desconectar y volvé a conectarla.";

export function useBoard(connectFn: typeof connectBoard = connectBoard): Board {
  const [state, setStateNow] = useState<BoardState>(initialState);
  /** Estado al día aunque todavía no se haya redibujado. */
  const latest = useRef(state);
  const setState = useCallback((next: BoardState) => { latest.current = next; setStateNow(next); }, []);
  const [loaded, setLoaded] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [wasConnected, setWasConnected] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<Message | undefined>();

  const session = useRef<BoardSession | undefined>(undefined);
  /** Identifica la conexión vigente: los eventos de conexiones viejas se ignoran. */
  const generation = useRef(0);
  /** Hasta cuándo (ms) una desconexión se interpreta como el reinicio por un cambio guardado. */
  const rebootUntil = useRef(0);
  const lostText = useRef(REBOOT_TEXT);
  /** Hay un cambio en curso que no debería reiniciar la placa. */
  const quietSave = useRef(false);
  /** Cambio guardado que falta comparar con lo que la placa cuente al releerla, aunque en el medio se reinicie. */
  const pending = useRef<{ me: number; gen: number; verify: NonNullable<SaveOptions["verify"]>; okText: string; afterReboot?: boolean; checked?: boolean } | undefined>(undefined);
  const cancelAutoReconnect = useRef<() => void>(() => {});

  const [messages, setMessages] = useState<StoredMessage[]>([]);
  /** Historial vigente. `early` junta lo que llega antes de conocer la placa propia y sus canales. */
  const chat = useRef<{ me?: number; list: StoredMessage[]; early: MessageEvent[] }>({ list: [], early: [] });

  const onChat = useCallback((ev: MessageEvent) => {
    const c = chat.current;
    if (c.me === undefined) { c.early.push(ev); return; }
    const list = reduceMessages(c.list, ev.kind === "message" ? { ...ev, message: stampChannel(ev.message, latest.current.channels) } : ev, c.me);
    if (list === c.list) return;
    c.list = list;
    saveMessages(c.me, list);
    setMessages(list);
  }, []);

  const openChat = useCallback((me: number) => {
    if (chat.current.me === me) return;
    const { early } = chat.current;
    const saved = loadMessages(me);
    // Lo guardado antes de la etapa 3 solo tenía el número del canal.
    const list = saved.map((m) => stampChannel(m, latest.current.channels));
    if (list.some((m, i) => m !== saved[i])) saveMessages(me, list);
    chat.current = { me, list, early: [] };
    setMessages(chat.current.list);
    early.forEach(onChat);
  }, [onChat]);

  const closeChat = useCallback(() => {
    // Si se cortó antes de terminar, lo que la placa ya entregó no se pierde.
    const { early } = chat.current;
    if (latest.current.myNodeNum !== undefined && early.length) openChat(latest.current.myNodeNum);
    if (chat.current.me !== undefined) onChat({ kind: "connectionLost" });
    chat.current = { list: [], early: [] };
    setMessages([]);
  }, [onChat, openChat]);

  const checkPending = (afterReboot: boolean) => {
    const p = pending.current;
    const same = p?.gen === generation.current;
    if (same && p?.afterReboot) return;
    // Se comprueba al releerla y, si se reinicia por el cambio, otra vez: hay valores que corrige recién al arrancar.
    if (!same) pending.current = undefined;
    if (!p || p.me !== latest.current.myNodeNum || (!same && p.checked && !afterReboot)) return;
    p.checked = true;
    const problem = p.verify(latest.current);
    setMessage(problem ? { kind: "error", text: problem } : { kind: "info", text: p.okText });
  };

  const start = useCallback(async (deps?: ConnectDeps, afterReboot = false) => {
    cancelAutoReconnect.current();
    const gen = ++generation.current;
    let ready = false;
    rebootUntil.current = 0;
    quietSave.current = false;
    setConnecting(true);
    setMessage(undefined);
    setLoaded(false);
    closeChat();
    setState(initialState);

    const onLost = () => {
      generation.current++;
      const s = session.current;
      session.current = undefined;
      void s?.disconnect();
      setLoaded(false);
      setSaving(false);
      closeChat();
      setState(initialState);
      if (Date.now() < rebootUntil.current) {
        setMessage({ kind: "info", text: lostText.current });
        waitForPort();
      } else {
        setMessage({ kind: "error", text: quietSave.current ? CUT_TEXT : "Se desconectó la placa. Revisá el cable y volvé a conectar." });
      }
    };

    const onEvent = (ev: BoardEvent) => {
      if (gen !== generation.current) return;
      setState(reduce(latest.current, ev));
      if (ev.kind === "message" || ev.kind === "ack") onChat(ev);
      if (ev.kind === "status") {
        const status = reduce(initialState, ev).status;
        if (status === "listo") { ready = true; if (latest.current.myNodeNum !== undefined) openChat(latest.current.myNodeNum); setLoaded(true); setWasConnected(true); checkPending(afterReboot); }
        if (status === "desconectado" && ready) onLost();
      }
    };

    const r = await connectFn(onEvent, deps);
    if (gen !== generation.current) {
      if (r.ok) void r.session.disconnect();
      setConnecting(false);
      return;
    }
    setConnecting(false);
    if (r.ok) {
      session.current = r.session;
      // Si no la toma, el chat usa la hora de la compu: no hace falta avisar.
      setBoardTime(r.session.device).catch(() => {});
    } else {
      generation.current++;
      closeChat();
      setState(initialState);
      if (afterReboot && r.reason === "desconectada") {
        setMessage({ kind: "info", text: REBOOT_TEXT });
        waitForPort();
      } else if (r.reason !== "cancelado") setMessage({ kind: "error", text: r.message });
    }
  }, [connectFn]);

  /** Tras un reinicio esperado, se reconecta cuando el puerto vuelve a aparecer. */
  const waitForPort = () => {
    const serial = (navigator as Navigator & { serial?: EventTarget }).serial;
    if (!serial) return;
    const onConnect = (e: Event) => {
      const port = e.target as SerialPort;
      void start({ createTransport: () => openSerialTransport(port) }, true);
    };
    serial.addEventListener("connect", onConnect);
    cancelAutoReconnect.current = () => {
      serial.removeEventListener("connect", onConnect);
      cancelAutoReconnect.current = () => {};
    };
  };

  const connect = useCallback(() => start(), [start]);

  const disconnect = useCallback(async () => {
    generation.current++;
    pending.current = undefined;
    const s = session.current;
    session.current = undefined;
    setLoaded(false);
    setSaving(false);
    closeChat();
    setState(initialState);
    setMessage({ kind: "info", text: "Listo, desconectaste la placa. Si la volvés a conectar, puede tardar unos 20 segundos en contestar: es normal." });
    await s?.disconnect();
  }, []);

  const save = useCallback(async (action: (device: MeshDevice) => Promise<SaveResult>, okText: string, { reboots = true, edit = reboots, verify, verifyAfterReboot, farewell }: SaveOptions = {}) => {
    const s = session.current;
    if (!s) return false;
    // La placa confirma estos cambios aunque los ignore.
    if (latest.current.settings.security?.isManaged) { setMessage({ kind: "error", text: MANAGED_TEXT }); return false; }
    const gen = generation.current;
    const { myNodeNum: me = 0, rebootCount } = latest.current;
    const closing = !edit && mayHaveOpenEdit(me, rebootCount);
    if (edit) markEdit(me, rebootCount);
    pending.current = undefined;
    setSaving(true);
    setMessage(undefined);
    quietSave.current = !reboots && !closing;
    rebootUntil.current = quietSave.current ? 0 : Infinity;
    lostText.current = (!closing && farewell?.text) || REBOOT_TEXT;
    try {
      if (closing) {
        if ((await closeEdit(s.device)) === "confirmado") clearEdit(me);
        throw new SaveError(OPEN_EDIT_TEXT);
      }
      if (verify) pending.current = { me, gen, verify, okText, afterReboot: verifyAfterReboot };
      const result = await action(s.device);
      if (edit && result === "confirmado") clearEdit(me);
      if (gen !== generation.current) return edit; // se reinició: ya se avisó
      if (result === "confirmado" && farewell) {
        generation.current++;
        session.current = undefined;
        setLoaded(false);
        setSaving(false);
        closeChat();
        setState(initialState);
        setMessage({ kind: "info", text: farewell.text });
        if (farewell.comesBack) waitForPort();
        void s.disconnect();
        return true;
      }
      if (reboots) rebootUntil.current = Date.now() + REBOOT_WINDOW_MS;
      if (result !== "confirmado") pending.current = undefined;
      setMessage(result === "confirmado" ? { kind: "info", text: verifyAfterReboot ? REBOOT_TEXT : verify ? CHECKING_TEXT : okText } : { kind: "error", text: UNCONFIRMED_TEXT });
      if (verifyAfterReboot) return true;
      // Relee la placa para mostrar lo que tiene ahora.
      void s.reload().then((ok) => {
        if (!ok && gen === generation.current) setMessage({ kind: "error", text: SILENT_TEXT });
      });
      return result === "confirmado";
    } catch (e) {
      if (gen !== generation.current) return false;
      pending.current = undefined;
      // Aunque haya fallado, cerrar la edición reinicia la placa.
      if (reboots || closing) rebootUntil.current = Date.now() + REBOOT_WINDOW_MS;
      setMessage({ kind: "error", text: e instanceof SaveError ? e.message : REJECTED_TEXT });
      // Pudo quedar hecho en parte: muestra lo que la placa tiene de verdad.
      void s.reload().catch(() => false);
      return false;
    } finally {
      if (gen === generation.current) { quietSave.current = false; setSaving(false); }
    }
  }, []);

  /** Le pregunta algo a la placa, sin cambiar nada. */
  const ask = useCallback(async <T,>(question: (device: MeshDevice) => Promise<T>): Promise<T> => {
    if (!session.current) throw new Error("No hay una placa conectada");
    return question(session.current.device);
  }, []);

  // Al cerrar la pestaña también hay que avisarle a la placa.
  useEffect(() => {
    const onHide = () => { void session.current?.disconnect(); };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, []);

  const sendText = useCallback((conversation: ConversationId, text: string) => {
    const s = session.current;
    if (!s) return;
    const gen = generation.current;
    const onFail = (id: number, error?: number) => {
      if (gen === generation.current) onChat({ kind: "sendFailed", id, error });
    };
    if (conversation.startsWith("canal:")) {
      const ch = Object.values(latest.current.channels).find((c) => isActive(c) && channelConversation(c) === conversation);
      if (ch) sendMessage(s.device, text, "broadcast", ch.index, onFail);
    } else {
      const num = Number(conversation.slice("nodo:".length));
      const { nodes, myNodeNum = 0 } = latest.current;
      // En modo radioaficionado el firmware no cifra.
      const key = nodes[myNodeNum]?.user?.isLicensed ? undefined : nodes[num]?.user?.publicKey;
      sendMessage(s.device, text, num, nodes[num]?.channel ?? 0, onFail, key?.length ? key : undefined);
    }
  }, [onChat]);

  const markRead = useCallback((conversation: ConversationId) => onChat({ kind: "read", conversation }), [onChat]);
  const clearConversation = useCallback((conversation: ConversationId) => onChat({ kind: "clear", conversation }), [onChat]);

  const toggleFavorite = useCallback(async (num: number) => {
    const s = session.current;
    if (!s || latest.current.settings.security?.isManaged) return;
    const gen = generation.current;
    const favorite = !latest.current.nodes[num]?.isFavorite;
    // Se marca enseguida y se deshace si la placa no acepta.
    const mark = (value: boolean) => setState(reduce(latest.current, { kind: "favorite", num, favorite: value }));
    mark(favorite);
    try {
      await setFavorite(s.device, num, favorite);
    } catch {
      if (gen !== generation.current) return;
      mark(!favorite);
      setMessage({ kind: "error", text: REJECTED_TEXT });
    }
  }, []);

  return { state, loaded, connecting, wasConnected, saving, message, connect, disconnect, save, ask, messages, sendText, markRead, clearConversation, toggleFavorite };
}
