import { act, cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { App } from "./App";
import { fakeBoard, mockSerial, removeSerial } from "../test/fakeBoard";

beforeEach(() => { mockSerial(); });
afterEach(() => { cleanup(); removeSerial(); });

const clickConnect = async () => { await act(async () => { fireEvent.click(screen.getByRole("button", { name: /conectar/i })); }); };

test("sin Web Serial explica que hay que usar Chrome o Edge", () => {
  removeSerial();
  render(<App connectFn={fakeBoard().connect} />);
  expect(screen.getByText(/Usá Chrome o Edge/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /conectar/i })).toBeNull();
});

test("con Web Serial muestra el botón, las instrucciones y el aviso del celu", () => {
  render(<App connectFn={fakeBoard().connect} />);
  expect(screen.getByRole("button", { name: "Conectar placa" })).toBeEnabled();
  expect(screen.getByText(/cable USB de datos/)).toBeInTheDocument();
  expect(screen.getByText(/Cerrá la app de Meshtastic del celu/)).toBeInTheDocument();
});

test("si cancela el selector no muestra ningún error", async () => {
  render(<App connectFn={async () => ({ ok: false, reason: "cancelado", message: "" })} />);
  await clickConnect();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByRole("button", { name: "Conectar placa" })).toBeEnabled();
});

test("si eligió el puerto equivocado muestra el mensaje y deja reintentar", async () => {
  render(<App connectFn={async () => ({ ok: false, reason: "no-es-meshtastic", message: "Ese puerto no parece una placa Meshtastic. Probá con el otro." })} />);
  await clickConnect();
  expect(screen.getByRole("alert")).toHaveTextContent("Ese puerto no parece una placa Meshtastic");
  expect(screen.getByRole("button", { name: "Conectar placa" })).toBeEnabled();
});

test("al conectar muestra el panel", async () => {
  render(<App connectFn={fakeBoard().connect} />);
  await clickConnect();
  expect(screen.getByText("Placa de Prueba")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Conectar placa" })).toBeNull();
});

test("si se desenchufa vuelve a la pantalla de conexión y libera el puerto", async () => {
  const b = fakeBoard();
  render(<App connectFn={b.connect} />);
  await clickConnect();
  await act(async () => b.unplug());
  expect(screen.getByText(/Se desconectó la placa/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Volver a conectar" })).toBeEnabled();
  expect(b.disconnect).toHaveBeenCalled();
});

test("el botón Desconectar cierra la sesión y avisa que tarda en volver a contestar", async () => {
  const b = fakeBoard();
  render(<App connectFn={b.connect} />);
  await clickConnect();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Desconectar" })); });
  expect(b.disconnect).toHaveBeenCalled();
  expect(screen.getByText(/unos 20 segundos en contestar/)).toBeInTheDocument();
});
