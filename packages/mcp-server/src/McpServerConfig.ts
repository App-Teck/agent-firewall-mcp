const DEFAULT_API_URL = "https://api.appteck.ai";

/** Raised when the MCP server's environment is unusable. Never includes secret values. */
export class McpServerConfigError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "McpServerConfigError";
  }
}

type Env = Readonly<Record<string, string | undefined>>;

/** Configuration of the MCP server, read from the environment once at startup. */
export class McpServerConfig {
  public static readonly API_KEY_VARIABLE = "AGENT_FIREWALL_API_KEY";
  public static readonly API_URL_VARIABLE = "AGENT_FIREWALL_API_URL";
  /** What a tool call answers while no API key is configured. */
  public static readonly MISSING_API_KEY_MESSAGE =
    `${McpServerConfig.API_KEY_VARIABLE} is not set. Set it in this MCP server's env block ` +
    "and restart the server. Get a free key at https://appteck.ai";
  /** Names used up to 0.1.1. Still read, so existing configs keep working. */
  private static readonly LEGACY_API_KEY_VARIABLE = "FIREWALL_API_KEY";
  private static readonly LEGACY_API_URL_VARIABLE = "FIREWALL_API_URL";

  private constructor(
    public readonly apiUrl: string,
    /**
     * `undefined` when no key is configured. The server still starts and
     * lists its tools, so clients and directories can inspect it; every tool
     * call then answers with {@link MISSING_API_KEY_MESSAGE}.
     */
    public readonly apiKey: string | undefined,
  ) {}

  /**
   * `AGENT_FIREWALL_API_URL` (optional, defaults to https://api.appteck.ai)
   * and `AGENT_FIREWALL_API_KEY` (needed to call a tool, not to start). The
   * older `FIREWALL_API_URL` and `FIREWALL_API_KEY` are used when the new
   * names are unset or empty.
   *
   * @throws McpServerConfigError when the API URL is not a valid http(s) URL.
   */
  public static fromEnv(env: Env): McpServerConfig {
    const apiUrl =
      McpServerConfig.read(env, McpServerConfig.API_URL_VARIABLE) ??
      McpServerConfig.read(env, McpServerConfig.LEGACY_API_URL_VARIABLE) ??
      DEFAULT_API_URL;
    const invalidUrl = `${McpServerConfig.API_URL_VARIABLE} must be a valid http(s) URL`;
    let parsed: URL;
    try {
      parsed = new URL(apiUrl);
    } catch {
      throw new McpServerConfigError(invalidUrl);
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new McpServerConfigError(invalidUrl);
    }

    const apiKey =
      McpServerConfig.read(env, McpServerConfig.API_KEY_VARIABLE) ??
      McpServerConfig.read(env, McpServerConfig.LEGACY_API_KEY_VARIABLE);

    return new McpServerConfig(apiUrl, apiKey);
  }

  /** The trimmed value, or `undefined` when unset or blank. */
  private static read(env: Env, name: string): string | undefined {
    const value = env[name]?.trim();
    return value === undefined || value === "" ? undefined : value;
  }
}
