import { MeshDevice, Protobuf } from "@meshtastic/core";

test("la librería carga y expone los enums", () => {
  expect(typeof MeshDevice).toBe("function");
  expect(Protobuf.Config.Config_DeviceConfig_Role.ROUTER_LATE).toBe(11);
  expect(Protobuf.Config.Config_LoRaConfig_RegionCode.US).toBe(1);
});
