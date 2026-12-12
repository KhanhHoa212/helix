import { GoogleOAuthProvider } from "@react-oauth/google";
import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  createBrowserRouter,
  RouterProvider,
  ScrollRestoration,
} from "react-router-dom";
import AppToaster from "@/components/ui/AppToaster";

import App from "@/app/App";
import { AppCrashScreen } from "@/app/AppCrashScreen";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@/index.css";
import "@/styles/themes.css";
import "@/shared/i18n";

function GoogleProvider({ children }: { children: ReactNode }) {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  return clientId ? (
    <GoogleOAuthProvider clientId={clientId}>{children}</GoogleOAuthProvider>
  ) : (
    children
  );
}

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Application root element was not found.");

const router = createBrowserRouter([
  {
    path: "*",
    element: (
      <>
        <ScrollRestoration />
        <App />
        <AppToaster />
      </>
    ),
    // A page that fails to draw shows a way back instead of the router's developer screen.
    errorElement: <AppCrashScreen />,
  },
]);

createRoot(rootElement).render(
  <GoogleProvider>
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>
  </GoogleProvider>,
);
