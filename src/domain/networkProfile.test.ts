import { CASARES_LIBRE, checkNetwork, networkOf, profileOf } from "./network";
import { loadProfile, saveProfile } from "./networkProfile";
import { loraConfig, primaryChannel } from "../test/fixtures";

beforeEach(() => localStorage.clear());
const key = Array.from({ length: 32 }, (_, i) => i);

test("sin perfil guardado, o dañado, usa el de CasaresLibre", () => {
  expect(loadProfile()).toEqual(CASARES_LIBRE);
  localStorage.setItem("panel.red.v1", "roto!");
  expect(loadProfile()).toEqual(CASARES_LIBRE);
});
test("ida y vuelta", () => {
  saveProfile(profileOf(networkOf(loraConfig({ region: 3, hopLimit: 5 }), [primaryChannel(key, "Red")]))!);
  const p = loadProfile();
  expect(p).toMatchObject({ region: 3, hopLimit: 5, primary: { name: "Red" } });
  expect(checkNetwork(loraConfig({ region: 3, hopLimit: 5 }), primaryChannel(key, "Red"), p)).toEqual([]);
  const d = checkNetwork(loraConfig({ region: 3, hopLimit: 5 }), primaryChannel(), p);
  expect(d).toEqual([{ field: "channel", expected: "«Red»", actual: "el público por defecto" }]);
});
test("volver a la original borra lo guardado", () => {
  saveProfile(profileOf(networkOf(loraConfig({ region: 3 }), [primaryChannel()]))!);
  saveProfile(CASARES_LIBRE);
  expect(localStorage.getItem("panel.red.v1")).toBeNull();
});
test("la frecuencia elegida a mano se compara con la de la red", () => {
  const p = profileOf(networkOf(loraConfig({ channelNum: 7 }), [primaryChannel()]))!;
  expect(checkNetwork(loraConfig({ channelNum: 7 }), primaryChannel(), p)).toEqual([]);
  expect(checkNetwork(loraConfig(), primaryChannel(), p).map((m) => m.field)).toEqual(["frequency"]);
});
test("con ajustes a mano no hay perfil", () => {
  expect(profileOf(networkOf(loraConfig({ usePreset: false }), [primaryChannel()]))).toBeUndefined();
});
test("compartir la red: canales activos en orden, con el principal primero y la clave resuelta", () => {
  const n = networkOf(loraConfig(), [{ index: 2, role: 2, settings: { name: "B", psk: new Uint8Array() } } as any, { index: 1, role: 0 } as any, primaryChannel(key, "Red")]);
  expect(n.channels.map((c) => [c.name, c.psk.length])).toEqual([["Red", 32], ["B", 32]]);
});
