import { useState } from "preact/hooks";
import { upkeep, type Upkeep } from "../device/actions";
import { ConfirmDialog } from "./ConfirmDialog";
import type { BoardState } from "../device/state";
import type { Board, SaveOptions } from "./useBoard";

interface Job { what: Upkeep; title: string; help: string; button: string; ask: string; consequence: string; confirm: string; ok: string; word?: string; options?: SaveOptions }

const START_OVER = "Después vas a tener que elegir de nuevo la región, el nombre y el uso.";
/** De fábrica viene sin región: si todavía tiene una, no se borró. */
const wiped: SaveOptions = { verifyAfterReboot: true, verify: (s: BoardState) => (s.loraConfig?.region ? "La placa sigue con sus ajustes: no se borró nada. Probá de nuevo." : undefined) };
const JOBS: Job[] = [
  { what: "apagar", title: "Apagar", help: "Para guardarla o transportarla sin gastar batería.", button: "Apagar la placa", ask: "¿Apagar la placa?",
    consequence: "Deja de recibir y de repetir mensajes. Para volver a prenderla hay que tocar su botón: no se puede desde acá.", confirm: "Sí, apagar", ok: "Listo: la placa se apaga en unos segundos.", options: { farewell: { text: "La placa se apagó. Para prenderla, tocá su botón. Si el panel no se reconecta solo, tocá Conectar.", comesBack: true } } },
  { what: "olvidar-placas", title: "Olvidar las placas que conoce", help: "Vacía la lista de placas. Sirve si está llena de placas viejas.", button: "Olvidar las placas", ask: "¿Olvidar las placas que conoce?",
    consequence: "Se borra la lista, menos las favoritas. Las demás van a ir apareciendo de nuevo solas, pero puede tardar horas, y hasta entonces no vas a poder mandarles mensajes directos.", confirm: "Sí, olvidarlas", ok: "Listo: la placa olvidó la lista y se reinicia." },
  { what: "restaurar-ajustes", title: "Restaurar los ajustes", help: "Vuelve todo a como viene de fábrica, pero conserva la identidad de la placa.", button: "Restaurar los ajustes", ask: "¿Restaurar los ajustes de fábrica?",
    consequence: `Se pierden todos los ajustes, los canales con sus claves y la lista de placas. ${START_OVER}`, confirm: "Sí, restaurar", ok: "Listo: la placa volvió a los ajustes de fábrica.", options: wiped },
  { what: "borrar-todo", title: "Borrar todo", help: "Para regalarla o venderla: no queda nada tuyo adentro.", button: "Borrar todo", ask: "¿Borrar todo lo que tiene la placa?",
    consequence: `Se pierden los ajustes, los canales, la lista de placas y las claves de la placa. No se puede deshacer. Las placas que ya la conocen no van a poder cifrarle mensajes directos hasta que la borren de su lista. ${START_OVER}`, confirm: "Sí, borrar todo", ok: "Listo: la placa quedó vacía.", word: "BORRAR", options: wiped },
];

export function Maintenance({ board, disabled }: { board: Board; disabled: boolean }) {
  const [job, setJob] = useState<Job | undefined>();
  return (
    <>
      {JOBS.map((j) => (
        <div key={j.what} class="campo">
          <h3>{j.title}</h3>
          <p class="ayuda">{j.help}</p>
          <div class="acciones"><button disabled={disabled} onClick={() => setJob(j)}>{j.button}</button></div>
        </div>
      ))}
      {job && (
        <ConfirmDialog title={job.ask} consequence={job.consequence} confirmText={job.confirm} word={job.word} onCancel={() => setJob(undefined)}
          onConfirm={() => { setJob(undefined); void board.save((d) => upkeep(d, job.what), job.ok, { ...job.options, edit: false }); }} />
      )}
    </>
  );
}
