import { useCallback, useState } from "preact/hooks";
import type { connectBoard } from "../device/connection";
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
  return (
    <main>
      <header class="cabecera">
        <h1>Panel Meshtastic</h1>
        {board.loaded && <button onClick={board.disconnect}>Desconectar</button>}
      </header>
      {board.loaded ? (
        <Panel board={board} view={views[me] ?? initialView} setView={setView} />
      ) : (
        <ConnectScreen supported={"serial" in navigator} connecting={board.connecting} wasConnected={board.wasConnected} message={board.message} onConnect={board.connect} />
      )}
    </main>
  );
}
