// Recuerda si a una placa le pudo quedar una edición sin cerrar. Reiniciarse la cierra: por eso se guarda el número de arranque.
const key = (me: number) => `panel.edicion.v1.${me}`;

export function markEdit(me: number, rebootCount = 0): void {
  try { localStorage.setItem(key(me), String(rebootCount)); } catch { /* guardado bloqueado */ }
}
export function clearEdit(me: number): void {
  try { localStorage.removeItem(key(me)); } catch { /* guardado bloqueado */ }
}
export function mayHaveOpenEdit(me: number, rebootCount = 0): boolean {
  try { return localStorage.getItem(key(me)) === String(rebootCount); } catch { return false; }
}
