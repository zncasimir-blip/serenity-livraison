import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle, Bell, Bike, Camera, Check, CheckCircle2, Clock3, Copy, FileText, Heart, History,
  Home, Image as ImageIcon, LifeBuoy, LogOut, MapPin, MessageCircle, Mic, Package, Phone, Plus,
  QrCode, RefreshCw, ScanLine, Send, Settings, ShoppingBag, Star, Store, Trash2, Truck, Upload,
  UserRound, Wallet, X
} from 'lucide-react';
import { uploadPublicImage, mediaPublicUrl } from '../lib/backend';
import { qrIssue, qrValidate, qrList, qrEvents, qrRemaining, qrStatusLabel, qrStepLabel, notifyUsers, subscribeQr } from '../lib/qr';

export const money = v => `${Number(v || 0).toLocaleString('fr-FR')} FCFA`;
export const nowIso = () => new Date().toISOString();
export const uid = () => crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
export const dt = v => v ? new Date(v).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
export const PLACEHOLDER = '/assets/products/product-placeholder.jpg';
export const ROLE_LABEL = { client: 'Client', courier: 'Livreur', restaurant: 'Restaurant', merchant: 'Commerçant', pharmacy: 'Pharmacie', gas_seller: 'Vendeur de gaz', tricycle_driver: 'Chauffeur tricycle', other: 'Partenaire', admin: 'Administration' };
const OS_LABEL = { new: 'Nouvelle', accepted: 'Acceptée', preparing: 'En préparation', ready: 'Prête', assigned: 'Livreur attribué', picked: 'Récupérée', delivering: 'En cours de livraison', delivered: 'Livrée', cancelled: 'Annulée', postponed: 'Reportée' };
export const osLabel = s => OS_LABEL[s] || s || '—';
export const isPartnerRole = r => ['restaurant', 'merchant', 'pharmacy', 'other', 'gas_seller'].includes(r);
export const kindLabel = k => ({ meal: 'Repas', product: 'Produits', parcel: 'Colis', gas: 'Gaz', tricycle: 'Tricycle' }[k] || 'Commande');
export const orderTotal = o => Number(o.subtotal || 0) + Number(o.deliveryFee || 0);
export const orderTitle = o => o.kind === 'parcel' || o.kind === 'tricycle' ? (o.parcelDescription || 'Colis') : (o.items || []).map(i => `${i.qty} × ${i.name}`).join(' · ');
export const mediaSrc = v => { if (!v) return ''; const s = String(v); return /^(data:|https?:|blob:)/i.test(s) ? s : mediaPublicUrl(s); };
export const parseGps = value => {
  if (!value) return null;
  const nums = String(value).match(/-?\d+(?:\.\d+)?/g);
  return nums && nums.length >= 2 ? { lat: Number(nums[0]), lng: Number(nums[1]) } : null;
};
export const haversine = (a, b) => {
  if (!a || !b) return null;
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return Math.round(6371 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x)) * 10) / 10;
};
export const mapUrl = v => { const c = parseGps(v); return c ? `https://www.google.com/maps/search/?api=1&query=${c.lat},${c.lng}` : ''; };
export const badgeClass = s => ['delivered', 'ready', 'approved', 'used'].includes(s) ? 'good' : ['cancelled', 'rejected', 'suspended', 'expired'].includes(s) ? 'bad' : ['pending', 'preparing', 'new', 'active', 'assigned'].includes(s) ? 'warn' : 'info';
export const stepOf = o => ['picked', 'delivering'].includes(o.status) ? 'drop' : 'pickup';
export const qrStatusFor = qr => !qr ? '—' : (qr.status === 'active' && qr.expires_at && new Date(qr.expires_at).getTime() < Date.now() ? 'expired' : qr.status || (qr.used ? 'used' : 'active'));

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = v => UUID_RE.test(String(v || ''));
// Résout l'identifiant Supabase Auth (auth.uid()) à partir d'un utilisateur local.
export const sbUidOf = (db, localId) => {
  if (!localId) return null;
  const list = db?.users || [];
  const u = list.find(x => x.id === localId) || list.find(x => x.supabaseUserId === localId);
  if (u?.supabaseUserId && isUuid(u.supabaseUserId)) return u.supabaseUserId;
  if (u && isUuid(u.id)) return u.id;
  if (!u && isUuid(localId)) return localId;
  return null;
};
export const authUids = (db, ids = []) => [...new Set(ids.map(id => sbUidOf(db, id)).filter(Boolean))];

export function orderQrPayload(o, extraUsers = [], db = null) {
  const partner = o.partnerName || o.pickupName || '';
  const uids = [o.customerId, o.partnerOwnerId, o.courierId, ...extraUsers].filter(Boolean);
  return {
    order_id: o.id, kind: o.kind, partner_name: partner,
    items: (o.items || []).map(i => ({ name: i.name, qty: i.qty, price: i.price })),
    quantities: (o.items || []).map(i => `${i.qty} × ${i.name}`).join(', '),
    instructions: o.parcelDescription || o.instructions || o.description || '',
    pickup_address: o.pickupAddress || '', delivery_address: o.address || '',
    recipient: o.recipient || '', recipient_phone: o.phone || '',
    partner_phone: o.pickupPhone || o.partnerPhone || '',
    empty_bottles: o.emptyBottles || 0, gas_brand: o.gasBrand || '', gas_weight: o.gasWeight || '',
    target_url: '/espace/qr', notify_uids: [...new Set(uids)].map(id => ({ uid: id }))
  };
}

export async function issueOrderQr({ o, step, db, persist, extraUsers = [] }) {
  const metadata = orderQrPayload(o, extraUsers);
  const notify = [o.customerId, o.partnerOwnerId, o.courierId, ...extraUsers].filter(Boolean);
  const scanners = authUids(db, [o.courierId]);
  const notifyAuth = authUids(db, notify);
  if (metadata.notify_uids) metadata.notify_uids = notifyAuth.map(uid => ({ uid }));
  const res = await qrIssue({
    entityType: 'delivery', entityId: o.id, step, expiresMinutes: step === 'pickup' ? 720 : 1440,
    label: `${qrStepLabel(step)} ${o.id}`, scannerIds: scanners,
    allowedRoles: ['courier', 'tricycle_driver'], metadata, notifyUsers: notifyAuth
  });
  if (res?.ok) {
    const qrMeta = { ...(o.qrMeta || {}), courierId: o.courierId || null, [step]: { id: res.id, code: res.code, expires_at: res.expires_at, status: 'active', metadata: res.metadata }, [`${step}Code`]: res.code };
    const next = { ...db, orders: db.orders.map(x => x.id === o.id ? { ...x, [step === 'pickup' ? 'pickupQr' : 'dropQr']: res.code, qrMeta } : x) };
    persist(next);
  }
  return res;
}

export function useQrRows(entityType = 'delivery', entityId = null) {
  const [rows, setRows] = useState([]);
  useEffect(() => {
    let active = true;
    const load = () => qrList({ entityType, entityId, limit: 500 }).then(r => { if (active) setRows(r); }).catch(() => {});
    load();
    const off = subscribeQr(entityId, () => load());
    const timer = setInterval(load, 45000);
    return () => { active = false; off(); clearInterval(timer); };
  }, [entityType, entityId]);
  return rows;
}

export function QrDisplay({ qr, title, subtitle, note, onRegenerate, regenerating = false, compact = false }) {
  const [, setTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setTick(v => v + 1), 30000); return () => clearInterval(t); }, []);
  if (!qr?.code) return <div className="sp-alert info">{note || 'QR code en attente de génération.'}</div>;
  const status = qrStatusFor(qr);
  const expired = status !== 'active';
  const remaining = qr.expires_at ? qrRemaining(qr.expires_at) : '';
  const copy = async () => { try { await navigator.clipboard.writeText(qr.code); } catch {} };
  return <div className={`sp-qr ${status === 'used' ? 'used' : ''} ${expired ? 'expired' : ''}`}>
    <div className="sp-qr-box">
      {expired ? <div style={{ width: compact ? 110 : 140, height: compact ? 110 : 140, display: 'grid', placeItems: 'center', color: '#a0aab8', textAlign: 'center', fontSize: 11, fontWeight: 700 }}><QrCode size={34} /><span>{qrStatusLabel(status)}</span></div>
        : <QRCodeSVG value={qr.code} size={compact ? 116 : 140} level="M" includeMargin={false} />}
    </div>
    <div className="sp-qr-info">
      <div className="sp-between">
        <div><b style={{ fontSize: 13, color: '#16233b' }}>{title || qr.label || qrStepLabel(qr.step)}</b>{subtitle && <div><small style={{ fontSize: 10, color: '#7b8798' }}>{subtitle}</small></div>}</div>
        <span className={`sp-chip ${status === 'active' ? 'good' : status === 'used' ? 'info' : 'bad'}`}>{qrStatusLabel(status)}</span>
      </div>
      <code>{qr.code}</code>
      <div className="sp-row">
        {!expired && remaining && <span className="sp-chip warn"><Clock3 size={12} /> {remaining}</span>}
        {qr.used_at && <span className="sp-chip info">Validé le {dt(qr.used_at)}{qr.used_by_name ? ` par ${qr.used_by_name}` : ''}</span>}
        {!expired && <button type="button" className="btn-outline tiny" onClick={copy}><Copy size={13} /> Copier</button>}
        {onRegenerate && !expired && <button type="button" className="btn-outline tiny" disabled={regenerating} onClick={onRegenerate}><RefreshCw size={13} /> {regenerating ? 'Génération…' : 'Régénérer'}</button>}
      </div>
      {note && <p className="sp-hint">{note}</p>}
    </div>
  </div>;
}

export function QrScannerBox({ onSubmit, busy = false, label = 'Scanner le QR code', hint = 'Placez le QR code devant la caméra ou saisissez le code SRN-…' }) {
  const videoRef = useRef(null);
  const handledRef = useRef(false);
  const [error, setError] = useState('');
  const [manual, setManual] = useState('');
  const [cameraReady, setCameraReady] = useState(false);
  useEffect(() => {
    let stream, frame, stopped = false;
    const start = async () => {
      try {
        if (!('BarcodeDetector' in window)) { setError('Détection caméra non disponible sur cet appareil : saisissez le code manuellement.'); return; }
        const detector = new BarcodeDetector({ formats: ['qr_code'] });
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play(); setCameraReady(true); }
        const scan = async () => {
          if (stopped || handledRef.current) return;
          try {
            if (videoRef.current?.readyState >= 2) {
              const codes = await detector.detect(videoRef.current);
              if (codes.length && codes[0].rawValue) {
                handledRef.current = true;
                const value = String(codes[0].rawValue).trim();
                setManual(value);
                await onSubmit(value);
                setTimeout(() => { handledRef.current = false; }, 1800);
              }
            }
          } catch {}
          frame = requestAnimationFrame(scan);
        };
        scan();
      } catch { setError('Caméra inaccessible. Autorisez l’accès ou saisissez le code manuellement.'); }
    };
    start();
    return () => { stopped = true; if (frame) cancelAnimationFrame(frame); stream?.getTracks?.().forEach(t => t.stop()); };
  }, [onSubmit]);
  const submit = async code => {
    const value = String(code || manual || '').trim().toUpperCase();
    if (!value) { setError('Saisissez ou scannez un code QR.'); return; }
    setError('');
    handledRef.current = true;
    try { await onSubmit(value); } finally { setTimeout(() => { handledRef.current = false; }, 1500); }
  };
  return <div className="sp-scan-box">
    <b style={{ fontSize: 12, color: '#16233b', display: 'flex', alignItems: 'center', gap: 6 }}><ScanLine size={16} /> {label}</b>
    <video ref={videoRef} className="sp-scan-video" muted playsInline style={{ display: cameraReady ? 'block' : 'none' }} />
    <p className="sp-hint">{hint}</p>
    {error && <div className="sp-alert warn">{error}</div>}
    <div className="sp-scan-input">
      <input value={manual} onChange={e => setManual(e.target.value)} placeholder="SRN-XXXXXXXX" autoCapitalize="characters" onKeyDown={e => { if (e.key === 'Enter') submit(); }} />
      <button type="button" className="btn-primary tiny" disabled={busy} onClick={() => submit()}><Check size={14} /> {busy ? 'Validation…' : 'Valider'}</button>
    </div>
  </div>;
}

export function Section({ title, icon, action, children }) {
  return <section className="sp-card">
    {(title || action) && <div className="sp-section-title"><h3>{icon}{title}</h3>{action}</div>}
    {children}
  </section>;
}

export function Empty({ text, children }) {
  return <div className="sp-empty">{text}{children ? <div style={{ marginTop: 10 }}>{children}</div> : null}</div>;
}

export function OrderMini({ o, db, actions }) {
  const courier = (db.users || []).find(u => u.id === o.courierId);
  return <article className="sp-item">
    <div className="sp-item-top">
      <b>{o.id} · {kindLabel(o.kind)}</b>
      <span className={`sp-chip ${badgeClass(o.status)}`}>{osLabel(o.status)}</span>
    </div>
    <small>{orderTitle(o)}</small>
    <div className="sp-kv">
      <div><span>Établissement / départ</span><b>{o.partnerName || o.pickupName || '—'}</b></div>
      <div><span>Destination</span><b>{o.address || '—'}</b></div>
      <div><span>Montant</span><b>{money(orderTotal(o))}</b></div>
      <div><span>Livreur</span><b>{courier?.name || o.courierName || 'Non affecté'}</b></div>
    </div>
    {actions && <div className="sp-actions">{actions}</div>}
  </article>;
}

export function getContacts({ role, user, session, orders, db }) {
  const map = new Map();
  const add = (id, name, kind, orderId) => {
    if (!id) return;
    const key = String(id);
    const prev = map.get(key);
    if (prev) { if (orderId && !prev.orders.includes(orderId)) prev.orders.push(orderId); return; }
    map.set(key, { id: key, name: name || 'Contact Sérénité', kind, orders: orderId ? [orderId] : [] });
  };
  (orders || []).forEach(o => {
    if (role === 'client') {
      const owner = (db.partners || []).find(p => p.id === o.partnerId)?.ownerId;
      if (owner) add(owner, o.partnerName || 'Établissement', 'partenaire', o.id);
      const c = (db.users || []).find(u => u.id === o.courierId);
      if (c) add(c.id, c.name || 'Livreur', 'livreur', o.id);
    } else if (role === 'courier' || role === 'tricycle_driver') {
      const c = (db.users || []).find(u => u.id === o.customerId);
      if (c) add(c.id, c.name || 'Client', 'client', o.id);
      const owner = (db.partners || []).find(p => p.id === o.partnerId)?.ownerId;
      if (owner) add(owner, o.partnerName || 'Établissement', 'partenaire', o.id);
    } else {
      const c = (db.users || []).find(u => u.id === o.customerId);
      if (c) add(c.id, c.name || 'Client', 'client', o.id);
      const cr = (db.users || []).find(u => u.id === o.courierId);
      if (cr) add(cr.id, cr.name || 'Livreur', 'livreur', o.id);
    }
  });
  add('admin', 'Assistance Sérénité', 'administration');
  return [...map.values()];
}

export function MessageCenter({ role, user, session, db, orders, persist, setToast }) {
  const contacts = useMemo(() => getContacts({ role, user, session, orders, db }), [role, user?.id, session?.id, orders, db.users, db.partners]);
  const [activeId, setActiveId] = useState(() => contacts[0]?.id || 'admin');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const messages = (db.messages || []).filter(m => !m.recipients?.length || m.recipients.includes(session.id));
  const me = session.id;
  const sbUid = session.supabaseUserId || null;
  const contact = contacts.find(c => c.id === activeId) || contacts[contacts.length - 1];
  const thread = messages.filter(m => contact && ((m.fromId === me || m.fromId === sbUid) && (m.toId === contact.id || m.toId === contact.slug) || (m.toId === me || m.toId === sbUid) && (m.fromId === contact.id || m.fromId === contact.slug)));
  const threads = contacts.map(c => {
    const list = messages.filter(m => ((m.fromId === me || m.fromId === sbUid) && (m.toId === c.id || m.toId === c.slug)) || ((m.toId === me || m.toId === sbUid) && (m.fromId === c.id || m.fromId === c.slug)));
    const last = list[list.length - 1];
    const unread = list.filter(m => m.fromId !== me && m.fromId !== sbUid && !m.readAt).length;
    return { ...c, last, unread };
  });
  useEffect(() => {
    if (!contact) return;
    const unreadIds = thread.filter(m => m.fromId !== me && m.fromId !== sbUid && !m.readAt).map(m => m.id);
    if (unreadIds.length) persist({ ...db, messages: db.messages.map(m => unreadIds.includes(m.id) ? { ...m, readAt: nowIso() } : m) });
  }, [activeId]);
  const push = async payload => {
    if (!contact) return;
    const msg = { id: uid(), orderId: contact.orders?.[0] || null, fromId: me, fromName: user?.name || user?.businessName || user?.email || 'Moi', fromRole: role, toId: contact.id, toName: contact.name, recipientKey: contact.id === 'admin' ? 'admin' : undefined, ...payload, createdAt: nowIso(), readAt: null };
    persist({ ...db, messages: [...(db.messages || []), msg] });
    setText('');
    const targetUid = sbUidOf(db, contact.id);
    if (sbUid && targetUid) {
      try { await notifyUsers({ users: [targetUid], title: `Nouveau message — ${ROLE_LABEL[role] || role}`, body: payload.text || (payload.image ? 'Photo envoyée' : payload.voice ? 'Message vocal' : 'Nouveau message'), targetUrl: '/espace/messages' }); } catch {}
    }
  };
  const sendText = async () => { const v = text.trim(); if (!v) return; await push({ text: v }); };
  const onFile = async (e, kind) => {
    const f = e.target.files?.[0]; if (!f) return;
    if (f.size > (kind === 'voice' ? 3 * 1024 * 1024 : 8 * 1024 * 1024)) { setToast('Fichier trop lourd.'); return; }
    setBusy(true);
    try {
      const dataUrl = await new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(f); });
      if (kind === 'image') { const path = await uploadPublicImage(dataUrl, 'livraison/messages'); await push({ image: path }); }
      else await push({ voice: dataUrl, voiceName: f.name });
    } catch (err) { setToast('Envoi impossible : ' + (err?.message || 'réessayez.')); }
    setBusy(false); e.target.value = '';
  };
  const sendLocation = () => {
    if (!navigator.geolocation) { setToast('Géolocalisation indisponible.'); return; }
    navigator.geolocation.getCurrentPosition(pos => { const point = `${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`; push({ text: `Position partagée : ${point} — ${mapUrl(point)}`, location: point }); }, () => setToast('Position indisponible.'), { enableHighAccuracy: true, timeout: 10000 });
  };
  return <Section title="Ma messagerie" icon={<MessageCircle size={18} />}>
    <div className="sp-msgs">
      <div className="sp-thread-list">
        {threads.map(t => <button key={t.id} type="button" className={t.id === contact?.id ? 'on' : ''} onClick={() => setActiveId(t.id)}>
          <div className="sp-avatar" style={{ width: 34, height: 34, flexBasis: 34, fontSize: 12 }}>{(t.name || '?').slice(0, 1).toUpperCase()}</div>
          <div style={{ minWidth: 0, flex: 1 }}><b>{t.name}{t.unread > 0 && <span className="sp-chip brand" style={{ marginLeft: 5 }}>{t.unread}</span>}</b><small>{t.kind}{t.last ? ` · ${t.last.text || (t.last.image ? 'Photo' : t.last.voice ? 'Vocal' : '')}` : ''}</small></div>
        </button>)}
      </div>
      <div className="sp-thread">
        {contact ? <>
          <div className="sp-between" style={{ paddingBottom: 8, borderBottom: '1px solid #eef1f6' }}>
            <div><b style={{ fontSize: 13 }}>{contact.name}</b><div><small style={{ fontSize: 10, color: '#7b8798' }}>{contact.kind}{contact.orders?.length ? ` · ${contact.orders.join(', ')}` : ''}</small></div></div>
            <span className="sp-chip info"><MessageCircle size={12} /> Conversation sécurisée</span>
          </div>
          <div className="sp-bubbles">
            {!thread.length && <Empty text="Aucun message pour le moment. Écrivez le premier message." />}
            {thread.map(m => { const mine = m.fromId === me || m.fromId === sbUid; return <div key={m.id} className={`sp-bubble ${mine ? 'me' : ''}`}>
              {m.text && <span>{m.text}</span>}
              {m.image && <img src={mediaSrc(m.image)} alt="Pièce jointe" onError={e => { e.currentTarget.style.display = 'none'; }} />}
              {m.voice && <audio controls src={m.voice} />}
              <small>{mine ? 'Vous' : m.fromName} · {dt(m.createdAt)}{m.readAt ? ' · Lu' : ''}</small>
            </div>; })}
          </div>
          <div className="sp-compose">
            <input type="text" value={text} onChange={e => setText(e.target.value)} placeholder="Écrire un message…" onKeyDown={e => { if (e.key === 'Enter') sendText(); }} />
            <button type="button" className="btn-primary tiny" disabled={busy} onClick={sendText}><Send size={14} /> Envoyer</button>
            <label className="btn-outline tiny" style={{ cursor: 'pointer' }} title="Envoyer une photo"><ImageIcon size={14} /><input type="file" accept="image/*" hidden onChange={e => onFile(e, 'image')} /></label>
            <label className="btn-outline tiny" style={{ cursor: 'pointer' }} title="Envoyer un vocal"><Mic size={14} /><input type="file" accept="audio/*" hidden onChange={e => onFile(e, 'voice')} /></label>
            <button type="button" className="btn-outline tiny" onClick={sendLocation}><MapPin size={14} /> Position</button>
          </div>
        </> : <Empty text="Aucun contact disponible pour le moment." />}
      </div>
    </div>
    <p className="sp-hint">Pour toute urgence liée à une commande, contactez l’assistance Sérénité ou utilisez « Réclamations ».</p>
  </Section>;
}

export function NotificationList({ userNotifs = [], db, session, onMarkRead, onDelete, persist }) {
  const locals = (db.notifications || []).filter(n => !n.recipients?.length || n.recipients.includes(session.id));
  const all = [
    ...(userNotifs || []).map(n => ({ id: n.id, source: 'server', title: n.title || 'Sérénité Livraison', body: n.body || '', at: n.created_at, read: Boolean(n.read_at) })),
    ...locals.map(n => ({ id: n.id, source: 'local', title: n.message || 'Information', body: '', at: n.createdAt, read: Boolean(n.read) }))
  ].sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0));
  return <Section title="Mes notifications" icon={<Bell size={18} />} action={<span className="sp-chip brand">{all.filter(n => !n.read).length} non lue(s)</span>}>
    {!all.length && <Empty text="Vous n’avez aucune notification." />}
    <div className="sp-list">
      {all.map(n => <div key={n.source + n.id} className="sp-item" style={{ background: n.read ? '#fff' : '#f6f9ff' }}>
        <div className="sp-item-top">
          <b>{n.title}{!n.read && <span className="sp-chip brand" style={{ marginLeft: 6 }}>Nouveau</span>}</b>
          <small>{dt(n.at)}</small>
        </div>
        {n.body && <small style={{ fontSize: 11, color: '#4a596e', lineHeight: 1.55 }}>{n.body}</small>}
        <div className="sp-actions">
          {!n.read && <button type="button" className="btn-outline tiny" onClick={() => { if (n.source === 'server') onMarkRead?.(n.id); else persist({ ...db, notifications: db.notifications.map(x => x.id === n.id ? { ...x, read: true } : x) }); }}><Check size={13} /> Marquer comme lue</button>}
          <button type="button" className="btn-outline tiny" onClick={() => { if (n.source === 'server') onDelete?.(n.id); else persist({ ...db, notifications: db.notifications.filter(x => x.id !== n.id) }); }}><Trash2 size={13} /> Supprimer</button>
        </div>
      </div>)}
    </div>
  </Section>;
}

export async function fileToDataUrl(file) {
  return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(file); });
}

export { QRCodeSVG };
export { qrRemaining, qrStatusLabel, qrStepLabel } from '../lib/qr';
