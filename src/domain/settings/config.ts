// Ajustes del equipo, en el orden en que se muestran. Los límites son los del firmware 2.7.26.
import type { Field, Section } from "./types";

/** Para los pines y las calibraciones. */
export const BY_MODEL = "Depende del modelo de placa: si no estás seguro, no lo toques.";
export const gpio = (name: string, label: string, zero = "0 deja el que trae de fábrica."): Field => ({ type: "number", name, label, help: `${BY_MODEL} ${zero}`, min: 0, max: 255, advanced: true });
const OUT = "Si las demás placas no tienen lo mismo, esta deja de comunicarse con la red.";
const FOREVER = 4294967295;
/** Roles que, con el ahorro de energía, duermen entre un envío y otro. */
const SLEEPERS: number[] = [5, 6, 10]; // TRACKER, SENSOR, TAK_TRACKER
const WIFI_ON = "Se apaga el Bluetooth: la app del celular no se va a poder conectar por ahí.";
const always = (text: string) => () => text;
const whenOn = (text: string) => (next: any) => (next ? text : undefined);
const whenOff = (text: string) => (next: any) => (next ? undefined : text);

const BANDWIDTHS = [31, 62, 125, 250, 500, 200, 400, 800, 1600];

export const CONFIG_SECTIONS: Section[] = [
  { id: "display", kind: "config", title: "Pantalla", help: "Cuánto queda prendida y cómo muestra las cosas.", fields: [
    { type: "seconds", name: "screenOnSecs", label: "Apagar la pantalla después de", help: "Cuánto queda prendida después de tocar el botón o recibir un mensaje. En las pantallas de tinta electrónica casi no cambia el consumo.", zero: "Lo que decide la placa (la de tinta electrónica queda prendida)", extra: [[4294967295, "Siempre prendida"]] },
    { type: "seconds", name: "autoScreenCarouselSecs", label: "Pasar de página sola cada", help: "Útil si la placa queda a la vista y nadie toca el botón.", zero: "No pasar sola" },
    { type: "switch", name: "flipScreen", label: "Dar vuelta la pantalla", help: "Para cuando la placa queda montada al revés." },
    { type: "choice", name: "units", label: "Unidades", help: "Para las distancias y velocidades que se ven en la placa.", options: [[0, "Kilómetros y metros"], [1, "Millas y pies"]], recommended: 0 },
    { type: "switch", name: "use12hClock", label: "Hora de 12 horas", help: "Muestra 3 PM en vez de 15:00." },
    { type: "switch", name: "headingBold", label: "Título en negrita", help: "Resalta la primera línea de cada pantalla." },
    { type: "switch", name: "wakeOnTapOrMotion", label: "Prender al moverla", help: "Solo si la placa trae sensor de movimiento.", advanced: true },
    { type: "choice", name: "displaymode", label: "Estilo de pantalla", help: "Para pantallas de dos colores. En tinta electrónica conviene el normal.", options: [[0, "Normal"], [1, "Dos colores"], [2, "Invertida"]], advanced: true },
    { type: "choice", name: "compassOrientation", label: "Orientación de la brújula", help: "Solo si la placa trae brújula y apunta para otro lado.", options: [[0, "Derecha"], [1, "Girada 90°"], [2, "Girada 180°"], [3, "Girada 270°"], [4, "Derecha, invertida"], [5, "Girada 90°, invertida"], [6, "Girada 180°, invertida"], [7, "Girada 270°, invertida"]], advanced: true },
    { type: "choice", name: "oled", label: "Tipo de pantalla", help: BY_MODEL, options: [[0, "La detecta sola"], [1, "SSD1306"], [2, "SH1106"], [3, "SH1107"], [4, "SH1107 de 128×128"]], advanced: true },
  ] },
  { id: "bluetooth", kind: "config", title: "Bluetooth", help: "La conexión con la app del celular.", excludedBit: 8192, fields: [
    { type: "switch", name: "enabled", label: "Bluetooth prendido", help: "Hace falta para usar la app del celular.", recommended: true, danger: whenOff("La app del celular no se va a poder conectar. Para volver a prenderlo vas a necesitar el panel y el cable.") },
    { type: "choice", name: "mode", label: "Cómo se conecta un celular", help: "El código evita que cualquiera que pase cerca maneje tu placa. Si no tiene pantalla, usá un código fijo.", options: [[0, "Con un código que aparece en la pantalla"], [1, "Con un código fijo"], [2, "Sin código"]], danger: (n) => (n === 0 ? "Si tu placa no tiene pantalla, no vas a poder ver el código ni conectar un celular." : n === 2 ? "Cualquiera que pase cerca va a poder conectarse a tu placa, leer tus mensajes y cambiar sus ajustes." : undefined) },
    { type: "pin", name: "fixedPin", label: "Código fijo", help: "Seis números. Se usa solo si elegiste «Con un código fijo»." },
  ], check: (v) => (v.mode === 1 && v.fixedPin === 123456 ? { fixedPin: "123456 es el que traen todas: elegí otro." } : {}) as Record<string, string> },
  { id: "power", kind: "config", title: "Energía", help: "Para que la batería dure más.", fields: [
    { type: "seconds", name: "onBatteryShutdownAfterSecs", label: "Apagarse sola al quedar a batería", help: "Cuánto espera desde que se desenchufa. Dejalo en «Nunca» si la llevás encima o en un nodo solar.", min: 30, zero: "Nunca", recommended: 0, danger: (n) => (n ? "La placa se va a apagar cuando se quede sin el cable, y hay que prenderla a mano." : undefined) },
    { type: "switch", name: "isPowerSaving", label: "Ahorro de energía", help: "Duerme todo lo que puede. Meshtastic no lo recomienda si usás la placa con el celular.", danger: (n, _c, { all }) => (!n ? undefined : SLEEPERS.includes(all.device?.role)
      ? "Con el uso que tiene esta placa, va a dormir casi todo el tiempo: ni el panel ni la app del celular la van a encontrar, salvo que toques su botón y te conectes enseguida."
      : "Mientras duerme, ni el panel ni la app del celular se pueden conectar: puede hacer falta tocar el botón de la placa para despertarla.") },
    { type: "seconds", name: "waitBluetoothSecs", label: "Apagar Bluetooth al dormir después de", help: "Solo cuenta con el ahorro de energía.", zero: "Lo que decide la placa", advanced: true },
    { type: "seconds", name: "minWakeSecs", label: "Quedar despierta al recibir algo", help: "Cuánto espera antes de volver a dormirse.", zero: "Lo que decide la placa", advanced: true },
    { type: "seconds", name: "sdsSecs", label: "Si se queda sin batería, dormir durante", help: "Cuánto espera apagada antes de volver a probar. En un nodo solar conviene un tiempo fijo, para que arranque sola cuando vuelva el sol.", extra: [[4294967295, "Hasta que toques el botón"]], advanced: true,
      danger: (n) => (n === FOREVER ? "Si se queda sin batería, no va a volver a prenderse sola: alguien va a tener que tocar su botón." : undefined) },
    { type: "number", name: "adcMultiplierOverride", label: "Corrección de la batería", help: `Ajusta la lectura si el porcentaje sale mal. ${BY_MODEL}`, min: 2, max: 6, decimals: true, zero: "0 deja la de fábrica", advanced: true },
    { type: "number", name: "deviceBatteryInaAddress", label: "Dirección del medidor INA", help: "Solo si le agregaste un medidor de batería externo. 0 es ninguno.", min: 0, max: 127, advanced: true },
  ] },
  { id: "position", kind: "config", title: "Posición", help: "Cada cuánto se comparte la ubicación y cómo se usa el GPS. El lugar fijo y con quién se comparte se eligen en la pestaña Mapa.", fields: [
    { type: "choice", name: "gpsMode", label: "GPS", help: "Si la placa no trae GPS, elegí «No tiene».", options: [[0, "Apagado"], [1, "Prendido"], [2, "No tiene"]] },
    { type: "seconds", name: "positionBroadcastSecs", label: "Compartir la ubicación cada", help: "Más seguido ocupa la red y gasta batería.", min: 3600, zero: "Lo que decide la placa (1 hora)", recommended: 0 },
    { type: "switch", name: "positionBroadcastSmartEnabled", label: "Compartir también al moverse", help: "Avisa antes si la placa cambió de lugar." },
    { type: "number", name: "broadcastSmartMinimumDistance", label: "Cuánto se tiene que mover", help: "0 deja lo que decide la placa.", min: 0, max: 100000, unit: "metros", advanced: true },
    { type: "seconds", name: "broadcastSmartMinimumIntervalSecs", label: "Espera mínima entre avisos al moverse", help: "Para no ocupar la red cuando vas en auto.", min: 300, zero: "Lo que decide la placa (5 minutos)", advanced: true },
    { type: "seconds", name: "gpsUpdateInterval", label: "Leer el GPS cada", help: "Más seguido gasta batería.", zero: "Lo que decide la placa", advanced: true },
    { type: "flags", name: "positionFlags", label: "Datos que se agregan a la ubicación", help: "Cada dato alarga el mensaje y ocupa más la red.", options: [[1, "Altura"], [2, "Altura sobre el nivel del mar"], [4, "Diferencia del geoide"], [8, "Precisión del GPS"], [16, "Precisión horizontal y vertical"], [32, "Cantidad de satélites"], [64, "Número de orden"], [128, "Hora del GPS"], [256, "Dirección"], [512, "Velocidad"]], advanced: true },
    gpio("rxGpio", "Pin RX del GPS"), gpio("txGpio", "Pin TX del GPS"), gpio("gpsEnGpio", "Pin de encendido del GPS"),
  ] },
  { id: "lora", kind: "config", title: "Radio", help: "Cómo transmite. La región se cambia en Mi placa, y lo demás tiene que ser igual en toda la red.", fields: [
    { type: "number", name: "hopLimit", label: "Saltos", help: "Cuántas placas pueden repetir tus mensajes. Más saltos llegan más lejos, pero ocupan más la red.", min: 1, max: 7, recommended: 3 },
    { type: "switch", name: "txEnabled", label: "Transmitir", help: "Apagado, la placa solo escucha. Sirve para cambiar la antena sin dañar la radio.", recommended: true, danger: whenOff("La placa deja de transmitir: no vas a poder mandar mensajes ni va a repetir los de los demás.") },
    { type: "number", name: "txPower", label: "Potencia", help: "0 usa la máxima permitida en tu región.", min: 0, max: 30, unit: "dBm" },
    { type: "switch", name: "sx126xRxBoostedGain", label: "Escuchar con más sensibilidad", help: "Escucha un poco más lejos y gasta un poco más de batería." },
    { type: "switch", name: "ignoreMqtt", label: "Ignorar lo que vino por internet", help: "No toma en cuenta los mensajes que pasaron por un puente de internet (MQTT)." },
    { type: "switch", name: "configOkToMqtt", label: "Permitir que mis mensajes salgan a internet", help: "Les avisa a las placas con puente de internet que pueden subir tus mensajes.", danger: whenOn("Otras placas van a poder subir tus mensajes y tu ubicación a internet.") },
    { type: "choice", name: "modemPreset", label: "Modo de radio", help: "Los lentos llegan más lejos; los rápidos ocupan menos la red.", options: [[0, "LongFast: largo alcance"], [1, "LongSlow: más alcance, muy lento"], [7, "LongModerate: largo alcance, lento"], [3, "MediumSlow: alcance medio"], [4, "MediumFast: alcance medio, rápido"], [5, "ShortSlow: corto alcance"], [6, "ShortFast: corto alcance, rápido"], [8, "ShortTurbo: el más rápido y corto"]], advanced: true, danger: always(OUT) },
    { type: "switch", name: "usePreset", label: "Usar un modo de los de la lista", help: "Apagado, se usan los tres valores de abajo.", recommended: true, advanced: true, danger: always(OUT) },
    { type: "choice", name: "bandwidth", label: "Ancho de banda", help: "Solo sin un modo de la lista. Los más angostos llegan más lejos y son más lentos.", options: [[31, "31,25 kHz"], [62, "62,5 kHz"], [125, "125 kHz"], [250, "250 kHz"], [500, "500 kHz"], [200, "203 kHz (solo 2,4 GHz)"], [400, "406 kHz (solo 2,4 GHz)"], [800, "812 kHz (solo 2,4 GHz)"], [1600, "1625 kHz (solo 2,4 GHz)"]], advanced: true, danger: always(OUT) },
    { type: "number", name: "spreadFactor", label: "Factor de dispersión", help: "Solo sin un modo de la lista.", min: 7, max: 12, zero: "0 deja el de fábrica", advanced: true, danger: always(OUT) },
    { type: "number", name: "codingRate", label: "Tasa de codificación", help: "Una más alta aguanta mejor el ruido, pero es más lenta. 0 deja la del modo elegido.", min: 5, max: 8, zero: "0 deja la del modo elegido", advanced: true, danger: always(OUT) },
    { type: "number", name: "channelNum", label: "Canal de radio", help: "0 lo calcula con el nombre del canal principal.", min: 0, max: 255, advanced: true, danger: always(OUT) },
    { type: "number", name: "frequencyOffset", label: "Corrección de frecuencia", help: BY_MODEL, min: -1, max: 1, unit: "MHz", decimals: true, advanced: true, danger: always(OUT) },
    { type: "number", name: "overrideFrequency", label: "Frecuencia a mano", help: "0 usa la que corresponde. Tiene que ser una que puedas usar legalmente.", min: 137, max: 2500, unit: "MHz", decimals: true, zero: "0 usa la que corresponde", advanced: true, danger: always(`${OUT} Además, transmitir fuera de las frecuencias permitidas es ilegal.`) },
    { type: "switch", name: "overrideDutyCycle", label: "Ignorar el límite de transmisión", help: "Algunas regiones limitan cuánto se puede transmitir.", advanced: true, danger: whenOn("Puede ser ilegal en tu región y ocupa la red de los demás.") },
    { type: "switch", name: "paFanDisabled", label: "Apagar el ventilador de la radio", help: BY_MODEL, advanced: true },
  ], check: (v): Record<string, string> => (!v.usePreset && !BANDWIDTHS.includes(v.bandwidth) ? { bandwidth: "Sin un modo de la lista, hay que elegir el ancho de banda." } : {}) },
  { id: "network", kind: "config", title: "WiFi", help: "Para conectar la placa a tu red de internet.", excludedBit: 16384, fields: [
    { type: "switch", name: "wifiEnabled", label: "WiFi prendido", help: "Con WiFi la placa no puede usar Bluetooth, y gasta bastante más batería.", danger: whenOn(WIFI_ON) },
    { type: "text", name: "wifiSsid", label: "Nombre de la red", help: "Tiene que ser una red de 2,4 GHz, escrita igual que en el módem.", maxBytes: 32, danger: (n, c, { value }) => (n && !c && value.wifiEnabled ? WIFI_ON : undefined) },
    { type: "secret", name: "wifiPsk", label: "Contraseña", help: "Queda guardada en la placa.", maxBytes: 64 },
    { type: "text", name: "ntpServer", label: "Servidor de hora", help: "De dónde toma la hora cuando hay internet.", maxBytes: 32, advanced: true },
    { type: "switch", name: "ethEnabled", label: "Red por cable", help: "Solo si la placa trae conector de red.", advanced: true },
    { type: "switch", name: "ipv6Enabled", label: "Usar IPv6", help: "Dejalo apagado si no sabés qué es.", advanced: true },
    { type: "flags", name: "enabledProtocols", label: "Compartir por la red de casa", help: "Las placas en la misma red de internet se pasan los mensajes también por ahí.", options: [[1, "Enviar por la red local (UDP)"]], advanced: true },
    { type: "text", name: "rsyslogServer", label: "Servidor de registros", help: "Manda los registros técnicos a un servidor rsyslog.", maxBytes: 32, advanced: true },
  ], check: (v) => (v.wifiEnabled && !v.wifiSsid ? { wifiSsid: "Escribí el nombre de la red." } : {}) as Record<string, string> },
  { id: "device", kind: "config", title: "Equipo", help: "Luces, botones y cómo ayuda a los demás. Para qué se usa la placa (rol) se elige en Mi placa.", fields: [
    { type: "choice", name: "rebroadcastMode", label: "Qué mensajes repite", help: "Repetir los de los demás es lo que hace crecer la red.", options: [[0, "Todos"], [2, "Solo los de mis canales"], [3, "Solo los de placas conocidas"], [5, "Solo los comunes (mensajes, posición, estado)"], [1, "Todos, sin leerlos"], [4, "Ninguno"]], recommended: 0, danger: (n) => (n === 4 ? "La placa deja de ayudar a los demás a llegar más lejos." : undefined) },
    { type: "seconds", name: "nodeInfoBroadcastSecs", label: "Presentarse a la red cada", help: "Avisa su nombre a las demás. Más seguido ocupa la red.", min: 3600, recommended: 10800 },
    { type: "text", name: "tzdef", label: "Zona horaria", help: "Para la hora que se ve en la placa. En Argentina: <-03>3", maxBytes: 64 },
    { type: "switch", name: "ledHeartbeatDisabled", label: "Apagar la luz que parpadea", help: "Ahorra un poquito de batería." },
    { type: "choice", name: "buzzerMode", label: "Sonidos", help: "Solo si la placa trae zumbador.", options: [[0, "Todos"], [2, "Solo los avisos"], [3, "Solo los de la placa (botones, encendido)"], [1, "Ninguno"]] },
    { type: "switch", name: "disableTripleClick", label: "Desactivar el triple toque del botón", help: "El triple toque prende o apaga el GPS.", advanced: true },
    { type: "switch", name: "doubleTapAsButtonPress", label: "Dos golpecitos como botón", help: "Solo si la placa trae sensor de movimiento.", advanced: true },
    gpio("buttonGpio", "Pin del botón"), gpio("buzzerGpio", "Pin del zumbador"),
  ] },
  { id: "security", kind: "config", title: "Seguridad", help: "Quién puede manejar esta placa.", fields: [
    { type: "switch", name: "serialEnabled", label: "Permitir el manejo por USB", help: "Es lo que usa este panel.", recommended: true, danger: whenOff("El panel no va a poder volver a entrar a esta placa por USB. Solo se puede volver a activar desde la app del celular, por Bluetooth. Antes de seguir, probá que tu celular se conecte a la placa.") },
    { type: "switch", name: "isManaged", label: "Solo la manejan los administradores", help: "Bloquea los cambios desde el panel y la app: solo obedece a distancia a sus administradores.", advanced: true, danger: whenOn("Este panel y la app del celular ya no van a poder cambiar nada en esta placa. Solo la van a poder manejar sus administradores, a distancia.") },
    { type: "switch", name: "adminChannelEnabled", label: "Aceptar el canal de administración viejo", help: "Solo para placas con un programa anterior al 2.5.", recommended: false, advanced: true, danger: whenOn("Cualquiera que tenga la clave de ese canal va a poder manejar tu placa.") },
    { type: "switch", name: "debugLogApiEnabled", label: "Mandar registros técnicos", help: "Solo para buscar fallas. Pueden incluir datos de la red.", advanced: true },
  ], check: (v, { bluetooth, network }) => ({
    ...(v.isManaged && !v.adminKey?.some((k: Uint8Array) => k.length === 32) && { isManaged: "Primero hay que cargar al menos un administrador: si no, nadie podría manejarla." }),
    ...(v.serialEnabled === false && (!bluetooth?.enabled || network?.wifiEnabled || network?.ethEnabled) && { serialEnabled: "Primero prendé el Bluetooth y apagá el WiFi y la red por cable: si no, no habría forma de volver a entrar." }),
  }) as Record<string, string> },
];
