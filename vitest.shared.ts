import { fileURLToPath } from "node:url";

/**
 * Resolves workspace packages to their TypeScript source so tests run from a
 * clean checkout without a prior build.
 */
export const workspaceAlias: Record<string, string> = {
  "@appteck/shared": fileURLToPath(
    new URL("./packages/shared/src/index.ts", import.meta.url),
  ),
  "@appteck/agent-firewall-sdk": fileURLToPath(
    new URL("./packages/sdk/src/index.ts", import.meta.url),
  ),
};
