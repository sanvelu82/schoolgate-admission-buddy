import { createRoot } from "react-dom/client";
import { ThemeProvider } from "next-themes";
import App from "./App.tsx";
import "./index.css";
import "./styles/dark-overrides.css";
import { getSchoolProfile } from "./lib/schoolProfileService";

// Load the School Profile (name, logo, ID prefix) once, before the first screen needs it.
void getSchoolProfile();

createRoot(document.getElementById("root")!).render(
  // Light by default; the user's choice is remembered in localStorage.
  <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false} storageKey="svv-theme" disableTransitionOnChange>
    <App />
  </ThemeProvider>,
);
