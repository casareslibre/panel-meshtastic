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

  test("otros tipos de config solo quedan en settings", () => {
    expect(reduce(initialState, { kind: "config", config: config("display", {}) })).toEqual({ ...initialState, settings: { display: {} } });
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

describe("reduce: placas en vivo", () => {
  const base = [1001, 1002].reduce((s, num) => reduce(s, { kind: "nodeInfo", node: { ...nodeInfo({ num, longName: `Placa ${num}` }), lastHeard: 500 } as any }), initialState);

  test("user, posición y telemetría actualizan la placa sin borrar lo demás", () => {
    let s = reduce(base, { kind: "position", num: 1002, position: { latitudeI: 1, longitudeI: 2 } as any });
    s = reduce(s, { kind: "telemetry", num: 1002, metrics: { batteryLevel: 50 } as any });
    s = reduce(s, { kind: "user", num: 1002, user: { longName: "Nueva", shortName: "NV" } as any });
    expect(s.nodes[1002]).toMatchObject({ lastHeard: 500, position: { latitudeI: 1 }, deviceMetrics: { batteryLevel: 50 }, user: { longName: "Nueva" } });
    expect(base.nodes[1002].position).toBeUndefined();
  });
  test("la telemetría propia actualiza la batería", () => {
    const s = reduce({ ...base, myNodeNum: 1001 }, { kind: "telemetry", num: 1001, metrics: { batteryLevel: 50, voltage: 3.9 } as any });
    expect(s.battery).toEqual({ level: 50, voltage: 3.9 });
  });
  test("una placa nunca vista aparece al escucharla", () => {
    const s = reduce(base, { kind: "heard", num: 1003, at: 9000, viaMqtt: false });
    expect(s.nodeCount).toBe(3);
    expect(s.nodes[1003]).toMatchObject({ num: 1003, lastHeard: 9 });
  });
  test("heard actualiza última vez, señal y saltos", () => {
    const s = reduce(base, { kind: "heard", num: 1002, at: 900_000, snr: -3, rssi: -90, hops: 1, viaMqtt: false });
    expect(s.nodes[1002]).toMatchObject({ lastHeard: 900, snr: -3, hopsAway: 1, user: { longName: "Placa 1002" } });
    expect(s.rssi[1002]).toBe(-90);
  });
  test("un dato viejo no pisa uno más nuevo", () => {
    const s = reduce(base, { kind: "heard", num: 1002, at: 900_000, snr: -3, viaMqtt: false });
    expect(reduce(s, { kind: "heard", num: 1002, at: 600_000, snr: -20, viaMqtt: false }).nodes[1002]).toMatchObject({ lastHeard: 900, snr: -3 });
    expect(reduce(s, { kind: "nodeInfo", node: { ...nodeInfo({ num: 1002 }), lastHeard: 500 } as any }).nodes[1002].lastHeard).toBe(900);
  });
  test("favorite cambia solo esa placa", () => {
    const s = reduce(base, { kind: "favorite", num: 1002, favorite: true });
    expect(s.nodes[1002].isFavorite).toBe(true);
    expect(s.nodes[1001]).toBe(base.nodes[1001]);
  });
  test("guarda los canales por número", () => {
    const s = reduce(initialState, { kind: "channel", channel: { index: 2, role: 2 } as any });
    expect(s.channels[2].index).toBe(2);
    expect(s.primaryChannel).toBeUndefined();
  });
});

test("una posición sin coordenadas no borra la conocida", () => {
  const good = reduce(initialState, { kind: "position", num: 1002, position: { latitudeI: 5, longitudeI: 6 } as any });
  expect(reduce(good, { kind: "position", num: 1002, position: { time: 1 } as any }).nodes[1002].position).toMatchObject({ latitudeI: 5 });
});
test("una placa con la hora adelantada no queda congelada", () => {
  const s = reduce(initialState, { kind: "nodeInfo", node: { ...nodeInfo({ num: 1002 }), lastHeard: Math.floor(Date.now() / 1000) + 99_999 } as any });
  expect(reduce(s, { kind: "heard", num: 1002, at: Date.now() + 1000, snr: -3, viaMqtt: false }).nodes[1002].snr).toBe(-3);
});

test("guarda los ajustes de cada sección y módulo", () => {
  let s = reduce(initialState, { kind: "config", config: { payloadVariant: { case: "display", value: { screenOnSecs: 60 } } } as any });
  s = reduce(s, { kind: "moduleConfig", config: { payloadVariant: { case: "mqtt", value: { enabled: true } } } as any });
  s = reduce(s, { kind: "metadata", metadata: { firmwareVersion: "2.7.26", hwModel: 67, excludedModules: 128 } as any });
  expect(s.settings.display.screenOnSecs).toBe(60);
  expect(s.settings.mqtt.enabled).toBe(true);
  expect(s.excludedModules).toBe(128);
});
