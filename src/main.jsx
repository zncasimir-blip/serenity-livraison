import React from 'react';
import ReactDOM from 'react-dom/client';
import Root from './App.jsx';
import './styles/index.css';
ReactDOM.createRoot(document.getElementById('root')).render(<React.StrictMode><Root/></React.StrictMode>);
if ('serviceWorker' in navigator && import.meta.env.PROD) window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}));
// En developpement, un ancien Service Worker (autre application ou ancien build sur le meme port) peut servir une page en cache et empecher l'affichage : on le retire.
if ('serviceWorker' in navigator && import.meta.env.DEV) navigator.serviceWorker.getRegistrations().then(rs=>rs.forEach(r=>r.unregister())).catch(()=>{});
