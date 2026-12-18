import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef } from "preact/hooks";

/** Diálogo nativo: el resto de la página queda inactivo y Escape funciona siempre. */
export function Modal({ title, onClose, children }: { title: string; onClose(): void; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const before = document.activeElement as HTMLElement | null;
    const native = typeof el.showModal === "function";
    if (native) el.showModal();
    else el.setAttribute("open", "");
    el.querySelector<HTMLElement>("[data-inicial]")?.focus();
    return () => { if (native && el.open) el.close(); before?.focus(); };
  }, []);
  return (
    <dialog ref={ref} class="dialogo" aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}
      onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); } }}>
      <h2>{title}</h2>
      {children}
    </dialog>
  );
}
