// Se carga recién al abrir el mapa.
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { CASARES, type MapPoint } from "../domain/mapPoints";

const NAMES_UP_TO = 20;

export interface MapHandle { setPoints(p: MapPoint[]): void; setPicked(at: [number, number] | undefined): void; resize(): void; destroy(): void }

const icon = (kind: string) => L.divIcon({ className: `marca ${kind}`, iconSize: [18, 18] });

export function createMap(el: HTMLElement, onPick: (lat: number, lon: number) => void): MapHandle {
  const map = L.map(el).setView(CASARES, 13);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
  }).addTo(map);
  const layer = L.layerGroup().addTo(map);
  let picked: L.Marker | undefined;
  let fitted = false;
  map.on("click", (e: L.LeafletMouseEvent) => { const p = e.latlng.wrap(); onPick(p.lat, p.lng); });
  return {
    setPoints(points) {
      layer.clearLayers();
      for (const p of points) {
        const e = p.errorDegrees;
        if (e) L.rectangle([[p.lat - e, p.lon - e], [p.lat + e, p.lon + e]], { weight: 1, fillOpacity: 0.08, color: p.mine ? "#1f6b45" : "#2a5db0", interactive: false }).addTo(layer);
        // El nombre viene de afuera: va como texto, nunca como HTML.
        const label = document.createElement("span");
        label.textContent = p.name;
        L.marker([p.lat, p.lon], { icon: icon(p.mine ? "propia" : ""), alt: p.name })
          .bindTooltip(label, { permanent: points.length <= NAMES_UP_TO, direction: "top", offset: [0, -8] }).addTo(layer);
      }
      if (points.length && !fitted) {
        fitted = true;
        map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lon])).pad(0.2), { maxZoom: 14, animate: false });
      }
    },
    setPicked(at) {
      picked?.remove();
      picked = at && L.marker(at, { icon: icon("elegida"), alt: "Lugar elegido" }).addTo(map);
    },
    resize: () => { map.invalidateSize(); },
    destroy: () => { map.remove(); },
  };
}
