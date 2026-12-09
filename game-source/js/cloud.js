import { supabase } from './supabaseClient.js';

const LEGACY_PROFILE_KEY = 'tankBattleProfile_v3';
const LEGACY_ACCOUNTS_KEY = 'saTankBattleAccounts_v1';
const LEGACY_SESSION_KEY = 'saTankBattleActiveAccount_v1';

function safeParse(value) {
  try { return JSON.parse(value || 'null'); } catch (_) { return null; }
}

function readLegacyGameState(playerName) {
  const candidates = [];
  const oldSession = safeParse(sessionStorage.getItem(LEGACY_SESSION_KEY));
  if (oldSession?.username) candidates.push(String(oldSession.username).toLowerCase());

  const oldAccounts = safeParse(localStorage.getItem(LEGACY_ACCOUNTS_KEY));
  if (Array.isArray(oldAccounts)) {
    const wanted = String(playerName || '').trim().toLowerCase();
    const match = oldAccounts.find((account) =>
      String(account.displayName || '').trim().toLowerCase() === wanted ||
      String(account.username || '').trim().toLowerCase() === wanted
    );
    if (match?.username) candidates.push(String(match.username).toLowerCase());
    if (oldAccounts.length === 1 && oldAccounts[0]?.username) {
      candidates.push(String(oldAccounts[0].username).toLowerCase());
    }
  }

  for (const username of [...new Set(candidates)]) {
    const key = LEGACY_PROFILE_KEY + '_account_' + encodeURIComponent(username);
    const saved = safeParse(localStorage.getItem(key));
    if (saved && typeof saved === 'object' && ('nations' in saved || 'sl' in saved || 'xp' in saved)) return saved;
  }

  const original = safeParse(localStorage.getItem(LEGACY_PROFILE_KEY));
  if (original && typeof original === 'object' && ('nations' in original || 'sl' in original || 'xp' in original)) return original;
  return null;
}

// Kept for migration from the original one-profile-per-login table and old local saves.
export async function getOrCreatePlayerProfile(user, requestedName = '') {
  const { data: existing, error: readError } = await supabase
    .from('player_profiles')
    .select('user_id, player_name, game_state')
    .eq('user_id', user.id)
    .maybeSingle();
  if (readError) throw readError;
  if (existing) return existing;

  const importedState = readLegacyGameState(requestedName);
  const playerName = String(importedState?.name || requestedName || user.user_metadata?.player_name || 'Commander').trim().slice(0, 24) || 'Commander';
  const gameState = importedState || {};
  const { data: created, error: createError } = await supabase
    .from('player_profiles')
    .upsert({
      user_id: user.id,
      player_name: playerName,
      game_state: gameState,
      updated_at: new Date().toISOString()
    }, { onConflict: 'user_id' })
    .select('user_id, player_name, game_state')
    .single();
  if (createError) throw createError;
  return created;
}

// Each login can own several independent game profiles. RLS restricts every row to its owner.
export async function getOrCreatePlayerGameProfiles(user, requestedName = '') {
  const columns = 'id, user_id, player_name, game_state, created_at, updated_at';
  const { data: existing, error: readError } = await supabase
    .from('player_game_profiles')
    .select(columns)
    .eq('user_id', user.id)
    .order('created_at', { ascending: true });
  if (readError) throw readError;
  if (existing?.length) return existing;

  // Copy the original saved profile into the new table. The original row is not deleted.
  const legacy = await getOrCreatePlayerProfile(user, requestedName);
  const { data: created, error: createError } = await supabase
    .from('player_game_profiles')
    .insert({
      user_id: user.id,
      player_name: legacy.player_name || requestedName || 'Commander',
      game_state: legacy.game_state || {}
    })
    .select(columns)
    .single();

  if (createError) {
    // Another tab may have made the first profile at the same time. Re-read before failing.
    const { data: retry, error: retryError } = await supabase
      .from('player_game_profiles')
      .select(columns)
      .eq('user_id', user.id)
      .order('created_at', { ascending: true });
    if (retryError) throw retryError;
    if (retry?.length) return retry;
    throw createError;
  }
  return [created];
}

export async function createPlayerGameProfile(user, requestedName) {
  const playerName = String(requestedName || '').trim().slice(0, 24);
  if (!/^[a-zA-Z0-9 _-]{3,24}$/.test(playerName)) {
    throw new Error('Player names must be 3–24 characters and use letters, numbers, spaces, _ or -.');
  }

  const { data: existing, error: readError } = await supabase
    .from('player_game_profiles')
    .select('id, player_name')
    .eq('user_id', user.id);
  if (readError) throw readError;
  if ((existing || []).length >= 10) throw new Error('This login already has the maximum of 10 player profiles.');
  if ((existing || []).some((profile) => profile.player_name.trim().toLowerCase() === playerName.toLowerCase())) {
    throw new Error('That player name is already used on this login. Choose a different name.');
  }

  const { data: created, error: createError } = await supabase
    .from('player_game_profiles')
    .insert({ user_id: user.id, player_name: playerName, game_state: {} })
    .select('id, user_id, player_name, game_state, created_at, updated_at')
    .single();
  if (createError) throw createError;
  return created;
}

let activeUserId = null;
let activeProfileId = null;
let pendingSave = null;
let saveTimer = null;
let flushPromise = null;

export function setCloudProfileUserId(userId, profileId = null) {
  activeUserId = userId || null;
  activeProfileId = profileId || null;
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { void flushCloudProfileSave(); }, 700);
}

export function queueCloudProfileSave(playerName, gameState) {
  if (!activeUserId || !activeProfileId) return;
  pendingSave = {
    id: activeProfileId,
    user_id: activeUserId,
    player_name: String(playerName || 'Commander').slice(0, 24),
    game_state: JSON.parse(JSON.stringify(gameState || {})),
    updated_at: new Date().toISOString()
  };
  scheduleSave();
}

export async function flushCloudProfileSave() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (!activeUserId || !activeProfileId) return true;

  // Drain all queued snapshots. A newer save may arrive while an older request
  // is running, so an older success must not confirm a newer reward save.
  while (true) {
    if (flushPromise) {
      const savedInFlight = await flushPromise;
      if (!savedInFlight) return false;
      if (!pendingSave) return true;
      continue;
    }
    if (!pendingSave) return true;

    const snapshot = pendingSave;
    pendingSave = null;
    flushPromise = (async () => {
      const { error } = await supabase
        .from('player_game_profiles')
        .upsert(snapshot, { onConflict: 'id' });
      if (error) {
        console.error('Cloud save failed; the local save is still available:', error);
        return false;
      }
      return true;
    })();

    let saved = false;
    try {
      saved = await flushPromise;
    } finally {
      flushPromise = null;
    }
    if (!saved) {
      if (!pendingSave) pendingSave = snapshot;
      scheduleSave();
      return false;
    }
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    if (pendingSave) scheduleSave();
  });
}
