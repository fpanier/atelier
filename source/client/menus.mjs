// Barre de menus, comme dans un traitement de texte : souris, survol d'un menu à l'autre, flèches, première lettre, Échap.
// Un menu est reconstruit à chaque ouverture, pour montrer l'état du moment (coches, lignes grisées).
/** Ligne : { t: texte, r: raccourci, f: action, coche: oui ou non, choix: vrai si un seul de la liste, non: pourquoi c'est impossible, echantillon: aperçu devant le texte, href } ; texte seul : intertitre ; null : filet. */
export const nettoyer = l => l.filter((x, i, t) => x !== null || (i > 0 && i < t.length - 1 && t[i - 1] !== null)) // ni filet au bord, ni deux de suite
export function lignes(h, contenu, choisir) {
  return nettoyer(contenu).map(x => {
    if (x === null) return h('hr', { role: 'separator' })
    if (typeof x === 'string') return h('p', { role: 'presentation' }, x)
    const attrs = { role: x.coche == null ? 'menuitem' : x.choix ? 'menuitemradio' : 'menuitemcheckbox', tabindex: '-1', 'aria-checked': x.coche == null ? null : String(!!x.coche), 'aria-disabled': x.non ? 'true' : null, title: x.non || null }
    const dedans = [h('i', { 'aria-hidden': 'true' }, x.coche ? (x.choix ? '●' : '✓') : ''), x.echantillon && h('b', { classe: 'echantillon' }, x.echantillon), h('span', {}, x.t), x.r && h('kbd', {}, x.r)]
    return x.href && !x.non ? h('a', { ...attrs, href: x.href, target: x.ici ? null : '_blank', onclick: () => choisir(null) }, dedans) : h('button', { ...attrs, onclick: () => { if (!x.non) choisir(x.f) } }, dedans)
  })
}
/** menus : [{ nom, contenu() }] ; rendre(f) : rend le curseur au texte puis lance l'action ; ouvrir() : juste avant d'ouvrir. */
export function barreDeMenus(h, menus, { rendre, ouvrir: avantOuvrir }) {
  let ouvert = -1
  const actifs = () => [...listes[ouvert].querySelectorAll('[role^=menuitem]')]
  const fermer = (rendu = true) => { if (ouvert < 0) return; const i = ouvert; ouvert = -1; listes[i].hidden = true; listes[i].replaceChildren(); boutons[i].setAttribute('aria-expanded', 'false'); if (rendu) rendre() }
  const choisir = f => { fermer(false); rendre(f) }
  const ouvrir = (i, premier) => {
    if (ouvert === i) return; if (ouvert < 0) avantOuvrir?.(); else fermer(false)
    ouvert = i; const l = listes[i]; l.replaceChildren(...lignes(h, menus[i].contenu(), choisir)); l.hidden = false; l.style.left = '0px'; boutons[i].setAttribute('aria-expanded', 'true')
    const r = l.getBoundingClientRect(); l.style.left = Math.min(0, innerWidth - 8 - r.right) + 'px'; l.style.maxHeight = innerHeight - r.top - 10 + 'px'; (premier ? actifs()[0] : l)?.focus()
  }
  const boutons = menus.map((m, i) => h('button', { role: 'menuitem', 'aria-haspopup': 'menu', 'aria-expanded': 'false', tabindex: i ? '-1' : '0', onmousedown: e => { e.preventDefault(); ouvert === i ? fermer() : ouvrir(i) }, onclick: e => { if (!e.detail) ouvrir(i, true) }, onmouseenter: () => { if (ouvert >= 0) ouvrir(i) } }, m.nom))
  const listes = menus.map(m => h('div', { classe: 'liste-menu', role: 'menu', 'aria-label': m.nom, tabindex: '-1', hidden: true, onmousedown: e => e.preventDefault(), onmouseover: e => { e.target.closest('[role^=menuitem]')?.focus({ preventScroll: true }) } }))
  const barre = h('nav', { classe: 'menus', role: 'menubar', 'aria-label': 'Menus', onkeydown: e => {
    const i = ouvert >= 0 ? ouvert : boutons.indexOf(document.activeElement), n = menus.length; if (i < 0 || e.metaKey || e.ctrlKey || e.altKey) return; let pris = true
    const l = ouvert >= 0 ? actifs() : [], ici = l.indexOf(document.activeElement), vers = j => l[(j + l.length) % l.length]?.focus()
    if (e.key === 'Escape' || e.key === 'Tab') { if (ouvert >= 0) fermer(); else rendre() }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const j = (i + (e.key === 'ArrowRight' ? 1 : n - 1)) % n; if (ouvert >= 0) ouvrir(j, true); else boutons[j].focus() }
    else if (e.key === 'ArrowDown') ouvert < 0 ? ouvrir(i, true) : vers(ici + 1)
    else if (e.key === 'ArrowUp') ouvert < 0 ? (ouvrir(i), vers(actifs().length - 1)) : vers(ici < 0 ? -1 : ici - 1)
    else if (e.key === 'Home') vers(0); else if (e.key === 'End') vers(-1)
    else if ((e.key === 'Enter' || e.key === ' ') && ouvert >= 0) { if (ici >= 0) l[ici].click() }
    else if (e.key.length === 1 && ouvert >= 0) { const c = x => x.querySelector('span').textContent.trim().normalize('NFD')[0]?.toLowerCase() === e.key.normalize('NFD')[0].toLowerCase(); (l.slice(ici + 1).find(c) ?? l.find(c))?.focus() }
    else pris = false
    if (pris) { e.preventDefault(); e.stopPropagation() }
  } }, menus.map((m, i) => h('div', { classe: 'un-menu' }, boutons[i], listes[i])))
  document.addEventListener('mousedown', e => { if (ouvert >= 0 && !barre.contains(e.target)) fermer(false) }, true)
  addEventListener('resize', () => fermer(false)); addEventListener('blur', () => fermer(false))
  return barre
}
