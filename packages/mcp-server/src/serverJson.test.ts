import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { McpServerConfig } from "./McpServerConfig.js";

interface EnvironmentVariable {
  name: string;
  isRequired?: boolean;
  isSecret?: boolean;
  default?: string;
}
interface ServerJson {
  name: string;
  description: string;
  version: string;
  packages: {
    registryType: string;
    identifier: string;
    version: string;
    transport: { type: string };
    environmentVariables: EnvironmentVariable[];
  }[];
}

const read = <T>(path: string): T =>
  JSON.parse(readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8")) as T;

/** The MCP Registry rejects a publish when these disagree with the npm package. */
describe("server.json", () => {
  const server = read<ServerJson>("../server.json");
  const manifest = read<{ name: string; version: string; mcpName: string }>("../package.json");
  const [npm] = server.packages;

  it("matches package.json: mcpName, package name and version", () => {
    expect(server.name).toBe("ai.appteck/agent-firewall");
    expect(manifest.mcpName).toBe(server.name);
    expect(server.version).toBe(manifest.version);
    expect(npm).toMatchObject({
      registryType: "npm",
      identifier: manifest.name,
      version: manifest.version,
      transport: { type: "stdio" },
    });
  });

  it("keeps the description within the registry's 100 characters", () => {
    expect(server.description.length).toBeLessThanOrEqual(100);
  });

  it("declares the environment variables the server actually reads", () => {
    expect(npm?.environmentVariables).toMatchObject([
      { name: McpServerConfig.API_KEY_VARIABLE, isRequired: true, isSecret: true },
      { name: McpServerConfig.API_URL_VARIABLE, isRequired: false, default: "https://api.appteck.ai" },
    ]);
    expect(McpServerConfig.fromEnv({ [McpServerConfig.API_KEY_VARIABLE]: "k" }).apiUrl).toBe(
      npm?.environmentVariables[1]?.default,
    );
  });

  it("has a Dockerfile that installs exactly this version of the package", () => {
    const dockerfile = readFileSync(
      fileURLToPath(new URL("../Dockerfile", import.meta.url)),
      "utf8",
    );

    expect(dockerfile).toContain(`${manifest.name}@${manifest.version} `);
    expect(dockerfile).toContain('ENTRYPOINT ["agent-firewall-mcp"]');
    // Nothing is baked in: the key is supplied at run time, if at all.
    expect(dockerfile).not.toMatch(/^ENV\s/m);
    expect(dockerfile).toContain("USER node");
  });
});
