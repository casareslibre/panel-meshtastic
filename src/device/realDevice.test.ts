// Con la librería de verdad: lo que se manda, su eco y su confirmación, de punta a punta.
import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import { Protobuf, type Types } from "@meshtastic/core";
import { sendMessage } from "./actions";
import { connectBoard } from "./connection";
import { reduceMessages, type StoredMessage } from "./messages";
import type { BoardEvent } from "./state";

const M = Protobuf.Mesh as any;

test("un directo sale cifrado y queda Entregado cuando confirma el destinatario", async () => {
  let toPanel!: ReadableStreamDefaultController<any>;
  const say = (kase: string, value: unknown) => toPanel.enqueue({ type: "packet", data: toBinary(M.FromRadioSchema, create(M.FromRadioSchema, { payloadVariant: { case: kase, value } })) });
  const sent: any[] = [];
  const transport = {
    fromDevice: new ReadableStream({ start(c) { toPanel = c; } }),
    toDevice: new WritableStream<Uint8Array>({
      write(bytes) {
        const v = (fromBinary(M.ToRadioSchema, bytes) as any).payloadVariant;
        if (v.case === "wantConfigId") { say("myInfo", create(M.MyNodeInfoSchema, { myNodeNum: 1001 })); say("configCompleteId", v.value); }
        if (v.case !== "packet") return;
        sent.push(v.value);
        const payload = toBinary(M.RoutingSchema, create(M.RoutingSchema, { variant: { case: "errorReason", value: 0 } }));
        say("packet", create(M.MeshPacketSchema, { id: 5, from: 1002, to: 1001, payloadVariant: { case: "decoded", value: create(M.DataSchema, { portnum: 5, requestId: v.value.id, payload }) } }));
      },
    }),
    disconnect: async () => {},
  } as unknown as Types.Transport;

  let list: StoredMessage[] = [];
  const seen: (string | undefined)[] = [];
  const onEvent = (ev: BoardEvent) => {
    if (ev.kind !== "message" && ev.kind !== "ack") return;
    list = reduceMessages(list, ev, 1001);
    seen.push(list[0]?.delivery);
  };
  const r = await connectBoard(onEvent, { createTransport: async () => transport, timeoutMs: 3000 });
  if (!r.ok) throw new Error(r.message);
  sendMessage(r.session.device, "¿llegó?", 1002, 0, () => { throw new Error("no debía fallar"); }, new Uint8Array(32).fill(3));
  await vi.waitFor(() => expect(list[0]?.delivery).toBe("entregado"), 3000);
  expect(seen).toEqual(["enviando", "entregado"]);
  expect(list[0]).toMatchObject({ text: "¿llegó?", from: 1001, to: 1002, encrypted: true });
  expect(sent[0]).toMatchObject({ pkiEncrypted: true, to: 1002, wantAck: true });
  await r.session.disconnect();
});
