"use client";
import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

type Props = { origem: { lat: number; lng: number } | null; raios: { km: number; nome: string }[]; pontos: { lat: number; lng: number; rotulo: string }[]; pino: { lat: number; lng: number } | null; onPino: (lat: number, lng: number) => void };

// Mapa da fábrica: clique para marcar a origem; os círculos mostram as regras por distância. Sem imagens de ícone (marcadores desenhados).
export default function MapaOrigem({ origem, raios, pontos, pino, onPino }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);
  const camada = useRef<L.LayerGroup | null>(null);
  const cb = useRef(onPino);
  cb.current = onPino;
  const marcador = useRef<L.Marker | null>(null);

  useEffect(() => {
    if (!el.current || mapa.current) return;
    const m = L.map(el.current, { center: [-15.78, -47.93], zoom: 4 });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap" }).addTo(m);
    m.on("click", (e: L.LeafletMouseEvent) => cb.current(e.latlng.lat, e.latlng.lng));
    camada.current = L.layerGroup().addTo(m);
    mapa.current = m;
    return () => { m.remove(); mapa.current = null; };
  }, []);

  useEffect(() => {
    const m = mapa.current, g = camada.current;
    if (!m || !g) return;
    g.clearLayers();
    if (origem) {
      L.circleMarker([origem.lat, origem.lng], { radius: 9, color: "#4f46e5", fillColor: "#4f46e5", fillOpacity: 0.9 }).bindTooltip("Fábrica").addTo(g);
      for (const r of raios) L.circle([origem.lat, origem.lng], { radius: r.km * 1000, color: "#15803d", weight: 2, fillOpacity: 0.05 }).bindTooltip(`${r.nome} (${r.km} km)`, { sticky: true }).addTo(g);
    }
    for (const p of pontos) L.circleMarker([p.lat, p.lng], { radius: 6, color: "#b45309", fillColor: "#f59e0b", fillOpacity: 0.9 }).bindTooltip(p.rotulo).addTo(g);
    const maior = Math.max(0, ...raios.map((r) => r.km));
    if (origem) m.setView([origem.lat, origem.lng], maior ? Math.max(3, Math.min(12, Math.round(14 - Math.log2(maior + 1)))) : 11);
  }, [origem, raios, pontos]);

  // Alfinete: clique no mapa para colocar; arraste para ajustar. Só vale depois de confirmado na tela.
  useEffect(() => {
    const m = mapa.current;
    if (!m) return;
    if (!pino) { marcador.current?.remove(); marcador.current = null; return; }
    if (!marcador.current) {
      const icone = L.divIcon({ className: "alfinete", html: '<span class="alfinete-corpo"></span>', iconSize: [28, 38], iconAnchor: [14, 38] });
      const mk = L.marker([pino.lat, pino.lng], { icon: icone, draggable: true, keyboard: true, title: "Local da fábrica (arraste para ajustar)" }).addTo(m);
      mk.on("dragend", () => { const p = mk.getLatLng(); cb.current(p.lat, p.lng); });
      marcador.current = mk;
    } else marcador.current.setLatLng([pino.lat, pino.lng]);
    if (!m.getBounds().contains([pino.lat, pino.lng])) m.panTo([pino.lat, pino.lng]);
  }, [pino]);

  return <div ref={el} style={{ height: 380, borderRadius: 12, border: "1px solid var(--line)", zIndex: 0 }} role="application" aria-label="Mapa da fábrica" />;
}
