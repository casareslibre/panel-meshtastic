import { useState } from "preact/hooks";
import { saveNames } from "../device/actions";
import { validateLongName, validateShortName } from "../domain/names";
import type { Board } from "./useBoard";

export function NamesForm({ board, disabled }: { board: Board; disabled: boolean }) {
  const owner = board.state.owner;
  const [editedLong, setLong] = useState<string | undefined>();
  const [editedShort, setShort] = useState<string | undefined>();
  const long = editedLong ?? owner?.longName ?? "";
  const short = editedShort ?? owner?.shortName ?? "";
  const longError = editedLong !== undefined ? validateLongName(long) : null;
  const shortError = editedShort !== undefined ? validateShortName(short) : null;
  const changed = long !== (owner?.longName ?? "") || short !== (owner?.shortName ?? "");
  const invalid = validateLongName(long) !== null || validateShortName(short) !== null;

  const { nodes, myNodeNum } = board.state;
  const user = myNodeNum === undefined ? undefined : nodes[myNodeNum]?.user;

  const save = async () => {
    const ok = await board.save((d) => saveNames(d, user, long.trim(), short.trim()), "Guardado. Las demás placas van a ver el nombre nuevo en un rato.");
    if (ok) { setLong(undefined); setShort(undefined); }
  };

  return (
    <section class="tarjeta" aria-labelledby="t-nombre">
      <h2 id="t-nombre">Nombre</h2>
      <div class="campo">
        <label for="largo">Nombre completo <span class="tecnico">longName</span></label>
        <input id="largo" type="text" value={long} aria-invalid={!!longError} onInput={(e) => setLong(e.currentTarget.value)} />
        <p class="ayuda">Así te ven los demás. Por ejemplo, tu nombre o el lugar donde está la placa.</p>
        {longError && <p class="error-campo">{longError}</p>}
      </div>
      <div class="campo">
        <label for="corto">Nombre corto <span class="tecnico">shortName</span></label>
        <input id="corto" type="text" value={short} aria-invalid={!!shortError} onInput={(e) => setShort(e.currentTarget.value)} />
        <p class="ayuda">Hasta 4 letras: es lo que aparece en el mapa y en las pantallas chicas.</p>
        {shortError && <p class="error-campo">{shortError}</p>}
      </div>
      <div class="acciones">
        <button class="principal" disabled={disabled || !changed || invalid} onClick={save}>Guardar</button>
      </div>
    </section>
  );
}
