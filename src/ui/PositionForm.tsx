import { useState } from "preact/hooks";
import { clearPosition, savePosition, saveSharing, type Sharing } from "../device/actions";
import { isActive } from "../domain/channels";
import { validCoords } from "../domain/mapPoints";
import { isPublicChannel } from "../domain/network";
import { ConfirmDialog } from "./ConfirmDialog";
import type { Board } from "./useBoard";

const OPTIONS: { value: Sharing; label: string; help: string }[] = [
  { value: 0, label: "No compartirla", help: "Queda solo en tu placa. Igual vas a ver las distancias." },
  { value: 13, label: "Aproximada (unos 3 km)", help: "Las demás ven la zona, no el lugar." },
  { value: 15, label: "Por barrio (unos 700 m)", help: "Las demás ven más o menos por dónde estás." },
  { value: 32, label: "Exacta", help: "Conviene solo para nodos fijos, no para tu casa." },
];

export interface Coords { lat: string; lon: string }
const number = (s: string) => (s.trim() ? Number(s.trim().replace(",", ".")) : NaN);

export function parseCoords({ lat, lon }: Coords): [number, number] | undefined {
  const at: [number, number] = [number(lat), number(lon)];
  return validCoords(...at) ? at : undefined;
}

interface Props { board: Board; disabled: boolean; coords: Coords; onCoords(c: Coords): void }

export function PositionForm({ board, disabled, coords, onCoords }: Props) {
  const { state } = board;
  const { primaryChannel, myNodeNum = 0 } = state;
  const located = !!state.nodes[myNodeNum]?.position?.latitudeI;
  const now = primaryChannel?.settings?.moduleSettings?.positionPrecision ?? 0;
  // Si ya había elegido, se respeta: volver a guardar no empieza a compartirla.
  const initial: Sharing = located ? (OPTIONS.find((o) => o.value === now)?.value ?? 13) : 13;
  const [chosen, setChosen] = useState<Sharing | undefined>();
  const [confirming, setConfirming] = useState<"guardar" | "quitar" | undefined>();
  const sharing = chosen ?? initial;
  const at = parseCoords(coords);
  const typed = !!(coords.lat.trim() && coords.lon.trim());
  const option = OPTIONS.find((o) => o.value === sharing)!;
  const readers = primaryChannel && !isPublicChannel(primaryChannel) ? "la pueden leer las placas que tengan su clave" : "la puede leer cualquiera que tenga una placa Meshtastic cerca";
  const others = Object.values(state.channels).filter((c) => isActive(c) && c !== primaryChannel && c.index !== primaryChannel?.index && c.settings?.moduleSettings?.positionPrecision).map((c) => c.settings?.name || `Canal ${c.index}`);
  const stops = others.length ? ` Deja de compartirse en: ${others.join(", ")}.` : "";

  const channels = Object.values(state.channels);
  // También se puede cambiar solo lo que ven las demás.
  const onlySharing = !typed && chosen !== undefined && chosen !== now;

  const save = async () => {
    setConfirming(undefined);
    const ok = at ? await board.save((d) => savePosition(d, channels, at[0], at[1], sharing), "Listo: tu placa ya sabe dónde está.", { reboots: false })
      : await board.save((d) => saveSharing(d, channels, sharing), "Listo: cambiaste lo que ven las demás placas.", { reboots: false });
    if (ok) { onCoords({ lat: "", lon: "" }); setChosen(undefined); }
  };

  return (
    <section class="tarjeta" aria-labelledby="t-ubicacion">
      <h2 id="t-ubicacion">Dónde está mi placa</h2>
      <p class="ayuda">Tocá el mapa en el lugar donde está, o escribí las coordenadas. No se manda nada hasta que guardes.</p>
      <div class="coordenadas">
        <div><label for="lat">Latitud</label><input id="lat" type="text" inputMode="decimal" autocomplete="off" value={coords.lat} onInput={(e) => onCoords({ ...coords, lat: e.currentTarget.value })} /></div>
        <div><label for="lon">Longitud</label><input id="lon" type="text" inputMode="decimal" autocomplete="off" value={coords.lon} onInput={(e) => onCoords({ ...coords, lon: e.currentTarget.value })} /></div>
      </div>
      {typed && !at && <p class="error-campo">Esas coordenadas no existen. Para Carlos Casares son parecidas a -35.62 y -61.36.</p>}
      <fieldset class="campo">
        <legend>Qué ven las demás placas</legend>
        {OPTIONS.map((o) => (
          <label key={o.value} class="opcion">
            <input type="radio" name="compartir" checked={sharing === o.value} onChange={() => setChosen(o.value)} />
            <span><strong>{o.label}</strong>{o.value === 13 && <> <span class="recomendada">Recomendada</span></>}<br /><span class="ayuda">{o.help}</span></span>
          </label>
        ))}
      </fieldset>
      <div class="acciones">
        <button class="principal" disabled={disabled || !(at || onlySharing)} onClick={() => setConfirming("guardar")}>Guardar ubicación</button>
        {located && <button disabled={disabled} onClick={() => setConfirming("quitar")}>Quitar ubicación</button>}
      </div>
      {confirming === "guardar" && (
        <ConfirmDialog title={at ? "¿Guardar esta ubicación?" : "¿Cambiar lo que ven las demás?"} confirmText="Sí, guardar"
          consequence={(at ? `Lugar: ${at.join(", ")}. ` : "") + (sharing === 0
            ? `No se manda a las demás placas.${stops}`
            : `${option.label}: se manda ${at ? "ahora y " : ""}cada tanto por el canal general, y ${readers}.${stops}`)}
          onCancel={() => setConfirming(undefined)} onConfirm={() => void save()} />
      )}
      {confirming === "quitar" && (
        <ConfirmDialog title="¿Quitar la ubicación de tu placa?" confirmText="Sí, quitar"
          consequence="Deja de mandarla y de compartirse en todos los canales. Las demás placas pueden seguir mostrando la última que recibieron."
          onCancel={() => setConfirming(undefined)} onConfirm={() => { setConfirming(undefined); void board.save((d) => clearPosition(d, channels), "Listo: tu placa ya no tiene ubicación.", { reboots: false }); }} />
      )}
    </section>
  );
}
