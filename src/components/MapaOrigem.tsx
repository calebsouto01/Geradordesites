"use client";
import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

type Ponto = { lat: number; lng: number };
type Props = {
  origem: Ponto | null;
  raios: { km: number; nome: string; lat?: number | null; lng?: number | null }[];
  pino: Ponto | null; onPino: (lat: number, lng: number) => void;            // alfinete da fábrica (ainda não confirmado)
  pinoRegra: Ponto | null; kmRegra: number | null; onPinoRegra: (lat: number, lng: number) => void; // alfinete da regra em edição
  modo: "fabrica" | "regra";                                                  // para onde vai o próximo clique no mapa
  children?: React.ReactNode;                                                 // controles flutuantes sobre o mapa
};

// Local da fábrica confirmado: círculo com cruz (mira). Fixo: não arrasta e não responde a cliques.
const iconeFabrica = L.divIcon({
  className: "cruz-fabrica",
  html: '<svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true"><circle cx="16" cy="16" r="11" fill="rgba(79,70,229,.15)" stroke="#4f46e5" stroke-width="3"/><path d="M16 1v9M16 22v9M1 16h9M22 16h9" stroke="#4f46e5" stroke-width="3" stroke-linecap="round"/><circle cx="16" cy="16" r="2.5" fill="#4f46e5"/></svg>',
  iconSize: [32, 32], iconAnchor: [16, 16],
});

const icone = (cls: string) => L.divIcon({ className: `alfinete ${cls}`, html: '<span class="alfinete-corpo"></span>', iconSize: [28, 38], iconAnchor: [14, 38] });

// Mapa da fábrica. Clique coloca o alfinete; arrastar ajusta. Marcadores desenhados em CSS (sem imagens).
export default function MapaOrigem({ origem, raios, pino, onPino, pinoRegra, kmRegra, onPinoRegra, modo, children }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);
  const camada = useRef<L.LayerGroup | null>(null);
  const previa = useRef<L.LayerGroup | null>(null);
  const mkFab = useRef<L.Marker | null>(null);
  const mkReg = useRef<L.Marker | null>(null);
  const cbs = useRef({ onPino, onPinoRegra, modo });
  cbs.current = { onPino, onPinoRegra, modo };

  useEffect(() => {
    if (!el.current || mapa.current) return;
    const m = L.map(el.current, { center: [-15.78, -47.93], zoom: 4 });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap" }).addTo(m);
    m.on("click", (e: L.LeafletMouseEvent) => (cbs.current.modo === "regra" ? cbs.current.onPinoRegra : cbs.current.onPino)(e.latlng.lat, e.latlng.lng));
    camada.current = L.layerGroup().addTo(m);
    previa.current = L.layerGroup().addTo(m);
    mapa.current = m;
    return () => { m.remove(); mapa.current = null; mkFab.current = null; mkReg.current = null; };
  }, []);

  // Fábrica confirmada e raios já salvos.
  useEffect(() => {
    const m = mapa.current, g = camada.current;
    if (!m || !g) return;
    g.clearLayers();
    if (origem) L.marker([origem.lat, origem.lng], { icon: iconeFabrica, draggable: false, interactive: true, keyboard: false, title: "Local da fábrica (fixo)" }).bindTooltip("Fábrica (local fixo)").addTo(g);
    for (const r of raios) {
      const c = r.lat != null && r.lng != null ? { lat: r.lat, lng: r.lng } : origem;
      if (!c) continue;
      L.circle([c.lat, c.lng], { radius: r.km * 1000, color: "#15803d", weight: 2, fillOpacity: 0.05 }).bindTooltip(`${r.nome} (${r.km} km)`, { sticky: true }).addTo(g);
      if (r.lat != null) L.circleMarker([c.lat, c.lng], { radius: 5, color: "#15803d", fillColor: "#15803d", fillOpacity: 1 }).addTo(g);
    }
  }, [origem, raios]);

  // Ao confirmar um novo local da fábrica, enquadra o mapa nele.
  useEffect(() => { if (origem) mapa.current?.setView([origem.lat, origem.lng], 10); }, [origem]);

  // Alfinetes em edição (arrastáveis) e prévia do raio da regra.
  useEffect(() => {
    const m = mapa.current;
    if (!m) return;
    const alfinete = (ref: React.MutableRefObject<L.Marker | null>, p: Ponto | null, cls: string, titulo: string, aoMover: "fab" | "reg") => {
      if (!p) { ref.current?.remove(); ref.current = null; return; }
      if (!ref.current) {
        const mk = L.marker([p.lat, p.lng], { icon: icone(cls), draggable: true, keyboard: true, title: titulo }).addTo(m);
        mk.on("dragend", () => { const q = mk.getLatLng(); (aoMover === "fab" ? cbs.current.onPino : cbs.current.onPinoRegra)(q.lat, q.lng); });
        ref.current = mk;
      } else ref.current.setLatLng([p.lat, p.lng]);
    };
    alfinete(mkFab, pino, "", "Local da fábrica (arraste para ajustar)", "fab");
    alfinete(mkReg, pinoRegra, "regra", "Centro do raio da regra (arraste para ajustar)", "reg");
    const pv = previa.current;
    pv?.clearLayers();
    if (pinoRegra && kmRegra && kmRegra > 0) {
      const c = L.circle([pinoRegra.lat, pinoRegra.lng], { radius: kmRegra * 1000, color: "#2563eb", weight: 2, dashArray: "6 6", fillOpacity: 0.08 }).addTo(pv!);
      if (!m.getBounds().contains(c.getBounds())) m.fitBounds(c.getBounds(), { padding: [30, 30] });
    } else if (pinoRegra && !m.getBounds().contains([pinoRegra.lat, pinoRegra.lng])) m.panTo([pinoRegra.lat, pinoRegra.lng]);
    if (pino && !m.getBounds().contains([pino.lat, pino.lng])) m.panTo([pino.lat, pino.lng]);
  }, [pino, pinoRegra, kmRegra]);

  return (
    <div className="mapawrap" data-modo={modo}>
      <div ref={el} className="mapa" role="application" aria-label="Mapa da fábrica" />
      {children}
    </div>
  );
}
