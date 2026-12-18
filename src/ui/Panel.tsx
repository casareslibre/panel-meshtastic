import { useEffect, useState } from "preact/hooks";
import { rebootBoard } from "../device/actions";
import { unread } from "../device/messages";
import type { SharedNetwork } from "../domain/channelLink";
import type { NetworkProfile } from "../domain/network";
import { Channels } from "./Channels";
import { ConfirmDialog } from "./ConfirmDialog";
import { MapTab } from "./MapTab";
import { MessageBox } from "./ConnectScreen";
import { Messages } from "./Messages";
import { NamesForm } from "./NamesForm";
import { Nodes } from "./Nodes";
import { RegionForm } from "./RegionForm";
import { RoleWizard } from "./RoleWizard";
import { Settings } from "./Settings";
import { Summary } from "./Summary";
import { Tabs } from "./Tabs";
import { MANAGED_TEXT, type Board } from "./useBoard";
import type { TabId, View } from "./view";

interface Props {
  board: Board;
  view: View;
  setView(patch: (v: View) => Partial<View>): void;
  /** Red recibida por link, pendiente de aceptar. */
  shared?: SharedNetwork;
  onShared(n: SharedNetwork | undefined): void;
  profile: NetworkProfile;
  onProfile(p: NetworkProfile): void;
}

export function Panel({ board, view, setView, shared, onShared, profile, onProfile }: Props) {
  const [confirming, setConfirming] = useState(false);
  const { tab } = view;
  /** Sube cada vez que hay que dejar el cursor en el mensaje. */
  const [focusRequest, setFocusRequest] = useState(0);
  const waiting = Object.values(unread(board.messages, board.state.myNodeNum ?? 0)).reduce((a, b) => a + b, 0);
  useEffect(() => {
    document.title = waiting ? `(${waiting}) Panel Meshtastic` : "Panel Meshtastic";
    return () => { document.title = "Panel Meshtastic"; };
  }, [waiting]);
  const writeTo = (num: number) => { setView(() => ({ tab: "mensajes", conversation: `nodo:${num}` })); setFocusRequest((n) => n + 1); };
  const managed = !!board.state.settings.security?.isManaged;
  const disabled = managed || board.saving || board.state.status !== "listo";
  return (
    <>
      <Tabs<TabId> current={tab} onSelect={(id) => setView(() => ({ tab: id }))} tabs={[{ id: "placa", label: "Mi placa" }, { id: "mensajes", label: "Mensajes", badge: waiting }, { id: "placas", label: "Placas" }, { id: "mapa", label: "Mapa" }, { id: "canales", label: "Canales" }, { id: "ajustes", label: "Ajustes" }]} />
      {managed && <p class="aviso">{MANAGED_TEXT}</p>}
      <div class="mensajes">
        {board.saving ? <p class="mensaje info" role="status">Guardando en la placa… Cada cambio puede tardar unos 20 segundos. No desenchufes el cable.</p> : <MessageBox message={board.message} />}
      </div>
      {/* Las hojas quedan montadas para no perder lo que se estaba escribiendo. */}
      <div id="hoja-mensajes" role="tabpanel" aria-labelledby="pestana-mensajes" hidden={tab !== "mensajes"}>
        <Messages board={board} active={tab === "mensajes"} view={view} focusRequest={focusRequest} onSelect={(conversation) => setView(() => ({ conversation }))}
          onDraft={(c, text) => setView((v) => ({ drafts: { ...v.drafts, [c]: text } }))} />
      </div>
      <div id="hoja-placas" role="tabpanel" aria-labelledby="pestana-placas" hidden={tab !== "placas"}>
        <Nodes board={board} active={tab === "placas"} disabled={disabled} onWrite={writeTo} />
      </div>
      <div id="hoja-mapa" role="tabpanel" aria-labelledby="pestana-mapa" hidden={tab !== "mapa"}>
        <MapTab board={board} active={tab === "mapa"} disabled={disabled} onWrite={writeTo} />
      </div>
      <div id="hoja-canales" role="tabpanel" aria-labelledby="pestana-canales" hidden={tab !== "canales"}>
        <Channels board={board} active={tab === "canales"} disabled={disabled} shared={shared} onShared={onShared} profile={profile} onProfile={onProfile} />
      </div>
      <div id="hoja-ajustes" role="tabpanel" aria-labelledby="pestana-ajustes" hidden={tab !== "ajustes"}>
        {tab === "ajustes" && <Settings board={board} disabled={disabled} view={view} setView={setView} />}
      </div>
      <div id="hoja-placa" role="tabpanel" aria-labelledby="pestana-placa" hidden={tab !== "placa"}>
      <Summary state={board.state} profile={profile} />
      <RoleWizard board={board} disabled={disabled} />
      <NamesForm board={board} disabled={disabled} />
      <RegionForm board={board} disabled={disabled} profile={profile} />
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
