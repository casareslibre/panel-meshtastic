// Verifica que los mensajes armados como objetos planos se codifican bien (mismo formato que usa la librería).
import { Protobuf } from "@meshtastic/core";
import { fromBinary, toBinary } from "@bufbuild/protobuf";

import { roleConfig, regionConfig, ownerMessage } from "./actions";
import { deviceConfig, loraConfig } from "../test/fixtures";

test("roleConfig se codifica y decodifica con el rol nuevo y el resto intacto", () => {
  const bin = toBinary((Protobuf.Config as any).ConfigSchema, roleConfig(deviceConfig(), Protobuf.Config.Config_DeviceConfig_Role.CLIENT_MUTE) as any);
  const back: any = fromBinary((Protobuf.Config as any).ConfigSchema, bin);
  expect(back.payloadVariant.case).toBe("device");
  const v = back.payloadVariant.value as Protobuf.Config.Config_DeviceConfig;
  expect(v.role).toBe(1);
  expect(v.nodeInfoBroadcastSecs).toBe(10800);
  expect(v.tzdef).toBe("GMT3");
});

test("regionConfig se codifica con la región nueva", () => {
  const bin = toBinary((Protobuf.Config as any).ConfigSchema, regionConfig(loraConfig(), Protobuf.Config.Config_LoRaConfig_RegionCode.ANZ) as any);
  const v = (fromBinary((Protobuf.Config as any).ConfigSchema, bin) as any).payloadVariant.value as Protobuf.Config.Config_LoRaConfig;
  expect(v.region).toBe(6);
  expect(v.hopLimit).toBe(3);
  expect(v.txPower).toBe(30);
});

test("ownerMessage se codifica con los nombres", () => {
  const u: any = fromBinary((Protobuf.Mesh as any).UserSchema, toBinary((Protobuf.Mesh as any).UserSchema, ownerMessage({ isLicensed: true, isUnmessagable: true } as any, "Placa de Prueba", "TST") as any));
  expect(u.longName).toBe("Placa de Prueba");
  expect(u.shortName).toBe("TST");
  expect(u.isLicensed).toBe(true);
  expect(u.isUnmessagable).toBe(true);
});
