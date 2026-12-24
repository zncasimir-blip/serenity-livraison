import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Camera, LifeBuoy, LogOut, MapPin, Save, ShieldCheck, UserRound } from 'lucide-react';
import { Section, fileToDataUrl, mediaSrc } from './shared';
import { uploadPublicImage } from '../lib/backend';

export default function ProfileEditor({ user, session, db, persist, setToast, logout, messagesPath = '/espace/messages' }) {
  const partner = (db.partners || []).find(p => p.id === user?.partnerId) || (db.partners || []).find(p => p.ownerId === user?.id);
  const [form, setForm] = useState(() => ({
    name: partner?.name || user?.name || user?.businessName || '', phone: partner?.phone || user?.phone || '',
    email: user?.email || '', address: partner?.address || user?.address || '', city: partner?.city || user?.city || '',
    description: partner?.description || user?.description || '', avatar: user?.avatar || partner?.image || '',
    language: user?.preferences?.language || 'fr', notifPush: user?.preferences?.notifPush !== false,
    notifSms: Boolean(user?.preferences?.notifSms), addressHome: user?.addressHome || user?.address || '', addressWork: user?.addressWork || ''
  }));
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const onAvatar = async e => {
    const f = e.target.files?.[0]; if (!f) return;
    try { setSaving(true); const dataUrl = await fileToDataUrl(f); const path = await uploadPublicImage(dataUrl, 'livraison/profils'); set('avatar', path); }
    catch (err) { setToast('Photo non envoyée : ' + (err?.message || 'réessayez.')); }
    setSaving(false); e.target.value = '';
  };
  const save = () => {
    if (!form.name.trim()) { setToast('Le nom est requis.'); return; }
    const prefs = { ...(user?.preferences || {}), language: form.language, notifPush: form.notifPush, notifSms: form.notifSms };
    const patchUser = { name: form.name.trim(), businessName: form.name.trim(), phone: form.phone.trim(), address: form.address.trim(), city: form.city.trim(), description: form.description.trim(), avatar: form.avatar, preferences: prefs, addressHome: form.addressHome, addressWork: form.addressWork };
    const users = (db.users || []).map(u => u.id === user.id ? { ...u, ...patchUser } : u);
    const partners = (db.partners || []).map(p => (p.id === user.partnerId || p.ownerId === user.id) ? { ...p, name: form.name.trim(), phone: form.phone.trim(), address: form.address.trim(), city: form.city.trim(), description: form.description.trim(), image: form.avatar || p.image } : p);
    persist({ ...db, users, partners });
    setToast('Profil enregistré.');
  };
  const askPush = async () => {
    if (!('Notification' in window)) { setToast('Notifications non supportées sur cet appareil.'); return; }
    const p = await Notification.requestPermission();
    setToast(p === 'granted' ? 'Notifications autorisées.' : 'Notifications refusées.');
  };
  return <>
    <Section title="Mon profil" icon={<UserRound size={18} />}>
      <div className="sp-row" style={{ alignItems: 'center', marginBottom: 12 }}>
        <div className="sp-avatar" style={{ width: 64, height: 64, flexBasis: 64, borderRadius: 18 }}>
          {form.avatar ? <img src={mediaSrc(form.avatar)} alt="Photo de profil" /> : <UserRound size={28} />}
        </div>
        <label className="btn-outline tiny" style={{ cursor: 'pointer' }}>
          <Camera size={14} /> Changer la photo<input type="file" accept="image/*" hidden onChange={onAvatar} />
        </label>
        <span className="sp-chip info">{form.email || session?.email || '—'}</span>
        <span className="sp-chip good"><ShieldCheck size={12} /> Compte {user?.status === 'approved' ? 'validé' : user?.status === 'pending' ? 'en attente' : user?.status || 'actif'}</span>
      </div>
      <div className="sp-form">
        <div className="sp-form-2">
          <label>{partner ? 'Nom de l’établissement / agence' : 'Nom complet'}<input value={form.name} onChange={e => set('name', e.target.value)} /></label>
          <label>Téléphone<input value={form.phone} onChange={e => set('phone', e.target.value)} placeholder="+226 …" /></label>
        </div>
        <div className="sp-form-2">
          <label>E-mail<input value={form.email} disabled /></label>
          <label>Ville<input value={form.city} onChange={e => set('city', e.target.value)} /></label>
        </div>
        <label>Adresse principale<input value={form.address} onChange={e => set('address', e.target.value)} /></label>
        {partner && <label>Description de l’établissement<textarea value={form.description} onChange={e => set('description', e.target.value)} /></label>}
        {!partner && <div className="sp-form-2">
          <label>Adresse habituelle (domicile)<input value={form.addressHome} onChange={e => set('addressHome', e.target.value)} /></label>
          <label>Adresse (travail / autre)<input value={form.addressWork} onChange={e => set('addressWork', e.target.value)} /></label>
        </div>}
        <div className="sp-form-2">
          <label>Langue de l’application<select value={form.language} onChange={e => set('language', e.target.value)}><option value="fr">Français</option><option value="en">English</option></select></label>
          <label>Notifications sur l’appareil<button type="button" className="btn-outline tiny" style={{ justifySelf: 'start' }} onClick={askPush}><Bell size={14} /> Activer les alertes</button></label>
        </div>
        <div className="sp-row">
          <label className="sp-row" style={{ gap: 6, fontSize: 11, fontWeight: 700 }}><input type="checkbox" style={{ width: 'auto' }} checked={form.notifPush} onChange={e => set('notifPush', e.target.checked)} /> Notifications dans l’application</label>
          <label className="sp-row" style={{ gap: 6, fontSize: 11, fontWeight: 700 }}><input type="checkbox" style={{ width: 'auto' }} checked={form.notifSms} onChange={e => set('notifSms', e.target.checked)} /> Notifications par SMS</label>
        </div>
        <div className="sp-actions">
          <button type="button" className="btn-primary" disabled={saving} onClick={save}><Save size={15} /> Enregistrer</button>
          <button type="button" className="btn-outline" onClick={logout}><LogOut size={15} /> Se déconnecter</button>
        </div>
      </div>
    </Section>
    <Section title="Assistance Sérénité" icon={<LifeBuoy size={18} />}>
      <div className="sp-list">
        <div className="sp-item"><b style={{ fontSize: 12 }}>Un problème avec une commande ou un QR code ?</b><small>Écrivez à l’assistance depuis la messagerie ou déposez une réclamation. L’équipe Sérénité vous répond et peut intervenir exceptionnellement sur un code bloqué.</small><div className="sp-actions"><Link className="btn-outline tiny" to={messagesPath}><Bell size={14} /> Contacter l’assistance</Link><Link className="btn-outline tiny" to="/espace/reclamations"><LifeBuoy size={14} /> Réclamations</Link></div></div>
        <div className="sp-item"><b style={{ fontSize: 12 }}>Codes QR : mode d’emploi</b><small>Présentez votre code au livreur / à l’équipe affectée. Un code expiré ou déjà utilisé est refusé par le serveur. Demandez sa régénération ou contactez l’assistance.</small></div>
      </div>
    </Section>
  </>;
}
