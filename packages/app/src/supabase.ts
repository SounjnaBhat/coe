import { createClient } from '@supabase/supabase-js';
import type { UserProfileData } from './components/LoginPage';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : (null as any);

const LOCAL_ACCOUNTS_KEY = 'holamaatu_accounts_v1';

interface LocalAccountRecord {
  email: string;
  passwordHash: string;
  profile: UserProfileData;
}

async function hashPassword(password: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const encoded = new TextEncoder().encode(`holamaatu:${password}`);
      const digest = await crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {}
  // Fallback deterministic hash for non-secure contexts
  let hash = 0;
  const str = `holamaatu:${password}`;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i);
    hash |= 0;
  }
  return `fb_${hash}`;
}

function getLocalAccounts(): Record<string, LocalAccountRecord> {
  try {
    const raw = localStorage.getItem(LOCAL_ACCOUNTS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveLocalAccount(email: string, passwordHash: string, profile: UserProfileData) {
  try {
    const accounts = getLocalAccounts();
    accounts[email.toLowerCase()] = { email: email.toLowerCase(), passwordHash, profile };
    localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {}
}

/**
 * Save or update farmer profile in Supabase (handles both migrated and legacy column sets).
 */
export async function syncFarmerProfile(profile: UserProfileData): Promise<{ success: boolean; error?: string }> {
  if (profile.email) {
    try {
      const accounts = getLocalAccounts();
      const key = profile.email.toLowerCase();
      if (accounts[key]) {
        accounts[key].profile = profile;
        localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts));
      }
    } catch {}
  }

  if (!isSupabaseConfigured || !supabase || !profile.farmerId) {
    return { success: false, error: 'Supabase credentials not configured' };
  }

  const basePayload = {
    id: profile.farmerId,
    name: profile.name || 'Farmer',
    phone: profile.phone || null,
    location: profile.location || 'Dharwad',
    stage: profile.stage || 'Sowing',
    soil: profile.soil || 'Black Soil',
    updated_at: new Date().toISOString()
  };

  try {
    const { error } = await supabase
      .from('farmers')
      .upsert(
        {
          ...basePayload,
          email: profile.email || null,
          sowing_date: profile.sowingDate || null,
        },
        { onConflict: 'id' }
      );

    if (!error) return { success: true };

    // Fallback if database hasn't run ALTER TABLE for email/sowing_date yet
    if (error.message?.includes('column') || error.code === 'PGRST204') {
      const { error: fallbackErr } = await supabase
        .from('farmers')
        .upsert(basePayload, { onConflict: 'id' });
      if (!fallbackErr) return { success: true };
      return { success: false, error: fallbackErr.message };
    }

    return { success: false, error: error.message };
  } catch (err: any) {
    console.warn('Supabase connection error:', err);
    return { success: false, error: err?.message || 'Network error' };
  }
}

/**
 * Fetch a farmer's profile by ID, email, or phone number
 */
export async function fetchFarmerProfile(identifier: string): Promise<UserProfileData | null> {
  if (!isSupabaseConfigured || !supabase || !identifier) return null;

  try {
    const { data, error } = await supabase
      .from('farmers')
      .select('*')
      .or(`id.eq.${identifier},phone.eq.${identifier}`)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error || !data) return null;

    return {
      farmerId: data.id,
      name: data.name,
      email: data.email || '',
      phone: data.phone || '',
      location: data.location || 'Dharwad',
      stage: data.stage || 'Sowing',
      soil: data.soil || 'Black Soil',
      sowingDate: data.sowing_date || '',
      isLoggedIn: true,
    };
  } catch (err) {
    console.warn('Failed to fetch farmer profile from Supabase:', err);
    return null;
  }
}

export interface AuthResult {
  success: boolean;
  profile?: UserProfileData;
  error?: string;
}

/**
 * Create a new account with Name, Email, Password, and Farm Details (sowingDate optional).
 * Uses Supabase Auth when online and caches credentials locally for offline APK sign-in.
 */
export async function signUpWithEmailPassword(params: {
  name: string;
  email: string;
  password: string;
  phone?: string;
  location: string;
  soil: string;
  stage: string;
  sowingDate?: string;
}): Promise<AuthResult> {
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanName = params.name.trim() || 'Farmer';
  const passwordHash = await hashPassword(params.password);
  const existingLocal = getLocalAccounts()[cleanEmail];

  let farmerId = `f_${cleanEmail.replace(/[^a-z0-9]/g, '_')}`;

  if (isSupabaseConfigured && supabase && (typeof navigator === 'undefined' || navigator.onLine)) {
    try {
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password: params.password,
        options: {
          data: {
            name: cleanName,
            phone: params.phone || '',
            location: params.location,
            soil: params.soil,
            stage: params.stage,
            sowingDate: params.sowingDate || '',
          }
        }
      });

      if (error) {
        return { success: false, error: error.message };
      }

      if (data?.user?.id) {
        farmerId = data.user.id;
      }
    } catch (err: any) {
      // If network drops mid-signup, fall through to offline account creation
      console.warn('Supabase auth signup offline fallback:', err);
    }
  } else if (existingLocal) {
    return { success: false, error: 'An account with this email already exists on this device. Please log in.' };
  }

  const profile: UserProfileData = {
    farmerId,
    name: cleanName,
    email: cleanEmail,
    phone: params.phone?.trim() || '',
    location: params.location || 'Dharwad',
    stage: params.stage || 'Sowing',
    soil: params.soil || 'Black Soil',
    sowingDate: params.sowingDate || '',
    isLoggedIn: true,
  };

  saveLocalAccount(cleanEmail, passwordHash, profile);
  await syncFarmerProfile(profile);

  return { success: true, profile };
}

/**
 * Sign in strictly with Email & Password.
 * Checks Supabase Auth when online, with offline local credential verification fallback.
 */
export async function signInWithEmailPassword(email: string, password: string): Promise<AuthResult> {
  const cleanEmail = email.trim().toLowerCase();
  const passwordHash = await hashPassword(password);
  const localRecord = getLocalAccounts()[cleanEmail];

  if (isSupabaseConfigured && supabase && (typeof navigator === 'undefined' || navigator.onLine)) {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (!error && data?.user) {
        const meta = data.user.user_metadata || {};
        const dbProfile = await fetchFarmerProfile(data.user.id);
        const profile: UserProfileData = {
          farmerId: data.user.id,
          name: dbProfile?.name || meta.name || localRecord?.profile.name || cleanEmail.split('@')[0],
          email: cleanEmail,
          phone: dbProfile?.phone || meta.phone || localRecord?.profile.phone || '',
          location: dbProfile?.location || meta.location || localRecord?.profile.location || 'Dharwad',
          stage: dbProfile?.stage || meta.stage || localRecord?.profile.stage || 'Sowing',
          soil: dbProfile?.soil || meta.soil || localRecord?.profile.soil || 'Black Soil',
          sowingDate: dbProfile?.sowingDate || meta.sowingDate || localRecord?.profile.sowingDate || '',
          isLoggedIn: true,
        };
        saveLocalAccount(cleanEmail, passwordHash, profile);
        return { success: true, profile };
      }

      // If Supabase says email not confirmed yet, allow verified local device record if it matches
      if (error?.message?.toLowerCase().includes('email not confirmed') && localRecord && localRecord.passwordHash === passwordHash) {
        return { success: true, profile: { ...localRecord.profile, isLoggedIn: true } };
      }

      // If created offline earlier on this device, allow verified local login
      if (localRecord && localRecord.passwordHash === passwordHash) {
        return { success: true, profile: { ...localRecord.profile, isLoggedIn: true } };
      }

      return { success: false, error: error?.message || 'Invalid email or password' };
    } catch (err) {
      console.warn('Supabase auth login failed, trying offline credentials:', err);
    }
  }

  if (localRecord && localRecord.passwordHash === passwordHash) {
    return { success: true, profile: { ...localRecord.profile, isLoggedIn: true } };
  }

  return { success: false, error: 'Invalid email or password (or account not cached for offline use).' };
}

export async function signOutSupabase(): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  try {
    await supabase.auth.signOut();
  } catch {}
}

/**
 * Log a chat message to Supabase
 */
export async function logChatMessage(
  farmerId: string,
  sender: 'user' | 'bot',
  message: string,
  advisory?: any
): Promise<void> {
  if (!isSupabaseConfigured || !supabase || !farmerId) return;

  try {
    await supabase.from('chat_logs').insert({
      farmer_id: farmerId,
      sender,
      message,
      advisory: advisory || null,
    });
  } catch (err) {
    // Non-blocking catch to ensure app continues working offline
    console.warn('Supabase chat logging skipped:', err);
  }
}
