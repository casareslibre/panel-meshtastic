import { useEffect, useRef, useState } from "preact/hooks";

const EVERY_MS = 200;

/** Lee un QR con la cámara. La imagen no sale de la compu. `onText` devuelve si el texto servía. */
export function QrScanner({ onText, onClose }: { onText(text: string): boolean; onClose(): void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  const [wrong, setWrong] = useState(false);
  const latest = useRef(onText);
  latest.current = onText;

  useEffect(() => {
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    let closed = false;
    const stop = () => { closed = true; clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); stream = undefined; };
    void (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        stream = s;
        if (closed) { stop(); return; }
        const { default: jsQR } = await import("jsqr");
        const video = videoRef.current;
        if (closed || !video) return;
        video.srcObject = s;
        await video.play();
        if (closed) return;
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        timer = setInterval(() => {
          if (!ctx || !video.videoWidth) return;
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          ctx.drawImage(video, 0, 0);
          const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const text = jsQR(data, width, height)?.data;
          if (!text) return;
          if (latest.current(text)) stop();
          else setWrong(true);
        }, EVERY_MS);
      } catch {
        if (!closed) setFailed(true);
        stop();
      }
    })();
    return stop;
  }, []);

  if (failed) return <p class="error-campo" role="alert">No pude usar la cámara. Pegá el link.</p>;
  return (
    <div class="campo">
      <video ref={videoRef} class="camara" muted playsInline aria-label="Cámara para leer el QR" />
      <p class="ayuda">{wrong ? "Ese QR no es de una red Meshtastic." : "Mostrale el QR a la cámara."}</p>
      <button onClick={onClose}>Cerrar cámara</button>
    </div>
  );
}
