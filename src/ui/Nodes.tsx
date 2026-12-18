import { useEffect, useState } from "preact/hooks";
import { describeBattery } from "../domain/describe";
import { describeDistance, describeHops, describeLastHeard, describeSignal, distanceKm, nodeName, sortNodes } from "../domain/nodes";
import { RouteDialog } from "./RouteDialog";
import type { Board } from "./useBoard";

const REFRESH_MS = 30_000;
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function useNow(): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), REFRESH_MS);
    return () => clearInterval(t);
  }, []);
  return now;
}

export function Nodes({ board, active, disabled, onWrite }: { board: Board; active: boolean; disabled: boolean; onWrite(num: number): void }) {
  const now = useNow();
  const [search, setSearch] = useState("");
  const [tracing, setTracing] = useState<number | undefined>();
  const [askedAt, setAskedAt] = useState(0);
  if (!active) return null; // con muchas placas, redibujarla oculta hace lento al resto
  const { nodes, myNodeNum = 0, rssi } = board.state;
  const all = sortNodes(Object.values(nodes), myNodeNum);
  const shown = all.filter((n) => plain(`${nodeName(n.num, n)} ${n.user?.shortName ?? ""}`).includes(plain(search.trim())));
  const here = nodes[myNodeNum]?.position;
  const located = distanceKm(here, here) !== undefined;

  return (
    <section class="tarjeta" aria-labelledby="t-placas">
      <h2 id="t-placas">Placas de la red</h2>
      {all.length === 0 ? (
        <p class="ayuda">Todavía no escuchó a ninguna otra placa. Puede tardar un rato: probá cerca de una ventana y revisá que la antena esté bien puesta.</p>
      ) : (
        <>
          <div class="campo">
            <label for="buscar">Buscar placa</label>
            <input id="buscar" type="text" value={search} onInput={(e) => setSearch(e.currentTarget.value)} />
          </div>
          {!located && <p class="ayuda">Tu placa no tiene ubicación, así que no se pueden calcular las distancias. Podés marcarla en la pestaña Mapa.</p>}
          {shown.length === 0 && <p>Ninguna placa coincide con la búsqueda.</p>}
          <ul class="placas">
            {shown.map((n) => {
              const name = nodeName(n.num, n);
              // La placa manda SNR 0 cuando no lo midió.
              const signal = describeSignal({ snr: n.snr || undefined, rssi: rssi[n.num], hops: n.hopsAway, viaMqtt: n.viaMqtt });
              return (
                <li key={n.num}>
                  <div class="titulo-chat">
                    <h3>{name}</h3>
                    <button class="estrella" aria-pressed={!!n.isFavorite} aria-label={`Favorita: ${name}`} title={n.isFavorite ? "Sacar de favoritas" : "Marcar como favorita"} disabled={disabled} onClick={() => void board.toggleFavorite(n.num)}>
                      {n.isFavorite ? "★" : "☆"}
                    </button>
                  </div>
                  <dl>
                    {n.user?.shortName && <><dt>Nombre corto</dt><dd>{n.user.shortName}</dd></>}
                    <dt>Escuchada</dt><dd>{describeLastHeard(n.lastHeard, now)}</dd>
                    <dt>Señal</dt><dd><span>{signal.word}</span> {signal.detail && <span class="tecnico">{signal.detail}</span>}</dd>
                    <dt>Camino</dt><dd>{describeHops(n.hopsAway, n.viaMqtt)}</dd>
                    {located && <><dt>Distancia</dt><dd>{describeDistance(distanceKm(here, n.position))}</dd></>}
                    {!!n.deviceMetrics?.batteryLevel && <><dt>Batería</dt><dd>{describeBattery({ level: n.deviceMetrics.batteryLevel, voltage: n.deviceMetrics.voltage ?? 0 })}</dd></>}
                  </dl>
                  <div class="acciones">
                    {!n.user?.isUnmessagable && <button aria-label={`Mandar mensaje a ${name}`} onClick={() => onWrite(n.num)}>Mandar mensaje</button>}
                    <button aria-label={`Ver por dónde llega a ${name}`} disabled={disabled} onClick={() => setTracing(n.num)}>Ver por dónde llega</button>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {tracing !== undefined && <RouteDialog board={board} num={tracing} lastAt={askedAt} onAsk={setAskedAt} onClose={() => setTracing(undefined)} />}
    </section>
  );
}
