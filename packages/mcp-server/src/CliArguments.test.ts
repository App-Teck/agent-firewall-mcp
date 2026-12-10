import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { describe, expect, it } from "vitest";

import { CliArguments } from "./CliArguments.js";
import { PackageInfo } from "./PackageInfo.js";

const manifest = JSON.parse(
  readFileSync(fileURLToPath(new URL("../package.json", import.meta.url)), "utf8"),
) as { name: string; version: string; bin: Record<string, string> };

describe("PackageInfo", () => {
  it("reports the name and version from package.json", () => {
    expect(PackageInfo.current.name).toBe("@appteck/agent-firewall-mcp");
    expect(PackageInfo.current.name).toBe(manifest.name);
    expect(PackageInfo.current.version).toBe(manifest.version);
    expect(PackageInfo.current.version).toMatch(/^\d+\.\d+\.\d+/);
  });
});

describe("CliArguments.parse", () => {
  it("serves when there are no arguments", () => {
    expect(CliArguments.parse([])).toEqual({ kind: "serve" });
  });

  it.each([["--help"], ["-h"]])("recognises %s", (flag) => {
    expect(CliArguments.parse([flag])).toEqual({ kind: "help" });
  });

  it.each([["--version"], ["-v"], ["-V"]])("recognises %s", (flag) => {
    expect(CliArguments.parse([flag])).toEqual({ kind: "version" });
  });

  it("lets --help win wherever it appears", () => {
    expect(CliArguments.parse(["--verbose", "--help"])).toEqual({ kind: "help" });
    expect(CliArguments.parse(["--help", "--version"])).toEqual({ kind: "help" });
  });

  it.each([["--verbose"], ["serve"], ["--api-key=secret"], [""]])(
    "rejects the unknown argument %j instead of silently starting a server",
    (argument) => {
      expect(CliArguments.parse([argument])).toEqual({ kind: "invalid", argument });
    },
  );
});

describe("CliArguments.helpText", () => {
  const help = CliArguments.helpText("@appteck/agent-firewall-mcp", "9.9.9");

  it("leads with the package name and version", () => {
    expect(help.split("\n")[0]).toBe("@appteck/agent-firewall-mcp 9.9.9");
  });

  it("documents usage, both environment variables and both tools", () => {
    for (const expected of [
      "agent-firewall-mcp --help",
      "agent-firewall-mcp --version",
      "AGENT_FIREWALL_API_KEY",
      "AGENT_FIREWALL_API_URL",
      "https://api.appteck.ai",
      "evaluate_and_sign_transaction",
      "get_firewall_policy_and_ledger",
      '"args": ["-y", "@appteck/agent-firewall-mcp"]',
    ]) {
      expect(help).toContain(expected);
    }
  });

  it("fits an 80-column terminal", () => {
    expect(Math.max(...help.split("\n").map((line) => line.length))).toBeLessThanOrEqual(80);
  });
});

// These run the built binary, so they need `pnpm build` first and are skipped
// when there is no build (CI runs the tests before it builds).
const binary = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const run = promisify(execFile);

describe.skipIf(!existsSync(binary))("agent-firewall-mcp binary", () => {
  const exec = async (
    args: string[],
    env: Record<string, string> = {},
  ): Promise<{ code: number; stdout: string; stderr: string }> => {
    try {
      const { stdout, stderr } = await run(process.execPath, [binary, ...args], {
        env: { PATH: process.env["PATH"] ?? "", ...env },
        timeout: 10_000,
      });
      return { code: 0, stdout, stderr };
    } catch (error) {
      const failure = error as { code?: number; stdout?: string; stderr?: string };
      return { code: failure.code ?? -1, stdout: failure.stdout ?? "", stderr: failure.stderr ?? "" };
    }
  };

  it("--version prints only the version and exits 0, without needing an API key", async () => {
    const result = await exec(["--version"]);

    expect(result).toEqual({ code: 0, stdout: `${manifest.version}\n`, stderr: "" });
  });

  it("--help prints usage to stdout and exits 0, without needing an API key", async () => {
    const result = await exec(["--help"]);

    expect(result.code).toBe(0);
    expect(result.stdout).toContain(`@appteck/agent-firewall-mcp ${manifest.version}`);
    expect(result.stdout).toContain("AGENT_FIREWALL_API_KEY");
    expect(result.stderr).toBe("");
  });

  it("rejects an unknown argument with exit 2 and nothing on stdout", async () => {
    const result = await exec(["--verbose"], { AGENT_FIREWALL_API_KEY: "k" });

    expect(result.code).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain('unknown argument "--verbose"');
    expect(result.stderr).toContain("--help");
  });

  it("still requires an API key to serve", async () => {
    const result = await exec([]);

    expect(result.code).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("AGENT_FIREWALL_API_KEY is required");
  });
});
