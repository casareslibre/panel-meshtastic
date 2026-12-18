import { useState } from "preact/hooks";
import { saveRole } from "../device/actions";
import { ADVANCED_ROLES, ROLE_OPTIONS, isDangerousRole, roleLabel, roleTechName, type Role } from "../domain/roles";
import { Advanced } from "./Advanced";
import { ConfirmDialog } from "./ConfirmDialog";
import type { Board } from "./useBoard";

const ROUTER_WARNING = ROLE_OPTIONS.find((o) => o.warning)!.warning!;

export function RoleWizard({ board, disabled }: { board: Board; disabled: boolean }) {
  const config = board.state.deviceConfig;
  const [edited, setEdited] = useState<Role | undefined>();
  const [confirming, setConfirming] = useState(false);
  if (!config) return null;
  const selected = edited ?? config.role;

  const save = async () => {
    setConfirming(false);
    const ok = await board.save((d) => saveRole(d, config, selected), `Guardado: ${roleLabel(selected)}. Si la placa se reinicia, es normal.`);
    if (ok) setEdited(undefined);
  };

  const option = (role: Role, title: string, help?: string, recommended = false) => (
    <label class="opcion" key={role}>
      <input type="radio" name="rol" checked={selected === role} onChange={() => setEdited(role)} />
      <span>
        {title} {recommended && <span class="recomendada">Recomendada</span>}
        {help && <span class="ayuda" style="display:block">{help}</span>}
        <span class="tecnico">{roleTechName(role)}</span>
      </span>
    </label>
  );

  return (
    <section class="tarjeta" aria-labelledby="t-rol">
      <h2 id="t-rol">¿Para qué vas a usar esta placa?</h2>
      <fieldset aria-labelledby="t-rol">
        {ROLE_OPTIONS.map((o) => option(o.role, o.title, o.help, o.recommended))}
        <Advanced>{ADVANCED_ROLES.map((r) => option(r, roleLabel(r)))}</Advanced>
      </fieldset>
      <div class="acciones">
        <button class="principal" disabled={disabled || selected === config.role} onClick={() => (isDangerousRole(selected) ? setConfirming(true) : void save())}>Guardar</button>
      </div>
      {confirming && (
        <ConfirmDialog title="¿Cambiar el uso de la placa?" before={roleLabel(config.role)} after={roleLabel(selected)}
          consequence={ROUTER_WARNING} onConfirm={save} onCancel={() => setConfirming(false)} />
      )}
    </section>
  );
}
