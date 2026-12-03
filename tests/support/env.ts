import path from 'node:path';

// Load .env natively (Node >= 21.7, no dotenv). In CI the variables come from
// secrets, so a missing file is fine. Existing env vars are never overwritten.
try {
  process.loadEnvFile();
} catch {
  // no .env file
}

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing env var ${name}. Copy .env.example to .env.`);
  return value;
}

export const users = {
  viewer: { email: requireEnv('VIEWER_EMAIL'), password: requireEnv('VIEWER_PASSWORD') },
  admin: { email: requireEnv('ADMIN_EMAIL'), password: requireEnv('ADMIN_PASSWORD') },
};

const AUTH_DIR = path.join(__dirname, '..', '..', '.auth');

export const storageState = {
  viewer: path.join(AUTH_DIR, 'viewer.json'),
  admin: path.join(AUTH_DIR, 'admin.json'),
};
