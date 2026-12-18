// Isolated HTTP server for browser QA: real Express/Prisma, test database only, no jobs/providers.
const dotenv = require('../../../api/node_modules/dotenv');
dotenv.config({ path: '../api/.env' });
const database = process.env.TEST_DATABASE_URL;
if (!database || !['localhost', '127.0.0.1'].includes(new URL(database).hostname) || new URL(database).pathname !== '/whispering_test') {
  throw new Error('Browser QA requires a local whispering_test database');
}
process.env.DATABASE_URL = database;
process.env.NODE_ENV = 'test';
process.env.CORS_ORIGIN = 'http://localhost:3100,http://127.0.0.1:3100';
process.env.CLIENT_IP_SOURCE = 'proxy';
process.env.SEPAY_ACCOUNT_NUMBER = '123456789';
process.env.JWT_ACCESS_SECRET = 'browser-qa-local-session-signing-key';
for (const name of ['RESEND_API_KEY', 'TURNSTILE_SECRET_KEY', 'ORIGIN_VERIFY_SECRET', 'COOKIE_DOMAIN', 'CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET', 'CLOUDINARY_UPLOAD_PRESET', 'TOTP_ENCRYPTION_KEY', 'GOOGLE_CLIENT_ID']) delete process.env[name];
async function main() {
  const { createApp } = await import('../../../api/src/app.ts');
  const { prisma } = await import('../../../api/src/lib/prisma.ts');
  await prisma.$connect();
  const server = createApp().listen(4000, 'localhost');
  const stop = () => server.close(() => { void prisma.$disconnect().then(() => process.exit(0)); });
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}
void main();
