import React, { useState } from 'react';
import { ChevronDown, Check, UploadCloud, ImagePlus, FileImage, X } from 'lucide-react';

// Panneau de sélection design Serenity (remplace le <select> natif).
// options : chaînes, ou objets {value,label}.
export function SmartSelect({ label, value, onChange, options = [], placeholder = 'Choisir', compact = false }) {
  const [open, setOpen] = useState(false);
  const items = options.map(o => typeof o === 'string' ? { value: o, label: o } : o);
  const current = items.find(o => String(o.value) === String(value));
  return <>
    <button type="button" className={`liv-smart-field${compact ? ' compact' : ''}${value ? ' has-value' : ''}`} onClick={() => setOpen(true)} aria-haspopup="listbox">
      {label && <small>{label}</small>}
      <span>{current?.label || placeholder}</span>
      <ChevronDown size={15} />
    </button>
    {open && <div className="liv-smart-backdrop" onClick={() => setOpen(false)}>
      <div className="liv-smart-sheet" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
        <div className="liv-smart-head"><h3>{label || placeholder}</h3><button type="button" onClick={() => setOpen(false)} aria-label="Fermer"><X size={17} /></button></div>
        <div className="liv-smart-options">
          {items.map(o => <button type="button" key={String(o.value)} className={`liv-smart-option${String(o.value) === String(value) ? ' selected' : ''}`} onClick={() => { onChange?.(o.value); setOpen(false); }}>
            <span>{o.label}</span>{String(o.value) === String(value) && <Check size={15} />}
          </button>)}
        </div>
      </div>
    </div>}
  </>;
}

// Zone d'upload rectangle cliquable avec aperçu (remplace input file natif visible).
export function SmartUpload({ label, value, onChange, multiple = false, hint = 'Cliquez pour choisir une image' }) {
  const [drag, setDrag] = useState(false);
  const [previews, setPreviews] = useState([]);
  const take = list => {
    const files = Array.from(list || []);
    if (!files.length) return;
    const urls = files.filter(f => f?.type?.startsWith('image/')).map(f => URL.createObjectURL(f));
    setPreviews(multiple ? urls : urls.slice(0, 1));
    onChange?.(multiple ? files : files[0]);
  };
  const has = multiple ? (value?.length || 0) > 0 : !!value;
  return <div className="field">
    {label && <label className="liv-upload-label">{label}</label>}
    <label className={`liv-upload-rect${has ? ' has-file' : ''}${drag ? ' dragging' : ''}`}
      onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
      onDrop={e => { e.preventDefault(); setDrag(false); take(e.dataTransfer?.files); }}>
      <input type="file" accept="image/*" multiple={multiple} onChange={e => take(e.target.files)} />
      {has ? <>
        {previews.length > 0 && <div className="liv-upload-previews">{previews.map((p, i) => <img key={i} src={p} alt="Aperçu" />)}</div>}
        <span className="liv-upload-icon"><ImagePlus size={20} /></span>
        <b>{multiple ? `${value.length} image(s) sélectionnée(s)` : 'Image sélectionnée'}</b>
        <small>Cliquez pour remplacer</small>
      </> : <>
        <span className="liv-upload-icon"><UploadCloud size={22} /></span>
        <b>{hint}</b>
        <small>ou glissez le fichier ici · JPG, PNG</small>
      </>}
    </label>
    {has && <button type="button" className="liv-upload-remove" onClick={e => { e.preventDefault(); setPreviews([]); onChange?.(multiple ? [] : null); }}><X size={13} /> Retirer</button>}
  </div>;
}
