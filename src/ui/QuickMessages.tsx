import { useEffect, useState } from "preact/hooks";
import { QUICK_BYTES, readQuickMessages, saveQuickMessages } from "../device/actions";
import type { Board } from "./useBoard";

/** Los textos de los mensajes rápidos: la placa no los manda al conectar, hay que pedírselos. */
interface Props { board: Board; disabled: boolean; /** Lo que se estaba escribiendo. */ draft?: string; onDraft(text?: string): void }

export function QuickMessages({ board, disabled, draft, onDraft }: Props) {
  const [saved, setSaved] = useState<string | undefined>();
  const text = draft ?? saved ?? "";
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const me = board.state.myNodeNum;

  useEffect(() => {
    let live = true;
    setFailed(false);
    board.ask(readQuickMessages).then(
      (list) => { if (live) setSaved(list.join("\n")); },
      () => { if (live) setFailed(true); },
    );
    return () => { live = false; };
  }, [me, attempt]);

  const list = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const bytes = new TextEncoder().encode(list.join("|")).length;
  const error = list.some((l) => l.includes("|")) ? "Los mensajes no pueden llevar el signo |."
    : bytes > QUICK_BYTES ? "No entran todos: sacá alguno o hacelos más cortos."
    : !list.length ? "Dejá al menos uno: la placa no acepta la lista vacía." : undefined;

  const save = async () => {
    if (await board.save((d) => saveQuickMessages(d, list), "Guardado: tus mensajes rápidos ya están en la placa.", { reboots: false })) { setSaved(list.join("\n")); onDraft(undefined); }
  };

  if (failed) return <p class="aviso">La placa no contestó cuáles son los mensajes. <button onClick={() => setAttempt((n) => n + 1)}>Probar de nuevo</button></p>;
  if (saved === undefined) return <p class="ayuda" role="status">Pidiéndole los mensajes a la placa…</p>;
  return (
    <div class="campo">
      <label for="rapidos">Mensajes, uno por renglón</label>
      <textarea id="rapidos" rows={6} value={text} disabled={disabled} aria-describedby="rapidos-ayuda" aria-invalid={!!error && text !== saved} onInput={(e) => onDraft(e.currentTarget.value)} />
      <div id="rapidos-ayuda">
        <p class="ayuda">Por ejemplo: «Llegué bien», «Voy para allá». Usaste {bytes} de {QUICK_BYTES}.</p>
        {error && text !== saved && <p class="error-campo">{error}</p>}
      </div>
      <div class="acciones"><button class="principal" disabled={disabled || !!error || list.join("\n") === saved} onClick={save}>Guardar mensajes</button></div>
    </div>
  );
}
