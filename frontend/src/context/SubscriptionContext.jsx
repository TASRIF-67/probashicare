import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { subscriptionService } from "../services/subscriptionService.js";
import { useAuth } from "./AuthContext.jsx";

const SubscriptionContext = createContext(null);

const EMPTY_STATE = {
  ownerId: null,
  loading: false,
  data: null,
  error: "",
};

/**
 * Shares the signed-in Family account's current subscription access with the
 * workspace shell and Premium feature pages.
 *
 * Consumers should read `status`, which has three values:
 * - `"loading"`  access is not known yet — do NOT treat this as "not Premium";
 *                let the action proceed and let the server's `PREMIUM_REQUIRED` decide
 * - `"ready"`    `data` holds the server's answer
 * - `"error"`    the check failed; access is unknown (`data` is null)
 *
 * Entitlement rules are unchanged: `data.access.isPremium` and
 * `data.access.entitlements` still come straight from `GET /subscriptions/me`.
 *
 * @param {{children: import("react").ReactNode}} props - Descendant application content.
 * @returns {import("react").ReactElement} Subscription context provider.
 * @sideEffects Loads subscription access whenever a Family session becomes available.
 */
export function SubscriptionProvider({ children }) {
  const { user } = useAuth();
  const familyUserId = user?.role === "family" ? user.id || user._id || user.email : null;
  const [state, setState] = useState(EMPTY_STATE);
  const requestRef = useRef(0);

  /**
   * Reloads the authenticated Family account's effective access from the API.
   * @returns {Promise<object|null>} Subscription response, or null for non-Family users and failed checks.
   * @sideEffects Calls the subscription API and updates shared React state.
   */
  const refreshSubscription = useCallback(async () => {
    requestRef.current += 1;
    const request = requestRef.current;

    if (!familyUserId) {
      setState(EMPTY_STATE);
      return null;
    }

    setState(function beginSubscriptionLoad(currentState) {
      const keptData = currentState.ownerId === familyUserId ? currentState.data : null;
      return {
        ownerId: familyUserId,
        loading: true,
        data: keptData,
        error: "",
      };
    });

    try {
      const data = await subscriptionService.getMySubscription();
      if (request === requestRef.current) {
        setState({
          ownerId: familyUserId,
          loading: false,
          data,
          error: "",
        });
      }
      return data;
    } catch {
      if (request === requestRef.current) {
        setState({
          ownerId: familyUserId,
          loading: false,
          data: null,
          error: "Subscription access could not be checked.",
        });
      }
      return null;
    }
  }, [familyUserId]);

  useEffect(() => {
    refreshSubscription();
  }, [refreshSubscription]);

  const value = useMemo(
    function createSubscriptionContextValue() {
      // Until the first answer for THIS family account arrives the state is "loading",
      // including the render before the effect above has started the request.
      const belongsToUser = Boolean(familyUserId) && state.ownerId === familyUserId;
      const data = belongsToUser ? state.data : null;
      const error = belongsToUser ? state.error : "";
      const loading = familyUserId ? !belongsToUser || state.loading : false;
      let status = "loading";

      if (data) {
        status = "ready";
      } else if (error) {
        status = "error";
      } else if (!familyUserId) {
        // Caregivers and admins have no subscription; nothing is pending for them.
        status = "ready";
      }

      return {
        status,
        loading,
        data,
        error,
        isPremium: data ? Boolean(data.access?.isPremium) : null,
        refreshSubscription,
      };
    },
    [familyUserId, refreshSubscription, state],
  );

  return (
    <SubscriptionContext.Provider value={value}>
      {children}
    </SubscriptionContext.Provider>
  );
}

/**
 * Reads current Family subscription access and the shared refresh action.
 * @returns {{status: "loading"|"ready"|"error", loading: boolean, data: object|null, error: string, isPremium: boolean|null, refreshSubscription: () => Promise<object|null>}} Shared subscription state; `isPremium` is null while access is unknown.
 * @sideEffects None.
 */
export function useSubscription() {
  const context = useContext(SubscriptionContext);

  if (!context) {
    throw new Error("useSubscription must be used inside SubscriptionProvider.");
  }

  return context;
}
