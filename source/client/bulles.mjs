// Bulle d'explication : au survol d'un bouton, son nom, son raccourci et ce qu'il fait. Un bouton grisé dit pourquoi.
// Un bouton porte data-aide (l'explication) et data-non (la raison) ; son nom vient de title ou d'aria-label : « Gras (⌘ B) ».
const DELAI = 420, SUITE = 700
export function bullesAide(h) {
  const b = h('div', { id: 'aide', role: 'tooltip', hidden: true }); let cible = null, m = 0, fermee = 0; document.body.append(b)
  // Le titre du navigateur, lent et sans mise en forme, laisse la place à la bulle.
  const prendre = e => { if (e.title) { e.dataset.titre = e.title; if (!e.getAttribute('aria-label') && !e.textContent.trim()) e.setAttribute('aria-label', e.title); e.removeAttribute('title') } return e.dataset.titre ?? (e.dataset.aide ? e.getAttribute('aria-label') ?? e.textContent.trim() : '') }
  const cacher = () => { clearTimeout(m); if (!b.hidden) { b.hidden = true; fermee = Date.now() } cible = null }
  const montrer = e => {
    if (!e.isConnected) return cacher(); const t = prendre(e), [, nom, raccourci] = /^([^(]*?)(?: \((.+)\))?$/.exec(t) ?? [null, t], aide = e.dataset.aide, non = e.getAttribute('aria-disabled') === 'true' && e.dataset.non
    if (!nom && !aide) return; b.replaceChildren(...[h('div', {}, h('b', {}, nom), raccourci && h('kbd', {}, raccourci)), aide && h('p', {}, aide), non && h('p', { classe: 'non' }, non)].filter(Boolean)); b.hidden = false
    const r = e.getBoundingClientRect(), w = b.offsetWidth, H = b.offsetHeight, dessus = e.closest('#bulle') || r.bottom + H + 12 > innerHeight
    b.style.left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8)) + 'px'; b.style.top = Math.max(6, dessus ? r.top - H - 8 : r.bottom + 8) + 'px'
  }
  const viser = e => { if (e === cible) return; cacher(); if (!e) return; prendre(e); cible = e; m = setTimeout(() => montrer(e), Date.now() - fermee < SUITE ? 60 : DELAI) }
  const trouver = t => t.closest?.('[title],[data-aide],[data-titre]')
  document.addEventListener('mouseover', e => { if (matchMedia('(hover:none)').matches) return; const t = trouver(e.target); viser(t && !t.closest('.ProseMirror') && t.localName !== 'dialog' ? t : null) })
  document.addEventListener('focusin', e => { const t = trouver(e.target); if (t?.matches(':focus-visible') && !t.closest('.ProseMirror') && t.localName !== 'input') viser(t) })
  for (const n of ['mousedown', 'keydown', 'wheel', 'focusout', 'blur']) addEventListener(n, cacher, { capture: true, passive: true })
  return cacher
}
