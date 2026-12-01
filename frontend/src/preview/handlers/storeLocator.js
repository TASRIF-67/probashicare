import { HttpError } from "../http.js";

/**
 * Sample stand-in for the OpenStreetMap geocoder and store search. No request leaves
 * the browser: areas come from a short fictional gazetteer and stores are generated
 * around the requested centre with invented names.
 */

const AREAS = [
  { keywords: ["dhanmondi", "ধানমন্ডি"], label: "Dhanmondi, Dhaka, Dhaka Division, Bangladesh (sample)", latitude: 23.7461, longitude: 90.3742 },
  { keywords: ["gulshan"], label: "Gulshan, Dhaka, Dhaka Division, Bangladesh (sample)", latitude: 23.7925, longitude: 90.4078 },
  { keywords: ["mohammadpur"], label: "Mohammadpur, Dhaka, Dhaka Division, Bangladesh (sample)", latitude: 23.7662, longitude: 90.3589 },
  { keywords: ["uttara"], label: "Uttara, Dhaka, Dhaka Division, Bangladesh (sample)", latitude: 23.8759, longitude: 90.3795 },
  { keywords: ["mirpur"], label: "Mirpur, Dhaka, Dhaka Division, Bangladesh (sample)", latitude: 23.8223, longitude: 90.3654 },
  { keywords: ["zindabazar", "sylhet", "সিলেট"], label: "Zindabazar, Sylhet, Sylhet Division, Bangladesh (sample)", latitude: 24.8949, longitude: 91.8687 },
  { keywords: ["chattogram", "chittagong", "agrabad"], label: "Agrabad, Chattogram, Chattogram Division, Bangladesh (sample)", latitude: 22.3252, longitude: 91.8123 },
  { keywords: ["khulna"], label: "Sonadanga, Khulna, Khulna Division, Bangladesh (sample)", latitude: 22.8189, longitude: 89.5478 },
  { keywords: ["dhaka", "ঢাকা"], label: "Dhaka, Dhaka Division, Bangladesh (sample)", latitude: 23.7806, longitude: 90.4074 },
];

const STORE_TEMPLATES = [
  { name: "Notun Bazar Grocers", category: "supermarket", kind: "grocery", street: "Lake View Road", north: 0.0011, east: 0.0008 },
  { name: "Shanti Pharmacy", category: "pharmacy", kind: "pharmacy", street: "Mosque Lane", north: -0.0016, east: 0.0013, phone: "+880 1555-010601" },
  { name: "Sobuj Fresh Mart", category: "greengrocer", kind: "grocery", street: "School Road", north: 0.0024, east: -0.0019 },
  { name: "Arogya Medicine Corner", category: "pharmacy", kind: "pharmacy", street: "Hospital Road", north: 0.0031, east: 0.0027, phone: "+880 1555-010602" },
  { name: "Maa General Store", category: "convenience", kind: "grocery", street: "Central Road", north: -0.0038, east: -0.0022 },
  { name: "Nabanno Super Shop", category: "supermarket", kind: "grocery", street: "Main Avenue", north: 0.0049, east: 0.0041, phone: "+880 1555-010603" },
  { name: "Sheba Drug House", category: "pharmacy", kind: "pharmacy", street: "Clinic Road", north: -0.0061, east: 0.0052 },
  { name: "Ruposhi Bangla Departmental Store", category: "department_store", kind: "grocery", street: "Garden Road", north: 0.0078, east: -0.0066 },
  { name: "Golap Kacha Bazar", category: "marketplace", kind: "grocery", street: "Bazar Road", north: -0.0102, east: -0.0089 },
  { name: "Niramoy Pharmacy", category: "pharmacy", kind: "pharmacy", street: "Station Road", north: 0.0143, east: 0.0121, phone: "+880 1555-010604" },
  { name: "Bondhu Mini Mart", category: "convenience", kind: "grocery", street: "College Road", north: -0.0198, east: 0.0167 },
  { name: "Asha Health & Medicine", category: "pharmacy", kind: "pharmacy", street: "Ring Road", north: 0.0262, east: -0.0231 },
];

function distanceKm(fromLatitude, fromLongitude, toLatitude, toLongitude) {
  const toRadians = (degrees) => (degrees * Math.PI) / 180;
  const deltaLatitude = toRadians(toLatitude - fromLatitude);
  const deltaLongitude = toRadians(toLongitude - fromLongitude);
  const a =
    Math.sin(deltaLatitude / 2) ** 2 +
    Math.cos(toRadians(fromLatitude)) * Math.cos(toRadians(toLatitude)) * Math.sin(deltaLongitude / 2) ** 2;
  return Number((6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(2));
}

function geocode({ query }) {
  const area = String(query.area || "").trim();
  if (area.length < 3 || area.length > 120) throw new HttpError(422, "Enter at least 3 characters for the area search.");
  const lowered = area.toLowerCase();
  const results = AREAS.filter((entry) => entry.keywords.some((keyword) => lowered.includes(keyword) || keyword.includes(lowered))).map(
    ({ label, latitude, longitude }) => ({ label, latitude, longitude }),
  );
  if (!results.length) {
    results.push({ label: area + ", Bangladesh (sample location)", latitude: 23.7806, longitude: 90.4074 });
  }
  return { results };
}

function nearby({ query }) {
  const latitude = Number(query.latitude);
  const longitude = Number(query.longitude);
  const radius = query.radius === undefined ? 1500 : Number(query.radius);
  const category = String(query.category || "all");
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) throw new HttpError(422, "Latitude is invalid.");
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) throw new HttpError(422, "Longitude is invalid.");
  if (!Number.isInteger(radius) || radius < 250 || radius > 5000) throw new HttpError(422, "Search radius must be 250 to 5000 metres.");
  if (!["all", "grocery", "pharmacy"].includes(category)) throw new HttpError(422, "Store category must be all, grocery, or pharmacy.");

  const stores = STORE_TEMPLATES.filter((template) => category === "all" || template.kind === category)
    .map((template, index) => {
      const storeLatitude = Number((latitude + template.north).toFixed(6));
      const storeLongitude = Number((longitude + template.east).toFixed(6));
      return {
        source: "openstreetmap",
        externalId: "node/90000" + String(index + 1).padStart(5, "0"),
        name: template.name,
        category: template.category,
        address: String(12 + index * 7) + ", " + template.street,
        phone: template.phone || "",
        latitude: storeLatitude,
        longitude: storeLongitude,
        distanceKm: distanceKm(latitude, longitude, storeLatitude, storeLongitude),
      };
    })
    .filter((store) => store.distanceKm * 1000 <= radius)
    .sort((first, second) => first.distanceKm - second.distanceKm);

  return {
    stores,
    count: stores.length,
    mapNotice: "Map results are informational. Confirm opening hours, stock, and delivery directly with the shop.",
  };
}

const familyOrCaregiver = { roles: ["family", "caregiver"] };

export const storeLocatorRoutes = [
  ["GET", "/store-locator/geocode", geocode, familyOrCaregiver],
  ["GET", "/store-locator/nearby", nearby, familyOrCaregiver],
];
