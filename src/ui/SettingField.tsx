import { useState } from "preact/hooks";
import { describeValue, optionsOf, type Field } from "../domain/settings";

interface Props { id: string; field: Field; value: any; error?: string; disabled: boolean; onChange(v: unknown): void }

export function SettingField({ id, field: f, value, error, disabled, onChange }: Props) {
  const [visible, setVisible] = useState(false);
  const tech = <span class="tecnico">{f.name}</span>;
  const help = (
    <div id={`${id}-ayuda`}>
      <p class="ayuda">{f.help}{f.recommended !== undefined && <> <strong>Recomendado: {describeValue(f, f.recommended)}.</strong></>}</p>
      {error && <p class="error-campo">{error}</p>}
    </div>
  );
  const common = { id, disabled, "aria-describedby": `${id}-ayuda`, "aria-invalid": !!error };

  if (f.type === "switch") return (
    <div class="campo">
      <label class="interruptor"><input type="checkbox" {...common} checked={value} onChange={(e) => onChange(e.currentTarget.checked)} /><span>{f.label} {tech}</span></label>
      {help}
    </div>
  );
  if (f.type === "flags") return (
    <fieldset class="campo" aria-describedby={`${id}-ayuda`} disabled={disabled}>
      <legend>{f.label} {tech}</legend>
      {help}
      {f.options.map(([bit, label]) => (
        <label key={bit} class="interruptor"><input type="checkbox" checked={(value & bit) !== 0} onChange={() => onChange((value ^ bit) >>> 0)} /><span>{label}</span></label>
      ))}
    </fieldset>
  );
  const hidden = f.type === "secret" || f.type === "pin";
  return (
    <div class="campo">
      <label for={id}>{f.label}{f.type === "number" && f.unit ? ` (${f.unit})` : ""} {tech}</label>
      {f.type === "choice" || f.type === "seconds" ? (
        <select {...common} value={String(value)} onChange={(e) => onChange(Number(e.currentTarget.value))}>
          {optionsOf(f, value).map(([v, label]) => <option key={v} value={String(v)}>{label}</option>)}
        </select>
      ) : (
        <div class="con-boton">
          <input {...common} type={(hidden && !visible ? "password" : "text") as "text"} autoComplete={hidden ? "new-password" : "off"} spellcheck={false}
            inputMode={f.type === "number" ? "decimal" : f.type === "pin" ? "numeric" : undefined} value={value} onInput={(e) => onChange(e.currentTarget.value)} />
          {hidden && <button aria-label={`${visible ? "Ocultar" : "Mostrar"} ${f.label.toLowerCase()}`} onClick={() => setVisible(!visible)}>{visible ? "Ocultar" : "Mostrar"}</button>}
        </div>
      )}
      {help}
    </div>
  );
}
