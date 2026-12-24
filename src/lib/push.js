import { supabase, hasSupabase } from '../supabase'

// Enregistrement de l'abonnement Web Push (VAPID standard) pour recevoir les
// notifications même lorsque l'application installée est fermée.
// La clé publique VAPID est fournie par Supabase (Edge Function `send-push` GET,
// ou RPC `get_push_public_key`) : aucune clé, publique ou privée, n'est codée en dur.

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const output = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i)
  return output
}

async function fetchVapidPublicKey() {
  try {
    const { data, error } = await supabase.functions.invoke('send-push', { method: 'GET' })
    if (!error && data?.publicKey) return data.publicKey
  } catch {
    // Repli sur la RPC ci-dessous.
  }
  const { data } = await supabase.rpc('get_push_public_key')
  return data || ''
}

export async function requestNotificationPermission() {
  if (!('Notification' in window)) return 'unsupported'
  if (Notification.permission === 'granted') return 'granted'
  return Notification.requestPermission()
}

export async function registerPushDevice(app) {
  if (!hasSupabase || !supabase || !('serviceWorker' in navigator)) return false
  const permission = await requestNotificationPermission()
  if (permission !== 'granted') return false
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return false

  try {
    const publicKey = await fetchVapidPublicKey()
    if (!publicKey) return false
    const registration = await navigator.serviceWorker.getRegistration() || await navigator.serviceWorker.register('/sw.js')
    let subscription = await registration.pushManager.getSubscription()
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      })
    }
    const json = subscription.toJSON()
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return false
    const { error } = await supabase.from('device_tokens').upsert({
      user_id: user.id,
      app,
      token: json.endpoint,
      p256dh: json.keys.p256dh,
      auth_key: json.keys.auth,
      subscription: json,
      platform: 'web',
      active: true,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id,app,token' })
    return !error
  } catch {
    return false
  }
}
