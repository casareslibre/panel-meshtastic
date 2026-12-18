import { Types, Utils } from "@meshtastic/core";

const BAUD = 115_200;
const S = Types.DeviceStatusEnum;

/**
 * Conexión USB con la placa.
 *
 * Reemplaza a @meshtastic/transport-web-serial 0.2.5, que al desconectar llama a
 * port.close() con la lectura todavía tomada: Chrome lo rechaza, el puerto queda
 * abierto y no se puede volver a conectar sin recargar la página.
 */
export async function openSerialTransport(port: SerialPort): Promise<Types.Transport> {
  if (!port.readable || !port.writable) await port.open({ baudRate: BAUD });

  const abort = new AbortController();
  const encoder = Utils.toDeviceStream();
  const decoder = Utils.fromDeviceStream();

  let out!: ReadableStreamDefaultController<Types.DeviceOutput>;
  let finished = false;
  const fromDevice = new ReadableStream<Types.DeviceOutput>({ start: (c) => { out = c; } });
  const emit = (o: Types.DeviceOutput) => { if (!finished) out.enqueue(o); };
  const status = (s: Types.DeviceStatusEnum, reason: string) => emit({ type: "status", data: { status: s, reason } });
  const finish = (reason: string) => {
    if (finished) return;
    status(S.DeviceDisconnected, reason);
    finished = true;
    out.close();
  };

  const writing = encoder.readable.pipeTo(port.writable!, { signal: abort.signal, preventClose: true })
    .catch(() => { if (!abort.signal.aborted) finish("write-error"); });

  const reading = (async () => {
    // Ante un error pasajero (por ejemplo, buffer lleno) el puerto entrega un readable nuevo.
    let current: ReadableStream<Uint8Array> | null = null;
    while (!abort.signal.aborted && port.readable && port.readable !== current) {
      current = port.readable;
      try {
        await current.pipeTo(decoder.writable as WritableStream<Uint8Array>, { signal: abort.signal, preventAbort: true, preventClose: true });
      } catch { /* sigue con el readable nuevo, si lo hay */ }
    }
    if (!abort.signal.aborted) finish("read-error");
  })();

  void (async () => {
    const reader = decoder.readable.getReader();
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return;
        emit(value);
      }
    } catch {
      finish("read-error");
    }
  })();

  status(S.DeviceConnected, "");

  let closing: Promise<void> | undefined;
  return {
    toDevice: encoder.writable,
    fromDevice,
    disconnect: () => (closing ??= (async () => {
      abort.abort();
      await Promise.allSettled([writing, reading]); // suelta los streams antes de cerrar
      await port.close().catch(() => {});
      finish("user");
    })()),
  };
}

/** Abre el selector de puertos del navegador. */
export async function requestSerialTransport(): Promise<Types.Transport> {
  return openSerialTransport(await navigator.serial.requestPort());
}
