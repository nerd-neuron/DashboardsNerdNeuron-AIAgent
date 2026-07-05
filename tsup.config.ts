import { defineConfig } from "tsup";

export default defineConfig({
  clean: true,
  dts: true,
  entry: { index: "src/index.ts" },
  external: ["react", "react-dom", "@cntyclub/ui-react"],
  format: ["esm"],
  jsx: "automatic",
  sourcemap: true,
  treeshake: true,
});
