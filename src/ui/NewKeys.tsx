import { useState } from "preact/hooks";
import { newKeys } from "../device/actions";
import type { BoardState } from "../device/state";
import { SECTIONS } from "../domain/settings";
import { ConfirmDialog } from "./ConfirmDialog";
import type { Board } from "./useBoard";

const SECURITY = SECTIONS.find((s) => s.id === "security")!;

const changed = (old: Uint8Array = new Uint8Array()) => ({ settings }: BoardState) => {
  const now: Uint8Array | undefined = settings.security?.publicKey;
  return now?.length === 32 && now.some((b, i) => b !== old[i]) ? undefined : "La placa no cambió sus claves. Probá de nuevo.";
};

export function NewKeys({ board, disabled }: { board: Board; disabled: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const { settings, loraConfig, nodes, myNodeNum = 0 } = board.state;
  // Sin región o en modo radioaficionado, la placa borra las claves pero no genera otras.
  const unable = !loraConfig?.region ? "Primero elegí la región en Mi placa." : nodes[myNodeNum]?.user?.isLicensed ? "En modo radioaficionado la placa no usa claves." : undefined;
  if (!settings.security) return null;
  return (
    <div class="campo">
      <h3>Claves de la placa</h3>
      <p class="ayuda">Con ellas se cifran los mensajes directos. Cambialas solo si creés que alguien las copió. {unable}</p>
      <div class="acciones"><button disabled={disabled || !!unable} onClick={() => setConfirming(true)}>Generar claves nuevas</button></div>
      {confirming && (
        <ConfirmDialog title="¿Generar claves nuevas?" confirmText="Sí, generar" onCancel={() => setConfirming(false)}
          consequence="Las claves de ahora se pierden. Las placas que ya te conocen no van a poder cifrarte mensajes directos hasta que borren tu placa de su lista y la vuelvan a encontrar. Y si desde esta placa manejás otras a distancia, perdés ese permiso. La placa se reinicia."
          onConfirm={() => { setConfirming(false); void board.save((d) => newKeys(d, SECURITY, settings.security), "Listo: la placa tiene claves nuevas.", { edit: false, verifyAfterReboot: true, verify: changed(settings.security.publicKey) }); }} />
      )}
    </div>
  );
}
