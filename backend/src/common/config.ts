import 'dotenv/config';

const env = (k: string, d = '') => process.env[k] ?? d;

export const config = {
  port: Number(env('PORT', '4000')),
  databaseUrl: env('DATABASE_URL', 'postgresql://postgres:postgres@localhost:5432/kilelo'),
  jwtSecret: env('JWT_SECRET', 'change-me-in-production'),
  publicUrl: env('PUBLIC_URL', 'http://localhost:4000'),
  webOrigin: env('WEB_ORIGIN', '*'),
  uploadDir: env('UPLOAD_DIR', 'uploads'),
  mpesa: {
    env: env('MPESA_ENV', 'sandbox') as 'sandbox' | 'production',
    shortcode: env('MPESA_SHORTCODE'),
    passkey: env('MPESA_PASSKEY'),
    consumerKey: env('MPESA_CONSUMER_KEY'),
    consumerSecret: env('MPESA_CONSUMER_SECRET'),
    simulate: env('MPESA_SIMULATE', 'true') === 'true',
  },
  sms: {
    username: env('AT_USERNAME', 'sandbox'),
    apiKey: env('AT_API_KEY'),
    senderId: env('AT_SENDER_ID'),
  },
  whatsapp: {
    token: env('WHATSAPP_TOKEN'),
    phoneNumberId: env('WHATSAPP_PHONE_NUMBER_ID'),
  },
  ai: {
    anthropicKey: env('ANTHROPIC_API_KEY'),
    model: env('ANTHROPIC_MODEL', 'claude-haiku-5-5'),
  },
};
