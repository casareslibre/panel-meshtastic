import { create, toBinary } from "@bufbuild/protobuf";
import { Protobuf } from "@meshtastic/core";
import { BROADCAST, readPacket } from "./packets";
import { textPacket } from "../test/fixtures";

const M = Protobuf.Mesh as any;
const Port = Protobuf.Portnums.PortNum;
const routing = (requestId: number, error: number, from = 1002) =>
  create(M.MeshPacketSchema, {
    from, to: 1001, id: 5, rxTime: 100,
    payloadVariant: { case: "decoded", value: create(M.DataSchema, { portnum: Port.ROUTING_APP, requestId, payload: toBinary(M.RoutingSchema, create(M.RoutingSchema, { variant: { case: "errorReason", value: error } })) }) },
  }) as any;
const only = (p: any, kind: string, now?: number) => readPacket(p, now).find((e) => e.kind === kind) as any;

test("lee un mensaje de texto", () => {
  expect(only(textPacket({ id: 9, from: 1002, text: "¿Qué tal, ñandú? 👋", rxTime: 100 }), "message").message)
    .toEqual({ id: 9, from: 1002, to: BROADCAST, channel: 0, text: "¿Qué tal, ñandú? 👋", at: 100_000, emoji: false, encrypted: false });
});
test("sin hora de la placa usa la de la compu", () => {
  expect(only(textPacket({ rxTime: 0 }), "message", 5000).message.at).toBe(5000);
});
test("una reacción conserva emoji y replyId", () => {
  expect(only(textPacket({ text: "👍", emoji: 1, replyId: 33 }), "message").message).toMatchObject({ emoji: true, replyId: 33, text: "👍" });
});
test("una confirmación devuelve el id del mensaje", () => {
  expect(only(routing(77, 0), "ack")).toEqual({ kind: "ack", id: 77, from: 1002, error: 0 });
  expect(only(routing(77, 5, 1001), "ack")).toEqual({ kind: "ack", id: 77, from: 1001, error: 5 });
});
test("calcula los saltos y conserva la señal", () => {
  expect(only(textPacket({ hopStart: 3, hopLimit: 1, rxSnr: -4.5, rxRssi: -101 }), "heard")).toMatchObject({ num: 1002, hops: 2, snr: -4.5, rssi: -101, viaMqtt: false });
  expect(only(textPacket({ hopStart: 0, hopLimit: 3 }), "heard").hops).toBeUndefined();
});
test("sin datos de radio no inventa señal", () => {
  const h = only(textPacket({ rxSnr: 0, rxRssi: 0 }), "heard");
  expect(h.snr).toBeUndefined();
  expect(h.rssi).toBeUndefined();
});
test("un paquete cifrado solo cuenta como escuchado", () => {
  const p = create(M.MeshPacketSchema, { from: 1002, to: 1, id: 1, payloadVariant: { case: "encrypted", value: new Uint8Array([1]) } }) as any;
  expect(readPacket(p).map((e) => e.kind)).toEqual(["heard"]);
});
test("datos corruptos no rompen", () => {
  const p = routing(1, 0);
  p.payloadVariant.value.payload = new Uint8Array([0xff, 0xff, 0xff]);
  expect(readPacket(p).map((e) => e.kind)).toEqual(["heard"]);
});

test("una hora futura se toma como ahora", () => {
  expect(only(textPacket({ rxTime: 9_000 }), "message", 5000).message.at).toBe(5000);
  expect(only(textPacket({ rxTime: 9_000 }), "heard", 5000).at).toBe(5000);
});
