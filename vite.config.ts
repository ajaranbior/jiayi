import { defineConfig } from "vite";

// Relative base, so the build works under /<repo>/ on GitHub Pages whatever the repo is called.
export default defineConfig({ base: "./" });
