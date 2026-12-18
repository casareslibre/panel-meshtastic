import { useState } from "preact/hooks";
import { rebootBoard } from "../device/actions";
import { ConfirmDialog } from "./ConfirmDialog";
import { MessageBox } from "./ConnectScreen";
import { NamesForm } from "./NamesForm";
import { RegionForm } from "./RegionForm";
import { RoleWizard } from "./RoleWizard";
import { Summary } from "./Summary";
import type { Board } from "./useBoard";

export function Panel({ board }: { board: Board }) {
  const [confirming, setConfirming] = useState(false);
  const disabled = board.saving || board.state.status !== "listo";
  return (
    <>
      <div class="mensajes">
        {board.saving ? <p class="mensaje info" role="status">Guardando en la placa…</p> : <MessageBox message={board.message} />}
      </div>
      <Summary state={board.state} />
      <RoleWizard board={board} disabled={disabled} />
      <NamesForm board={board} disabled={disabled} />
      <RegionForm board={board} disabled={disabled} />
      <section class="tarjeta" aria-labelledby="t-reinicio">
        <h2 id="t-reinicio">Reiniciar</h2>
        <p class="ayuda">Si algo quedó trabado, reiniciarla suele arreglarlo. No se borra nada.</p>
        <div class="acciones">
          <button disabled={disabled} onClick={() => setConfirming(true)}>Reiniciar placa</button>
        </div>
      </section>
      {confirming && (
        <ConfirmDialog title="¿Reiniciar la placa?" confirmText="Sí, reiniciar"
          consequence="Se corta la conexión un momento y después vuelve sola."
          onCancel={() => setConfirming(false)}
          onConfirm={() => { setConfirming(false); void board.save(rebootBoard, "Listo: la placa se reinicia en unos segundos."); }} />
      )}
    </>
  );
}
