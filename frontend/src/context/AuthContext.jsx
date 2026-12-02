import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { getTransportFailure, setUnauthorizedHandler } from "../services/api.js";
import { authService } from "../services/authService.js";
import { useToast } from "./ToastContext.jsx";

const AuthContext = createContext(null);

/**
 * Waits between automatic attempts to restore the session while the server is
 * unreachable. With the 12 s development timeout this covers roughly a minute,
 * which is how long a sleeping free-tier backend can take to wake; production
 * builds wait up to 60 s for the first answer (see `services/api.js`).
 */
const AUTO_RETRY_DELAYS_MS = [2000, 5000, 10000];

/**
 * Owns session restoration and authentication actions.
 *
 * `status` is the single source of truth for the session:
 * - `"loading"`        the first `/auth/me` request is in flight
 * - `"authenticated"`  `user` is set
 * - `"anonymous"`      the server answered 401, or the user signed out
 * - `"unreachable"`    the server did not answer (timeout, offline, 5xx); the user is
 *                      NOT cleared and nobody is redirected — the route guard shows a
 *                      waking / can't-reach screen with Retry instead
 *
 * @param {{children: import("react").ReactNode}} props - Descendant application tree.
 * @returns {import("react").ReactElement} Authentication context provider.
 * @sideEffects Calls `/auth/me` on mount and authentication endpoints on actions; listens for global 401 answers and announces an expired session once with a toast.
 */
export function AuthProvider({ children }) {
  const { showToast } = useToast();
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState("loading");
  const [connection, setConnection] = useState({
    failure: null,
    attempt: 0,
    isRetrying: false,
    willRetry: false,
  });
  const [sessionEnd, setSessionEnd] = useState(null);
  const userRef = useRef(null);
  const statusRef = useRef("loading");
  const retryTimerRef = useRef(0);
  const attemptRef = useRef(0);
  const restoreRunRef = useRef(0);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  /**
   * Stores a freshly authenticated user.
   * @param {object} nextUser - Public user from the API.
   * @returns {void}
   * @sideEffects Updates session state.
   */
  const acceptUser = useCallback((nextUser) => {
    userRef.current = nextUser;
    setUser(nextUser);
    setStatus("authenticated");
    setSessionEnd(null);
    setConnection({ failure: null, attempt: 0, isRetrying: false, willRetry: false });
  }, []);

  /**
   * Forgets the local user. `reason` tells the route guard how the session ended.
   * @param {"signed-out"|"expired"|null} reason - Why the session ended.
   * @returns {void}
   * @sideEffects Updates session state.
   */
  const dropUser = useCallback((reason) => {
    userRef.current = null;
    setUser(null);
    setStatus("anonymous");
    setSessionEnd(reason);
  }, []);

  /**
   * Asks the server who is signed in. Only a real 401 clears the user; any failure
   * to get an answer moves to `unreachable` and schedules a few retries with backoff.
   * @param {{manual?: boolean}} [options] - `manual` restarts the automatic retry budget.
   * @returns {Promise<void>}
   * @sideEffects Calls `/auth/me`, updates session state and may schedule a retry timer.
   */
  const restoreSession = useCallback(async ({ manual = false } = {}) => {
    window.clearTimeout(retryTimerRef.current);
    restoreRunRef.current += 1;
    const run = restoreRunRef.current;

    if (manual) attemptRef.current = 0;

    setConnection((current) => ({ ...current, isRetrying: current.failure !== null, willRetry: false }));

    try {
      const data = await authService.getCurrentUser();
      if (run !== restoreRunRef.current) return;
      attemptRef.current = 0;
      acceptUser(data.user);
    } catch (error) {
      if (run !== restoreRunRef.current) return;

      if (error?.response?.status === 401) {
        attemptRef.current = 0;
        setConnection({ failure: null, attempt: 0, isRetrying: false, willRetry: false });
        dropUser(null);
        return;
      }

      const failure = getTransportFailure(error) || "server";
      const attempt = attemptRef.current;
      const delay = AUTO_RETRY_DELAYS_MS[attempt];
      const willRetry = delay !== undefined && failure !== "offline";

      attemptRef.current = attempt + 1;
      setStatus("unreachable");
      setConnection({ failure, attempt: attempt + 1, isRetrying: false, willRetry });

      if (willRetry) {
        retryTimerRef.current = window.setTimeout(() => {
          restoreSession();
        }, delay);
      }
    }
  }, [acceptUser, dropUser]);

  useEffect(() => {
    restoreSession();

    /**
     * Tries again as soon as the browser reports a connection.
     * @returns {void}
     * @sideEffects May call `/auth/me`.
     */
    function handleOnline() {
      if (statusRef.current === "unreachable") restoreSession({ manual: true });
    }

    window.addEventListener("online", handleOnline);

    return () => {
      restoreRunRef.current += 1;
      window.clearTimeout(retryTimerRef.current);
      window.removeEventListener("online", handleOnline);
    };
  }, [restoreSession]);

  useEffect(() => {
    // A 401 on any non-auth request means the cookie expired mid-session. Many requests
    // can fail together, so the handler only acts while a user is still held.
    setUnauthorizedHandler(() => {
      if (!userRef.current) return;

      dropUser("expired");
      showToast("Your session ended. Sign in again to continue.", "info");
    });

    return () => setUnauthorizedHandler(null);
  }, [dropUser, showToast]);

  /**
   * Restarts session restoration from the unreachable screen.
   * @returns {Promise<void>}
   * @sideEffects Calls `/auth/me`.
   */
  const retry = useCallback(() => restoreSession({ manual: true }), [restoreSession]);

  /**
   * Authenticates with email/password and stores the public user.
   * @param {{email: string, password: string}} input - Login form values.
   * @returns {Promise<object>} Authenticated public user.
   * @sideEffects Calls the API and updates context state.
   */
  const login = useCallback(async (input) => {
    const data = await authService.login(input);
    acceptUser(data.user);
    return data.user;
  }, [acceptUser]);

  /**
   * Authenticates a family account through Google and stores the user.
   * @param {string} credential - Google ID token.
   * @returns {Promise<object>} Authenticated public user.
   * @sideEffects Calls the API and updates context state.
   */
  const loginWithGoogle = useCallback(async (credential) => {
    const data = await authService.loginWithGoogle(credential);
    acceptUser(data.user);
    return data.user;
  }, [acceptUser]);

  /**
   * Ends the session. Local state is cleared even when the request fails, so a
   * sleeping or unreachable server can never leave someone "stuck" signed in.
   * @param {void} _unused - This function accepts no arguments.
   * @returns {Promise<void>}
   * @sideEffects Calls the API and updates context state.
   */
  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } catch {
      // The cookie may survive on the server; this browser still forgets the user.
    } finally {
      dropUser("signed-out");
    }
  }, [dropUser]);

  /**
   * Clears only the browser's cached user after the server already ended the session.
   * @param {void} _unused - This function accepts no arguments.
   * @returns {void}
   * @sideEffects Removes the current user from React authentication state.
   */
  const clearSession = useCallback(() => {
    dropUser("signed-out");
  }, [dropUser]);

  /**
   * Reloads the public user, including the current elderly-profile onboarding status.
   * A transport failure here rejects without touching the held user.
   * @param {void} _unused - This function accepts no arguments.
   * @returns {Promise<object>} Refreshed public user.
   * @sideEffects Calls `/auth/me` and updates context state.
   */
  const refreshUser = useCallback(async () => {
    const data = await authService.getCurrentUser();
    acceptUser(data.user);
    return data.user;
  }, [acceptUser]);

  const value = useMemo(
    () => ({
      user,
      status,
      isLoading: status === "loading",
      connection,
      sessionEnd,
      retry,
      login,
      loginWithGoogle,
      logout,
      clearSession,
      refreshUser,
    }),
    [user, status, connection, sessionEnd, retry, login, loginWithGoogle, logout, clearSession, refreshUser],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/**
 * Reads session data and actions from AuthProvider.
 * @param {void} _unused - This hook accepts no arguments.
 * @returns {{user: object|null, status: "loading"|"authenticated"|"anonymous"|"unreachable", isLoading: boolean, connection: {failure: "timeout"|"offline"|"network"|"server"|null, attempt: number, isRetrying: boolean, willRetry: boolean}, sessionEnd: "signed-out"|"expired"|null, retry: () => Promise<void>, login: Function, loginWithGoogle: Function, logout: Function, clearSession: Function, refreshUser: Function}} Auth context.
 * @sideEffects None.
 */
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider.");
  return context;
}
