import { useEffect, useState } from "preact/hooks";
import { requestRoute } from "../device/actions";
import { describeSignal, nodeName } from "../domain/nodes";
import { readRoute, type Hop } from "../domain/route";
import { Modal } from "./Modal";
import type { Board } from "./useBoard";

/** La placa descarta los pedidos con menos de 30 segundos, contados desde que los recibe. */
const PAUSE_MS = 32_000;

interface Props { board: Board; num: number; /** Cuándo salió el último pedido, a cualquier placa. */ lastAt: number; onAsk(at: number): void; onClose(): void }

type Result = { kind: "nada" } | { kind: "preguntando" } | { kind: "ruta"; there: Hop[]; back: Hop[] } | { kind: "sin-respuesta" } | { kind: "error" };

export function RouteDialog({ board, num, lastAt, onAsk, onClose }: Props) {
  const { nodes, myNodeNum: me = 0 } = board.state;
  const [result, setResult] = useState<Result>({ kind: "nada" });
  const [now, setNow] = useState(Date.now());
  const [live] = useState({ current: true });
  const wait = Math.ceil((lastAt + PAUSE_MS - now) / 1000);
  const name = nodeName(num, nodes[num]);

  const ask = async () => {
    onAsk(Date.now());
    setNow(Date.now());
    setResult({ kind: "preguntando" });
    let next: Result;
    try {
      const r = await board.ask((d) => requestRoute(d, num, nodes[num]?.channel ?? 0));
      next = r ? { kind: "ruta", ...readRoute(me, num, r) } : { kind: "sin-respuesta" };
    } catch {
      next = { kind: "error" };
    }
    if (live.current) setResult(next);
  };

  useEffect(() => {
    if (wait <= 0) void ask();
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => { live.current = false; clearInterval(t); };
  }, []);

  const stop = (h: Hop) => (h.num === undefined ? "Una placa que no se identificó" : h.num === me ? "Tu placa" : nodeName(h.num, nodes[h.num]));
  const chain = (title: string, start: number, hops: Hop[]) => (
    <>
      <h3>{title}</h3>
      <ol class="ruta">
        <li>{stop({ num: start })}</li>
        {hops.map((h, i) => {
          const signal = describeSignal({ snr: h.snr });
          return <li key={i}>{stop(h)} <span class="ayuda">Señal: {signal.word}</span> {signal.detail && <span class="tecnico">{signal.detail}</span>}</li>;
        })}
      </ol>
    </>
  );

  return (
    <Modal title={`Por dónde llega a ${name}`} onClose={onClose}>
      <div aria-live="polite">
        {result.kind === "nada" && <p class="ayuda">La placa deja preguntar una vez cada 30 segundos.</p>}
        {result.kind === "preguntando" && <p>Preguntando… Puede tardar hasta un minuto.</p>}
        {result.kind === "ruta" && <>{chain("De ida", me, result.there)}{result.back.length > 0 ? chain("De vuelta", num, result.back) : <p class="ayuda">No contó por dónde volvió la respuesta.</p>}</>}
        {result.kind === "sin-respuesta" && <p class="aviso">No llegó respuesta. Eso no quiere decir que esté apagada: puede estar lejos, o haberse perdido el pedido o la respuesta.</p>}
        {result.kind === "error" && <p class="aviso">Tu placa no pudo mandar el pedido. Probá de nuevo en un rato.</p>}
      </div>
      <div class="acciones">
        <button data-inicial onClick={onClose}>Cerrar</button>
        {result.kind !== "preguntando" && (
          <button class="principal" disabled={wait > 0} onClick={() => void ask()}>
            {result.kind === "nada" ? "Preguntar" : "Preguntar de nuevo"}{wait > 0 && ` (en ${wait} s)`}
          </button>
        )}
      </div>
    </Modal>
  );
}
