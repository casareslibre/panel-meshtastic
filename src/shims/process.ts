// @meshtastic/core (vía tslog) lee process.version y process.cwd() al cargar.
// En el navegador process no existe: hay que definirlo ANTES de importar la librería.
export function installProcess(target: any): void {
  target.process ??= { version: "", env: {}, cwd: () => "" };
}

installProcess(globalThis);
