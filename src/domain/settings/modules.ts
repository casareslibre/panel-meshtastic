// Funciones extra, en el orden en que se muestran.
import { BY_MODEL, gpio } from "./config";
import type { Field, Section } from "./types";

const NEVER: [number, string][] = [[2147483647, "Nunca"]];
const RANGE = "Manda mensajes sin parar y ocupa la red de todos. Acordate de apagarla al terminar.";
const USB = "El panel puede dejar de funcionar por USB con esta placa.";
const NONE = "0 es ninguno.";
const DECIDES = "Lo que decide la placa";
const EVENTS: [number, string][] = [[0, "Nada"], [17, "Arriba"], [18, "Abajo"], [19, "Izquierda"], [20, "Derecha"], [10, "Elegir"], [27, "Volver"], [24, "Cancelar"]];
const enabled = (help: string, danger?: string, when: (value: any) => boolean = () => true): Field =>
  ({ type: "switch", name: "enabled", label: "Activar", help, ...(danger && { danger: (n: any, _c: any, { value }: any) => (n && when(value) ? danger : undefined) }) });
const whenOn = (text: string) => (n: any) => (n ? text : undefined);

export const MODULE_SECTIONS: Section[] = [
  { id: "telemetry", kind: "module", title: "Estado y sensores", help: "Cada cuánto informa su batería y lo que miden sus sensores.", excludedBit: 32, fields: [
    { type: "switch", name: "deviceTelemetryEnabled", unknownNo: 14, label: "Compartir el estado con la red", help: "Les cuenta a las demás su batería y cuánto usa la radio. Apagado, solo lo ves vos." },
    { type: "seconds", name: "deviceUpdateInterval", label: "Informar el estado cada", help: "Solo si lo compartís con la red. Más seguido la ocupa más.", min: 1800, zero: DECIDES, extra: NEVER, recommended: 0 },
    { type: "switch", name: "environmentMeasurementEnabled", label: "Medir el clima", help: "Temperatura, humedad y presión, si la placa tiene un sensor conectado." },
    { type: "seconds", name: "environmentUpdateInterval", label: "Informar el clima cada", help: "Más seguido ocupa la red.", min: 1800, zero: DECIDES, extra: NEVER },
    { type: "switch", name: "environmentScreenEnabled", label: "Mostrar el clima en la pantalla", help: "Agrega una página con las mediciones." },
    { type: "switch", name: "environmentDisplayFahrenheit", label: "Temperatura en Fahrenheit", help: "Solo cambia lo que se ve en la placa.", advanced: true },
    { type: "switch", name: "powerMeasurementEnabled", label: "Medir voltaje y corriente", help: "Con un medidor conectado. Sirve para controlar un panel solar." },
    { type: "seconds", name: "powerUpdateInterval", label: "Informar voltaje y corriente cada", help: "Más seguido ocupa la red.", min: 1800, zero: DECIDES, extra: NEVER },
    { type: "switch", name: "powerScreenEnabled", label: "Mostrar voltaje y corriente en la pantalla", help: "Agrega una página con las mediciones.", advanced: true },
    { type: "switch", name: "airQualityEnabled", label: "Medir la calidad del aire", help: "Con un sensor de partículas conectado.", advanced: true },
    { type: "seconds", name: "airQualityInterval", label: "Informar la calidad del aire cada", help: "Más seguido ocupa la red.", min: 1800, zero: DECIDES, extra: NEVER, advanced: true },
    { type: "switch", name: "healthMeasurementEnabled", label: "Medir el pulso", help: "Con un sensor de salud conectado. Lo que mide se comparte con la red.", advanced: true, danger: whenOn("Tus datos de salud se van a compartir con la red.") },
    { type: "seconds", name: "healthUpdateInterval", label: "Informar el pulso cada", help: "Más seguido ocupa la red.", min: 1800, zero: DECIDES, extra: NEVER, advanced: true },
    { type: "switch", name: "healthScreenEnabled", label: "Mostrar el pulso en la pantalla", help: "Agrega una página con las mediciones.", advanced: true },
  ] },
  { id: "externalNotification", kind: "module", title: "Avisos", help: "Luz, sonido o vibración cuando llega un mensaje. Hace falta que la placa los traiga o se los agregues.", excludedBit: 4, fields: [
    enabled("Prende los avisos."),
    { type: "switch", name: "alertMessage", label: "Prender la luz con cada mensaje", help: "Usa la salida principal." },
    { type: "switch", name: "alertMessageBuzzer", label: "Sonar con cada mensaje", help: "Necesita un zumbador." },
    { type: "switch", name: "alertMessageVibra", label: "Vibrar con cada mensaje", help: "Necesita un motorcito de vibración." },
    { type: "seconds", name: "nagTimeout", label: "Repetir el aviso durante", help: "Para no perdértelo.", max: 3600, zero: "No repetir" },
    { type: "switch", name: "alertBell", label: "Prender la luz con una campana", help: "Algunas placas mandan un mensaje con campana para llamar la atención.", advanced: true },
    { type: "switch", name: "alertBellBuzzer", label: "Sonar con una campana", help: "Necesita un zumbador.", advanced: true },
    { type: "switch", name: "alertBellVibra", label: "Vibrar con una campana", help: "Necesita un motorcito de vibración.", advanced: true },
    { type: "switch", name: "usePwm", label: "Tocar una melodía", help: "En vez de un pitido, con zumbadores comunes.", advanced: true },
    { type: "switch", name: "useI2sAsBuzzer", label: "Usar el parlante", help: "En las placas que traen parlante.", advanced: true },
    { type: "number", name: "outputMs", label: "Duración de cada aviso", help: "0 deja 1 segundo.", min: 0, max: 60000, unit: "milisegundos", advanced: true },
    { type: "switch", name: "active", label: "La salida se activa en alto", help: BY_MODEL, advanced: true },
    gpio("output", "Pin de la luz"), gpio("outputBuzzer", "Pin del zumbador"), gpio("outputVibra", "Pin de la vibración"),
  ] },
  { id: "cannedMessage", kind: "module", title: "Mensajes rápidos", help: "Mensajes ya escritos para mandar con el botón de la placa, sin celular.", excludedBit: 64, fields: [
    { type: "switch", name: "sendBell", label: "Mandarlos con campana", help: "Hace sonar las placas que tienen avisos con campana." },
    { type: "switch", name: "updown1Enabled", label: "Usar tres botones", help: "Arriba, abajo y elegir. Se configuran con los pines de abajo.", advanced: true },
    { type: "switch", name: "rotary1Enabled", label: "Usar una perilla", help: "Se configura con los pines de abajo.", advanced: true },
    gpio("inputbrokerPinA", "Pin A", NONE), gpio("inputbrokerPinB", "Pin B", NONE), gpio("inputbrokerPinPress", "Pin de elegir", NONE),
    { type: "choice", name: "inputbrokerEventCw", label: "Al girar a la derecha", help: "Qué hace la perilla.", options: EVENTS, advanced: true },
    { type: "choice", name: "inputbrokerEventCcw", label: "Al girar a la izquierda", help: "Qué hace la perilla.", options: EVENTS, advanced: true },
    { type: "choice", name: "inputbrokerEventPress", label: "Al apretar", help: "Qué hace la perilla.", options: EVENTS, advanced: true },
  ] },
  { id: "mqtt", kind: "module", title: "Puente a internet", help: "Une redes lejanas pasando los mensajes por internet (MQTT). Además hay que permitirlo en cada canal, desde la app.", excludedBit: 1, fields: [
    enabled("Necesita WiFi prendido, o un celular con la app que haga de puente.", "Los mensajes de los canales que lo permitan van a salir a internet."),
    { type: "text", name: "address", label: "Servidor", help: "Vacío usa el público de Meshtastic.", maxBytes: 63 },
    { type: "text", name: "username", label: "Usuario", help: "Vacío usa el del servidor público.", maxBytes: 63 },
    { type: "secret", name: "password", label: "Contraseña", help: "Vacía usa la del servidor público.", maxBytes: 31 },
    { type: "switch", name: "encryptionEnabled", label: "Mandar cifrado", help: "El servidor no puede leer los mensajes.", recommended: true, danger: (n) => (n ? undefined : "El servidor, y cualquiera que entre a él, va a poder leer los mensajes.") },
    { type: "switch", name: "tlsEnabled", label: "Conexión segura", help: "Protege la conexión con el servidor. Tiene que aceptarla.", advanced: true },
    { type: "text", name: "root", label: "Tema principal", help: "Separa tu red de las demás en el mismo servidor.", maxBytes: 31, advanced: true },
    { type: "switch", name: "proxyToClientEnabled", label: "Usar internet del celular", help: "Con la app abierta en el celular. Este panel no hace de puente.", advanced: true },
  ], check: (v, { network }): Record<string, string> => (v.enabled && !v.proxyToClientEnabled && !network?.wifiEnabled && !network?.ethEnabled
    ? { enabled: "Necesita una salida a internet: primero prendé el WiFi, o activá «Usar internet del celular» en Avanzado." } : {}) },
  { id: "neighborInfo", kind: "module", title: "Vecinos", help: "Cuenta qué placas escucha directo, para armar un mapa de la red.", excludedBit: 512, fields: [
    enabled("Junta la lista de las placas cercanas."),
    { type: "seconds", name: "updateInterval", label: "Contarlo cada", help: "Lo mínimo son 4 horas.", min: 14400, zero: DECIDES },
    { type: "switch", name: "transmitOverLora", label: "Mandarlo también por radio", help: "Ocupa la red. No funciona en el canal general público.", advanced: true },
  ] },
  { id: "rangeTest", kind: "module", title: "Prueba de alcance", help: "Una placa manda un mensaje cada tanto y con otra caminás para ver hasta dónde llega. Apagala al terminar.", excludedBit: 16, fields: [
    enabled("Activala en las dos placas.", RANGE, (v) => v.sender > 0),
    { type: "seconds", name: "sender", label: "Mandar un mensaje cada", help: "Solo en la placa que queda quieta.", min: 30, max: 3600, zero: "No mandar (solo escuchar)", danger: whenOn(RANGE) },
    { type: "switch", name: "save", label: "Guardar los resultados", help: "En un archivo dentro de la placa.", advanced: true },
  ] },
  { id: "storeForward", kind: "module", title: "Guardar y reenviar", help: "Una placa guarda los mensajes y se los pasa a las que estaban apagadas.", excludedBit: 8, fields: [
    enabled("Necesita una placa con memoria extra (PSRAM)."),
    { type: "switch", name: "isServer", label: "Esta placa guarda los mensajes", help: "Alcanza con una en toda la red." },
    { type: "switch", name: "heartbeat", label: "Avisar que está disponible", help: "Ocupa un poco la red.", advanced: true },
    { type: "number", name: "records", label: "Cuántos guardar", help: "0 deja lo que decide la placa.", min: 0, max: 100000, advanced: true },
    { type: "number", name: "historyReturnMax", label: "Cuántos reenviar", help: "0 deja lo que decide la placa.", min: 0, max: 1000, advanced: true },
    { type: "number", name: "historyReturnWindow", label: "De cuánto tiempo atrás", help: "0 deja lo que decide la placa.", min: 0, max: 100000, unit: "minutos", advanced: true },
  ] },
  { id: "detectionSensor", kind: "module", title: "Sensor de detección", help: "Avisa a la red cuando un sensor conectado se activa: una puerta, un movimiento.", excludedBit: 2048, fields: [
    enabled("Necesita un sensor conectado a un pin."),
    { type: "text", name: "name", label: "Nombre del sensor", help: "Aparece en el aviso. Por ejemplo: Tranquera.", maxBytes: 19 },
    { type: "seconds", name: "minimumBroadcastSecs", label: "Espera mínima entre avisos", help: "Para no ocupar la red.", zero: DECIDES },
    { type: "seconds", name: "stateBroadcastSecs", label: "Avisar el estado cada", help: "Aunque no haya pasado nada, para saber que sigue andando.", zero: "Solo cuando se activa" },
    { type: "switch", name: "sendBell", label: "Avisar con campana", help: "Hace sonar las placas que tienen avisos con campana." },
    { ...gpio("monitorPin", "Pin del sensor", NONE), advanced: false } as Field,
    { type: "choice", name: "detectionTriggerType", label: "Cuándo se activa", help: "Depende del sensor.", options: [[0, "Cuando la señal está baja"], [1, "Cuando la señal está alta"], [2, "Cuando baja"], [3, "Cuando sube"], [4, "Cuando cambia (activo en bajo)"], [5, "Cuando cambia (activo en alto)"]], advanced: true },
    { type: "switch", name: "usePullup", label: "Usar la resistencia interna", help: BY_MODEL, advanced: true },
  ] },
  { id: "paxcounter", kind: "module", title: "Contador de personas", help: "Calcula cuánta gente hay cerca contando celulares, sin identificarlos.", excludedBit: 4096, fields: [
    enabled("Solo cuenta si el Bluetooth y el WiFi de la placa están apagados."),
    { type: "seconds", name: "paxcounterUpdateInterval", label: "Informar cada", help: "Más seguido ocupa la red.", zero: DECIDES },
    { type: "number", name: "wifiThreshold", label: "Señal mínima por WiFi", help: "Más cerca de 0 cuenta solo lo más cercano.", min: -120, max: 0, unit: "dBm", advanced: true },
    { type: "number", name: "bleThreshold", label: "Señal mínima por Bluetooth", help: "Más cerca de 0 cuenta solo lo más cercano.", min: -120, max: 0, unit: "dBm", advanced: true },
  ] },
  { id: "ambientLighting", kind: "module", title: "Luz de color", help: "Para las placas que traen una luz de colores.", excludedBit: 1024, fields: [
    { type: "switch", name: "ledState", label: "Luz prendida", help: "Queda con el color de abajo." },
    ...([["red", "Rojo"], ["green", "Verde"], ["blue", "Azul"]] as const).map(([name, label]): Field => ({ type: "number", name, label, help: "De 0 a 255.", min: 0, max: 255 })),
    { type: "number", name: "current", label: "Intensidad", help: "Más intensidad gasta más batería.", min: 0, max: 31, advanced: true },
  ] },
  { id: "serial", kind: "module", title: "Puerto serie", help: "Para conectar otro aparato por cable a los pines de la placa.", excludedBit: 2, fields: [
    enabled("Usa los pines de abajo, no el USB.", USB, (v) => v.overrideConsoleSerialPort),
    { type: "choice", name: "mode", label: "Para qué", help: "Depende de lo que conectes.", options: [[0, "Normal"], [1, "Simple"], [2, "Protocolo Meshtastic"], [3, "Mensajes de texto"], [4, "Posiciones NMEA"], [5, "CalTopo"], [6, "Estación de clima WS85"], [7, "Equipo solar Victron (VE.Direct)"]] },
    { type: "choice", name: "baud", label: "Velocidad", help: "Tiene que ser igual en el otro aparato.", options: [[0, "La de fábrica"], ...[110, 300, 600, 1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200, 230400, 460800, 576000, 921600].map((b, i): [number, string] => [i + 1, `${b} baudios`])] },
    { ...gpio("rxd", "Pin RX"), advanced: false } as Field, { ...gpio("txd", "Pin TX"), advanced: false } as Field,
    { type: "switch", name: "echo", label: "Devolver lo recibido", help: "Para probar la conexión.", advanced: true },
    { type: "number", name: "timeout", label: "Espera para dar por terminado un mensaje", help: "0 deja lo que decide la placa.", min: 0, max: 60000, unit: "milisegundos", advanced: true },
    { type: "switch", name: "overrideConsoleSerialPort", label: "Usar el puerto USB para esto", help: "Solo para los modos NMEA y CalTopo.", advanced: true, danger: whenOn(USB) },
  ] },
  { id: "remoteHardware", kind: "module", title: "Pines a distancia", help: "Leer o activar los pines de la placa desde otra.", excludedBit: 256, fields: [
    enabled("Permite usar los pines a distancia.", "Otras placas de tus canales van a poder leer y activar pines de esta."),
    { type: "switch", name: "allowUndefinedPinAccess", label: "Permitir cualquier pin", help: "Sin esto, solo los que estén declarados.", advanced: true, danger: whenOn("Otra placa podría activar un pin que la radio o la pantalla estén usando y dañarla.") },
  ] },
  { id: "audio", kind: "module", title: "Voz", help: "Hablar por radio, solo en placas de 2,4 GHz con micrófono y parlante.", excludedBit: 128, fields: [
    { type: "switch", name: "codec2Enabled", label: "Activar", help: "Solo en la región de 2,4 GHz." },
    { type: "choice", name: "bitrate", label: "Calidad", help: "Más calidad ocupa más la red.", options: [[0, "La de fábrica"], [1, "3200"], [2, "2400"], [3, "1600"], [4, "1400"], [5, "1300"], [6, "1200"], [7, "700"], [8, "700B"]] },
    gpio("pttPin", "Pin para hablar"), gpio("i2sWs", "Pin WS"), gpio("i2sSd", "Pin SD"), gpio("i2sDin", "Pin DIN"), gpio("i2sSck", "Pin SCK"),
  ] },
];
