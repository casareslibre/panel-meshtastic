import type { BoardState } from "../device/state";
import { describeBattery, describeChannelUse } from "../domain/describe";
import { FLASHER_URL, isFirmwareSupported } from "../domain/firmware";
import { CASARES_LIBRE, checkNetwork, type Mismatch, type NetworkProfile } from "../domain/network";
import { roleLabel, roleTechName } from "../domain/roles";

export const FIELD: Record<Mismatch["field"], string> = { region: "Región", modemPreset: "Modo de radio", hopLimit: "Saltos", frequency: "Frecuencia", channel: "Canal principal" };

export function Summary({ state, profile = CASARES_LIBRE }: { state: BoardState; profile?: NetworkProfile }) {
  const diffs = state.loraConfig && state.primaryChannel ? checkNetwork(state.loraConfig, state.primaryChannel, profile) : undefined;
  const role = state.deviceConfig?.role;
  return (
    <section class="tarjeta" aria-labelledby="t-resumen">
      <h2 id="t-resumen">Tu placa</h2>
      <dl>
        <dt>Nombre</dt><dd><strong>{state.owner?.longName ?? "Sin nombre"}</strong>{state.owner && <> · <span>{state.owner.shortName}</span></>}</dd>
        <dt>Se usa como</dt><dd>{role === undefined ? "Sin datos" : <>{roleLabel(role)} <span class="tecnico">rol {roleTechName(role)}</span></>}</dd>
        <dt>Batería</dt><dd>{describeBattery(state.battery)}</dd>
        <dt>Alcance</dt><dd>{state.nodeCount === 1 ? "Todavía no ve otras placas" : `Ve ${state.nodeCount} placas (contando esta)`}</dd>
        <dt>Tránsito</dt><dd>{describeChannelUse(state.channelUtilization)}</dd>
        <dt>Modelo</dt><dd><span class="tecnico">{state.metadata?.hwModel ?? "Sin datos"}</span></dd>
        <dt>Firmware</dt><dd>{state.metadata?.firmwareVersion ?? "Sin datos"}</dd>
      </dl>
      {!diffs && <p class="aviso">No pudimos comprobar si está configurada para la red CasaresLibre: la placa no mandó todos los datos.</p>}
      {diffs && diffs.length === 0 && <p class="mensaje info">Configurada para la red CasaresLibre ✓</p>}
      {diffs && diffs.length > 0 && (
        <div class="aviso">
          <strong>No coincide con la red CasaresLibre.</strong> Así no se va a comunicar bien con las demás placas:
          <ul>{diffs.map((d) => <li key={d.field}>{FIELD[d.field]}: tiene {d.actual}, la red usa {d.expected}.</li>)}</ul>
        </div>
      )}
      {state.metadata && !isFirmwareSupported(state.metadata.firmwareVersion) && (
        <p class="aviso">
          El programa interno de la placa (firmware) es viejo y algunas cosas pueden fallar. Podés actualizarlo en{" "}
          <a href={FLASHER_URL} target="_blank" rel="noreferrer">flasher.meshtastic.org</a>.
        </p>
      )}
    </section>
  );
}
