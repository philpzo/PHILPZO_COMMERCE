const SENSITIVE_KEY_PATTERN =
  /(authorization|cookie|setcookie|password|token|otp|secret|mfa|recoverycode|kyc|pan|aadhaar|gstin|bankaccount|bankproof|ifsc|taxid|objectkey|presignedputurl|signedurl|address|phone|email)/i;

export function redactSensitiveData(value: unknown, depth = 0): unknown {
  if (depth > 8) {
    return '[MAX_DEPTH_REDACTED]';
  }
  if (value === null || value === undefined) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      const normalized = key.replace(/[-_]/g, '');
      if (SENSITIVE_KEY_PATTERN.test(normalized)) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = redactSensitiveData(val, depth + 1);
      }
    }
    return out;
  }
  return value;
}

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface StructuredLogger {
  info(message: string, meta?: Record<string, unknown>, correlationId?: string): void;
  warn(message: string, meta?: Record<string, unknown>, correlationId?: string): void;
  error(message: string, meta?: Record<string, unknown>, correlationId?: string): void;
}

export function createStructuredLogger(service: string): StructuredLogger {
  const emit = (
    level: LogLevel,
    message: string,
    meta?: Record<string, unknown>,
    correlationId?: string,
  ) => {
    const record = {
      timestamp: new Date().toISOString(),
      level,
      service,
      correlationId: correlationId ?? null,
      message,
      ...(meta ? { meta: redactSensitiveData(meta) } : {}),
    };
    const serialized = JSON.stringify(record);
    if (level === 'error') {
      process.stderr.write(serialized + '\n');
    } else {
      process.stdout.write(serialized + '\n');
    }
  };

  return {
    info: (message, meta, correlationId) => emit('info', message, meta, correlationId),
    warn: (message, meta, correlationId) => emit('warn', message, meta, correlationId),
    error: (message, meta, correlationId) => emit('error', message, meta, correlationId),
  };
}
