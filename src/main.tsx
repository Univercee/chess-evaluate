import { lazy, Suspense } from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router";
import "./index.css";
import { Root } from "./Root";
import { initAnalytics } from "./analytics";

// The design page (tokens and components, src/design/) exists on the dev server only: in a build
// import.meta.env.DEV is false, so this import and the page are left out
const DesignScreen = import.meta.env.DEV
  ? lazy(() => import("./design/DesignScreen").then((m) => ({ default: m.DesignScreen })))
  : null;
const isDesignPage =
  DesignScreen !== null && window.location.pathname.replace(/\/+$/, "") === `${import.meta.env.BASE_URL}design`;

// Yandex Metrica, if a counter is configured and the visitor accepted (sends the first page view)
if (!isDesignPage) initAnalytics();

// The app may be served under a subpath (Vite `base`), so routes are relative to it
ReactDOM.createRoot(document.getElementById("root")!).render(
  <BrowserRouter basename={import.meta.env.BASE_URL}>
    {DesignScreen && isDesignPage ? (
      <Suspense fallback={null}>
        <DesignScreen />
      </Suspense>
    ) : (
      <Root />
    )}
  </BrowserRouter>
);
