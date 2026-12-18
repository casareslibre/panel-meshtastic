import { Protobuf, Types } from "@meshtastic/core";
import { initialState, reduce, type BoardState } from "./state";
import { MY_NUM, nodeInfo, deviceConfig, loraConfig, config } from "../test/fixtures";

const S = Types.DeviceStatusEnum;

describe("reduce: estado de conexión", () => {
  test.each([
    [S.DeviceConnecting, "conectando"],
    [S.DeviceConnected, "conectando"],
    [S.DeviceConfiguring, "configurando"],
    [S.DeviceConfigured, "listo"],
    [S.DeviceDisconnected, "desconectado"],
  ])("status %i → %s", (status, expected) => {
    expect(reduce(initialState, { kind: "status", status }).status).toBe(expected);
  });

  test("al desconectarse conserva el último error", () => {
    const s = reduce({ ...initialState, status: "listo", lastError: "se cortó" }, { kind: "status", status: S.DeviceDisconnected });
    expect(s.status).toBe("desconectado");
    expect(s.lastError).toBe("se cortó");
  });
});

describe("reduce: nodos", () => {
  const withMe = reduce(initialState, { kind: "myNodeInfo", info: { myNodeNum: MY_NUM } as Protobuf.Mesh.MyNodeInfo });

  test("el nodo propio setea dueño, batería y uso del canal", () => {
    const s = reduce(withMe, { kind: "nodeInfo", node: nodeInfo({ num: MY_NUM, longName: "Placa de Prueba", shortName: "PRU", battery: 101, voltage: 4.259, channelUtilization: 3.4 }) });
    expect(s.owner).toEqual({ longName: "Placa de Prueba", shortName: "PRU" });
    expect(s.battery).toEqual({ level: 101, voltage: 4.259 });
    expect(s.channelUtilization).toBe(3.4);
  });

  test("otro nodo no cambia el dueño", () => {
    const s = reduce(withMe, { kind: "nodeInfo", node: nodeInfo({ num: 1002, longName: "CasaresLibre", shortName: "DOS" }) });
    expect(s.owner).toBeUndefined();
  });

  test("cuenta nodos distintos sin duplicar", () => {
    let s = withMe;
    for (const num of [MY_NUM, 1002, 1003, 1002]) s = reduce(s, { kind: "nodeInfo", node: nodeInfo({ num }) });
    expect(s.nodeCount).toBe(3);
  });

  test("si el nodo propio llega antes que myNodeInfo, igual se toma como dueño", () => {
    let s = reduce(initialState, { kind: "nodeInfo", node: nodeInfo({ num: MY_NUM, longName: "Placa de Prueba", shortName: "PRU" }) });
    s = reduce(s, { kind: "myNodeInfo", info: { myNodeNum: MY_NUM } as Protobuf.Mesh.MyNodeInfo });
    expect(s.owner?.shortName).toBe("PRU");
  });
});

describe("reduce: configuración, canal y metadatos", () => {
  test("config device y lora", () => {
    let s = reduce(initialState, { kind: "config", config: config("device", deviceConfig({ role: 2 })) });
    s = reduce(s, { kind: "config", config: config("lora", loraConfig()) });
    expect(s.deviceConfig?.role).toBe(2);
    expect(s.loraConfig?.hopLimit).toBe(3);
  });

  test("otros tipos de config no cambian nada", () => {
    expect(reduce(initialState, { kind: "config", config: config("display", {}) })).toEqual(initialState);
  });

  test("solo el canal primario se guarda", () => {
    const prim = { index: 0, role: Protobuf.Channel.Channel_Role.PRIMARY } as Protobuf.Channel.Channel;
    const sec = { index: 1, role: Protobuf.Channel.Channel_Role.DISABLED } as Protobuf.Channel.Channel;
    const s = reduce(reduce(initialState, { kind: "channel", channel: prim }), { kind: "channel", channel: sec });
    expect(s.primaryChannel).toBe(prim);
  });

  test("metadatos y error", () => {
    let s = reduce(initialState, { kind: "metadata", metadata: { firmwareVersion: "2.7.26.54e0d8d", hwModel: 67 } as Protobuf.Mesh.DeviceMetadata });
    s = reduce(s, { kind: "error", message: "uy" });
    expect(s.metadata).toEqual({ firmwareVersion: "2.7.26.54e0d8d", hwModel: "HELTEC_VISION_MASTER_E213" });
    expect(s.lastError).toBe("uy");
  });
});

test("reduce no muta el estado de entrada", () => {
  const before: BoardState = structuredClone(initialState);
  reduce(initialState, { kind: "status", status: S.DeviceConfigured });
  reduce(initialState, { kind: "nodeInfo", node: nodeInfo({ num: 1 }) });
  expect(initialState).toEqual(before);
});
