import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { connectBoard } from "../device/connection";
import { readLink, type SharedNetwork } from "../domain/channelLink";
import { loadProfile, saveProfile } from "../domain/networkProfile";
import { ConnectScreen } from "./ConnectScreen";
import { Panel } from "./Panel";
import { useBoard } from "./useBoard";
import { initialView, type View } from "./view";

export function App({ connectFn }: { connectFn?: typeof connectBoard }) {
  const board = useBoard(connectFn);
  // Separado por placa: un borrador no aparece al conectar otra.
  const [views, setViews] = useState<Record<number, View>>({});
  const me = board.state.myNodeNum ?? 0;
  const setView = useCallback((patch: (v: View) => Partial<View>) => {
    setViews((all) => { const v = all[me] ?? initialView; return { ...all, [me]: { ...v, ...patch(v) } }; });
  }, [me]);
  const [profile, setProfile] = useState(() => loadProfile());
  // Vive acá para seguir después de un reinicio de la placa.
  const [shared, setShared] = useState<SharedNetwork | undefined>();
  const [linkError, setLinkError] = useState<string | undefined>();
  const pending = useRef(shared);
  pending.current = shared;
  useLayoutEffect(() => {
    const readHash = () => {
      if (!location.hash.startsWith("#red=")) return;
      const r = readLink(location.hash);
      // Puede llevar una clave: no queda a la vista ni en el historial.
      history.replaceState(null, "", location.pathname + location.search);
      // Una página ajena podría cambiar el link justo antes de que se acepte.
      if (pending.current) { setLinkError("Se abrió otro link mientras mirabas este. Cerrá este primero y volvé a abrir el otro."); return; }
      setShared(r.ok ? r.network : undefined);
      setLinkError(r.ok ? undefined : r.message);
    };
    readHash();
    window.addEventListener("hashchange", readHash);
    return () => window.removeEventListener("hashchange", readHash);
  }, []);
  useEffect(() => { if (board.loaded && shared) setView(() => ({ tab: "canales" })); }, [board.loaded, shared, setView]);

  return (
    <main>
      <header class="cabecera">
        <h1>Panel Meshtastic</h1>
        {board.loaded && <button onClick={board.disconnect}>Desconectar</button>}
      </header>
      {linkError && <p class="mensaje error" role="alert">{linkError}</p>}
      {shared && !board.loaded && <p class="mensaje info">Te compartieron una red. Conectá tu placa y vas a ver qué trae antes de aceptar.</p>}
      {board.loaded ? (
        <Panel board={board} view={views[me] ?? initialView} setView={setView} shared={shared} onShared={(n) => { setShared(n); setLinkError(undefined); }}
          profile={profile} onProfile={(p) => { setProfile(p); saveProfile(p); }} />
      ) : (
        <ConnectScreen supported={"serial" in navigator} connecting={board.connecting} wasConnected={board.wasConnected} message={board.message} onConnect={board.connect} />
      )}
    </main>
  );
}
