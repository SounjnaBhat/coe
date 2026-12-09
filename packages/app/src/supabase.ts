import { createClient } from '@supabase/supabase-js';
import type { UserProfileData } from './components/LoginPage';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : (null as any);

export const AUTH_STORAGE_KEY = 'holamaatu_user';
export const GUEST_SESSION_KEY = 'holamaatu_guest_session';
const LOCAL_ACCOUNTS_KEY = 'holamaatu_accounts_v1';

interface LocalAccountRecord {
  email: string;
  passwordHash: string;
  profile: UserProfileData;
}

export function createEmptyProfile(): UserProfileData {
  return {
    farmerId: '',
    name: '',
    email: '',
    phone: '',
    location: 'Dharwad',
    stage: 'Sowing',
    soil: 'Black Soil',
    sowingDate: '',
    isLoggedIn: false,
    isGuest: false,
  };
}

export function createGuestProfile(): UserProfileData {
  return {
    farmerId: 'guest_session',
    name: '',
    email: '',
    phone: '',
    location: 'Dharwad',
    stage: 'Sowing',
    soil: 'Black Soil',
    sowingDate: '',
    isLoggedIn: false,
    isGuest: true,
  };
}

/**
 * Clears all user-specific and guest-specific client storage while preserving
 * app-wide settings (theme, language) and public Dharwad weather cache.
 */
export function clearUserClientCaches(): void {
  try {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    sessionStorage.removeItem(GUEST_SESSION_KEY);
    // Clear any legacy or Supabase session tokens if present
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && (k.startsWith('sb-') || k.startsWith('holamaatu_user'))) {
        localStorage.removeItem(k);
      }
    }
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i);
      if (k && (k.startsWith('sb-') || k.startsWith('holamaatu_'))) {
        sessionStorage.removeItem(k);
      }
    }
  } catch {}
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
 * Save or update an authenticated farmer profile in Supabase.
 * Never persists Guest Mode profiles to registered user records.
 */
export async function syncFarmerProfile(profile: UserProfileData): Promise<{ success: boolean; error?: string }> {
  if (profile.isGuest || !profile.isLoggedIn || !profile.farmerId || profile.farmerId.startsWith('guest_')) {
    return { success: false, error: 'Guest profiles are temporary and not synced to registered accounts.' };
  }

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

  if (!isSupabaseConfigured || !supabase) {
    return { success: false, error: 'Supabase credentials not configured' };
  }

  try {
    const { data: userRes } = await supabase.auth.getUser();
    const authUser = userRes?.user;
    if (authUser && authUser.id !== profile.farmerId) {
      return { success: false, error: 'Unauthorized profile update rejected.' };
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
 * Strictly fetch ONLY the currently authenticated user's profile using auth.getUser().
 * Never accepts arbitrary phone/user IDs from unauthenticated callers.
 */
export async function fetchAuthenticatedFarmerProfile(expectedUserId?: string): Promise<UserProfileData | null> {
  if (!isSupabaseConfigured || !supabase) return null;

  try {
    const { data: userRes, error: authErr } = await supabase.auth.getUser();
    const authUser = userRes?.user;
    if (authErr || !authUser) return null;
    if (expectedUserId && authUser.id !== expectedUserId) return null;

    const { data, error } = await supabase
      .from('farmers')
      .select('*')
      .eq('id', authUser.id)
      .maybeSingle();

    if (error || !data) {
      const meta = authUser.user_metadata || {};
      return {
        farmerId: authUser.id,
        name: meta.name || '',
        email: authUser.email || '',
        phone: meta.phone || '',
        location: meta.location || 'Dharwad',
        stage: meta.stage || 'Sowing',
        soil: meta.soil || 'Black Soil',
        sowingDate: meta.sowingDate || '',
        isLoggedIn: true,
        isGuest: false,
      };
    }

    return {
      farmerId: data.id,
      name: data.name || '',
      email: data.email || authUser.email || '',
      phone: data.phone || '',
      location: data.location || 'Dharwad',
      stage: data.stage || 'Sowing',
      soil: data.soil || 'Black Soil',
      sowingDate: data.sowing_date || '',
      isLoggedIn: true,
      isGuest: false,
    };
  } catch (err) {
    console.warn('Failed to fetch authenticated farmer profile:', err);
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
      // Ensure any prior user session is terminated before registering a new account
      await supabase.auth.signOut().catch(() => {});

      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password: params.password,
        options: {
          data: {
            name: cleanName,
            phone: params.phone?.trim() || '',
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
    isGuest: false,
  };

  saveLocalAccount(cleanEmail, passwordHash, profile);
  await syncFarmerProfile(profile);

  return { success: true, profile };
}

/**
 * Sign in strictly with Email & Password.
 * Terminates any previous session first and fetches only the newly authenticated user's profile.
 */
export async function signInWithEmailPassword(email: string, password: string): Promise<AuthResult> {
  const cleanEmail = email.trim().toLowerCase();
  const passwordHash = await hashPassword(password);
  const localRecord = getLocalAccounts()[cleanEmail];

  if (isSupabaseConfigured && supabase && (typeof navigator === 'undefined' || navigator.onLine)) {
    try {
      await supabase.auth.signOut().catch(() => {});

      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (!error && data?.user) {
        const meta = data.user.user_metadata || {};
        const dbProfile = await fetchAuthenticatedFarmerProfile(data.user.id);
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
          isGuest: false,
        };
        saveLocalAccount(cleanEmail, passwordHash, profile);
        return { success: true, profile };
      }

      if (error?.message?.toLowerCase().includes('email not confirmed') && localRecord && localRecord.passwordHash === passwordHash) {
        return { success: true, profile: { ...localRecord.profile, isLoggedIn: true, isGuest: false } };
      }

      if (localRecord && localRecord.passwordHash === passwordHash) {
        return { success: true, profile: { ...localRecord.profile, isLoggedIn: true, isGuest: false } };
      }

      return { success: false, error: error?.message || 'Invalid email or password' };
    } catch (err) {
      console.warn('Supabase auth login failed, trying offline credentials:', err);
    }
  }

  if (localRecord && localRecord.passwordHash === passwordHash) {
    return { success: true, profile: { ...localRecord.profile, isLoggedIn: true, isGuest: false } };
  }

  return { success: false, error: 'Invalid email or password (or account not cached for offline use).' };
}

export async function signOutSupabase(): Promise<void> {
  clearUserClientCaches();
  if (!isSupabaseConfigured || !supabase) return;
  try {
    await supabase.auth.signOut();
  } catch {}
}

/**
 * Log an authenticated farmer's chat message to Supabase (skips guests).
 */
export async function logChatMessage(
  farmerId: string,
  sender: 'user' | 'bot',
  message: string,
  advisory?: any
): Promise<void> {
  if (!isSupabaseConfigured || !supabase || !farmerId || farmerId.startsWith('guest_')) return;

  try {
    await supabase.from('chat_logs').insert({
      farmer_id: farmerId,
      sender,
      message,
      advisory: advisory || null,
    });
  } catch (err) {
    console.warn('Supabase chat logging skipped:', err);
  }
}
