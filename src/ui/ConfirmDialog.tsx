import { useEffect, useRef } from "preact/hooks";

interface Props {
  title: string;
  before?: string;
  after?: string;
  consequence: string;
  confirmText?: string;
  onConfirm(): void;
  onCancel(): void;
}

export function ConfirmDialog({ title, before, after, consequence, confirmText = "Sí, cambiar", onConfirm, onCancel }: Props) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { cancelRef.current?.focus(); }, []);
  return (
    <div class="fondo-dialogo">
      <div class="dialogo" role="dialog" aria-modal="true" aria-label={title} onKeyDown={(e) => { if (e.key === "Escape") onCancel(); }}>
        <h2>{title}</h2>
        {before !== undefined && after !== undefined && (
          <dl>
            <dt>Antes</dt><dd>{before}</dd>
            <dt>Después</dt><dd>{after}</dd>
          </dl>
        )}
        <p class="aviso">{consequence}</p>
        <div class="acciones">
          <button ref={cancelRef} onClick={onCancel}>Cancelar</button>
          <button class="principal" onClick={onConfirm}>{confirmText}</button>
        </div>
      </div>
    </div>
  );
}
