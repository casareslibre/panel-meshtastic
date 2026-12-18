// Con la librería real y un puerto que se comporta como el de Chrome.
import { connectBoard } from "./connection";
import { openSerialTransport } from "./serialTransport";
import { FakeSerialPort } from "../test/fakeSerialPort";
import type { BoardEvent } from "./state";
import { Types } from "@meshtastic/core";

const connect = (port: FakeSerialPort, onEvent: (e: BoardEvent) => void = () => {}, timeoutMs = 2000) =>
  connectBoard(onEvent, { createTransport: () => openSerialTransport(port as unknown as SerialPort), timeoutMs });

test("desconectar libera el puerto y se puede volver a conectar", async () => {
  const port = new FakeSerialPort();
  for (let i = 0; i < 2; i++) {
    const r = await connect(port);
    if (!r.ok) throw new Error(r.message);
    await r.session.disconnect();
    expect(port.isOpen).toBe(false);
  }
});

test("si no contesta, también libera el puerto", async () => {
  const port = new FakeSerialPort();
  port.answers = false;
  expect(await connect(port, undefined, 30)).toMatchObject({ ok: false, reason: "no-es-meshtastic" });
  expect(port.isOpen).toBe(false);
});

test("desenchufar mientras conecta se informa enseguida", async () => {
  const port = new FakeSerialPort();
  port.answers = false;
  const t0 = Date.now();
  setTimeout(() => port.unplug(), 50);
  const r = await connect(port, undefined, 5000);
  expect(r).toMatchObject({ ok: false, reason: "desconectada" });
  expect(Date.now() - t0).toBeLessThan(2000);
});

test("desenchufar ya conectada avisa con el estado desconectado", async () => {
  const port = new FakeSerialPort();
  const status: number[] = [];
  const r = await connect(port, (e) => { if (e.kind === "status") status.push(e.status); });
  port.unplug();
  await vi.waitFor(() => expect(status.at(-1)).toBe(Types.DeviceStatusEnum.DeviceDisconnected));
  if (r.ok) await r.session.disconnect();
  expect(port.isOpen).toBe(false);
});

test("un error de lectura pasajero no corta la conexión", async () => {
  const port = new FakeSerialPort();
  const r = await connect(port);
  if (!r.ok) throw new Error(r.message);
  port.glitch();
  await new Promise((res) => setTimeout(res, 20));
  expect(await r.session.reload()).toBe(true);
  await r.session.disconnect();
});

test("releer la configuración avisa si la placa no contesta", async () => {
  const port = new FakeSerialPort();
  const r = await connect(port, undefined, 600);
  if (!r.ok) throw new Error(r.message);
  port.answers = false;
  expect(await r.session.reload()).toBe(false);
  await r.session.disconnect();
});

test("si quedó una conexión anterior con el puerto tomado, la cierra y conecta igual", async () => {
  const port = new FakeSerialPort();
  const status: number[] = [];
  const first = await connect(port, (e) => { if (e.kind === "status") status.push(e.status); });
  expect(first.ok).toBe(true);
  const second = await connect(port);
  expect(second).toMatchObject({ ok: true });
  expect(status.at(-1)).toBe(Types.DeviceStatusEnum.DeviceDisconnected);
  if (first.ok) await first.session.disconnect(); // la vieja ya no puede cerrar el puerto de la nueva
  expect(port.isOpen).toBe(true);
  if (second.ok) {
    expect(await second.session.reload()).toBe(true);
    await second.session.disconnect();
  }
  expect(port.isOpen).toBe(false);
});
