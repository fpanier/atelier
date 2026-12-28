// Surlignages : commentaires, messages, alertes. Ils suivent le texte à chaque modification.
import { Plugin, PluginKey } from 'prosemirror-state'; import { Decoration, DecorationSet } from 'prosemirror-view'
import { sendableSteps } from 'prosemirror-collab'; import { Mapping } from 'prosemirror-transform'
import { lireBloc } from '../commun/schema.mjs'; import { porteur } from '../commun/porter.mjs'
export const cleA = new PluginKey('annotations'), cleC = new PluginKey('appel')
const visibles = f => f.visible || f.ancre && !f.ancre.perdu && (f.type === 'alerte' ? f.etat === 'ouvert' && f.gravite !== 'info' : ['ouvert', 'attente', 'repondu', 'erreur'].includes(f.etat))
const borner = (p, doc) => Math.max(0, Math.min(p, doc.content.size))

export const annotations = filsDepart => new Plugin({
  key: cleA,
  state: {
    init: (_, etat) => ({ fils: new Map(filsDepart.filter(f => f.ancre).map(f => [f.id, { f, de: borner(f.ancre.de, etat.doc), a: borner(f.ancre.a, etat.doc) }])), actif: null }),
    apply(tr, s) {
      const m = tr.getMeta(cleA); if (!tr.docChanged && !m) return s
      const fils = new Map(), p = tr.docChanged && porteur(tr.docs[0], tr.steps)
      for (const [id, x] of s.fils) { if (!tr.docChanged) { fils.set(id, x); continue } const [de, a] = x.de === x.a ? [p.map(x.de, -1), p.map(x.de, -1)] : p.etendue(x.de, x.a); fils.set(id, { ...x, de, a }) }
      if (m?.poser) for (const x of m.poser) fils.set(x.f.id, { f: x.f, de: borner(x.de, tr.doc), a: borner(Math.max(x.de, x.a), tr.doc) })
      if (m?.oter) for (const id of m.oter) fils.delete(id)
      return { fils, actif: m && 'actif' in m ? m.actif : s.actif }
    },
  },
  props: {
    decorations(etat) {
      const { fils, actif } = cleA.getState(etat), d = []
      for (const [id, { f, de, a }] of fils) {
        if (!visibles(f)) continue
        const choisi = id === actif ? ' actif' : ''
        if (f.type === 'alerte') {
          if (de >= a) continue; const $p = etat.doc.resolve(de); if ($p.parent.isTextblock) d.push(Decoration.node($p.before(), $p.after(), { class: `al al-${f.gravite}`, 'data-fil': id }))
          d.push(Decoration.inline(de, a, { class: `al-phrase al-phrase-${f.gravite}${choisi}`, 'data-fil': id }))
        } else if (de < a) d.push(Decoration.inline(de, a, { class: `${f.type === 'suggestion' ? '' : 'fil '}fil-${f.type}${f.etat === 'attente' ? ' attente' : ''}${choisi}`, 'data-fil': id }))
        else if (etat.doc.resolve(de).parent.isTextblock) d.push(Decoration.widget(de, () => { const s = document.createElement('span'); s.className = 'repere' + (f.etat === 'attente' ? ' attente' : '') + choisi; s.dataset.fil = id; s.textContent = 'c'; s.title = 'Message à Claude'; return s }, { key: id + f.etat + choisi, side: 1 }))
      }
      return DecorationSet.create(etat.doc, d)
    },
  },
})
/** Un fil arrivé du serveur vaut pour la version confirmée ; on le reporte sur les frappes pas encore confirmées. */
export function poserFil(vue, f) {
  const s = sendableSteps(vue.state), m = new Mapping((s?.steps ?? []).map(p => p.getMap()))
  vue.dispatch(vue.state.tr.setMeta(cleA, f.ancre ? { poser: [{ f, de: m.map(f.ancre.de, f.ancre.a > f.ancre.de ? 1 : -1), a: m.map(f.ancre.a, -1) }] } : { oter: [f.id] }).setMeta('addToHistory', false))
}
export const activer = (vue, id) => vue.dispatch(vue.state.tr.setMeta(cleA, { actif: id }).setMeta('addToHistory', false))
export const ouEst = (etat, id) => cleA.getState(etat).fils.get(id) ?? null

// --- « @c … » ----------------------------------------------------------------------------------------------------
const RE = /(^|[\s(«"'’])@c(?=[\s:,.!?]|$)/gi
/** Cherche un message @c dans un bloc ; rend ses bornes et son texte. */
export function appelDans(bloc, pos, jusqua = Infinity) {
  if (!bloc?.isTextblock || !bloc.textContent.toLowerCase().includes('@c')) return null
  const { texte, positions } = lireBloc(bloc, pos); let m, dernier = null; RE.lastIndex = 0
  while ((m = RE.exec(texte))) if (positions[m.index + m[1].length] < jusqua) dernier = m.index + m[1].length
  if (dernier === null) return null
  let fin = texte.length; if (jusqua !== Infinity) { fin = positions.findIndex(p => p >= jusqua); if (fin < 0) fin = texte.length }
  const message = texte.slice(dernier + 2, fin).replace(/^[\s:,.]+/, '').trim()
  return { de: positions[dernier], a: fin > 0 ? positions[fin - 1] + 1 : positions[dernier], message, vide: !texte.slice(0, dernier).trim() && fin === texte.length }
}
export const appelC = envoyer => new Plugin({
  key: cleC,
  props: {
    handleKeyDown(vue, e) {
      if (e.key !== 'Enter' || e.shiftKey || e.metaKey || e.ctrlKey || e.isComposing) return false
      const { $from, empty } = vue.state.selection; if (!empty || !$from.parent.isTextblock) return false
      const x = appelDans($from.parent, $from.before(), $from.pos); if (!x || x.message.length < 2) return false
      return envoyer(vue, x) !== false
    },
    decorations(etat) {
      const { $from } = etat.selection; if (!$from.parent.isTextblock) return null
      const x = appelDans($from.parent, $from.before()); if (!x) return null
      return DecorationSet.create(etat.doc, [Decoration.inline(x.de, Math.max(x.a, x.de + 2), { class: 'appel-c' }), ...(x.message ? [Decoration.widget(x.a, () => { const s = document.createElement('span'); s.className = 'appel-aide'; s.textContent = 'Entrée pour envoyer à Claude'; return s }, { side: 2, key: 'aide' })] : [])])
    },
  },
  // Quitter le paragraphe envoie aussi le message.
  view: () => ({ update(vue, avant) {
    if (avant.selection.eq(vue.state.selection) || !vue.hasFocus()) return
    const $a = avant.selection.$from; if (!$a.parent.isTextblock || !$a.parent.textContent.toLowerCase().includes('@c')) return
    const p = $a.before(); if (vue.state.doc !== avant.doc) return
    const $n = vue.state.selection.$from; if ($n.parent.isTextblock && $n.before() === p) return
    const x = appelDans(vue.state.doc.nodeAt(p), p); if (x && x.message.split(/\s+/).length >= 2) setTimeout(() => { const y = vue.state.doc.nodeAt(p) && appelDans(vue.state.doc.nodeAt(p), p); if (y?.message === x.message) envoyer(vue, y) }, 0)
  } }),
})
