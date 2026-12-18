import { mapPoints, precisionDegrees } from "./mapPoints";

const node = (num: number, position?: object, longName = `Placa ${num}`) => ({ num, lastHeard: 1000, user: { longName, shortName: "X" }, position }) as any;
const points = (...nodes: any[]) => mapPoints(Object.fromEntries(nodes.map((n) => [n.num, n])), 1001, 1_060_000);

test("una placa con ubicación", () => {
  expect(points(node(1002, { latitudeI: -356200000, longitudeI: -613600000, precisionBits: 13 }))).toEqual([
    expect.objectContaining({ num: 1002, name: "Placa 1002", lat: expect.closeTo(-35.62), lon: expect.closeTo(-61.36), mine: false, errorDegrees: expect.any(Number) }),
  ]);
});
test.each([["sin posición", undefined], ["0/0", { latitudeI: 0, longitudeI: 0 }], ["sin longitud", { latitudeI: 5 }], ["fuera de rango", { latitudeI: 950000000, longitudeI: 1 }]])("%s no da punto", (_n, p) => {
  expect(points(node(1002, p))).toEqual([]);
});
test("la propia va última, para que quede arriba", () => {
  const p = { latitudeI: 1e7, longitudeI: 1e7 };
  expect(points(node(1001, p), node(1002, p)).map((x) => x.mine)).toEqual([false, true]);
});
test("margen de error según la precisión, en grados", () => {
  expect(precisionDegrees(13)! * 111_320).toBeCloseTo(2918, 0);
  expect(precisionDegrees(15)! * 111_320).toBeCloseTo(730, 0);
  for (const b of [0, 32, 40]) expect(precisionDegrees(b)).toBeUndefined();
});
test("la placa no guarda la precisión: se reconoce por las coordenadas redondeadas", () => {
  const round = (n: number, bits: number) => ((n & (0xffffffff << (32 - bits))) + 2 ** (31 - bits)) | 0;
  const at = (bits: number) => points(node(1002, { latitudeI: round(-356234567, bits), longitudeI: round(-613698765, bits) }))[0].errorDegrees;
  expect(at(13)).toBeCloseTo(precisionDegrees(13)!);
  expect(at(15)).toBeCloseTo(precisionDegrees(15)!);
  expect(points(node(1002, { latitudeI: -356234567, longitudeI: -613698765 }))[0].errorDegrees).toBeUndefined();
});
