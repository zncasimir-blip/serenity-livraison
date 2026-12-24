import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Clock3, History, MessageCircle, Package, QrCode, RefreshCw, ShoppingBag, Store, Truck } from 'lucide-react';
import {
  Section, Empty, QrDisplay, MessageCenter, money, dt, osLabel, kindLabel, orderTitle, badgeClass,
  qrStatusFor, qrStatusLabel, qrStepLabel, issueOrderQr, useQrRows
} from './shared';
import ProfileEditor from './profile';

export function PartnerSpace(props) {
  switch (props.page) {
    case 'partner-qr': return <PartnerQrPage {...props} />;
    case 'partner-confirmations': return <PartnerConfirmations {...props} />;
    case 'partner-stock': return <PartnerStock {...props} />;
    case 'partner-messages': return <><div className="sp-hero"><div><small>MESSAGERIE PARTENAIRE</small><h2>Ma messagerie</h2><p>Échangez avec les clients, les livreurs et l’administration.</p></div></div><MessageCenter {...props} role={props.session.role} /></>;
    case 'partner-profile': return <ProfileEditor {...props} />;
    default: return <PartnerQrPage {...props} />;
  }
}

const orderQrLocal = (o, step, rows = []) => {
  const local = o.qrMeta?.[step];
  if (local?.code) return { ...local, step, entity_id: o.id };
  const row = rows.find(r => String(r.entity_id) === String(o.id) && r.step === step);
  if (row) return row;
  const legacy = step === 'pickup' ? o.pickupQr : o.dropQr;
  if (legacy && /^SRN-/i.test(legacy)) return { code: legacy, status: 'active', step, entity_id: o.id };
  return null;
};

function PartnerQrPage({ user, db, orders, persist, setToast }) {
  const qrRows = useQrRows('delivery');
  const [busy, setBusy] = useState('');
  const partner = (db.partners || []).find(p => p.id === user?.partnerId || p.ownerId === user?.id);
  const active = orders.filter(o => !['delivered', 'cancelled'].includes(o.status));
  const regen = async (o, step) => {
    if (!o.courierId) { setToast('Le livreur n’est pas encore affecté : le QR sera généré dès son affectation.'); return; }
    setBusy(`${o.id}-${step}`);
    const res = await issueOrderQr({ o: { ...o, partnerOwnerId: partner?.ownerId }, step, db, persist });
    setBusy('');
    setToast(res?.ok ? 'QR code régénéré : l’ancien code est annulé et le livreur est notifié.' : (res?.message || 'Génération impossible.'));
  };
  return <>
    <div className="sp-hero"><div><small>{kindLabel(partner?.role || user?.role).toUpperCase()} · QR DES COMMANDES</small><h2>QR codes des commandes</h2><p>Présentez le QR de récupération au livreur affecté, suivez la remise et l’historique des confirmations. Un code appartient à une seule étape et ne peut pas être réutilisé.</p></div><Link to="/espace" className="btn-outline tiny"><Store size={14} /> Mon espace</Link></div>
    <Section title={`${active.length} commande(s) en cours`} icon={<QrCode size={18} />}>
      {!active.length && <Empty text="Aucune commande active pour le moment." />}
      <div className="sp-list">{active.map(o => {
        const courier = (db.users || []).find(u => u.id === o.courierId);
        const pickup = orderQrLocal(o, 'pickup', qrRows);
        const drop = orderQrLocal(o, 'drop', qrRows);
        return <article key={o.id} className="sp-item">
          <div className="sp-item-top"><b>{o.id} · {kindLabel(o.kind)}</b><span className={`sp-chip ${badgeClass(o.status)}`}>{osLabel(o.status)}</span></div>
          <small>{orderTitle(o)} · {money((o.subtotal || 0) + (o.deliveryFee || 0))}</small>
          <div className="sp-kv">
            <div><span>Client</span><b>{o.recipient || o.customerEmail || '—'}</b></div>
            <div><span>Livreur affecté</span><b>{courier?.name || (o.courierId ? 'Affecté' : 'En attente d’affectation')}</b></div>
            <div><span>Récupération confirmée</span><b>{o.pickupConfirmedAt ? dt(o.pickupConfirmedAt) : 'En attente'}</b></div>
            <div><span>Remise confirmée</span><b>{o.deliveredAt || o.dropConfirmedAt ? dt(o.deliveredAt || o.dropConfirmedAt) : 'En attente'}</b></div>
            {o.kind === 'gas' && <div><span>Échange bouteilles vides</span><b>{o.emptyBottles || 0} bouteille(s)</b></div>}
          </div>
          {o.courierId ? <>
            {pickup ? <QrDisplay qr={pickup} title="QR de récupération (à présenter au livreur)" subtitle={`${partner?.name || o.partnerName || ''} — le livreur scanne ce code`} note="Seul le livreur affecté peut scanner et valider ce code. Le code de remise est distinct." onRegenerate={() => regen(o, 'pickup')} regenerating={busy === `${o.id}-pickup`} />
              : <div className="sp-alert info">QR de récupération en cours de génération… <button type="button" className="btn-outline tiny" onClick={() => regen(o, 'pickup')}><RefreshCw size={13} /> Générer</button></div>}
            {drop && qrStatusFor(drop) === 'active' && <div className="sp-alert info">QR de remise actif — sera scanné par le livreur auprès du client / destinataire. Vous serez notifié dès validation.</div>}
            <div className="sp-actions">
              <Link className="btn-outline tiny" to="/espace/messages"><MessageCircle size={13} /> Contacter le livreur / client</Link>
              <Link className="btn-outline tiny" to="/espace/partenaire/confirmations"><History size={13} /> Historique confirmations</Link>
            </div>
          </> : <div className="sp-alert warn"><Clock3 size={14} style={{ verticalAlign: -2 }} /> Le livreur n’est pas encore affecté. Le QR de récupération sera généré automatiquement dès son affectation.</div>}
        </article>;
      })}</div>
    </Section>
  </>;
}

function PartnerConfirmations({ user, db, orders }) {
  const partner = (db.partners || []).find(p => p.id === user?.partnerId || p.ownerId === user?.id);
  const history = orders.filter(o => o.pickupConfirmedAt || o.deliveredAt || o.dropConfirmedAt || ['delivered', 'cancelled'].includes(o.status));
  const incidents = (db.complaints || []).filter(c => history.some(o => o.id === c.orderId));
  return <>
    <div className="sp-hero"><div><small>CONFIRMATIONS</small><h2>Confirmations récupération / remise</h2><p>Historique des validations QR pour les commandes de {partner?.name || 'votre établissement'}.</p></div></div>
    <Section title={`${history.length} commande(s)`} icon={<History size={18} />}>
      {!history.length && <Empty text="Aucune confirmation enregistrée." />}
      <div className="sp-list">{history.map(o => <article key={o.id} className="sp-item">
        <div className="sp-item-top"><b>{o.id} · {kindLabel(o.kind)}</b><span className={`sp-chip ${badgeClass(o.status)}`}>{osLabel(o.status)}</span></div>
        <small>{orderTitle(o)} · {money((o.subtotal || 0) + (o.deliveryFee || 0))}</small>
        <div className="sp-kv">
          <div><span>Récupération</span><b>{o.pickupConfirmedAt ? <>✅ {dt(o.pickupConfirmedAt)}</> : '—'}</b></div>
          <div><span>Remise</span><b>{o.deliveredAt || o.dropConfirmedAt ? <>✅ {dt(o.deliveredAt || o.dropConfirmedAt)}</> : '—'}</b></div>
          <div><span>Livreur</span><b>{(db.users || []).find(u => u.id === o.courierId)?.name || '—'}</b></div>
          <div><span>Code récupération</span><b>{o.qrMeta?.pickupCode || o.pickupQr || '—'}</b></div>
        </div>
      </article>)}</div>
    </Section>
    <Section title="Incidents liés aux commandes" icon={<AlertTriangle size={18} />}>
      {!incidents.length && <Empty text="Aucun incident signalé." />}
      <div className="sp-list">{incidents.map(c => <div key={c.id} className="sp-item"><div className="sp-item-top"><b>{c.type} · {c.orderId}</b><span className="sp-chip warn">{c.status || 'ouverte'}</span></div><small>{dt(c.createdAt)}</small><p className="sp-hint" style={{ fontSize: 12 }}>{c.description}</p></div>)}</div>
    </Section>
  </>;
}

function PartnerStock({ user, db, persist, setToast }) {
  const partner = (db.partners || []).find(p => p.id === user?.partnerId || p.ownerId === user?.id);
  const isGas = (partner?.role || user?.role) === 'gas_seller';
  const [stock, setStock] = useState(String(partner?.gasStock ?? 0));
  const [available, setAvailable] = useState(partner?.gasAvailable !== false);
  const [prices, setPrices] = useState(() => ({ ...(partner?.gasPrices || {}) }));
  const weights = partner?.gasWeights?.length ? partner.gasWeights : ['6 kg', '10 kg', '13 kg', '35 kg'];
  const gasOrders = (db.orders || []).filter(o => o.partnerId === partner?.id && o.kind === 'gas');
  if (!isGas) return <Section title="Stock et disponibilité" icon={<ShoppingBag size={18} />}><Empty text="La gestion de stock détaillée (bouteilles de gaz, échanges) est réservée aux vendeurs de gaz. Utilisez Mon espace pour vos publications et disponibilités." /></Section>;
  const save = () => {
    const value = Math.max(0, Number(stock) || 0);
    persist({ ...db, partners: (db.partners || []).map(p => p.id === partner?.id ? { ...p, gasStock: value, gasAvailable: available, gasPrices: prices } : p) });
    setToast('Stock et disponibilité enregistrés.');
  };
  const adjust = delta => {
    const value = Math.max(0, (Number(stock) || 0) + delta);
    setStock(String(value));
    persist({ ...db, partners: (db.partners || []).map(p => p.id === partner?.id ? { ...p, gasStock: value } : p) });
    setToast(`Stock ${delta > 0 ? 'augmenté' : 'diminué'} : ${value} bouteille(s).`);
  };
  return <>
    <div className="sp-hero"><div><small>Vendeur de gaz · stock</small><h2>Stock de bouteilles de gaz</h2><p>Mettez à jour les quantités après récupération des bouteilles vides en cas d’échange et suivez les commandes concernées.</p></div><Link to="/espace" className="btn-outline tiny">Mon espace</Link></div>
    <Section title="Stock disponible" icon={<ShoppingBag size={18} />}>
      <div className="sp-form">
        <div className="sp-form-2">
          <label>Bouteilles restantes<input type="number" min="0" value={stock} onChange={e => setStock(e.target.value)} /></label>
          <label>Disponibilité<select value={available ? 'yes' : 'no'} onChange={e => setAvailable(e.target.value === 'yes')}><option value="yes">Disponible</option><option value="no">Indisponible</option></select></label>
        </div>
        <div className="sp-actions">
          <button type="button" className="btn-outline tiny" onClick={() => adjust(1)}>+ 1 bouteille</button>
          <button type="button" className="btn-outline tiny" onClick={() => adjust(-1)}>− 1 bouteille</button>
          <button type="button" className="btn-primary tiny" onClick={save}>Enregistrer</button>
        </div>
        <div className="sp-form-2">{weights.map(w => <label key={w}>Prix {w} (FCFA)<input type="number" min="0" value={prices[w] || ''} onChange={e => setPrices(v => ({ ...v, [w]: e.target.value }))} /></label>)}</div>
      </div>
    </Section>
    <Section title="Commandes gaz et échanges" icon={<Truck size={18} />}>
      {!gasOrders.length && <Empty text="Aucune commande gaz." />}
      <div className="sp-list">{gasOrders.map(o => <article key={o.id} className="sp-item">
        <div className="sp-item-top"><b>{o.id}</b><span className={`sp-chip ${badgeClass(o.status)}`}>{osLabel(o.status)}</span></div>
        <small>{orderTitle(o)} · {money((o.subtotal || 0) + (o.deliveryFee || 0))}</small>
        <div className="sp-kv">
          <div><span>Échange bouteilles vides</span><b>{o.emptyBottles || 0} bouteille(s) à récupérer</b></div>
          <div><span>Récupération confirmée</span><b>{o.pickupConfirmedAt ? dt(o.pickupConfirmedAt) : '—'}</b></div>
          <div><span>Remise confirmée</span><b>{o.deliveredAt ? dt(o.deliveredAt) : '—'}</b></div>
          <div><span>Stock après commande livrée</span><b>{o.status === 'delivered' ? 'Mis à jour par le suivi des ventes' : 'En cours'}</b></div>
        </div>
      </article>)}</div>
    </Section>
  </>;
}
