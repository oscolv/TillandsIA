"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Skeleton } from "@/components/ui/skeleton";
import type { PublicPlanting } from "@/lib/types";
import { VALLE_BBOX } from "@/lib/validate-coords";

const DEFAULT_CENTER: [number, number] = [20.48, -99.22];
const DEFAULT_ZOOM = 10;
const FOCUS_ZOOM = 16;
const TREE_COLOR = "#166534"; // verde ahuehuete

/**
 * Pin en forma de gota con un ícono de árbol adentro. Verde único (no hay
 * escala de severidad en reforestación).
 */
const treeIcon: L.DivIcon = L.divIcon({
  html: `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 42" width="32" height="42" aria-label="Árbol plantado">
      <path d="M16 0 C 7 0 0 7 0 16 C 0 28 16 42 16 42 C 16 42 32 28 32 16 C 32 7 25 0 16 0 Z"
        fill="${TREE_COLOR}" stroke="#fff" stroke-width="2" />
      <circle cx="16" cy="16" r="9" fill="#fff" />
      <path d="M16 10 l4 5 h-2.4 l2.4 3 h-8 l2.4 -3 H12 z" fill="${TREE_COLOR}" />
      <rect x="15.2" y="18" width="1.6" height="3" fill="${TREE_COLOR}" />
    </svg>`,
  className: "planting-pin",
  iconSize: [32, 42],
  iconAnchor: [16, 42],
  popupAnchor: [0, -36],
});

function FitView({
  items,
  focusId,
}: {
  items: PublicPlanting[];
  focusId?: string | null;
}) {
  const map = useMap();
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    if (focusId) {
      const target = items.find((p) => p.id === focusId);
      if (target) {
        map.flyTo([target.lat, target.lng], FOCUS_ZOOM, { duration: 0.8 });
        done.current = true;
        return;
      }
    }
    const bounds = L.latLngBounds(
      [VALLE_BBOX.latMin, VALLE_BBOX.lngMin],
      [VALLE_BBOX.latMax, VALLE_BBOX.lngMax],
    );
    map.fitBounds(bounds, { padding: [20, 20] });
    done.current = true;
  }, [items, focusId, map]);
  return null;
}

/**
 * Abre el popup del pin enfocado. Va dentro de MapContainer, después de los
 * Marker: un efecto del componente padre correría con `markerRefs` vacío.
 */
function FocusPopup({
  items,
  focusId,
  markerRefs,
}: {
  items: PublicPlanting[];
  focusId?: string | null;
  markerRefs: RefObject<Map<string, L.Marker>>;
}) {
  useEffect(() => {
    if (!focusId) return;
    const marker = markerRefs.current.get(focusId);
    if (!marker) return;
    // Esperar a que termine flyTo (duración ~0.8s) antes de abrir.
    const t = setTimeout(() => marker.openPopup(), 900);
    return () => clearTimeout(t);
  }, [items, focusId, markerRefs]);
  return null;
}

export function PlantingMap({ focusId }: { focusId?: string | null }) {
  const [items, setItems] = useState<PublicPlanting[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const markerRefs = useRef<Map<string, L.Marker>>(new Map());

  useEffect(() => {
    let cancelled = false;
    fetch("/api/plantings?limit=500")
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setItems(data.plantings ?? []);
      })
      .catch(() => {
        if (!cancelled) setError("No se pudieron cargar las reforestaciones.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-destructive">
        {error}
      </div>
    );
  }
  if (items === null) {
    return <Skeleton className="h-full w-full rounded-none" />;
  }

  return (
    <MapContainer center={DEFAULT_CENTER} zoom={DEFAULT_ZOOM} scrollWheelZoom className="h-full w-full">
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        maxZoom={19}
      />
      <FitView items={items} focusId={focusId} />
      {items.map((p) => (
        <Marker
          key={p.id}
          position={[p.lat, p.lng]}
          icon={treeIcon}
          ref={(ref) => {
            if (ref) markerRefs.current.set(p.id, ref);
            else markerRefs.current.delete(p.id);
          }}
        >
          <Popup minWidth={220}>
            <div className="flex flex-col gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={p.photo_url}
                alt="Árbol plantado"
                // 3/4 solo mientras carga: Leaflet encuadra el popup al abrirlo
                // y no lo vuelve a medir cuando llega la foto.
                className="aspect-[auto_3/4] h-auto w-full rounded"
                loading="lazy"
              />
              <div className="text-xs">
                <strong>{p.species}</strong>
              </div>
              {p.municipality && (
                <div className="text-xs text-muted-foreground">{p.municipality}</div>
              )}
              <div className="text-xs text-muted-foreground">
                {new Date(p.created_at).toLocaleDateString("es-MX", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
              </div>
            </div>
          </Popup>
        </Marker>
      ))}
      <FocusPopup items={items} focusId={focusId} markerRefs={markerRefs} />
    </MapContainer>
  );
}
