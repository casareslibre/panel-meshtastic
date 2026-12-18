import { useEffect, useRef } from "preact/hooks";
import { SECTIONS, readSection, review, type Section } from "../domain/settings";
import { Maintenance } from "./Maintenance";
import { NewKeys } from "./NewKeys";
import { QuickMessages } from "./QuickMessages";
import { SettingsSection } from "./SettingsSection";
import type { Board } from "./useBoard";
import type { View } from "./view";

interface Props { board: Board; disabled: boolean; view: View; setView(patch: (v: View) => Partial<View>): void }

export function Settings({ board, disabled, view, setView }: Props) {
  const { excludedModules, myNodeNum = 0, settings } = board.state;
  // Al entrar o salir de una sección desaparece el botón que se tocó: el cursor pasa al título.
  const title = useRef<HTMLHeadingElement>(null);
  const last = useRef(view.section);
  useEffect(() => {
    if (last.current !== view.section) title.current?.focus();
    last.current = view.section;
  }, [view.section]);
  const excluded = (s: Section) => ((s.excludedBit ?? 0) & excludedModules) !== 0;
  const open = SECTIONS.find((s) => s.id === view.section && !excluded(s));

  const back = <button class="discreto" onClick={() => setView(() => ({ section: undefined }))}>← Todos los ajustes</button>;

  if (view.section === "mantenimiento") return (
    <section class="tarjeta" aria-labelledby="t-seccion">
      {back}
      <h2 id="t-seccion" ref={title} tabIndex={-1}>Mantenimiento</h2>
      <Maintenance board={board} disabled={disabled} />
    </section>
  );

  if (open) {
    const key = `${myNodeNum}:${open.id}`;
    return (
      <section class="tarjeta" aria-labelledby="t-seccion">
        {back}
        <h2 id="t-seccion" ref={title} tabIndex={-1}>{open.title}</h2>
        <p class="ayuda">{open.help}</p>
        {open.id === "cannedMessage" && <QuickMessages board={board} disabled={disabled} draft={view.quick[myNodeNum]} onDraft={(text) => setView((v) => {
          const { [myNodeNum]: _, ...quick } = v.quick;
          return { quick: text === undefined ? quick : { ...quick, [myNodeNum]: text } };
        })} />}
        <SettingsSection key={key} board={board} section={open} disabled={disabled} draft={view.settings[key] ?? {}}
          onDraft={(change) => setView((v) => ({ settings: { ...v.settings, [key]: change(v.settings[key] ?? {}) } }))} />
        {open.id === "security" && <NewKeys board={board} disabled={disabled} />}
      </section>
    );
  }

  const list = (kind: Section["kind"]) => (
    <ul class="secciones">
      {SECTIONS.filter((s) => s.kind === kind).map((s) => {
        const { changes, errors } = review(s, readSection(s, settings[s.id]), view.settings[`${myNodeNum}:${s.id}`] ?? {}, settings);
        const pending = Object.keys({ ...changes, ...errors }).length > 0 || (s.id === "cannedMessage" && view.quick[myNodeNum] !== undefined);
        return (
          <li key={s.id}>
            <button disabled={excluded(s)} onClick={() => setView(() => ({ section: s.id }))}>
              <strong>{s.title}</strong>
              <span class="ayuda">{excluded(s) ? "Tu placa no trae esta función." : s.help}</span>
              {pending && <span class="recomendada">Sin guardar</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
  return (
    <section class="tarjeta" aria-labelledby="t-ajustes">
      <h2 id="t-ajustes" ref={title} tabIndex={-1}>Ajustes</h2>
      <p class="ayuda">El nombre, el uso y la región se cambian en Mi placa. Los canales tienen su propia pestaña.</p>
      <h3 class="grupo">La placa</h3>
      {list("config")}
      <h3 class="grupo">Mantenimiento</h3>
      <ul class="secciones"><li>
        <button onClick={() => setView(() => ({ section: "mantenimiento" }))}><strong>Mantenimiento</strong><span class="ayuda">Apagarla, vaciar la lista de placas o volver todo a como viene de fábrica.</span></button>
      </li></ul>
      <h3 class="grupo">Funciones extra</h3>
      <p class="ayuda">Nada de esto hace falta para mandar mensajes.</p>
      {list("module")}
    </section>
  );
}
