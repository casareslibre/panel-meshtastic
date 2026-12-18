# Panel Meshtastic

Página web para configurar una placa [Meshtastic](https://meshtastic.org) por USB, en castellano y con palabras simples. Pensada para la red comunitaria CasaresLibre, de Carlos Casares.

## Cómo usarlo

1. Abrí la página en **Chrome o Edge**, en una computadora.
2. Enchufá la placa con un cable USB de datos.
3. Cerrá la app de Meshtastic del celular (o apagá su Bluetooth).
4. Tocá **Conectar placa** y elegila en la lista. Puede tardar hasta 45 segundos en contestar.

Todo pasa en tu computadora: ni la configuración, ni las claves, ni los mensajes van a ningún servidor. La única excepción es el mapa: al abrirlo, OpenStreetMap recibe qué zona estás mirando.

## Qué hace hoy

- **Mi placa:** resumen, asistente para elegir para qué se usa (rol), nombre, región y reinicio.
- **Mensajes:** canal general y mensajes directos cifrados, con aviso de si llegaron. El historial queda guardado solo en ese navegador: si la computadora es compartida, borrá las conversaciones al terminar.
- **Placas:** las de la red, con señal, saltos, distancia y última vez escuchada, y favoritas. También por dónde pasa un mensaje hasta llegar a cada una.
- **Mapa:** las placas que comparten su ubicación, y marcar la tuya eligiendo si se ve exacta, aproximada o no se comparte.
- **Canales:** crear canales privados, compartirlos con un link o un QR que también lee la app de Meshtastic, y sumarse a una red. Quien tiene el link o el QR puede leer el canal: pasalos en privado. Pasar una placa a otra red todavía se probó poco con placas reales.
- **Ajustes:** pantalla, Bluetooth, energía, posición, radio, WiFi, seguridad y funciones extra, con explicación y aviso antes de un cambio peligroso. Incluye mensajes rápidos y mantenimiento: apagar, olvidar placas, restaurar o borrar todo. Generar claves nuevas, restaurar, borrar todo y cerrar el USB todavía no se probaron con placas reales.

## Desarrollo

```bash
npm install
npm run dev     # http://localhost:5173
npm test
npm run build
```

## Licencia

GPL-3.0. Usa las librerías oficiales de Meshtastic, que tienen esa misma licencia. Meshtastic® es una marca registrada de Meshtastic LLC; este proyecto no es oficial.
