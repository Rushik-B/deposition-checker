type ServerLogLevel = 'debug' | 'info' | 'warn' | 'error';

type LoggerMetadata = Record<string, unknown> | undefined;

type ServerLogger = {
  debug: (message: string, metadata?: LoggerMetadata) => void;
  info: (message: string, metadata?: LoggerMetadata) => void;
  warn: (message: string, metadata?: LoggerMetadata) => void;
  error: (message: string, metadata?: LoggerMetadata) => void;
};

function isDebugEnabled(): boolean {
  return (
    process.env.NODE_ENV !== 'production' ||
    process.env.DEBUG_PIPELINE === '1' ||
    process.env.DEBUG_LLM === '1' ||
    process.env.DEBUG_SERVER === '1'
  );
}

function formatPrefix(scope: string, requestId?: string): string {
  const timestamp = new Date().toISOString();
  return requestId
    ? `${timestamp} [${scope}] [${requestId}]`
    : `${timestamp} [${scope}]`;
}

function serializeError(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack,
    };
  }

  return {
    value: String(error),
  };
}

export function createServerLogger(scope: string, requestId?: string): ServerLogger {
  const prefix = formatPrefix(scope, requestId);

  const write = (
    level: ServerLogLevel,
    message: string,
    metadata?: LoggerMetadata,
  ) => {
    if (level === 'debug' && !isDebugEnabled()) {
      return;
    }

    const method =
      level === 'debug'
        ? console.debug
        : level === 'info'
          ? console.info
          : level === 'warn'
            ? console.warn
            : console.error;

    if (metadata && Object.keys(metadata).length > 0) {
      method(`${prefix} ${level.toUpperCase()} ${message}`, metadata);
      return;
    }

    method(`${prefix} ${level.toUpperCase()} ${message}`);
  };

  return {
    debug(message, metadata) {
      write('debug', message, metadata);
    },
    info(message, metadata) {
      write('info', message, metadata);
    },
    warn(message, metadata) {
      write('warn', message, metadata);
    },
    error(message, metadata) {
      write('error', message, metadata);
    },
  };
}

export function errorMetadata(error: unknown): Record<string, unknown> {
  return serializeError(error);
}
