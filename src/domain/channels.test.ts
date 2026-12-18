import type { Protobuf } from "@meshtastic/core";
import { channelId, freeIndex, newChannel, planImport, validateChannelName } from "./channels";
import { primaryChannel } from "../test/fixtures";

const key = (n: number) => new Uint8Array(32).fill(n);
const s = (name: string, psk = key(1), extra = {}) => ({ name, psk, ...extra }) as unknown as Protobuf.Channel.ChannelSettings;
const channel = (index: number, settings = s("A"), role = 2) => ({ index, role, settings }) as unknown as Protobuf.Channel.Channel;
const base = { 0: primaryChannel() };

test("nombres de canal", () => {
  for (const bad of ["", "   ", "doce letras!", "ññññññ"]) expect(validateChannelName(bad)).toBeTruthy();
  for (const ok of ["Vecinos", "once letras", "ñandú"]) expect(validateChannelName(ok)).toBeUndefined();
});
test("cada canal nuevo tiene su propia clave y no comparte ubicación", () => {
  const [a, b] = [newChannel(" Vecinos "), newChannel("Vecinos")];
  expect(a.name).toBe("Vecinos");
  expect(a.psk).toHaveLength(32);
  expect([...a.psk]).not.toEqual([...b.psk]);
  expect(a.moduleSettings?.positionPrecision).toBe(0);
});
test("la identidad depende del nombre y de la clave, sin revelarla", () => {
  expect(channelId(s("A"))).toBe(channelId(s("A")));
  expect(channelId(s("A"))).not.toBe(channelId(s("A", key(2))));
  expect(channelId(s("A"))).not.toBe(channelId(s("B")));
  expect(channelId(s("A")).length).toBeLessThan(16);
  const full = new Uint8Array([0xd4, 0xf1, 0xbb, 0x3a, 0x20, 0x29, 0x07, 0x59, 0xf0, 0xbc, 0xff, 0xab, 0xcf, 0x4e, 0x69, 0x01]);
  expect(channelId(s("LongFast", full))).toBe(channelId(s("", new Uint8Array([1]))));
});
test("lugar libre", () => {
  expect(freeIndex(base)).toBe(1);
  expect(freeIndex({ ...base, 1: channel(1), 2: channel(2, s(""), 0) })).toBe(2);
  expect(freeIndex(Object.fromEntries(Array.from({ length: 8 }, (_, i) => [i, channel(i)])))).toBeUndefined();
});
test("importar agrega lo nuevo y repetirlo no duplica", () => {
  const net = { channels: [s("", new Uint8Array([1])), s("A"), s("B")] };
  const first = planImport(net, base);
  expect(first.map((i) => [i.status, i.index])).toEqual([["ya-esta", 0], ["nuevo", 1], ["nuevo", 2]]);
  const after = { ...base, 1: channel(1, first[1].settings), 2: channel(2, first[2].settings) };
  expect(planImport(net, after).map((i) => i.status)).toEqual(["ya-esta", "ya-esta", "ya-esta"]);
});
test("el mismo canal dos veces en el link se agrega una sola", () => {
  expect(planImport({ channels: [s("A"), s("A")] }, base).map((i) => i.status)).toEqual(["nuevo", "ya-esta"]);
});
test("sin lugar", () => {
  const full = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [i, channel(i, s(`C${i}`))]));
  expect(planImport({ channels: [s("Z")] }, full)[0]).toMatchObject({ status: "sin-lugar" });
});
test("sumarse a una red no publica la ubicación ni prende MQTT", () => {
  const [i] = planImport({ channels: [s("A", key(1), { moduleSettings: { positionPrecision: 32 }, uplinkEnabled: true })] }, base);
  expect(i.settings.moduleSettings?.positionPrecision).toBe(0);
  expect(i.settings.uplinkEnabled).toBe(false);
});
test("un canal sin clave usa la del principal de su red", () => {
  const items = planImport({ channels: [s("Red", key(9)), s("B", new Uint8Array())] }, base);
  expect([...items[1].settings.psk]).toEqual([...key(9)]);
});

test("importar el propio link no duplica un canal que usa la clave del principal", () => {
  const mine = { 0: channel(0, s("Red", key(9)), 1), 1: channel(1, s("B", new Uint8Array())) };
  expect(planImport({ channels: [s("Red", key(9)), s("B", key(9))] }, mine).map((i) => i.status)).toEqual(["ya-esta", "ya-esta"]);
});
