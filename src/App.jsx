import { useEffect, useMemo, useState, useRef } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Bell, Bike, Check, CircleAlert, ChevronRight, ClipboardList, Clock3, CreditCard, Download, FileImage, Home, LogOut, MapPin, Mic, Package, Plus, QrCode, Search, ShieldCheck, ShoppingCart, Store, Trash2, UserRound, Utensils, Wallet, X, Navigation, LockKeyhole, Menu, Settings, History, BarChart3, Megaphone, ImagePlus, Pencil, Eye, EyeOff, Pill, ShoppingBag, Phone } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { hydrateShared, persistShared, saveSharedState, subscribeSharedState, subscribeBroadcasts, fetchActiveBroadcasts, uploadPrivateFiles, fetchUnseenBroadcasts, loadStoredBroadcasts, storeBroadcast, resolveBroadcastImage, uploadPublicImage, mediaPublicUrl, removeMediaPaths, fetchUserNotifications, subscribeUserNotifications, markUserNotificationRead, normalizeUserNotification, userNotificationSeen, markUserNotificationsSeen, deleteUserNotification } from './lib/backend';
import BroadcastOverlay from './BroadcastOverlay';
import { requestNotificationPermission, registerPushDevice } from './lib/push';
import { supabase, hasSupabase } from './supabase';
import './styles/index.css';
import { SmartSelect, SmartUpload } from './fields';
import DeliverySpace from './space';
import { authUids } from './space/shared';
import { qrIssue } from './lib/qr';
import './styles/space.css';

const DB_KEY='serenity_livraison_demo_v4';
const SESSION_KEY='serenity_livraison_demo_session_v4';
const ONBOARDING_KEY='serenity_seen_v4';
const INSTALL_PROMPT_AFTER_ONBOARDING_KEY='serenity_install_prompt_after_onboarding_v4';
const HERO_DEFAULT_IMAGE='/assets/illustrations/accueil-principale.png';
const HERO_DEFAULT_SLIDE_SECONDS=3;
const money=v=>`${Number(v||0).toLocaleString('fr-FR')} FCFA`;
const uid=()=>crypto.randomUUID?.()||`${Date.now()}-${Math.random().toString(36).slice(2)}`;
const now=()=>new Date().toISOString();
const placeholder='/assets/products/product-placeholder.jpg';
const GAS_BRANDS=['Sodigaz','TotalEnergies','Pétro Ivoire','Oryx Gaz','Shell Gaz','Tradex Gaz','Ziza Gaz','B Faso Gaz','Autre'];
const GAS_WEIGHTS=['6 kg','10 kg','13 kg','35 kg'];
function parsePoint(value){
 if(!value)return null;
 if(typeof value==='object'&&Number.isFinite(value.lat)&&Number.isFinite(value.lng))return value;
 const nums=String(value).match(/-?\d+(?:\.\d+)?/g);
 return nums&&nums.length>=2?{lat:Number(nums[0]),lng:Number(nums[1])}:null;
}

function isPwaInstalled(){if(typeof window==='undefined')return false;return Boolean(window.matchMedia?.('(display-mode: standalone)').matches||window.matchMedia?.('(display-mode: fullscreen)').matches||window.navigator.standalone===true||document.referrer?.startsWith('android-app://'))}
function getThemeColorForRoute(pathname){if(pathname==='/accueil'||pathname==='/connexion'||pathname==='/inscription'||pathname==='/admin')return '#ed2637';return '#ffffff'}

const seed=()=>({
  admin:null, users:[], announcements:[], gasBrands:GAS_BRANDS, partners:[], products:[], orders:[], notifications:[], settings:{pricingMode:'fixed',fixedFee:0,baseFee:0,perKm:0,service24:true,zones:[],paymentMethods:['SassPay','Espèces'],autoAssign:true}, audit:[]
});

function readDB(){try{const d={...seed(),...JSON.parse(localStorage.getItem(DB_KEY)||'{}')};d.announcements=d.announcements||[];d.partners=(d.partners||[]).map(p=>({...p,paymentLabel:['Wave','Orange Money','Moov Money'].includes(p.paymentLabel)?'SassPay':p.paymentLabel}));d.settings={...seed().settings,...d.settings,paymentMethods:['SassPay','Espèces']};return d}catch{return seed()}}
function saveDB(d){localStorage.setItem(DB_KEY,JSON.stringify(d));persistShared('livraison','db',d)}
async function passwordHash(password,saltHex){const salt=saltHex?Uint8Array.from(saltHex.match(/.{1,2}/g).map(x=>parseInt(x,16))):crypto.getRandomValues(new Uint8Array(16));const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt,iterations:180000,hash:'SHA-256'},key,256);const hash=Array.from(new Uint8Array(bits)).map(x=>x.toString(16).padStart(2,'0')).join('');return {hash,salt:Array.from(salt).map(x=>x.toString(16).padStart(2,'0')).join('')}}
function kindLabel(kind){return kind==='parcel'?'Colis':kind==='meal'?'Repas':kind==='gas'?'Gaz':kind==='tricycle'?'Tricycle':'Commande'}
function statusLabel(s){return ({new:'Nouvelle',accepted:'Acceptée',preparing:'En préparation',ready:'Prête à récupérer',assigned:'Livreur attribué',picked:'Récupérée',delivering:'En cours de livraison',delivered:'Livrée',cancelled:'Annulée',pending:'En attente de validation',approved:'Approuvé',rejected:'Refusé',suspended:'Suspendu',postponed:'Reportée'})[s]||s}
function roleLabel(r){return ({client:'Client',courier:'Livreur',restaurant:'Restaurant',merchant:'Commerçant',pharmacy:'Pharmacie',gas_seller:'Vendeur de gaz',tricycle_driver:'Chauffeur tricycle',other:'Autre',admin:'Administration'})[r]||r}
const roleOptions=[['client','Client','Commander un repas ou envoyer un colis'],['courier','Livreur','Effectuer des missions de livraison'],['restaurant','Restaurant','Recevoir les commandes et gérer les menus'],['merchant','Commerçant','Proposer des produits à livrer'],['pharmacy','Pharmacie','Publier des médicaments et produits'],['gas_seller','Vendeur de gaz','Vendre du gaz et recevoir des commandes'],['tricycle_driver','Chauffeur tricycle','Recevoir des demandes de transport par tricycle'],['other','Autre','Présenter et gérer votre activité']];
// Une publication partenaire n'est visible du public qu'après validation de l'administration.
const productVisible=p=>Boolean(p)&&p.available!==false&&(!p.status||p.status==='approved');
function nearestCourier(db,point){if(!point)return null;const coords=typeof point==='string'?point.split(',').map(Number):[point.lat,point.lng];if(coords.length<2||coords.some(n=>!Number.isFinite(n)))return null;const [lat,lng]=coords;const busy=new Set(db.orders.filter(o=>o.courierId&&['assigned','accepted','preparing','ready'].includes(o.status)).map(o=>o.courierId));const distance=(a,b)=>{const r=Math.PI/180,dLat=(b.lat-a.lat)*r,dLng=(b.lng-a.lng)*r,x=Math.sin(dLat/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dLng/2)**2;return 6371*2*Math.atan2(Math.sqrt(x),Math.sqrt(1-x))};return db.users.filter(u=>u.role==='courier'&&u.status==='approved'&&u.isAvailable!==false&&!busy.has(u.id)&&u.lastLocation&&Number.isFinite(u.lastLocation.lat)&&Number.isFinite(u.lastLocation.lng)).map(u=>({...u,distance:distance({lat,lng},u.lastLocation)})).sort((a,b)=>a.distance-b.distance)[0]||null;}

function Root(){return <BrowserRouter><App/></BrowserRouter>}

function App(){
 const [db,setDb]=useState(readDB);
 const [session,setSession]=useState(()=>{try{return JSON.parse(localStorage.getItem(SESSION_KEY)||'null')}catch{return null}});
 const [toast,setToast]=useState('');
 const [broadcasts,setBroadcasts]=useState(()=>loadStoredBroadcasts('livraison').filter(r=>r?.kind!=='ad'));
 const [userNotifs,setUserNotifs]=useState([]);
 const [bannerRows,setBannerRows]=useState([]);
 const [broadcastOpen,setBroadcastOpen]=useState(false);
 const [adminAds,setAdminAds]=useState([]); const [cart,setCart]=useState([]); const [search,setSearch]=useState(''); const [category,setCategory]=useState('Tout'); const [deferredPrompt,setDeferredPrompt]=useState(null); const [installed,setInstalled]=useState(isPwaInstalled); const [showOnboardingInstallModal,setShowOnboardingInstallModal]=useState(false);
 const nav=useNavigate(); const location=useLocation();
 const sessionEmail=(session?.email||'').toLowerCase();
 const matchedUser=session?.role==='admin'?null:(
   db.users.find(x=>x.id===session?.id)
   ||(session?.supabaseUserId?db.users.find(x=>x.supabaseUserId===session.supabaseUserId||x.id===session.supabaseUserId):null)
   ||(sessionEmail?db.users.find(x=>(x.email||'').toLowerCase()===sessionEmail&&(!x.role||x.role===session.role)):null)
 );
 // Repli immédiat : un compte connecté ne doit jamais être déclaré « introuvable »
 // pendant la synchronisation serveur ou après validation par l'administration.
 const fallbackUser=session?({
   id:session.id||session.supabaseUserId,supabaseUserId:session.supabaseUserId||null,
   email:session.email||'',name:session.name||session.email||'',role:session.role,
   status:session.status||(session.role==='client'||session.role==='admin'?'approved':'pending'),
   createdAt:now()
 }):null;
 const user=session?.role==='admin'?(db.admin||fallbackUser):(matchedUser||fallbackUser);
 const persist=next=>{setDb(next);saveDB(next)};
 const notify=(message,recipients=[])=>{const n={id:uid(),message,createdAt:now(),read:false,recipients};setDb(current=>{const next={...current,notifications:[n,...current.notifications]};saveDB(next);return next});setToast(message)};

 useEffect(()=>{
   let active=true;
   const mergeRemote=next=>{
     setDb(current=>{
       const currentUsers=current.users||[];
       const remoteUsers=next.users||[];
       const sbId=session?.supabaseUserId;
       const email=(session?.email||'').toLowerCase();
       const own=currentUsers.find(u=>(session?.id&&u.id===session.id)||(sbId&&(u.supabaseUserId===sbId||u.id===sbId))||(email&&(u.email||'').toLowerCase()===email));
       if(!own) return next;
       const already=remoteUsers.some(u=>u.id===own.id||(own.supabaseUserId&&u.supabaseUserId===own.supabaseUserId)||(own.email&&(u.email||'').toLowerCase()===(own.email||'').toLowerCase()));
       if(already) return next;
       const currentPartners=current.partners||[];
       const remotePartners=next.partners||[];
       const ownPartner=own.partnerId?currentPartners.find(p=>p.id===own.partnerId):null;
       const partners=ownPartner&&!remotePartners.some(p=>p.id===ownPartner.id)?[...remotePartners,ownPartner]:remotePartners;
       const merged={...next,users:[own,...remoteUsers],partners};
       try{saveSharedState('livraison','db',merged)}catch{}
       return merged;
     });
   };
   hydrateShared('livraison',[['db',null,next=>{if(active&&next&&typeof next==='object')mergeRemote(next)}]]);
   const off=subscribeSharedState('livraison','db',next=>{if(active&&next&&typeof next==='object')mergeRemote(next)});
   return()=>{active=false;off()};
 },[]);
 useEffect(()=>{if(toast){const t=setTimeout(()=>setToast(''),3200);return()=>clearTimeout(t)}},[toast]);
 useEffect(()=>{
   if(!hasSupabase) return;
   let active=true;
   const loadAds=async()=>{
     const rows=await fetchActiveBroadcasts('livraison',user?.role||'client');
     if(!active) return;
     setAdminAds((rows||[]).filter(r=>r.kind==='ad').map(r=>({id:`admin-ad-${r.id}`,title:r.title||'',description:r.body||'',image:resolveBroadcastImage(r.image_path)||'',link:r.target_url||'',kind:'ad',created_at:r.created_at})));
   };
   loadAds();
   const channel=supabase.channel('serenity-livraison-ads-live')
     .on('postgres_changes',{event:'*',schema:'public',table:'admin_broadcasts'},loadAds)
     .subscribe();
   return()=>{active=false;supabase.removeChannel(channel)};
 },[user?.role]);
 useEffect(()=>{
   const role = user?.role || 'client';
   const sendSystemNotification = row => {
     try {
       if ('Notification' in window && Notification.permission === 'granted') {
         const reg = navigator.serviceWorker?.ready;
         const payload = { body: row.body || '', icon: '/assets/pwa/icon-192.png', badge: '/assets/pwa/icon-192.png', tag: row.id || 'serenity-broadcast', renotify: true, data: { url: '/notifications' } };
         if (reg) reg.then(r => r.showNotification(row.title || 'Sérénité Livraison', payload)).catch(() => new Notification(row.title || 'Sérénité Livraison', payload));
         else new Notification(row.title || 'Sérénité Livraison', payload);
       }
     } catch {}
   };
   const show = row => {
     if (!row || row.kind === 'ad') return;
     const msg = (row.title ? row.title + ' : ' : '') + (row.body || 'Nouvelle notification');
     setBroadcasts(storeBroadcast('livraison', row));
     setBannerRows([row]);
     setBroadcastOpen(true);
     registerPushDevice('livraison');
     notify(msg);
     sendSystemNotification(row);
   };
   const off = subscribeBroadcasts('livraison', role, show);
   fetchUnseenBroadcasts('livraison', role).then(rows => {
     const fresh = (rows || []).filter(r => r && r.kind !== 'ad');
     if (!fresh.length) return;
     fresh.forEach(r => storeBroadcast('livraison', r));
     setBroadcasts(loadStoredBroadcasts('livraison').filter(r => r?.kind !== 'ad'));
     show(fresh[0]);
   }).catch(() => {});
   return off;
 },[user?.role]);
  // Notifications ciblées utilisateur (approbation de candidature, message individuel admin).
  const userUid = session?.supabaseUserId || null;
  useEffect(()=>{
    if(!hasSupabase||!userUid){setUserNotifs([]);return}
    let active=true;
    const showTargeted=row=>{
      const norm=normalizeUserNotification(row,'livraison');
      setUserNotifs(prev=>[norm,...prev.filter(n=>n.id!==norm.id)]);
      setBannerRows([norm]);
      setBroadcastOpen(true);
      setToast((norm.title?norm.title+' : ':'')+(norm.body||''));
      try{
        if('Notification' in window&&Notification.permission==='granted'){
          const payload={body:norm.body||'',icon:'/assets/pwa/icon-192.png',badge:'/assets/pwa/icon-192.png',tag:norm.id||'serenity-user-notif',renotify:true,data:{url:'/notifications'}};
          const reg=navigator.serviceWorker?.ready;
          if(reg)reg.then(r=>r.showNotification(norm.title||'Sérénité Livraison',payload)).catch(()=>new Notification(norm.title||'Sérénité Livraison',payload));
          else new Notification(norm.title||'Sérénité Livraison',payload);
        }
      }catch{}
    };
    fetchUserNotifications(userUid).then(list=>{
      if(!active)return;
      setUserNotifs(list.map(r=>normalizeUserNotification(r,'livraison')));
      const fresh=list.find(r=>!r.read_at&&!userNotificationSeen('livraison',r.id));
      if(fresh){markUserNotificationsSeen('livraison',[fresh.id]);showTargeted(fresh)}
    }).catch(()=>{});
    const off=subscribeUserNotifications(userUid,row=>{markUserNotificationsSeen('livraison',[row.id]);showTargeted(row)});
    return()=>{active=false;off()};
  },[userUid]);
  const readUserNotif=async id=>{
    if(!id)return;
    setUserNotifs(prev=>prev.map(n=>n.id===id?{...n,read_at:n.read_at||new Date().toISOString()}:n));
    try{await markUserNotificationRead(id)}catch{}
  };
  const removeUserNotif=async id=>{
    if(!id)return;
    setUserNotifs(prev=>prev.filter(n=>n.id!==id));
    setBannerRows(prev=>prev.filter(n=>n.id!==id));
    try{await deleteUserNotification(id)}catch{}
  };
  // Synchronisation de l'accès métier Livraison (déblocage après approbation admin)
  useEffect(()=>{
   if(!hasSupabase) return;
   supabase.auth.getSession().then(({data})=>{
     const su=data?.session?.user;
     if(!su) return;
     setSession(prev=>{
       if(!prev||prev.supabaseUserId===su.id) return prev;
       const next={...prev,supabaseUserId:su.id};
       try{localStorage.setItem(SESSION_KEY,JSON.stringify(next))}catch{}
       return next;
     });
   }).catch(()=>{});
 },[]);
 useEffect(()=>{
   const sbId=session?.supabaseUserId;
   if(!hasSupabase||!sbId) return;
   let active=true;
   const sync=async()=>{
     try{
       const {data:{session:sbSession}}=await supabase.auth.getSession();
       const authUser=sbSession?.user;
       if(!active||!authUser) return;
       const {data}=await supabase.rpc('get_my_account_access');
       if(!active||!data) return;
       const rawRole=data.partner_role||data.role||null;
       const serverRole=rawRole==='customer'?'client':rawRole;
       let serverStatus=data.approval||data.profile_approval||data.partner_status||data.nettoyage_status||data.driver_status||null;
       if(!serverStatus&&data.allowed_pro_access) serverStatus='approved';
       if(!serverStatus&&(serverRole==='client'||serverRole==='admin')) serverStatus='approved';
       if(serverRole){
         setSession(prev=>{
           if(!prev) return prev;
           const nextStatus=serverStatus||prev.status;
           if(prev.role===serverRole&&prev.status===nextStatus&&prev.supabaseUserId===sbId&&(!authUser.email||prev.email)) return prev;
           const next={...prev,role:serverRole,status:nextStatus,supabaseUserId:sbId,email:prev.email||(authUser.email||'').toLowerCase()};
           try{localStorage.setItem(SESSION_KEY,JSON.stringify(next))}catch{}
           return next;
         });
       }
       const email=(authUser.email||'').toLowerCase();
       const displayName=authUser.user_metadata?.full_name||authUser.user_metadata?.name||'';
       const partnerRoles=['restaurant','merchant','pharmacy','other','gas_seller'];
       const matches=u=>u.supabaseUserId===sbId||u.id===sbId||(email&&(u.email||'').toLowerCase()===email);
       setDb(current=>{
         let changed=false;
         let users=current.users.map(u=>{
           if(!matches(u)) return u;
           const patch={};
           if(serverStatus&&u.status!==serverStatus) patch.status=serverStatus;
           if(!u.supabaseUserId) patch.supabaseUserId=sbId;
           if(serverRole && serverRole!=='admin' && u.role!==serverRole) patch.role=serverRole;
           if(!u.email&&email) patch.email=email;
           if(!u.name&&displayName) patch.name=displayName;
           if(Object.keys(patch).length){changed=true;return{...u,...patch}}
           return u;
         });
         let target=users.find(matches);
         const effectiveRole=(serverRole&&serverRole!=='admin')?serverRole:(target?.role||serverRole||'client');
         if(!target){
           const newPartnerId=partnerRoles.includes(effectiveRole)?uid():null;
           target={id:sbId,supabaseUserId:sbId,email,phone:authUser.phone||'',name:displayName||email||'Compte Sérénité',role:effectiveRole,status:serverStatus||'pending',partnerId:newPartnerId,createdAt:now()};
           users=[target,...users];changed=true;
         }
         const owners=new Set(users.filter(matches).map(u=>u.id));
         let partners=current.partners.map(p=>{
           if(!owners.has(p.ownerId)) return p;
           const patch={};
           if(serverStatus&&p.status!==serverStatus) patch.status=serverStatus;
           if(serverRole && serverRole!=='admin' && p.role!==serverRole) patch.role=serverRole;
           if(!Object.keys(patch).length) return p;
           changed=true;return{...p,...patch};
         });
         const ownerPartner=partners.find(p=>owners.has(p.ownerId));
         if(partnerRoles.includes(effectiveRole)&&!ownerPartner){
           const newPartnerId=target.partnerId||uid();
           if(target.partnerId!==newPartnerId){users=users.map(u=>u.id===target.id?{...u,partnerId:newPartnerId}:u);target={...target,partnerId:newPartnerId};}
           partners=[{id:newPartnerId,ownerId:target.id,role:effectiveRole,name:displayName||target.name||target.email||roleLabel(effectiveRole),category:roleLabel(effectiveRole),description:'',address:'',city:'',phone:target.phone||'',whatsapp:target.phone||'',email,paymentPhone:'',paymentLabel:'SassPay',...(effectiveRole==='gas_seller'?{gasBrands:[],gasWeights:[],gasPrices:{},gasStock:0,gasAvailable:true,gasLocation:'',gps:'',latitude:null,longitude:null}:{}),status:serverStatus||'pending',image:'/assets/restaurants/restaurant-cover-placeholder.jpg',createdAt:now()},...partners];
           changed=true;
         } else if(ownerPartner&&ownerPartner.role!==effectiveRole&&ownerPartner.status===serverStatus&&!changed){
           // rôle déjà à jour, aucun changement
         }
         if(!changed) return current;
         const next={...current,users,partners};
         try{localStorage.setItem(DB_KEY,JSON.stringify(next))}catch{}
         try{saveSharedState('livraison','db',next)}catch{}
         return next;
       });
     }catch{}
   };
   sync();
   const channel=supabase.channel('serenity-livraison-access-'+sbId)
     .on('postgres_changes',{event:'*',schema:'public',table:'partner_applications'},sync)
     .on('postgres_changes',{event:'*',schema:'public',table:'profiles'},sync)
     .on('postgres_changes',{event:'*',schema:'public',table:'user_roles'},sync)
     .subscribe();
   const onVisible=()=>{if(document.visibilityState==='visible')sync()};
   window.addEventListener('focus',onVisible);
   document.addEventListener('visibilitychange',onVisible);
   return()=>{active=false;supabase.removeChannel(channel);window.removeEventListener('focus',onVisible);document.removeEventListener('visibilitychange',onVisible)};
 },[session?.supabaseUserId]);
  // Génération automatique des QR serveur (récupération + remise) dès qu'un livreur est affecté.
  useEffect(()=>{
    if(!hasSupabase) return;
    let cancelled=false;
    const ensure=async()=>{
      if(!session?.supabaseUserId) return;
      const list=db.orders||[];
      for(const o of list){
        if(!o.courierId||!['assigned','accepted','preparing','ready','picked','delivering'].includes(o.status)) continue;
        if(o.qrMeta?.courierId===o.courierId&&o.qrMeta?.pickup?.code&&o.qrMeta?.drop?.code) continue;
        if(o.qrMeta?.failedFor===o.courierId&&Date.now()-(o.qrMeta?.failedAt||0)<60000) continue;
        const partner=db.partners.find(p=>p.id===o.partnerId);
        const recipient=(db.users||[]).find(u=>u.id!==o.customerId&&u.phone&&o.phone&&String(u.phone).replace(/\D/g,'').slice(-8)===String(o.phone).replace(/\D/g,'').slice(-8));
        const uids=authUids(db,[o.customerId,partner?.ownerId,o.courierId,recipient?.id]);
        const metadata={order_id:o.id,kind:o.kind,partner_name:o.partnerName||o.pickupName||partner?.name||'',items:(o.items||[]).map(i=>({name:i.name,qty:i.qty,price:i.price})),quantities:(o.items||[]).map(i=>`${i.qty} × ${i.name}`).join(', '),instructions:o.instructions||o.parcelDescription||'',pickup_address:o.pickupAddress||partner?.address||'',delivery_address:o.address||'',recipient:o.recipient||'',recipient_phone:o.phone||'',partner_phone:o.pickupPhone||partner?.phone||'',empty_bottles:o.emptyBottles||0,gas_brand:o.gasBrand||'',gas_weight:o.gasWeight||'',target_url:'/espace/qr',notify_uids:uids.map(id=>({uid:id}))};
        const base={entityType:'delivery',entityId:o.id,scannerIds:authUids(db,[o.courierId]),allowedRoles:['courier','tricycle_driver'],metadata,notifyUsers:uids};
        const pickup=await qrIssue({...base,step:'pickup',expiresMinutes:720,label:`Récupération ${o.id}`});
        const drop=await qrIssue({...base,step:'drop',expiresMinutes:1440,label:`Remise ${o.id}`});
        if(cancelled) return;
        const ok=Boolean(pickup?.ok||drop?.ok);
        const qrMeta={courierId:o.courierId,issuedAt:now(),
          pickup:pickup?.ok?{id:pickup.id,code:pickup.code,expires_at:pickup.expires_at,status:'active',label:`Récupération ${o.id}`,step:'pickup',entity_id:o.id,metadata}:{...(o.qrMeta?.pickup||{}),error:pickup?.message||pickup?.error},
          drop:drop?.ok?{id:drop.id,code:drop.code,expires_at:drop.expires_at,status:'active',label:`Remise ${o.id}`,step:'drop',entity_id:o.id,metadata}:{...(o.qrMeta?.drop||{}),error:drop?.message||drop?.error},
          pickupCode:pickup?.ok?pickup.code:o.qrMeta?.pickupCode,dropCode:drop?.ok?drop.code:o.qrMeta?.dropCode,
          ...(ok?{}:{failedFor:o.courierId,failedAt:Date.now()})};
        setDb(current=>{
          const next={...current,orders:current.orders.map(x=>x.id===o.id?{...x,pickupQr:qrMeta.pickupCode||x.pickupQr,dropQr:qrMeta.dropCode||x.dropQr,qrMeta}:x)};
          saveDB(next);
          return next;
        });
        break;
      }
    };
    ensure();
    return()=>{cancelled=true};
  },[db.orders,session?.supabaseUserId]);
 useEffect(()=>{const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.setAttribute('content',getThemeColorForRoute(location.pathname));},[location.pathname]);
 useEffect(()=>{const syncInstalled=()=>setInstalled(isPwaInstalled());const onBeforeInstall=e=>{e.preventDefault();setDeferredPrompt(e)};const onAppInstalled=()=>{setInstalled(true);setDeferredPrompt(null);setShowOnboardingInstallModal(false)};const mq=window.matchMedia?.('(display-mode: standalone)');window.addEventListener('beforeinstallprompt',onBeforeInstall);window.addEventListener('appinstalled',onAppInstalled);mq?.addEventListener?.('change',syncInstalled);return()=>{window.removeEventListener('beforeinstallprompt',onBeforeInstall);window.removeEventListener('appinstalled',onAppInstalled);mq?.removeEventListener?.('change',syncInstalled);};},[]);
 useEffect(()=>{if(location.pathname==='/accueil'&&!installed&&localStorage.getItem(INSTALL_PROMPT_AFTER_ONBOARDING_KEY)==='1'){localStorage.removeItem(INSTALL_PROMPT_AFTER_ONBOARDING_KEY);setShowOnboardingInstallModal(true);}},[location.pathname,installed]);

 const triggerInstall=async()=>{if(installed)return false;if(deferredPrompt){await deferredPrompt.prompt();const choice=await deferredPrompt.userChoice?.catch(()=>null);setDeferredPrompt(null);if(choice?.outcome==='accepted'){setInstalled(true);setShowOnboardingInstallModal(false)}return choice?.outcome==='accepted';}const isIOS=/iphone|ipad|ipod/i.test(navigator.userAgent);if(isIOS){alert('Sur iPhone/iPad : ouvrez le menu Partager de Safari puis choisissez « Sur l’écran d’accueil ».');}else{alert('Pour installer l’application, utilisez l’option « Installer l’application » ou « Ajouter à l’écran d’accueil » du menu de votre navigateur.');}return false;};

  const login=async(email,password,role)=>{
    const emailValue=(email||'').trim();
    if(hasSupabase && emailValue.includes('@')){
      try{
        const { data, error } = await supabase.auth.signInWithPassword({ email: emailValue, password });
        if(!error && data?.user){
          const uidSb = data.user.id;
          let access = null;
          try { const r = await supabase.rpc('get_my_account_access'); access = r.data; } catch {}
          const rawServerRole = access?.role || access?.partner_role || null;
          const serverRole = rawServerRole === 'customer' ? 'client' : (rawServerRole || role);
          let serverStatus = access?.approval || access?.profile_approval || access?.partner_status || access?.nettoyage_status || access?.driver_status || null;
          if(!serverStatus && access?.allowed_pro_access) serverStatus='approved';
          if(!serverStatus && (serverRole==='client'||serverRole==='admin')) serverStatus='approved';
          const local = db.users.find(u=>(u.email||'').toLowerCase()===emailValue.toLowerCase()||(u.phone||'').toLowerCase()===emailValue.toLowerCase()||u.supabaseUserId===uidSb);
          const localRole = serverRole || local?.role || role;
          if(localRole !== 'admin' && (serverStatus || serverRole)) {
            setDb(current=>{
              const exists=current.users.some(u=>u.id===local?.id);
              const users=exists
                ? current.users.map(u=>u.id===local.id?{...u,status:serverStatus||u.status||'pending',role:localRole,supabaseUserId:uidSb}:u)
                : [{id: local?.id||uidSb, supabaseUserId: uidSb, email: emailValue.toLowerCase(), phone: data.user.phone||'', name: data.user.user_metadata?.full_name || local?.name || emailValue, role: localRole, status: serverStatus||'pending', createdAt: now()}, ...current.users];
              const ownerId=local?.id||uidSb;
              const partners=current.partners.map(p=>p.ownerId===ownerId?{...p,status:serverStatus||p.status,role:localRole}:p);
              const next={...current,users,partners};
              try{localStorage.setItem(DB_KEY,JSON.stringify(next));saveSharedState('livraison','db',next)}catch{}
              return next;
            });
          }
          const s={id:local?.id||uidSb,role:localRole||'client',status:serverStatus||local?.status||'approved',supabaseUserId:uidSb,email:emailValue.toLowerCase()};
          setSession(s);localStorage.setItem(SESSION_KEY,JSON.stringify(s));nav('/espace');return;
        }
      }catch{}
    }
    const found=role==='admin'?db.admin:db.users.find(u=>(u.email||'').toLowerCase()===email.toLowerCase()||(u.phone||'').toLowerCase()===email.toLowerCase());if(!found||!found.passwordHash){setToast('Identifiants incorrects.');return}try{const check=await passwordHash(password,found.passwordSalt);if(check.hash!==found.passwordHash){setToast('Identifiants incorrects.');return}}catch{setToast('La vérification sécurisée du mot de passe est indisponible sur cet appareil.');return}if(role==='admin'&&found.role!=='admin'){setToast('Compte non autorisé.');return}if(role!=='admin'&&found.role!==role){setToast('Ce compte ne correspond pas au profil choisi.');return}const s={id:found.id,role};setSession(s);localStorage.setItem(SESSION_KEY,JSON.stringify(s));nav('/espace')
  };

  const register=async(data,role)=>{
   if((data.password||'').length<8){setToast('Le mot de passe doit contenir au moins 8 caractères.');return false}
   const identifier=(data.email||data.phone||'').trim().toLowerCase(); if(!identifier){setToast('Renseignez une adresse e-mail ou un numéro de téléphone.');return false}
   if((data.email&&db.users.some(u=>(u.email||'').toLowerCase()===data.email.toLowerCase()))||(data.phone&&db.users.some(u=>(u.phone||'').toLowerCase()===data.phone.toLowerCase()))){setToast('Cette adresse ou ce numéro est déjà utilisé.');return false}
   const status=role==='client'?'approved':'pending'; const partnerId=role==='client'||role==='courier'?null:uid(); const secured=await passwordHash(data.password); const {password,...safeData}=data;
   const docFiles=[data.idFront,data.idBack,data.bikeRegistration].filter(Boolean);
   const cleanData={...safeData,idFront:null,idBack:null,bikeRegistration:null,doc_paths:[]};
   const u={...cleanData,email:data.email||'',phone:data.phone||'',passwordHash:secured.hash,passwordSalt:secured.salt,id:uid(),role,status,partnerId,createdAt:now()};
   const roleNames={restaurant:'Restaurant partenaire',merchant:'Commerce partenaire',pharmacy:'Pharmacie partenaire',other:'Autre service'};
   const newPartner=partnerId?{id:partnerId,ownerId:u.id,role,name:data.businessName||data.name||roleNames[role],category:data.category||roleNames[role],description:data.description||data.extra||'',address:data.address||'',city:data.city||'',phone:data.phone||'',whatsapp:data.whatsapp||'',email:data.email||'',pharmacyType:data.pharmacyType||'',paymentPhone:'',paymentLabel:'SassPay',...(role==='gas_seller'?{gasBrands:data.gasBrands||[],gasWeights:data.gasWeights||[],gasPrices:data.gasPrices||{},gasStock:Number(data.gasStock)||0,gasAvailable:data.gasAvailable!==false,gasLocation:data.gasLocation||data.address||'',gps:data.gps||'',latitude:parsePoint(data.gps||'')?.lat??null,longitude:parsePoint(data.gps||'')?.lng??null}:{}),status:'pending',image:data.logo||'/assets/restaurants/restaurant-cover-placeholder.jpg',createdAt:now()}:null;
   persist({...db,users:[u,...db.users],partners:newPartner?[newPartner,...db.partners]:db.partners});
   let supabaseUserId = null;
   const emailValue = (data.email||'').trim().toLowerCase();
   if(hasSupabase && emailValue.includes('@')){
     try{
       const { data: signData, error } = await supabase.auth.signUp({
         email: emailValue,
         password: data.password,
         options: { data: { role, origin_app: 'livraison', full_name: data.name || data.businessName || '', phone: data.phone || '' } }
       });
        if(!error && signData?.user){
          supabaseUserId = signData.user.id;
          let sbSession = signData.session || null;
          if(!sbSession){
            try {
              const { data: loginData, error: loginError } = await supabase.auth.signInWithPassword({ email: emailValue, password: data.password });
              if(!loginError && loginData?.session) sbSession = loginData.session;
            } catch {}
          }
          let uploadedDocs = [];
          let uploadNotice = '';
          if(docFiles.length && sbSession){
            try { uploadedDocs = await uploadPrivateFiles(docFiles, `${supabaseUserId}/livraison`); }
            catch (e) { console.warn('upload docs livraison', e); uploadNotice = ' Pieces non envoyees : ' + (e.message || 'reessayez depuis votre espace.'); }
          } else if(docFiles.length && !sbSession){
            uploadNotice = ' Confirmez votre e-mail puis reconnectez-vous pour envoyer vos pieces.';
          }
          const finalData = { ...cleanData, idFront: uploadedDocs[0] || null, idBack: uploadedDocs[1] || null, bikeRegistration: uploadedDocs[2] || null, doc_paths: uploadedDocs };
          try {
            if(role !== 'client' && role !== 'admin'){
              const { error: appError } = await supabase.from('partner_applications').insert({ applicant_id: supabaseUserId, user_id: supabaseUserId, requested_role: role, full_name: data.name || data.businessName || emailValue, whatsapp: data.phone || null, city: data.city || null, application_data: { ...finalData, email: emailValue, role, origin_app: 'livraison' }, status: status === 'approved' ? 'approved' : 'pending' });
              if(appError) console.warn('candidature supabase livraison', appError.message);
            }
          } catch (e) { console.warn('sync supabase livraison', e); }
          // Mise à jour fonctionnelle : l'ancien code utilisait `db` capturé avant
          // l'ajout du nouvel utilisateur et l'écrasait, d'où « Compte introuvable »
          // après une candidature. On part toujours de l'état courant.
          setDb(current => {
            const exists = current.users.some(x => x.id === u.id);
            const users = exists
              ? current.users.map(x => x.id === u.id ? { ...x, ...finalData, supabaseUserId } : x)
              : [{ ...u, ...finalData, supabaseUserId }, ...current.users];
            const next = { ...current, users, partners: newPartner?[newPartner,...current.partners]:current.partners };
            saveDB(next);
            try{saveSharedState('livraison','db',next)}catch{}
            return next;
          });
          if(uploadNotice) setToast(uploadNotice.trim());
       } else if (error) { console.warn('supabase signUp livraison', error.message); setToast('Compte local créé. Connexion serveur impossible pour le moment.'); }
     }catch(e){ console.warn('supabase signup livraison', e); }
   }
   const s={id:u.id,role,status:u.status,supabaseUserId,email:emailValue||undefined};setSession(s);localStorage.setItem(SESSION_KEY,JSON.stringify(s));
   return true;
  };

 const logout=()=>{try{if(hasSupabase)supabase.auth.signOut().catch(()=>{})}catch{}setSession(null);localStorage.removeItem(SESSION_KEY);setCart([]);setBroadcastOpen(false);setBannerRows([]);nav('/')};
 const partnerFor=id=>db.partners.find(p=>p.id===id);
 const addToCart=p=>{if(cart.length&&cart[0].partnerId!==p.partnerId){setToast('Une commande doit concerner un seul établissement.');return}setCart(old=>{const f=old.find(x=>x.id===p.id);return f?old.map(x=>x.id===p.id?{...x,qty:x.qty+1}:x):[...old,{...p,qty:1}]});setToast('Article ajouté au panier.')};

 const placeMealOrder=data=>{
  if(!session||session.role!=='client'){nav('/connexion');setToast('Connecte-toi pour commander.');return} if(!cart.length)return;
  const partner=partnerFor(cart[0].partnerId); const subtotal=cart.reduce((s,x)=>s+x.price*x.qty,0);
  const candidate=db.settings.autoAssign?nearestCourier(db,partner.latitude!=null&&partner.longitude!=null?{lat:partner.latitude,lng:partner.longitude}:null):null;
  const o={id:`SL-${Date.now().toString().slice(-8)}`,kind:partner.role==='restaurant'?'meal':'product',customerId:session.id,customerEmail:user?.email||user?.phone,partnerId:partner.id,partnerName:partner.name,items:cart.map(x=>({...x})),subtotal,deliveryFee:db.settings.pricingMode==='fixed'&&Number(db.settings.fixedFee)>0?Number(db.settings.fixedFee):null,totalProduct:subtotal,deliveryPayment:'à payer au livreur',productPayment:'Via SassPay',address:data.address,recipient:data.recipient||'',phone:data.phone||'',gps:data.gps||'',voice:data.voice||'',pickupAddress:partner.address||partner.location||'Adresse à compléter',pickupName:partner.name,pickupPhone:partner.phone||'',paymentProvider:data.paymentProvider||'SassPay',paymentStatus:'pending_configuration',status:candidate?'assigned':'new',courierId:candidate?.id||null,assignmentMode:candidate?'automatic':null,createdAt:now(),events:[{status:candidate?'assigned':'new',at:now(),actorId:session.id}],pickupQr:`PICK-${uid()}`,dropQr:`DROP-${uid()}`};
  persist({...db,orders:[o,...db.orders]});setCart([]);notify(`Commande ${o.id} enregistrée.`,[session.id,partner.ownerId||partner.id,'admin',candidate?.id].filter(Boolean));nav(`/commande/${o.id}`)
 };

  const createParcel=data=>{
   if(!session||session.role!=='client'){nav('/connexion');return}
   const parcelPartner=partnerFor(data.partnerId); const candidate=db.settings.autoAssign?nearestCourier(db,data.pickupGps||null):null;
   const o={id:`SL-${Date.now().toString().slice(-8)}`,kind:'parcel',customerId:session.id,customerEmail:user?.email||user?.phone,partnerId:parcelPartner?.id||null,partnerName:parcelPartner?.name||'Livraison de colis',items:[{name:'Colis à transporter',qty:1,price:0}],subtotal:0,totalProduct:0,deliveryFee:db.settings.pricingMode==='fixed'&&Number(db.settings.fixedFee)>0?Number(db.settings.fixedFee):null,deliveryPayment:'à payer au livreur',productPayment:'Paiement direct',parcelDescription:data.description,parcelPhoto:data.photo,pickupAddress:data.pickupAddress,pickupQuarter:data.pickupQuarter||'',pickupName:parcelPartner?.name||'Expéditeur',pickupPhone:parcelPartner?.phone||'',pickupGps:data.pickupGps,address:data.address,destinationQuarter:data.destinationQuarter||'',recipient:data.recipient,phone:data.phone,gps:data.gps,voice:data.voice,pickupVoice:data.pickupVoice||'',status:candidate?'assigned':'new',courierId:candidate?.id||null,assignmentMode:candidate?'automatic':null,createdAt:now(),events:[{status:candidate?'assigned':'new',at:now(),actorId:session.id}],pickupQr:`PICK-${uid()}`,dropQr:`DROP-${uid()}`};
   persist({...db,orders:[o,...db.orders]});notify(`Colis ${o.id} enregistré.`,[session.id,parcelPartner?.ownerId,'admin',candidate?.id].filter(Boolean));nav(`/commande/${o.id}`)
  };

  const createGasOrder=data=>{
   if(!session||session.role!=='client'){nav('/connexion');return}
   const sellers=(db.partners||[]).filter(p=>p.role==='gas_seller'&&p.status==='approved');
   const match=sellers.find(p=>{
    const city=(p.city||'').toLowerCase();
    const place=(p.address||'').toLowerCase();
    const quarter=(data.quarter||'').toLowerCase();
    const okBrand=!data.brand||!(p.gasBrands||[]).length||(p.gasBrands||[]).includes(data.brand);
    const okPlace=!data.city&&!quarter||city.includes((data.city||'').toLowerCase())||place.includes((data.city||'').toLowerCase())||quarter&&(place.includes(quarter)||city.includes(quarter));
    return okBrand&&okPlace;
   });
   const seller=match||sellers[0]||null;
   const o={id:`SL-${Date.now().toString().slice(-8)}`,kind:'gas',customerId:session.id,customerEmail:user?.email||user?.phone,partnerId:seller?.id||null,partnerName:seller?.name||'Fournisseur de gaz',items:[{name:`Gaz ${data.brand||''} ${data.weight||''}`.trim(),qty:1,price:Number(data.price||0)||0}],subtotal:Number(data.price||0)||0,totalProduct:Number(data.price||0)||0,deliveryFee:null,deliveryPayment:data.mode==='pickup'?'Retrait':'à payer au livreur',productPayment:'à convenir',address:data.mode==='pickup'?(seller?.address||'Point de vente'):(data.address||''),destinationQuarter:data.quarter||'',recipient:data.name||'',phone:data.phone||'',gps:data.gps||'',voice:data.voice||'',gasBrand:data.brand,gasWeight:data.weight,orderMode:data.mode,pickupAddress:seller?.address||'',pickupName:seller?.name||'',status:'new',createdAt:now(),events:[{status:'new',at:now(),actorId:session.id}],pickupQr:`PICK-${uid()}`,dropQr:`DROP-${uid()}`};
   persist({...db,orders:[o,...db.orders]});notify(`Commande gaz ${o.id} enregistrée.`,[session.id,seller?.ownerId,'admin'].filter(Boolean));nav(`/commande/${o.id}`)
  };

  const createTricycleOrder=data=>{
   if(!session||session.role!=='client'){nav('/connexion');return}
   const drivers=(db.users||[]).filter(u=>u.role==='tricycle_driver'&&u.status==='approved');
   const pickupQ=(data.pickupQuarter||'').toLowerCase();
   const match=drivers.find(d=>(d.neighborhoods||[]).some(n=>pickupQ&&n.toLowerCase().includes(pickupQ))||(d.city||'').toLowerCase()===(data.city||'').toLowerCase());
   const driver=match||drivers[0]||null;
   const o={id:`SL-${Date.now().toString().slice(-8)}`,kind:'tricycle',customerId:session.id,customerEmail:user?.email||user?.phone,partnerId:null,partnerName:'Service tricycle',courierId:driver?.id||null,items:[{name:'Transport tricycle',qty:1,price:0}],subtotal:0,totalProduct:0,deliveryFee:null,deliveryPayment:'à convenir',productPayment:'à convenir',address:data.deliveryAddress||'',destinationQuarter:data.deliveryQuarter||'',pickupAddress:data.pickupAddress||'',pickupQuarter:data.pickupQuarter||'',recipient:data.name||'',phone:data.phone||'',gps:data.deliveryGps||'',pickupGps:data.pickupGps||'',voice:data.voice||'',pickupVoice:data.pickupVoice||'',parcelDescription:data.description||'',parcelPhoto:data.photo||'',estimatedWeight:data.weight||'',status:driver?'assigned':'new',assignmentMode:driver?'automatic':null,createdAt:now(),events:[{status:driver?'assigned':'new',at:now(),actorId:session.id}],pickupQr:`PICK-${uid()}`,dropQr:`DROP-${uid()}`};
   persist({...db,orders:[o,...db.orders]});notify(`Demande tricycle ${o.id} enregistrée.`,[session.id,driver?.id,'admin'].filter(Boolean));nav(`/commande/${o.id}`)
  };

 const updateOrder=(order,status,extra={})=>{
  const updated={...order,...extra,status,updatedAt:now(),events:[...(order.events||[]),{status,at:now(),actorId:user?.id||'system'}]};
  persist({...db,orders:db.orders.map(o=>o.id===order.id?updated:o)});
  const partnerOwner=db.partners.find(p=>p.id===order.partnerId)?.ownerId;
  notify(`${order.id} : ${statusLabel(status)}.`,[order.customerId,partnerOwner,order.courierId,'admin'].filter(Boolean));
 };
 const currentOrder=id=>db.orders.find(o=>o.id===id);
 const assignCourier=(orderId,courierId,manual=true)=>{const o=currentOrder(orderId);if(!o)return;const alreadyPending=db.orders.some(x=>x.courierId===courierId&&['assigned','accepted','preparing','ready'].includes(x.status)&&x.id!==orderId);if(alreadyPending){setToast('Ce livreur a déjà une mission.');return}updateOrder(o,'assigned',{courierId,assignmentMode:manual?'manual':'automatic'});};
 const myOrders=useMemo(()=>db.orders.filter(o=>{
   if(session?.role==='admin')return true;
   if(session?.role==='client')return o.customerId===session.id;
   if(session?.role==='courier')return o.courierId===session.id;
   if(['restaurant','merchant','pharmacy','other','gas_seller'].includes(session?.role))return o.partnerId===user?.partnerId;
   if(session?.role==='tricycle_driver')return o.courierId===session.id||o.postponedBy===session.id;
   return false;
  }),[db.orders,session,user?.partnerId]);
 const cartCount=cart.reduce((s,x)=>s+x.qty,0);
 const renderSpace=(page)=>session?<><Header session={session} installed={installed} onInstall={triggerInstall}/><DeliverySpace page={page} session={session} user={user} logout={logout} db={db} orders={myOrders} persist={persist} setToast={setToast} updateOrder={updateOrder} notify={notify} userNotifs={userNotifs} readUserNotif={readUserNotif} removeUserNotif={removeUserNotif} setCart={setCart}/><BottomNav session={session} cartCount={cartCount}/></>:<Navigate to="/compte" replace/>;
 const SPACE_ROUTES=[['/espace/client','client-dashboard'],['/espace/commandes','client-orders'],['/espace/colis-envoyes','client-parcels-sent'],['/espace/colis-a-recevoir','client-parcels-received'],['/espace/suivi','client-tracking'],['/espace/qr','client-qr'],['/espace/messages','client-messages'],['/espace/paiements','client-payments'],['/espace/favoris','client-favorites'],['/espace/evaluations','client-reviews'],['/espace/reclamations','client-complaints'],['/espace/notifications-ciblees','client-notifications'],['/espace/mon-profil','client-profile'],['/espace/livreur/scanner','courier-scanner'],['/espace/livreur/recuperation','courier-pickup'],['/espace/livreur/livraison','courier-progress'],['/espace/livreur/remise','courier-drop'],['/espace/livreur/confirmations','courier-history'],['/espace/livreur/messages','courier-messages'],['/espace/livreur/profil','courier-profile'],['/espace/partenaire/qr','partner-qr'],['/espace/partenaire/confirmations','partner-confirmations'],['/espace/partenaire/stock','partner-stock'],['/espace/partenaire/messages','partner-messages'],['/espace/partenaire/profil','partner-profile']];

 return <>
 <Routes>
  <Route path="/" element={<Launch/>}/><Route path="/bienvenue" element={<Welcome/>}/>
  <Route path="/accueil" element={<><Header session={session} installed={installed} onInstall={triggerInstall}/><HomePage db={db} adminAds={adminAds} search={search} setSearch={setSearch} partnerFor={partnerFor} addToCart={addToCart}/><BottomNav session={session} cartCount={cartCount}/></>}/>
  <Route path="/restaurants" element={<><Header session={session} installed={installed} onInstall={triggerInstall}/><CatalogPage role="restaurant" title="Nos restaurants" db={db} search={search} setSearch={setSearch} addToCart={addToCart}/><BottomNav session={session} cartCount={cartCount}/></>}/>
  <Route path="/commerces" element={<><Header session={session} installed={installed} onInstall={triggerInstall}/><CatalogPage role="merchant" title="Nos commerces" db={db} search={search} setSearch={setSearch} addToCart={addToCart}/><BottomNav session={session} cartCount={cartCount}/></>}/>
  <Route path="/pharmacies" element={<><Header session={session} installed={installed} onInstall={triggerInstall}/><CatalogPage role="pharmacy" title="Nos pharmacies" db={db} search={search} setSearch={setSearch} addToCart={addToCart}/><BottomNav session={session} cartCount={cartCount}/></>}/>
  <Route path="/autres" element={<><Header session={session} installed={installed} onInstall={triggerInstall}/><CatalogPage role="other" title="Autres" db={db} search={search} setSearch={setSearch} addToCart={addToCart}/><BottomNav session={session} cartCount={cartCount}/></>}/>
  <Route path="/explorer" element={<><Header session={session} installed={installed} onInstall={triggerInstall}/><ExplorePage db={db} search={search} setSearch={setSearch}/><BottomNav session={session} cartCount={cartCount}/></>}/>
  <Route path="/compte" element={session?<Navigate to="/espace" replace/>:<><Header session={session} installed={installed} onInstall={triggerInstall}/><AccountGuestPage/><BottomNav session={session} cartCount={cartCount}/></>}/>
  <Route path="/restaurant/:id" element={<RestaurantPage db={db} addToCart={addToCart} cartCount={cartCount} session={session} installed={installed} onInstall={triggerInstall}/>} />
  <Route path="/etablissement/:id" element={<PartnerPublicPage db={db} addToCart={addToCart} cartCount={cartCount} session={session} installed={installed} onInstall={triggerInstall}/>} />
  <Route path="/colis" element={<><Header session={session} installed={installed} onInstall={triggerInstall}/><ParcelPage onSubmit={createParcel} session={session} settings={db.settings} merchants={db.partners.filter(p=>p.role==='merchant'&&p.status==='approved')}/><BottomNav session={session} cartCount={cartCount}/></>}/>
  <Route path="/gaz" element={<><Header session={session} installed={installed} onInstall={triggerInstall}/><GasOrderPage db={db} session={session} onSubmit={createGasOrder}/><BottomNav session={session} cartCount={cartCount}/></>}/>
  <Route path="/tricycle" element={<><Header session={session} installed={installed} onInstall={triggerInstall}/><TricycleOrderPage db={db} session={session} onSubmit={createTricycleOrder}/><BottomNav session={session} cartCount={cartCount}/></>}/>
  <Route path="/confidentialite" element={<><Header session={session} installed={installed} onInstall={triggerInstall}/><PrivacyPage/><BottomNav session={session} cartCount={cartCount}/></>}/>
  <Route path="/panier" element={<><Header session={session} installed={installed} onInstall={triggerInstall}/><CartPage cart={cart} setCart={setCart} partner={cart.length?partnerFor(cart[0].partnerId):null} onSubmit={placeMealOrder} session={session} deliveryFee={db.settings.pricingMode==='fixed'&&Number(db.settings.fixedFee)>0?Number(db.settings.fixedFee):null} pricingMode={db.settings.pricingMode}/><BottomNav session={session} cartCount={cartCount}/></>}/>
  <Route path="/connexion" element={<AuthPage mode="login" onLogin={login} onRegister={register}/>}/>
  <Route path="/inscription" element={<AuthPage mode="register" onRegister={register}/>}/>
  <Route path="/admin" element={<AdminLogin db={db} onLogin={login} onSetup={async a=>{if((a.password||'').length<12){setToast('Minimum 12 caractères.');return}if(db.admin){setToast('Existe déjà.');return}const secured=await passwordHash(a.password);const {password,...safeAdmin}=a;persist({...db,admin:{...safeAdmin,passwordHash:secured.hash,passwordSalt:secured.salt,id:uid(),role:'admin',status:'approved'}});setToast('Compte admin créé.')}}/>}/>
  {SPACE_ROUTES.map(([path,page])=><Route key={path} path={path} element={renderSpace(page)}/>)}
  <Route path="/espace" element={session?<><Header session={session} installed={installed} onInstall={triggerInstall}/><Dashboard session={session} user={user} logout={logout} db={db} orders={myOrders} updateOrder={updateOrder} assignCourier={assignCourier} notify={notify} setToast={setToast} persist={persist}/><BottomNav session={session} cartCount={cartCount}/></>:<Navigate to="/compte"/>}/>
  <Route path="/commande/:id" element={session?<><Header session={session} installed={installed} onInstall={triggerInstall}/><OrderDetail db={db} session={session} order={null} updateOrder={updateOrder}/><BottomNav session={session} cartCount={cartCount}/></>:<Navigate to="/compte"/>}/>
  <Route path="/notifications" element={<><Header session={session} installed={installed} onInstall={triggerInstall}/><Notifications db={db} session={session} persist={persist} broadcasts={broadcasts} notifs={userNotifs} onMarkRead={readUserNotif} onDelete={removeUserNotif}/><BottomNav session={session} cartCount={cartCount}/></>}/>
  <Route path="/profil" element={session?<><Header session={session} installed={installed} onInstall={triggerInstall}/><Profile user={user} session={session} db={db} logout={logout}/><BottomNav session={session} cartCount={cartCount}/></>:<Navigate to="/compte"/>}/>
  <Route path="/commandes" element={session?<><Header session={session} installed={installed} onInstall={triggerInstall}/><main className="container workspace"><PageTitle eyebrow="VOTRE ACTIVITÉ" title="Mes commandes"/><OrderList orders={myOrders}/></main><BottomNav session={session} cartCount={cartCount}/></>:<Navigate to="/compte"/>}/>
  <Route path="/statistiques" element={session?<><Header session={session} installed={installed} onInstall={triggerInstall}/><AccountStats orders={myOrders}/><BottomNav session={session} cartCount={cartCount}/></>:<Navigate to="/compte"/>}/>
  <Route path="/historique" element={session?<><Header session={session} installed={installed} onInstall={triggerInstall}/><main className="container workspace"><PageTitle eyebrow="VOTRE ACTIVITÉ" title="Historique"/><OrderList orders={myOrders}/></main><BottomNav session={session} cartCount={cartCount}/></>:<Navigate to="/compte"/>}/>
  <Route path="/parametres" element={session?<><Header session={session} installed={installed} onInstall={triggerInstall}/><AccountSettings user={user}/><BottomNav session={session} cartCount={cartCount}/></>:<Navigate to="/compte"/>}/>
  <Route path="*" element={<Navigate to="/accueil" replace/>}/>
 </Routes>
 {showOnboardingInstallModal&&!installed&&<div className="approval-modal-backdrop" role="dialog" aria-modal="true"><div className="approval-lock approval-modal"><div className="approval-icon"><Download/></div><small>APPLICATION</small><h2>Installer Serenity Livraison</h2><div className="form-two"><button type="button" className="btn-outline" onClick={()=>setShowOnboardingInstallModal(false)}>Plus tard</button><button type="button" className="btn-primary" onClick={triggerInstall}><Download size={15}/> Installer</button></div></div></div>}
 {broadcastOpen&&<BroadcastOverlay rows={bannerRows.length?bannerRows:[...userNotifs.filter(n=>!n.read_at).slice(0,1),...broadcasts]} app="livraison" onClose={()=>setBroadcastOpen(false)} onOpen={(row)=>{if(row?.targeted&&row?.id)readUserNotif(row.id);nav('/notifications')}}/>}
{toast&&<div className="toast"><span>{toast}</span><button onClick={()=>setToast('')}><X size={16}/></button></div>}
 </>;
}

function HomePage({db,adminAds=[],search,setSearch,partnerFor,addToCart}){
 const[slide,setSlide]=useState(0);
 const ads=(db.announcements||[]).filter(a=>a.active!==false&&new Date(a.expiresAt)>new Date());
 const adSlides=(adminAds||[]).filter(a=>a.image).map(a=>({id:a.id,image:a.image,title:a.title||'',description:a.description||'',displaySeconds:4,isAd:true}));
 const slides=[{id:'default-hero',image:HERO_DEFAULT_IMAGE,title:'Commandez, faites-vous livrer en toute simplicité.',description:'',displaySeconds:HERO_DEFAULT_SLIDE_SECONDS,isDefault:true},...ads.map(a=>({id:a.id,image:mediaPublicUrl(a.image),title:a.title||'',description:a.description||'',displaySeconds:Number(a.displaySeconds)||HERO_DEFAULT_SLIDE_SECONDS,isDefault:false})),...adSlides];
 const totalSlides=slides.length; const safeSlide=slide<totalSlides?slide:0; const currentSlide=slides[safeSlide];
 useEffect(()=>{if(totalSlides<=1)return;const delayMs=(currentSlide?.displaySeconds||HERO_DEFAULT_SLIDE_SECONDS)*1000;const t=setTimeout(()=>setSlide(v=>(v+1)%totalSlides),delayMs);return()=>clearTimeout(t);},[safeSlide,totalSlides,currentSlide?.displaySeconds]);
 const roles=[['restaurant','Nos restaurants','/restaurants'],['merchant','Nos commerces','/commerces'],['pharmacy','Nos pharmacies','/pharmacies'],['other','Autres','/autres']];
 return <main className="container home-page">
  <section className="hero home-hero" aria-label="Bannière principale"><div className="hero-carousel-track" style={{transform:`translateX(-${safeSlide*100}%)`}}>{slides.map(item=><div className="hero-slide" key={item.id}><img className="hero-slide-img" src={item.image} alt={item.title||'Serenity Livraison'} onError={e=>{const img=e.currentTarget; if(!img.dataset.fallback){img.dataset.fallback='1';img.src=HERO_DEFAULT_IMAGE;}}}/>{(item.isDefault||item.title||item.description)&&<div className="hero-slide-overlay">{item.isDefault?<><span className="hero-slide-badge">SERENITY LIVRAISON</span><h1>{item.title}</h1><p>Vos repas, colis, gaz et services livrés avec soin.</p></>:item.isAd?<><span className="hero-slide-badge">PUBLICITÉ</span>{item.title&&<h1>{item.title}</h1>}{item.description&&<p>{item.description}</p>}</>:<>{item.title&&<h1>{item.title}</h1>}{item.description&&<p>{item.description}</p>}</>}</div>}</div>)}</div>{totalSlides>1&&<div className="hero-dots">{slides.map((item,i)=><button key={item.id} type="button" className={i===safeSlide?'active':''} onClick={()=>setSlide(i)}/>)}</div>}</section>
  <div className="searchbox"><Search/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Rechercher un plat ou un produit..."/></div>
  {search.trim()&&<section className="search-results"><div className="section-heading"><div><small>RECHERCHE</small><h2>Résultats pour « {search} »</h2></div></div><div className="product-grid">{db.products.filter(p=>productVisible(p)&&(`${p.name} ${p.category} ${partnerFor(p.partnerId)?.name||''}`).toLowerCase().includes(search.toLowerCase())&&partnerFor(p.partnerId)?.status==='approved').map(p=><ProductCard key={p.id} p={p} partner={partnerFor(p.partnerId)} add={()=>addToCart(p)}/>)}</div></section>}
    <section className="service-choices"><div className="section-heading"><div><small>à VOTRE SERVICE</small><h2>Que souhaitez-vous faire ?</h2></div></div>
    <div className="service-circle-grid">
      <Link to="/restaurants" className="service-circle-item"><div className="service-circle-media"><img src="/assets/placeholders/service-repas-placeholder.svg" alt="Commander un repas" onError={e=>{e.currentTarget.style.display='none';e.currentTarget.parentElement.classList.add('fallback');}}/><span className="service-circle-fallback"><Utensils/></span></div><b>Commander un repas</b></Link>
      <Link to="/colis" className="service-circle-item"><div className="service-circle-media"><img src="/assets/placeholders/service-colis-placeholder.svg" alt="Envoyer un colis" onError={e=>{e.currentTarget.style.display='none';e.currentTarget.parentElement.classList.add('fallback');}}/><span className="service-circle-fallback"><Package/></span></div><b>Envoyer un colis</b></Link>
      <Link to="/pharmacies" className="service-circle-item"><div className="service-circle-media"><img src="/assets/placeholders/service-medicaments-placeholder.svg" alt="Acheter des médicaments" onError={e=>{e.currentTarget.style.display='none';e.currentTarget.parentElement.classList.add('fallback');}}/><span className="service-circle-fallback"><Pill/></span></div><b>Acheter des médicaments</b></Link>
      <Link to="/gaz" className="service-circle-item"><div className="service-circle-media"><img src="/assets/placeholders/service-gaz-placeholder.svg" alt="Commander du gaz" onError={e=>{e.currentTarget.style.display='none';e.currentTarget.parentElement.classList.add('fallback');}}/><span className="service-circle-fallback"><ShoppingBag/></span></div><b>Commander du gaz</b></Link>
      <Link to="/tricycle" className="service-circle-item"><div className="service-circle-media"><img src="/assets/placeholders/service-tricycle-placeholder.svg" alt="Commander un tricycle" onError={e=>{e.currentTarget.style.display='none';e.currentTarget.parentElement.classList.add('fallback');}}/><span className="service-circle-fallback"><Bike/></span></div><b>Commander un tricycle</b></Link>
      <Link to="/commerces" className="service-circle-item"><div className="service-circle-media"><img src="/assets/placeholders/service-commerce-placeholder.svg" alt="Faire des achats" onError={e=>{e.currentTarget.style.display='none';e.currentTarget.parentElement.classList.add('fallback');}}/><span className="service-circle-fallback"><Store/></span></div><b>Faire des achats</b></Link>
    </div>
  </section>{roles.map(([role,title,path])=>{const partners=db.partners.filter(p=>p.role===role&&p.status==='approved');return <section className="home-partner-section" key={role}><div className="section-heading"><div><small>à DÉCOUVRIR</small><h2>{title}</h2></div><Link to={path}>Tout voir <ArrowRight size={15}/></Link></div>{partners.length?<div className="partner-strip partner-strip-single">{partners.map(p=><Link to={role==='restaurant'?`/restaurant/${p.id}`:`/etablissement/${p.id}`} className="partner-mini partner-card-wide" key={p.id}><img src={p.image||'/assets/restaurants/restaurant-cover-placeholder.jpg'} alt={p.name}/><div><b>{p.name}</b><small>{p.category}</small>{p.address&&<span className="partner-card-meta">{p.address}</span>}</div><ChevronRight/></Link>)}</div>:<EmptyState text={`Aucun établissement dans « ${title} ».`}/>}</section>})}
 </main>
}

function ExplorePage({db,search,setSearch}){
 const[selectedRole,setSelectedRole]=useState('all'); const tabs=[['all','Tous'],['restaurant','Restaurants'],['merchant','Commerces'],['pharmacy','Pharmacies'],['other','Autres']];
 const partners=db.partners.filter(p=>p.status==='approved'&&(selectedRole==='all'||p.role===selectedRole)&&(`${p.name} ${p.category} ${p.description||''} ${p.address||''}`).toLowerCase().includes(search.toLowerCase()));
 return <main className="container workspace"><PageTitle eyebrow="EXPLORER" title="Tous nos établissements" subtitle="Parcourez les établissements par catégorie."/><div className="searchbox"><Search/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Rechercher..."/></div><div className="chips">{tabs.map(([id,label])=><button type="button" key={id} className={selectedRole===id?'active':''} onClick={()=>setSelectedRole(id)}>{label}</button>)}</div>{partners.length?<div className="partner-grid">{partners.map(p=><Link to={p.role==='restaurant'?`/restaurant/${p.id}`:`/etablissement/${p.id}`} className="partner-card" key={p.id}><img src={p.image||'/assets/restaurants/restaurant-cover-placeholder.jpg'} alt={p.name}/><div><small>{roleLabel(p.role).toUpperCase()} · {p.category}</small><b>{p.name}</b><p>{p.description||p.address||'Établissement partenaire'}</p></div></Link>)}</div>:<EmptyState text="Aucun établissement disponible."/>}</main>
}

function AccountGuestPage(){return <main className="container workspace"><div className="auth-panel account-guest-card"><img className="auth-logo" src="/assets/logos/serenity-logo-horizontal.png" alt="Serenity Livraison"/><small>ESPACE COMPTE</small><h1>Accès à votre espace</h1><p>Connectez-vous ou créez un compte pour commander.</p><div className="account-guest-actions"><Link to="/connexion" className="btn-primary full">Se connecter <ArrowRight size={16}/></Link><Link to="/inscription" className="btn-outline full">Créer un compte <ArrowRight size={16}/></Link></div></div></main>}
function CatalogPage({role,title,db,search,setSearch,addToCart}){const partners=db.partners.filter(p=>p.role===role&&p.status==='approved'&&p.name.toLowerCase().includes(search.toLowerCase()));const products=db.products.filter(p=>productVisible(p)&&db.partners.find(x=>x.id===p.partnerId)?.role===role&&db.partners.find(x=>x.id===p.partnerId)?.status==='approved'&&(`${p.name} ${p.category}`).toLowerCase().includes(search.toLowerCase()));const productPartnerCount=p=>db.products.filter(x=>productVisible(x)&&x.name.trim().toLowerCase()===p.name.trim().toLowerCase()&&db.partners.find(y=>y.id===x.partnerId)?.role===role).length;const providerWord={restaurant:'restaurant',merchant:'commerce',pharmacy:'pharmacie',other:'service'}[role]||'établissement';return <main className="container workspace"><PageTitle eyebrow="NOS PARTENAIRES" title={title}/><div className="searchbox"><Search/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder={`Rechercher...`}/></div><div className="partner-circles">{partners.map(p=><Link to={role==='restaurant'?`/restaurant/${p.id}`:`/etablissement/${p.id}`} key={p.id} className="partner-circle"><img src={p.image||'/assets/restaurants/restaurant-cover-placeholder.jpg'} alt={p.name}/><b>{p.name}</b></Link>)}</div><div className="catalog-heading"><div><small>PRODUITS ET PUBLICATIONS</small><h2>{role==='restaurant'?'Plats proposés':role==='pharmacy'?'Médicaments':'Produits disponibles'}</h2></div></div><div className="product-grid">{products.map(p=><div className="catalog-product-wrap" key={p.id}><ProductCard p={p} partner={db.partners.find(x=>x.id===p.partnerId)} add={()=>addToCart(p)}/><small className="provider-count">Proposé par {productPartnerCount(p)} {providerWord}{productPartnerCount(p)>1?'s':''}</small></div>)}</div>{!products.length&&<EmptyState text="Aucune publication."/>}</main>}

function Launch(){const nav=useNavigate();useEffect(()=>{const t=setTimeout(()=>nav(localStorage.getItem(ONBOARDING_KEY)==='1'?'/accueil':'/bienvenue',{replace:true}),2200);return()=>clearTimeout(t)},[nav]);return <main className="launch-screen" style={{background:'linear-gradient(145deg, #d91e2e, #ed2637)'}}><img src="/assets/logos/serenity-logo-splash.png" alt="Serenity Livraison"/><h2>SERENITY LIVRAISON</h2><p>Votre satisfaction, notre engagement.</p><div className="loading-track"><span/></div></main>}
function Welcome(){const[step,setStep]=useState(0);const nav=useNavigate();const slides=[
  {title:'Bienvenue sur Serenity Livraison',desc:'Vos repas, colis, gaz et tricycles livrés simplement, partout avec Serenity.',image:'/assets/illustrations/onboarding-livraison-1-placeholder.svg'},
  {title:'Commandez en toute simplicité',desc:'Choisissez un service, renseignez vos informations et passez votre commande en quelques gestes.',image:'/assets/illustrations/onboarding-livraison-2-placeholder.svg'},
  {title:'Suivez et recevez facilement',desc:"Retrouvez les étapes de vos demandes et profitez d'un service fiable, rapide et proche de vous.",image:'/assets/illustrations/onboarding-livraison-3-placeholder.svg'}
];const finish=()=>{localStorage.setItem(ONBOARDING_KEY,'1');if(!isPwaInstalled())localStorage.setItem(INSTALL_PROMPT_AFTER_ONBOARDING_KEY,'1');nav('/accueil')};const s=slides[step];return <main className="welcome-screen welcome-screen-full"><div className="welcome-slide-bg"><img src={s.image} alt="" onError={e=>{e.currentTarget.style.display='none'}}/></div><div className="welcome-overlay"/><header className="welcome-top"><img src="/assets/logos/serenity-logo-horizontal.png" alt="Serenity"/><button onClick={finish}>Passer</button></header><section className="welcome-content"><div className="welcome-copy"><small className="welcome-kicker">SERENITY LIVRAISON</small><h1>{s.title}</h1><p>{s.desc}</p></div><div className="welcome-actions"><div className="dots">{slides.map((_,i)=><button type="button" key={i} className={i===step?'active':''} onClick={()=>setStep(i)} aria-label={`Slide ${i+1}`}/>)}</div><button className="btn-primary welcome-next" onClick={()=>step===slides.length-1?finish():setStep(step+1)}>{step===slides.length-1?'Commencer':'Suivant'} <ArrowRight size={16}/></button></div></section></main>}
function Header({session,installed=false,onInstall}){return <header className="topbar"><Link to="/accueil"><img src="/assets/logos/serenity-logo-horizontal.png" alt="Serenity"/></Link><nav><Link to="/explorer">Explorer</Link><Link to="/restaurants">Restaurants</Link><Link to="/colis">Livraison de colis</Link></nav><div className="top-actions">{!installed&&<InstallButton onInstall={onInstall}/>}{session&&<Link className="notification-link" to="/notifications"><Bell size={19}/></Link>}{session?<Link className="btn-outline small" to="/espace">Mon espace</Link>:<><Link className="btn-outline small" to="/connexion">Connexion</Link><Link className="btn-primary small" to="/inscription">Créer un compte</Link></>}</div></header>}
function InstallButton({onInstall}){const[prompt,setPrompt]=useState(null);const[isIOS,setIOS]=useState(false);const[installed,setInstalled]=useState(isPwaInstalled);useEffect(()=>{const syncInstalled=()=>setInstalled(isPwaInstalled());const ios=/iphone|ipad|ipod/i.test(navigator.userAgent);setIOS(ios&&!window.navigator.standalone);const handler=e=>{e.preventDefault();setPrompt(e)};const onInstalled=()=>{setInstalled(true);setPrompt(null)};const mq=window.matchMedia?.('(display-mode: standalone)');window.addEventListener('beforeinstallprompt',handler);window.addEventListener('appinstalled',onInstalled);mq?.addEventListener?.('change',syncInstalled);return()=>{window.removeEventListener('beforeinstallprompt',handler);window.removeEventListener('appinstalled',onInstalled);mq?.removeEventListener?.('change',syncInstalled)}},[]);if(installed||(!onInstall&&!prompt&&!isIOS))return null;return <button type="button" className="install-button" onClick={async()=>{if(onInstall){await onInstall();return}if(prompt){await prompt.prompt();setPrompt(null)}else alert('Sur iPhone/iPad : menu Partager -> Sur l’écran d’accueil.')}}>Installer</button>}
function BottomNav({session,cartCount=0}){return <nav className="bottom-nav"><Link to="/accueil"><Home/><small>Accueil</small></Link><Link to="/explorer"><Store/><small>Explorer</small></Link><Link to="/panier" className="cart-nav"><ShoppingCart/><small>Panier</small>{cartCount>0&&<i>{cartCount}</i>}</Link><Link to={session?'/espace':'/compte'}><UserRound/><small>Compte</small></Link></nav>}
function PageTitle({eyebrow,title,subtitle}){return <div className="page-title"><small>{eyebrow}</small><h1>{title}</h1>{subtitle&&<p>{subtitle}</p>}</div>}
function ProductCard({p,partner,add,providerCount}){return <article className="product-card"><div className="product-image"><img src={p.image||placeholder} alt={p.name} onError={e=>e.currentTarget.src=placeholder}/><span>{partner?.name||'Partenaire'}</span></div><div className="product-content"><b>{p.name}</b><p>{p.description}</p>{providerCount&&<small className="provider-count">Proposé par {providerCount} établissement{providerCount>1?'s':''}</small>}<div><strong>{money(p.price)}</strong><button className="round-add" onClick={add}><Plus size={18}/></button></div></div></article>}
function RestaurantPage({db,addToCart,cartCount,session,installed,onInstall}){const{id}=useParams();const p=db.partners.find(x=>x.id===id);const items=db.products.filter(x=>x.partnerId===id&&productVisible(x));if(p?.role!=='restaurant'||p.status!=='approved')return <><Header session={session} installed={installed} onInstall={onInstall}/><main className="container workspace"><EmptyState text="Cette fiche n’est pas un restaurant."/></main><BottomNav session={session} cartCount={cartCount}/></>;return <><Header session={session} installed={installed} onInstall={onInstall}/><main className="container workspace">{!p?<EmptyState text="Restaurant introuvable."/>:<><div className="restaurant-hero"><img src={p.image||'/assets/restaurants/restaurant-cover-placeholder.jpg'} alt={p.name}/><div><small>RESTAURANT PARTENAIRE</small><h1>{p.name}</h1><p>{p.description}</p><span>{p.category}</span></div></div><PageTitle eyebrow="CARTE" title="Notre menu"/><div className="product-grid">{items.map(x=><ProductCard key={x.id} p={x} partner={p} add={()=>addToCart(x)}/>)}</div></>}</main><BottomNav session={session} cartCount={cartCount}/></>}
function PartnerPublicPage({db,addToCart,cartCount,session,installed,onInstall}){const{id}=useParams();const p=db.partners.find(x=>x.id===id&&x.status==='approved');const items=db.products.filter(x=>x.partnerId===id&&productVisible(x));return <><Header session={session} installed={installed} onInstall={onInstall}/><main className="container workspace">{!p?<EmptyState text="Établissement introuvable."/>:<><div className="restaurant-hero"><img src={p.image||'/assets/restaurants/restaurant-cover-placeholder.jpg'} alt={p.name}/><div><small>{roleLabel(p.role).toUpperCase()} PARTENAIRE</small><h1>{p.name}</h1><p>{p.description}</p><span>{p.address||p.category}</span></div></div><PageTitle eyebrow="PUBLICATIONS" title={p.role==='pharmacy'?'Médicaments':p.role==='merchant'?'Produits':'Services'}/><div className="product-grid">{items.map(x=><ProductCard key={x.id} p={x} partner={p} add={()=>addToCart(x)}/>)}</div>{!items.length&&<EmptyState text="Aucune publication."/>}</>}</main><BottomNav session={session} cartCount={cartCount}/></>}

function AuthPage({mode,onLogin,onRegister}){
 const[role,setRole]=useState('client'); const[step,setStep]=useState(0); const[authMethod,setAuthMethod]=useState('email');
 const[email,setEmail]=useState(''); const[phone,setPhone]=useState(''); const[password,setPassword]=useState('');
 const[name,setName]=useState(''); const[address,setAddress]=useState(''); const[city,setCity]=useState(''); const[business,setBusiness]=useState(''); const[category,setCategory]=useState(''); const[extra,setExtra]=useState(''); const[whatsapp,setWhatsapp]=useState(''); const[neighborhoods,setNeighborhoods]=useState(''); const[pharmacyType,setPharmacyType]=useState('moderne');
 const[idFront,setIdFront]=useState(''); const[idBack,setIdBack]=useState(''); const[bikeRegistration,setBikeRegistration]=useState(''); 
 const[gasBrands,setGasBrands]=useState([]); const[gasWeights,setGasWeights]=useState(['6 kg']); const[gasPrices,setGasPrices]=useState({}); const[gasStock,setGasStock]=useState(''); const[gasAvailable,setGasAvailable]=useState(true); const[gasGps,setGasGps]=useState('');
 const[showCandidature,setShowCandidature]=useState(false); const[submitting,setSubmitting]=useState(false);
 const[showSuccessModal,setShowSuccessModal]=useState(false); const[successType,setSuccessType]=useState('');
 const[showLoginRoleModal,setShowLoginRoleModal]=useState(false);
 const[acceptTerms,setAcceptTerms]=useState(false);
 const nav=useNavigate();

 useEffect(()=>{setStep(0);setAuthMethod('email');setShowCandidature(false);setSubmitting(false);setShowSuccessModal(false);setShowLoginRoleModal(false);},[mode]);

 const toggleGasValue=(value,list,setter)=>setter(list.includes(value)?list.filter(x=>x!==value):[...list,value]);
 const readDoc=(e,setter)=>{const f=e.target.files?.[0];if(!f)return;if(f.size>4*1024*1024){alert('Max 4 Mo.');return}const r=new FileReader();r.onload=()=>{const img=new Image();img.onload=()=>{const scale=Math.min(1,1400/Math.max(img.width,img.height));const c=document.createElement('canvas');c.width=Math.round(img.width*scale);c.height=Math.round(img.height*scale);c.getContext('2d').drawImage(img,0,0,c.width,c.height);setter(c.toDataURL('image/jpeg',.78))};img.src=r.result};r.readAsDataURL(f)};
 const submitLogin=()=>onLogin(email||phone,password,role);
 const buildPayload=()=>{const chosenEmail=authMethod==='email'?email.trim():'';const chosenPhone=authMethod==='phone'?phone.trim():'';return {email:chosenEmail,phone:chosenPhone,password,name,address,city,businessName:business,category:category.trim(),extra,description:extra,whatsapp,pharmacyType:role==='pharmacy'?pharmacyType:'',neighborhoods:neighborhoods.split(',').map(x=>x.trim()).filter(Boolean),gasBrands:role==='gas_seller'?gasBrands:[],gasWeights:role==='gas_seller'?gasWeights:[],gasPrices:role==='gas_seller'?gasPrices:{},gasStock:role==='gas_seller'?gasStock:'',gasAvailable:role==='gas_seller'?gasAvailable:true,gasLocation:role==='gas_seller'?address:'',gps:role==='gas_seller'?gasGps:'',idFront,idBack,bikeRegistration:role==='courier'?bikeRegistration:''}};
 const validateStep1=()=>{if(authMethod==='email'&&!email.trim()){alert('E-mail requis.');return false}if(authMethod==='phone'&&!phone.trim()){alert('Téléphone requis.');return false}if(password.length<8){alert('8 caractères min.');return false}return true};
 
 const submitClientRegister=async()=>{
   if(!validateStep1())return;
   setSubmitting(true);
   await new Promise(r=>setTimeout(r,900));
   const success = await onRegister(buildPayload(),role);
   setSubmitting(false);
   if(success) { setSuccessType('client'); setShowSuccessModal(true); }
 };

    const validateProForm=()=>{
   if(role==='courier'){
     if(!name.trim()){alert('Nom requis.');return false}
     if(!city.trim()){alert('Ville requise.');return false}
     if(neighborhoods.split(',').map(x=>x.trim()).filter(Boolean).length<3){alert('3 quartiers requis.');return false}
     if(!idFront||!idBack){alert('Pièce d\'identité requise.');return false}
     if(!bikeRegistration){alert('Photo de l\'immatriculation de la moto requise.');return false}
   }
   if(role==='tricycle_driver'){
     if(!name.trim()){alert('Nom et prénom requis.');return false}
     if(!city.trim()){alert('Ville requise.');return false}
     if(neighborhoods.split(',').map(x=>x.trim()).filter(Boolean).length<4){alert('Indiquez au minimum 4 quartiers où vous êtes régulièrement.');return false}
     if(!(whatsapp||phone).trim()){alert('Numéro WhatsApp requis.');return false}
   }
   if(role==='gas_seller'){
     if(!name.trim()){alert('Nom du responsable requis.');return false}
     if(!business.trim()){alert('Nom du point de vente requis.');return false}
     if(!city.trim()){alert('Ville requise.');return false}
     if(!address.trim()){alert('Quartier / adresse requis.');return false}
     if(!gasBrands.length){alert('Indiquez au moins une marque de gaz.');return false}
     if(!gasWeights.length){alert('Indiquez au moins un poids disponible.');return false}
     if(gasStock===''){alert('Indiquez le nombre de bouteilles restantes.');return false}
   }
   if(['restaurant','pharmacy','merchant','other'].includes(role)){
     if(!name.trim()){alert('Responsable requis.');return false}
     if(!business.trim()){alert('Nom établissement requis.');return false}
     if(!city.trim()){alert('Ville requise.');return false}
     if(!address.trim()){alert('Quartier requis.');return false}
   }
   if(role==='other'&&(!idFront||!idBack)){alert('Pièce d\'identité requise.');return false}
   return true
 };
 
 const submitProRegister=async()=>{
   if(!validateProForm())return;
   setSubmitting(true);
   await new Promise(r=>setTimeout(r,900));
   const success = await onRegister(buildPayload(),role);
   setSubmitting(false);
   if(success) {
     setShowCandidature(false);
     setSuccessType('pro_finish');
     setShowSuccessModal(true);
   }
 };

 const handleProStep1Continue = () => {
   if(!validateStep1())return;
   setSubmitting(true);
   setTimeout(() => {
     setSubmitting(false);
     setSuccessType('pro_form');
     setShowSuccessModal(true);
   }, 900);
 };

 const handleSuccessAction = () => {
   setShowSuccessModal(false);
   if (successType === 'client' || successType === 'pro_finish') { nav('/espace'); } 
   else if (successType === 'pro_form') { setShowCandidature(true); }
 };

 return <main className="auth-page">
  <Link to="/accueil" className="back-link"><ArrowLeft size={16}/> Retour à l'accueil</Link>
  <div className="auth-panel">
   <img className="auth-logo" src="/assets/logos/serenity-logo-horizontal.png" alt="Serenity Livraison"/>
   
   {mode==='login'?<>
     <small>ACCÈS</small>
     <h1>Content de vous revoir</h1>
     <label>Type de compte
       <button type="button" className="custom-select-btn" onClick={()=>setShowLoginRoleModal(true)}>
         {roleLabel(role)}
         <ChevronRight size={16} style={{transform:'rotate(90deg)'}}/>
       </button>
     </label>
     <label>E-mail ou téléphone<input value={email} onChange={e=>setEmail(e.target.value)}/></label>
     <label>Mot de passe<input type="password" value={password} onChange={e=>setPassword(e.target.value)}/></label>
     <label className="terms-check"><input type="checkbox" checked={acceptTerms} onChange={e=>setAcceptTerms(e.target.checked)}/><span>J'accepte les <a href="/confidentialite" target="_blank" rel="noreferrer">conditions d'utilisation</a> et la <a href="/confidentialite" target="_blank" rel="noreferrer">politique de confidentialité</a>.</span></label>
     <div className="auth-actions-spaced"><button type="button" className="btn-primary full" onClick={()=>{if(!acceptTerms){alert('Veuillez accepter les conditions et la politique de confidentialité.');return;}submitLogin();}}>Se connecter <ArrowRight size={16}/></button></div>
     <div className="or-line"><span>ou</span></div>
     <button type="button" className="google-button" onClick={()=>alert('Google Auth à configurer.')}><b>G</b> Continuer avec Google</button>
   </>:step===0?<>
     <small>INSCRIPTION · ÉTAPE 1</small>
     <h1>Choisissez votre profil</h1>
     <div className="role-picker">{roleOptions.map(([id,label,desc])=><button type="button" key={id} className={role===id?'selected':''} onClick={()=>setRole(id)}><b>{label}</b><small>{desc}</small></button>)}</div>
     <div className="auth-actions-spaced"><button type="button" className="btn-primary full" onClick={()=>setStep(1)}>Continuer <ArrowRight size={16}/></button></div>
   </>:<>
     <small>INSCRIPTION · {roleLabel(role).toUpperCase()}</small>
     <h1>Créer votre compte {roleLabel(role)}</h1>
     <div className="method-toggle-v2" role="tablist">{authMethod==='email'?<button type="button" className="active" onClick={()=>setAuthMethod('email')}>Adresse e-mail</button>:<button type="button" onClick={()=>setAuthMethod('email')}>Adresse e-mail</button>}{authMethod==='phone'?<button type="button" className="active" onClick={()=>setAuthMethod('phone')}>Numéro de téléphone</button>:<button type="button" onClick={()=>setAuthMethod('phone')}>Numéro de téléphone</button>}</div>
     {authMethod==='email'?<label>Adresse e-mail<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="vous@exemple.com"/></label>:<label>Numéro de téléphone<input type="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+226 ..."/></label>}
     <label>Mot de passe<input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="8 caractères minimum"/></label>
      <label className="terms-check"><input type="checkbox" checked={acceptTerms} onChange={e=>setAcceptTerms(e.target.checked)}/><span>J'accepte les <a href="/confidentialite" target="_blank" rel="noreferrer">conditions d'utilisation</a> et la <a href="/confidentialite" target="_blank" rel="noreferrer">politique de confidentialité</a>.</span></label>
     {role!=='client'&&<p className="hint">Un formulaire spécifique s'ouvrira pour votre candidature.</p>}
     <div className="auth-actions-spaced">
       <button type="button" className="btn-outline" onClick={()=>setStep(0)}>Retour</button>
              <button type="button" className="btn-primary" onClick={()=>{if(!acceptTerms){alert('Veuillez accepter les conditions et la politique de confidentialité.');return;} if(role==='client'){submitClientRegister();}else{handleProStep1Continue();}}} disabled={submitting}>{role==='client'?'Créer mon compte':'Continuer'} <ArrowRight size={15}/></button>
     </div>
   </>}
   
   <p className="auth-switch">{mode==='login'?'Pas de compte ?':'Déjà un compte ?'} <button type="button" onClick={()=>nav(mode==='login'?'/inscription':'/connexion')}>{mode==='login'?'Créer un compte':'Se connecter'}</button></p>
  </div>
  
  <p className="auth-foot">Serenity Livraison · Un service de Serenity Express Plus</p>

  {showLoginRoleModal && (
    <div className="auth-candidature-backdrop" role="dialog" onClick={(e) => { if (e.target === e.currentTarget) setShowLoginRoleModal(false); }}>
      <div className="auth-candidature-modal" style={{ maxWidth: '400px', marginTop: 'auto', marginBottom: 'auto' }}>
        <button type="button" className="auth-modal-close" onClick={() => setShowLoginRoleModal(false)}><X size={18}/></button>
        <small>SÉLECTION</small>
        <h2>Type de compte</h2>
        <p className="hint">Sélectionnez le profil avec lequel vous souhaitez vous connecter.</p>
        <div className="role-picker" style={{ marginTop: '15px' }}>
          {roleOptions.map(([id,label,desc]) => (
            <button type="button" key={id} className={role===id?'selected':''} onClick={() => { setRole(id); setShowLoginRoleModal(false); }}>
              <b>{label}</b><small>{desc}</small>
            </button>
          ))}
        </div>
      </div>
    </div>
  )}

  {showCandidature&&<div className="auth-candidature-backdrop" role="dialog"><div className="auth-candidature-modal"><button type="button" className="auth-modal-close" onClick={()=>setShowCandidature(false)}><X size={18}/></button><small>CANDIDATURE</small><h2>Compléter ma candidature</h2><p className="hint">Compte : {authMethod==='email'?email:phone}</p>
    
    {role==='courier'&&<>
      <label>Nom complet<input value={name} onChange={e=>setName(e.target.value)}/></label>
      <label>Numéro WhatsApp<input value={whatsapp} onChange={e=>setWhatsapp(e.target.value)}/></label>
      <label>Ville<input value={city} onChange={e=>setCity(e.target.value)}/></label>
      <label>3 quartiers fréquentés (séparés par des virgules)<textarea value={neighborhoods} onChange={e=>setNeighborhoods(e.target.value)}/></label>
      
      {/* Nouveaux boutons d'upload stylisés */}
      <div className="form-two"><SmartUpload label="Pièce d’identité (recto)" value={idFront} onChange={setIdFront} /><SmartUpload label="Pièce d’identité (verso)" value={idBack} onChange={setIdBack} /></div>
      
      <label>Immatriculation de la moto</label>
      <SmartUpload label="Immatriculation (moto / véhicule)" value={bikeRegistration} onChange={setBikeRegistration} />
    </>}

    {role==='restaurant'&&<><label>Nom du responsable<input value={name} onChange={e=>setName(e.target.value)}/></label><label>Nom du restaurant<input value={business} onChange={e=>setBusiness(e.target.value)}/></label><label>Ville<input value={city} onChange={e=>setCity(e.target.value)}/></label><label>Quartier et localisation<input value={address} onChange={e=>setAddress(e.target.value)}/></label><label>Numéro WhatsApp<input value={whatsapp} onChange={e=>setWhatsapp(e.target.value)}/></label></>}
    
    {role==='pharmacy'&&<><label>Nom du responsable<input value={name} onChange={e=>setName(e.target.value)}/></label><label>Nom de la pharmacie<input value={business} onChange={e=>setBusiness(e.target.value)}/></label><label>Ville<input value={city} onChange={e=>setCity(e.target.value)}/></label><label>Quartier et localisation<input value={address} onChange={e=>setAddress(e.target.value)}/></label><SmartSelect label="Type de pharmacie" value={pharmacyType} onChange={setPharmacyType} options={[{value:"moderne",label:"Pharmacie moderne"},{value:"pratique",label:"Pharmacie pratique"}]} /><label>Numéro WhatsApp<input value={whatsapp} onChange={e=>setWhatsapp(e.target.value)}/></label></>}
    
    {role==='merchant'&&<><label>Nom du responsable<input value={name} onChange={e=>setName(e.target.value)}/></label><label>Nom du commerce<input value={business} onChange={e=>setBusiness(e.target.value)}/></label><label>Ville<input value={city} onChange={e=>setCity(e.target.value)}/></label><label>Quartier et localisation<input value={address} onChange={e=>setAddress(e.target.value)}/></label><label>Numéro WhatsApp<input value={whatsapp} onChange={e=>setWhatsapp(e.target.value)}/></label></>}
    
        {role==='gas_seller'&&<>
       <label>Nom du responsable<input value={name} onChange={e=>setName(e.target.value)}/></label>
       <label>Nom du point de vente / boutique<input value={business} onChange={e=>setBusiness(e.target.value)}/></label>
       <label>Ville<input value={city} onChange={e=>setCity(e.target.value)}/></label>
       <label>Quartier / localisation du point de vente<input value={address} onChange={e=>setAddress(e.target.value)}/></label>
       <label>Numéro WhatsApp<input value={whatsapp} onChange={e=>setWhatsapp(e.target.value)}/></label>
       <label>Marques de gaz disponibles</label>
       <div className="chips">{GAS_BRANDS.map(b=><button type="button" key={b} className={gasBrands.includes(b)?'active':''} onClick={()=>toggleGasValue(b,gasBrands,setGasBrands)}>{b}</button>)}</div>
       <label>Poids disponibles</label>
       <div className="chips">{GAS_WEIGHTS.map(w=><button type="button" key={w} className={gasWeights.includes(w)?'active':''} onClick={()=>{toggleGasValue(w,gasWeights,setGasWeights);if(!gasPrices[w])setGasPrices(v=>({...v,[w]:''}))}}>{w}</button>)}</div>
       {gasWeights.map(w=><label key={w}>Prix {w} (FCFA)<input type="number" min="0" value={gasPrices[w]||''} onChange={e=>setGasPrices(v=>({...v,[w]:e.target.value}))}/></label>)}
       <div className="form-two"><label>Bouteilles restantes<input type="number" min="0" value={gasStock} onChange={e=>setGasStock(e.target.value)}/></label><SmartSelect label="Disponibilité" value={gasAvailable?'yes':'no'} onChange={v=>setGasAvailable(v==='yes')} options={[{value:"yes",label:"Disponible"},{value:"no",label:"Indisponible"}]} /></div>
       <label>Point GPS du point de vente<div className="inline-input"><input value={gasGps} onChange={e=>setGasGps(e.target.value)} placeholder="Collez un lien GPS ou des coordonnées"/><button type="button" className="btn-outline" onClick={()=>getGPS(setGasGps)}><MapPin size={15}/> Ma position</button></div></label>
     </>}

{role==='tricycle_driver'&&<>
      <label>Nom et prénom<input value={name} onChange={e=>setName(e.target.value)}/></label>
      <label>Numéro WhatsApp<input value={whatsapp} onChange={e=>setWhatsapp(e.target.value)}/></label>
      <label>Ville<input value={city} onChange={e=>setCity(e.target.value)}/></label>
      <label>4 quartiers où vous êtes régulièrement (séparés par des virgules)<textarea value={neighborhoods} onChange={e=>setNeighborhoods(e.target.value)} placeholder="Ex : Gounghin, Karpala, Dassasgho, Zogona"/></label>
      <p className="hint">Indiquez au minimum 4 quartiers. Vous recevrez les demandes proches de vos zones.</p>
    </>}

    {role==='other'&&<>
      <label>Nom du responsable<input value={name} onChange={e=>setName(e.target.value)}/></label>
      <label>Nom de l'activité<input value={business} onChange={e=>setBusiness(e.target.value)}/></label>
      <label>Ville<input value={city} onChange={e=>setCity(e.target.value)}/></label>
      <label>Quartier et localisation<input value={address} onChange={e=>setAddress(e.target.value)}/></label>
      <label>Numéro WhatsApp<input value={whatsapp} onChange={e=>setWhatsapp(e.target.value)}/></label>
      
      <div className="form-two"><SmartUpload label="Pièce d’identité (recto)" value={idFront} onChange={setIdFront} /><SmartUpload label="Pièce d’identité (verso)" value={idBack} onChange={setIdBack} /></div>
    </>}

    <p className="hint">Votre candidature sera examinée sous <b>24 heures minimum</b>.</p>
    <div className="auth-actions-spaced"><button type="button" className="btn-outline" onClick={()=>setShowCandidature(false)} disabled={submitting}>Annuler</button><button type="button" className="btn-primary" onClick={submitProRegister} disabled={submitting}>Envoyer <ArrowRight size={15}/></button></div>
  </div></div>}

  {submitting&&<div className="auth-loading-overlay"><div className="auth-spinner"/><p>{role==='client'?'Création de votre compte…':(successType==='pro_form'?'Vérification des informations…':'Envoi de votre candidature…')}</p></div>}

  {/* MODALE DE SUCCÈS AVEC LE TEXTE MIS à JOUR */}
  {showSuccessModal&&<div className="success-modal-backdrop"><div className="success-modal"><div className="success-icon-wrapper"><Check size={40} color="#166534" strokeWidth={3}/></div><h2>Réussi</h2><p>{successType==='client'&&"Votre compte a été créé avec succès. Bienvenue sur Serenity !"}{successType==='pro_form'&&"Étape 1 terminée avec succès. Veuillez maintenant compléter votre profil professionnel."}{successType==='pro_finish'&&"Votre candidature a été envoyée avec succès. Elle est actuellement en cours de traitement par notre équipe. Vous recevrez une réponse dans un délai minimum de 24 heures."}</p><button className="success-btn" onClick={handleSuccessAction}>{successType==='pro_form'?"Poursuivre l'inscription":"Continuer"}</button></div></div>}
 </main>;
}
function AdminLogin({db,onLogin,onSetup}){
 const[email,setEmail]=useState('');const[password,setPassword]=useState('');const[setup,setSetup]=useState(false);const[name,setName]=useState('');const[acceptTerms,setAcceptTerms]=useState(false);
 const terms=<label className="terms-check"><input type="checkbox" checked={acceptTerms} onChange={e=>setAcceptTerms(e.target.checked)}/><span>J'accepte les <a href="/confidentialite" target="_blank" rel="noreferrer">conditions d'utilisation</a> et la <a href="/confidentialite" target="_blank" rel="noreferrer">politique de confidentialité</a>.</span></label>;
 const accepted=()=>{if(!acceptTerms){alert('Veuillez accepter les conditions et la politique de confidentialité.');return false}return true};
 return <main className="auth-page"><Link to="/accueil" className="back-link"><ArrowLeft size={16}/> Retour</Link><div className="auth-panel admin-auth"><div className="admin-shield"><ShieldCheck size={30}/></div><small>ESPACE SÉCURISÉ</small><h1>Administration Serenity</h1><p>Accès réservé à l'administrateur.</p>{setup?<><label>Nom de l'administrateur<input value={name} onChange={e=>setName(e.target.value)}/></label><label>Adresse e-mail<input type="email" value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Mot de passe<input type="password" value={password} onChange={e=>setPassword(e.target.value)}/></label>{terms}<button className="btn-primary full" disabled={!!db.admin} onClick={()=>{if(accepted())onSetup({name,email,password})}}>Créer le premier compte administrateur</button></>:<><label>Adresse e-mail<input type="email" value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Mot de passe<input type="password" value={password} onChange={e=>setPassword(e.target.value)}/></label>{terms}<button className="btn-primary full" onClick={()=>{if(accepted())onLogin(email,password,'admin')}}>Se connecter</button><button className="text-button" disabled={!!db.admin} onClick={()=>setSetup(true)}>{db.admin?'Un compte administrateur existe déjà':'Configurer le premier administrateur'}</button></>}</div><p className="auth-foot">Ne partagez jamais vos identifiants administrateur.</p></main>
}

function CartPage({cart,setCart,partner,onSubmit,session,deliveryFee,pricingMode}){const nav=useNavigate();const[address,setAddress]=useState('');const[recipient,setRecipient]=useState('');const[phone,setPhone]=useState('');const[gps,setGps]=useState('');const[voice,setVoice]=useState('');const[paymentProvider,setPaymentProvider]=useState('SassPay');const subtotal=cart.reduce((s,x)=>s+x.price*x.qty,0);useEffect(()=>{if(navigator.geolocation)navigator.geolocation.getCurrentPosition(pos=>{const point=`${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`;setGps(point);setAddress(v=>v||`Position actuelle : ${point}`)},()=>{}, {enableHighAccuracy:true,timeout:9000})},[partner?.id]);return <main className="container workspace"><PageTitle eyebrow="VOTRE SÉLECTION" title="Mon panier" subtitle={partner?`Commande auprès de ${partner.name}`:'Votre panier est vide.'}/>{cart.length===0?<EmptyState text="Ajoutez des plats depuis un restaurant partenaire." action={()=>nav('/restaurants')}/>:<><div className="cart-items">{cart.map(x=><div className="cart-row" key={x.id}><img src={x.image||placeholder} alt={x.name}/><div className="cart-info"><b>{x.name}</b><small>{money(x.price)}</small><div className="qty-controls"><button onClick={()=>setCart(c=>c.map(y=>y.id===x.id?{...y,qty:Math.max(1,y.qty-1)}:y))}>–</button>{x.qty}<button onClick={()=>setCart(c=>c.map(y=>y.id===x.id?{...y,qty:y.qty+1}:y))}>+</button><button className="remove" onClick={()=>setCart(c=>c.filter(y=>y.id!==x.id))}><Trash2 size={14}/></button></div></div><strong>{money(x.price*x.qty)}</strong></div>)}</div><section className="form-card"><h3>Informations de livraison</h3><div className="pickup-source"><Store/><div><b>Lieu de récupération</b><small>{partner?.name||'Établissement'}</small><strong>{partner?.address||'Adresse non renseignée'}</strong></div></div><label>Lieu de destination<input value={address} onChange={e=>setAddress(e.target.value)} placeholder="Votre adresse de livraison"/></label><div className="inline-input"><input value={gps} onChange={e=>setGps(e.target.value)} placeholder="Coordonnées GPS"/><button className="btn-outline" onClick={()=>getGPS(setGps)}><MapPin size={15}/> Ma position</button></div><div className="form-two"><label>Nom du destinataire (facultatif)<input value={recipient} onChange={e=>setRecipient(e.target.value)}/></label><label>Téléphone (facultatif)<input value={phone} onChange={e=>setPhone(e.target.value)}/></label></div><VoiceRecorder onChange={setVoice}/></section><section className="form-card"><h3>Moyen de paiement</h3><div className="payment-choice"><button className={paymentProvider==='SassPay'?'selected':''} onClick={()=>setPaymentProvider('SassPay')}><Wallet/><b>SassPay</b><small>Paiement mobile</small></button></div><p className="hint">Aucun paiement réel n'est déclenché ici.</p></section><section className="summary-card"><h3>Récapitulatif</h3><div><span>Produits</span><b>{money(subtotal)}</b></div><div><span>Frais de livraison</span><b>{deliveryFee===null?(pricingMode==='distance'?'Calcul selon distance':'à configurer'):money(deliveryFee)}</b></div><div className="summary-total"><span>Montant des produits</span><b>{money(subtotal)}</b></div><button className="btn-primary full" onClick={()=>{if(!address.trim()){alert('Veuillez renseigner le lieu de destination.');return}onSubmit({address,recipient,phone,gps,voice,paymentProvider})}}><CreditCard size={17}/> Confirmer la commande</button></section></>}</main>}

function ParcelPage({onSubmit,session,settings,merchants=[]}){const[partnerId,setPartnerId]=useState('');const[description,setDescription]=useState('');const[photo,setPhoto]=useState('');const[pickupQuarter,setPickupQuarter]=useState('');const[pickup,setPickup]=useState('');const[destinationQuarter,setDestinationQuarter]=useState('');const[address,setAddress]=useState('');const[recipient,setRecipient]=useState('');const[phone,setPhone]=useState('');const[gps,setGps]=useState('');const[pickupGps,setPickupGps]=useState('');const[voice,setVoice]=useState('');const[pickupVoice,setPickupVoice]=useState('');const pasteCurrentPosition=async(setter,label)=>{if(!navigator.geolocation){alert('La géolocalisation n\'est pas disponible sur cet appareil.');return}navigator.geolocation.getCurrentPosition(pos=>{const point=`${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`;setter(point);if(label==='pickup')setPickup(v=>v||`Position actuelle : ${point}`);if(label==='delivery')setAddress(v=>v||`Position actuelle : ${point}`);},()=>alert('Impossible de récupérer votre position. Vérifiez l\'autorisation GPS.'),{enableHighAccuracy:true,timeout:12000})};const upload=e=>{const f=e.target.files?.[0];if(!f)return;if(f.size>8*1024*1024){alert('Max 8 Mo.');return}const reader=new FileReader();reader.onload=()=>{const img=new Image();img.onload=()=>{const scale=Math.min(1,1400/Math.max(img.width,img.height));const canvas=document.createElement('canvas');canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);setPhoto(canvas.toDataURL('image/jpeg',.72))};img.src=reader.result};reader.readAsDataURL(f)};return <main className="container workspace"><PageTitle eyebrow="SERVICE COLIS" title="Envoyer un colis"/><div className="parcel-layout"><section className="form-card"><h3>Informations sur le colis</h3><label>Description du colis<textarea value={description} onChange={e=>setDescription(e.target.value)} placeholder="Ex : petit carton, documents, sac..."/></label><SmartUpload label="Photo du colis" value={photo} onChange={setPhoto} />

      <h3>Point de récupération</h3>
      <SmartSelect label="Commerce expéditeur (facultatif)" value={partnerId} placeholder="Indépendant / autre expéditeur" onChange={v=>{setPartnerId(v);const m=merchants.find(x=>x.id===v);if(m?.address)setPickup(m.address);if(m?.city||m?.address)setPickupQuarter(m.city||m.address||'');if(m?.latitude!=null&&m?.longitude!=null)setPickupGps(`${m.latitude}, ${m.longitude}`)}} options={[{value:"",label:"Indépendant / autre expéditeur"},...merchants.map(m=>({value:m.id,label:m.name}))]} />
      <label>Quartier / ville de récupération<input value={pickupQuarter} onChange={e=>setPickupQuarter(e.target.value)} placeholder="Ex : Ouaga 2000, Ouagadougou"/></label>
      <label>Adresse / indication du point de récupération<input value={pickup} onChange={e=>setPickup(e.target.value)} placeholder="Décrivez le lieu de récupération"/></label>
      <label>Position GPS du point de récupération<div className="inline-input"><input value={pickupGps} onChange={e=>setPickupGps(e.target.value)} placeholder="Collez un lien GPS ou des coordonnées"/><button type="button" className="btn-outline" onClick={()=>pasteCurrentPosition(setPickupGps,'pickup')}><MapPin size={15}/> Coller ma position actuelle</button></div></label>
      <VoiceRecorder label="Message vocal du point de récupération" hint="Facultatif - indiquez clairement le lieu de récupération" onChange={setPickupVoice}/>

      <h3>Point de livraison</h3>
      <label>Quartier / ville de livraison<input value={destinationQuarter} onChange={e=>setDestinationQuarter(e.target.value)} placeholder="Ex : Karpala, Ouagadougou"/></label>
      <label>Adresse / indication du point de livraison<input value={address} onChange={e=>setAddress(e.target.value)} placeholder="Décrivez le lieu de livraison"/></label>
      <label>Position GPS du point de livraison<div className="inline-input"><input value={gps} onChange={e=>setGps(e.target.value)} placeholder="Collez un lien GPS ou des coordonnées"/><button type="button" className="btn-outline" onClick={()=>pasteCurrentPosition(setGps,'delivery')}><MapPin size={15}/> Coller ma position actuelle</button></div></label>
      <div className="form-two"><label>Nom du destinataire (facultatif)<input value={recipient} onChange={e=>setRecipient(e.target.value)} placeholder="Nom du destinataire"/></label><label>Téléphone du destinataire<input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="Ex : +226 ..."/></label></div>
      <VoiceRecorder label="Message vocal du point de livraison" hint="Facultatif - indiquez clairement le lieu de livraison" onChange={setVoice}/>

      <button className="btn-primary full" onClick={()=>{if(!description||!pickup||!address||!photo){alert('Veuillez renseigner la description, la photo, le point de récupération et le point de livraison.');return}onSubmit({description,photo,pickupAddress:pickup,pickupQuarter,pickupGps,address,destinationQuarter,recipient,phone,gps,voice,pickupVoice,partnerId})}}>Envoyer la demande <ArrowRight size={16}/></button>
    </section>
    <aside className="info-panel"><Package size={26}/><h3>Comment ça fonctionne ?</h3><ol><li>Vous décrivez votre colis et ajoutez une photo.</li><li>Vous indiquez clairement les points de récupération et de livraison (quartier, GPS, vocal si besoin).</li><li>Un livreur est affecté et la livraison est suivie depuis l'application.</li></ol><p className="hint">Astuce : vous pouvez coller votre position actuelle ou coller un lien/coordonnées GPS.</p></aside></div></main>}
function Dashboard({session,user,logout,db,orders,updateOrder,assignCourier,notify,setToast,persist}){const role=session.role;const[drawer,setDrawer]=useState(false);if(!user)return <main className="container workspace"><div className="approval-modal-backdrop"><div className="approval-lock approval-modal" style={{textAlign:'center',margin:'auto'}}><div className="approval-icon"><UserRound/></div><h2>Compte introuvable sur cet appareil</h2><p>Reconnectez-vous pour synchroniser votre espace.</p><button className="btn-primary full" onClick={logout}><LogOut size={15}/> Se déconnecter</button></div></div></main>;return <main className="container workspace"><div className="account-top"><button className="drawer-trigger" onClick={()=>setDrawer(true)}><Menu/></button><div className="account-identity"><small>ESPACE {roleLabel(role).toUpperCase()}</small><h1>Mon compte Serenity</h1><p>{user?.name||user?.businessName||user?.email||user?.phone||roleLabel(role)}</p></div></div>
 {drawer&&<div className="drawer-backdrop" onClick={()=>setDrawer(false)}><aside className="profile-drawer" onClick={e=>e.stopPropagation()}><button className="drawer-close" onClick={()=>setDrawer(false)}><X/></button><div className="drawer-user"><div className="profile-avatar"><UserRound/></div><b>{user?.name||user?.businessName||'Mon compte'}</b><small>{roleLabel(role)}</small></div>{role==='client'&&<Link to="/espace/client"><Home/> Mon espace Sérénité</Link>}{role==='courier'&&<Link to="/espace/livreur/scanner"><QrCode/> Espace livreur &amp; QR</Link>}{['restaurant','merchant','pharmacy','other','gas_seller'].includes(role)&&<Link to="/espace/partenaire/qr"><QrCode/> Espace partenaire &amp; QR</Link>}{role==='tricycle_driver'&&<Link to="/espace/livreur/scanner"><QrCode/> Espace chauffeur &amp; QR</Link>}<Link to="/profil"><UserRound/> Mon profil</Link><Link to="/notifications"><Bell/> Notifications</Link><Link to="/parametres"><Settings/> Paramètres</Link><button className="drawer-logout" onClick={()=>{setDrawer(false);logout()}}><LogOut/> Se déconnecter</button></aside></div>}
 {role==='client'&&<ClientDashboard orders={orders} user={user}/>}
 {role==='courier'&&<CourierDashboard user={user} logout={logout} db={db} orders={orders} updateOrder={updateOrder} setToast={setToast} persist={persist}/>}
 {['restaurant','merchant','pharmacy','other'].includes(role)&&<PartnerDashboard user={user} logout={logout} db={db} orders={orders} updateOrder={updateOrder} setToast={setToast} persist={persist}/>}
 {role==='gas_seller'&&<GasSellerDashboard user={user} logout={logout} db={db} orders={orders} updateOrder={updateOrder} setToast={setToast} persist={persist}/>}
 {role==='tricycle_driver'&&<TricycleDriverDashboard user={user} logout={logout} db={db} orders={orders} updateOrder={updateOrder} setToast={setToast} persist={persist}/>}
 {role==='admin'&&<AdminDashboard db={db} orders={db.orders} updateOrder={updateOrder} assignCourier={assignCourier} notify={notify} setToast={setToast} persist={persist}/>}
 </main>}

function ClientDashboard({orders}){return <><div className="account-shortcuts"><Link to="/panier"><ShoppingCart/><b>Mon panier</b></Link><Link to="/commandes"><ClipboardList/><b>Mes commandes</b></Link><Link to="/statistiques"><BarChart3/><b>Statistiques</b></Link><Link to="/historique"><History/><b>Historique</b></Link></div><div className="dashboard-section-head"><div><small>VOTRE ACTIVITÉ</small><h2>Commandes récentes</h2></div><Link to="/commandes">Tout voir</Link></div><OrderList orders={orders.slice(0,5)}/></>}
function CourierDashboard({user,db,orders,updateOrder,setToast,persist,logout}){
  useEffect(()=>{
    if(user?.status==='approved'&&navigator.geolocation)navigator.geolocation.getCurrentPosition(pos=>persist({...db,users:db.users.map(u=>u.id===user.id?{...u,lastLocation:{lat:pos.coords.latitude,lng:pos.coords.longitude,updatedAt:now()}}:u)}),()=>{}, {enableHighAccuracy:true,timeout:12000})
  },[user?.id,user?.status]);

  if(user?.status!=='approved'){
    return (
      <main className="container workspace">
        <div className="approval-modal-backdrop">
          <div className="approval-lock approval-modal" style={{ textAlign: 'center', margin: 'auto' }}>
            <div className="approval-icon"><Clock3/></div>
            <small>VÉRIFICATION DU COMPTE</small>
            <h2>Votre candidature est en cours de traitement</h2>
            <p>Le délai de traitement est de <b>24 heures minimum</b>. Votre espace sera activé après validation de votre dossier par notre équipe.</p>
            <Link to="/accueil" className="btn-primary full" style={{ marginTop: '20px' }}>Retour à l'accueil</Link>
            <button type="button" className="btn-outline full" style={{ marginTop: '10px' }} onClick={logout}><LogOut size={15}/> Se déconnecter</button>
          </div>
        </div>
      </main>
    );
  }

  const active=orders.find(o=>['picked','delivering'].includes(o.status));
  const pending=orders.find(o=>o.courierId===user.id&&['assigned','accepted','preparing','ready'].includes(o.status));
  const available=db.orders.filter(o=>o.status==='ready'&&!o.courierId);
  const accept=o=>{if(pending){setToast('Déjà une mission.');return}updateOrder(o,'assigned',{courierId:user.id,assignmentMode:'courier'});};

  return (
    <>
      <div className="courier-availability">
        <span><b>Disponibilité</b></span>
        <button className={user?.isAvailable===false?'toggle':'toggle active'} onClick={()=>persist({...db,users:db.users.map(u=>u.id===user.id?{...u,isAvailable:u.isAvailable===false}:u)})}>{user?.isAvailable===false?'Indisponible':'Disponible'}</button>
      </div>
      <div className="stats-row">
        <Stat icon={<Bike/>} label="Active" value={active?'1':'0'}/>
        <Stat icon={<ClipboardList/>} label="Attente" value={pending?'1':'0'}/>
        <Stat icon={<Wallet/>} label="Terminées" value={orders.filter(o=>o.status==='delivered').length}/>
      </div>
      <PageTitle eyebrow="EN COURS" title="Ma mission"/>
      {active?<CourierMission order={active} updateOrder={updateOrder}/>:<EmptyState text="Aucune livraison."/>}
      <PageTitle eyebrow="EN ATTENTE" title="Prochaine"/>
      {pending?<CourierMission order={pending} updateOrder={updateOrder} waiting={!!active}/>:<EmptyState text="Aucune."/>}
      <PageTitle eyebrow="NOUVELLES" title="Disponibles"/>
      <OrderList orders={available} action={accept} actionLabel="Accepter"/>
      <PageTitle eyebrow="HISTORIQUE" title="Livraisons terminées"/>
      {(() => { const done = orders.filter(o => o.courierId === user.id && ['delivered', 'cancelled'].includes(o.status)); return done.length ? <OrderList orders={done.slice(0, 10)} /> : <EmptyState text="Aucune livraison terminée pour le moment." />; })()}
    </>
  );
}
function CourierMission({order,updateOrder,waiting=false}){const[scan,setScan]=useState(false);return <article className="mission-card"><div className="mission-head"><b>{order.id}</b><Status status={order.status}/></div><p>{order.partnerName||order.pickupName}</p>{(order.recipient||order.phone)&&<div className="mission-contact">{order.recipient&&<b>Destinataire : {order.recipient}</b>}{order.phone&&<a href={`tel:${order.phone}`} className="btn-outline tiny"><Phone size={13}/> Appeler</a>}</div>}<div className="mission-address"><span><MapPin/> Récupération</span><b>{order.pickupAddress||order.partnerName}</b>{order.pickupPhone&&<a href={`tel:${order.pickupPhone}`} className="btn-outline tiny"><Phone size={13}/> Appeler</a>}<span><Navigation/> Destination</span><b>{order.address}</b></div>{order.voice&&<div className="voice-box"><Mic/> Vocal <audio controls src={order.voice}/></div>}{waiting&&<p className="hint">Terminez la mission active.</p>}<div className="mission-actions">{((order.kind==='parcel'&&order.status==='assigned')||(order.kind==='meal'&&order.status==='ready'))&&!waiting&&<button className="btn-primary" onClick={()=>setScan(true)}><QrCode/> Scanner QR</button>}{order.status==='picked'&&<button className="btn-primary" onClick={()=>updateOrder(order,'delivering')}>Démarrer</button>}{order.status==='delivering'&&<button className="btn-primary" onClick={()=>setScan(true)}><QrCode/> Scanner QR</button>}</div>{scan&&<div className="scan-panel"><QrScanner expected={order.status==='assigned'||order.status==='ready'?order.pickupQr:order.dropQr} onValid={()=>{updateOrder(order,order.status==='assigned'||order.status==='ready'?'delivering':'delivered',{pickupConfirmedAt:now()});setScan(false)}} onCancel={()=>setScan(false)}/></div>}</article>}

function PartnerDashboard({user,db,orders,updateOrder,setToast,persist,logout}){
  const[editing,setEditing]=useState(false);const[editingPrice,setEditingPrice]=useState(null);const[priceDraft,setPriceDraft]=useState('');
  const defaultCategory=user?.role==='restaurant'?'Plats locaux':user?.role==='pharmacy'?'Médicaments':user?.role==='merchant'?'Produits':'Services';
  const[form,setForm]=useState({name:'',description:'',price:'',category:defaultCategory,image:''});
  const partner=db.partners.find(p=>p.id===user?.partnerId);
  const[paymentPhone,setPaymentPhone]=useState(partner?.paymentPhone||'');
  const products=db.products.filter(p=>p.partnerId===partner?.id);
  const canManage=user?.status==='approved'&&partner?.status==='approved';
  const label={restaurant:'Menu',merchant:'Catalogue',pharmacy:'Catalogue',other:'Services'}[user?.role]||'Catalogue';

  if(user?.status!=='approved'){
    return (
      <main className="container workspace">
        <div className="approval-modal-backdrop">
          <div className="approval-lock approval-modal" style={{ textAlign: 'center', margin: 'auto' }}>
            <div className="approval-icon"><Clock3/></div>
            <small>VÉRIFICATION DU COMPTE</small>
            <h2>Votre candidature est en cours de traitement</h2>
            <p>Notre équipe examine les informations de votre établissement. Le délai de traitement est de <b>24 heures minimum</b>.</p>
            <p className="hint">Après validation, vous pourrez finaliser votre page publique, publier vos menus ou produits et recevoir des commandes.</p>
            <Link to="/accueil" className="btn-primary full" style={{ marginTop: '20px' }}>Retour à l'accueil</Link>
            <button type="button" className="btn-outline full" style={{ marginTop: '10px' }} onClick={logout}><LogOut size={15}/> Se déconnecter</button>
          </div>
        </div>
      </main>
    );
  }

  const add=()=>{if(!form.name||!form.price){setToast('Nom et prix requis.');return}const p={...form,id:uid(),partnerId:partner.id,price:Number(form.price),available:true,status:'pending',image:form.image||placeholder};persist({...db,products:[p,...db.products]});setForm({name:'',description:'',price:'',category:defaultCategory,image:''});setEditing(false);setToast('Publication envoyée : elle sera visible après validation de l’administration.')};
  const update=(id,patch)=>persist({...db,products:db.products.map(p=>p.id===id?{...p,...patch}:p)});
  const uploadImage=e=>{const f=e.target.files?.[0];if(!f)return;const r=new FileReader();r.onload=()=>{const img=new Image();img.onload=()=>{const scale=Math.min(1,1200/Math.max(img.width,img.height));const c=document.createElement('canvas');c.width=Math.round(img.width*scale);c.height=Math.round(img.height*scale);c.getContext('2d').drawImage(img,0,0,c.width,c.height);setForm(v=>({...v,image:c.toDataURL('image/jpeg',.78)}))};img.src=r.result};r.readAsDataURL(f)};

  return (
    <>
      <div className="stats-row">
        <Stat icon={<ClipboardList/>} label="Commandes" value={orders.length}/>
        <Stat icon={<Clock3/>} label="à traiter" value={orders.filter(o=>['new','accepted','preparing'].includes(o.status)).length}/>
        <Stat icon={<Store/>} label="Publications" value={products.length}/>
      </div>
      <div className="partner-profile-card">
        <img src={partner?.image||'/assets/restaurants/restaurant-cover-placeholder.jpg'} alt={partner?.name||''}/>
        <div>
          <small>ÉTABLISSEMENT</small>
          <h2>{partner?.name||user?.businessName}</h2>
          <p>{partner?.address||'Adresse à compléter'} · {roleLabel(user?.role)}</p>
          <Status status={partner?.status||user?.status}/>
        </div>
      </div>
      
      {canManage && <>
        <div className="dashboard-section-head">
          <div><small>PRO</small><h2>{label}</h2></div>
          <button className="btn-primary tiny" onClick={()=>setEditing(v=>!v)}><Plus size={15}/> Ajouter</button>
        </div>
        
        {editing && <div className="form-card">
          <label>Nom<input value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label>
          <label>Description<input value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></label>
          <div className="form-two">
            <label>Prix (FCFA)<input type="number" value={form.price} onChange={e=>setForm({...form,price:e.target.value})}/></label>
            <label>Catégorie<input value={form.category} onChange={e=>setForm({...form,category:e.target.value})}/></label>
          </div>
          <SmartUpload label="Photo du produit" value={form.image} onChange={v=>setForm(f=>({...f,image:v}))} />
          <button className="btn-primary" onClick={add}>Publier</button>
        </div>}
        
        <div className="managed-products">
          {products.map(p=><article className="managed-product" key={p.id}><img src={p.image||placeholder} alt={p.name}/><div><b>{p.name}</b><small>{p.category} · {money(p.price)}</small><small style={{display:'block',marginTop:2,fontWeight:700,color:p.status==='pending'?'#b7791f':p.status==='rejected'?'#c0392b':'#239b68'}}>{p.status==='pending'?'En attente de validation':p.status==='rejected'?'Refusée':'Validée / visible'}</small>{editingPrice===p.id&&<div className="price-edit-row"><input type="number" value={priceDraft} onChange={e=>setPriceDraft(e.target.value)}/><button className="btn-primary tiny" onClick={()=>{if(priceDraft!==''&&Number(priceDraft)>=0){update(p.id,{price:Number(priceDraft)});setEditingPrice(null)}}}>OK</button><button className="btn-outline tiny" onClick={()=>setEditingPrice(null)}>X</button></div>}<div className="managed-actions"><button className="btn-outline tiny" onClick={()=>{setEditingPrice(p.id);setPriceDraft(String(p.price))}}><Pencil size={13}/> Prix</button><button className="btn-outline tiny" onClick={()=>update(p.id,{available:!p.available})}>{p.available?<EyeOff size={13}/>:<Eye size={13}/>} {p.available?'Retirer':'Mettre'}</button><button className="icon-button danger" onClick={()=>{if(confirm('Supprimer ?'))persist({...db,products:db.products.filter(x=>x.id!==p.id)})}}><Trash2 size={15}/></button></div></div></article>)}
          {!products.length&&<EmptyState text="Aucune publication."/>}
        </div>
        
        <PageTitle eyebrow="INFOS" title="Établissement"/>
        <div className="form-card">
          <button className="btn-outline" onClick={()=>{if(!navigator.geolocation){setToast('Pas de GPS.');return}navigator.geolocation.getCurrentPosition(pos=>{persist({...db,partners:db.partners.map(p=>p.id===partner?.id?{...p,latitude:pos.coords.latitude,longitude:pos.coords.longitude}:p)});setToast('GPS enregistré.')},()=>setToast('Erreur GPS.'),{enableHighAccuracy:true})}}><MapPin size={15}/> GPS Établissement</button>
          <label>Nom<input defaultValue={partner?.name||''} onBlur={e=>persist({...db,partners:db.partners.map(p=>p.id===partner?.id?{...p,name:e.target.value}:p)})}/></label>
          <label>Adresse<input defaultValue={partner?.address||''} onBlur={e=>persist({...db,partners:db.partners.map(p=>p.id===partner?.id?{...p,address:e.target.value}:p)})}/></label>
          <SmartUpload label="Logo de l’établissement" value={partner?.image} onChange={v=>persist({...db,partners:db.partners.map(p=>p.id===partner?.id?{...p,image:v}:p)})} />
          <label>Description<textarea defaultValue={partner?.description||''} onBlur={e=>persist({...db,partners:db.partners.map(p=>p.id===partner?.id?{...p,description:e.target.value}:p)})}/></label>
        </div>
        
        <PageTitle eyebrow="PAIEMENT" title="SassPay"/>
        <div className="form-card">
          <label>Numéro marchand<input value={paymentPhone} onChange={e=>setPaymentPhone(e.target.value)}/></label>
          <button className="btn-primary" onClick={()=>{persist({...db,partners:db.partners.map(p=>p.id===partner?.id?{...p,paymentLabel:'SassPay',paymentPhone}:p)});setToast('Enregistré.')}}>Enregistrer</button>
        </div>
        
        <PageTitle eyebrow="COMMANDES" title="Reçues"/>
        <OrderList orders={orders} action={o=>updateOrder(o,['new','assigned'].includes(o.status)?'accepted':o.status==='accepted'?'preparing':'ready')} actionLabel="Suivant" showPickupQr hideAddress hideCustomer/>
      </>}
    </>
  );
}

function GasSellerDashboard({user,db,orders,updateOrder,setToast,persist,logout}){
 const partner=db.partners.find(p=>p.id===user?.partnerId);
 const[brands,setBrands]=useState(partner?.gasBrands||[]);
 const[weights,setWeights]=useState(partner?.gasWeights||[]);
 const[prices,setPrices]=useState(partner?.gasPrices||{});
 const[stock,setStock]=useState(partner?.gasStock!=null?String(partner.gasStock):'');
 const[available,setAvailable]=useState(partner?.gasAvailable!==false);
 const[point,setPoint]=useState(partner?.gps||'');
 const[quarter,setQuarter]=useState(partner?.gasLocation||partner?.address||'');
 const[city,setCity]=useState(partner?.city||user?.city||'');
 const toggle=(value,list,setter)=>setter(list.includes(value)?list.filter(x=>x!==value):[...list,value]);
 if(user?.status!=='approved'||partner?.status!=='approved')return <div className="approval-modal-backdrop"><div className="approval-lock approval-modal" style={{textAlign:'center',margin:'auto'}}><div className="approval-icon"><Clock3/></div><small>VÉRIFICATION DU COMPTE</small><h2>Votre candidature est en cours de traitement</h2><p>Le dossier de votre point de vente est examiné par l'administration. Le délai de traitement est de <b>24 heures minimum</b>.</p><Link to="/accueil" className="btn-primary full" style={{marginTop:20}}>Retour à l'accueil</Link><button type="button" className="btn-outline full" style={{marginTop:10}} onClick={logout}><LogOut size={15}/> Se déconnecter</button></div></div>;
 const save=()=>{
  if(!brands.length){setToast('Choisissez au moins une marque.');return}
  if(!weights.length){setToast('Choisissez au moins un poids.');return}
  if(stock===''){setToast('Indiquez le nombre de bouteilles restantes.');return}
  const gp=parsePoint(point);
  persist({...db,partners:db.partners.map(p=>p.id===partner.id?{...p,gasBrands:brands,gasWeights:weights,gasPrices:prices,gasStock:Number(stock),gasAvailable:available,gasLocation:quarter,city,gps:point,latitude:gp?.lat??null,longitude:gp?.lng??null}:p)});
  setToast('Informations enregistrées.');
 };
 const gasOrders=orders.filter(o=>o.kind==='gas');
 return <>
  <div className="stats-row"><Stat icon={<ClipboardList/>} label="Commandes gaz" value={gasOrders.length}/><Stat icon={<ShoppingBag/>} label="Stock" value={partner?.gasStock??0}/><Stat icon={<Clock3/>} label="à traiter" value={gasOrders.filter(o=>['new','accepted','preparing'].includes(o.status)).length}/></div>
  <div className="partner-profile-card"><img src={partner?.image||'/assets/restaurants/restaurant-cover-placeholder.jpg'} alt={partner?.name||''}/><div><small>POINT DE VENTE GAZ</small><h2>{partner?.name||user?.businessName}</h2><p>{partner?.address||quarter||'Adresse à compléter'} · {city}</p><Status status={partner?.status||user?.status}/></div></div>
  <PageTitle eyebrow="PRODUITS" title="Ventes de gaz"/>
  <div className="form-card">
   <label>Marques disponibles</label><div className="chips">{GAS_BRANDS.map(b=><button type="button" key={b} className={brands.includes(b)?'active':''} onClick={()=>toggle(b,brands,setBrands)}>{b}</button>)}</div>
   <label>Poids disponibles</label><div className="chips">{GAS_WEIGHTS.concat(weights.filter(w=>!GAS_WEIGHTS.includes(w))).map(w=><button type="button" key={w} className={weights.includes(w)?'active':''} onClick={()=>toggle(w,weights,setWeights)}>{w}</button>)}</div>
   {weights.map(w=><label key={w}>Prix {w} (FCFA)<input type="number" min="0" value={prices[w]||''} onChange={e=>setPrices(v=>({...v,[w]:e.target.value}))}/></label>)}
   <div className="form-two"><label>Bouteilles restantes<input type="number" min="0" value={stock} onChange={e=>setStock(e.target.value)}/></label><SmartSelect label="Disponibilité" value={available?'yes':'no'} onChange={v=>setAvailable(v==='yes')} options={[{value:"yes",label:"Disponible"},{value:"no",label:"Indisponible"}]} /></div>
   <div className="form-two"><label>Quartier / localisation<input value={quarter} onChange={e=>setQuarter(e.target.value)}/></label><label>Ville<input value={city} onChange={e=>setCity(e.target.value)}/></label></div>
   <label>Point GPS<div className="inline-input"><input value={point} onChange={e=>setPoint(e.target.value)} placeholder="Collez un lien GPS ou des coordonnées"/><button type="button" className="btn-outline" onClick={()=>getGPS(setPoint)}><MapPin size={15}/> Ma position</button></div></label>
   <button className="btn-primary" onClick={save}>Enregistrer</button>
  </div>
  <PageTitle eyebrow="COMMANDES" title="Demandes de gaz"/>
  <OrderList orders={gasOrders} action={o=>updateOrder(o,o.status==='new'?'accepted':o.status==='accepted'?'preparing':'ready')} actionLabel="Suivant" showPickupQr/>
 </>
}

function TricycleDriverDashboard({user,db,orders,updateOrder,setToast,persist,logout}){
 const[neighborhoods,setNeighborhoods]=useState((user?.neighborhoods||[]).join(', '));
 const[city,setCity]=useState(user?.city||'');
 const[point,setPoint]=useState(user?.gps||'');
 const[available,setAvailable]=useState(user?.isAvailable!==false);
 if(user?.status!=='approved')return <div className="approval-modal-backdrop"><div className="approval-lock approval-modal" style={{textAlign:'center',margin:'auto'}}><div className="approval-icon"><Clock3/></div><small>VÉRIFICATION DU COMPTE</small><h2>Votre candidature est en cours de traitement</h2><p>Vos quartiers et votre dossier sont vérifiés par l'administration. Le délai de traitement est de <b>24 heures minimum</b>.</p><Link to="/accueil" className="btn-primary full" style={{marginTop:20}}>Retour à l'accueil</Link><button type="button" className="btn-outline full" style={{marginTop:10}} onClick={logout}><LogOut size={15}/> Se déconnecter</button></div></div>;
 const save=()=>{
  const list=neighborhoods.split(',').map(x=>x.trim()).filter(Boolean);
  if(list.length<4){setToast('Indiquez au moins 4 quartiers.');return}
  if(!city.trim()){setToast('La ville est requise.');return}
  const gp=parsePoint(point);
  persist({...db,users:db.users.map(u=>u.id===user.id?{...u,neighborhoods:list,city,gps:point,lastLocation:gp?{lat:gp.lat,lng:gp.lng,updatedAt:now()}:u.lastLocation,isAvailable:available}:u)});
  setToast('Zones enregistrées.');
 };
 const requests=orders.filter(o=>o.kind==='tricycle');
 const active=requests.find(o=>['accepted','assigned','picked','delivering'].includes(o.status));
 const pending=requests.filter(o=>o.status==='new');
 const mapFor=value=>value?.startsWith('http')?value:(value?`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(value)}`:'');
 return <>
  <div className="courier-availability"><span><b>Disponibilité</b></span><button className={available?'toggle active':'toggle'} onClick={()=>setAvailable(v=>!v)}>{available?'Disponible':'Indisponible'}</button></div>
  <div className="stats-row"><Stat icon={<Bike/>} label="Active" value={active?1:0}/><Stat icon={<ClipboardList/>} label="Nouvelles" value={pending.length}/><Stat icon={<Check/>} label="Terminées" value={requests.filter(o=>o.status==='delivered').length}/></div>
  <PageTitle eyebrow="ZONES" title="Mes quartiers"/>
  <div className="form-card">
   <label>Quartiers desservis (4 minimum)<textarea value={neighborhoods} onChange={e=>setNeighborhoods(e.target.value)} placeholder="Ex : Gounghin, Karpala, Dassasgho, Zogona"/></label>
   <div className="form-two"><label>Ville<input value={city} onChange={e=>setCity(e.target.value)}/></label><label>Point GPS<div className="inline-input"><input value={point} onChange={e=>setPoint(e.target.value)} placeholder="Coordonnées ou lien"/><button type="button" className="btn-outline" onClick={()=>getGPS(setPoint)}><MapPin size={15}/> Ma position</button></div></label></div>
   <button className="btn-primary" onClick={save}>Enregistrer mes zones</button>
  </div>
  <PageTitle eyebrow="EN COURS" title="Ma course"/>
  {active?<article className="mission-card"><div className="mission-head"><b>{active.id}</b><Status status={active.status}/></div><p>{active.parcelDescription||'Transport tricycle'}</p><div className="mission-address"><span><MapPin/> Départ</span><b>{active.pickupAddress||'-'} {active.pickupQuarter?`(${active.pickupQuarter})`:''}</b><span><Navigation/> Livraison</span><b>{active.address||'-'} {active.destinationQuarter?`(${active.destinationQuarter})`:''}</b></div>{active.voice&&<div className="voice-box"><Mic/> Vocal <audio controls src={active.voice}/></div>}<Link className="btn-outline tiny" to={`/commande/${active.id}`}>Voir le détail</Link></article>:<EmptyState text="Aucune course en cours."/>}
  <PageTitle eyebrow="NOUVELLES" title="Demandes reçues"/>
  {pending.length?pending.map(o=><article className="mission-card" key={o.id}><div className="mission-head"><b>{o.id}</b><Status status={o.status}/></div><p>{o.parcelDescription||'Transport tricycle'}</p><div className="mission-address"><span><MapPin/> Départ</span><b>{o.pickupAddress||'-'} {o.pickupQuarter?`(${o.pickupQuarter})`:''}</b>{mapFor(o.pickupGps)&&<a className="btn-outline tiny" href={mapFor(o.pickupGps)} target="_blank" rel="noreferrer">GPS départ</a>}<span><Navigation/> Livraison</span><b>{o.address||'-'} {o.destinationQuarter?`(${o.destinationQuarter})`:''}</b>{mapFor(o.gps)&&<a className="btn-outline tiny" href={mapFor(o.gps)} target="_blank" rel="noreferrer">GPS livraison</a>}</div>{(o.pickupVoice||o.voice)&&<div className="voice-box"><Mic/> Vocaux {o.pickupVoice&&<audio controls src={o.pickupVoice}/>} {o.voice&&<audio controls src={o.voice}/>}</div>}<div className="mission-actions"><button className="btn-primary" disabled={!available} onClick={()=>updateOrder(o,'accepted',{acceptedBy:user.id})}>Accepter</button><button className="btn-outline" onClick={()=>updateOrder(o,'new',{courierId:null,assignmentMode:null,postponedBy:user.id})}>Reporter</button></div></article>):<EmptyState text="Aucune nouvelle demande."/>}
 </>
}

function AdminDashboard({db,orders,updateOrder,assignCourier,notify,setToast,persist}){
 const[section,setSection]=useState('overview');
 const[mode,setMode]=useState(db.settings.pricingMode);const[fixed,setFixed]=useState(db.settings.fixedFee);const[perKm,setPerKm]=useState(db.settings.perKm);const[baseFee,setBaseFee]=useState(db.settings.baseFee||0);
 const[zoneName,setZoneName]=useState('');const[autoAssign,setAutoAssign]=useState(db.settings.autoAssign!==false);const[courierPick,setCourierPick]=useState({});
 
 /* Nouveaux états pour la notification */
 const[broadcastMsg,setBroadcastMsg]=useState(''); const[broadcastTarget,setBroadcastTarget]=useState('all');

 const couriers=db.users.filter(u=>u.role==='courier'&&u.status==='approved'&&u.isAvailable!==false);
 const requests=db.users.filter(u=>['courier','restaurant','merchant','pharmacy','gas_seller','tricycle_driver','other'].includes(u.role)&&u.status==='pending');
 const pendingOrders=orders.filter(o=>!o.courierId&&['new','ready','accepted'].includes(o.status));
 const assignedPending=orders.filter(o=>o.status==='assigned');
 
 const exportOrders=()=>{const rows=[['Référence','Type','Date','Client','Partenaire','Adresse','Statut','Montant produit','Frais livraison','Livreur'],...orders.map(o=>[o.id,o.kind,new Date(o.createdAt).toLocaleString('fr-FR'),o.customerEmail||'',o.partnerName||'',o.address||'',statusLabel(o.status),o.totalProduct||0,o.deliveryFee??'',o.courierId||''])];const csv='\uFEFF'+rows.map(row=>row.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(';')).join('\n');const blob=new Blob([csv],{type:'text/csv;charset=utf-8'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='serenity.csv';a.click();URL.revokeObjectURL(a.href)};
 const saveSettings=()=>{persist({...db,settings:{...db.settings,pricingMode:mode,fixedFee:Number(fixed),baseFee:Number(baseFee),perKm:Number(perKm),autoAssign}});setToast('Enregistré.');};
 const approve=(u,status)=>{persist({...db,users:db.users.map(x=>x.id===u.id?{...x,status}:x),partners:db.partners.map(x=>x.ownerId===u.id?{...x,status}:x)});notify(`${roleLabel(u.role)} : ${statusLabel(status)}.`,[u.id,'admin']);};

 /* Fonction d'envoi de la notification */
 const sendBroadcast = () => {
   if(!broadcastMsg.trim()) { setToast('Le message est vide.'); return; }
   let targetUsers = [];
   if(broadcastTarget === 'all') targetUsers = db.users.map(u => u.id);
   else targetUsers = db.users.filter(u => u.role === broadcastTarget).map(u => u.id);
   
   const n = { id: uid(), message: `[ANNONCE] ${broadcastMsg}`, createdAt: now(), read: false, recipients: [...targetUsers, 'admin'] };
   persist({...db, notifications: [n, ...db.notifications]});
   setBroadcastMsg('');
   setToast('Notification envoyée avec succès !');
 };

 return <>
 <div className="admin-banner"><div><ShieldCheck/><span><b>Administration</b><small>Serenity Livraison</small></span></div></div>
 
 <div className="admin-nav">
   {[['overview','Vue générale'],['orders','Commandes'],['approvals','Validations'],['partners','Partenaires'],['publications','Publications'],['couriers','Livreurs'],['pricing','Tarification'],['zones','Zones'],['history','Historique'],['announcements','Pubs Accueil'],['notifications','Notifications'],['settings','Paramètres']].map(([id,label])=><button className={section===id?'active':''} onClick={()=>setSection(id)} key={id}>{label}</button>)}
 </div>

 {section==='overview'&&<>
   <div className="dashboard-header">
     <div><h1>Vue d'ensemble</h1><p>Voici l'activité de votre plateforme aujourd'hui.</p></div>
   </div>
   <div className="stats-row five">
     <Stat icon={<ClipboardList/>} label="Commandes" value={orders.length}/>
     <Stat icon={<Bike/>} label="Livreurs" value={couriers.length}/>
     <Stat icon={<Utensils/>} label="Restos" value={db.partners.filter(p=>p.role==='restaurant'&&p.status==='approved').length}/>
     <Stat icon={<Pill/>} label="Pharmacies" value={db.partners.filter(p=>p.role==='pharmacy'&&p.status==='approved').length}/>
     <Stat icon={<ShoppingBag/>} label="Commerces" value={db.partners.filter(p=>p.role==='merchant'&&p.status==='approved').length}/>
   </div>
   <PageTitle eyebrow="RÉCENT" title="Commandes récentes"/>
   <OrderList orders={orders.slice(0,6)}/>
   <PageTitle eyebrow="à TRAITER" title="Demandes en attente"/>
   <ApprovalList users={requests} approve={approve}/>
 </>}

 {/* ... (les autres sections restent identiques, ajoutez juste celle-ci avant settings) ... */}
 
 {section==='publications'&&<>
   <PageTitle eyebrow="MODÉRATION" title="Publications partenaires"/>
   <p className="hint" style={{marginBottom:12}}>Validez les plats, produits et services envoyés par les partenaires avant leur visibilité publique.</p>
   <div className="admin-table">
     {db.products.filter(p=>p.status==='pending').map(p=>{
       const owner=db.partners.find(x=>x.id===p.partnerId);
       return <div key={p.id}>
         <span><b>{p.name}</b><small>{owner?.name||'Partenaire'} · {money(p.price)} · {p.category}</small></span>
         <div className="table-actions">
           <button className="btn-primary tiny" onClick={()=>{persist({...db,products:db.products.map(x=>x.id===p.id?{...x,status:'approved'}:x)});notify(`Votre publication « ${p.name} » est validée et désormais visible.`,[owner?.ownerId,'admin'].filter(Boolean));setToast('Publication validée.')}}>Approuver</button>
           <button className="btn-outline tiny" onClick={()=>{persist({...db,products:db.products.map(x=>x.id===p.id?{...x,status:'rejected'}:x)});notify(`Votre publication « ${p.name} » a été refusée par l’administration.`,[owner?.ownerId,'admin'].filter(Boolean));setToast('Publication refusée.')}}>Refuser</button>
         </div>
       </div>
     })}
     {!db.products.some(p=>p.status==='pending')&&<EmptyState text="Aucune publication en attente."/>}
   </div>
 </>}
 {section==='orders'&&<><div className="section-heading"><h2>Commandes</h2><button className="btn-outline" onClick={exportOrders}><Download size={15}/> Export</button></div><OrderList orders={orders} admin assignCourier={assignCourier} couriers={couriers} courierPick={courierPick} setCourierPick={setCourierPick} action={o=>updateOrder(o,'cancelled')} actionLabel="Annuler"/></>}
 {section==='approvals'&&<><PageTitle eyebrow="PRO" title="Demandes"/><ApprovalList users={requests} approve={approve}/></>}
 {section==='partners'&&<><PageTitle eyebrow="ÉTABLISSEMENTS" title="Partenaires"/><div className="admin-table">{db.partners.map(p=><div key={p.id}><span><b>{p.name}</b><small>{roleLabel(p.role)} · {statusLabel(p.status)}</small></span><div className="table-actions"><Status status={p.status}/><button className="icon-button danger" onClick={()=>{if(confirm('Supprimer ?'))persist({...db,partners:db.partners.filter(x=>x.id!==p.id),products:db.products.filter(x=>x.partnerId!==p.id),users:db.users.filter(x=>x.id!==p.ownerId)})}}><Trash2 size={15}/></button>{p.status==='approved'?<button className="btn-outline tiny" onClick={()=>{persist({...db,partners:db.partners.map(x=>x.id===p.id?{...x,status:'suspended'}:x),users:db.users.map(x=>x.id===p.ownerId?{...x,status:'suspended'}:x)})}}>Suspendre</button>:<button className="btn-primary tiny" onClick={()=>{persist({...db,partners:db.partners.map(x=>x.id===p.id?{...x,status:'approved'}:x),users:db.users.map(x=>x.id===p.ownerId?{...x,status:'approved'}:x)})}}>Activer</button>}</div></div>)}</div></>}
 {section==='couriers'&&<><PageTitle eyebrow="ÉQUIPE" title="Livreurs"/><div className="admin-table">{db.users.filter(u=>u.role==='courier').map(c=><div key={c.id}><span><b>{c.name}</b><small>{c.email||c.phone} · {statusLabel(c.status)}</small></span><div className="table-actions"><Status status={c.status}/><button className="icon-button danger" onClick={()=>{if(confirm('Supprimer ?'))persist({...db,users:db.users.filter(x=>x.id!==c.id)})}}><Trash2 size={15}/></button>{c.status==='approved'?<button className="btn-outline tiny" onClick={()=>{persist({...db,users:db.users.map(x=>x.id===c.id?{...x,status:'suspended'}:x)})}}>Suspendre</button>:<button className="btn-primary tiny" onClick={()=>{persist({...db,users:db.users.map(x=>x.id===c.id?{...x,status:'approved'}:x)})}}>Activer</button>}</div></div>)}</div></>}
 {section==='pricing'&&<><PageTitle eyebrow="RÈGLES" title="Tarification"/><div className="form-card"><SmartSelect label="Mode de tarification" value={mode} onChange={setMode} options={[{value:"fixed",label:"Fixe"},{value:"distance",label:"Distance"}]} />{mode==='fixed'?<label>Frais (FCFA)<input type="number" value={fixed} onChange={e=>setFixed(e.target.value)}/></label>:<><label>Base (FCFA)<input type="number" value={baseFee} onChange={e=>setBaseFee(e.target.value)}/></label><label>Par km (FCFA)<input type="number" value={perKm} onChange={e=>setPerKm(e.target.value)}/></label></>}<button className="btn-primary" onClick={saveSettings}>Enregistrer</button></div></>}
 {section==='zones'&&<><PageTitle eyebrow="COUVERTURE" title="Zones"/><div className="form-card"><label>Nom<input value={zoneName} onChange={e=>setZoneName(e.target.value)}/></label><button className="btn-primary" onClick={()=>{if(!zoneName.trim())return;persist({...db,settings:{...db.settings,zones:[...(db.settings.zones||[]),{id:uid(),name:zoneName.trim(),active:true}]}});setZoneName('');setToast('Ajoutée.')}}><Plus size={15}/> Ajouter</button></div><div className="admin-table">{(db.settings.zones||[]).map(z=><div key={z.id}><span><b>{z.name}</b></span><button className="icon-button danger" onClick={()=>{persist({...db,settings:{...db.settings,zones:db.settings.zones.filter(x=>x.id!==z.id)}})}}><Trash2 size={15}/></button></div>)}</div></>}
 {section==='history'&&<><div className="section-heading"><h2>Historique</h2><button className="btn-outline" onClick={exportOrders}><Download size={15}/> CSV</button></div><OrderList orders={orders}/><button className="btn-danger" onClick={()=>{if(confirm('Supprimer ?')){persist({...db,orders:[]});setToast('Supprimé.')}}}><Trash2 size={15}/> Vider</button></>}
 {section==='announcements'&&<AnnouncementManager db={db} persist={persist} setToast={setToast}/>}
 
 {/* NOUVELLE SECTION : ENVOI DE NOTIFICATION */}
 {section==='notifications'&&<>
   <div className="dashboard-header">
     <div><h1>Centre de notifications</h1><p>Envoyez un message ciblé à vos utilisateurs.</p></div>
   </div>
   <div className="broadcast-card">
     <label>Destinataires
       <SmartSelect label="Destinataires" value={broadcastTarget} onChange={setBroadcastTarget} options={[{"value":"all","label":"Tout le monde"},{"value":"client","label":"Clients uniquement"},{"value":"courier","label":"Livreurs uniquement"},{"value":"restaurant","label":"Restaurants uniquement"},{"value":"merchant","label":"Commerçants uniquement"},{"value":"pharmacy","label":"Pharmacies uniquement"},{"value":"other","label":"Autres partenaires"}]} />
     </label>
     <label>Message de la notification
       <textarea value={broadcastMsg} onChange={e=>setBroadcastMsg(e.target.value)} placeholder="Ex: Maintenance prévue ce soir à 22h..."></textarea>
     </label>
     <button className="btn-primary" onClick={sendBroadcast} style={{marginTop:'15px'}}><Bell size={16}/> Envoyer la notification</button>
   </div>
   <PageTitle eyebrow="HISTORIQUE" title="Dernières alertes envoyées"/>
   <div className="admin-table">
     {db.notifications.filter(n=>n.message.startsWith('[ANNONCE]')).map(n=>(
       <div key={n.id}>
         <span><b>{n.message.replace('[ANNONCE] ', '')}</b><small>Envoyé le {new Date(n.createdAt).toLocaleString('fr-FR')}</small></span>
       </div>
     ))}
   </div>
 </>}

 {section==='settings'&&<><PageTitle eyebrow="CONFIG" title="Paramètres"/><div className="settings-list"><div><span><b>24h/24</b></span><Status status="approved"/></div><div><span><b>Attribution auto</b></span><button className={autoAssign?'toggle active':'toggle'} onClick={()=>setAutoAssign(v=>!v)}>{autoAssign?'On':'Off'}</button></div><button className="btn-primary" onClick={()=>{persist({...db,settings:{...db.settings,autoAssign}});setToast('OK.')}}>Sauver</button></div></>}
 </>;
}

function AnnouncementManager({db,persist,setToast}){const[title,setTitle]=useState('');const[description,setDescription]=useState('');const[duration,setDuration]=useState('24');const[displaySeconds,setDisplaySeconds]=useState('3');const[image,setImage]=useState('');const[previewSize,setPreviewSize]=useState('');const upload=e=>{const f=e.target.files?.[0];if(!f)return;const r=new FileReader();r.onload=()=>{const img=new Image();img.onload=()=>{setPreviewSize(`${img.width} × ${img.height}`);const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=420;const ctx=canvas.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);const scale=Math.max(canvas.width/img.width,canvas.height/img.height);const w=img.width*scale,h=img.height*scale;ctx.drawImage(img,(canvas.width-w)/2,(canvas.height-h)/2,w,h);setImage(canvas.toDataURL('image/jpeg',.84));};img.src=r.result;};r.readAsDataURL(f)};const publish=async()=>{if(!image){setToast('Image requise.');return}let imagePath=image;try{imagePath=await uploadPublicImage(image)}catch(e){setToast('Image non envoyée : '+(e.message||'vérifiez le stockage.'));return}const ad={id:uid(),title,description,image:imagePath,displaySeconds:Number(displaySeconds),createdAt:now(),expiresAt:new Date(Date.now()+Number(duration)*3600000).toISOString(),active:true};persist({...db,announcements:[ad,...(db.announcements||[])]});setTitle('');setDescription('');setImage('');setToast('Publié.')};return <><PageTitle eyebrow="COMMUNICATION" title="Annonces"/><div className="form-card"><label>Titre<input value={title} onChange={e=>setTitle(e.target.value)}/></label><label>Description<textarea value={description} onChange={e=>setDescription(e.target.value)}/></label><SmartUpload label="Image de l’annonce" value={image} onChange={v=>setImage(v)} />{previewSize&&<p className="hint">Original: {previewSize}</p>}{image&&<img className="announcement-preview" src={image} alt="Aperçu"/>}<label>Durée (h)<input type="number" value={duration} onChange={e=>setDuration(e.target.value)}/></label><label>Affichage (s)<input type="number" value={displaySeconds} onChange={e=>setDisplaySeconds(e.target.value)}/></label><button className="btn-primary" onClick={publish}><Megaphone size={16}/> Publier</button></div><div className="announcement-list">{(db.announcements||[]).map(a=><article key={a.id}><img src={mediaPublicUrl(a.image)} alt={a.title}/><div><b>{a.title||'Annonce'}</b><small>Expire le {new Date(a.expiresAt).toLocaleString('fr-FR')}</small><Status status={a.active===false?'suspended':new Date(a.expiresAt)>new Date()?'approved':'rejected'}/></div><div className="announcement-actions"><button className="btn-outline tiny" onClick={()=>{const next=prompt("Nouveau titre",a.title||"");if(next!==null)persist({...db,announcements:(db.announcements||[]).map(x=>x.id===a.id?{...x,title:next}:x)})}}><Pencil size={13}/></button><button className="btn-outline tiny" onClick={()=>persist({...db,announcements:(db.announcements||[]).map(x=>x.id===a.id?{...x,active:x.active===false}:x)})}>{a.active===false?"Réactiver":"Désactiver"}</button><button className="icon-button danger" onClick={()=>{persist({...db,announcements:(db.announcements||[]).filter(x=>x.id!==a.id)});removeMediaPaths([a.image])}}><Trash2 size={15}/></button></div></article>)}</div></>}

function ApprovalList({users,approve}){if(!users.length)return <EmptyState text="Aucune demande."/>;return <div className="admin-table">{users.map(u=><div key={u.id}><span><b>{u.businessName||u.name}</b><small>{roleLabel(u.role)} · {u.address||''}</small></span><div className="table-actions">
{/* Bouton pour voir la pièce d'identité et la moto si c'est un livreur */}
{u.role==='courier' && (
  <div style={{display:'flex', gap:'4px', marginRight:'8px'}}>
    {u.idFront && <button className="btn-outline tiny" onClick={()=>{const w=window.open("");w.document.write(`<img src="${u.idFront}" style="max-width:100%" />`)}}>ID R</button>}
    {u.idBack && <button className="btn-outline tiny" onClick={()=>{const w=window.open("");w.document.write(`<img src="${u.idBack}" style="max-width:100%" />`)}}>ID V</button>}
    {u.bikeRegistration && <button className="btn-outline tiny" onClick={()=>{const w=window.open("");w.document.write(`<img src="${u.bikeRegistration}" style="max-width:100%" />`)}}>Moto</button>}
  </div>
)}
<button className="btn-primary tiny" onClick={()=>approve(u,'approved')}>Approuver</button><button className="btn-outline tiny" onClick={()=>approve(u,'rejected')}>Refuser</button></div></div>)}</div>}
function OrderList({orders,action,actionLabel,admin=false,assignCourier,couriers=[],courierPick={},setCourierPick,showPickupQr=false,hideAddress=false,hideCustomer=false}){if(!orders?.length)return <EmptyState text="Aucune commande."/>;return <div className="order-list">{orders.map(o=><article className="order-card" key={o.id}><div className="order-card-top"><div><b>{o.id}</b><small>{new Date(o.createdAt).toLocaleString('fr-FR')}</small></div><Status status={o.status}/></div><p>{o.kind!=='parcel'?o.items.map(i=>`${i.qty} × ${i.name}`).join(' · '):o.parcelDescription||'Colis'}</p><div className="order-details">{!hideCustomer&&<span><UserRound size={14}/> {o.customerEmail||'Client'}</span>}{!hideAddress&&<span><MapPin size={14}/> {o.address||'Non indiquée'}</span>}{!hideCustomer&&<span><Store size={14}/> {o.partnerName}</span>}</div><div className="order-card-bottom"><b>{o.kind!=='parcel'?money(o.subtotal):'Colis'}</b></div><div className="order-links"><Link to={`/commande/${o.id}`}>Détail</Link></div>{admin&&(!o.courierId||o.status==='assigned')&&assignCourier&&<div className="assign-row"><SmartSelect label="Livreur" value={courierPick[o.id]||''} placeholder="Choisir livreur" onChange={v=>setCourierPick(prev=>({...prev,[o.id]:v}))} options={[{value:"",label:"Choisir livreur"},...couriers.map(c=>({value:c.id,label:c.name}))]} /><button className="btn-primary tiny" onClick={()=>assignCourier(o.id)}>OK</button></div>}{showPickupQr&&['new','assigned','accepted','preparing','ready'].includes(o.status)&&<div className="pickup-qr"><QRCodeSVG value={o.pickupQr||o.id} size={86}/><span>QR · {o.id}</span></div>}{action&&!['delivered','cancelled'].includes(o.status)&&<button className="btn-outline tiny" onClick={()=>action(o)}>{actionLabel||'Action'}</button>}</article>)}</div>}
function OrderDetail({db,session}){
 const{id}=useParams(); const nav=useNavigate(); const o=db.orders.find(x=>x.id===id);
 if(!o)return <main className="container workspace"><EmptyState text="Introuvable."/></main>;
 const isOwner=o.customerId===session.id; const isAdmin=session.role==='admin'; const isCourier=session.role==='courier'&&o.courierId===session.id; const partnerId=db.partners.find(p=>p.ownerId===session.id)?.id; const isPartner=(['restaurant','merchant','pharmacy','other','gas_seller'].includes(session.role))&&o.partnerId===partnerId;
 if(!(isOwner||isAdmin||isCourier||isPartner))return <main className="container workspace"><EmptyState text="Accès refusé."/></main>;
 const showPrivate=!isPartner;
 const actorName=e=>{if(isPartner)return 'Serenity';const actor=db.users.find(u=>u.id===e.actorId);return e.actorId===session.id?'Vous':e.actorId===db.admin?.id?'Admin':actor?.name||'Système'};
 const mapLink=o.gps?.startsWith('http')?o.gps:(o.gps?`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.gps)}`:(o.address?`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.address)}`:''));
 const pickupMap=o.pickupGps?.startsWith('http')?o.pickupGps:(o.pickupGps?`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.pickupGps)}`:(o.pickupAddress?`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.pickupAddress)}`:''));
 return <main className="container workspace"><button className="back-link" onClick={()=>nav(-1)}><ArrowLeft size={16}/> Retour</button><PageTitle eyebrow="SUIVI" title={o.id} subtitle={o.kind==='meal'?o.partnerName:o.kind==='product'?`Achat chez ${o.partnerName}`:o.kind==='gas'?`Gaz - ${o.partnerName||''}`:o.kind==='tricycle'?'Demande tricycle':'Colis'}/>
 {showPrivate&&<div className="tracking-card"><div className="tracking-timeline">{['new','accepted','assigned','picked','delivering','delivered'].map(s=><div className={(o.events||[]).some(e=>e.status===s)?'done':''} key={s}><i/><span>{statusLabel(s)}</span></div>)}</div>
 {isOwner&&o.kind==='parcel'&&['new','assigned'].includes(o.status)&&<div className="qr-client"><QrCode size={24}/><div><b>QR de récupération</b></div><QrMock value={o.pickupQr}/></div>}
 {isOwner&&['picked','delivering'].includes(o.status)&&<div className="qr-client"><QrCode size={24}/><div><b>QR de remise</b></div><QrMock value={o.dropQr}/></div>}</div>}
 <section className="form-card"><h3>Récapitulatif</h3>
 {isPartner?<><p><b>Type :</b> {kindLabel(o.kind)}</p><p><b>Articles / demande :</b> {o.items?.map(i=>`${i.qty} × ${i.name}`).join(' • ')||o.parcelDescription||'-'}</p></>:
 o.kind==='parcel'?<><p><b>Colis :</b> {o.parcelDescription||'-'}</p><p><b>Récupération :</b> {o.pickupName||''} {o.pickupAddress?`— ${o.pickupAddress}`:''}</p>{o.pickupQuarter&&<p><b>Quartier récupération :</b> {o.pickupQuarter}</p>}{o.pickupGps&&<p><b>GPS récupération :</b> {o.pickupGps}</p>}<p><b>Destination :</b> {o.address||'-'}</p>{o.destinationQuarter&&<p><b>Quartier livraison :</b> {o.destinationQuarter}</p>}{o.gps&&<p><b>GPS livraison :</b> {o.gps}</p>}{o.pickupVoice&&<div><b>Vocal récupération :</b><audio controls src={o.pickupVoice} className="voice-audio"/></div>}{o.voice&&<div><b>Vocal livraison :</b><audio controls src={o.voice} className="voice-audio"/></div>}</>:
 o.kind==='gas'?<><p><b>Marque :</b> {o.gasBrand||'-'}</p><p><b>Poids :</b> {o.gasWeight||'-'}</p><p><b>Mode :</b> {o.orderMode==='pickup'?'Retrait':'Livraison'}</p><p><b>Adresse / point :</b> {o.address||'-'}</p>{o.destinationQuarter&&<p><b>Quartier :</b> {o.destinationQuarter}</p>}{o.gps&&<p><b>GPS :</b> {o.gps}</p>}{o.voice&&<div><b>Vocal :</b><audio controls src={o.voice} className="voice-audio"/></div>}</>:
 o.kind==='tricycle'?<><p><b>Marchandise :</b> {o.parcelDescription||'-'}</p><p><b>Poids estimé :</b> {o.estimatedWeight||'-'}</p><p><b>Départ :</b> {o.pickupAddress||'-'} {o.pickupQuarter?`(${o.pickupQuarter})`:''}</p>{o.pickupGps&&<p><b>GPS départ :</b> {o.pickupGps}</p>}<p><b>Livraison :</b> {o.address||'-'} {o.destinationQuarter?`(${o.destinationQuarter})`:''}</p>{o.gps&&<p><b>GPS livraison :</b> {o.gps}</p>}{o.pickupVoice&&<div><b>Vocal départ :</b><audio controls src={o.pickupVoice} className="voice-audio"/></div>}{o.voice&&<div><b>Vocal livraison :</b><audio controls src={o.voice} className="voice-audio"/></div>}</>:
 <><p><b>Adresse :</b> {o.address}</p><p><b>Paiement :</b> à la livraison</p>{o.gps&&<p><b>GPS :</b> {o.gps}</p>}{o.voice&&<div className="voice-box"><Mic/> Vocal <audio controls src={o.voice}/></div>}</>}
 {o.parcelPhoto&&<img className="parcel-preview" src={o.parcelPhoto} alt="Photo"/>}
 {o.totalProduct>0&&<p><b>Produits :</b> {money(o.totalProduct)}</p>}
 <p><b>Livraison :</b> {o.deliveryFee!=null?money(o.deliveryFee):'à confirmer'}</p>
 <div className="detail-actions" style={{marginTop:12,display:'flex',gap:8,flexWrap:'wrap'}}>
  {pickupMap&&<a className="btn-outline" href={pickupMap} target="_blank" rel="noreferrer"><MapPin size={15}/> GPS départ/récupération</a>}
  {mapLink&&<a className="btn-outline" href={mapLink} target="_blank" rel="noreferrer"><MapPin size={15}/> GPS livraison</a>}
 </div>
 <h3>Historique</h3><div className="event-list">{(o.events||[]).map((e,i)=><div key={i}><span>{statusLabel(e.status)}</span><small>{new Date(e.at).toLocaleString('fr-FR')} — {actorName(e)}</small></div>)}</div></section></main>
}
function Notifications({db,session,persist,broadcasts=[],notifs=[],onMarkRead,onDelete}){
 const items=(db.notifications||[]).filter(n=>!n.recipients?.length||(session&&n.recipients.includes(session.id))||(session?.role==='admin'&&n.recipients.includes('admin')));
 const alerts=broadcasts.filter(r=>r&&r.kind!=='ad');
 const targeted=(notifs||[]).map(n=>normalizeUserNotification(n,'livraison'));
 return <main className="container workspace">
   <div className="dashboard-header">
     <div><h1>Notifications</h1><p>Restez informé de l'actualité de Sérénité Livraison.</p></div>
     <button className="btn-outline tiny" onClick={async()=>{const p=await requestNotificationPermission();const ok=p==='granted'&&await registerPushDevice('livraison');alert(ok?'Alertes téléphone activées.':(p==='granted'?'Autorisation accordée : configurez la clé VAPID pour les alertes hors application.':'Autorisation refusée.'))}}><Bell size={15}/> Activer les alertes</button>
   </div>
   <div className="notification-list">
     {targeted.map(row=>{const unread=!row.read_at;return <div key={row.id} style={{background:unread?'#f0f6ff':'#fff',gap:12,alignItems:'center'}}>
       <span className="notification-icon" style={{background:'#fff0f1',color:'var(--red)'}}><Bell size={18}/></span>
       <div style={{flex:1,minWidth:0}}>
         <b>{row.title||'Sérénité Livraison'}{unread&&<span style={{marginLeft:8,fontSize:10,fontWeight:800,color:'var(--red)'}}>NOUVEAU</span>}</b>
         <small>{row.body||''}{row.created_at?' · '+new Date(row.created_at).toLocaleString('fr-FR'):''}</small>
       </div>
       {unread&&onMarkRead&&<button className="icon-button" onClick={()=>onMarkRead(row.id)}><Check size={16}/></button>}
       {onDelete&&<button className="icon-button danger" onClick={()=>onDelete(row.id)}><Trash2 size={16}/></button>}
     </div>})}
     {alerts.map(row=>{const img=resolveBroadcastImage(row.image_path||row.image);return <div key={row.id||row.title} style={{background:'#fff7ed',gap:12,alignItems:'center'}}>
       {img&&<img src={img} alt="" style={{width:58,height:58,objectFit:'cover',borderRadius:10,flexShrink:0}}/>}
       <span className="notification-icon" style={{background:'#fff4e9',color:'#e78a2b'}}><Megaphone size={18}/></span>
       <div><b>{row.title||'Annonce'}</b><small>{row.body||''} {row.created_at?'· '+new Date(row.created_at).toLocaleString('fr-FR'):''}</small></div>
     </div>})}
     {items.length ? items.map(n=><div key={n.id} style={{background: n.read ? '#fff' : '#f0f6ff'}}>
       <span className="notification-icon" style={{background: n.message.startsWith('[ANNONCE]') ? '#fff4e9' : '#fff0f1', color: n.message.startsWith('[ANNONCE]') ? '#e78a2b' : 'var(--red)'}}>
         {n.message.startsWith('[ANNONCE]') ? <Megaphone size={18}/> : <Bell size={18}/>}
       </span>
       <div>
         <b>{n.message.replace('[ANNONCE] ', '')}</b>
         <small>{new Date(n.createdAt).toLocaleString('fr-FR')}</small>
       </div>
       {!n.read && <button className="icon-button" onClick={()=>persist({...db,notifications:db.notifications.map(x=>x.id===n.id?{...x,read:true}:x)})}><Check size={16}/></button>}
     </div>) : (!alerts.length && !targeted.length && <EmptyState text="Vous n'avez aucune notification."/>)}
   </div>
 </main>
}
function Profile({user,session,db,logout}){const[drawer,setDrawer]=useState(false);const items=db.notifications.filter(n=>!n.recipients?.length||n.recipients.includes(session.id)||(session.role==='admin'&&n.recipients.includes('admin')));const orders=db.orders.filter(o=>session.role==='admin'||o.customerId===session.id||o.courierId===session.id||o.partnerId===user?.partnerId);return <main className="container workspace"><div className="account-top"><button className="drawer-trigger" onClick={()=>setDrawer(true)}><Menu/></button><div className="account-identity"><small>COMPTE</small><h1>Profil</h1></div></div>{drawer&&<div className="drawer-backdrop" onClick={()=>setDrawer(false)}><aside className="profile-drawer" onClick={e=>e.stopPropagation()}><button className="drawer-close" onClick={()=>setDrawer(false)}><X/></button><Link to="/profil"><UserRound/> Profil</Link><Link to="/notifications"><Bell/> Notifs</Link><Link to="/parametres"><Settings/> Paramètres</Link><button className="drawer-logout" onClick={()=>logout()}><LogOut/> Déconnexion</button></aside></div>}<div className="profile-card"><div className="profile-avatar"><UserRound/></div><h2>{user?.name||user?.businessName||'Compte'}</h2><p>{user?.email||user?.phone}</p><p>{roleLabel(session.role)}</p><div className="hint">{session.role==='admin'?'Admin':user?.status==='pending'?'En cours':user?.status==='approved'?'Validé':'Inconnu'}</div></div><div className="account-shortcuts"><div><ShoppingBag/><b>{orders.length}</b><small>Commandes</small></div><div><Bell/><b>{items.length}</b><small>Notifs</small></div><div><History/><b>{orders.filter(o=>o.status==='delivered').length}</b><small>Livrées</small></div></div></main>}
function AccountStats({orders}){const delivered=orders.filter(o=>o.status==='delivered').length;const active=orders.filter(o=>!['delivered','cancelled'].includes(o.status)).length;const meals=orders.filter(o=>o.kind==='meal').length;const products=orders.filter(o=>o.kind==='product').length;const parcels=orders.filter(o=>o.kind==='parcel').length;return <main className="container workspace"><PageTitle eyebrow="STATS" title="Mes statistiques"/><div className="stats-row"><Stat icon={<ClipboardList/>} label="Total" value={orders.length}/><Stat icon={<Check/>} label="Terminées" value={delivered}/><Stat icon={<Clock3/>} label="En cours" value={active}/><Stat icon={<Utensils/>} label="Repas" value={meals}/><Stat icon={<ShoppingBag/>} label="Produits" value={products}/><Stat icon={<Package/>} label="Colis" value={parcels}/></div></main>}
function AccountSettings({user}){return <main className="container workspace"><PageTitle eyebrow="CONFIG" title="Paramètres"/><div className="settings-list"><div><span><b>Infos</b><small>{user?.email||user?.phone}</small></span><UserRound/></div><div><span><b>Notifs</b></span><button className="btn-outline tiny" onClick={async()=>{if(!('Notification'in window)){alert('Non supporté.');return}const p=await Notification.requestPermission();alert(p==='granted'?'OK.':'Refusé.')}}>Configurer</button></div></div></main>}
function Stat({icon,label,value}){return <div className="stat-card"><span>{icon}</span><div><b>{value}</b><small>{label}</small></div></div>}
function Status({status}){return <span className={`status-badge ${status==='approved'||status==='delivered'||status==='ready'?'good':status==='rejected'||status==='cancelled'||status==='suspended'?'bad':''}`}>{statusLabel(status)}</span>}
function getGPS(setValue){if(!navigator.geolocation){alert('Pas de GPS.');return}navigator.geolocation.getCurrentPosition(pos=>setValue(`${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`),()=>alert('Erreur GPS.'),{enableHighAccuracy:true,timeout:12000})}
function VoiceRecorder({onChange,label='Message vocal',hint='Facultatif - 30 secondes max'}){
 const[recording,setRecording]=useState(false);const[url,setUrl]=useState('');const[message,setMessage]=useState('');const[seconds,setSeconds]=useState(0);
 const recorder=useRef(null);const chunks=useRef([]);const timer=useRef(null);const tick=useRef(null);
 const start=async()=>{
  try{
   if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){setMessage("Enregistrement vocal non supporté sur cet appareil.");return}
   const stream=await navigator.mediaDevices.getUserMedia({audio:true});
   const mr=new MediaRecorder(stream);recorder.current=mr;chunks.current=[];
   mr.ondataavailable=e=>{if(e.data.size)chunks.current.push(e.data)};
   mr.onstop=()=>{
    const blob=new Blob(chunks.current,{type:mr.mimeType||'audio/webm'});
    stream.getTracks().forEach(t=>t.stop());
    if(blob.size>1500000){setMessage('Vocal trop lourd. Réessayez.');return}
    const reader=new FileReader();
    reader.onload=()=>{onChange(reader.result);setUrl(URL.createObjectURL(blob));setMessage('Vocal prêt.')};
    reader.readAsDataURL(blob);
   };
   mr.start();setRecording(true);setSeconds(0);setMessage('Enregistrement en cours...');
   tick.current=setInterval(()=>setSeconds(s=>Math.min(30,s+1)),1000);
   timer.current=setTimeout(()=>stop(),30000);
  }catch{setMessage('Accès au micro refusé ou indisponible.')}
 };
 const stop=()=>{
  if(timer.current)clearTimeout(timer.current);
  if(tick.current)clearInterval(tick.current);
  if(recorder.current&&recorder.current.state!=='inactive')recorder.current.stop();
  setRecording(false);
 };
 const reset=()=>{if(url)URL.revokeObjectURL(url);setUrl('');setMessage('');setSeconds(0);onChange('')};
 return <>
  <div className={`voice-recorder ${recording?'is-recording':''}`}>
   <div className="voice-recorder-head"><div className="voice-recorder-icon"><Mic size={20}/></div><div><b>{label}</b><small>{hint}</small></div>{recording&&<span className="voice-timer">00:{String(seconds).padStart(2,'0')}</span>}</div>
   <div className="voice-recorder-actions"><button type="button" className={recording?'btn-danger':'btn-outline'} onClick={recording?stop:start}>{recording?'Arrêter':'Enregistrer un vocal'}</button>{url&&!recording&&<button type="button" className="btn-outline tiny" onClick={reset}>Supprimer</button>}</div>
   {url&&<audio controls src={url} className="voice-audio"/>}
   {message&&<small className="voice-status">{message}</small>}
  </div>
 </>;
}

function QrMock({value}){return <div className="qr-mock"><QRCodeSVG value={value||'SERENITY'} size={74} level="H"/></div>}
function QrScanner({expected,onValid,onCancel}){const video=useRef(null);const[error,setError]=useState('');const[manual,setManual]=useState('');useEffect(()=>{let stream;let frame;let stopped=false;const start=async()=>{try{if(!('BarcodeDetector'in window)){setError('Saisie manuelle requise.');return}const detector=new BarcodeDetector({formats:['qr_code']});stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}});if(video.current){video.current.srcObject=stream;await video.current.play()}const scan=async()=>{if(stopped)return;try{if(video.current?.readyState>=2){const codes=await detector.detect(video.current);if(codes.length){if(codes[0].rawValue===expected){onValid();return}else setError('Mauvais QR.')}}}catch{}frame=requestAnimationFrame(scan)};scan()}catch{setError('Caméra inaccessible.')}};start();return()=>{stopped=true;if(frame)cancelAnimationFrame(frame);stream?.getTracks().forEach(t=>t.stop())}},[expected,onValid]);return <><video ref={video} className="qr-video" muted playsInline/><p className="scan-error">{error}</p><div className="manual-qr"><input value={manual} onChange={e=>setManual(e.target.value)} placeholder="Code (test)"/><button className="btn-primary tiny" onClick={()=>manual===expected?onValid():setError('Incorrect.')}>Valider</button></div><button className="text-button" onClick={onCancel}>Fermer</button></>}
function EmptyState({text,action}){return <div className="empty-panel"><Package size={28}/><b>{text}</b>{action&&<button className="btn-primary" onClick={action}>Continuer</button>}</div>}


function GasOrderPage({db,session,onSubmit}){
 const [name,setName]=useState(''); const [phone,setPhone]=useState('');
 const [brand,setBrand]=useState('Sodigaz'); const [weight,setWeight]=useState('6 kg');
 const [mode,setMode]=useState('delivery'); const [city,setCity]=useState('Ouagadougou');
 const [quarter,setQuarter]=useState(''); const [address,setAddress]=useState('');
 const [gps,setGps]=useState(''); const [voice,setVoice]=useState(''); const [price,setPrice]=useState('');
 const defaultBrands=db.gasBrands||['Sodigaz','TotalEnergies','Pétro Ivoire','Oryx Gaz','Shell Gaz','Tradex Gaz','Ziza Gaz','B Faso Gaz','Autre'];
 const sellers=(db.partners||[]).filter(p=>p.role==='gas_seller'&&p.status==='approved');
 const brands=[...new Set([...defaultBrands,...sellers.flatMap(p=>p.gasBrands||[])])].filter(Boolean);
 const weights=[...new Set(['6 kg','10 kg','13 kg','35 kg',...sellers.flatMap(p=>p.gasWeights||[])])].filter(Boolean);
 const parsePoint=value=>{
  if(!value)return null;
  if(typeof value==='object'&&Number.isFinite(value.lat)&&Number.isFinite(value.lng))return value;
  const nums=String(value).match(/-?\d+(?:\.\d+)?/g);
  return nums&&nums.length>=2?{lat:Number(nums[0]),lng:Number(nums[1])}:null;
 };
 const distance=(a,b)=>{const r=Math.PI/180,dLat=(b.lat-a.lat)*r,dLng=(b.lng-a.lng)*r,x=Math.sin(dLat/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dLng/2)**2;return 6371*2*Math.atan2(Math.sqrt(x),Math.sqrt(1-x))};
 const matches=sellers.filter(p=>{
  const hay=`${p.city||''} ${p.address||''} ${p.gasLocation||''} ${(p.gasZones||[]).join(' ')}`.toLowerCase();
  const q=quarter.trim().toLowerCase(); const c=city.trim().toLowerCase();
  const okPlace=!q&&!c||hay.includes(q)||hay.includes(c);
  const okBrand=!brand||!(p.gasBrands||[]).length||(p.gasBrands||[]).includes(brand);
  const okWeight=!weight||!(p.gasWeights||[]).length||(p.gasWeights||[]).includes(weight);
  const stock=Number(p.gasStock); const okStock=p.gasAvailable!==false&&(!Number.isFinite(stock)||stock>0);
  return okPlace&&okBrand&&okWeight&&okStock;
 }).sort((a,b)=>{
  const from=parsePoint(gps);
  if(!from)return 0;
  const pa=parsePoint(a.gps||(a.latitude!=null&&a.longitude!=null?`${a.latitude}, ${a.longitude}`:a.gasLocation));
  const pb=parsePoint(b.gps||(b.latitude!=null&&b.longitude!=null?`${b.latitude}, ${b.longitude}`:b.gasLocation));
  if(!pa||!pb)return 0;
  return distance(from,pa)-distance(from,pb);
 });
 const pastePos=()=>{
  if(!navigator.geolocation){alert('GPS indisponible.');return}
  navigator.geolocation.getCurrentPosition(pos=>{
   const point=`${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`;
   setGps(point);setAddress(v=>v||`Position actuelle : ${point}`);
  },()=>alert('Impossible de récupérer la position.'),{enableHighAccuracy:true,timeout:12000});
 };
 const chosen=matches[0];
 const submit=()=>{
  if(!name.trim()||!phone.trim()){alert('Indiquez votre nom et votre téléphone.');return}
  if(mode==='delivery'&&!address.trim()){alert('Indiquez le lieu de livraison.');return}
  onSubmit({name,phone,brand,weight,mode,city,quarter,address,gps,voice,price:price||chosen?.gasPrices?.[weight]||''});
 };
 return <main className="container workspace"><PageTitle eyebrow="SERVICE GAZ" title="Commander du gaz" subtitle="Choisissez votre marque, votre poids et le point de livraison."/>
  <div className="parcel-layout"><section className="form-card"><h3>Ma commande de gaz</h3>
   <div className="form-two"><label>Nom complet<input value={name} onChange={e=>setName(e.target.value)} placeholder="Votre nom"/></label><label>Téléphone / WhatsApp<input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+226 ..."/></label></div>
   <div className="form-two"><SmartSelect label="Marque de gaz" value={brand} onChange={setBrand} options={brands} /><SmartSelect label="Poids" value={weight} onChange={setWeight} options={weights} /></div>
   <SmartSelect label="Mode de livraison" value={mode} onChange={setMode} options={[{value:"delivery",label:"Livraison à domicile"},{value:"pickup",label:"Retrait au point de vente"}]} />
   <div className="form-two"><label>Ville<input value={city} onChange={e=>setCity(e.target.value)} placeholder="Ex : Ouagadougou"/></label><label>Quartier / zone<input value={quarter} onChange={e=>setQuarter(e.target.value)} placeholder="Ex : Gounghin"/></label></div>
   {mode==='delivery'&&<>
    <label>Adresse / indication de livraison<input value={address} onChange={e=>setAddress(e.target.value)} placeholder="Décrivez le point de livraison"/></label>
    <label>Position GPS<div className="inline-input"><input value={gps} onChange={e=>setGps(e.target.value)} placeholder="Collez un lien GPS ou des coordonnées"/><button type="button" className="btn-outline" onClick={pastePos}><MapPin size={15}/> Coller ma position actuelle</button></div></label>
    <VoiceRecorder label="Message vocal de livraison" hint="Facultatif - précisez le point de livraison"/>
   </>}
   <label>Prix proposé (FCFA, facultatif)<input type="number" min="0" value={price} onChange={e=>setPrice(e.target.value)} placeholder="Laissez vide pour utiliser le prix du vendeur"/></label>
   <button className="btn-primary full" onClick={submit}>Valider la commande <ArrowRight size={16}/></button>
  </section>
  <aside className="info-panel"><ShoppingBag size={26}/><h3>Fournisseurs disponibles</h3>
   {matches.length?matches.map(m=><div key={m.id} className="pickup-source" style={{marginBottom:10}}><Store/><div><b>{m.name}</b><small>{m.address||m.gasLocation||m.city||'Adresse non renseignée'}</small>{Number(m.gasStock)>=0&&<small>Stock : {m.gasStock} bouteille(s)</small>}{m.gasPrices?.[weight]&&<small>Prix {weight} : {money(m.gasPrices[weight])}</small>}{m.phone&&<small>{m.phone}</small>}</div></div>):<p className="hint">Aucun vendeur disponible dans cette zone pour le moment. Votre demande sera quand même enregistrée et visible par l'administration.</p>}
   <p className="hint">Les vendeurs indiquent leurs marques, poids, prix, disponibilité, stock et position GPS depuis leur espace.</p>
  </aside></div>
 </main>
}

function TricycleOrderPage({db,session,onSubmit}){
 const [name,setName]=useState(''); const [phone,setPhone]=useState(''); const [description,setDescription]=useState(''); const [weight,setWeight]=useState('');
 const [photo,setPhoto]=useState(''); const [pickupQuarter,setPickupQuarter]=useState(''); const [pickupAddress,setPickupAddress]=useState(''); const [pickupGps,setPickupGps]=useState('');
 const [deliveryQuarter,setDeliveryQuarter]=useState(''); const [deliveryAddress,setDeliveryAddress]=useState(''); const [deliveryGps,setDeliveryGps]=useState('');
 const [voice,setVoice]=useState(''); const [pickupVoice,setPickupVoice]=useState(''); const [city,setCity]=useState('Ouagadougou');
 const drivers=(db.users||[]).filter(u=>u.role==='tricycle_driver'&&u.status==='approved');
 const pastePos=(setter,also)=>{
  if(!navigator.geolocation){alert('GPS indisponible.');return}
  navigator.geolocation.getCurrentPosition(pos=>{
   const point=`${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`;
   setter(point);if(also)also(v=>v||`Position actuelle : ${point}`);
  },()=>alert('Impossible de récupérer la position.'),{enableHighAccuracy:true,timeout:12000});
 };
 const upload=e=>{
  const f=e.target.files?.[0];if(!f)return;
  if(f.size>8*1024*1024){alert('Max 8 Mo.');return}
  const reader=new FileReader();
  reader.onload=()=>{const img=new Image();img.onload=()=>{const scale=Math.min(1,1400/Math.max(img.width,img.height));const canvas=document.createElement('canvas');canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);setPhoto(canvas.toDataURL('image/jpeg',.72))};img.src=reader.result};
  reader.readAsDataURL(f);
 };
 const submit=()=>{
  if(!name.trim()||!phone.trim()){alert('Indiquez votre nom et votre téléphone.');return}
  if(!pickupQuarter.trim()||!pickupAddress.trim()){alert('Indiquez le quartier et le point de départ.');return}
  if(!deliveryQuarter.trim()||!deliveryAddress.trim()){alert('Indiquez le quartier et le point de livraison.');return}
  onSubmit({name,phone,description,weight,photo,pickupQuarter,pickupAddress,pickupGps,deliveryQuarter,deliveryAddress,deliveryGps,voice,pickupVoice,city});
 };
 return <main className="container workspace"><PageTitle eyebrow="SERVICE TRICYCLE" title="Commander un tricycle" subtitle="Transportez vos marchandises dans votre quartier et ses environs."/>
  <div className="parcel-layout"><section className="form-card"><h3>Informations de la demande</h3>
   <div className="form-two"><label>Nom complet<input value={name} onChange={e=>setName(e.target.value)} placeholder="Votre nom"/></label><label>Téléphone / WhatsApp<input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+226 ..."/></label></div>
   <label>Marchandise à transporter<textarea value={description} onChange={e=>setDescription(e.target.value)} placeholder="Décrivez ce que vous souhaitez transporter"/></label>
   <div className="form-two"><label>Poids estimé<input value={weight} onChange={e=>setWeight(e.target.value)} placeholder="Ex : 10 kg"/></label><label>Ville<input value={city} onChange={e=>setCity(e.target.value)} placeholder="Ex : Ouagadougou"/></label></div>
   <SmartUpload label="Photo de la marchandise" value={photo} onChange={setPhoto} />
   <h3>Point de départ</h3>
   <label>Quartier<input value={pickupQuarter} onChange={e=>setPickupQuarter(e.target.value)} placeholder="Ex : Gounghin"/></label>
   <label>Adresse / indication<input value={pickupAddress} onChange={e=>setPickupAddress(e.target.value)} placeholder="Décrivez le point de départ"/></label>
   <label>Position GPS<div className="inline-input"><input value={pickupGps} onChange={e=>setPickupGps(e.target.value)} placeholder="Collez un lien GPS ou des coordonnées"/><button type="button" className="btn-outline" onClick={()=>pastePos(setPickupGps,v=>setPickupAddress(v))}><MapPin size={15}/> Coller ma position actuelle</button></div></label>
   <VoiceRecorder label="Message vocal du départ" hint="Facultatif - précisez le point de départ" onChange={setPickupVoice}/>
   <h3>Point de livraison</h3>
   <label>Quartier<input value={deliveryQuarter} onChange={e=>setDeliveryQuarter(e.target.value)} placeholder="Ex : Karpala"/></label>
   <label>Adresse / indication<input value={deliveryAddress} onChange={e=>setDeliveryAddress(e.target.value)} placeholder="Décrivez le point de livraison"/></label>
   <label>Position GPS<div className="inline-input"><input value={deliveryGps} onChange={e=>setDeliveryGps(e.target.value)} placeholder="Collez un lien GPS ou des coordonnées"/><button type="button" className="btn-outline" onClick={()=>pastePos(setDeliveryGps,v=>setDeliveryAddress(v))}><MapPin size={15}/> Coller ma position actuelle</button></div></label>
   <VoiceRecorder label="Message vocal de livraison" hint="Facultatif - précisez le point de livraison" onChange={setVoice}/>
   <button className="btn-primary full" onClick={submit}>Envoyer la demande <ArrowRight size={16}/></button>
  </section>
  <aside className="info-panel"><Bike size={26}/><h3>Chauffeurs tricycles</h3>
   {drivers.length?<p className="hint">{drivers.length} chauffeur(s) de tricycle inscrit(s). La demande sera orientée selon le quartier de départ et la ville.</p>:<p className="hint">Aucun chauffeur tricycle inscrit pour le moment. Votre demande sera enregistrée et visible par l'administration.</p>}
   <p className="hint">Le chauffeur pourra accepter ou reporter la demande selon sa disponibilité.</p>
  </aside></div>
 </main>
}

function PrivacyPage(){
  return <main className="container workspace"><PageTitle eyebrow="LÉGAL" title="Politique de confidentialité" subtitle="Serenity - règles d'utilisation et de confidentialité."/>
    <section className="form-card">
      <h3>Utilisation des données</h3>
      <p className="hint">Les informations fournies (nom, téléphone, adresses, positions GPS, messages vocaux, photos) servent uniquement à traiter vos demandes de services, livraisons, commandes et inscriptions sur la plateforme Serenity.</p>
      <h3>Confidentialité</h3>
      <p className="hint">Serenity s'engage à protéger vos informations et à ne pas les publier publiquement. Les données peuvent être consultées par l'administration et les prestataires concernés uniquement pour l'exécution du service.</p>
      <h3>Responsabilité utilisateur</h3>
      <p className="hint">Vous vous engagez à fournir des informations exactes et à utiliser la plateforme de manière légale et respectueuse. Toute utilisation frauduleuse peut entraîner la suspension du compte.</p>
      <h3>Consentement</h3>
      <p className="hint">En créant un compte ou en utilisant les services Serenity, vous acceptez cette politique de confidentialité et les conditions d'utilisation.</p>
    </section></main>
}

export default Root;

