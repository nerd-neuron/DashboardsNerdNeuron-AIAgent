import { defineConfig } from "tsup";

export default defineConfig({
  clean: true,
  // Declarations come from `tsc -p tsconfig.build.json` (see the build script):
  // tsup's isolated DTS compile mis-resolves the kit's @base-ui/react subpath
  // types, which only resolve via package.json "exports".
  dts: false,
  entry: { index: "src/index.ts" },
  external: ["react", "react-dom", "@momentumworld/ui-react"],
  format: ["esm"],
  jsx: "automatic",
  sourcemap: true,
  treeshake: true,
});
