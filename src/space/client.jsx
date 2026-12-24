import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, Bell, Bike, Check, CheckCircle2, Clock3, Copy, CreditCard, FileText, Heart, History,
  Home, LifeBuoy, MapPin, MessageCircle, Navigation, Package, PackageCheck, Phone, Plus, QrCode,
  RefreshCw, ScanLine, ShieldCheck, ShoppingBag, Star, Trash2, Truck, Wallet
} from 'lucide-react';
import {
  Section, Empty, QrDisplay, QrScannerBox, MessageCenter, NotificationList, OrderMini,
  money, nowIso, uid, dt, PLACEHOLDER, ROLE_LABEL, osLabel, kindLabel, orderTotal, orderTitle, badgeClass, mediaSrc,
  parseGps, mapUrl, haversine, qrStatusFor, qrStatusLabel, qrStepLabel, issueOrderQr, useQrRows, fileToDataUrl, qrRemaining
} from './shared';
import ProfileEditor from './profile';
import { qrIssue } from '../lib/qr';
import { uploadPublicImage, mediaPublicUrl } from '../lib/backend';

const orderQrFrom = (o, step, rows = []) => {
  const local = o.qrMeta?.[step];
  if (local?.code) return { ...local, step, label: local.label || `${qrStepLabel(step)} ${o.id}`, entity_id: o.id };
  const found = rows.find(r => String(r.entity_id) === String(o.id) && r.step === step);
  if (found) return found;
  const legacy = step === 'pickup' ? o.pickupQr : o.dropQr;
  if (legacy && /^SRN-/i.test(legacy)) return { code: legacy, step, status: 'active', label: `${qrStepLabel(step)} ${o.id}`, entity_id: o.id };
  return null;
};

export function ClientSpace(props) {
  const { page } = props;
  switch (page) {
    case 'client-dashboard': return <ClientDashboard {...props} />;
    case 'client-orders': return <ClientOrders {...props} />;
    case 'client-parcels-sent': return <ClientParcelsSent {...props} />;
    case 'client-parcels-received': return <ClientParcelsReceived {...props} />;
    case 'client-tracking': return <ClientTracking {...props} />;
    case 'client-qr': return <ClientQrPage {...props} />;
    case 'client-messages': return <ClientMessages {...props} />;
    case 'client-payments': return <ClientPayments {...props} />;
    case 'client-favorites': return <ClientFavorites {...props} />;
    case 'client-reviews': return <ClientReviews {...props} />;
    case 'client-complaints': return <ClientComplaints {...props} />;
    case 'client-notifications': return <ClientNotifications {...props} />;
    case 'client-profile': return <ProfileEditor {...props} />;
    default: return <ClientDashboard {...props} />;
  }
}

function ClientDashboard({ user, session, db, orders, userNotifs = [], persist }) {
  const qrRows = useQrRows('delivery');
  const active = orders.filter(o => !['delivered', 'cancelled'].includes(o.status));
  const done = orders.filter(o => o.status === 'delivered');
  const sent = orders.filter(o => o.kind === 'parcel');
  const received = (db.orders || []).filter(o => o.kind === 'parcel' && o.customerId !== session.id && recipientMatches(o, user));
  const unread = (db.messages || []).filter(m => (m.toId === session.id || m.toId === session.supabaseUserId) && !m.readAt).length;
  const activeQr = [...orders.flatMap(o => ['pickup', 'drop'].map(step => ({ o, qr: orderQrFrom(o, step, qrRows) }))).filter(x => x.qr && qrStatusFor(x.qr) === 'active' && !['delivered', 'cancelled'].includes(x.o.status))];
  const recentNotifs = (db.notifications || []).filter(n => !n.recipients?.length || n.recipients.includes(session.id)).slice(0, 3);
  const shortcuts = [
    ['/espace/commandes', 'Mes commandes', <ShoppingBag size={18} />], ['/espace/colis-envoyes', 'Colis envoyés', <Package size={18} />],
    ['/espace/colis-a-recevoir', 'Colis à recevoir', <PackageCheck size={18} />], ['/espace/suivi', 'Suivi livraison', <Navigation size={18} />],
    ['/espace/qr', 'Mes codes QR', <QrCode size={18} />], ['/espace/messages', 'Ma messagerie', <MessageCircle size={18} />],
    ['/espace/paiements', 'Mes paiements', <Wallet size={18} />], ['/espace/favoris', 'Mes favoris', <Heart size={18} />],
    ['/espace/evaluations', 'Mes évaluations', <Star size={18} />], ['/espace/reclamations', 'Mes réclamations', <LifeBuoy size={18} />],
    ['/espace/notifications-ciblees', 'Mes notifications', <Bell size={18} />], ['/espace/mon-profil', 'Mon profil', <Home size={18} />]
  ];
  return <>
    <div className="sp-hero"><div><small>ESPACE CLIENT</small><h2>Bonjour {user?.name || user?.email || 'cher client'}</h2><p>Commandes, colis, QR codes, paiements et échanges : tout votre parcours Sérénité Livraison au même endroit.</p></div><Link to="/accueil" className="btn-outline tiny">Commander <ShoppingBag size={14} /></Link></div>
    <div className="sp-stats">
      <div className="sp-stat"><span className="ico"><Truck size={17} /></span><div><b>{active.length}</b><small>En cours</small></div></div>
      <div className="sp-stat"><span className="ico"><Package size={17} /></span><div><b>{sent.length}</b><small>Colis envoyés</small></div></div>
      <div className="sp-stat"><span className="ico"><PackageCheck size={17} /></span><div><b>{received.length}</b><small>Colis à recevoir</small></div></div>
      <div className="sp-stat"><span className="ico"><CheckCircle2 size={17} /></span><div><b>{done.length}</b><small>Commandes terminées</small></div></div>
    </div>
    <Section title="Raccourcis" icon={<Home size={18} />}><div className="sp-fav-grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(140px,1fr))' }}>
      {shortcuts.map(([to, label, icon]) => <Link key={to} to={to} className="sp-item" style={{ textDecoration: 'none', gap: 6 }}><span className="sp-avatar" style={{ width: 34, height: 34, flexBasis: 34 }}>{icon}</span><b style={{ fontSize: 12, color: '#16233b' }}>{label}</b></Link>)}
    </div></Section>
    <Section title="Commandes et livraisons en cours" icon={<Truck size={18} />} action={<Link to="/espace/suivi" className="btn-outline tiny"><Navigation size={13} /> Suivre</Link>}>
      {!active.length && <Empty text="Aucune livraison en cours."><Link to="/accueil" className="btn-primary tiny">Commander</Link></Empty>}
      <div className="sp-list">{active.slice(0, 5).map(o => <OrderMini key={o.id} o={o} db={db} actions={<><Link to={`/commande/${o.id}`} className="btn-outline tiny">Détail</Link><Link to="/espace/qr" className="btn-outline tiny"><QrCode size={13} /> QR</Link></>} />)}</div>
    </Section>
    <Section title="QR codes actifs" icon={<QrCode size={18} />} action={<Link to="/espace/qr" className="btn-outline tiny">Tout voir</Link>}>
      {!activeQr.length && <Empty text="Aucun QR code actif. Les codes apparaissent dès qu’un livreur est affecté." />}
      <div className="sp-list">{activeQr.slice(0, 2).map(({ o, qr }) => <QrDisplay key={`${o.id}-${qr.step}`} qr={qr} compact title={`${qrStepLabel(qr.step)} · ${o.id}`} subtitle={`${o.partnerName || kindLabel(o.kind)} — ${qrRemaining(qr.expires_at)}`} note={qr.step === 'drop' ? 'Présentez ce code au livreur pour confirmer la remise.' : 'Code de récupération du colis envoyé.'} />)}</div>
    </Section>
    <div className="sp-grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))' }}>
      <Section title="Notifications récentes" icon={<Bell size={18} />}>
        {!recentNotifs.length && <Empty text="Aucune notification récente." />}
        <div className="sp-list">{recentNotifs.map(n => <div key={n.id} className="sp-item"><b style={{ fontSize: 12 }}>{n.message}</b><small>{dt(n.createdAt)}</small></div>)}</div>
      </Section>
      <Section title="Messages non lus" icon={<MessageCircle size={18} />} action={<Link to="/espace/messages" className="btn-outline tiny">Ouvrir</Link>}>
        <div className="sp-row"><span className="sp-chip brand">{unread} non lu(s)</span><span className="sp-chip info">{activeQr.length} QR actif(s)</span><span className="sp-chip good">{done.length} livrée(s)</span></div>
        <p className="sp-hint">Retrouvez les échanges avec les livreurs, les établissements et l’assistance dans votre messagerie.</p>
      </Section>
    </div>
  </>;
}

export function recipientMatches(o, user) {
  if (!user) return false;
  const digits = v => String(v || '').replace(/\D/g, '');
  const up = digits(user.phone), op = digits(o.phone);
  const byPhone = up.length >= 8 && (up === op || (op.length >= 8 && (op.endsWith(up.slice(-8)) || up.endsWith(op.slice(-8)))));
  const byName = o.recipient && user.name && String(o.recipient).trim().toLowerCase() === String(user.name).trim().toLowerCase();
  const byEmail = o.recipientEmail && user.email && String(o.recipientEmail).toLowerCase() === String(user.email).toLowerCase();
  return Boolean(byPhone || byEmail || byName);
}

function ClientOrders({ user, session, db, orders, setCart, setToast }) {
  const [kind, setKind] = useState('all');
  const [status, setStatus] = useState('all');
  const list = orders.filter(o => (kind === 'all' || o.kind === kind) && (status === 'all' || (status === 'active' ? !['delivered', 'cancelled'].includes(o.status) : status === 'done' ? ['delivered', 'cancelled'].includes(o.status) : o.status === status)));
  const reorder = o => {
    const partner = (db.partners || []).find(p => p.id === o.partnerId);
    if (partner && (o.items || []).length) { o.items.forEach(i => { const prod = (db.products || []).find(p => p.id === i.id) || { ...i, partnerId: partner.id }; try { setCart?.(prev => { const old = prev || []; const f = old.find(x => x.id === prod.id); return f ? old.map(x => x.id === prod.id ? { ...x, qty: x.qty + (i.qty || 1) } : x) : [...old, { ...prod, partnerId: partner.id, qty: i.qty || 1 }]; }); } catch {} }); setToast?.('Articles ajoutés au panier.'); }
    else setToast?.('Commande à recréer depuis le catalogue.');
  };
  return <>
    <div className="sp-hero"><div><small>MES COMMANDES</small><h2>Toutes mes commandes</h2><p>Filtrez par catégorie ou statut, consultez les détails et commandez à nouveau.</p></div></div>
    <Section title="Filtrer" icon={<FileText size={18} />}>
      <div className="sp-tabs" style={{ marginBottom: 8 }}>{[['all', 'Tout'], ['meal', 'Repas'], ['product', 'Produits'], ['parcel', 'Colis'], ['gas', 'Gaz'], ['tricycle', 'Tricycle']].map(([v, l]) => <button key={v} type="button" className={kind === v ? 'on' : ''} onClick={() => setKind(v)}>{l}</button>)}</div>
      <div className="sp-tabs">{[['all', 'Tous statuts'], ['active', 'En cours'], ['done', 'Terminées'], ['delivered', 'Livrées'], ['cancelled', 'Annulées']].map(([v, l]) => <button key={v} type="button" className={status === v ? 'on' : ''} onClick={() => setStatus(v)}>{l}</button>)}</div>
    </Section>
    <Section title={`${list.length} commande(s)`} icon={<ShoppingBag size={18} />}>
      {!list.length && <Empty text="Aucune commande pour ces filtres." />}
      <div className="sp-list">{list.map(o => <article key={o.id} className="sp-item">
        <div className="sp-item-top"><b>{o.id} · {kindLabel(o.kind)}</b><span className={`sp-chip ${badgeClass(o.status)}`}>{osLabel(o.status)}</span></div>
        <div style={{ fontSize: 12, color: '#24334c', fontWeight: 600 }}>{orderTitle(o)}</div>
        <div className="sp-kv">
          <div><span>Établissement</span><b>{o.partnerName || o.pickupName || 'Sérénité'}</b></div>
          <div><span>Date</span><b>{dt(o.createdAt)}</b></div>
          <div><span>Adresse de livraison</span><b>{o.address || '—'}</b></div>
          <div><span>Total</span><b>{money(orderTotal(o))}</b></div>
        </div>
        <div className="sp-actions">
          <Link className="btn-outline tiny" to={`/commande/${o.id}`}>Détails</Link>
          {!['delivered', 'cancelled'].includes(o.status) && <Link className="btn-outline tiny" to="/espace/suivi"><Navigation size={13} /> Suivi</Link>}
          {(o.items || []).length > 0 && <button type="button" className="btn-primary tiny" onClick={() => reorder(o)}><RefreshCw size={13} /> Commander à nouveau</button>}
          {(o.items || []).length > 0 && <Link className="btn-outline tiny" to="/panier">Voir le panier</Link>}
          <Link className="btn-outline tiny" to="/espace/reclamations"><LifeBuoy size={13} /> Réclamation</Link>
        </div>
      </article>)}</div>
    </Section>
  </>;
}

function ClientParcelsSent({ session, db, orders, persist, setToast }) {
  const qrRows = useQrRows('delivery');
  const list = orders.filter(o => o.kind === 'parcel');
  const [busy, setBusy] = useState('');
  const report = (o, type = 'Colis') => {
    const complaint = { id: uid(), userId: session.id, orderId: o.id, type, description: `${type} concernant le colis ${o.id}`, photos: [], status: 'ouverte', createdAt: nowIso() };
    persist({ ...db, complaints: [complaint, ...(db.complaints || [])] });
    setToast('Signalement transmis à l’assistance.');
  };
  const regen = async (o, step) => {
    setBusy(o.id + step);
    const res = await issueOrderQr({ o, step, db, persist, extraUsers: [] });
    setBusy('');
    setToast(res?.ok ? 'Nouveau code QR généré.' : (res?.message || 'Génération impossible.'));
  };
  return <>
    <div className="sp-hero"><div><small>COLIS ENVOYÉS</small><h2>Mes colis envoyés</h2><p>Suivez chaque colis, présentez le QR de récupération au livreur et gardez l’historique des remises.</p></div><Link to="/colis" className="btn-primary tiny"><Plus size={14} /> Envoyer un colis</Link></div>
    <Section title={`${list.length} colis envoyé(s)`} icon={<Package size={18} />}>
      {!list.length && <Empty text="Aucun colis envoyé pour le moment."><Link to="/colis" className="btn-primary tiny">Envoyer un colis</Link></Empty>}
      <div className="sp-list">{list.map(o => {
        const courier = (db.users || []).find(u => u.id === o.courierId);
        const pickup = orderQrFrom(o, 'pickup', qrRows);
        const drop = orderQrFrom(o, 'drop', qrRows);
        return <article key={o.id} className="sp-item">
          <div className="sp-item-top"><b>{o.id}</b><span className={`sp-chip ${badgeClass(o.status)}`}>{osLabel(o.status)}</span></div>
          <small>{o.parcelDescription || 'Colis'}</small>
          <div className="sp-kv">
            <div><span>Destinataire</span><b>{o.recipient || '—'} {o.phone ? `· ${o.phone}` : ''}</b></div>
            <div><span>Adresse de livraison</span><b>{o.address || '—'}</b></div>
            <div><span>Adresse de récupération</span><b>{o.pickupAddress || '—'}</b></div>
            <div><span>Livreur</span><b>{courier?.name || (o.courierId ? 'Affecté' : 'En attente d’affectation')}</b></div>
            <div><span>Prix / frais</span><b>{money(orderTotal(o))}</b></div>
            <div><span>Récupéré le</span><b>{dt(o.pickupConfirmedAt)}</b></div>
          </div>
          {pickup ? <QrDisplay qr={pickup} compact title="QR de récupération" subtitle="À présenter au livreur lors de l’enlèvement du colis" note="Le livreur scanne ce code pour confirmer la prise en charge." onRegenerate={() => regen(o, 'pickup')} regenerating={busy === o.id + 'pickup'} />
            : <div className="sp-alert info">Le QR de récupération sera généré dès qu’un livreur sera affecté à votre colis.</div>}
          {drop && !['delivered', 'cancelled'].includes(o.status) && <QrDisplay qr={drop} compact title="QR de remise (destinataire)" subtitle="Code utilisé pour confirmer la remise au destinataire" />}
          <div className="sp-actions">
            {!['delivered', 'cancelled'].includes(o.status) && <Link className="btn-outline tiny" to="/espace/suivi"><Navigation size={13} /> Suivi</Link>}
            <Link className="btn-outline tiny" to="/espace/messages"><MessageCircle size={13} /> Contacter le livreur</Link>
            <button type="button" className="btn-outline tiny" onClick={() => report(o, 'Colis')}><AlertTriangle size={13} /> Signaler un problème</button>
          </div>
        </article>;
      })}</div>
    </Section>
  </>;
}

function ClientParcelsReceived({ user, session, db, persist, setToast }) {
  const qrRows = useQrRows('delivery');
  const list = (db.orders || []).filter(o => o.kind === 'parcel' && o.customerId !== session.id && recipientMatches(o, user));
  const report = (o, type) => {
    persist({ ...db, complaints: [{ id: uid(), userId: session.id, orderId: o.id, type, description: `${type} — colis ${o.id}`, photos: [], status: 'ouverte', createdAt: nowIso() }, ...(db.complaints || [])] });
    setToast('Signalement transmis à l’assistance.');
  };
  return <>
    <div className="sp-hero"><div><small>COLIS À RECEVOIR</small><h2>Colis à recevoir</h2><p>Les colis dont votre numéro ou votre nom est renseigné comme destinataire apparaissent ici. Présentez votre QR de réception au livreur.</p></div></div>
    <Section title={`${list.length} colis à recevoir`} icon={<PackageCheck size={18} />}>
      {!list.length && <Empty text="Aucun colis ne vous est destiné pour le moment. Le destinataire doit être enregistré avec le numéro de téléphone lié à votre compte Sérénité." />}
      <div className="sp-list">{list.map(o => {
        const courier = (db.users || []).find(u => u.id === o.courierId);
        const sender = (db.users || []).find(u => u.id === o.customerId);
        const drop = orderQrFrom(o, 'drop', qrRows);
        return <article key={o.id} className="sp-item">
          <div className="sp-item-top"><b>{o.id} · {o.parcelDescription || 'Colis'}</b><span className={`sp-chip ${badgeClass(o.status)}`}>{osLabel(o.status)}</span></div>
          <div className="sp-kv">
            <div><span>Expéditeur autorisé</span><b>{sender?.name || o.customerEmail || '—'}</b></div>
            <div><span>Livreur</span><b>{courier?.name || 'En attente d’affectation'}</b></div>
            <div><span>Adresse de livraison</span><b>{o.address || '—'}</b></div>
            <div><span>Confirmation de remise</span><b>{o.deliveredAt || o.dropConfirmedAt ? dt(o.deliveredAt || o.dropConfirmedAt) : 'En attente'}</b></div>
          </div>
          {drop && !['delivered', 'cancelled'].includes(o.status) && <QrDisplay qr={drop} compact title="Mon QR de réception" subtitle="À présenter au livreur pour confirmer la remise" note="Seul le livreur affecté peut scanner et valider ce code." />}
          {o.status === 'delivered' && <div className="sp-alert ok">Colis remis et confirmé le {dt(o.deliveredAt || o.dropConfirmedAt)}.</div>}
          <div className="sp-actions">
            <Link className="btn-outline tiny" to="/espace/suivi"><Navigation size={13} /> Suivre le livreur</Link>
            {o.courierId && <Link className="btn-outline tiny" to="/espace/messages"><Phone size={13} /> Contacter le livreur</Link>}
            <button type="button" className="btn-outline tiny" onClick={() => report(o, 'Colis non reçu')}><AlertTriangle size={13} /> Non reçu</button>
            <button type="button" className="btn-outline tiny" onClick={() => report(o, 'Colis endommagé')}><AlertTriangle size={13} /> Endommagé</button>
          </div>
        </article>;
      })}</div>
    </Section>
  </>;
}

function ClientTracking({ user, session, db, orders, persist, setToast }) {
  const active = orders.filter(o => !['delivered', 'cancelled'].includes(o.status));
  const [selected, setSelected] = useState(() => active[0]?.id || '');
  const order = active.find(o => o.id === selected) || active[0];
  const courier = order ? (db.users || []).find(u => u.id === order.courierId) : null;
  const events = [...(order?.events || [])].sort((a, b) => new Date(a.at) - new Date(b.at));
  const report = () => {
    if (!order) return;
    persist({ ...db, complaints: [{ id: uid(), userId: session.id, orderId: order.id, type: 'Retard de livraison', description: `Retard ou incident signalé sur ${order.id}`, photos: [], status: 'ouverte', createdAt: nowIso() }, ...(db.complaints || [])] });
    setToast('Problème signalé à l’équipe Sérénité.');
  };
  const courierLoc = parseGps(courier?.lastLocation ? `${courier.lastLocation.lat},${courier.lastLocation.lng}` : '');
  const dest = parseGps(order?.gps || order?.address);
  const distance = haversine(courierLoc, dest);
  const eta = order?.status === 'delivering' ? (distance != null ? Math.max(5, Math.round(distance * 4)) : 25) : order?.status === 'assigned' || order?.status === 'ready' ? 35 : null;
  const stepIndex = order ? ['new', 'accepted', 'preparing', 'ready', 'assigned', 'picked', 'delivering', 'delivered'].indexOf(order.status) : -1;
  return <>
    <div className="sp-hero"><div><small>SUIVI EN TEMPS RÉEL</small><h2>Suivi de ma livraison</h2><p>Livreur, véhicule, position estimée, ETA et étapes de votre commande.</p></div></div>
    {!active.length && <Section title="Aucune livraison en cours" icon={<Navigation size={18} />}><Empty text="Vos commandes terminées restent consultables dans Mes commandes."><Link to="/espace/commandes" className="btn-outline tiny">Mes commandes</Link></Empty></Section>}
    {active.length > 0 && <>
      <Section title="Choisir une livraison" icon={<Truck size={18} />}>
        <div className="sp-tabs">{active.map(o => <button key={o.id} type="button" className={order?.id === o.id ? 'on' : ''} onClick={() => setSelected(o.id)}>{o.id} · {osLabel(o.status)}</button>)}</div>
      </Section>
      {order && <>
        <Section title={`Commande ${order.id}`} icon={<Package size={18} />} action={<span className={`sp-chip ${badgeClass(order.status)}`}>{osLabel(order.status)}</span>}>
          <div className="sp-kv">
            <div><span>Établissement / départ</span><b>{order.partnerName || order.pickupName || 'Sérénité'}</b></div>
            <div><span>Destination</span><b>{order.address || '—'}</b></div>
            <div><span>Destinataire</span><b>{order.recipient || '—'} {order.phone ? `· ${order.phone}` : ''}</b></div>
            <div><span>Numéro de mission</span><b>{order.id}</b></div>
            <div><span>Distance restante estimée</span><b>{distance != null ? `${distance} km` : '—'}</b></div>
            <div><span>Arrivée estimée (ETA)</span><b>{eta ? `${eta} min` : '—'}</b></div>
          </div>
          <div className="sp-compass" style={{ marginTop: 10 }}>
            <div><Navigation size={26} style={{ color: '#ed2637' }} /><div>{courierLoc ? `Position du livreur : ${courierLoc.lat.toFixed(4)}, ${courierLoc.lng.toFixed(4)}` : 'Position du livreur non partagée pour le moment'}<br />{dest ? `Destination : ${dest.lat.toFixed(4)}, ${dest.lng.toFixed(4)}` : 'Adresse sans coordonnées GPS'}</div></div>
          </div>
          <div className="sp-actions" style={{ marginTop: 10 }}>
            {mapUrl(order.gps) && <a className="btn-outline tiny" href={mapUrl(order.gps)} target="_blank" rel="noreferrer"><MapPin size={13} /> Ouvrir l’itinéraire</a>}
            <Link className="btn-outline tiny" to="/espace/messages"><MessageCircle size={13} /> Contacter le livreur</Link>
            {order.partnerId && <Link className="btn-outline tiny" to={(db.partners || []).find(p => p.id === order.partnerId)?.role === 'restaurant' ? `/restaurant/${order.partnerId}` : `/etablissement/${order.partnerId}`}><Phone size={13} /> Contacter l’établissement</Link>}
            <button type="button" className="btn-outline tiny" onClick={report}><AlertTriangle size={13} /> Signaler un retard / problème</button>
            <Link className="btn-primary tiny" to="/espace/qr"><QrCode size={13} /> Mes codes de confirmation</Link>
          </div>
        </Section>
        <Section title="Livreur en charge" icon={<Bike size={18} />}>
          {!courier ? <Empty text="Le livreur sera affiché dès son affectation." /> : <article className="sp-item">
            <div className="sp-row">
              <div className="sp-avatar" style={{ width: 52, height: 52, flexBasis: 52 }}>{courier.avatar ? <img src={mediaSrc(courier.avatar)} alt="" /> : (courier.name || 'L').slice(0, 1).toUpperCase()}</div>
              <div><b style={{ fontSize: 14 }}>{courier.name || 'Livreur Sérénité'}</b><div><small>{courier.phone || 'Téléphone masqué'}</small></div><div className="sp-row" style={{ marginTop: 4 }}><span className="sp-chip good"><Star size={11} /> {courier.rating || '4,8'}</span><span className="sp-chip info">Livreur vérifié</span></div></div>
            </div>
            <div className="sp-actions">
              {courier.phone && <a className="btn-outline tiny" href={`tel:${courier.phone}`}><Phone size={13} /> Appeler</a>}
              <Link className="btn-outline tiny" to="/espace/messages"><MessageCircle size={13} /> Message</Link>
            </div>
          </article>}
        </Section>
        <Section title="Déroulement de la livraison" icon={<History size={18} />}>
          <div className="sp-timeline">{events.length ? events.map((e, i) => <div key={i}><b>{osLabel(e.status)}</b><small>{dt(e.at)}</small></div>) : <div><b>{osLabel(order.status)}</b><small>{dt(order.createdAt)}</small></div>}</div>
          <div className="sp-row" style={{ marginTop: 8 }}>{['new', 'accepted', 'preparing', 'ready', 'assigned', 'picked', 'delivering', 'delivered'].map((s, i) => <span key={s} className={`sp-chip ${i <= stepIndex ? 'good' : ''}`}>{osLabel(s)}</span>)}</div>
        </Section>
      </>}
    </>}
  </>;
}

function ClientQrPage({ user, session, db, orders, persist, setToast }) {
  const qrRows = useQrRows('delivery');
  const [busy, setBusy] = useState('');
  const relevant = orders.filter(o => o.kind === 'parcel' || ['meal', 'product', 'gas', 'tricycle'].includes(o.kind));
  const active = relevant.filter(o => !['delivered', 'cancelled'].includes(o.status));
  const regen = async (o, step) => {
    setBusy(`${o.id}-${step}`);
    const res = await issueOrderQr({ o, step, db, persist });
    setBusy('');
    setToast(res?.ok ? 'Nouveau code QR généré. L’ancien code est annulé.' : (res?.message || 'Génération impossible.'));
  };
  const help = () => {
    const o = active[0];
    persist({ ...db, complaints: [{ id: uid(), userId: session.id, orderId: o?.id || '', type: 'QR code', description: 'Assistance demandée pour un code QR (expiré, illisible ou refusé).', photos: [], status: 'ouverte', createdAt: nowIso() }, ...(db.complaints || [])] });
    setToast('Demande d’assistance QR enregistrée.');
  };
  const history = qrRows.filter(r => ['used', 'expired', 'cancelled'].includes(qrStatusFor(r)));
  return <>
    <div className="sp-hero"><div><small>CONFIRMATION PAR QR CODE</small><h2>Mes codes de confirmation</h2><p>Chaque livraison possède deux codes distincts : récupération et remise. Un code expiré, déjà utilisé ou d’une autre étape est refusé par le serveur.</p></div><button type="button" className="btn-outline tiny" onClick={help}><LifeBuoy size={14} /> Aide / signaler</button></div>
    <Section title="Codes actifs à présenter" icon={<QrCode size={18} />}>
      {!active.length && <Empty text="Aucune livraison active : vos codes apparaissent dès qu’un livreur est affecté." />}
      <div className="sp-list">{active.map(o => {
        const drop = orderQrFrom(o, 'drop', qrRows);
        const pickup = o.kind === 'parcel' ? orderQrFrom(o, 'pickup', qrRows) : null;
        return <article key={o.id} className="sp-item">
          <div className="sp-item-top"><b>{o.id} · {kindLabel(o.kind)}</b><span className={`sp-chip ${badgeClass(o.status)}`}>{osLabel(o.status)}</span></div>
          <small>{orderTitle(o)} · {o.partnerName || o.pickupName || ''}</small>
          {drop ? <QrDisplay qr={drop} title="QR de remise (à présenter au livreur)" subtitle="Confirme la livraison de la commande / du colis" note="Ne peut jamais servir à confirmer la récupération." onRegenerate={() => regen(o, 'drop')} regenerating={busy === `${o.id}-drop`} />
            : <div className="sp-alert info">Le code de remise sera disponible dès l’affectation du livreur.</div>}
          {o.kind === 'parcel' && (pickup ? <QrDisplay qr={pickup} title="QR de récupération du colis envoyé" subtitle="À présenter au livreur pour l’enlèvement" note="Le livreur scanne ce code ; il ne peut pas confirmer la remise." onRegenerate={() => regen(o, 'pickup')} regenerating={busy === `${o.id}-pickup`} />
            : <div className="sp-alert info">QR de récupération en attente d’affectation d’un livreur.</div>)}
        </article>;
      })}</div>
    </Section>
    <Section title="Historique des confirmations" icon={<History size={18} />}>
      {!history.length && <Empty text="Aucune confirmation passée pour le moment." />}
      <div className="sp-list">{history.map(r => <div key={r.id} className="sp-item">
        <div className="sp-item-top"><b>{r.entity_id} · {qrStepLabel(r.step)}</b><span className={`sp-chip ${qrStatusFor(r) === 'used' ? 'good' : 'bad'}`}>{qrStatusLabel(qrStatusFor(r))}</span></div>
        <small>{r.used_at ? `Confirmé le ${dt(r.used_at)}${r.used_by_name ? ` par ${r.used_by_name}` : ''}` : r.expires_at ? `Valable jusqu’au ${dt(r.expires_at)}` : ''}</small>
      </div>)}</div>
    </Section>
    <Section title="Procédure d’assistance" icon={<LifeBuoy size={18} />}>
      <div className="sp-list">
        <div className="sp-item"><b style={{ fontSize: 12 }}>1. Code illisible ou expiré</b><small>Utilisez « Régénérer » : un nouveau code est créé et l’ancien est annulé. L’autre étape n’est pas affectée.</small></div>
        <div className="sp-item"><b style={{ fontSize: 12 }}>2. Le livreur indique que le code est refusé</b><small>Vérifiez qu’il s’agit du bon code (remise pour la livraison, récupération pour le colis envoyé) et que le livreur affecté est bien celui présent.</small></div>
        <div className="sp-item"><b style={{ fontSize: 12 }}>3. Blocage persistant</b><small>Créez une demande d’assistance QR : l’administration peut suivre l’incident et intervenir exceptionnellement avec justification.</small></div>
      </div>
    </Section>
  </>;
}

function ClientMessages(props) { return <><div className="sp-hero"><div><small>MESSAGERIE</small><h2>Ma messagerie</h2><p>Échangez avec les livreurs, restaurants, commerçants, vendeurs de gaz, expéditeurs, destinataires et l’administration.</p></div></div><MessageCenter {...props} role="client" /></>; }

function ClientPayments({ session, db, orders, persist, setToast }) {
  const paid = orders.filter(o => o.status === 'delivered');
  const pending = orders.filter(o => o.status !== 'delivered' && o.status !== 'cancelled');
  const totalPaid = paid.reduce((s, o) => s + orderTotal(o), 0);
  const totalPending = pending.reduce((s, o) => s + orderTotal(o), 0);
  const downloadReceipt = o => {
    const lines = [`SÉRÉNITÉ LIVRAISON — REÇU`, `Commande : ${o.id}`, `Date : ${dt(o.createdAt)}`, `Établissement : ${o.partnerName || o.pickupName || '—'}`, `Prestation : ${orderTitle(o)}`, `Sous-total : ${money(o.subtotal)}`, `Frais de livraison : ${money(o.deliveryFee)}`, `Total : ${money(orderTotal(o))}`, `Paiement : ${o.paymentProvider || 'SassPay'} — ${o.paymentStatus || (o.status === 'delivered' ? 'payé' : 'en attente')}`].join('\n');
    const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = `recu-${o.id}.txt`; a.click(); URL.revokeObjectURL(url);
  };
  const refund = o => {
    persist({ ...db, complaints: [{ id: uid(), userId: session.id, orderId: o.id, type: 'Paiement', description: `Demande de remboursement pour ${o.id} (${money(orderTotal(o))}).`, photos: [], status: 'ouverte', createdAt: nowIso() }, ...(db.complaints || [])] });
    setToast('Demande de remboursement transmise.');
  };
  return <>
    <div className="sp-hero"><div><small>PAIEMENTS</small><h2>Mes paiements</h2><p>Montants payés et en attente, frais de livraison, réductions, reçus et suivi des remboursements.</p></div></div>
    <div className="sp-stats" style={{ gridTemplateColumns: 'repeat(3,minmax(0,1fr))' }}>
      <div className="sp-stat"><span className="ico"><Wallet size={17} /></span><div><b>{money(totalPaid)}</b><small>Payés</small></div></div>
      <div className="sp-stat"><span className="ico"><Clock3 size={17} /></span><div><b>{money(totalPending)}</b><small>En attente</small></div></div>
      <div className="sp-stat"><span className="ico"><CreditCard size={17} /></span><div><b>{orders.length}</b><small>Transactions</small></div></div>
    </div>
    <Section title="Transactions" icon={<CreditCard size={18} />}>
      {!orders.length && <Empty text="Aucune transaction." />}
      <div className="sp-list">{orders.map(o => <article key={o.id} className="sp-item">
        <div className="sp-item-top"><b>{o.id} · {money(orderTotal(o))}</b><span className={`sp-chip ${o.status === 'delivered' ? 'good' : o.status === 'cancelled' ? 'bad' : 'warn'}`}>{o.status === 'delivered' ? 'Payé' : o.status === 'cancelled' ? 'Annulé' : 'En attente'}</span></div>
        <div className="sp-kv">
          <div><span>Sous-total</span><b>{money(o.subtotal)}</b></div><div><span>Frais de livraison</span><b>{o.deliveryFee == null ? 'À convenir' : money(o.deliveryFee)}</b></div>
          <div><span>Réduction</span><b>{money(o.discount || 0)}</b></div><div><span>Moyen de paiement</span><b>{o.paymentProvider || 'SassPay'}</b></div>
          <div><span>Date</span><b>{dt(o.createdAt)}</b></div><div><span>Statut serveur</span><b>{o.paymentStatus || '—'}</b></div>
        </div>
        <div className="sp-actions">
          <button type="button" className="btn-outline tiny" onClick={() => downloadReceipt(o)}><FileText size={13} /> Télécharger le reçu</button>
          {o.status === 'delivered' && <button type="button" className="btn-outline tiny" onClick={() => refund(o)}><RefreshCw size={13} /> Demander un remboursement</button>}
        </div>
      </article>)}</div>
    </Section>
  </>;
}

function ClientFavorites({ session, db, persist, setToast }) {
  const favs = (db.favorites || []).filter(f => f.userId === session.id);
  const partners = (db.partners || []).filter(p => ['approved', undefined].includes(p.status));
  const products = (db.products || []).filter(p => p.available !== false && (!p.status || p.status === 'approved'));
  const [kind, setKind] = useState('partner');
  const [refId, setRefId] = useState('');
  const add = () => {
    if (!refId) { setToast('Choisissez un élément à ajouter.'); return; }
    if (kind === 'partner') { const p = partners.find(x => x.id === refId); if (!p) return; if (favs.some(f => f.type === 'partner' && f.refId === p.id)) { setToast('Déjà en favori.'); return; } persist({ ...db, favorites: [{ id: uid(), userId: session.id, type: 'partner', refId: p.id, name: p.name, image: p.image, meta: { role: p.role, address: p.address } }, ...(db.favorites || [])] }); }
    else { const p = products.find(x => x.id === refId); if (!p) return; if (favs.some(f => f.type === 'product' && f.refId === p.id)) { setToast('Déjà en favori.'); return; } persist({ ...db, favorites: [{ id: uid(), userId: session.id, type: 'product', refId: p.id, name: p.name, image: p.image, meta: { price: p.price } }, ...(db.favorites || [])] }); }
    setRefId(''); setToast('Ajouté aux favoris.');
  };
  return <>
    <div className="sp-hero"><div><small>FAVORIS</small><h2>Mes favoris</h2><p>Restaurants, boutiques, plats et produits enregistrés pour commander plus vite.</p></div></div>
    <Section title="Ajouter un favori" icon={<Heart size={18} />}>
      <div className="sp-form"><div className="sp-form-2">
        <label>Type<select value={kind} onChange={e => { setKind(e.target.value); setRefId(''); }}><option value="partner">Restaurant / boutique / partenaire</option><option value="product">Plat / produit</option></select></label>
        <label>Élément<select value={refId} onChange={e => setRefId(e.target.value)}><option value="">Choisir…</option>{(kind === 'partner' ? partners : products).map(x => <option key={x.id} value={x.id}>{x.name}{kind === 'product' ? ` · ${money(x.price)}` : ''}</option>)}</select></label>
      </div><div className="sp-actions"><button type="button" className="btn-primary tiny" onClick={add}><Plus size={14} /> Ajouter aux favoris</button></div></div>
    </Section>
    <Section title={`${favs.length} favori(s)`} icon={<Heart size={18} />}>
      {!favs.length && <Empty text="Aucun favori enregistré." />}
      <div className="sp-fav-grid">{favs.map(f => <div key={f.id} className="sp-fav"><img src={f.image ? mediaSrc(f.image) : PLACEHOLDER} alt="" onError={e => e.currentTarget.src = PLACEHOLDER} /><b>{f.name}</b><small style={{ fontSize: 10, color: '#7b8798' }}>{f.type === 'product' ? `Produit · ${money(f.meta?.price)}` : `Partenaire · ${ROLE_LABEL[f.meta?.role] || ''}`}</small><button type="button" className="btn-outline tiny" onClick={() => { persist({ ...db, favorites: (db.favorites || []).filter(x => x.id !== f.id) }); setToast('Retiré des favoris.'); }}><Trash2 size={13} /> Retirer</button></div>)}</div>
    </Section>
  </>;
}

function ClientReviews({ user, session, db, orders, persist, setToast }) {
  const reviews = (db.reviews || []).filter(r => r.userId === session.id);
  const delivered = orders.filter(o => o.status === 'delivered');
  const [orderId, setOrderId] = useState('');
  const [partnerRating, setPartnerRating] = useState(5);
  const [courierRating, setCourierRating] = useState(5);
  const [comment, setComment] = useState('');
  const submit = () => {
    const o = delivered.find(x => x.id === orderId);
    if (!o) { setToast('Choisissez une commande livrée.'); return; }
    const review = { id: uid(), userId: session.id, userName: user?.name || 'Client', orderId: o.id, partnerId: o.partnerId, partnerName: o.partnerName || o.pickupName || '', courierId: o.courierId, courierName: (db.users || []).find(u => u.id === o.courierId)?.name || '', partnerRating, courierRating, rating: Math.round((partnerRating + courierRating) / 2), comment: comment.trim(), createdAt: nowIso(), reported: false };
    persist({ ...db, reviews: [review, ...(db.reviews || [])] });
    setOrderId(''); setComment(''); setPartnerRating(5); setCourierRating(5); setToast('Évaluation envoyée.');
  };
  const stars = (value, setter) => <div className="sp-stars">{[1, 2, 3, 4, 5].map(n => <button key={n} type="button" onClick={() => setter(n)} style={{ color: n <= value ? '#f0a020' : '#d7dde6' }}><Star size={20} fill={n <= value ? '#f0a020' : 'none'} /></button>)}</div>;
  return <>
    <div className="sp-hero"><div><small>ÉVALUATIONS</small><h2>Mes évaluations</h2><p>Notez l’établissement, le livreur et la livraison, consultez votre historique et signalez un avis problématique.</p></div></div>
    <Section title="Nouvelle évaluation" icon={<Star size={18} />}>
      <div className="sp-form">
        <label>Commande livrée<select value={orderId} onChange={e => setOrderId(e.target.value)}><option value="">Choisir une commande…</option>{delivered.map(o => <option key={o.id} value={o.id}>{o.id} · {o.partnerName || o.pickupName || kindLabel(o.kind)}</option>)}</select></label>
        <div className="sp-form-2">
          <label>Note établissement / restaurant {stars(partnerRating, setPartnerRating)}</label>
          <label>Note livreur {stars(courierRating, setCourierRating)}</label>
        </div>
        <label>Commentaire<textarea value={comment} onChange={e => setComment(e.target.value)} placeholder="Qualité, ponctualité, état du colis…" /></label>
        <button type="button" className="btn-primary" onClick={submit}><Star size={15} /> Envoyer l’évaluation</button>
      </div>
    </Section>
    <Section title={`${reviews.length} évaluation(s)`} icon={<History size={18} />}>
      {!reviews.length && <Empty text="Aucune évaluation pour le moment." />}
      <div className="sp-list">{reviews.map(r => <div key={r.id} className="sp-item">
        <div className="sp-item-top"><b>{r.orderId} · {r.partnerName || 'Livraison'}</b><span className="sp-chip warn"><Star size={11} /> {r.rating}/5</span></div>
        <small>Établissement : {r.partnerRating}/5 · Livreur : {r.courierName || '—'} {r.courierRating}/5 · {dt(r.createdAt)}</small>
        {r.comment && <p className="sp-hint" style={{ fontSize: 12, color: '#42526b' }}>{r.comment}</p>}
        <div className="sp-actions"><button type="button" className="btn-outline tiny" onClick={() => { persist({ ...db, reviews: (db.reviews || []).map(x => x.id === r.id ? { ...x, reported: true } : x) }); setToast('Avis signalé à l’administration.'); }} disabled={r.reported}><AlertTriangle size={13} /> {r.reported ? 'Signalé' : 'Signaler'}</button></div>
      </div>)}</div>
    </Section>
  </>;
}

function ClientComplaints({ user, session, db, orders, persist, setToast }) {
  const mine = (db.complaints || []).filter(c => c.userId === session.id);
  const [form, setForm] = useState({ orderId: '', type: 'Commande non reçue', description: '', photo: '' });
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const onPhoto = async e => {
    const f = e.target.files?.[0]; if (!f) return;
    try { setBusy(true); const dataUrl = await fileToDataUrl(f); const path = await uploadPublicImage(dataUrl, 'livraison/reclamations'); set('photo', path); }
    catch (err) { setToast('Photo non envoyée : ' + (err?.message || 'réessayez.')); }
    setBusy(false); e.target.value = '';
  };
  const submit = () => {
    if (!form.description.trim()) { setToast('Décrivez votre réclamation.'); return; }
    const c = { id: uid(), userId: session.id, userName: user?.name || user?.email || 'Client', orderId: form.orderId, type: form.type, description: form.description.trim(), photos: form.photo ? [form.photo] : [], status: 'ouverte', createdAt: nowIso() };
    persist({ ...db, complaints: [c, ...(db.complaints || [])] });
    setForm({ orderId: '', type: 'Commande non reçue', description: '', photo: '' }); setToast('Réclamation envoyée à l’administration.');
  };
  return <>
    <div className="sp-hero"><div><small>RÉCLAMATIONS</small><h2>Mes réclamations</h2><p>Commande non reçue, incomplète, endommagée, incident de livraison ou de paiement : transmettez vos preuves et suivez les réponses.</p></div></div>
    <Section title="Nouvelle réclamation" icon={<LifeBuoy size={18} />}>
      <div className="sp-form">
        <div className="sp-form-2">
          <label>Commande concernée<select value={form.orderId} onChange={e => set('orderId', e.target.value)}><option value="">Sans commande précise</option>{orders.map(o => <option key={o.id} value={o.id}>{o.id} · {o.partnerName || o.pickupName || kindLabel(o.kind)}</option>)}</select></label>
          <label>Type de réclamation<select value={form.type} onChange={e => set('type', e.target.value)}>{['Commande non reçue', 'Commande incomplète', 'Commande endommagée', 'Retard de livraison', 'Paiement', 'QR code', 'Autre'].map(t => <option key={t}>{t}</option>)}</select></label>
        </div>
        <label>Description détaillée<textarea value={form.description} onChange={e => set('description', e.target.value)} placeholder="Décrivez précisément le problème…" /></label>
        <label className="sp-upload">Photo / preuve (facultatif)<input type="file" accept="image/*" onChange={onPhoto} />{form.photo && <div style={{ marginTop: 6 }}><img src={mediaSrc(form.photo)} alt="Preuve" style={{ maxHeight: 90, borderRadius: 8 }} /> <small>Photo envoyée dans Supabase Storage.</small></div>}</label>
        <button type="button" className="btn-primary" disabled={busy} onClick={submit}><LifeBuoy size={15} /> Envoyer la réclamation</button>
      </div>
    </Section>
    <Section title={`${mine.length} réclamation(s)`} icon={<History size={18} />}>
      {!mine.length && <Empty text="Aucune réclamation déposée." />}
      <div className="sp-list">{mine.map(c => <article key={c.id} className="sp-item">
        <div className="sp-item-top"><b>{c.type}{c.orderId ? ` · ${c.orderId}` : ''}</b><span className={`sp-chip ${['résolue', 'fermee', 'fermée'].includes(c.status) ? 'good' : 'warn'}`}>{c.status || 'ouverte'}</span></div>
        <small>{dt(c.createdAt)}</small>
        <p className="sp-hint" style={{ fontSize: 12, color: '#42526b' }}>{c.description}</p>
        {c.photos?.length > 0 && <div className="sp-row">{c.photos.map((p, i) => <img key={i} src={mediaSrc(p)} alt="Preuve" style={{ maxHeight: 80, borderRadius: 8 }} />)}</div>}
        {c.reply && <div className="sp-alert ok"><b>Réponse de l’administration :</b> {c.reply}{c.replyAt ? ` — ${dt(c.replyAt)}` : ''}</div>}
      </article>)}</div>
    </Section>
  </>;
}

function ClientNotifications(props) {
  return <><div className="sp-hero"><div><small>NOTIFICATIONS</small><h2>Mes notifications</h2><p>Commande acceptée, en préparation, livreur affecté, commande récupérée, colis en transit, arrivée, livraison confirmée, paiements, messages et réponses de l’administration.</p></div></div><NotificationList {...props} /></>;
}
