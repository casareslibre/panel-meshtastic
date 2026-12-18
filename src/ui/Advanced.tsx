import type { ComponentChildren } from "preact";

export function Advanced({ children }: { children: ComponentChildren }) {
  return (
    <details>
      <summary>Avanzado</summary>
      {children}
    </details>
  );
}
