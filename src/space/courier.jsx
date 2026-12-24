import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, Bike, Camera, CheckCircle2, Clock3, History, MapPin, MessageCircle, Navigation,
  PackageCheck, Phone, QrCode, ScanLine, ShieldCheck, Truck, Upload
} from 'lucide-react';
import {
  Section, Empty, QrDisplay, QrScannerBox, MessageCenter, OrderMini, money, nowIso, uid, dt, kindLabel,
  osLabel, orderTitle, orderTotal, parseGps, mapUrl, haversine, qrStepLabel, issueOrderQr,
  fileToDataUrl, mediaSrc, PLACEHOLDER
} from './shared';
import ProfileEditor from './profile';
import { qrValidate } from '../lib/qr';
import { uploadPublicImage } from '../lib/backend';

const isPickupReady = o => !!o.courierId && ['assigned', 'accepted', 'preparing', 'ready'].includes(o.status) && !o.pickupConfirmedAt;
const isDropReady = o => !!o.courierId && ['picked', 'delivering'].includes(o.status) && !o.deliveredAt;

export function CourierSpace(props) {
  switch (props.page) {
    case 'courier-scanner': return <CourierScanner {...props} />;
    case 'courier-pickup': return <CourierPickup {...props} />;
    case 'courier-progress': return <CourierProgress {...props} />;
    case 'courier-drop': return <CourierDrop {...props} />;
    case 'courier-history': return <CourierHistory {...props} />;
    case 'courier-messages': return <><div className="sp-hero"><div><small>MESSAGERIE LIVREUR</small><h2>Ma messagerie</h2><p>Échangez avec les clients, les établissements et l’assistance pendant vos missions.</p></div></div><MessageCenter {...props} role={props.session.role} /></>;
    case 'courier-profile': return <ProfileEditor {...props} />;
    default: return <CourierScanner {...props} />;
  }
}

function useMissions(user, orders) {
  return {
    mine: orders.filter(o => o.courierId === user.id),
    pickup: orders.filter(o => o.courierId === user.id && isPickupReady(o)),
    drop: orders.filter(o => o.courierId === user.id && isDropReady(o)),
    active: orders.filter(o => o.courierId === user.id && ['assigned', 'accepted', 'preparing', 'ready', 'picked', 'delivering'].includes(o.status))
  };
}

function useIncident({ user, db, persist, setToast }) {
  const report = async ({ o, type, note, file }) => {
    let photo = '';
    try { if (file) { const dataUrl = await fileToDataUrl(file); photo = await uploadPublicImage(dataUrl, 'livraison/incidents'); } } catch {}
    const c = { id: uid(), userId: user.id, userName: user.name || 'Livreur', role: 'courier', orderId: o?.id || '', type, description: note?.trim() || type, photos: photo ? [photo] : [], status: 'ouverte', createdAt: nowIso(), source: 'livreur' };
    persist({ ...db, complaints: [c, ...(db.complaints || [])] });
    setToast('Incident signalé à l’équipe Sérénité.');
  };
  return report;
}

async function performScan({ o, step, code, note, user, setResult, updateOrder, setToast }) {
  const res = await qrValidate({ code, entityType: 'delivery', entityId: o.id, step, note });
  if (!res?.ok) {
    const msg = res?.message || 'Code refusé.';
    setResult({ ok: false, message: msg, error: res?.error });
    setToast(msg);
    return res;
  }
  const at = nowIso();
  if (step === 'pickup') {
    updateOrder(o, 'delivering', { pickupConfirmedAt: at, pickupConfirmedBy: user.id, pickupConfirmedName: user.name || 'Livreur', qrPickup: res });
    setResult({ ok: true, step, order: { ...o, status: 'delivering', pickupConfirmedAt: at }, data: res });
    setToast(`Récupération confirmée à ${new Date(at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}.`);
  } else {
    updateOrder(o, 'delivered', { pickupConfirmedAt: o.pickupConfirmedAt || at, dropConfirmedAt: at, deliveredAt: at, deliveredBy: user.id, dropConfirmedBy: user.id, qrDrop: res });
    setResult({ ok: true, step, order: { ...o, status: 'delivered', deliveredAt: at }, data: res });
    setToast('Remise confirmée : livraison terminée.');
  }
  return res;
}

function ScanSuccess({ result, b }) {
  if (!result) return null;
  if (!result.ok) return <div className="sp-alert err"><b>Validation refusée :</b> {result.message}</div>;
  const o = result.order || {};
  const meta = result.data?.metadata || {};
  return <div className="sp-alert ok">
    <b><CheckCircle2 size={14} style={{ verticalAlign: -2 }} /> {result.step === 'pickup' ? 'Récupération confirmée' : 'Remise confirmée'} — {o.id}</b>
    <div style={{ marginTop: 6, color: '#1f6b4a' }}>{result.step === 'pickup' ? `Vous pouvez maintenant livrer à : ${o.address || 'adresse du destinataire'}` : 'La commande est clôturée. Les personnes concernées ont été notifiées.'}</div>
    {result.step === 'pickup' && <div className="sp-actions" style={{ marginTop: 8 }}><Link className="btn-primary tiny" to="/espace/livreur/livraison">Livraison en cours</Link><Link className="btn-outline tiny" to="/espace/livreur/confirmations">Historique</Link></div>}
  </div>;
}

function CourierScanner({ user, db, orders, updateOrder, persist, setToast }) {
  const m = useMissions(user, orders);
  const [selectedId, setSelectedId] = useState(() => (m.active[0]?.id || ''));
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const order = m.active.find(o => o.id === selectedId) || m.active[0];
  const step = order ? (['picked', 'delivering'].includes(order.status) ? 'drop' : 'pickup') : 'pickup';
  const submit = async code => {
    if (!order) { setToast('Aucune mission active.'); return; }
    setBusy(true);
    await performScan({ o: order, step, code, note: '', user, setResult, updateOrder, setToast });
    setBusy(false);
  };
  const meta = order ? (order.qrMeta?.[step]?.metadata || {}) : {};
  return <>
    <div className="sp-hero"><div><small>LIVREUR · SCANNER QR</small><h2>Scanner un QR code</h2><p>Scannez le QR du restaurant, commerçant, vendeur de gaz, expéditeur ou destinataire. La validation est effectuée par le serveur et liée à l’étape et à la mission.</p></div></div>
    <Section title="Ma mission active" icon={<Truck size={18} />}>
      {!m.active.length && <Empty text="Aucune mission active. Acceptez une mission depuis Mon espace pour scanner un QR."><Link to="/espace" className="btn-outline tiny">Mon espace</Link></Empty>}
      {m.active.length > 0 && <>
        <div className="sp-tabs" style={{ marginBottom: 10 }}>{m.active.map(o => <button key={o.id} type="button" className={order?.id === o.id ? 'on' : ''} onClick={() => { setSelectedId(o.id); setResult(null); }}>{o.id} · {kindLabel(o.kind)} · {osLabel(o.status)}</button>)}</div>
        {order && <div className="sp-grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))' }}>
          <div className="sp-item">
            <div className="sp-item-top"><b>{order.id} · {kindLabel(order.kind)}</b><span className="sp-chip brand">Étape : {qrStepLabel(step)}</span></div>
            <div className="sp-kv">
              <div><span>Établissement / expéditeur</span><b>{order.partnerName || order.pickupName || 'Client'}</b></div>
              <div><span>Destinataire</span><b>{order.recipient || '—'} {order.phone ? `· ${order.phone}` : ''}</b></div>
              <div><span>Produits / description</span><b>{orderTitle(order)}</b></div>
              <div><span>Dans le colis</span><b>{meta.quantities || orderTitle(order)}</b></div>
              <div><span>Instructions</span><b>{meta.instructions || order.instructions || '—'}</b></div>
              <div><span>Adresse de livraison</span><b>{order.address || '—'}</b></div>
              {(order.kind === 'gas' || meta.gas_weight) && <div><span>Gaz / échange</span><b>{meta.gas_brand || order.gasBrand || 'Gaz'} {meta.gas_weight || order.gasWeight || ''} · bouteilles vides à récupérer : {meta.empty_bottles || order.emptyBottles || 0}</b></div>}
            </div>
          </div>
          <div>
            <QrScannerBox key={order.id + step} onSubmit={submit} busy={busy} label={`QR de ${qrStepLabel(step)} — ${order.id}`} hint={step === 'pickup' ? 'Le client / restaurant / expéditeur présente le QR de récupération.' : 'Le client / destinataire présente le QR de remise.'} />
            <div style={{ marginTop: 8 }}><ScanSuccess result={result} /></div>
          </div>
        </div>}
      </>}
    </Section>
    <Section title="Raccourcis missions" icon={<QrCode size={18} />}>
      <div className="sp-actions">
        <Link className="btn-outline tiny" to="/espace/livreur/recuperation"><PackageCheck size={14} /> Confirmation de récupération</Link>
        <Link className="btn-outline tiny" to="/espace/livreur/livraison"><Navigation size={14} /> Livraison en cours</Link>
        <Link className="btn-outline tiny" to="/espace/livreur/remise"><ShieldCheck size={14} /> Confirmation de remise</Link>
        <Link className="btn-outline tiny" to="/espace/livreur/confirmations"><History size={14} /> Historique</Link>
      </div>
    </Section>
  </>;
}

function IncidentForm({ o, report, setToast }) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState('Produit manquant');
  const [note, setNote] = useState('');
  const [file, setFile] = useState(null);
  if (!open) return <button type="button" className="btn-outline tiny" onClick={() => setOpen(true)}><AlertTriangle size={13} /> Signaler un problème</button>;
  return <div className="sp-scan-box">
    <b style={{ fontSize: 12 }}>Signalement sur {o.id}</b>
    <div className="sp-form-2">
      <select value={type} onChange={e => setType(e.target.value)}>{['Produit manquant', 'Colis endommagé', 'Bouteille de gaz non conforme', 'Destinataire absent', 'Autre incident'].map(t => <option key={t}>{t}</option>)}</select>
      <input type="file" accept="image/*" onChange={e => setFile(e.target.files?.[0] || null)} />
    </div>
    <textarea value={note} onChange={e => setNote(e.target.value)} placeholder="Précisez le problème (produit manquant, état du colis…)" />
    <div className="sp-actions">
      <button type="button" className="btn-primary tiny" onClick={async () => { if (!note.trim()) { setToast('Décrivez le problème.'); return; } await report({ o, type, note, file }); setOpen(false); setNote(''); setFile(null); }}>Envoyer l’incident</button>
      <button type="button" className="btn-outline tiny" onClick={() => setOpen(false)}>Annuler</button>
    </div>
  </div>;
}

function CourierPickup({ user, db, orders, updateOrder, persist, setToast }) {
  const m = useMissions(user, orders);
  const [selectedId, setSelectedId] = useState(() => m.pickup[0]?.id || '');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const report = useIncident({ user, db, persist, setToast });
  const order = m.pickup.find(o => o.id === selectedId) || m.pickup[0];
  const submit = async code => {
    if (!order) return;
    setBusy(true);
    await performScan({ o: order, step: 'pickup', code, note: '', user, setResult, updateOrder, setToast });
    setBusy(false);
  };
  return <>
    <div className="sp-hero"><div><small>CONFIRMATION DE RÉCUPÉRATION</small><h2>Confirmer la prise en charge</h2><p>Vérifiez les produits, quantités et instructions, signalez un écart si nécessaire, puis validez avec le QR de récupération.</p></div></div>
    <Section title="Missions à récupérer" icon={<PackageCheck size={18} />}>
      {!m.pickup.length && <Empty text="Aucune récupération en attente."><Link to="/espace" className="btn-outline tiny">Retour à mes missions</Link></Empty>}
      {m.pickup.length > 0 && <>
        <div className="sp-tabs" style={{ marginBottom: 10 }}>{m.pickup.map(o => <button key={o.id} type="button" className={order?.id === o.id ? 'on' : ''} onClick={() => { setSelectedId(o.id); setResult(null); }}>{o.id} · {o.partnerName || kindLabel(o.kind)}</button>)}</div>
        {order && <div className="sp-grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))' }}>
          <div className="sp-item">
            <div className="sp-item-top"><b>{order.id}</b><span className="sp-chip warn">{osLabel(order.status)}</span></div>
            <div className="sp-kv">
              <div><span>Commerçant / expéditeur</span><b>{order.partnerName || order.pickupName || 'Client'}</b></div>
              <div><span>Adresse de récupération</span><b>{order.pickupAddress || '—'}</b></div>
              <div><span>Téléphone sur place</span><b>{order.pickupPhone || '—'}</b></div>
              <div><span>Total à encaisser / payer</span><b>{money(orderTotal(order))}</b></div>
            </div>
            <div style={{ marginTop: 8 }}><b style={{ fontSize: 12 }}>Produits / quantités</b>
              <div className="sp-list" style={{ marginTop: 6 }}>{(order.items || []).map((it, i) => <div key={i} className="sp-between" style={{ border: '1px solid #edf0f5', borderRadius: 10, padding: '7px 10px' }}><span style={{ fontSize: 12, color: '#24334c' }}>{it.name}</span><span className="sp-chip info">Qté {it.qty}</span></div>)}</div>
              {!(order.items || []).length && <p className="sp-hint">Aucun article détaillé — description : {order.parcelDescription || '—'}</p>}
            </div>
            <p className="sp-hint"><b>Instructions :</b> {order.qrMeta?.pickup?.metadata?.instructions || order.instructions || order.parcelDescription || 'Aucune instruction particulière.'}</p>
            {(order.kind === 'gas' || order.emptyBottles) && <div className="sp-alert info">Vérifiez le format et la quantité des bouteilles. Bouteilles vides à récupérer pour échange : <b>{order.emptyBottles || 0}</b>. Mettez à jour le stock chez le vendeur de gaz.</div>}
            <div className="sp-actions"><IncidentForm o={order} report={report} setToast={setToast} /><Link className="btn-outline tiny" to="/espace/messages"><MessageCircle size={13} /> Contacter l’établissement</Link></div>
          </div>
          <div>
            <QrScannerBox key={order.id} onSubmit={submit} busy={busy} label="QR de récupération" hint="Le restaurant, commerçant, vendeur de gaz ou expéditeur présente ce code." />
            <div style={{ marginTop: 8 }}><ScanSuccess result={result} /></div>
          </div>
        </div>}
      </>}
    </Section>
  </>;
}

function CourierProgress({ user, db, orders, updateOrder, setToast }) {
  const m = useMissions(user, orders);
  const list = [...m.drop, ...m.active.filter(o => ['picked', 'delivering'].includes(o.status) && o.deliveredAt && false)];
  const activeList = m.active.filter(o => ['picked', 'delivering'].includes(o.status));
  const [selectedId, setSelectedId] = useState(() => activeList[0]?.id || '');
  const [pos, setPos] = useState(null);
  const [busy, setBusy] = useState(false);
  const order = activeList.find(o => o.id === selectedId) || activeList[0];
  useEffect(() => { if (navigator.geolocation) navigator.geolocation.getCurrentPosition(p => setPos({ lat: p.coords.latitude, lng: p.coords.longitude }), () => {}, { enableHighAccuracy: true, timeout: 10000 }); }, [order?.id]);
  const dest = order ? parseGps(order.gps || order.address) : null;
  const distance = haversine(pos, dest);
  const eta = distance != null ? Math.max(3, Math.round(distance * 4)) : null;
  const arrival = o => { updateOrder(o, o.status, { arrivalReportedAt: nowIso() }); setToast('Arrivée signalée au client et à l’équipe Sérénité.'); };
  return <>
    <div className="sp-hero"><div><small>LIVRAISON EN COURS</small><h2>Livraison en cours</h2><p>Destination, instructions, itinéraire, distance restante, contact et QR de remise.</p></div></div>
    <Section title="Mes livraisons en cours" icon={<Navigation size={18} />}>
      {!activeList.length && <Empty text="Aucune livraison en cours."><Link to="/espace/livreur/recuperation" className="btn-outline tiny">Confirmer une récupération</Link></Empty>}
      {activeList.length > 0 && <>
        <div className="sp-tabs" style={{ marginBottom: 10 }}>{activeList.map(o => <button key={o.id} type="button" className={order?.id === o.id ? 'on' : ''} onClick={() => setSelectedId(o.id)}>{o.id} · {osLabel(o.status)}</button>)}</div>
        {order && <>
          <div className="sp-kv">
            <div><span>Destinataire</span><b>{order.recipient || '—'}</b></div>
            <div><span>Téléphone destinataire</span><b>{order.phone || '—'}</b></div>
            <div><span>Destination</span><b>{order.address || '—'}</b></div>
            <div><span>Point de récupération</span><b>{order.partnerName || order.pickupName || '—'}</b></div>
            <div><span>Instructions</span><b>{order.qrMeta?.drop?.metadata?.instructions || order.instructions || order.voice ? 'Vocal / instructions disponibles' : 'Aucune'}</b></div>
            <div><span>Distance restante estimée</span><b>{distance != null ? `${distance} km` : 'Position à actualiser'}</b></div>
            <div><span>ETA estimé</span><b>{eta ? `${eta} min` : '—'}</b></div>
            <div><span>Arrivée signalée</span><b>{order.arrivalReportedAt ? dt(order.arrivalReportedAt) : 'Non'}</b></div>
          </div>
          <div className="sp-compass" style={{ margin: '10px 0' }}><div><Navigation size={26} style={{ color: '#ed2637' }} /><div>{dest ? `Itinéraire vers ${dest.lat.toFixed(4)}, ${dest.lng.toFixed(4)}` : 'Adresse sans coordonnées GPS : utilisez le bouton itinéraire.'}<br /><small>Votre position : {pos ? `${pos.lat.toFixed(4)}, ${pos.lng.toFixed(4)}` : 'non partagée'}</small></div></div></div>
          {order.voice && <div className="voice-box"><b style={{ fontSize: 12 }}>Message vocal du client</b><audio controls src={order.voice} style={{ width: '100%', marginTop: 6 }} /></div>}
          <div className="sp-actions" style={{ marginTop: 10 }}>
            {mapUrl(order.gps || order.address) && <a className="btn-outline tiny" href={mapUrl(order.gps || order.address)} target="_blank" rel="noreferrer"><MapPin size={13} /> Itinéraire</a>}
            {order.phone && <a className="btn-outline tiny" href={`tel:${order.phone}`}><Phone size={13} /> Appeler le destinataire</a>}
            {order.pickupPhone && <a className="btn-outline tiny" href={`tel:${order.pickupPhone}`}><Phone size={13} /> Appeler l’établissement</a>}
            <Link className="btn-outline tiny" to="/espace/messages"><MessageCircle size={13} /> Messagerie</Link>
            <button type="button" className="btn-outline tiny" disabled={!!order.arrivalReportedAt} onClick={() => arrival(order)}><CheckCircle2 size={13} /> {order.arrivalReportedAt ? 'Arrivée signalée' : 'Signaler mon arrivée'}</button>
            <Link className="btn-primary tiny" to="/espace/livreur/remise"><QrCode size={13} /> Scanner le QR de remise</Link>
          </div>
        </>}
      </>}
    </Section>
  </>;
}

function CourierDrop({ user, db, orders, updateOrder, persist, setToast }) {
  const m = useMissions(user, orders);
  const list = m.drop;
  const [selectedId, setSelectedId] = useState(() => list[0]?.id || '');
  const [result, setResult] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const report = useIncident({ user, db, persist, setToast });
  const order = list.find(o => o.id === selectedId) || list[0];
  const submit = async code => {
    if (!order) return;
    if (!order.pickupConfirmedAt) { setResult({ ok: false, message: 'La récupération n’est pas encore confirmée pour cette mission. Scannez d’abord le QR de récupération.' }); return; }
    setBusy(true);
    await performScan({ o: order, step: 'drop', code, note, user, setResult, updateOrder, setToast });
    setBusy(false);
  };
  return <>
    <div className="sp-hero"><div><small>CONFIRMATION DE REMISE</small><h2>Confirmer la remise</h2><p>Scannez le QR du client ou du destinataire, vérifiez la commande et la récupération confirmée, ajoutez une observation si besoin puis terminez la livraison.</p></div></div>
    <Section title="Remises en attente" icon={<ShieldCheck size={18} />}>
      {!list.length && <Empty text="Aucune remise en attente."><Link to="/espace/livreur/livraison" className="btn-outline tiny">Livraison en cours</Link></Empty>}
      {list.length > 0 && <>
        <div className="sp-tabs" style={{ marginBottom: 10 }}>{list.map(o => <button key={o.id} type="button" className={order?.id === o.id ? 'on' : ''} onClick={() => { setSelectedId(o.id); setResult(null); }}>{o.id} · {osLabel(o.status)}</button>)}</div>
        {order && <div className="sp-grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))' }}>
          <div className="sp-item">
            <div className="sp-item-top"><b>{order.id}</b><span className="sp-chip warn">{osLabel(order.status)}</span></div>
            <div className="sp-kv">
              <div><span>Destinataire</span><b>{order.recipient || '—'}</b></div>
              <div><span>Adresse</span><b>{order.address || '—'}</b></div>
              <div><span>Produits / description</span><b>{orderTitle(order)}</b></div>
              <div><span>Montant</span><b>{money(orderTotal(order))}</b></div>
              <div><span>Récupération confirmée</span><b>{order.pickupConfirmedAt ? dt(order.pickupConfirmedAt) : 'Non confirmée'}</b></div>
              <div><span>État</span><b>{order.pickupConfirmedAt ? <span className="sp-chip good">Prêt pour remise</span> : <span className="sp-chip bad">Récupération à confirmer</span>}</b></div>
            </div>
            {!order.pickupConfirmedAt && <div className="sp-alert warn">La récupération doit d’abord être confirmée par QR code. <Link to="/espace/livreur/recuperation" style={{ textDecoration: 'underline' }}>Confirmer la récupération</Link></div>}
            <label className="sp-form" style={{ marginTop: 8 }}><span style={{ fontSize: 11, fontWeight: 800, color: '#42526b' }}>Observation (facultatif)</span><textarea value={note} onChange={e => setNote(e.target.value)} placeholder="Ex. remis en main propre, gardien, boîte…" /></label>
            <div className="sp-actions"><IncidentForm o={order} report={report} setToast={setToast} /></div>
          </div>
          <div>
            <QrScannerBox key={order.id} onSubmit={submit} busy={busy} label="QR de remise (client / destinataire)" hint="Le client ou le destinataire présente son code de remise." />
            <div style={{ marginTop: 8 }}><ScanSuccess result={result} /></div>
          </div>
        </div>}
      </>}
    </Section>
  </>;
}

function CourierHistory({ user, orders, db }) {
  const done = orders.filter(o => o.courierId === user.id && (o.pickupConfirmedAt || o.deliveredAt || ['delivered', 'cancelled'].includes(o.status)));
  const incidents = (db.complaints || []).filter(c => c.userId === user.id && c.source === 'livreur');
  return <>
    <div className="sp-hero"><div><small>HISTORIQUE DES CONFIRMATIONS</small><h2>Mes confirmations</h2><p>Récupérations et livraisons confirmées, dates et heures, numéros de commande et incidents.</p></div></div>
    <Section title={`${done.length} mission(s)`} icon={<History size={18} />}>
      {!done.length && <Empty text="Aucune confirmation enregistrée pour le moment." />}
      <div className="sp-list">{done.map(o => <article key={o.id} className="sp-item">
        <div className="sp-item-top"><b>{o.id} · {kindLabel(o.kind)}</b><span className={`sp-chip ${o.status === 'delivered' ? 'good' : o.status === 'cancelled' ? 'bad' : 'warn'}`}>{osLabel(o.status)}</span></div>
        <small>{orderTitle(o)} · {o.partnerName || o.pickupName || ''}</small>
        <div className="sp-kv">
          <div><span>Récupération confirmée</span><b>{o.pickupConfirmedAt ? dt(o.pickupConfirmedAt) : '—'}</b></div>
          <div><span>Remise confirmée</span><b>{o.deliveredAt || o.dropConfirmedAt ? dt(o.deliveredAt || o.dropConfirmedAt) : '—'}</b></div>
          <div><span>Destinataire</span><b>{o.recipient || '—'}</b></div>
          <div><span>Montant</span><b>{money(orderTotal(o))}</b></div>
          <div><span>Code récupération</span><b>{o.qrMeta?.pickupCode || o.pickupQr || '—'}</b></div>
          <div><span>Code remise</span><b>{o.qrMeta?.dropCode || o.dropQr || '—'}</b></div>
        </div>
        {o.qrDrop?.validation_note && <small>Observation : {o.qrDrop.validation_note}</small>}
      </article>)}</div>
    </Section>
    <Section title="Incidents signalés" icon={<AlertTriangle size={18} />}>
      {!incidents.length && <Empty text="Aucun incident signalé." />}
      <div className="sp-list">{incidents.map(c => <article key={c.id} className="sp-item">
        <div className="sp-item-top"><b>{c.type} · {c.orderId}</b><span className={`sp-chip ${c.status === 'résolue' ? 'good' : 'warn'}`}>{c.status}</span></div>
        <small>{dt(c.createdAt)}</small><p className="sp-hint" style={{ fontSize: 12 }}>{c.description}</p>
        {c.photos?.[0] && <img src={mediaSrc(c.photos[0])} alt="Preuve" style={{ maxHeight: 100, borderRadius: 8 }} />}
      </article>)}</div>
    </Section>
  </>;
}
