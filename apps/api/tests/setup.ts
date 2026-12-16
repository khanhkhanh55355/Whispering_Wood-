import dotenv from 'dotenv';
dotenv.config({ path: '.env' });
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl || new URL(testUrl).pathname !== '/whispering_test')
  throw new Error('Tests require TEST_DATABASE_URL pointing to whispering_test');
process.env.DATABASE_URL = testUrl;
process.env.NODE_ENV = 'test';
delete process.env.RESEND_API_KEY;
