import { describe, it, expect, beforeEach, vi } from 'vitest';

// Mock localStorage & sessionStorage for Node vitest environment
function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    get length() { return store.size; },
    key(index: number) { return Array.from(store.keys())[index] ?? null; },
    getItem(k: string) { return store.has(k) ? store.get(k)! : null; },
    setItem(k: string, v: string) { store.set(k, String(v)); },
    removeItem(k: string) { store.delete(k); },
    clear() { store.clear(); }
  };
}

describe('Auth & Guest Mode Isolation', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    vi.stubGlobal('sessionStorage', createMemoryStorage());
  });

  it('creates clean empty and guest profiles without registered user data', async () => {
    const { createEmptyProfile, createGuestProfile } = await import('../src/supabase');
    const empty = createEmptyProfile();
    const guest = createGuestProfile();

    expect(empty.isLoggedIn).toBe(false);
    expect(empty.isGuest).toBe(false);
    expect(empty.name).toBe('');
    expect(empty.email).toBe('');
    expect(empty.farmerId).toBe('');

    expect(guest.isLoggedIn).toBe(false);
    expect(guest.isGuest).toBe(true);
    expect(guest.farmerId).toBe('guest_session');
    expect(guest.name).toBe('');
    expect(guest.email).toBe('');
  });

  it('clears user & guest caches on logout without removing app-wide settings', async () => {
    const { AUTH_STORAGE_KEY, GUEST_SESSION_KEY, clearUserClientCaches } = await import('../src/supabase');

    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ farmerId: 'u1', name: 'Ramesh', isLoggedIn: true }));
    localStorage.setItem('sb-test-auth-token', '{"token":"secret"}');
    localStorage.setItem('holamaatu_theme', 'dark');
    localStorage.setItem('weather_forecast_dharwad_v1', '{"tempC":29}');
    sessionStorage.setItem(GUEST_SESSION_KEY, JSON.stringify({ farmerId: 'guest_session', isGuest: true }));

    clearUserClientCaches();

    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem('sb-test-auth-token')).toBeNull();
    expect(sessionStorage.getItem(GUEST_SESSION_KEY)).toBeNull();
    expect(localStorage.getItem('holamaatu_theme')).toBe('dark');
    expect(localStorage.getItem('weather_forecast_dharwad_v1')).toBe('{"tempC":29}');
  });

  it('refuses to persist guest profiles to registered farmer sync', async () => {
    const { createGuestProfile, syncFarmerProfile } = await import('../src/supabase');
    const guest = createGuestProfile();
    guest.name = 'Temp Guest';

    const res = await syncFarmerProfile(guest);
    expect(res.success).toBe(false);
  });
});
