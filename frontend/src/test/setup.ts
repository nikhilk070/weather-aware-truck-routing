import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Component tests opt into a DOM with `// @vitest-environment jsdom`.
afterEach(() => {
  if (typeof document !== "undefined") cleanup();
});
