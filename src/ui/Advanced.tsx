import type { ComponentChildren } from "preact";

export function Advanced({ children, open }: { children: ComponentChildren; open?: boolean }) {
  return (
    <details open={open || undefined}>
      <summary>Avanzado</summary>
      {children}
    </details>
  );
}
