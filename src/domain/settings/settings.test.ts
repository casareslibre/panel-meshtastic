import { Protobuf } from "@meshtastic/core";
import { NOT_OFFERED, SECTIONS, adjusted, describeValue, duration, optionsOf, parse, review } from "./index";
import type { Field } from "./types";

const messages = (schema: any) => schema.fields.filter((f: any) => f.message && f.localName !== "sessionkey" && f.localName !== "deviceUi");
const protocol = [...messages((Protobuf.Config as any).ConfigSchema), ...messages((Protobuf.ModuleConfig as any).ModuleConfigSchema)];
const section = (id: string) => SECTIONS.find((s) => s.id === id)!;
const field = (id: string, name: string) => section(id).fields.find((f) => f.name === name)!;

test("todo campo del protocolo está en el catálogo o tiene un motivo para no estar", () => {
  const missing = protocol.flatMap((m: any) => m.message.fields.map((f: any) => `${m.localName}.${f.localName}`))
    .filter((id: string) => { const [s, n] = id.split("."); return !NOT_OFFERED[id] && !section(s)?.fields.some((f) => f.name === n); });
  expect(missing).toEqual([]);
});
test("el catálogo no inventa campos, ni los repite, ni ofrece los descartados", () => {
  for (const s of SECTIONS) {
    const real = protocol.find((m: any) => m.localName === s.id).message.fields.map((f: any) => f.localName);
    const names = s.fields.map((f) => f.name);
    expect(names.filter((n) => (!real.includes(n) && !s.fields.find((f) => f.name === n)!.unknownNo) || NOT_OFFERED[`${s.id}.${n}`])).toEqual([]);
    expect(new Set(names).size).toBe(names.length);
  }
});
test("cada control corresponde al tipo del protocolo y las opciones existen", () => {
  const BOOL = 8, STRING = 9;
  for (const s of SECTIONS) for (const f of s.fields.filter((x) => !x.unknownNo && x.name !== "bandwidth")) {
    const real = protocol.find((m: any) => m.localName === s.id).message.fields.find((x: any) => x.localName === f.name);
    const where = `${s.id}.${f.name}`;
    expect([where, f.type === "switch"]).toEqual([where, real.scalar === BOOL]);
    expect([where, f.type === "text" || f.type === "secret"]).toEqual([where, real.scalar === STRING]);
    expect([where, f.type === "choice"]).toEqual([where, real.fieldKind === "enum"]);
    if (f.type === "choice") for (const [v] of f.options) expect([where, real.enum.values.some((x: any) => x.number === v)]).toEqual([where, true]);
  }
});
test("todo campo tiene nombre y explicación", () => {
  for (const s of SECTIONS) for (const f of s.fields) expect([f.name, !!f.label && f.help.length > 8]).toEqual([f.name, true]);
});

describe("valores", () => {
  test("los textos se miden en bytes", () => {
    const f = field("network", "wifiSsid");
    expect(parse(f, "ñ".repeat(16))).toEqual({ value: "ñ".repeat(16) });
    expect(parse(f, "ñ".repeat(17))).toHaveProperty("error");
  });
  test("números", () => {
    const hops = field("lora", "hopLimit"), adc = field("power", "adcMultiplierOverride");
    expect(parse(hops, "5")).toEqual({ value: 5 });
    for (const bad of ["", "0", "8", "2,5", "abc"]) expect(parse(hops, bad)).toHaveProperty("error");
    expect(parse(adc, "2,1")).toEqual({ value: 2.1 });
    expect(parse(adc, "0")).toEqual({ value: 0 });
    expect(parse(adc, "1")).toHaveProperty("error");
  });
  test("el código de Bluetooth son seis cifras", () => {
    const f = field("bluetooth", "fixedPin");
    expect(parse(f, "482913")).toEqual({ value: 482913 });
    for (const bad of ["12345", "012345", "12345a", ""]) expect(parse(f, bad)).toHaveProperty("error");
  });
  test("duraciones", () => {
    expect([1, 60, 90, 3600, 10800, 86400].map(duration)).toEqual(["1 segundo", "1 minuto", "90 segundos", "1 hora", "3 horas", "1 día"]);
  });
  test("un valor que no está entre los previstos se ve y se conserva", () => {
    expect(optionsOf(field("device", "nodeInfoBroadcastSecs"), 5400)[0]).toEqual([5400, "90 minutos"]);
    expect(optionsOf(field("device", "buzzerMode"), 4)[0]).toEqual([4, "Otro valor (4)"]);
    expect(optionsOf(field("device", "nodeInfoBroadcastSecs"), 3600).map(([v]) => v)).not.toContain(0);
  });
  test("los secretos no se describen", () => {
    expect(describeValue(field("network", "wifiPsk"), "claveSecreta")).toBe("(guardado)");
    expect(describeValue(field("bluetooth", "fixedPin"), 482913)).toBe("(guardado)");
  });
});

describe("revisar un borrador", () => {
  test("solo cuenta lo que cambia de verdad", () => {
    expect(review(section("display"), { flipScreen: true, screenOnSecs: 60 }, { flipScreen: true, screenOnSecs: 300 })).toEqual({ changes: { screenOnSecs: 300 }, errors: {}, dangers: [] });
    expect(review(section("display"), {}, { flipScreen: false, screenOnSecs: 0 }).changes).toEqual({});
  });
  test("los decimales de la placa no cuentan como cambio", () => {
    expect(review(section("power"), { adcMultiplierOverride: Math.fround(2.1) }, { adcMultiplierOverride: "2,10" }).changes).toEqual({});
  });
  test("un error en un campo no cuenta como cambio", () => {
    const r = review(section("lora"), { hopLimit: 3 }, { hopLimit: "9" });
    expect(r.changes).toEqual({});
    expect(r.errors).toHaveProperty("hopLimit");
  });
  test("avisa lo peligroso, una vez cada cosa", () => {
    expect(review(section("lora"), { modemPreset: 0, channelNum: 0 }, { modemPreset: 4, channelNum: "20" }).dangers).toHaveLength(1);
    expect(review(section("security"), { serialEnabled: true }, { serialEnabled: false }).dangers[0]).toMatch(/no va a poder volver a entrar/);
    expect(review(section("security"), { serialEnabled: false }, { serialEnabled: true }).dangers).toEqual([]);
  });
  test("solo administradores, con administradores", () => {
    expect(review(section("security"), { adminKey: [] }, { isManaged: true }).errors).toHaveProperty("isManaged");
    expect(review(section("security"), { adminKey: [new Uint8Array(32)] }, { isManaged: true }).errors).toEqual({});
  });
  test("WiFi sin nombre de red", () => {
    expect(review(section("network"), {}, { wifiEnabled: true }).errors).toHaveProperty("wifiSsid");
  });
  test("distingue lo que la placa ajustó de lo que no guardó", () => {
    const d = section("device");
    expect(adjusted(d, { nodeInfoBroadcastSecs: 10800 }, { nodeInfoBroadcastSecs: 3600 }, { nodeInfoBroadcastSecs: 7200 })).toEqual({ text: "La placa ajustó lo que pediste: «Presentarse a la red cada» quedó en 1 hora.", settled: ["nodeInfoBroadcastSecs"] });
    const no = adjusted(d, { nodeInfoBroadcastSecs: 10800 }, { nodeInfoBroadcastSecs: 10800 }, { nodeInfoBroadcastSecs: 7200 });
    expect(no.text).toMatch(/no quedó guardado.*Presentarse/);
    expect(no.settled).toEqual([]);
    expect(adjusted(d, {}, { nodeInfoBroadcastSecs: 7200 }, { nodeInfoBroadcastSecs: 7200 })).toEqual({ text: undefined, settled: ["nodeInfoBroadcastSecs"] });
  });
  test("avisos que dependen de otros ajustes", () => {
    const dangers = (id: string, cur: object, d: object, all = {}) => review(section(id), cur, d as any, all).dangers.join();
    expect(dangers("serial", { overrideConsoleSerialPort: true }, { enabled: true })).toMatch(/USB/);
    expect(dangers("rangeTest", { sender: 60 }, { enabled: true })).toMatch(/ocupa la red/);
    expect(dangers("network", { wifiEnabled: true }, { wifiSsid: "Casa" })).toMatch(/Bluetooth/);
    expect(dangers("power", {}, { isPowerSaving: true })).toMatch(/panel/);
    expect(dangers("power", {}, { isPowerSaving: true }, { device: { role: 5 } })).toMatch(/casi todo el tiempo/);
    expect(dangers("power", { sdsSecs: 3600 }, { sdsSecs: 4294967295 })).toMatch(/no va a volver a prenderse sola/);
    expect(dangers("bluetooth", { mode: 1 }, { mode: 0 })).toMatch(/no tiene pantalla/);
  });
  test("la radio a mano necesita un ancho de banda que exista", () => {
    expect(review(section("lora"), { usePreset: true, bandwidth: 0 }, { usePreset: false }).errors).toHaveProperty("bandwidth");
    expect(review(section("lora"), { usePreset: true, bandwidth: 0 }, { usePreset: false, bandwidth: 125 }).errors).toEqual({});
    expect(optionsOf(field("lora", "bandwidth"), 0).map(([v]) => v)).not.toContain(100);
  });
  test("el puente a internet necesita cómo salir", () => {
    expect(review(section("mqtt"), {}, { enabled: true }, { network: {} }).errors).toHaveProperty("enabled");
    expect(review(section("mqtt"), {}, { enabled: true }, { network: { wifiEnabled: true } }).errors).toEqual({});
    expect(review(section("mqtt"), {}, { enabled: true, proxyToClientEnabled: true }, {}).errors).toEqual({});
  });
  test("todo valor recomendado es válido", () => {
    for (const s of SECTIONS) for (const f of s.fields as Field[]) if (f.recommended !== undefined) expect([f.name, "error" in parse(f, f.recommended)]).toEqual([f.name, false]);
  });
});
