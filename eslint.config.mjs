import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/dist/"] },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ["**/*.controller.ts", "**/*.service.ts"],
    ignores: ["**/health/services/check-readiness.service.ts"],
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [{
          group: ["@nestjs/drizzle", "drizzle-orm", "drizzle-orm/*", "pg", "**/*.schema.js"],
          message: "Use the owning module's repository to enforce record visibility and deletion rules.",
        }],
      }],
    },
  },
);
