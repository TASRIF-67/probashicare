import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

/**
 * Reads the design tokens the markers are drawn with, so the map follows the
 * theme instead of carrying its own colours.
 * @returns {{action: string, surface: string, attention: string, attentionSoft: string}} Resolved colours.
 * @sideEffects Reads computed styles from the document root.
 */
function readMarkerColors() {
  const styles = window.getComputedStyle(document.documentElement);
  const read = (name) => styles.getPropertyValue(name).trim();

  return {
    action: read("--color-action"),
    surface: read("--color-surface"),
    attention: read("--color-attention"),
    attentionSoft: read("--color-attention-soft"),
  };
}

/**
 * Renders an interactive OpenStreetMap with selectable store markers.
 * @param {{center: {latitude: number, longitude: number}, stores: object[], selectedStore: object|null, onSelect: (store: object) => void}} props - Map centre, results, selection, and callback.
 * @returns {import("react").ReactElement} Leaflet map container.
 * @sideEffects Creates and removes a Leaflet map and public tile layer.
 */
export function NearbyStoreMap({
  center,
  stores,
  selectedStore,
  onSelect,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markerLayerRef = useRef(null);
  const [tilesFailed, setTilesFailed] = useState(false);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) {
      return undefined;
    }

    const map = L.map(containerRef.current, {
      zoomControl: true,
    }).setView([center.latitude, center.longitude], 14);
    const tiles = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    });
    let loadedTiles = 0;
    tiles.on("tileload", () => {
      loadedTiles += 1;
      setTilesFailed(false);
    });
    tiles.on("tileerror", () => {
      // The markers still work without the background; say so once nothing has loaded.
      if (loadedTiles === 0) {
        setTilesFailed(true);
      }
    });
    tiles.addTo(map);
    markerLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    const resizeFrameId = window.requestAnimationFrame(() => {
      map.invalidateSize();
    });

    return () => {
      window.cancelAnimationFrame(resizeFrameId);
      map.remove();
      mapRef.current = null;
      markerLayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!mapRef.current || !markerLayerRef.current) {
      return;
    }

    const colors = readMarkerColors();
    mapRef.current.invalidateSize();
    markerLayerRef.current.clearLayers();
    const visibleCoordinates = [
      [center.latitude, center.longitude],
    ];

    L.circleMarker([center.latitude, center.longitude], {
      radius: 6,
      color: colors.action,
      weight: 3,
      fillColor: colors.surface,
      fillOpacity: 1,
    })
      .bindTooltip("Search centre")
      .addTo(markerLayerRef.current);

    for (const store of stores) {
      const isSelected = selectedStore?.externalId === store.externalId;
      const marker = L.circleMarker([store.latitude, store.longitude], {
        radius: isSelected ? 10 : 7,
        color: isSelected ? colors.attention : colors.surface,
        weight: 3,
        fillColor: isSelected ? colors.attentionSoft : colors.action,
        fillOpacity: 1,
      });
      marker.bindTooltip(store.name);
      marker.on("click", () => {
        onSelect(store);
      });
      marker.addTo(markerLayerRef.current);
      visibleCoordinates.push([store.latitude, store.longitude]);
    }

    if (stores.length > 0) {
      mapRef.current.fitBounds(visibleCoordinates, {
        padding: [28, 28],
        maxZoom: 16,
      });
    } else {
      mapRef.current.setView([center.latitude, center.longitude], 14);
    }
  }, [center, onSelect, selectedStore, stores]);

  return (
    <div className="store-map-frame">
      <div
        ref={containerRef}
        className="store-map"
        role="application"
        aria-label="Map of nearby shops and pharmacies"
      />
      {tilesFailed && (
        <p className="field__hint" role="status">
          The map background did not load. The shops are still marked, and the list above works without it.
        </p>
      )}
    </div>
  );
}
