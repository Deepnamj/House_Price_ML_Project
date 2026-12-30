import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In development, forward API calls to FastAPI
export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/predict": "http://127.0.0.1:8000", "/options": "http://127.0.0.1:8000" } },
});
