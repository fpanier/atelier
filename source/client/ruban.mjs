// Ruban à onglets : une seule ligne pour le titre, le menu Fichier et les onglets, puis une seule rangée de boutons. Un bouton : { t, r, i, mot, aide, f, actif, non, liste }.
import { lignes } from './menus.mjs'
/** Fabrique les pièces du ruban et de la barre de sélection. faire(f) : rend le curseur au texte puis lance l'action. */
export function pieces(h, icone, { etat, faire }) {
  /** t : nom ; r : raccourci ; i : icône ou élément ; mot : texte écrit à côté ; aide : ce que fait le bouton ; actif() ; non() : raison d'un bouton grisé ; liste() : lignes d'un menu. */
  const bouton = ({ t, r, i, mot, aide, f, actif, non, liste, classe = '' }) => {
    const b = h('button', { type: 'button', classe: [classe, mot && 'mot', liste && 'liste'].filter(Boolean).join(' '), title: t + (r ? ` (${r})` : ''), 'aria-label': t, 'aria-haspopup': liste ? 'menu' : null, donnees: { aide: aide ?? '' }, onmousedown: e => e.preventDefault(), onclick: () => { b.rafraichir(); if (b.getAttribute('aria-disabled') === 'true') return; liste ? deplier(b, liste) : faire(f) } }, typeof i === 'string' ? icone(i) : i, mot && h('span', {}, mot), liste && h('i', { classe: 'fleche', 'aria-hidden': 'true' }))
    b.rafraichir = () => { if (actif) { const a = !!actif(etat()); b.classList.toggle('actif', a); b.setAttribute('aria-pressed', String(a)) } if (non) { const x = non(etat()); b.setAttribute('aria-disabled', String(!!x)); b.dataset.non = typeof x === 'string' ? x : '' } }
    return b
  }
  /** Une commande de l'éditeur : grisée quand elle ne peut rien faire. */
  const commande = (t, r, i, c, aide, pourquoi = 'Impossible à cet endroit', plus) => bouton({ t, r, i, aide, f: c, non: s => c(s) ? null : pourquoi, ...plus })
  let ouverte = null
  const replier = rendu => { if (!ouverte) return; const { l, b } = ouverte; ouverte = null; l.remove(); b.setAttribute('aria-expanded', 'false'); if (rendu) faire(null) }
  function deplier(b, contenu) {
    if (ouverte?.b === b) return replier(true); replier()
    const l = h('div', { classe: 'liste-menu flottante', role: 'menu', tabindex: '-1', onmousedown: e => { if (e.target.localName !== 'input') e.preventDefault() }, onmouseover: e => { e.target.closest('[role^=menuitem]')?.focus({ preventScroll: true }) }, onkeydown: e => {
      const t = [...l.querySelectorAll('[role^=menuitem]')], k = t.indexOf(document.activeElement), vers = x => t[(x + t.length) % t.length]?.focus()
      if (e.key === 'Escape' || e.key === 'Tab') replier(true); else if (e.key === 'ArrowDown') vers(k + 1); else if (e.key === 'ArrowUp') vers(k < 0 ? -1 : k - 1); else if (e.key === 'Home') vers(0); else if (e.key === 'End') vers(-1); else return
      e.preventDefault(); e.stopPropagation()
    } }, ...lignes(h, contenu(), f => { replier(); faire(f) }))
    document.body.append(l); ouverte = { l, b }; b.setAttribute('aria-expanded', 'true'); const r = b.getBoundingClientRect()
    l.style.left = Math.max(8, Math.min(r.left, innerWidth - l.offsetWidth - 8)) + 'px'; l.style.maxHeight = Math.max(160, innerHeight - r.bottom - 14) + 'px'; l.style.top = r.bottom + 3 + 'px'; l.focus({ preventScroll: true })
  }
  document.addEventListener('mousedown', e => { if (ouverte && !ouverte.l.contains(e.target) && !ouverte.b.contains(e.target)) replier() }, true)
  addEventListener('resize', () => replier()); addEventListener('blur', () => replier())
  return { bouton, commande, deplier, replier }
}
/** onglets : [{ cle, nom, groupes: [{ nom, rangs: [[…], […]], classe }], si() }] ; memoire : { onglet, replie } ; retenir(m) la garde. */
export function ruban(h, onglets, { memoire, retenir, debut, plus, fin }) {
  let ici = onglets.some(o => o.cle === memoire.onglet && !o.si) ? memoire.onglet : onglets[0].cle, avant = ici, vu = null
  const panneaux = new Map(onglets.map(o => [o.cle, h('div', { classe: 'panneau', id: 'panneau-' + o.cle, role: 'tabpanel', 'aria-label': o.nom, hidden: true }, o.groupes.map(g => h('div', { classe: 'groupe ' + (g.classe ?? ''), role: 'group', 'aria-label': g.nom }, g.rangs.flat())))]))
  const tetes = new Map(onglets.map(o => [o.cle, h('button', { type: 'button', role: 'tab', 'aria-controls': 'panneau-' + o.cle, hidden: !!o.si, onmousedown: e => e.preventDefault(), onclick: () => { if (memoire.replie) replier(false); choisir(o.cle) }, ondblclick: () => replier(true) }, o.nom)]))
  const chevron = h('button', { type: 'button', classe: 'chevron', onmousedown: e => e.preventDefault(), onclick: () => replier(!memoire.replie) })
  const racine = h('div', { id: 'ruban' }, h('div', { classe: 'tetes' }, debut, h('div', { role: 'tablist', 'aria-label': 'Ruban', onkeydown: e => { const s = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!s) return; const l = onglets.filter(o => !tetes.get(o.cle).hidden), k = l.findIndex(o => o.cle === ici), o = l[(k + s + l.length) % l.length]; choisir(o.cle); tetes.get(o.cle).focus(); e.preventDefault() } }, ...tetes.values()), h('span', { classe: 'pousse' }), plus, chevron, fin), ...panneaux.values())
  function dessiner() {
    for (const o of onglets) { const a = o.cle === ici; tetes.get(o.cle).setAttribute('aria-selected', String(a)); tetes.get(o.cle).tabIndex = a ? 0 : -1; panneaux.get(o.cle).hidden = !a || !!memoire.replie }
    vu = null; racine.classList.toggle('replie', !!memoire.replie); chevron.title = memoire.replie ? 'Déplier le ruban' : 'Replier le ruban'; chevron.dataset.aide = memoire.replie ? '' : 'Ne garde que les onglets. Un clic sur un onglet le rouvre.'; delete chevron.dataset.titre; chevron.setAttribute('aria-label', chevron.title)
  }
  /** Une rangée trop longue perd ses mots, un bouton après l'autre en partant de la droite : l'icône reste, et la bulle dit son nom. */
  function serrer() {
    if (memoire.replie) return; const p = panneaux.get(ici), g = [...p.querySelectorAll('button.mot')]; for (const x of g) x.classList.remove('sans-mot')
    for (let i = g.length - 1; i >= 0 && p.scrollWidth > p.clientWidth + 1; i--) g[i].classList.add('sans-mot')
  }
  new ResizeObserver(serrer).observe(racine)
  function choisir(cle) { if (!onglets.find(o => o.cle === cle)?.si) { avant = cle; memoire.onglet = cle; retenir(memoire) } ici = cle; dessiner(); rafraichir() }
  function replier(oui) { memoire.replie = oui; retenir(memoire); dessiner(); rafraichir() }
  /** État des boutons visibles ; un onglet de circonstance (Tableau) apparaît, puis rend la place. */
  function rafraichir() {
    for (const o of onglets) if (o.si) { const v = o.si(); tetes.get(o.cle).hidden = !v; if (!v && ici === o.cle) { ici = avant; dessiner() } }
    if (!memoire.replie) for (const e of panneaux.get(ici).querySelectorAll('button,select,.champ-taille')) e.rafraichir?.()
    if (vu !== ici) { vu = ici; serrer() }
  }
  dessiner(); return { racine, choisir, rafraichir, get ici() { return ici } }
}
