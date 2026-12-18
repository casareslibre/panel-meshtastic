import { useEffect, useState } from "preact/hooks";
import { saveSection } from "../device/actions";
import { adjusted, describeValue, readSection, review, toDraft, type Draft, type Section } from "../domain/settings";
import { Advanced } from "./Advanced";
import { ConfirmDialog } from "./ConfirmDialog";
import { SettingField } from "./SettingField";
import type { BoardState } from "../device/state";
import type { Board } from "./useBoard";

const USB_CLOSED = "Listo: esta placa ya no se maneja por USB. Para volver a activarlo, entrá desde la app del celular por Bluetooth.";
const pick = (d: Draft, keep: (key: string) => boolean): Draft => Object.fromEntries(Object.entries(d).filter(([k]) => keep(k)));

interface Props { board: Board; section: Section; draft: Draft; disabled: boolean; onDraft(change: (d: Draft) => Draft): void }

export function SettingsSection({ board, section, draft, disabled, onDraft }: Props) {
  const [confirming, setConfirming] = useState(false);
  const all = board.state.settings;
  const raw = all[section.id];
  const current = readSection(section, raw);
  // Lo editado que ya es igual a lo de la placa deja de estar pendiente. Solo al llegar datos: al escribir molestaría.
  useEffect(() => {
    if (!current) return;
    const { changes, errors } = review(section, current, draft, all);
    if (Object.keys(draft).some((k) => !(k in changes) && !(k in errors))) onDraft((d) => pick(d, (k) => k in changes || k in errors));
  }, [raw]);
  if (!current) return <p class="aviso">La placa todavía no mandó estos ajustes. Si no aparecen en un rato, desconectala y volvé a conectarla.</p>;

  const { changes, errors, dangers } = review(section, current, draft, all);
  const changedFields = section.fields.filter((f) => f.name in changes);
  const summary = (from: any) => changedFields.map((f) => `${f.label}: ${describeValue(f, from[f.name])}`).join(" · ");
  const field = (f: Section["fields"][number]) => (
    <SettingField key={f.name} id={`ajuste-${section.id}-${f.name}`} field={f} disabled={disabled} error={errors[f.name]}
      value={f.name in draft ? draft[f.name] : toDraft(f, current[f.name])} onChange={(v) => onDraft((d) => ({ ...d, [f.name]: v }))} />
  );
  const advanced = section.fields.filter((f) => f.advanced);

  const save = async () => {
    setConfirming(false);
    const sent = draft;
    const verify = (after: BoardState) => {
      const { text, settled } = adjusted(section, current, readSection(section, after.settings[section.id]), changes);
      // Lo que se haya seguido editando en el medio no se toca.
      onDraft((d) => pick(d, (k) => !settled.includes(k) || d[k] !== sent[k]));
      return text;
    };
    const closesUsb = section.id === "security" && changes.serialEnabled === false;
    await board.save((d) => saveSection(d, section, current, changes), `Guardado: ${section.title}. Si la placa se reinicia, es normal.`,
      { edit: false, verify, farewell: closesUsb ? { text: USB_CLOSED, comesBack: false } : undefined });
  };

  return (
    <>
      {section.fields.filter((f) => !f.advanced).map(field)}
      {advanced.length > 0 && <Advanced open={advanced.some((f) => errors[f.name])}>{advanced.map(field)}</Advanced>}
      <div class="acciones">
        <button class="principal" disabled={disabled || !changedFields.length || Object.keys(errors).length > 0} onClick={() => (dangers.length ? setConfirming(true) : void save())}>Guardar</button>
        {Object.keys(draft).length > 0 && <button onClick={() => onDraft(() => ({}))}>Deshacer</button>}
      </div>
      {confirming && (
        <ConfirmDialog title="¿Guardar estos cambios?" before={summary(current)} after={summary(changes)} confirmText="Sí, guardar"
          consequence={dangers.join(" ")} onConfirm={save} onCancel={() => setConfirming(false)} />
      )}
    </>
  );
}
