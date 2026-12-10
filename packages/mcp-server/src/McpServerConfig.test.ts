import { describe, expect, it } from "vitest";

import { McpServerConfig, McpServerConfigError } from "./McpServerConfig.js";

describe("McpServerConfig.fromEnv", () => {
  it("defaults the API URL to https://api.appteck.ai", () => {
    const config = McpServerConfig.fromEnv({ FIREWALL_API_KEY: "afw_key" });

    expect(config.apiUrl).toBe("https://api.appteck.ai");
    expect(config.apiKey).toBe("afw_key");
  });

  it("reads FIREWALL_API_URL and trims whitespace", () => {
    const config = McpServerConfig.fromEnv({
      FIREWALL_API_URL: "  http://localhost:3000  ",
      FIREWALL_API_KEY: "  afw_key\n",
    });

    expect(config.apiUrl).toBe("http://localhost:3000");
    expect(config.apiKey).toBe("afw_key");
  });

  it("treats an empty FIREWALL_API_URL as unset", () => {
    expect(
      McpServerConfig.fromEnv({ FIREWALL_API_URL: "", FIREWALL_API_KEY: "afw_key" }).apiUrl,
    ).toBe("https://api.appteck.ai");
  });

  it.each([
    ["missing", {}],
    ["empty", { FIREWALL_API_KEY: "" }],
    ["blank", { FIREWALL_API_KEY: "   " }],
  ])("loads without an API key, leaving it undefined (%s)", (_label, env) => {
    const config = McpServerConfig.fromEnv(env);

    expect(config.apiKey).toBeUndefined();
    expect(config.apiUrl).toBe("https://api.appteck.ai");
  });

  it("still rejects a bad API URL, with or without a key", () => {
    expect(() => McpServerConfig.fromEnv({ AGENT_FIREWALL_API_URL: "nope" })).toThrow(
      McpServerConfigError,
    );
  });

  it.each(["not a url", "ftp://api.appteck.ai", "api.appteck.ai"])(
    "rejects FIREWALL_API_URL=%s",
    (url) => {
      expect(() =>
        McpServerConfig.fromEnv({ FIREWALL_API_URL: url, FIREWALL_API_KEY: "afw_key" }),
      ).toThrow("FIREWALL_API_URL must be a valid http(s) URL");
    },
  );

  it("never includes the key in an error", () => {
    let message = "";
    try {
      McpServerConfig.fromEnv({ FIREWALL_API_URL: "nope", FIREWALL_API_KEY: "afw_super_secret" });
    } catch (error) {
      message = String(error);
    }

    expect(message).not.toBe("");
    expect(message).not.toContain("afw_super_secret");
  });

  it("reads AGENT_FIREWALL_API_KEY and AGENT_FIREWALL_API_URL", () => {
    const config = McpServerConfig.fromEnv({
      AGENT_FIREWALL_API_URL: " http://localhost:3000 ",
      AGENT_FIREWALL_API_KEY: " af_live_new ",
    });

    expect(config.apiUrl).toBe("http://localhost:3000");
    expect(config.apiKey).toBe("af_live_new");
  });

  it("prefers the AGENT_FIREWALL_ names over the legacy ones", () => {
    const config = McpServerConfig.fromEnv({
      AGENT_FIREWALL_API_URL: "https://new.example",
      AGENT_FIREWALL_API_KEY: "new-key",
      FIREWALL_API_URL: "https://old.example",
      FIREWALL_API_KEY: "old-key",
    });

    expect(config.apiUrl).toBe("https://new.example");
    expect(config.apiKey).toBe("new-key");
  });

  it("falls back to a legacy name when the new one is blank", () => {
    const config = McpServerConfig.fromEnv({
      AGENT_FIREWALL_API_KEY: "  ",
      FIREWALL_API_KEY: "old-key",
      AGENT_FIREWALL_API_URL: "",
      FIREWALL_API_URL: "https://old.example",
    });

    expect(config.apiKey).toBe("old-key");
    expect(config.apiUrl).toBe("https://old.example");
  });

  it("names the current variables in its errors", () => {
    expect(McpServerConfig.MISSING_API_KEY_MESSAGE).toContain("AGENT_FIREWALL_API_KEY is not set");
    expect(McpServerConfig.MISSING_API_KEY_MESSAGE).toContain("https://appteck.ai");
    expect(() =>
      McpServerConfig.fromEnv({ AGENT_FIREWALL_API_URL: "nope", AGENT_FIREWALL_API_KEY: "k" }),
    ).toThrow("AGENT_FIREWALL_API_URL must be a valid http(s) URL");
  });
});
