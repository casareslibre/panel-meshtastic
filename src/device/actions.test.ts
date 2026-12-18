import { Protobuf } from "@meshtastic/core";
import type { MeshDevice } from "@meshtastic/core";
import { fromBinary } from "@bufbuild/protobuf";
import { saveRole, saveNames, saveRegion, rebootBoard, sendMessage, setBoardTime, setFavorite, clearPosition, removeChannel, saveChannels, saveNetwork, savePosition, saveSharing } from "./actions";
import { deviceConfig, loraConfig, textPacket } from "../test/fixtures";

const Role = Protobuf.Config.Config_DeviceConfig_Role;
const Region = Protobuf.Config.Config_LoRaConfig_RegionCode;

function fakeDevice() {
  const calls: string[] = [];
  const dev = {
    setConfig: vi.fn(async (_c: unknown) => { calls.push("setConfig"); return 1; }),
    setOwner: vi.fn(async (_u: unknown) => { calls.push("setOwner"); return 1; }),
    commitEditSettings: vi.fn(async () => { calls.push("commit"); return 1; }),
    reboot: vi.fn(async (_t: number) => { calls.push("reboot"); return 1; }),
  };
  return { dev: dev as unknown as MeshDevice, mock: dev, calls };
}

test("saveRole cambia solo el rol y confirma los cambios", async () => {
  const { dev, mock, calls } = fakeDevice();
  await saveRole(dev, deviceConfig({ role: Role.CLIENT }), Role.CLIENT_MUTE);
  const sent = mock.setConfig.mock.calls[0][0] as Protobuf.Config.Config;
  expect(sent.payloadVariant.case).toBe("device");
  const v = sent.payloadVariant.value as Protobuf.Config.Config_DeviceConfig;
  expect(v.role).toBe(Role.CLIENT_MUTE);
  expect(v.nodeInfoBroadcastSecs).toBe(10800);
  expect(v.tzdef).toBe("GMT3");
  expect(calls).toEqual(["setConfig", "commit"]);
});

test("saveRegion conserva preset, saltos y potencia", async () => {
  const { dev, mock, calls } = fakeDevice();
  await saveRegion(dev, loraConfig(), Region.ANZ);
  const sent = mock.setConfig.mock.calls[0][0] as Protobuf.Config.Config;
  expect(sent.payloadVariant.case).toBe("lora");
  const v = sent.payloadVariant.value as Protobuf.Config.Config_LoRaConfig;
  expect(v.region).toBe(Region.ANZ);
  expect(v.modemPreset).toBe(0);
  expect(v.hopLimit).toBe(3);
  expect(v.txPower).toBe(30);
  expect(calls).toEqual(["setConfig", "commit"]);
});

test("saveNames manda los nombres nuevos", async () => {
  const { dev, mock, calls } = fakeDevice();
  await saveNames(dev, undefined, "Placa de Prueba", "TST");
  expect(mock.setOwner.mock.calls[0][0]).toMatchObject({ longName: "Placa de Prueba", shortName: "TST" });
  expect(calls).toEqual(["setOwner", "commit"]);
});

test("saveRole no toca el objeto de configuración actual", async () => {
  const { dev } = fakeDevice();
  const current = deviceConfig({ role: Role.CLIENT });
  await saveRole(dev, current, Role.ROUTER);
  expect(current.role).toBe(Role.CLIENT);
});

test("rebootBoard reinicia en 2 segundos", async () => {
  const { dev, mock } = fakeDevice();
  await rebootBoard(dev);
  expect(mock.reboot).toHaveBeenCalledWith(2);
});

test("si la placa se reinicia y nunca confirma el commit, no queda colgado", async () => {
  const { dev, mock } = fakeDevice();
  mock.commitEditSettings.mockImplementation(() => new Promise<number>(() => {}));
  await expect(saveRole(dev, deviceConfig(), Role.CLIENT_MUTE, 20)).resolves.toBe("sin-confirmar");
});

test("si la placa rechaza el cambio, avisa con error", async () => {
  const { dev, mock } = fakeDevice();
  mock.commitEditSettings.mockRejectedValue({ id: 1, error: 5 });
  await expect(saveRole(dev, deviceConfig(), Role.CLIENT_MUTE)).rejects.toBeDefined();
});

test("cuando la placa confirma, lo informa", async () => {
  await expect(saveRole(fakeDevice().dev, deviceConfig(), Role.CLIENT_MUTE)).resolves.toBe("confirmado");
});

test("si falla setConfig, cierra la edición abierta y propaga el error", async () => {
  const { dev, mock, calls } = fakeDevice();
  mock.setConfig.mockRejectedValue(new Error("no"));
  await expect(saveRole(dev, deviceConfig(), Role.CLIENT_MUTE)).rejects.toThrow("no");
  expect(calls).toEqual(["commit"]);
});

describe("mensajes, favoritas y hora", () => {
  function radio(result: () => Promise<number>) {
    const subs = new Set<(p: any) => void>();
    const mock = {
      events: { onMeshPacket: { subscribe: (f: (p: any) => void) => { subs.add(f); return () => subs.delete(f); } } },
      sendText: vi.fn((text: string, ..._r: unknown[]) => { subs.forEach((f) => f(textPacket({ id: 55, from: 1001, text }))); return result(); }),
      sendPacket: vi.fn(async (..._a: unknown[]) => 1),
    };
    return { dev: mock as unknown as MeshDevice, mock, subs };
  }
  const admin = (mock: ReturnType<typeof radio>["mock"]) => (fromBinary((Protobuf.Admin as any).AdminMessageSchema, mock.sendPacket.mock.calls[0][0] as Uint8Array) as any).payloadVariant;

  test("manda al canal con confirmación y no deja nada suscripto", () => {
    const { dev, mock, subs } = radio(async () => 55);
    sendMessage(dev, "hola", "broadcast", 0, () => {});
    expect(mock.sendText).toHaveBeenCalledWith("hola", "broadcast", true, 0);
    expect(subs.size).toBe(0);
  });
  test("si falla avisa con el id del mensaje", async () => {
    const onFail = vi.fn();
    sendMessage(radio(() => Promise.reject({ id: 55, error: 3 })).dev, "hola", 1002, 0, onFail);
    sendMessage(radio(() => Promise.reject(new Error("puerto"))).dev, "hola", 1002, 0, onFail);
    await new Promise((r) => setTimeout(r));
    expect(onFail.mock.calls).toEqual([[55, 3], [55, undefined]]);
  });
  test("favorita manda setFavoriteNode / removeFavoriteNode a la propia placa", async () => {
    const a = radio(async () => 1), b = radio(async () => 1);
    await setFavorite(a.dev, 1002, true);
    await setFavorite(b.dev, 1002, false);
    expect(admin(a.mock)).toEqual({ case: "setFavoriteNode", value: 1002 });
    expect(admin(b.mock)).toEqual({ case: "removeFavoriteNode", value: 1002 });
    expect(a.mock.sendPacket.mock.calls[0].slice(1)).toEqual([Protobuf.Portnums.PortNum.ADMIN_APP, "self"]);
  });
  test("la hora va en segundos", async () => {
    const r = radio(async () => 1);
    await setBoardTime(r.dev, 1_700_000_000_900);
    expect(admin(r.mock)).toEqual({ case: "setTimeOnly", value: 1_700_000_000 });
  });

  test("un directo exige el cifrado con la clave del destinatario", async () => {
    const seen: any[] = [];
    const subs = new Set<(p: any) => void>();
    const key = new Uint8Array(32).fill(7);
    const mock = {
      events: { onMeshPacket: { subscribe: (f: (p: any) => void) => { subs.add(f); return () => subs.delete(f); } } },
      myNodeInfo: { myNodeNum: 1001 }, generateRandId: () => 88,
      handleMeshPacket: (p: any) => { seen.push(p); subs.forEach((f) => f(p)); },
      sendRaw: vi.fn((_b: Uint8Array, _id?: number) => Promise.reject({ id: 88, error: 34 })),
      sendText: vi.fn(),
    };
    const onFail = vi.fn();
    sendMessage(mock as unknown as MeshDevice, "hola", 1002, 3, onFail, key);
    const p = (fromBinary((Protobuf.Mesh as any).ToRadioSchema, mock.sendRaw.mock.calls[0][0]) as any).payloadVariant.value;
    expect(p).toMatchObject({ id: 88, to: 1002, channel: 3, wantAck: true, pkiEncrypted: true });
    expect([...p.publicKey]).toEqual([...key]);
    expect(new TextDecoder().decode(p.payloadVariant.value.payload)).toBe("hola");
    expect(mock.sendRaw.mock.calls[0][1]).toBe(88);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ id: 88, from: 1001, to: 1002 });
    expect(mock.sendText).not.toHaveBeenCalled();
    await new Promise((r) => setTimeout(r));
    expect(onFail).toHaveBeenCalledWith(88, 34);
  });
});

describe("canales", () => {
  const settings = (name: string) => ({ name, psk: new Uint8Array(32).fill(3) }) as any;
  const channel = (index: number) => ({ index, role: 2, settings: settings(`C${index}`) }) as any;
  const mock = () => ({ setChannel: vi.fn(async (_c: any) => 1), setConfig: vi.fn(async (_c: any) => 1), commitEditSettings: vi.fn(async () => 1) });
  const as = (m: object) => m as unknown as MeshDevice;
  const board = [{ index: 0, role: 1, settings: settings("Vieja") }, { index: 1, role: 2, settings: settings("Aparte") }, { index: 2, role: 0 }] as any[];

  test("usar una red apaga la ubicación en los demás canales", async () => {
    const m = mock();
    const loud = { ...board[1], settings: { ...board[1].settings, moduleSettings: { positionPrecision: 32 } } };
    await saveNetwork(as(m), { region: 1 } as any, [board[0], loud], { channels: [settings("Red")], lora: { region: 3, usePreset: true, modemPreset: 0, hopLimit: 3 } as any });
    expect(m.setChannel.mock.calls.map(([c]) => [c.index, c.settings.moduleSettings.positionPrecision])).toEqual([[0, 0], [1, 0]]);
  });
  test("si cambiar de red falla a la mitad, vuelve a la de antes", async () => {
    const m = mock();
    m.setChannel.mockRejectedValueOnce(new Error("x"));
    await expect(saveNetwork(as(m), { region: 1 } as any, board, { channels: [settings("Red")], lora: { region: 3, usePreset: true, modemPreset: 0, hopLimit: 3 } as any })).rejects.toThrow(/sigue en la red de antes/);
    expect(m.setConfig.mock.calls.at(-1)![0].payloadVariant.value.region).toBe(1);
    expect(m.setChannel.mock.calls.at(-1)![0]).toMatchObject({ index: 0, settings: { name: "Vieja" } });
    expect(m.commitEditSettings).toHaveBeenCalledTimes(1);
  });
  test("si tampoco puede volver, no guarda a medias y lo dice", async () => {
    const m = mock();
    m.setChannel.mockRejectedValue(new Error("x"));
    await expect(saveNetwork(as(m), { region: 1 } as any, board, { channels: [settings("Red")], lora: { region: 3, usePreset: true, modemPreset: 0, hopLimit: 3 } as any })).rejects.toThrow(/Reiniciala/);
    expect(m.commitEditSettings).not.toHaveBeenCalled();
  });
  test("guarda de a uno y corta en el primer error", async () => {
    const m = mock();
    m.setChannel.mockResolvedValueOnce(1).mockRejectedValueOnce(new Error("no"));
    await expect(saveChannels(as(m), [channel(1), channel(2), channel(3)])).rejects.toThrow();
    expect(m.setChannel.mock.calls.map(([c]) => c.index)).toEqual([1, 2]);
    expect(m.commitEditSettings).not.toHaveBeenCalled(); // commit reiniciaría la placa
  });
  test("el canal principal no se borra", async () => {
    const m = mock();
    await expect(removeChannel(as(m), 0)).rejects.toThrow();
    expect(m.setChannel).not.toHaveBeenCalled();
    await removeChannel(as(m), 2);
    expect(m.setChannel.mock.calls[0][0]).toMatchObject({ index: 2, role: 0 });
  });
  test("usar una red cambia solo lo necesario de la radio y el principal", async () => {
    const m = mock();
    const current = { region: 1, usePreset: true, modemPreset: 0, hopLimit: 3, txEnabled: true, txPower: 22, ignoreMqtt: true, channelNum: 0, overrideFrequency: 915 } as any;
    await saveNetwork(as(m), current, board, { channels: [{ ...settings("Red"), uplinkEnabled: true, downlinkEnabled: true }, settings("Otro")], lora: { region: 3, usePreset: true, modemPreset: 4, hopLimit: 4, channelNum: 9, txEnabled: false, txPower: 1 } as any });
    expect(m.setConfig.mock.calls[0][0].payloadVariant.value).toMatchObject({ region: 3, modemPreset: 4, hopLimit: 4, channelNum: 9, overrideFrequency: 0, txEnabled: true, txPower: 22, ignoreMqtt: true });
    expect(m.setChannel).toHaveBeenCalledTimes(1);
    expect(m.setChannel.mock.calls[0][0]).toMatchObject({ index: 0, role: 1, settings: { name: "Red", uplinkEnabled: false, downlinkEnabled: false, moduleSettings: { positionPrecision: 0 } } });
    expect(m.commitEditSettings).toHaveBeenCalledTimes(1);
  });
  test("sin datos de radio no cambia nada", async () => {
    const m = mock();
    await expect(saveNetwork(as(m), {} as any, board, { channels: [settings("Red")] })).rejects.toThrow();
    expect(m.setConfig).not.toHaveBeenCalled();
  });
});

describe("ubicación", () => {
  const primary = { index: 0, role: 1, settings: { name: "", psk: new Uint8Array([1]), moduleSettings: { positionPrecision: 13, isClientMuted: true } } } as any;
  const other = { index: 1, role: 2, settings: { name: "B", psk: new Uint8Array(32), moduleSettings: { positionPrecision: 32 } } } as any;
  const off = { index: 2, role: 0 } as any;
  const mock = () => {
    const order: string[] = [];
    return { order, setChannel: vi.fn(async (c: any) => { order.push(`canal ${c.index}=${c.settings.moduleSettings.positionPrecision}`); return 1; }), setFixedPosition: vi.fn(async (_a: number, _b: number) => { order.push("ubicación"); return 1; }), removeFixedPosition: vi.fn(async () => 1) };
  };
  const as = (m: object) => m as unknown as MeshDevice;
  const shared = (n: number) => ({ ...primary, settings: { ...primary.settings, moduleSettings: { ...primary.settings.moduleSettings, positionPrecision: n } } });
  test("para compartir menos, primero baja la precisión", async () => {
    const m = mock();
    await savePosition(as(m), [shared(32), other, off], -35.62, -61.36, 15);
    expect(m.order).toEqual(["canal 1=0", "canal 0=15", "ubicación"]);
    expect(m.setFixedPosition).toHaveBeenCalledWith(-35.62, -61.36);
    expect(m.setChannel.mock.calls[1][0].settings).toMatchObject({ name: "", moduleSettings: { isClientMuted: true } });
  });
  test("para compartir más, primero cambia la ubicación: la vieja nunca sale más precisa", async () => {
    const m = mock();
    await savePosition(as(m), [shared(0)], 1, 1, 32);
    expect(m.order).toEqual(["ubicación", "canal 0=32", "ubicación"]);
  });
  test("si falla la ubicación, la precisión no sube", async () => {
    const m = mock();
    m.setFixedPosition.mockRejectedValueOnce(new Error("x"));
    await expect(savePosition(as(m), [shared(0)], 1, 1, 32)).rejects.toThrow(/más precisión/);
    expect(m.setChannel).not.toHaveBeenCalled();
  });
  test("si falla bajar la precisión no manda la ubicación", async () => {
    const m = mock();
    m.setChannel.mockRejectedValueOnce(new Error("x"));
    await expect(savePosition(as(m), [shared(32)], 1, 1, 0)).rejects.toThrow(/puede seguir compartiendo/);
    expect(m.setFixedPosition).not.toHaveBeenCalled();
  });
  test("cambiar solo lo que se comparte", async () => {
    const m = mock();
    await saveSharing(as(m), [shared(32), other], 0);
    expect(m.order).toEqual(["canal 1=0", "canal 0=0"]);
  });
  test("sin compartir, todos los canales quedan en 0", async () => {
    const m = mock();
    await savePosition(as(m), [primary, other], 1, 1, 0);
    expect(m.order).toEqual(["canal 1=0", "canal 0=0", "ubicación"]);
  });
  test("no reescribe los canales que ya están bien", async () => {
    const m = mock();
    await savePosition(as(m), [primary], 1, 1, 13);
    expect(m.order).toEqual(["ubicación"]);
  });
  test("quitar", async () => {
    const m = mock();
    await clearPosition(as(m), [shared(13), other]);
    expect(m.order).toEqual(["canal 1=0", "canal 0=0"]);
    expect(m.removeFixedPosition).toHaveBeenCalled();
  });
});
