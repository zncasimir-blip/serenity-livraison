import { supabase, hasSupabase } from './supabase'

// Couche de synchronisation conditionnelle : inactive sans client Supabase
// authentifié. Le stockage local reste la source de vérité par défaut.
const STATE_TABLE = 'serenity_shared_state';
const CONNECTIONS_TABLE = 'app_connections';
const auth = { ready: false, userId: null };
const hydrated = new Set();
const recentWrites = new Map();

let authPromise = hasSupabase
  ? supabase.auth.getSession().then(({ data }) => {
      auth.ready = Boolean(data?.session?.user);
      auth.userId = data?.session?.user?.id || null;
      return auth.ready;
    }).catch(() => false)
  : Promise.resolve(false);

if (hasSupabase) {
  supabase.auth.onAuthStateChange((_event, session) => {
    auth.ready = Boolean(session?.user);
    auth.userId = session?.user?.id || null;
  });
}

export const isBackendConfigured = hasSupabase;

async function activeSession() {
  await authPromise;
  if (auth.ready && auth.userId) return true;
  if (!hasSupabase) return false;
  try {
    const { data } = await supabase.auth.getSession();
    auth.ready = Boolean(data?.session?.user);
    auth.userId = data?.session?.user?.id || null;
  } catch {
    return false;
  }
  return auth.ready && Boolean(auth.userId);
}

export async function loadSharedState(app, key, fallback) {
  if (!(await activeSession())) return fallback;
  const { data, error } = await supabase
    .from(STATE_TABLE)
    .select('data')
    .eq('app', app)
    .eq('key', key)
    .maybeSingle();
  if (error || !data || data.data === null || data.data === undefined) return fallback;
  return data.data;
}

export async function saveSharedState(app, key, value) {
  if (!(await activeSession())) return false;
  const id = `${app}:${key}`;
  const serialized = JSON.stringify(value);
  if (recentWrites.get(id) === serialized) return true;
  recentWrites.set(id, serialized);
  const { error } = await supabase.from(STATE_TABLE).upsert({
    app,
    key,
    data: value,
    updated_at: new Date().toISOString(),
    updated_by: auth.userId
  }, { onConflict: 'app,key' });
  return !error;
}

export function subscribeSharedState(app, key, handler) {
  if (!hasSupabase) return () => {};
  const channel = supabase
    .channel(`serenity-state-${app}-${key}`)
    .on('postgres_changes', {
      event: '*', schema: 'public', table: STATE_TABLE, filter: `app=eq.${app}`
    }, payload => {
      if (payload.new?.key !== key) return;
      const value = payload.new.data;
      if (recentWrites.get(`${app}:${key}`) === JSON.stringify(value)) return;
      handler(value);
    })
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}

export function markHydrated(key) { hydrated.add(key); }

export function persistShared(app, key, value) {
  if (!hydrated.has(key)) return;
  saveSharedState(app, key, value);
}

export async function hydrateShared(app, entries) {
  await Promise.all(entries.map(async ([key, fallback, setter]) => {
    try {
      const value = await loadSharedState(app, key, fallback);
      if (typeof setter === 'function' && value !== null && value !== undefined) setter(value);
    } catch { /* conserve la valeur locale */ }
    markHydrated(key);
  }));
}

export async function loadAppConnections() {
  if (!hasSupabase) return {};
  const { data, error } = await supabase.from(CONNECTIONS_TABLE).select('app, install_url');
  if (error || !data) return {};
  return data.reduce((acc, row) => {
    if (row.install_url) acc[row.app] = row.install_url;
    return acc;
  }, {});
}

export async function saveAppConnections(connections) {
  if (!hasSupabase || !(await activeSession())) return false;
  const rows = Object.entries(connections || {})
    .filter(([app]) => ['livraison', 'location', 'nettoyage'].includes(app))
    .map(([app, install_url]) => ({ app, install_url: String(install_url || ''), updated_at: new Date().toISOString() }));
  if (!rows.length) return false;
  const { error } = await supabase.from(CONNECTIONS_TABLE).upsert(rows, { onConflict: 'app' });
  return !error;
}


// Diffusions de l'administration centrale (notifications/publicités ciblées).
const BROADCAST_KEY = app => `serenity_seen_broadcasts_${app}`;

function broadcastApplies(row, app, audience) {
  if (!row || row.active === false) return false;
  if (row.app && row.app !== 'global' && row.app !== app) return false;
  const profile = String(audience || '').toLowerCase();
  if (row.audience === 'all' || !row.audience) return true;
  if (row.audience === 'customers') return ['customer', 'client'].includes(profile);
  if (row.audience === 'partners') return ['partner', 'restaurant', 'merchant', 'pharmacy', 'other', 'gas_seller'].includes(profile);
  if (row.audience === 'drivers') return ['driver', 'courier', 'taxi', 'chauffeur', 'tricycle_driver'].includes(profile);
  if (row.audience === 'providers') return ['provider', 'prestataire'].includes(profile);
  return false;
}
function seenBroadcastIds(app) {
  try { return new Set(JSON.parse(localStorage.getItem(BROADCAST_KEY(app)) || '[]')); } catch { return new Set(); }
}
function markBroadcastSeen(app, id) {
  try {
    const ids = [...seenBroadcastIds(app)].slice(-200);
    if (id && !ids.includes(id)) ids.push(id);
    localStorage.setItem(BROADCAST_KEY(app), JSON.stringify(ids.slice(-200)));
  } catch {}
}

export async function fetchActiveBroadcasts(app, audience) {
  if (!hasSupabase) return [];
  try {
    const { data, error } = await supabase
      .from('admin_broadcasts')
      .select('*')
      .eq('active', true)
      .in('app', [app, 'global'])
      .order('created_at', { ascending: false })
      .limit(20);
    if (error || !Array.isArray(data)) return [];
    return data.filter(row => broadcastApplies(row, app, audience));
  } catch { return []; }
}

export async function fetchUnseenBroadcasts(app, audience) {
  const rows = await fetchActiveBroadcasts(app, audience);
  const seen = seenBroadcastIds(app);
  const fresh = rows.filter(r => !seen.has(r.id));
  fresh.forEach(r => markBroadcastSeen(app, r.id));
  return fresh;
}

export function subscribeBroadcasts(app, audience, handler) {
  if (!hasSupabase) return () => {};
  let active = true;
  const channel = supabase.channel('serenity-broadcast-' + app + '-' + Math.random().toString(36).slice(2))
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'admin_broadcasts' }, payload => {
      if (!active) return;
      const row = payload.new;
      if (!broadcastApplies(row, app, audience)) return;
      markBroadcastSeen(app, row.id);
      handler(row);
    })
    .subscribe();
  return () => { active = false; supabase.removeChannel(channel); };
}

// Envoie pièces et images privées vers Serenity Storage (jamais de base64 en base).
export async function uploadPrivateFiles(files, prefix = 'documents') {
  const list = (files || []).filter(Boolean);
  if (!list.length) return [];
  if (typeof supabase === 'undefined' || !supabase) throw new Error('Stockage Supabase non configuré');
  const asBlob = item => {
    if (typeof item !== 'string') return item;
    const match = /^data:([^;]+);base64,(.*)$/s.exec(item);
    if (!match) return null;
    try {
      const binary = atob(match[2]);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      return new Blob([bytes], { type: match[1] });
    } catch { return null; }
  };
  const out = [];
  for (let i = 0; i < list.length; i += 1) {
    const file = asBlob(list[i]);
    if (!file) throw new Error('Pièce invalide, veuillez la re-sélectionner.');
    const ext = (file.name?.split('.').pop() || 'jpg').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'jpg';
    const path = `${prefix}/${Date.now()}-${i}.${ext}`;
    const { error } = await supabase.storage.from('serenity-documents').upload(path, file, { contentType: file.type || 'image/jpeg', upsert: true });
    if (error) throw error;
    out.push(path);
  }
  return out;
}

// Diffusions affichables dans l'application (rattrapage hors-ligne / au redémarrage).
const BROADCAST_FEED_KEY = app => `serenity_broadcast_feed_${app}`;

export function loadStoredBroadcasts(app) {
  try {
    const rows = JSON.parse(localStorage.getItem(BROADCAST_FEED_KEY(app)) || '[]');
    return Array.isArray(rows) ? rows : [];
  } catch { return []; }
}

export function storeBroadcast(app, row) {
  if (!row) return [];
  try {
    const prev = loadStoredBroadcasts(app).filter(x => x?.id !== row.id);
    const next = [row, ...prev].slice(0, 40);
    localStorage.setItem(BROADCAST_FEED_KEY(app), JSON.stringify(next));
    return next;
  } catch { return []; }
}

export function resolveBroadcastImage(path) {
  if (!path) return '';
  const value = String(path);
  if (/^https?:\/\//i.test(value) || /^data:/i.test(value) || value.startsWith('/')) return value;
  if (!hasSupabase) return '';
  const { data } = supabase.storage.from('serenity-media').getPublicUrl(value.replace(/^\/+/, ''));
  return data?.publicUrl || '';
}

// Image publique (annonces) : compression automatique < 450 Ko vers serenity-media.
export async function uploadPublicImage(value, prefix = 'livraison/announcements') {
  const raw = String(value || '');
  if (!raw) throw new Error('Image requise');
  if (/^https?:\/\//i.test(raw)) return raw;
  const match = /^data:([^;]+);base64,(.*)$/s.exec(raw);
  if (!match) throw new Error('Image invalide');
  let blob;
  try {
    const binary = atob(match[2]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    blob = new Blob([bytes], { type: match[1] });
  } catch { throw new Error('Image invalide'); }
  if (blob.size > 450 * 1024) {
    blob = await new Promise((resolve) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        canvas.toBlob(b => resolve(b || blob), 'image/jpeg', 0.78);
      };
      img.onerror = () => { URL.revokeObjectURL(url); resolve(blob); };
      img.src = url;
    });
  }
  if (!supabase) throw new Error('Stockage Supabase non configuré');
  const path = `${prefix}/${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`;
  const { error } = await supabase.storage.from('serenity-media').upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: true });
  if (error) throw error;
  return path;
}

export function mediaPublicUrl(path) {
  if (!path) return '';
  const value = String(path);
  if (/^https?:\/\//i.test(value) || /^data:/i.test(value)) return value;
  if (!supabase) return '';
  return supabase.storage.from('serenity-media').getPublicUrl(value.replace(/^\/+/, '')).data?.publicUrl || '';
}

export async function removeMediaPaths(paths) {
  if (!supabase) return;
  const list = (paths || []).filter(Boolean).map(p => String(p).trim()).filter(p => !/^data:/i.test(p) && !/^https?:\/\//i.test(p));
  if (list.length) await supabase.storage.from('serenity-media').remove(list);
}

// Notifications ciblées utilisateur (approbations, messages admin) — table public.notifications.
export async function fetchUserNotifications(userId) {
  if (!hasSupabase || !userId) return [];
  try {
    const { data, error } = await supabase
      .from('notifications')
      .select('id, title, body, target_url, read_at, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error || !Array.isArray(data)) return [];
    return data;
  } catch { return []; }
}

export function subscribeUserNotifications(userId, handler) {
  if (!hasSupabase || !userId) return () => {};
  let active = true;
  const channel = supabase.channel('serenity-user-notifs-' + userId + '-' + Math.random().toString(36).slice(2))
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, payload => {
      if (!active) return;
      const row = payload?.new;
      if (row && row.user_id === userId) handler(row);
    })
    .subscribe();
  return () => { active = false; supabase.removeChannel(channel); };
}

export async function markUserNotificationRead(id) {
  if (!hasSupabase || !id) return false;
  try {
    const { error } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id);
    return !error;
  } catch { return false; }
}

export async function deleteUserNotification(id) {
  if (!hasSupabase || !id) return false;
  try {
    const { error } = await supabase.from('notifications').delete().eq('id', id);
    return !error;
  } catch { return false; }
}

export function normalizeUserNotification(row, app = '') {
  return {
    ...row,
    kind: 'notification',
    targeted: true,
    app,
    image_path: null,
    target_url: row.target_url || '/notifications',
  };
}

export function userNotificationSeen(app, id) {
  try {
    const prev = JSON.parse(localStorage.getItem(`serenity_seen_user_notifs_${app}`) || '[]');
    return Array.isArray(prev) && prev.includes(id);
  } catch { return false; }
}

export function markUserNotificationsSeen(app, ids) {
  try {
    const key = `serenity_seen_user_notifs_${app}`;
    const prev = JSON.parse(localStorage.getItem(key) || '[]');
    const next = [...new Set([...(Array.isArray(prev) ? prev : []), ...ids])].slice(-200);
    localStorage.setItem(key, JSON.stringify(next));
  } catch {}
}
