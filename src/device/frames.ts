import type { Types } from "@meshtastic/core";

const START = [0x94, 0xc3];
/** Lo máximo que manda el firmware en un paquete. */
const MAX_FRAME = 512;

/**
 * Separa los paquetes que manda la placa.
 *
 * Reemplaza a Utils.fromDeviceStream de la librería, que descarta un paquete si adentro aparecen los bytes
 * de inicio (pasa con 1 de cada 2000 claves), se queda esperando datos que no llegan y escribe parte de la
 * clave en la consola.
 */
export function frameDecoder(): TransformStream<Uint8Array, Types.DeviceOutput> {
  let buffer = new Uint8Array();
  return new TransformStream({
    transform(chunk, controller) {
      const joined = new Uint8Array(buffer.length + chunk.length);
      joined.set(buffer);
      joined.set(chunk, buffer.length);
      let at = 0;
      while (at < joined.length) {
        if (joined[at] !== START[0]) { at++; continue; } // texto de diagnóstico
        if (joined.length - at < 4 && (joined.length - at < 2 || joined[at + 1] === START[1])) break;
        const size = (joined[at + 2] << 8) | joined[at + 3];
        if (joined[at + 1] !== START[1] || size > MAX_FRAME) { at++; continue; }
        if (joined.length - at < 4 + size) break;
        controller.enqueue({ type: "packet", data: joined.slice(at + 4, at + 4 + size) });
        at += 4 + size;
      }
      buffer = joined.slice(at);
    },
  });
}
