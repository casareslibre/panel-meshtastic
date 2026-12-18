import { useEffect, useRef, useState } from "preact/hooks";
import { mapPoints } from "../domain/mapPoints";
import type { MapHandle } from "./leafletMap";
import { PositionForm, parseCoords, type Coords } from "./PositionForm";
import type { Board } from "./useBoard";

interface Props { board: Board; active: boolean; disabled: boolean; onWrite(num: number): void }

export function MapTab({ board, active, disabled, onWrite }: Props) {
  const { nodes, myNodeNum = 0 } = board.state;
  const boxRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapHandle | undefined>();
  const [failed, setFailed] = useState(false);
  const [coords, setCoords] = useState<Coords>({ lat: "", lon: "" });
  const [opened, setOpened] = useState(active);
  if (active && !opened) setOpened(true);

  useEffect(() => {
    if (!opened) return;
    let closed = false;
    let handle: MapHandle | undefined;
    import("./leafletMap").then(({ createMap }) => {
      if (closed || !boxRef.current) return;
      handle = createMap(boxRef.current, (lat, lon) => setCoords({ lat: lat.toFixed(6), lon: lon.toFixed(6) }));
      setMap(handle);
    }).catch(() => { if (!closed) setFailed(true); });
    return () => { closed = true; handle?.destroy(); };
  }, [opened]);

  const points = active ? mapPoints(nodes, myNodeNum, Date.now()) : [];
  // Solo se redibuja si cambió algo de lo que se ve, no con cada paquete.
  const drawn = JSON.stringify(points.map(({ lastHeard: _, ...p }) => p));
  useEffect(() => { if (active) { map?.resize(); map?.setPoints(points); } }, [map, active, drawn]);
  const at = parseCoords(coords);
  useEffect(() => { map?.setPicked(at); }, [map, at?.[0], at?.[1]]);

  return (
    <>
      <section class="tarjeta" aria-labelledby="t-mapa">
        <h2 id="t-mapa">Mapa de la red</h2>
        {failed ? <p class="aviso">No se pudo cargar el mapa. Revisá internet y recargá la página; abajo podés escribir las coordenadas a mano.</p>
          : <div ref={boxRef} class="mapa" role="application" aria-label="Mapa" />}
        {points.length === 0
          ? <p class="ayuda">Todavía ninguna placa compartió su ubicación. Aparecen solas cuando tu placa las escucha, o marcá la tuya acá abajo.</p>
          : points.some((p) => p.errorDegrees) && <p class="ayuda">El recuadro es el margen: la placa está en algún lugar ahí adentro.</p>}
        {points.length > 0 && (
          <ul class="placas" aria-label="Placas en el mapa">
            {[...points].reverse().map((p) => (
              <li key={p.num}>
                <div class="titulo-chat">
                  <div><strong>{p.name}</strong>{p.mine ? " (la tuya)" : <span class="ayuda"> · {p.lastHeard}</span>}</div>
                  {!p.mine && !nodes[p.num]?.user?.isUnmessagable && <button aria-label={`Mandar mensaje a ${p.name}`} onClick={() => onWrite(p.num)}>Mandar mensaje</button>}
                </div>
              </li>
            ))}
          </ul>
        )}
        <p class="ayuda">Las calles vienen de OpenStreetMap por internet: ese sitio ve qué zona del mapa mirás, pero no qué placas hay ni dónde están.</p>
      </section>
      <PositionForm board={board} disabled={disabled} coords={coords} onCoords={setCoords} />
    </>
  );
}
