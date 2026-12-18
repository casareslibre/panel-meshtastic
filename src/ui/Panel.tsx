import { useEffect, useState } from "preact/hooks";
import { rebootBoard } from "../device/actions";
import { unread } from "../device/messages";
import { ConfirmDialog } from "./ConfirmDialog";
import { MessageBox } from "./ConnectScreen";
import { Messages } from "./Messages";
import { NamesForm } from "./NamesForm";
import { Nodes } from "./Nodes";
import { RegionForm } from "./RegionForm";
import { RoleWizard } from "./RoleWizard";
import { Summary } from "./Summary";
import { Tabs } from "./Tabs";
import type { Board } from "./useBoard";
import type { TabId, View } from "./view";

export function Panel({ board, view, setView }: { board: Board; view: View; setView(patch: (v: View) => Partial<View>): void }) {
  const [confirming, setConfirming] = useState(false);
  const { tab } = view;
  /** Sube cada vez que hay que dejar el cursor en el mensaje. */
  const [focusRequest, setFocusRequest] = useState(0);
  const waiting = Object.values(unread(board.messages, board.state.myNodeNum ?? 0)).reduce((a, b) => a + b, 0);
  useEffect(() => {
    document.title = waiting ? `(${waiting}) Panel Meshtastic` : "Panel Meshtastic";
    return () => { document.title = "Panel Meshtastic"; };
  }, [waiting]);
  const disabled = board.saving || board.state.status !== "listo";
  return (
    <>
      <Tabs<TabId> current={tab} onSelect={(id) => setView(() => ({ tab: id }))} tabs={[{ id: "placa", label: "Mi placa" }, { id: "mensajes", label: "Mensajes", badge: waiting }, { id: "placas", label: "Placas" }]} />
      <div class="mensajes">
        {board.saving ? <p class="mensaje info" role="status">Guardando en la placa…</p> : <MessageBox message={board.message} />}
      </div>
      {/* Las hojas quedan montadas para no perder lo que se estaba escribiendo. */}
      <div id="hoja-mensajes" role="tabpanel" aria-labelledby="pestana-mensajes" hidden={tab !== "mensajes"}>
        <Messages board={board} active={tab === "mensajes"} view={view} focusRequest={focusRequest} onSelect={(conversation) => setView(() => ({ conversation }))}
          onDraft={(c, text) => setView((v) => ({ drafts: { ...v.drafts, [c]: text } }))} />
      </div>
      <div id="hoja-placas" role="tabpanel" aria-labelledby="pestana-placas" hidden={tab !== "placas"}>
        <Nodes board={board} active={tab === "placas"} disabled={disabled} onWrite={(num) => { setView(() => ({ tab: "mensajes", conversation: `nodo:${num}` })); setFocusRequest((n) => n + 1); }} />
      </div>
      <div id="hoja-placa" role="tabpanel" aria-labelledby="pestana-placa" hidden={tab !== "placa"}>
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
      </div>
      {confirming && (
        <ConfirmDialog title="¿Reiniciar la placa?" confirmText="Sí, reiniciar"
          consequence="Se corta la conexión un momento y después vuelve sola."
          onCancel={() => setConfirming(false)}
          onConfirm={() => { setConfirming(false); void board.save(rebootBoard, "Listo: la placa se reinicia en unos segundos."); }} />
      )}
    </>
  );
}
