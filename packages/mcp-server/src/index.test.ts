import { describe, expect, it } from "vitest";

import { PACKAGE_NAME } from "./index.js";

describe("@appteck/agent-firewall-mcp", () => {
  it("exposes its package name", () => {
    expect(PACKAGE_NAME).toBe("@appteck/agent-firewall-mcp");
  });
});
