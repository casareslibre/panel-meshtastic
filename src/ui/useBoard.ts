import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import type { MeshDevice } from "@meshtastic/core";
import { sendMessage, setBoardTime, setFavorite, type SaveResult } from "../device/actions";
import { connectBoard, type BoardSession, type ConnectDeps } from "../device/connection";
import { reduceMessages, type ConversationId, type MessageEvent, type StoredMessage } from "../device/messages";
import { loadMessages, saveMessages } from "../device/messageStore";
import { initialState, reduce, type BoardEvent, type BoardState } from "../device/state";
import { openSerialTransport } from "../device/serialTransport";

export interface Message { kind: "error" | "info"; text: string }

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
  save(action: (device: MeshDevice) => Promise<SaveResult>, okText: string): Promise<boolean>;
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

const UNCONFIRMED_TEXT = "La placa no confirmó el cambio. Reiniciala, volvé a conectarla y fijate si quedó guardado.";
const REJECTED_TEXT = "La placa no aceptó el cambio. Probá de nuevo.";
const SILENT_TEXT = "La placa dejó de contestar. Tocá Desconectar y volvé a conectarla.";

export function useBoard(connectFn: typeof connectBoard = connectBoard): Board {
  const [state, setState] = useState<BoardState>(initialState);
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
  const cancelAutoReconnect = useRef<() => void>(() => {});

  const [messages, setMessages] = useState<StoredMessage[]>([]);
  /** Historial vigente. `early` junta lo que llega antes de saber cuál es la placa propia. */
  const chat = useRef<{ me?: number; list: StoredMessage[]; early: MessageEvent[] }>({ list: [], early: [] });

  const onChat = useCallback((ev: MessageEvent) => {
    const c = chat.current;
    if (c.me === undefined) { c.early.push(ev); return; }
    const list = reduceMessages(c.list, ev, c.me);
    if (list === c.list) return;
    c.list = list;
    saveMessages(c.me, list);
    setMessages(list);
  }, []);

  const openChat = useCallback((me: number) => {
    if (chat.current.me === me) return;
    const { early } = chat.current;
    chat.current = { me, list: loadMessages(me), early: [] };
    setMessages(chat.current.list);
    early.forEach(onChat);
  }, [onChat]);

  const closeChat = useCallback(() => {
    if (chat.current.me !== undefined) onChat({ kind: "connectionLost" });
    chat.current = { list: [], early: [] };
    setMessages([]);
  }, [onChat]);

  const start = useCallback(async (deps?: ConnectDeps, afterReboot = false) => {
    cancelAutoReconnect.current();
    const gen = ++generation.current;
    let ready = false;
    rebootUntil.current = 0;
    setConnecting(true);
    setMessage(undefined);
    setLoaded(false);
    setState(initialState);
    closeChat();

    const onLost = () => {
      generation.current++;
      const s = session.current;
      session.current = undefined;
      void s?.disconnect();
      setLoaded(false);
      setSaving(false);
      setState(initialState);
      closeChat();
      if (Date.now() < rebootUntil.current) {
        setMessage({ kind: "info", text: REBOOT_TEXT });
        waitForPort();
      } else {
        setMessage({ kind: "error", text: "Se desconectó la placa. Revisá el cable y volvé a conectar." });
      }
    };

    const onEvent = (ev: BoardEvent) => {
      if (gen !== generation.current) return;
      setState((s) => reduce(s, ev));
      if (ev.kind === "myNodeInfo") openChat(ev.info.myNodeNum);
      if (ev.kind === "message" || ev.kind === "ack") onChat(ev);
      if (ev.kind === "status") {
        const status = reduce(initialState, ev).status;
        if (status === "listo") { ready = true; setLoaded(true); setWasConnected(true); }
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
    const s = session.current;
    session.current = undefined;
    setLoaded(false);
    setSaving(false);
    setState(initialState);
    closeChat();
    setMessage({ kind: "info", text: "Listo, desconectaste la placa. Si la volvés a conectar, puede tardar unos 20 segundos en contestar: es normal." });
    await s?.disconnect();
  }, []);

  const save = useCallback(async (action: (device: MeshDevice) => Promise<SaveResult>, okText: string) => {
    const s = session.current;
    if (!s) return false;
    const gen = generation.current;
    setSaving(true);
    setMessage(undefined);
    rebootUntil.current = Infinity;
    try {
      const result = await action(s.device);
      if (gen !== generation.current) return true; // se reinició: ya se avisó
      rebootUntil.current = Date.now() + REBOOT_WINDOW_MS;
      setMessage(result === "confirmado" ? { kind: "info", text: okText } : { kind: "error", text: UNCONFIRMED_TEXT });
      // Relee la placa para mostrar lo que tiene ahora.
      void s.reload().then((ok) => {
        if (!ok && gen === generation.current) setMessage({ kind: "error", text: SILENT_TEXT });
      });
      return true;
    } catch {
      if (gen !== generation.current) return false;
      rebootUntil.current = 0;
      setMessage({ kind: "error", text: REJECTED_TEXT });
      return false;
    } finally {
      if (gen === generation.current) setSaving(false);
    }
  }, []);

  // Al cerrar la pestaña también hay que avisarle a la placa.
  useEffect(() => {
    const onHide = () => { void session.current?.disconnect(); };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, []);

  const latest = useRef(state);
  latest.current = state;

  const sendText = useCallback((conversation: ConversationId, text: string) => {
    const s = session.current;
    if (!s) return;
    const gen = generation.current;
    const [kind, n] = conversation.split(":");
    const num = Number(n);
    const onFail = (id: number, error?: number) => {
      if (gen === generation.current) onChat({ kind: "sendFailed", id, error });
    };
    if (kind === "canal") sendMessage(s.device, text, "broadcast", num, onFail);
    else {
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
    if (!s) return;
    const gen = generation.current;
    const favorite = !latest.current.nodes[num]?.isFavorite;
    // Se marca enseguida y se deshace si la placa no acepta.
    const mark = (value: boolean) => setState((st) => reduce(st, { kind: "favorite", num, favorite: value }));
    mark(favorite);
    try {
      await setFavorite(s.device, num, favorite);
    } catch {
      if (gen !== generation.current) return;
      mark(!favorite);
      setMessage({ kind: "error", text: REJECTED_TEXT });
    }
  }, []);

  return { state, loaded, connecting, wasConnected, saving, message, connect, disconnect, save, messages, sendText, markRead, clearConversation, toggleFavorite };
}
