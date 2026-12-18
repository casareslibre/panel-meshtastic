import { readRoute } from "./route";

const r = (p: object) => ({ route: [], snrTowards: [], routeBack: [], snrBack: [], ...p });

test("ida y vuelta directas, con la señal dividida por 4", () => {
  expect(readRoute(1, 9, r({ snrTowards: [-26], snrBack: [12] }))).toEqual({ there: [{ num: 9, snr: -6.5 }], back: [{ num: 1, snr: 3 }] });
});
test("dos repetidores", () => {
  expect(readRoute(1, 9, r({ route: [2, 3], snrTowards: [4, 8, 12] })).there).toEqual([{ num: 2, snr: 1 }, { num: 3, snr: 2 }, { num: 9, snr: 3 }]);
});
test("los que no se identificaron y las señales que faltan quedan sin dato", () => {
  expect(readRoute(1, 9, r({ route: [0xffffffff], snrTowards: [-128] })).there).toEqual([{ num: undefined, snr: undefined }, { num: 9, snr: undefined }]);
});
test("sin datos de la vuelta no se inventa una vuelta directa", () => {
  expect(readRoute(1, 9, r({ snrTowards: [4] })).back).toEqual([]);
});
