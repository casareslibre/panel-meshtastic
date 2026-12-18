import { useState } from "preact/hooks";
import { Protobuf } from "@meshtastic/core";
import { saveRegion } from "../device/actions";
import { regionLabel } from "../domain/describe";
import { CASARES_LIBRE, type NetworkProfile } from "../domain/network";
import { ConfirmDialog } from "./ConfirmDialog";
import type { Board } from "./useBoard";

const Region = Protobuf.Config.Config_LoRaConfig_RegionCode;
const REGIONS = Object.values(Region).filter((v): v is number => typeof v === "number" && v !== Region.UNSET);

export function RegionForm({ board, disabled, profile = CASARES_LIBRE }: { board: Board; disabled: boolean; profile?: NetworkProfile }) {
  const lora = board.state.loraConfig;
  const [edited, setEdited] = useState<number | undefined>();
  const [confirming, setConfirming] = useState(false);
  if (!lora) return null;
  const selected = edited ?? lora.region;

  const save = async () => {
    setConfirming(false);
    const ok = await board.save((d) => saveRegion(d, lora, selected), `Guardado: ${regionLabel(selected)}. Si la placa se reinicia, es normal.`);
    if (ok) setEdited(undefined);
  };

  return (
    <section class="tarjeta" aria-labelledby="t-region">
      <h2 id="t-region">Región de radio</h2>
      <label for="region">Región <span class="tecnico">region</span></label>
      <select id="region" value={String(selected)} onChange={(e) => setEdited(Number(e.currentTarget.value))}>
        {lora.region === Region.UNSET && <option value={String(Region.UNSET)}>Elegí una región</option>}
        {REGIONS.map((r) => <option key={r} value={String(r)}>{regionLabel(r)}</option>)}
      </select>
      <p class="ayuda">Define en qué frecuencias habla la placa. La red CasaresLibre usa {regionLabel(profile.region)}: todas tienen que usar la misma.</p>
      <div class="acciones">
        <button class="principal" disabled={disabled || selected === lora.region} onClick={() => setConfirming(true)}>Guardar</button>
      </div>
      {confirming && (
        <ConfirmDialog title="¿Cambiar la región?" before={regionLabel(lora.region)} after={regionLabel(selected)}
          consequence="Si las demás placas no cambian también, esta placa deja de comunicarse con la red."
          onConfirm={save} onCancel={() => setConfirming(false)} />
      )}
    </section>
  );
}
