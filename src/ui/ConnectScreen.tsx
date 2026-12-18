import type { Message } from "./useBoard";

interface Props {
  supported: boolean;
  connecting: boolean;
  wasConnected: boolean;
  message?: Message;
  onConnect(): void;
}

export function MessageBox({ message }: { message?: Message }) {
  if (!message) return null;
  return <p class={`mensaje ${message.kind}`} role={message.kind === "error" ? "alert" : "status"}>{message.text}</p>;
}

export function ConnectScreen({ supported, connecting, wasConnected, message, onConnect }: Props) {
  if (!supported) {
    return (
      <section class="tarjeta">
        <h2>Usá Chrome o Edge</h2>
        <p>Este navegador no puede hablar con la placa por USB. Abrí esta misma página en Google Chrome o Microsoft Edge, en una computadora.</p>
      </section>
    );
  }
  return (
    <section class="tarjeta">
      <h2>Conectá tu placa</h2>
      <MessageBox message={message} />
      <ol>
        <li>Enchufá la placa a la computadora con un cable USB de datos (algunos cables solo cargan).</li>
        <li>Cerrá la app de Meshtastic del celu o apagá su Bluetooth mientras uses el panel.</li>
        <li>Tocá el botón y elegí la placa en la lista. Si aparecen varias, probá de a una: el celular también puede figurar.</li>
      </ol>
      <button class="principal" onClick={onConnect} disabled={connecting}>
        {connecting ? "Conectando… puede tardar hasta 45 segundos" : wasConnected ? "Volver a conectar" : "Conectar placa"}
      </button>
    </section>
  );
}
