import { Modal } from "./Modal";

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
  return (
    <Modal title={title} onClose={onCancel}>
        {before !== undefined && after !== undefined && (
          <dl>
            <dt>Antes</dt><dd>{before}</dd>
            <dt>Después</dt><dd>{after}</dd>
          </dl>
        )}
        <p class="aviso">{consequence}</p>
        <div class="acciones">
          <button data-inicial onClick={onCancel}>Cancelar</button>
          <button class="principal" onClick={onConfirm}>{confirmText}</button>
        </div>
    </Modal>
  );
}
