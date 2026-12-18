import { loadMessages, saveMessages } from "./messageStore";
import type { StoredMessage } from "./messages";

const m = (id: number, p: Partial<StoredMessage> = {}): StoredMessage => ({ id, from: 1002, to: 1, channel: 0, text: "hola", at: id, emoji: false, encrypted: false, read: false, ...p });
beforeEach(() => localStorage.clear());

test("ida y vuelta, y cada placa tiene su historial", () => {
  saveMessages(1001, [m(1)]);
  expect(loadMessages(1001)).toEqual([m(1)]);
  expect(loadMessages(1002)).toEqual([]);
});
test("guarda solo los últimos 1000", () => {
  saveMessages(1001, Array.from({ length: 1005 }, (_, i) => m(i)));
  const l = loadMessages(1001);
  expect(l).toHaveLength(1000);
  expect(l[0].id).toBe(5);
});
test.each(["{roto", "null", '{"a":1}', '[1,null,{"id":"x"}]'])("contenido inválido %s → lista vacía", (raw) => {
  localStorage.setItem("panel.mensajes.v1.1001", raw);
  expect(loadMessages(1001)).toEqual([]);
});
test("storage que tira error no rompe", () => {
  const bad = { getItem() { throw new Error(); }, setItem() { throw new Error(); }, removeItem() { throw new Error(); } } as unknown as Storage;
  expect(loadMessages(1, bad)).toEqual([]);
  expect(() => saveMessages(1, [m(1)], bad)).not.toThrow();
  expect(() => saveMessages(1, [], bad)).not.toThrow();
});
test("lo que quedó enviando se carga como sin-confirmar", () => {
  saveMessages(1001, [m(1, { delivery: "enviando" }), m(2, { delivery: "entregado" })]);
  expect(loadMessages(1001).map((x) => x.delivery)).toEqual(["sin-confirmar", "entregado"]);
});
test("sin mensajes no deja nada guardado", () => {
  saveMessages(1001, [m(1)]);
  saveMessages(1001, []);
  expect(localStorage.length).toBe(0);
});
