import { deliveryText, describeDistance, describeHops, describeLastHeard, describeSignal, distanceKm, nodeName, sortNodes } from "./nodes";
import { nodeInfo } from "../test/fixtures";

test("nombre, o los últimos 4 dígitos si no se conoce", () => {
  expect(nodeName(1002, nodeInfo({ num: 1002, longName: "Tanque" }))).toBe("Tanque");
  expect(nodeName(0xa1b2c3d4)).toBe("Placa c3d4");
  expect(nodeName(1)).toBe("Placa 0001");
});
test.each([[-7, "Buena"], [-7.25, "Regular"], [-15, "Regular"], [-15.25, "Justa"]])("SNR %s → %s", (snr, word) => {
  expect(describeSignal({ snr, hops: 0 }).word).toBe(word);
});
test("detalle de la señal", () => {
  expect(describeSignal({ snr: -4.5, rssi: -101, hops: 0 }).detail).toBe("SNR -4,5 dB · RSSI -101 dBm");
  expect(describeSignal({ snr: -4.5, hops: 2 }).detail).toBe("SNR -4,5 dB · medida desde la última placa que lo repitió");
  expect(describeSignal({}).word).toBe("Sin datos");
  expect(describeSignal({ snr: 0, viaMqtt: true }).word).toBe("Sin datos");
});
test("saltos", () => {
  expect([describeHops(0), describeHops(1), describeHops(3), describeHops(undefined), describeHops(1, true)])
    .toEqual(["Directo", "Pasa por 1 placa", "Pasa por 3 placas", "Sin datos", "Por internet"]);
});
test.each([[0, "Sin datos"], [undefined, "Sin datos"], [1_000_100, "Recién"], [999_881, "Recién"], [999_880, "Hace 2 min"], [996_401, "Hace 59 min"], [996_400, "Hace 1 h"], [913_601, "Hace 23 h"], [913_600, "Hace 1 día"], [827_200, "Hace 2 días"]])("escuchada en %s → %s", (s, t) => {
  expect(describeLastHeard(s, 1_000_000_000)).toBe(t);
});
test("distancia", () => {
  const p = (latitudeI?: number, longitudeI?: number) => ({ latitudeI, longitudeI }) as any;
  const km = distanceKm(p(-356200000, -613600000), p(-356200000, -613500000))!;
  expect(km).toBeGreaterThan(0.89);
  expect(km).toBeLessThan(0.92);
  expect(distanceKm(p(0, 0), p(1, 1))).toBeUndefined();
  expect(distanceKm(undefined, p(1, 1))).toBeUndefined();
  expect([describeDistance(0.904), describeDistance(0.998), describeDistance(3.24), describeDistance(undefined), describeDistance(0)]).toEqual(["900 m", "1,0 km", "3,2 km", "Sin ubicación", "0 m"]);
});
test("estado de entrega en palabras", () => {
  const m = (delivery: string, to = 0xffffffff, error?: number) => deliveryText({ delivery, to, error } as any);
  expect(m("enviando")).toBe("Enviando…");
  expect(m("en-la-red")).toBe("Salió a la red");
  expect(m("en-la-red", 1002)).toBe("Salió a la red, falta que confirme");
  expect(m("entregado", 1002)).toBe("Entregado");
  expect(m("sin-eco")).toBe("Salió, pero ninguna placa lo repitió");
  expect(m("sin-confirmar")).toBe("Sin confirmación: puede que no haya llegado");
  expect(m("fallo")).toBe("No llegó");
  expect(m("fallo", 1, 9)).toBe("No salió: la placa ya transmitió mucho, esperá un rato");
  expect(m("fallo", 1, 39)).toBe("No salió: falta la clave de esa placa");
  expect(m("fallo", 1, 34)).toBe("No salió: no se pudo cifrar para esa placa");
  expect(m("fallo", 1, 35)).toBe("No llegó: esa placa todavía no tenía tu clave. Probá de nuevo en un rato");
  expect(deliveryText({} as any)).toBe("");
});
test("favoritas primero, después las más recientes, sin la propia", () => {
  const n = (num: number, lastHeard: number, isFavorite = false) => ({ num, lastHeard, isFavorite }) as any;
  expect(sortNodes([n(1, 99), n(2, 10), n(3, 50), n(4, 5, true)], 1).map((x) => x.num)).toEqual([4, 3, 2]);
});
