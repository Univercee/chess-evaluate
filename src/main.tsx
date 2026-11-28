import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "./index.css";
import { Root } from "./Root";
import { initAnalytics } from "./analytics";

// Yandex Metrica, if a counter is configured and the visitor accepted (sends the first page view)
initAnalytics();

// The app is served under a subpath on GitHub Pages (Vite `base`), so routes are relative to it
ReactDOM.createRoot(document.getElementById("root")!).render(
  <BrowserRouter basename={import.meta.env.BASE_URL}>
    <Root />
  </BrowserRouter>
);
