import { Protobuf } from "@meshtastic/core";
import type { MeshDevice } from "@meshtastic/core";
import { saveRole, saveNames, saveRegion, rebootBoard } from "./actions";
import { deviceConfig, loraConfig } from "../test/fixtures";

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
