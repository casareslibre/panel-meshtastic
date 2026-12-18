import { formatWithOptions } from "./node-empty";
import { installProcess } from "./process";

test("define process solo si falta", () => {
  const sinProcess: any = {};
  installProcess(sinProcess);
  expect(sinProcess.process.version).toBe("");
  expect(sinProcess.process.cwd()).toBe("");
  const original = { version: "v1" };
  const conProcess: any = { process: original };
  installProcess(conProcess);
  expect(conProcess.process).toBe(original);
});

test("formatear un log nunca falla (BigInt, ciclos)", () => {
  const ciclo: any = {}; ciclo.yo = ciclo;
  expect(formatWithOptions({}, "a", 1n, { n: 2n }, ciclo)).toMatch(/^a 1/);
});
