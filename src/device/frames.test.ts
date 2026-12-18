import { frameDecoder } from "./frames";

const frame = (...data: number[]) => [0x94, 0xc3, data.length >> 8, data.length & 255, ...data];
async function decode(...chunks: number[][]) {
  const out: any[] = [];
  const { readable, writable } = frameDecoder();
  const w = writable.getWriter();
  const done = (async () => { for await (const o of readable as any) out.push(o); })();
  for (const c of chunks) await w.write(new Uint8Array(c));
  await w.close();
  await done;
  return out.map((o) => (o.type === "packet" ? [...o.data] : o.type));
}
test("una clave que contiene los bytes de inicio no rompe la lectura", async () => {
  const warn = vi.spyOn(console, "warn");
  const packet = [1, 2, 0x94, 0xc3, 0xff, 0xff, 3];
  expect(await decode([...frame(...packet), ...frame(9)])).toEqual([packet, [9]]);
  expect(warn).not.toHaveBeenCalled();
});
test("paquetes cortados en cualquier lugar", async () => {
  const all = [...frame(1, 0x94, 0xc3), ...frame(2)];
  for (let i = 1; i < all.length; i++) expect(await decode(all.slice(0, i), all.slice(i))).toEqual([[1, 0x94, 0xc3], [2]]);
  expect(await decode(...all.map((b) => [b]))).toEqual([[1, 0x94, 0xc3], [2]]);
});
test("texto suelto y un inicio falso se saltean", async () => {
  expect(await decode([65, 66, 0x94, 67, ...frame(7)])).toEqual([[7]]);
  expect(await decode([0x94, 0xc3, 0xff, 0xff, ...frame(7)])).toEqual([[7]]);
});
