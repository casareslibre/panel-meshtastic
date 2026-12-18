import { useState } from "preact/hooks";
import { Protobuf } from "@meshtastic/core";
import { removeChannel, saveChannels } from "../device/actions";
import type { SharedNetwork } from "../domain/channelLink";
import { channelId, freeIndex, isActive, newChannel, newKey, validateChannelName } from "../domain/channels";
import { CASARES_LIBRE, checkNetwork, isPublicChannel, networkOf, profileOf, type NetworkProfile } from "../domain/network";
import { Advanced } from "./Advanced";
import { ConfirmDialog } from "./ConfirmDialog";
import { JoinNetwork } from "./JoinNetwork";
import { ShareDialog } from "./ShareDialog";
import type { Board } from "./useBoard";

type Channel = Protobuf.Channel.Channel;
const Role = Protobuf.Channel.Channel_Role;
const nameOf = (c: Channel) => (c.role === Role.PRIMARY ? "Canal general" : c.settings?.name || `Canal ${c.index}`);

interface Props {
  board: Board;
  active: boolean;
  disabled: boolean;
  shared?: SharedNetwork;
  onShared(n: SharedNetwork | undefined): void;
  profile: NetworkProfile;
  onProfile(p: NetworkProfile): void;
}

export function Channels({ board, active, disabled, shared, onShared, profile, onProfile }: Props) {
  const { channels, loraConfig, primaryChannel } = board.state;
  const [name, setName] = useState("");
  const [created, setCreated] = useState<string | undefined>();
  const [sharing, setSharing] = useState<Channel | "red" | undefined>();
  const [nextProfile, setNextProfile] = useState<NetworkProfile | undefined>();

  const list = Object.values(channels).filter(isActive).sort((a, b) => a.role - b.role || a.index - b.index);
  const network = networkOf(loraConfig, list);
  const index = freeIndex(channels);
  const nameError = name ? validateChannelName(name) : undefined;
  const justCreated = list.find((c) => c.settings && channelId(c.settings) === created);
  const mine = profileOf(network);
  const matches = !!loraConfig && !!primaryChannel && checkNetwork(loraConfig, primaryChannel, profile).length === 0;
  const original = profile === CASARES_LIBRE || JSON.stringify([profile.region, profile.modemPreset, profile.hopLimit, profile.channelNum, channelId(profile.primary)]) === JSON.stringify([CASARES_LIBRE.region, CASARES_LIBRE.modemPreset, CASARES_LIBRE.hopLimit, CASARES_LIBRE.channelNum, channelId(CASARES_LIBRE.primary)]);

  const add = async () => {
    if (index === undefined || validateChannelName(name)) return;
    const settings = newChannel(name);
    const ok = await board.save((d) => saveChannels(d, [{ index, role: Role.SECONDARY, settings } as Channel]), `Listo: creaste el canal ${settings.name}.`, { reboots: false });
    if (ok) { setName(""); setCreated(channelId(settings)); }
  };

  return (
    <>
      <section class="tarjeta" aria-labelledby="t-canales">
        <h2 id="t-canales">Tus canales</h2>
        <ul class="placas">
          {list.map((c) => <ChannelCard key={c.index} channel={c} board={board} disabled={disabled} onShare={() => setSharing(c)} />)}
        </ul>
        <div class="acciones"><button onClick={() => setSharing("red")}>Compartir la red completa</button></div>
      </section>

      <section class="tarjeta" aria-labelledby="t-crear">
        <h2 id="t-crear">Crear un canal privado</h2>
        {justCreated && (
          <div class="mensaje info">
            <p>Ahora pasáselo a los demás: hasta que lo tengan, no leen lo que escribas ahí.</p>
            <button class="principal" onClick={() => setSharing(justCreated)}>Compartir {nameOf(justCreated)} ahora</button>
          </div>
        )}
        {index === undefined ? <p class="aviso">No entran más canales: una placa tiene lugar para 8. Borrá alguno para crear otro.</p> : (
          <form onSubmit={(e) => { e.preventDefault(); void add(); }}>
            <label for="canal-nuevo">Nombre del canal nuevo</label>
            <input id="canal-nuevo" type="text" autocomplete="off" value={name} aria-invalid={!!nameError} onInput={(e) => setName(e.currentTarget.value)} />
            {nameError && <p class="error-campo">{nameError}</p>}
            <p class="ayuda">El panel le pone una clave al azar. Solo lo leen las placas a las que se lo pases.</p>
            <div class="acciones"><button class="principal" type="submit" disabled={disabled || !!validateChannelName(name)}>Crear canal privado</button></div>
          </form>
        )}
      </section>

      <JoinNetwork board={board} active={active} disabled={disabled} shared={shared} onShared={onShared} />

      <section class="tarjeta" aria-labelledby="t-red">
        <h2 id="t-red">La configuración de la red</h2>
        <p class="ayuda">Es contra lo que el panel compara tu placa en “Mi placa”. Cambiarla acá no toca la placa.</p>
        <p>{original ? "Está la original de CasaresLibre." : "Está una que elegiste vos."}</p>
        <div class="acciones">
          <button disabled={!mine || matches} onClick={() => setNextProfile(mine)}>Usar la de esta placa como la de la red</button>
          {!original && <button onClick={() => setNextProfile(CASARES_LIBRE)}>Volver a la original</button>}
        </div>
      </section>

      {sharing === "red" && <ShareDialog title="Compartir la red completa" full network={network} isPrivate={list.some((c) => !isPublicChannel(c, primaryChannel))} onClose={() => setSharing(undefined)} />}
      {sharing && sharing !== "red" && (
        <ShareDialog title={`Compartir ${nameOf(sharing)}`} full={false} isPrivate={!isPublicChannel(sharing, primaryChannel)} onClose={() => setSharing(undefined)}
          network={{ channels: [network.channels[list.findIndex((c) => c.index === sharing.index)]].filter(Boolean) }} />
      )}
      {nextProfile && (
        <ConfirmDialog title="¿Cambiar la configuración de la red?" consequence="El panel va a avisar cuando una placa no coincida con esta configuración. Vale solo en esta compu."
          onCancel={() => setNextProfile(undefined)} onConfirm={() => { onProfile(nextProfile); setNextProfile(undefined); }} />
      )}
    </>
  );
}

function ChannelCard({ channel, board, disabled, onShare }: { channel: Channel; board: Board; disabled: boolean; onShare(): void }) {
  const primary = channel.role === Role.PRIMARY;
  const open = isPublicChannel(channel, board.state.primaryChannel);
  const name = nameOf(channel);
  const current = channel.settings?.name ?? "";
  const psk = channel.settings?.psk ?? new Uint8Array();
  const [showKey, setShowKey] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(current);
  const [confirming, setConfirming] = useState<"nombre" | "clave" | "borrar" | undefined>();
  const error = validateChannelName(draft);
  const close = () => setConfirming(undefined);

  const change = async (patch: { name?: string; psk?: Uint8Array }) => {
    close();
    const settings = { ...channel.settings, ...patch } as Protobuf.Channel.ChannelSettings;
    if (await board.save((d) => saveChannels(d, [{ ...channel, settings }]), "Guardado. Acordate de pasarles el link nuevo a los demás.", { reboots: false })) { setEditing(false); setShowKey(false); }
  };
  const warning = primary
    ? "El canal general define en qué frecuencia habla la placa: deja de escuchar a toda la red hasta que las demás tengan lo mismo."
    : "Los demás dejan de leerte en este canal hasta que les pases el link nuevo.";

  const editor = (
    <div class="campo">
      <label for={`nombre-${channel.index}`}>Nombre</label>
      <input id={`nombre-${channel.index}`} type="text" autocomplete="off" value={draft} onInput={(e) => setDraft(e.currentTarget.value)} />
      {draft !== current && error && <p class="error-campo">{error}</p>}
      <div class="acciones">
        <button disabled={disabled || draft.trim() === current || !!error} onClick={() => setConfirming("nombre")}>Guardar nombre</button>
        <button disabled={disabled} onClick={() => setConfirming("clave")}>Generar clave nueva</button>
      </div>
    </div>
  );

  return (
    <li>
      <h3>{name}</h3>
      <p>{open ? "Lo puede leer cualquiera que tenga una placa Meshtastic cerca." : "Privado: solo lo leen las placas que tengan su clave."}</p>
      {showKey && <p class="clave"><code>{btoa(String.fromCharCode(...psk)) || "Usa la del canal general"}</code></p>}
      <div class="acciones">
        <button aria-label={`Compartir ${name}`} onClick={onShare}>Compartir</button>
        {!open && <button aria-label={`${showKey ? "Esconder" : "Mostrar"} clave de ${name}`} onClick={() => setShowKey(!showKey)}>{showKey ? "Esconder clave" : "Mostrar clave"}</button>}
        {!primary && <button aria-label={`Editar ${name}`} aria-expanded={editing} onClick={() => { setDraft(current); setEditing(!editing); }}>Editar</button>}
        {!primary && <button aria-label={`Borrar ${name}`} disabled={disabled} onClick={() => setConfirming("borrar")}>Borrar</button>}
      </div>
      {primary ? <Advanced><p class="aviso">Si cambiás algo acá, la placa queda afuera de la red. Para hablar en privado, creá un canal aparte.</p>{editor}</Advanced> : editing && editor}
      {confirming === "nombre" && <ConfirmDialog title={`¿Cambiar el nombre de ${name}?`} before={current || "LongFast"} after={draft.trim()} consequence={warning} onCancel={close} onConfirm={() => void change({ name: draft.trim() })} />}
      {confirming === "clave" && <ConfirmDialog title={`¿Cambiar la clave de ${name}?`} before="La clave actual" after="Una clave nueva al azar" consequence={warning} onCancel={close} onConfirm={() => void change({ psk: newKey() })} />}
      {confirming === "borrar" && (
        <ConfirmDialog title={`¿Borrar ${name}?`} confirmText="Sí, borrar" consequence="Dejás de recibir y mandar mensajes ahí. Para volver, alguien te tiene que pasar el link. Los mensajes guardados en esta compu quedan."
          onCancel={close} onConfirm={() => { close(); void board.save((d) => removeChannel(d, channel.index), `Listo: borraste el canal ${name}.`, { reboots: false }); }} />
      )}
    </li>
  );
}
