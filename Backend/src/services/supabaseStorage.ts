import { createClient, SupabaseClient } from '@supabase/supabase-js';

export interface SignedUploadUrlResult {
  signedUrl: string;
  token: string;
  path: string;
}

export interface StorageObjectMetadata {
  exists: boolean;
  name: string;
  size: number | null;
  contentType: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

let cachedClient: SupabaseClient | null = null;

function requireEnv(name: string): string {
  const value = (process.env[name] || '').trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

/**
 * Returns true if Supabase Storage credentials and bucket are configured
 * (non-empty and not placeholder template values).
 */
export function isStorageConfigured(): boolean {
  const url = (process.env.SUPABASE_URL || '').trim();
  const key = (process.env.SUPABASE_SECRET_KEY || '').trim();
  const bucket = (process.env.SUPABASE_BUCKET || '').trim();
  if (!url || !key || !bucket) return false;
  if (url.includes('your-project-ref') || key.includes('your-supabase-secret-key')) {
    return false;
  }
  return true;
}

/**
 * Returns the configured private Supabase Storage bucket name.
 */
export function getStorageBucket(): string {
  return requireEnv('SUPABASE_BUCKET');
}

/**
 * Lazily initializes and caches a server-side Supabase client.
 * Session persistence and token refresh are disabled for stateless API usage.
 */
function getSupabaseClient(): SupabaseClient {
  if (cachedClient) {
    return cachedClient;
  }

  const supabaseUrl = requireEnv('SUPABASE_URL');
  const supabaseSecretKey = requireEnv('SUPABASE_SECRET_KEY');

  cachedClient = createClient(supabaseUrl, supabaseSecretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return cachedClient;
}

function normalizeObjectPath(objectPath: string): string {
  const clean = String(objectPath || '').trim().replace(/^\/+/, '');
  if (!clean || clean.includes('..')) {
    throw new Error('Invalid storage object path.');
  }
  return clean;
}

/**
 * Creates a single-use signed upload URL for a direct client upload to Supabase Storage.
 */
export async function createSignedUploadUrl(
  objectPath: string
): Promise<SignedUploadUrlResult> {
  const cleanPath = normalizeObjectPath(objectPath);
  const bucket = getStorageBucket();
  const supabase = getSupabaseClient();

  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUploadUrl(cleanPath);

  if (error || !data?.signedUrl || !data?.token) {
    throw new Error(
      `Supabase createSignedUploadUrl failed: ${error?.message || 'Empty response'}`
    );
  }

  return {
    signedUrl: data.signedUrl,
    token: data.token,
    path: data.path || cleanPath,
  };
}

/**
 * Creates a time-limited signed URL for previewing (inline) or downloading an object.
 */
export async function createSignedReadUrl(
  objectPath: string,
  options: { expiresInSeconds?: number; downloadFileName?: string } = {}
): Promise<string> {
  const cleanPath = normalizeObjectPath(objectPath);
  const bucket = getStorageBucket();
  const supabase = getSupabaseClient();
  const expiresIn = options.expiresInSeconds ?? 60;

  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(
      cleanPath,
      expiresIn,
      options.downloadFileName ? { download: options.downloadFileName } : undefined
    );

  if (error || !data?.signedUrl) {
    throw new Error(
      `Supabase createSignedReadUrl failed: ${error?.message || 'Empty response'}`
    );
  }

  return data.signedUrl;
}

/**
 * Checks whether an object exists in Supabase Storage and retrieves its size and metadata.
 */
export async function getObjectMetadata(
  objectPath: string
): Promise<StorageObjectMetadata> {
  const cleanPath = normalizeObjectPath(objectPath);
  const bucket = getStorageBucket();
  const supabase = getSupabaseClient();

  const { data, error } = await supabase.storage
    .from(bucket)
    .info(cleanPath);

  if (error) {
    const statusCode = (error as { statusCode?: string | number }).statusCode;
    const msg = (error.message || '').toLowerCase();
    if (statusCode === 404 || statusCode === '404' || msg.includes('not found')) {
      return {
        exists: false,
        name: cleanPath,
        size: null,
        contentType: null,
        createdAt: null,
        updatedAt: null,
      };
    }
    throw new Error(`Supabase getObjectMetadata failed: ${error.message}`);
  }

  if (!data) {
    return {
      exists: false,
      name: cleanPath,
      size: null,
      contentType: null,
      createdAt: null,
      updatedAt: null,
    };
  }

  return {
    exists: true,
    name: data.name || cleanPath,
    size: typeof data.size === 'number' ? data.size : null,
    contentType: data.contentType || null,
    createdAt: data.createdAt || null,
    updatedAt: data.updatedAt || null,
  };
}

/**
 * Deletes an object from Supabase Storage.
 */
export async function deleteStorageObject(objectPath: string): Promise<void> {
  const cleanPath = normalizeObjectPath(objectPath);
  const bucket = getStorageBucket();
  const supabase = getSupabaseClient();

  const { error } = await supabase.storage.from(bucket).remove([cleanPath]);

  if (error) {
    throw new Error(`Supabase deleteStorageObject failed: ${error.message}`);
  }
}
