import { createRequire } from "node:module";

/**
 * The package's own name and version, read from its `package.json` so they
 * can never drift from what was published. The manifest sits one level above
 * this file both in the source tree (`src/`) and in the build (`dist/`).
 */
export class PackageInfo {
  public static readonly current: PackageInfo = PackageInfo.load();

  private constructor(
    public readonly name: string,
    public readonly version: string,
  ) {}

  private static load(): PackageInfo {
    const manifest: unknown = createRequire(import.meta.url)("../package.json");
    const { name, version } = manifest as { name?: unknown; version?: unknown };
    if (typeof name !== "string" || typeof version !== "string") {
      throw new Error("package.json is missing its name or version");
    }
    return new PackageInfo(name, version);
  }
}
