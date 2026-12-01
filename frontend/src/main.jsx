import { GoogleOAuthProvider } from "@react-oauth/google";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.jsx";
import { AuthProvider } from "./context/AuthContext.jsx";
import { NotificationProvider } from "./context/NotificationContext.jsx";
import { RecipientProvider } from "./context/RecipientContext.jsx";
import { SubscriptionProvider } from "./context/SubscriptionContext.jsx";
import { ThemeProvider } from "./context/ThemeContext.jsx";
import { ToastProvider } from "./context/ToastContext.jsx";
/*
 * Stylesheets. Cascade layers (declared in index.html and tokens.css) decide
 * priority: tokens, base, layout, components, areas, utilities. Each file is
 * imported on its own so ownership is one file per owner.
 */
/* Foundation */
import "./styles/foundation/tokens.css";
import "./styles/foundation/fonts.css";
import "./styles/foundation/reset.css";
import "./styles/foundation/base.css";
import "./styles/foundation/motion.css";
/* Layout (shell, public frame, auth frame) */
import "./styles/layout/shell.css";
import "./styles/layout/public.css";
import "./styles/layout/auth.css";
/* Components (primitive class contract) */
import "./styles/components/button.css";
import "./styles/components/field.css";
import "./styles/components/choice.css";
import "./styles/components/tag.css";
import "./styles/components/alert.css";
import "./styles/components/state.css";
import "./styles/components/page-header.css";
import "./styles/components/surface.css";
import "./styles/components/overlay.css";
import "./styles/components/tabs.css";
import "./styles/components/table.css";
import "./styles/components/avatar.css";
import "./styles/components/pagination.css";
import "./styles/components/toast.css";
import "./styles/components/skeleton.css";
import "./styles/components/care-note.css";
import "./styles/components/brand.css";
/* Areas (one file per area owner) */
import "./styles/areas/public.css";
import "./styles/areas/auth.css";
import "./styles/areas/family-today.css";
import "./styles/areas/family-profiles.css";
import "./styles/areas/care-tasks.css";
import "./styles/areas/bookings.css";
import "./styles/areas/family-account.css";
import "./styles/areas/caregiver.css";
import "./styles/areas/admin.css";
import "./styles/areas/notifications.css";
import "./styles/areas/grocery.css";
import "./styles/areas/wellness.css";
import "./styles/areas/doctor.css";
/* Utilities */
import "./styles/foundation/utilities.css";

/**
 * Mounts the React application with its global providers.
 * @param {HTMLElement} rootElement - Existing `#root` DOM node.
 * @returns {void}
 * @sideEffects Creates a React root and renders into the document.
 */
function mountApplication(rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <GoogleOAuthProvider clientId={import.meta.env.VITE_GOOGLE_CLIENT_ID || "google-client-id-not-configured"}>
        <BrowserRouter>
          <ThemeProvider>
            <ToastProvider>
              <AuthProvider>
                <SubscriptionProvider>
                  <NotificationProvider>
                    <RecipientProvider>
                      <App />
                    </RecipientProvider>
                  </NotificationProvider>
                </SubscriptionProvider>
              </AuthProvider>
            </ToastProvider>
          </ThemeProvider>
        </BrowserRouter>
      </GoogleOAuthProvider>
    </StrictMode>,
  );
}

/**
 * Starts the application. When the compile-time constant `__PC_MOCK__` is true
 * (`npm run dev:preview`, or a local demo build — see `vite.config.js`) it first
 * loads the sample-data layer from `src/preview/`. In every other build the
 * constant is `false`, so the bundler removes this branch and never emits the
 * preview code.
 * @returns {Promise<void>}
 * @sideEffects Mounts React; in preview mode also replaces the API transport with sample data.
 */
async function startApplication() {
  const rootElement = document.getElementById("root");

  if (__PC_MOCK__) {
    const preview = await import("./preview/index.js");
    preview.setupPreview();
    mountApplication(rootElement);
    preview.mountPreviewControl();
    return;
  }

  mountApplication(rootElement);
}

startApplication();
