import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { personName } from "../lib/personName.js";
import { elderlyProfileService } from "../services/elderlyProfileService.js";
import { useAuth } from "./AuthContext.jsx";

const RECIPIENT_STORAGE_KEY = "probashicare-recipient";

/**
 * Routes whose address names one parent. `feature` builds the address of the same
 * feature for another parent; a report detail goes up to that parent's wellness list,
 * because a report belongs to exactly one person.
 */
const PROFILE_ROUTES = [
  { pattern: /^\/wellness\/([^/]+)(?:\/reports\/[^/]+)?\/?$/, feature: (id) => `/wellness/${id}` },
  { pattern: /^\/care-tasks\/([^/]+)\/?$/, feature: (id) => `/care-tasks/${id}` },
  { pattern: /^\/elderly-profiles\/([^/]+)\/care-tasks\/?$/, feature: (id) => `/care-tasks/${id}` },
  { pattern: /^\/elderly-profiles\/([^/]+)\/wellness(?:-reports\/[^/]+)?\/?$/, feature: (id) => `/wellness/${id}` },
  { pattern: /^\/elderly-profiles\/([^/]+)(?:\/edit)?\/?$/, feature: (id) => `/elderly-profiles/${id}` },
];

const RESERVED_PROFILE_SEGMENTS = new Set(["new"]);

const FALLBACK_VALUE = {
  profiles: [],
  current: null,
  setCurrent: () => {},
  status: "idle",
  reload: async () => [],
};

const RecipientContext = createContext(FALLBACK_VALUE);

/**
 * Finds the parent named by a `:profileId` route, with the route that matched.
 * @param {string} pathname - Current pathname.
 * @returns {{profileId: string, feature: (id: string) => string}|null} Match, or null on routes that span all parents.
 * @sideEffects None.
 */
export function matchProfileRoute(pathname) {
  for (const route of PROFILE_ROUTES) {
    const match = route.pattern.exec(pathname);

    if (match && !RESERVED_PROFILE_SEGMENTS.has(match[1])) {
      return { profileId: match[1], feature: route.feature };
    }
  }

  return null;
}

/**
 * Returns the name to show for a parent: always the full name, never the
 * family's nickname (owner ruling; see `lib/personName.js`).
 * @param {object|null} profile - Elderly profile from the API.
 * @returns {string} Full name, or "Unnamed" when the profile has none.
 * @sideEffects None.
 */
export function getRecipientName(profile) {
  return personName(profile);
}

function readStoredRecipient() {
  try {
    return window.localStorage.getItem(RECIPIENT_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

function storeRecipient(profileId) {
  try {
    window.localStorage.setItem(RECIPIENT_STORAGE_KEY, profileId);
  } catch {
    // Storage is a convenience; the choice still holds for this visit.
  }
}

/**
 * Holds the family's active parents and which one the shell is "about".
 *
 * Order of truth for `current`: the `:profileId` in the address → the last choice
 * kept in localStorage → the first profile. Bookings, Essentials, notifications and
 * "Needs you" span all parents and must name the parent on each row instead of
 * filtering by `current`.
 *
 * Family accounts only; for every other role the value is empty and nothing is requested.
 *
 * @param {{children: import("react").ReactNode}} props - Descendant application tree.
 * @returns {import("react").ReactElement} Recipient context provider.
 * @sideEffects Calls `GET /elderly-profiles?status=active` once per family session and again whenever the signed-in user is refreshed; reads and writes localStorage; navigates when the parent is switched on a `:profileId` route.
 */
export function RecipientProvider({ children }) {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const familyUserId = user?.role === "family" ? user.id || user._id || user.email : null;
  const [state, setState] = useState({ ownerId: null, status: "idle", profiles: [] });
  const [chosenId, setChosenId] = useState(readStoredRecipient);
  const requestRef = useRef(0);

  /**
   * Loads the active parents again. Call it after creating, renaming or archiving a profile.
   * @returns {Promise<object[]>} Fresh active profiles (empty when the request failed).
   * @sideEffects Calls the profile list API and updates shared state.
   */
  const reload = useCallback(async () => {
    requestRef.current += 1;
    const request = requestRef.current;

    if (!familyUserId) {
      setState({ ownerId: null, status: "idle", profiles: [] });
      return [];
    }

    setState((current) => (
      current.ownerId === familyUserId
        ? { ...current, status: current.status === "ready" ? "ready" : "loading" }
        : { ownerId: familyUserId, status: "loading", profiles: [] }
    ));

    try {
      const data = await elderlyProfileService.listProfiles("active");
      const profiles = Array.isArray(data?.profiles) ? data.profiles : [];

      if (request === requestRef.current) {
        setState({ ownerId: familyUserId, status: "ready", profiles });
      }

      return profiles;
    } catch {
      if (request === requestRef.current) {
        setState((current) => (
          current.ownerId === familyUserId && current.profiles.length > 0
            ? { ...current, status: "ready" }
            : { ownerId: familyUserId, status: "error", profiles: [] }
        ));
      }

      return [];
    }
  }, [familyUserId]);

  useEffect(() => {
    // `user` is a new object after every sign-in and every `refreshUser()`. The pages
    // that create or archive a parent already refresh the user, so the list follows
    // them without extra wiring; anything else (a rename, an inline edit) calls reload().
    reload();
  }, [reload, user]);

  const belongsToUser = Boolean(familyUserId) && state.ownerId === familyUserId;
  const profiles = belongsToUser ? state.profiles : FALLBACK_VALUE.profiles;
  let status = "idle";

  if (familyUserId) {
    status = belongsToUser ? state.status : "loading";
  }

  const routeMatch = matchProfileRoute(location.pathname);
  const routeProfileId = routeMatch?.profileId || "";
  let current = null;

  if (profiles.length > 0) {
    current = profiles.find((profile) => profile._id === routeProfileId)
      || profiles.find((profile) => profile._id === chosenId)
      || profiles[0];
  }

  const currentId = current?._id || "";

  useEffect(() => {
    // Opening a parent's page by link or bookmark makes that parent the remembered one.
    if (currentId && currentId === routeProfileId && currentId !== chosenId) {
      setChosenId(currentId);
      storeRecipient(currentId);
    }
  }, [chosenId, currentId, routeProfileId]);

  /**
   * Makes another parent current. On a route that names a parent this navigates to
   * the same feature for the chosen parent; elsewhere only the remembered choice changes.
   * @param {string} profileId - Identifier of an active profile.
   * @returns {void}
   * @sideEffects Updates localStorage and may navigate.
   */
  const setCurrent = useCallback((profileId) => {
    if (!profileId) return;

    setChosenId(profileId);
    storeRecipient(profileId);

    const match = matchProfileRoute(location.pathname);

    if (match && match.profileId !== profileId) {
      navigate(match.feature(profileId));
    }
  }, [location.pathname, navigate]);

  const value = useMemo(
    () => ({ profiles, current, setCurrent, status, reload }),
    [profiles, current, setCurrent, status, reload],
  );

  return (
    <RecipientContext.Provider value={value}>
      {children}
    </RecipientContext.Provider>
  );
}

/**
 * Reads the family's parents and the current one.
 * Outside a family session it returns an empty, inert value rather than throwing,
 * so pages shared between roles can call it unconditionally.
 * @returns {{profiles: object[], current: object|null, setCurrent: (profileId: string) => void, status: "idle"|"loading"|"ready"|"error", reload: () => Promise<object[]>}} Recipient state and actions.
 * @sideEffects None.
 */
export function useRecipient() {
  return useContext(RecipientContext);
}
