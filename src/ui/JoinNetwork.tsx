import { useState } from "preact/hooks";
import { Protobuf } from "@meshtastic/core";
import { SaveError, saveChannels, saveNetwork } from "../device/actions";
import { readLink, type SharedNetwork } from "../domain/channelLink";
import { planImport, type ImportItem } from "../domain/channels";
import { checkNetwork, isPublicChannel, profileOf } from "../domain/network";
import { ConfirmDialog } from "./ConfirmDialog";
import { QrScanner } from "./QrScanner";
import { FIELD } from "./Summary";
import type { Board } from "./useBoard";

const Role = Protobuf.Channel.Channel_Role;
const asChannel = (i: ImportItem) => ({ index: i.index, role: Role.SECONDARY, settings: i.settings }) as Protobuf.Channel.Channel;
const STATUS: Record<ImportItem["status"], string> = { nuevo: "se agrega", "ya-esta": "ya lo tenés", "sin-lugar": "no entra: tu placa ya tiene 8 canales" };
const plural = (n: number) => `${n} ${n === 1 ? "canal" : "canales"}`;

interface Props { board: Board; active: boolean; disabled: boolean; shared?: SharedNetwork; onShared(n: SharedNetwork | undefined): void }

export function JoinNetwork({ board, active, disabled, shared, onShared }: Props) {
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [scanning, setScanning] = useState(false);
  if (scanning && !active) setScanning(false); // la cámara no queda prendida de fondo

  const read = (text: string): boolean => {
    const r = readLink(text);
    setError(r.ok ? undefined : r.message);
    if (r.ok) { onShared(r.network); setLink(""); setScanning(false); }
    return r.ok;
  };

  return (
    <section class="tarjeta" aria-labelledby="t-sumarse">
      <h2 id="t-sumarse">Sumarse con un link o un QR</h2>
      <form onSubmit={(e) => { e.preventDefault(); read(link); }}>
        <label for="link">Link que te pasaron</label>
        <input id="link" type="text" autocomplete="off" value={link} onInput={(e) => { setLink(e.currentTarget.value); setError(undefined); }} />
        {error && <p class="error-campo" role="alert">{error}</p>}
        <div class="acciones">
          <button type="submit" disabled={!link.trim()}>Ver qué trae</button>
          <button type="button" disabled={scanning} onClick={() => { setError(undefined); setScanning(true); }}>Escanear un QR</button>
        </div>
      </form>
      {scanning && active && <QrScanner onText={(t) => { const ok = readLink(t).ok; if (ok) read(t); return ok; }} onClose={() => setScanning(false)} />}
      {shared && <Preview board={board} disabled={disabled} shared={shared} onClose={() => onShared(undefined)} />}
    </section>
  );
}

function Preview({ board, disabled, shared, onClose }: { board: Board; disabled: boolean; shared: SharedNetwork; onClose(): void }) {
  const { channels, loraConfig, primaryChannel } = board.state;
  const [confirming, setConfirming] = useState(false);
  const plan = planImport(shared, channels);
  const fresh = plan.filter((i) => i.status === "nuevo");
  const target = profileOf(shared);
  const diffs = target && loraConfig && primaryChannel ? checkNetwork(loraConfig, primaryChannel, target) : [];
  const losesKey = !!primaryChannel && !isPublicChannel(primaryChannel) && diffs.some((d) => d.field === "channel");

  const add = () => board.save((d) => saveChannels(d, fresh.map(asChannel)), `Listo: ${fresh.length === 1 ? "se agregó" : "se agregaron"} ${plural(fresh.length)}.`, { reboots: false });
  const adopt = () => {
    setConfirming(false);
    void board.save((d) => {
      if (!loraConfig) throw new SaveError("La placa todavía no mandó su configuración de radio.");
      return saveNetwork(d, loraConfig, Object.values(channels), shared);
    }, "Listo: la placa usa la configuración de esta red. Si se reinicia, es normal.");
  };

  return (
    <section class="vista-previa" aria-label="Red compartida">
      <h3>Esto trae el link</h3>
      <ul>
        {plan.map((i, n) => (
          <li key={n}>
            <strong>{i.settings.name || "Canal general"}</strong>: {STATUS[i.status]}
            {i.status === "nuevo" && isPublicChannel(asChannel(i)) && <span class="ayuda"> Ojo: lo puede leer cualquiera.</span>}
          </li>
        ))}
      </ul>
      {shared.radioProblem && <p class="aviso">Esta red tiene ajustes de radio que el panel no sabe copiar. Podés agregar los canales, pero tu placa no va a escuchar a las demás hasta que los pongas igual.</p>}
      {!shared.lora && !shared.radioProblem && <p class="ayuda">El link trae solo canales. Para escucharse, las placas también tienen que usar la misma región y modo de radio.</p>}
      {diffs.length > 0 && (
        <div class="aviso">
          <p><strong>Esta red usa otra configuración de radio.</strong> Si no la cambiás, tu placa no va a escuchar a las demás:</p>
          <ul>{diffs.map((d) => <li key={d.field}>{FIELD[d.field]}: tenés {d.actual}, la red usa {d.expected}.</li>)}</ul>
          <div class="acciones"><button disabled={disabled} onClick={() => setConfirming(true)}>Usar la configuración de esta red</button></div>
        </div>
      )}
      <p class="ayuda">Agregar canales no borra los que ya tenés ni comparte tu ubicación.</p>
      {fresh.length === 0 && !plan.some((i) => i.status === "sin-lugar") && <p class="mensaje info">Ya tenés todos los canales de este link ✓</p>}
      <div class="acciones">
        {fresh.length > 0 && <button class="principal" disabled={disabled} onClick={() => void add()}>Agregar {plural(fresh.length)}</button>}
        <button onClick={onClose}>{fresh.length ? "No, cerrar" : "Cerrar"}</button>
      </div>
      {confirming && (
        <ConfirmDialog title="¿Usar la configuración de esta red?"
          before={diffs.map((d) => `${FIELD[d.field]}: ${d.actual}`).join(" · ")} after={diffs.map((d) => `${FIELD[d.field]}: ${d.expected}`).join(" · ")}
          consequence={`Tu placa deja de comunicarse con la red que usa ahora y se reinicia.${losesKey ? " Tu canal principal es privado y se reemplaza: si no tenés su link guardado, no lo vas a poder recuperar." : ""}`}
          onConfirm={adopt} onCancel={() => setConfirming(false)} />
      )}
    </section>
  );
}
