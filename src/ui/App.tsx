import type { connectBoard } from "../device/connection";
import { ConnectScreen } from "./ConnectScreen";
import { Panel } from "./Panel";
import { useBoard } from "./useBoard";

export function App({ connectFn }: { connectFn?: typeof connectBoard }) {
  const board = useBoard(connectFn);
  return (
    <main>
      <header class="cabecera">
        <h1>Panel Meshtastic</h1>
        {board.loaded && <button onClick={board.disconnect}>Desconectar</button>}
      </header>
      {board.loaded ? (
        <Panel board={board} />
      ) : (
        <ConnectScreen supported={"serial" in navigator} connecting={board.connecting} wasConnected={board.wasConnected} message={board.message} onConnect={board.connect} />
      )}
    </main>
  );
}
