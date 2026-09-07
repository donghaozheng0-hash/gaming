import { defineConfig } from "vitest/config";

// 领域层是无渲染(headless)的，单测跑在 node 环境即可。
export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    // B explicitly succeeds A's visual-freeze assertion; the original A file remains immutable.
    // The original 20 cases run separately against fixed source 0315713fe41f76db2575e1ac45aa77781070cf1b.
    exclude: ["tests/map.runtime.foundation.gate.test.ts"],
    environment: "node",
  },
});
