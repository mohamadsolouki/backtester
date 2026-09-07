/**
 * Minimal MCP client for the MetaTrader 5 terminal server.
 *
 * MetaQuotes ships two MCP servers with the terminal (MetaEditor on :22345,
 * Terminal on :22346), both plain HTTP with a bearer token. We only need
 * tools/call, so this avoids pulling in a full MCP SDK.
 *
 * Every call opens its own session: sync runs on an interval, sessions are
 * cheap, and a long-lived session would have to survive the terminal
 * restarting underneath us.
 */

const PROTOCOL_VERSION = "2025-06-18";

export class McpError extends Error {
  constructor(
    message: string,
    readonly detail?: string,
  ) {
    super(message);
    this.name = "McpError";
  }
}

type JsonRpcResponse = {
  result?: {
    isError?: boolean;
    content?: { type: string; text?: string }[];
  };
  error?: { code: number; message: string };
};

/**
 * The server may answer as JSON or as a single SSE frame depending on
 * negotiation; accept both.
 */
async function readBody(response: Response): Promise<JsonRpcResponse> {
  const text = await response.text();
  const contentType = response.headers.get("content-type") ?? "";

  if (contentType.includes("text/event-stream")) {
    const dataLine = text
      .split("\n")
      .find((line) => line.startsWith("data:"));
    if (!dataLine) throw new McpError("Empty SSE response from the terminal");
    return JSON.parse(dataLine.slice(5).trim());
  }

  return JSON.parse(text);
}

export class MetaTraderMcp {
  private sessionId: string | null = null;

  constructor(
    private readonly url: string,
    private readonly token: string | null,
    private readonly timeoutMs = 30_000,
  ) {}

  private headers(): Record<string, string> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    if (this.sessionId) headers["Mcp-Session-Id"] = this.sessionId;
    return headers;
  }

  private async post(body: unknown): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await fetch(this.url, {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        throw new McpError(
          "The MetaTrader terminal did not respond in time. Is it running?",
        );
      }
      throw new McpError(
        "Could not reach the MetaTrader terminal.",
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      clearTimeout(timer);
    }
  }

  private async connect(): Promise<void> {
    if (this.sessionId) return;

    const response = await this.post({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: "Trade Journal", version: "1.0" },
      },
    });

    if (response.status === 401 || response.status === 403) {
      throw new McpError(
        "The terminal rejected the access token. Check the token in Settings.",
      );
    }
    if (!response.ok) {
      throw new McpError(`Terminal returned HTTP ${response.status}.`);
    }

    this.sessionId = response.headers.get("Mcp-Session-Id");
    await this.post({ jsonrpc: "2.0", method: "notifications/initialized" });
  }

  /** Calls a tool and parses its JSON text payload. */
  async call<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
    await this.connect();

    const response = await this.post({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name, arguments: args },
    });

    if (!response.ok) {
      throw new McpError(`Tool ${name} failed with HTTP ${response.status}.`);
    }

    const body = await readBody(response);
    if (body.error) {
      throw new McpError(`Tool ${name} failed.`, body.error.message);
    }

    const text = body.result?.content?.find((c) => c.type === "text")?.text;
    if (!text) {
      throw new McpError(`Tool ${name} returned no content.`);
    }
    if (body.result?.isError) {
      throw new McpError(`Tool ${name} reported an error.`, text);
    }

    try {
      return JSON.parse(text) as T;
    } catch {
      throw new McpError(`Tool ${name} returned malformed JSON.`, text.slice(0, 200));
    }
  }
}

// --- Payload shapes, as observed from the live terminal -------------------

export type McpTimeInfo = {
  utc_time: string;
  local_time: string;
  /** Unreliable: the terminal labels server time with a "Z" it does not mean. */
  trade_server_last_known_time: string;
};

/** get_trading_account_info nests its payload under `account` and `terminal`. */
export type McpAccountInfo = {
  account?: {
    login?: number;
    server?: string;
    broker?: string;
    name?: string;
    type?: string;
    currency?: string;
    balance?: number;
  };
  terminal?: {
    build?: number;
    server_connected?: boolean;
  };
};

export type McpHistoryPosition = {
  position_id: number;
  type: "buy" | "sell";
  symbol: string;
  open_reason?: string;
  open_time: string;
  open_volume: number;
  open_price: number;
  close_reason?: string;
  close_time?: string;
  close_volume?: number;
  close_price?: number;
  stop_loss?: number;
  take_profit?: number;
  profit: number;
  contract_size?: number;
  comment?: string;
};

export type McpDeal = {
  deal_id: number;
  position_id: number;
  symbol: string;
  action: "buy" | "sell";
  /** "in" opens a position, "out" closes it. */
  entry: string;
  open_time: string;
  price_open: number;
  stop_loss?: number;
  take_profit?: number;
  volume: number;
  profit: number;
  commission?: number;
  swap?: number;
  fee?: number;
};
