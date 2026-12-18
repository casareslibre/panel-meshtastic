// SerialPort falso que respeta la especificación (close() falla si los streams están tomados)
// con una placa Meshtastic mínima del otro lado.
import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import { Protobuf } from "@meshtastic/core";

const M = Protobuf.Mesh as any;

export class FakeSerialPort {
  readable: ReadableStream<Uint8Array> | null = null;
  writable: WritableStream<Uint8Array> | null = null;
  isOpen = false;
  /** Si es false, la placa no contesta nada. */
  answers = true;
  private ctrl?: ReadableStreamDefaultController<Uint8Array>;

  async open() {
    if (this.isOpen) throw new DOMException("The port is already open.", "InvalidStateError");
    this.isOpen = true;
    this.newReadable();
    this.writable = new WritableStream({ write: (chunk) => this.receive(chunk) });
  }
  private newReadable() {
    this.readable = new ReadableStream({ start: (c) => { this.ctrl = c; } });
  }
  async close() {
    if (!this.isOpen) throw new DOMException("The port is already closed.", "InvalidStateError");
    if (this.readable?.locked || this.writable?.locked) throw new TypeError("Cannot close a locked stream");
    this.isOpen = false;
    this.readable = this.writable = null;
  }
  /** Desenchufa el cable. */
  unplug() {
    const c = this.ctrl;
    this.readable = null;
    c?.error(new DOMException("The device has been lost.", "NetworkError"));
  }
  /** Error de lectura pasajero: la especificación entrega un readable nuevo. */
  glitch() {
    const c = this.ctrl;
    this.newReadable();
    c?.error(new DOMException("Buffer overrun", "BufferOverrunError"));
  }
  private receive(chunk: Uint8Array) {
    if (!this.answers) return;
    const to: any = fromBinary(M.ToRadioSchema, chunk.slice(4));
    if (to.payloadVariant.case !== "wantConfigId") return;
    this.send({ case: "myInfo", value: create(M.MyNodeInfoSchema, { myNodeNum: 42 }) });
    this.send({ case: "configCompleteId", value: to.payloadVariant.value });
  }
  private send(payloadVariant: unknown) {
    const b = toBinary(M.FromRadioSchema, create(M.FromRadioSchema, { payloadVariant } as any));
    this.ctrl?.enqueue(new Uint8Array([0x94, 0xc3, b.length >> 8, b.length & 0xff, ...b]));
  }
}
