import { Link, NavLink } from 'react-router-dom';
import {
  Bell, Bike, ClipboardList, Heart, Home, LifeBuoy, LogOut, MessageCircle, Navigation, Package, PackageCheck,
  QrCode, ScanLine, ShieldCheck, ShoppingBag, Star, Store, Truck, UserRound, Wallet
} from 'lucide-react';
import { ROLE_LABEL, isPartnerRole } from './shared';
import { ClientSpace } from './client';
import { CourierSpace } from './courier';
import { PartnerSpace } from './partner';

const CLIENT_NAV = [
  ['/espace/client', 'Tableau de bord', Home], ['/espace/commandes', 'Mes commandes', ShoppingBag],
  ['/espace/colis-envoyes', 'Colis envoyés', Package], ['/espace/colis-a-recevoir', 'Colis à recevoir', PackageCheck],
  ['/espace/suivi', 'Suivi de ma livraison', Navigation], ['/espace/qr', 'Mes codes QR', QrCode],
  ['/espace/messages', 'Ma messagerie', MessageCircle], ['/espace/paiements', 'Mes paiements', Wallet],
  ['/espace/favoris', 'Mes favoris', Heart], ['/espace/evaluations', 'Mes évaluations', Star],
  ['/espace/reclamations', 'Mes réclamations', LifeBuoy], ['/espace/notifications-ciblees', 'Mes notifications', Bell],
  ['/espace/mon-profil', 'Mon profil', UserRound]
];
const COURIER_NAV = [
  ['/espace', 'Ma mission', Truck], ['/espace/livreur/scanner', 'Scanner QR', ScanLine],
  ['/espace/livreur/recuperation', 'Confirmation récupération', PackageCheck],
  ['/espace/livreur/livraison', 'Livraison en cours', Navigation],
  ['/espace/livreur/remise', 'Confirmation de remise', ShieldCheck],
  ['/espace/livreur/confirmations', 'Historique confirmations', ClipboardList],
  ['/espace/livreur/messages', 'Ma messagerie', MessageCircle], ['/espace/livreur/profil', 'Mon profil', UserRound]
];
const PARTNER_NAV = [
  ['/espace', 'Mon établissement', Store], ['/espace/partenaire/qr', 'QR codes des commandes', QrCode],
  ['/espace/partenaire/confirmations', 'Confirmations & historique', ClipboardList],
  ['/espace/partenaire/stock', 'Stock & disponibilité', Package],
  ['/espace/partenaire/messages', 'Ma messagerie', MessageCircle], ['/espace/partenaire/profil', 'Mon profil', UserRound]
];

export default function DeliverySpace(props) {
  const { page, session, user, logout } = props;
  const group = page.startsWith('client-') ? 'client' : page.startsWith('courier-') ? 'courier' : 'partner';
  const nav = group === 'client' ? CLIENT_NAV : group === 'courier' ? COURIER_NAV : PARTNER_NAV;
  const role = session?.role || 'client';
  const subtitle = group === 'client' ? 'Espace client' : group === 'courier' ? `Espace ${ROLE_LABEL[role] || 'livreur'}` : 'Espace partenaire';
  const initials = (user?.name || user?.businessName || user?.email || role).slice(0, 1).toUpperCase();
  return <main className="container workspace sp-shell">
    <div className="sp-head">
      <div className="sp-head-id">
        <div className="sp-avatar">{user?.avatar ? <img src={user.avatar} alt="" onError={e => { e.currentTarget.style.display = 'none'; }} /> : initials}</div>
        <div><small>{subtitle} · {ROLE_LABEL[role] || role}</small><h1>{page === 'client-dashboard' ? 'Mon espace Sérénité' : (nav.find(n => n[0] === currentPath(page))?.[1] || 'Mon espace')}</h1><p>{user?.name || user?.businessName || user?.email || user?.phone || ROLE_LABEL[role]}</p></div>
      </div>
      <div className="sp-head-actions">
        <Link to="/espace" className="btn-outline tiny"><Home size={14} /> Accueil espace</Link>
        <button type="button" className="btn-outline tiny" onClick={logout}><LogOut size={14} /> Se déconnecter</button>
      </div>
    </div>
    <div className="sp-grid">
      <aside className="sp-side">
        <div className="sp-side-profile">
          <div className="sp-avatar">{initials}</div>
          <div style={{ minWidth: 0 }}><b>{user?.name || user?.businessName || 'Mon compte'}</b><small>{ROLE_LABEL[role] || role} · {user?.status === 'approved' ? 'Validé' : user?.status || 'actif'}</small></div>
        </div>
        <nav className="sp-nav">{nav.map(([to, label, Icon]) => to === '/espace'
          ? <Link key={to} to={to}><Icon size={16} /> {label}</Link>
          : <NavLink key={to} to={to} className={({ isActive }) => isActive ? 'active' : ''}><Icon size={16} /> {label}</NavLink>)}</nav>
        <button type="button" className="btn-outline full" style={{ width: '100%' }} onClick={logout}><LogOut size={15} /> Se déconnecter</button>
      </aside>
      <div className="sp-mobile-nav">{nav.map(([to, label, Icon]) => <Link key={to} to={to} className={currentPath(page) === to ? 'active' : ''}><Icon size={14} /> {label}</Link>)}</div>
      <section className="sp-content">
        {group === 'client' && <ClientSpace {...props} />}
        {group === 'courier' && <CourierSpace {...props} />}
        {group === 'partner' && <PartnerSpace {...props} />}
      </section>
    </div>
  </main>;
}

function currentPath(page) {
  const map = {
    'client-dashboard': '/espace/client', 'client-orders': '/espace/commandes', 'client-parcels-sent': '/espace/colis-envoyes',
    'client-parcels-received': '/espace/colis-a-recevoir', 'client-tracking': '/espace/suivi', 'client-qr': '/espace/qr',
    'client-messages': '/espace/messages', 'client-payments': '/espace/paiements', 'client-favorites': '/espace/favoris',
    'client-reviews': '/espace/evaluations', 'client-complaints': '/espace/reclamations',
    'client-notifications': '/espace/notifications-ciblees', 'client-profile': '/espace/mon-profil',
    'courier-scanner': '/espace/livreur/scanner', 'courier-pickup': '/espace/livreur/recuperation',
    'courier-progress': '/espace/livreur/livraison', 'courier-drop': '/espace/livreur/remise',
    'courier-history': '/espace/livreur/confirmations', 'courier-messages': '/espace/livreur/messages',
    'courier-profile': '/espace/livreur/profil',
    'partner-qr': '/espace/partenaire/qr', 'partner-confirmations': '/espace/partenaire/confirmations',
    'partner-stock': '/espace/partenaire/stock', 'partner-messages': '/espace/partenaire/messages',
    'partner-profile': '/espace/partenaire/profil'
  };
  return map[page] || '/espace';
}
