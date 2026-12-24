import { supabase, hasSupabase } from '../supabase';

// Socle QR Sérénité : toutes les validations sont effectuées côté serveur (RPC SECURITY DEFINER).
// Le QR ne contient qu'un jeton opaque SRN-… sans aucune donnée personnelle.
const rpc = async (name, params = {}) => {
  if (!hasSupabase || !supabase) return { ok: false, error: 'backend_indisponible', message: 'Service QR indisponible. Réessayez après connexion.' };
  try {
    const { data, error } = await supabase.rpc(name, params);
    if (error) return { ok: false, error: error.code || 'rpc_error', message: error.message || 'Erreur serveur.' };
    return data || { ok: false, error: 'reponse_vide', message: 'Réponse serveur vide.' };
  } catch (e) {
    return { ok: false, error: 'reseau', message: e?.message || 'Connexion impossible.' };
  }
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuids = list => (Array.isArray(list) ? list : []).map(v => String(v || '').trim()).filter(v => UUID_RE.test(v));

export const qrIssue = ({ entityType, entityId, step, expiresMinutes = 60, label = '', scannerIds = [], allowedRoles = [], metadata = {}, notifyUsers = [] }) =>
  rpc('serenity_qr_issue', {
    p_entity_type: entityType, p_entity_id: String(entityId), p_step: step,
    p_expires_minutes: expiresMinutes, p_label: label || null,
    p_scanner_ids: uuids(scannerIds), p_allowed_roles: allowedRoles,
    p_metadata: metadata || {}, p_notify_users: uuids(notifyUsers)
  });

export const qrFind = code => rpc('serenity_qr_find', { p_code: String(code || '').trim() });

export const qrValidate = ({ code, entityType, entityId, step, note = '' }) =>
  rpc('serenity_qr_validate', {
    p_code: String(code || '').trim(), p_entity_type: entityType || null,
    p_entity_id: entityId != null ? String(entityId) : null, p_step: step || null, p_note: note || null
  });

export const qrSetScanners = ({ code, scannerIds = [], allowedRoles = null }) =>
  rpc('serenity_qr_set_scanners', { p_code: code, p_scanner_ids: uuids(scannerIds), p_allowed_roles: allowedRoles });

export const qrList = async ({ entityType = null, entityId = null, limit = 200 } = {}) => {
  if (!hasSupabase || !supabase) return [];
  try {
    const { data, error } = await supabase.rpc('serenity_qr_list', { p_entity_type: entityType, p_entity_id: entityId ? String(entityId) : null, p_limit: limit });
    if (error || !Array.isArray(data)) return [];
    return data;
  } catch { return []; }
};

export const qrEvents = async ({ entityType = null, entityId = null, limit = 300 } = {}) => {
  if (!hasSupabase || !supabase) return [];
  try {
    const { data, error } = await supabase.rpc('serenity_qr_events', { p_entity_type: entityType, p_entity_id: entityId ? String(entityId) : null, p_limit: limit });
    if (error || !Array.isArray(data)) return [];
    return data;
  } catch { return []; }
};

export const qrAdminAction = ({ code, action, note }) => rpc('serenity_qr_admin_action', { p_code: code, p_action: action, p_note: note || '' });

export const notifyUsers = async ({ users = [], title, body = '', targetUrl = '' }) => {
  const ids = uuids(users);
  if (!hasSupabase || !supabase || !ids.length) return 0;
  try {
    const { data, error } = await supabase.rpc('serenity_notify_event', { p_users: ids, p_title: title, p_body: body || null, p_target_url: targetUrl || null });
    return error ? 0 : Number(data || 0);
  } catch { return 0; }
};

export const subscribeQr = (entityId, handler) => {
  if (!hasSupabase || !supabase) return () => {};
  try {
    const channel = supabase.channel('serenity-qr-' + String(entityId || 'all').slice(0, 40)).on(
      'postgres_changes', { event: '*', schema: 'public', table: 'qr_codes' },
      payload => { const row = payload.new || payload.old; if (!row || !entityId || String(row.entity_id) === String(entityId)) handler(row, payload); }
    ).subscribe();
    return () => { try { supabase.removeChannel(channel); } catch {} };
  } catch { return () => {}; }
};

export const qrStatusLabel = s => ({ active: 'Actif', used: 'Utilisé', expired: 'Expiré', cancelled: 'Annulé' }[s] || s || '—');
export const qrStepLabel = s => ({ pickup: 'Récupération', drop: 'Remise', handover: 'Remise', return: 'Retour', start: 'Début', end: 'Fin', arrival: 'Arrivée', departure: 'Départ' }[s] || s || '—');
export const qrRemaining = iso => {
  if (!iso) return '';
  const ms = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return 'Expiré';
  const m = Math.floor(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
  if (d > 0) return `Valide ${d} j ${h % 24} h`;
  if (h > 0) return `Valide ${h} h ${m % 60} min`;
  return `Valide ${Math.max(1, m)} min`;
};
