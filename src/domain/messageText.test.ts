import { messageBytes, validateMessage } from "./messageText";
test("valida vacío y largo en bytes", () => {
  expect(validateMessage("")).toBe("Escribí un mensaje.");
  expect(validateMessage("  \n ")).toBe("Escribí un mensaje.");
  expect(validateMessage("a".repeat(200))).toBeNull();
  expect(validateMessage("a".repeat(201))).toBe("Es muy largo: acortalo un poco.");
  expect(validateMessage("ñ".repeat(101))).toBe("Es muy largo: acortalo un poco.");
  expect(messageBytes("👋")).toBe(4);
});
