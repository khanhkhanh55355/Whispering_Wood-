// Only log event names; request bodies and third-party errors may contain credentials or PII.
export const logger = {
  info(event: string) {
    console.info(JSON.stringify({ level: 'info', event }));
  },
  error(event: string) {
    console.error(JSON.stringify({ level: 'error', event }));
  },
};
