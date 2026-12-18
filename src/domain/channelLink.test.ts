import { Protobuf } from "@meshtastic/core";
import { create, toBinary } from "@bufbuild/protobuf";
import { encodeNetwork, officialLink, panelLink, readLink, type SharedNetwork } from "./channelLink";
import { loraConfig } from "../test/fixtures";

const key = (n: number) => new Uint8Array(32).fill(n);
const ch = (name: string, psk = key(1)) => ({ name, psk }) as unknown as Protobuf.Channel.ChannelSettings;
const read = (text: string): SharedNetwork => { const r = readLink(text); if (!r.ok) throw new Error(r.message); return r.network; };
const BAD = "Ese link no es de una red Meshtastic o está cortado. Pedí que te lo manden de nuevo.";
const raw = (channels: object[], lora?: object) => {
  const s = Protobuf.AppOnly.ChannelSetSchema as any;
  return `https://meshtastic.org/e/#${Buffer.from(toBinary(s, create(s, { settings: channels, loraConfig: lora } as any))).toString("base64url")}`;
};

test.each([1, 8])("ida y vuelta de %i canales", (n) => {
  const channels = Array.from({ length: n }, (_, i) => ch(`Canal ${i}`, key(i + 200)));
  const back = read(officialLink({ channels, lora: loraConfig() }, false));
  expect(back.channels.map((c) => [c.name, ...c.psk])).toEqual(channels.map((c) => [c.name, ...c.psk]));
  expect(back.lora).toMatchObject({ region: 1, modemPreset: 0, hopLimit: 3 });
});
test("lee todas las formas del link", () => {
  const n = { channels: [ch("Vecinos")] };
  for (const l of [officialLink(n, false), officialLink(n, true), panelLink(n, "https://ejemplo.org/panel/"), officialLink(n, false).replace("/e/", "/d/"), `Sumate: ${officialLink(n, true)} \n`]) {
    expect(read(l).channels[0].name).toBe("Vecinos");
  }
  expect(officialLink(n, true)).toContain("https://meshtastic.org/e/?add=true#");
  expect(panelLink(n, "https://ejemplo.org/panel/")).toMatch(/^https:\/\/ejemplo\.org\/panel\/#red=[\w-]+\.\w+$/);
});
test("comparte la radio sin la potencia y con el transmisor prendido", () => {
  const { lora } = read(officialLink({ channels: [ch("")], lora: loraConfig({ txPower: 22, txEnabled: false, channelNum: 7, ignoreMqtt: true }) }, false));
  expect(lora).toMatchObject({ txEnabled: true, txPower: 0, channelNum: 7, usePreset: true, ignoreMqtt: false });
});
test("con ajustes de radio a mano no comparte la radio: quedaría incompleta", () => {
  expect(read(officialLink({ channels: [ch("")], lora: loraConfig({ usePreset: false }) }, false)).lora).toBeUndefined();
  expect(read(officialLink({ channels: [ch("")], lora: loraConfig({ overrideFrequency: 915 }) }, false)).lora).toBeUndefined();
});
test("no comparte datos del canal que no hacen falta", () => {
  expect(read(officialLink({ channels: [{ ...ch("A"), uplinkEnabled: true, downlinkEnabled: true } as any] }, true)).channels[0]).toMatchObject({ uplinkEnabled: false, downlinkEnabled: false });
});
test("un link con región sin elegir no apaga la radio de nadie", () => {
  expect(read(raw([ch("A")], { region: 0, usePreset: true })).lora).toBeUndefined();
});
test.each([
  ["vacío", ""], ["otro sitio", "https://ejemplo.org/#CgA"], ["sin datos", "https://meshtastic.org/e/#"],
  ["cortado", officialLink({ channels: [ch("Vecinos")] }, false).slice(0, -20)],
  ["sin canales", raw([])], ["nueve canales", raw(Array.from({ length: 9 }, () => ch("A")))],
  ["nombre largo", raw([ch("doce letras!")])], ["clave inválida", raw([ch("A", new Uint8Array(5))])],
])("rechaza un link %s sin mostrarlo", (_n, text) => {
  expect(readLink(text)).toEqual({ ok: false, message: BAD });
});
test("encodeNetwork sirve para la dirección web", () => {
  expect(encodeNetwork({ channels: [ch("A", key(255))] })).toMatch(/^[\w-]+$/);
});
test.each([["región desconocida", { region: 999 }], ["modo desconocido", { modemPreset: 99 }], ["0 saltos", { hopLimit: 0 }], ["99 saltos", { hopLimit: 99 }], ["canal de radio absurdo", { channelNum: 5000 }]])("ignora la radio de un link con %s", (_n, bad) => {
  const r = read(raw([ch("A")], { usePreset: true, region: 1, modemPreset: 0, hopLimit: 3, ...bad }));
  expect(r.lora).toBeUndefined();
  expect(r.channels).toHaveLength(1);
});
test("de un link ajeno solo se toma nombre, clave y precisión", () => {
  const [c] = read(raw([{ ...ch("A"), uplinkEnabled: true, downlinkEnabled: true, id: 5 }])).channels;
  expect(c).toMatchObject({ name: "A", uplinkEnabled: false, downlinkEnabled: false, id: 0 });
});

test("compartir no pasa la precisión de ubicación propia", () => {
  const exact = { ...ch("A"), moduleSettings: { positionPrecision: 32 } } as any;
  for (const l of [officialLink({ channels: [exact] }, false), raw([exact])]) {
    expect(read(l).channels[0].moduleSettings).toBeDefined();
    expect(read(l).channels[0].moduleSettings?.positionPrecision).toBe(0);
  }
});
test("el link del panel cortado en cualquier punto se rechaza", () => {
  const link = panelLink({ channels: [ch("A", key(1)), ch("B", key(2)), ch("C", key(3))], lora: loraConfig() }, "https://ejemplo.org/");
  expect(readLink(link).ok).toBe(true);
  for (let i = 0; i < link.length; i++) expect(readLink(link.slice(0, i)).ok).toBe(false);
});
test("avisa si trae una radio que no se puede usar", () => {
  expect(read(raw([ch("A")], { usePreset: false, region: 1, hopLimit: 3 })).radioProblem).toBe(true);
  expect(read(raw([ch("A")])).radioProblem).toBeFalsy();
  expect(read(raw([ch("A")], { usePreset: true, region: 1, hopLimit: 3 })).radioProblem).toBeFalsy();
});
