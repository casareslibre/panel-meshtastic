import type { TargetedKeyboardEvent } from "preact";

export interface Tab<T extends string> { id: T; label: string; badge?: number }

interface Props<T extends string> { tabs: Tab<T>[]; current: T; onSelect(id: T): void }

export function Tabs<T extends string>({ tabs, current, onSelect }: Props<T>) {
  const onKeyDown = (e: TargetedKeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = tabs.findIndex((t) => t.id === current);
    const next = tabs[(i + step + tabs.length) % tabs.length];
    onSelect(next.id);
    e.currentTarget.querySelector<HTMLElement>(`#pestana-${next.id}`)?.focus();
  };
  return (
    <div class="pestanas" role="tablist" aria-label="Secciones" onKeyDown={onKeyDown}>
      {tabs.map((t) => (
        <button key={t.id} id={`pestana-${t.id}`} role="tab" aria-selected={t.id === current} aria-controls={`hoja-${t.id}`} tabIndex={t.id === current ? 0 : -1} onClick={() => onSelect(t.id)}>
          {t.label}{!!t.badge && <> <span class="globito" aria-label={`${t.badge} sin leer`}>{t.badge}</span></>}
        </button>
      ))}
    </div>
  );
}
