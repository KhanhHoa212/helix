import { GoogleOAuthProvider } from "@react-oauth/google";
import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { Toaster } from "sonner";

import App from "@/app/App";
import "@/index.css";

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

createRoot(rootElement).render(
  <StrictMode>
    <GoogleProvider>
      <BrowserRouter>
        <App />
        <Toaster position="top-right" richColors closeButton duration={5_000} />
      </BrowserRouter>
    </GoogleProvider>
  </StrictMode>,
);
