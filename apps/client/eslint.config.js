import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default [
  {
    ignores: ["dist/**", "node_modules/**", "src/**/*.d.ts"],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["src/app/appRuntime.ts", "src/app/navigation.ts", "src/api/**/*.{ts,tsx}"],
    rules: {
      "no-console": "error",
      "no-debugger": "error",
      "eqeqeq": "error",
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
];
