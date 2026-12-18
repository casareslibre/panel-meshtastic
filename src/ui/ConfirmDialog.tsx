import { useState } from "preact/hooks";
import { Modal } from "./Modal";

interface Props {
  title: string;
  before?: string;
  after?: string;
  consequence: string;
  confirmText?: string;
  /** Para lo que no tiene vuelta atrás: hay que escribirla para poder confirmar. */
  word?: string;
  onConfirm(): void;
  onCancel(): void;
}

export function ConfirmDialog({ title, before, after, consequence, confirmText = "Sí, cambiar", word, onConfirm, onCancel }: Props) {
  const [typed, setTyped] = useState("");
  return (
    <Modal title={title} onClose={onCancel}>
        {before !== undefined && after !== undefined && (
          <dl>
            <dt>Antes</dt><dd>{before}</dd>
            <dt>Después</dt><dd>{after}</dd>
          </dl>
        )}
        <p class="aviso">{consequence}</p>
        {word && (
          <div class="campo">
            <label for="palabra">Para confirmar, escribí {word}</label>
            <input id="palabra" type="text" autoComplete="off" value={typed} onInput={(e) => setTyped(e.currentTarget.value)} />
          </div>
        )}
        <div class="acciones">
          <button data-inicial onClick={onCancel}>Cancelar</button>
          <button class="principal" disabled={!!word && typed.trim().toUpperCase() !== word} onClick={onConfirm}>{confirmText}</button>
        </div>
    </Modal>
  );
}
