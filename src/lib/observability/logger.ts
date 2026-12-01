/**
 * Minimal structured logger. Emits one JSON object per line, which hosting log drains
 * (Vercel, Datadog, etc.) parse without configuration.
 * Never pass image data, API keys or full user input to these functions.
 */
export type LogLevel = "info" | "warn" | "error";

export type LogFields = Record<string, unknown>;

export interface Logger {
  info(event: string, fields?: LogFields): void;
  warn(event: string, fields?: LogFields): void;
  error(event: string, fields?: LogFields): void;
}

function serializeError(value: unknown): unknown {
  if (value instanceof Error) {
    return { name: value.name, message: value.message };
  }
  return value;
}

function write(level: LogLevel, event: string, fields: LogFields = {}): void {
  const entry: LogFields = { level, event, time: new Date().toISOString() };
  for (const [key, value] of Object.entries(fields)) {
    entry[key] = serializeError(value);
  }
  const line = JSON.stringify(entry);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.info(line);
}

export function createLogger(baseFields: LogFields = {}): Logger {
  return {
    info: (event, fields) => write("info", event, { ...baseFields, ...fields }),
    warn: (event, fields) => write("warn", event, { ...baseFields, ...fields }),
    error: (event, fields) => write("error", event, { ...baseFields, ...fields }),
  };
}

export const silentLogger: Logger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};
