import { Suspense, lazy, useState } from "react";
import { Button } from "../Button.jsx";
import { Input } from "../Input.jsx";
import { ChoiceChips } from "../ui/ChoiceChips.jsx";
import { getErrorMessage } from "../../lib/format.js";
import { groceryRequestService } from "../../services/groceryRequestService.js";

// Leaflet and its stylesheet are loaded only when someone asks to see the map.
const NearbyStoreMap = lazy(() =>
  import("./NearbyStoreMap.jsx").then((module) => ({ default: module.NearbyStoreMap })),
);

const DEFAULT_MAP_CENTER = {
  latitude: 23.8103,
  longitude: 90.4125,
};

const TYPE_OPTIONS = [
  { value: "all", label: "All" },
  { value: "grocery", label: "Grocery" },
  { value: "pharmacy", label: "Pharmacy" },
];

const DISTANCE_OPTIONS = [
  { value: "500", label: "500 m" },
  { value: "1500", label: "1.5 km" },
  { value: "3000", label: "3 km" },
  { value: "5000", label: "5 km" },
];

/**
 * "350 m" below one kilometre, "1.4 km" above.
 * @param {number} distanceKm - Distance from the search centre.
 * @returns {string} Distance, or "".
 */
function formatDistance(distanceKm) {
  const distance = Number(distanceKm);

  if (!Number.isFinite(distance)) {
    return "";
  }

  if (distance < 1) {
    return `${Math.max(10, Math.round((distance * 1000) / 10) * 10)} m`;
  }

  return `${distance.toFixed(1)} km`;
}

/** "department_store" -> "department store". */
function describeCategory(category) {
  return String(category || "shop").replace(/[_-]+/g, " ");
}

/**
 * Provides consent-based area or browser-location store discovery.
 * @param {{selectedStore: object|null, onSelect: (store: object|null) => void}} props - Current store and selection handler.
 * @returns {import("react").ReactElement} Store search, result rows and an optional map.
 * @sideEffects May request browser location and call protected map endpoints.
 */
export function StoreLocator({ selectedStore, onSelect }) {
  const [area, setArea] = useState("");
  const [areaResults, setAreaResults] = useState([]);
  const [center, setCenter] = useState(DEFAULT_MAP_CENTER);
  const [centerLabel, setCenterLabel] = useState("");
  const [locationChosen, setLocationChosen] = useState(false);
  const [category, setCategory] = useState("all");
  const [radius, setRadius] = useState(1500);
  const [stores, setStores] = useState([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [loadingAction, setLoadingAction] = useState("");
  const [isMapOpen, setIsMapOpen] = useState(false);

  /**
   * Loads mapped stores around one already approved search centre.
   * @param {{latitude: number, longitude: number}} searchCenter - Area or device coordinates chosen by the user.
   * @param {{radius?: number|string, category?: string}} [filters] - Filters to use instead of the current ones.
   * @returns {Promise<void>}
   * @sideEffects Calls the nearby-store API and updates results and guidance.
   */
  async function loadStoresAt(searchCenter, filters = {}) {
    // A store chosen for an older area must not be saved after the map moves.
    onSelect(null);
    const data = await groceryRequestService.findNearbyStores({
      ...searchCenter,
      radius: Number(filters.radius ?? radius),
      category: filters.category ?? category,
    });
    setStores(data.stores);
    setHasSearched(true);
    setNotice(data.stores.length === 0 ? "" : data.mapNotice);
  }

  /**
   * Resolves the deliberately entered Bangladesh area.
   * @returns {Promise<void>}
   * @sideEffects Calls geocoding and updates area choices.
   */
  async function handleAreaSearch() {
    if (!area.trim()) {
      setError("Type an area, district or landmark first.");
      return;
    }

    setLoadingAction("area");
    setError("");
    setNotice("");

    try {
      const data = await groceryRequestService.geocodeArea(area);
      setAreaResults(data.results);

      if (data.results.length === 0) {
        setNotice("No mapped area matched. Try a district and a nearby landmark.");
        return;
      }

      const bestMatch = data.results[0];
      const nextCenter = {
        latitude: bestMatch.latitude,
        longitude: bestMatch.longitude,
      };
      setCenter(nextCenter);
      setCenterLabel(bestMatch.label);
      setLocationChosen(true);
      await loadStoresAt(nextCenter);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "The area search did not answer. Try again, or type the shop instead."));
    } finally {
      setLoadingAction("");
    }
  }

  /**
   * Starts area search when Enter is pressed without submitting the purchase form.
   * @param {import("react").KeyboardEvent<HTMLInputElement>} event - Area input keyboard event.
   * @returns {void}
   * @sideEffects Prevents parent-form submission and starts an asynchronous area search.
   */
  function handleAreaKeyDown(event) {
    if (event.key === "Enter") {
      event.preventDefault();
      handleAreaSearch();
    }
  }

  /**
   * Uses one geocoded area as the store-search centre.
   * @param {object} result - Selected public area result.
   * @returns {Promise<void>}
   * @sideEffects Updates the search centre and loads mapped stores.
   */
  async function chooseArea(result) {
    const nextCenter = {
      latitude: result.latitude,
      longitude: result.longitude,
    };
    setLoadingAction("area");
    setError("");
    setCenter(nextCenter);
    setCenterLabel(result.label);
    setLocationChosen(true);
    setArea(result.label);
    setStores([]);

    try {
      await loadStoresAt(nextCenter);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "The shop search did not answer. Try again, or type the shop instead."));
    } finally {
      setLoadingAction("");
    }
  }

  /**
   * Requests the current device coordinate only after a clear user action.
   * @returns {void}
   * @sideEffects Opens browser geolocation permission and updates the centre.
   */
  function useCurrentLocation() {
    setError("");

    if (!window.isSecureContext) {
      setError("Browser location needs a secure (HTTPS) page. Search an area instead.");
      return;
    }

    if (!navigator.geolocation) {
      setError("This browser cannot share a location. Search an area instead.");
      return;
    }

    setLoadingAction("location");
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const nextCenter = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        };
        setCenter(nextCenter);
        setCenterLabel("your current location");
        setLocationChosen(true);
        setAreaResults([]);
        setStores([]);

        try {
          await loadStoresAt(nextCenter);
        } catch (requestError) {
          setError(
            getErrorMessage(requestError, "The shop search did not answer. Try again, or type the shop instead."),
          );
        } finally {
          setLoadingAction("");
        }
      },
      (locationError) => {
        if (locationError.code === locationError.PERMISSION_DENIED) {
          setError(
            "Location permission was denied. Search an area instead, or allow location for this site in the browser settings.",
          );
        } else if (locationError.code === locationError.TIMEOUT) {
          setError("Finding your location took too long. Search an area instead.");
        } else {
          setError("This device's location is unavailable. Search an area instead.");
        }

        setLoadingAction("");
      },
      {
        enableHighAccuracy: false,
        timeout: 10000,
      },
    );
  }

  /**
   * Loads public mapped stores around the selected centre again, with new filters.
   * @param {{radius?: number|string, category?: string}} [filters] - Changed filters.
   * @returns {Promise<void>}
   * @sideEffects Calls the nearby-store API and updates the results.
   */
  async function loadNearbyStores(filters = {}) {
    if (!locationChosen) {
      setError("Choose an area or share this device's location first.");
      return;
    }

    setLoadingAction("stores");
    setError("");

    try {
      await loadStoresAt(center, filters);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "The shop search did not answer. Try again, or type the shop instead."));
    } finally {
      setLoadingAction("");
    }
  }

  const otherAreas = areaResults.filter((result) => result.label !== centerLabel);
  const isSearching = Boolean(loadingAction);

  return (
    <section className="store-locator" aria-label="Find a nearby shop or pharmacy">
      <p className="field__hint">
        Search a general area, or share this device's location. The parent's home address is never sent
        automatically. Map results help with discovery only: confirm price, stock, hours and delivery with the
        shop.
      </p>
      <div className="store-locator__search">
        <Input
          label="Area, district or landmark"
          value={area}
          enterKeyHint="search"
          placeholder="Dhanmondi 27, Dhaka"
          onChange={(event) => setArea(event.target.value)}
          onKeyDown={handleAreaKeyDown}
        />
        <div className="store-locator__buttons">
          <Button
            type="button"
            variant="secondary"
            isLoading={loadingAction === "area"}
            disabled={isSearching || !area.trim()}
            onClick={handleAreaSearch}
          >
            Find area
          </Button>
          <Button
            type="button"
            variant="ghost"
            isLoading={loadingAction === "location"}
            disabled={isSearching}
            onClick={useCurrentLocation}
          >
            Use my location
          </Button>
        </div>
      </div>

      {error && <div className="alert alert--error" role="alert">{error}</div>}

      {otherAreas.length > 0 && (
        <div className="store-locator__areas">
          <p className="field__hint">Other places with that name</p>
          <div className="cluster">
            {otherAreas.map((result) => (
              <Button
                type="button"
                variant="secondary"
                key={result.label}
                disabled={isSearching}
                onClick={() => chooseArea(result)}
              >
                {result.label}
              </Button>
            ))}
          </div>
        </div>
      )}

      {locationChosen && (
        <div className="store-locator__filters">
          <ChoiceChips
            legend="Kind of shop"
            name="store-type"
            variant="segmented"
            value={category}
            disabled={isSearching}
            onChange={(next) => {
              setCategory(next);
              loadNearbyStores({ category: next });
            }}
            options={TYPE_OPTIONS}
          />
          <ChoiceChips
            legend="Within"
            name="store-distance"
            variant="segmented"
            value={String(radius)}
            disabled={isSearching}
            onChange={(next) => {
              setRadius(next);
              loadNearbyStores({ radius: next });
            }}
            options={DISTANCE_OPTIONS}
          />
        </div>
      )}

      <div aria-live="polite">
        {locationChosen && hasSearched && !error && (
          <p className="store-locator__status">
            {loadingAction === "stores"
              ? "Searching"
              : stores.length === 0
                ? `No mapped shops within this distance of ${centerLabel}. Widen the distance, or type the shop instead.`
                : `${stores.length} near ${centerLabel}, nearest first`}
          </p>
        )}
      </div>

      {stores.length > 0 && (
        <ul className="panel essentials-panel store-list">
          {stores.map((store) => {
            const isSelected = selectedStore?.externalId === store.externalId;

            return (
              <li key={store.externalId}>
                <button
                  type="button"
                  className="store-row"
                  aria-pressed={isSelected}
                  onClick={() => onSelect(isSelected ? null : store)}
                >
                  <span className="store-row__main">
                    <span className="store-row__name">{store.name}</span>
                    <span className="store-row__sub">
                      {describeCategory(store.category)}
                      {store.address ? ` · ${store.address}` : ""}
                    </span>
                  </span>
                  <span className="store-row__distance">
                    {formatDistance(store.distanceKm)}
                    {isSelected && <span className="store-row__chosen">Chosen</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {notice && <p className="field__hint">{notice}</p>}

      <div className="store-locator__map">
        <Button
          type="button"
          variant="ghost"
          aria-expanded={isMapOpen}
          onClick={() => setIsMapOpen((current) => !current)}
        >
          {isMapOpen ? "Hide the map" : "Show on a map"}
        </Button>
        {isMapOpen && (
          <Suspense fallback={<div className="store-map store-map--loading" role="status">Loading the map</div>}>
            <NearbyStoreMap
              center={center}
              stores={stores}
              selectedStore={selectedStore}
              onSelect={onSelect}
            />
          </Suspense>
        )}
      </div>
    </section>
  );
}
