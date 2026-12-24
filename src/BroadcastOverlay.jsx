import React, { useEffect, useState } from 'react'
import { Bell, X } from 'lucide-react'
import { resolveBroadcastImage } from './lib/backend'

// Bandeau de notification compact en haut de l'écran (jamais de modale plein écran).
// Les publicités (kind === 'ad') ne passent jamais ici : elles vivent dans le carrousel.
export default function BroadcastOverlay({ rows = [], app = 'location', onClose, onOpen }) {
  const list = (Array.isArray(rows) ? rows : []).filter(row => row && row.kind !== 'ad')
  const [index, setIndex] = useState(0)
  const firstId = list[0]?.id || ''

  useEffect(() => { setIndex(0) }, [list.length, firstId])
  useEffect(() => {
    if (!list.length) return
    const timer = setTimeout(() => {
      if (list.length > 1) setIndex(i => (i + 1) % list.length)
      else onClose?.()
    }, 8000)
    return () => clearTimeout(timer)
  }, [list.length, firstId, index])

  if (!list.length) return null
  const row = list[Math.min(index, list.length - 1)]
  const img = resolveBroadcastImage(row.image_path || row.image)
  const open = () => {
    try { onOpen?.(row) } finally { onClose?.() }
  }

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed', top: 'calc(10px + env(safe-area-inset-top))', left: 0, right: 0,
        zIndex: 10000, display: 'flex', justifyContent: 'center', padding: '0 10px',
        pointerEvents: 'none'
      }}
    >
      <div
        role="button"
        tabIndex={0}
        onClick={open}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open() } }}
        style={{
          pointerEvents: 'auto', width: 'min(560px, 100%)', display: 'flex', alignItems: 'center',
          gap: 10, background: '#fff', borderRadius: 16, boxShadow: '0 12px 34px rgba(15,23,42,.16)',
          border: '1px solid #e6ebf2',
          padding: '10px 10px 10px 12px', cursor: 'pointer', textAlign: 'left', boxSizing: 'border-box'
        }}
      >
        {img ? (
          <img
            src={img} alt=""
            style={{ width: 44, height: 44, borderRadius: 10, objectFit: 'cover', flexShrink: 0 }}
            onError={e => { e.currentTarget.style.display = 'none' }}
          />
        ) : (
          <span style={{
            width: 38, height: 38, borderRadius: 12, background: '#f2f5f9', color: '#5b6b82',
            display: 'grid', placeItems: 'center', flexShrink: 0
          }}><Bell size={18} /></span>
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <b style={{
            display: 'block', fontSize: 13, color: '#0f172a',
            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'
          }}>{row.title || 'Sérénité'}</b>
          {row.body && (
            <span style={{
              display: 'block', fontSize: 12, color: '#475569',
              whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'
            }}>{row.body}</span>
          )}
          <small style={{ display: 'block', fontSize: 10, fontWeight: 800, letterSpacing: '.04em', color: '#8a97ab' }}>
            Appuyez pour ouvrir{list.length > 1 ? ` · ${index + 1}/${list.length}` : ''}
          </small>
        </div>
        <button
          type="button"
          aria-label="Fermer la notification"
          onClick={e => { e.stopPropagation(); onClose?.() }}
          style={{
            width: 30, height: 30, borderRadius: '50%', border: 'none', background: '#f1f5f9',
            color: '#475569', display: 'grid', placeItems: 'center', flexShrink: 0, cursor: 'pointer'
          }}
        ><X size={15} /></button>
      </div>
    </div>
  )
}
