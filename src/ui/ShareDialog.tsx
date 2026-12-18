import { useState } from "preact/hooks";
import qrcode from "qrcode-generator";
import { Modal } from "./Modal";
import { officialLink, panelLink, type SharedNetwork } from "../domain/channelLink";

interface Props { title: string; network: SharedNetwork; isPrivate: boolean; /** La red completa, o un canal suelto. */ full: boolean; onClose(): void }

function qrSvg(text: string): string {
  const qr = qrcode(0, "L");
  qr.addData(text);
  qr.make();
  // Blanco y negro fijos: en modo oscuro muchos lectores no leen un QR invertido.
  return `data:image/svg+xml,${encodeURIComponent(qr.createSvgTag({ cellSize: 4, margin: 16, scalable: true }))}`;
}

export function ShareDialog({ title, network, isPrivate, full, onClose }: Props) {
  const [copied, setCopied] = useState<"si" | "no" | undefined>();
  const forApp = officialLink(network, !full);
  const forPanel = panelLink(network, location.origin + location.pathname);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(forPanel);
      setCopied("si");
    } catch {
      setCopied("no");
    }
  };
  return (
    <Modal title={title} onClose={onClose}>
        {isPrivate && <p class="aviso">Quien tenga este link puede leer y escribir en el canal. Pasáselo solo a gente de confianza.</p>}
        {full && !network.lora && <p class="aviso">Tu placa tiene ajustes de radio hechos a mano, que no entran en el link: la otra persona los tiene que poner igual para escucharte.</p>}
        <p><strong>Con el celu:</strong> escaneá este QR y abrilo con la app de Meshtastic.</p>
        <img class="qr" src={qrSvg(forApp)} alt="QR para sumarse" />
        {full && <p class="ayuda">En la app, este QR reemplaza los canales que la otra persona tenga.</p>}
        <p><strong>Con una compu:</strong> mandale el link. Se abre en este panel y solo agrega lo que falte.</p>
        {copied === "si" && <p role="status">Link copiado.</p>}
        {copied === "no" && (
          <div class="campo">
            <label for="link-copiar">Link</label>
            <input id="link-copiar" type="text" readOnly value={forPanel} onFocus={(e) => e.currentTarget.select()} />
            <p class="ayuda">No pude copiarlo solo: seleccionalo y copialo a mano.</p>
          </div>
        )}
        <div class="acciones">
          <button data-inicial onClick={onClose}>Cerrar</button>
          <button class="principal" onClick={() => void copy()}>Copiar link</button>
        </div>
    </Modal>
  );
}
