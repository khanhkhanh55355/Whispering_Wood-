// Only allow operational context. Never serialize request bodies, headers or exceptions.
function contextFields(context: Record<string, unknown>) {
  return Object.fromEntries(
    ['requestId', 'method', 'path', 'statusCode', 'errorCode', 'cause']
      .filter((key) => typeof context[key] === 'string' || typeof context[key] === 'number')
      .map((key) => [key, context[key]]),
  );
}
export const logger = {
  info(event: string, context: Record<string, unknown> = {}) {
    console.info(JSON.stringify({ level: 'info', event, ...contextFields(context) }));
  },
  warn(event: string, context: Record<string, unknown> = {}) {
    console.warn(JSON.stringify({ level: 'warn', event, ...contextFields(context) }));
  },
  error(event: string, context: Record<string, unknown> = {}) {
    console.error(JSON.stringify({ level: 'error', event, ...contextFields(context) }));
  },
};
