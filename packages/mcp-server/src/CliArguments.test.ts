import { execFile, spawn } from "node:child_process";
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
      "Needed to call a tool",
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

  /** Speaks MCP to the binary over stdio, then closes stdin so it exits. */
  const converse = (
    requests: readonly Record<string, unknown>[],
    env: Record<string, string> = {},
  ): Promise<{ code: number | null; replies: Record<string, unknown>[]; stderr: string }> =>
    new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [binary], {
        env: { PATH: process.env["PATH"] ?? "", ...env },
        stdio: ["pipe", "pipe", "pipe"],
      });
      let stdout = "";
      let stderr = "";
      const expected = requests.filter((request) => "id" in request).length;
      const timer = setTimeout(() => {
        child.kill();
        reject(new Error(`No answer from the binary. stderr: ${stderr}`));
      }, 10_000);
      child.stdout.on("data", (chunk: Buffer) => {
        stdout += chunk.toString();
        if (stdout.trim().split("\n").filter(Boolean).length >= expected) {
          child.stdin.end();
        }
      });
      child.stderr.on("data", (chunk: Buffer) => {
        stderr += chunk.toString();
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        resolve({
          code,
          replies: stdout
            .trim()
            .split("\n")
            .filter(Boolean)
            .map((line) => JSON.parse(line) as Record<string, unknown>),
          stderr,
        });
      });
      child.stdin.write(requests.map((request) => JSON.stringify(request)).join("\n") + "\n");
    });

  const HANDSHAKE = [
    {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: { name: "test", version: "1" },
      },
    },
    { jsonrpc: "2.0", method: "notifications/initialized" },
  ];

  it("starts and lists its tools with no environment variables at all", async () => {
    const { code, replies, stderr } = await converse([
      ...HANDSHAKE,
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
    ]);

    expect(code).toBe(0);
    expect(replies.find((reply) => reply["id"] === 1)).toMatchObject({
      id: 1,
      result: { serverInfo: { name: "agent-firewall", version: manifest.version } },
    });
    const tools = (
      replies.find((reply) => reply["id"] === 2)?.["result"] as { tools: { name: string }[] }
    ).tools;
    expect(tools.map((tool) => tool.name)).toEqual([
      "evaluate_and_sign_transaction",
      "get_firewall_policy_and_ledger",
    ]);
    // The missing key is reported on stderr, never on the protocol stream.
    expect(stderr).toContain("AGENT_FIREWALL_API_KEY is not set");
  });

  it("answers a tool call made without a key with instructions, not a crash", async () => {
    const { code, replies } = await converse([
      ...HANDSHAKE,
      {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: {
          name: "evaluate_and_sign_transaction",
          arguments: {
            agentId: "a",
            chainId: 8453,
            walletAddress: `0x${"1".repeat(40)}`,
            to: `0x${"2".repeat(40)}`,
          },
        },
      },
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "get_firewall_policy_and_ledger", arguments: { agentId: "a" } },
      },
    ]);

    expect(code).toBe(0);
    const byId = (id: number): Record<string, unknown> | undefined =>
      replies.find((reply) => reply["id"] === id);
    for (const reply of [byId(2), byId(3)]) {
      if (reply === undefined) {
        throw new Error("A tool call got no reply");
      }
      const result = reply["result"] as { isError: boolean; content: { text: string }[] };
      expect(result.isError).toBe(true);
      expect(result.content[0]?.text).toContain("AGENT_FIREWALL_API_KEY is not set");
      expect(result.content[0]?.text).toContain("https://appteck.ai");
    }
    const evaluation = JSON.parse(
      (byId(2)?.["result"] as { content: { text: string }[] }).content[0]?.text ?? "{}",
    ) as { approved: boolean; nextStep: string };
    expect(evaluation.approved).toBe(false);
    expect(evaluation.nextStep).toContain("Do NOT send");
  });

  it("does not warn about a missing key when one is set", async () => {
    const { stderr } = await converse(
      [...HANDSHAKE, { jsonrpc: "2.0", id: 2, method: "tools/list" }],
      { AGENT_FIREWALL_API_KEY: "k" },
    );

    expect(stderr).toContain("ready");
    expect(stderr).not.toContain("is not set");
  });

  it("still refuses to start with an invalid API URL", async () => {
    const result = await exec([], { AGENT_FIREWALL_API_URL: "nope" });

    expect(result.code).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("AGENT_FIREWALL_API_URL must be a valid http(s) URL");
  });

});
