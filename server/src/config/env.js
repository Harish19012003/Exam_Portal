import { z } from 'zod';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';

// Load variables from server/.env into process.env reliably
dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)) });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  /**
   * Deploy channel shown in the app shell (chip / caution popup).
   * Prefer this over NODE_ENV so a production build can still run as Testing/Beta.
   */
  APP_STAGE: z.preprocess(
    (v) => (v == null || v === '' ? '' : String(v).trim().toLowerCase()),
    z.enum(['development', 'testing', 'beta', 'production', '']),
  ).default(''),
  /** Optional override for the shared RELEASE_VERSION (e.g. CI build id). */
  APP_VERSION: z.preprocess(
    (v) => (v == null ? '' : String(v).trim()),
    z.string(),
  ).default(''),
  PORT: z.string().transform(Number).default('7002'),
  CLIENT_URL: z.string().url().default('http://localhost:7001'),

  /** MongoDB connection URI (local or Atlas). */
  MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017'),
  MONGODB_DB_NAME: z.string().min(1).default('exam_view'),
  /** Future engine switch: mongo | postgres (postgres adapter not shipped yet). */
  DB_DRIVER: z.enum(['mongo', 'postgres']).default('mongo'),

  JWT_ACCESS_SECRET: z.string().min(1),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_SECRET: z.string().min(1),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),

  /** Encrypts integration secrets stored in the database (SMTP password, ...). Falls back to a key derived from JWT_REFRESH_SECRET. */
  SETTINGS_ENCRYPTION_KEY: z.string().optional(),

  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),

  EMAIL_PROVIDER: z.enum(['smtp', 'google', 'outlook']).default('smtp'),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.string().transform(Number).default('587'),
  SMTP_SECURE: z.string().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  EMAIL_FROM: z.string().default('noreply@examview.com'),

  WHATSAPP_API_URL: z.string().url().default('https://wa.officall.ceoitbox.com'),
  WHATSAPP_API_KEY: z.string().optional(),

  GOOGLE_MAPS_API_KEY: z.string().optional(),

  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_CALLBACK_URL: z.string().url().optional(),

  MICROSOFT_CLIENT_ID: z.string().optional(),
  MICROSOFT_CLIENT_SECRET: z.string().optional(),
  MICROSOFT_TENANT_ID: z.string().default('common'),
  MICROSOFT_CALLBACK_URL: z.string().url().optional(),

  RATE_LIMIT_WINDOW_MS: z.string().transform(Number).default('900000'),
  RATE_LIMIT_MAX: z.string().transform(Number).default('100'),

  /** Exam Explore table cache: memory (default) or redis. */
  CACHE_DRIVER: z.enum(['memory', 'redis']).default('memory'),
  REDIS_URL: z.string().default('redis://127.0.0.1:6379'),
  /**
   * Optional: storage quota of the MongoDB plan in GB (e.g. Atlas tier). Atlas does not expose
   * free disk through the driver, so System Health uses this to show remaining storage.
   */
  MONGO_STORAGE_LIMIT_GB: z.coerce.number().positive().optional(),
  CACHE_KEY_PREFIX: z.string().default('examview:'),
  CACHE_WARM_ON_BOOT: z
    .string()
    .default('false')
    .transform((v) => ['1', 'true', 'yes'].includes(String(v || '').toLowerCase())),
  /** Ops calendar for Today / Last-7 cache eligibility. */
  CACHE_SCHEDULE_TZ: z.string().default('Asia/Kolkata'),
  CACHE_SOFT_TTL_MS: z.string().transform(Number).default('90000'),
  CACHE_HARD_TTL_MS: z.string().transform(Number).default('600000'),
  CACHE_TTL_JITTER_MS: z.string().transform(Number).default('30000'),
  CACHE_L1_SOFT_TTL_MS: z.string().transform(Number).default('10000'),
  CACHE_MAX_VALUE_BYTES: z.string().transform(Number).default('1500000'),
  CACHE_NEGATIVE_SOFT_TTL_MS: z.string().transform(Number).default('20000'),

  /** Worker processes for `start:cluster`: a number, or "auto" for one per CPU core. */
  CLUSTER_WORKERS: z.string().default('auto'),
  /**
   * Sync jobs + cache warm. Cluster mode runs them on worker 0 only; with several
   * servers, set false on all but one.
   */
  RUN_BACKGROUND_JOBS: z
    .string()
    .default('true')
    .transform((v) => ['1', 'true', 'yes'].includes(String(v || '').toLowerCase())),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Invalid environment variables:', parsed.error.format());
  process.exit(1);
}

export default parsed.data;
