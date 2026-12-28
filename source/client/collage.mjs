// Collage depuis Word et Google Docs : vraies listes, vraies notes de bas de page, sans gras parasite ni paragraphes vides.
const NIVEAU = /mso-list:[^;"]*level(\d)/i
const deWord = html => /mso-|class="?Mso|urn:schemas-microsoft-com/i.test(html)
/** Ce que le collage ne peut pas reprendre, dit à l'auteur ; '' s'il n'y a rien à dire. */
export const avisCollage = html => [/<img[^>]+src="?file:/i.test(html) && 'Les images ne suivent pas le collage depuis Word : ajoute-les avec le bouton Image.', deWord(html) && /<del[\s>]/i.test(html) && 'Le suivi des modifications de Word n’est pas repris : les ajouts sont collés, les passages supprimés ne le sont pas.'].filter(Boolean).join(' ')
export function nettoyerHtml(html) {
  const word = deWord(html); if (!word && !/docs-internal-guid/.test(html)) return html
  const d = new DOMParser().parseFromString(html, 'text/html')
  for (const b of d.querySelectorAll('b[id^="docs-internal-guid"]')) b.replaceWith(...b.childNodes) // Google Docs met tout dans un faux gras
  if (word) {
    for (const e of d.querySelectorAll('del')) e.remove() // suivi de Word : on colle le texte tel qu'il est après ses modifications
    for (const e of d.querySelectorAll('ins')) e.replaceWith(...e.childNodes)
    const notes = new Map()
    for (const e of d.querySelectorAll('div[id^="ftn"],div[id^="edn"]')) { for (const a of e.querySelectorAll('a[href^="#_ftnref"],a[href^="#_ednref"]')) a.remove(); notes.set(e.id, e.textContent.replace(/\s+/g, ' ').trim()); e.remove() }
    for (const e of d.querySelectorAll('[style*="footnote-list" i],[style*="endnote-list" i]')) e.remove()
    for (const a of d.querySelectorAll('a[href*="#_ftn"],a[href*="#_edn"]')) { const t = notes.get(a.getAttribute('href').replace(/^.*#_/, '')); if (!t) { a.replaceWith(...a.childNodes); continue } const s = d.createElement('sup'); s.dataset.note = t; a.replaceWith(s) }
    for (const p of d.querySelectorAll('p.MsoTitle')) { const t = d.createElement('h1'); t.append(...p.childNodes); p.replaceWith(t) }
    let pile = []
    for (const p of d.querySelectorAll('p')) {
      const m = NIVEAU.exec(p.getAttribute('style') ?? '')
      if (!m) { if (!p.textContent.trim() && !p.querySelector('img,sup[data-note]') && !p.closest('td,th')) p.remove(); continue }
      const n = +m[1], repere = p.querySelector('[style*="mso-list:ignore" i]'), r = repere?.textContent.trim() ?? '', genre = /^[\da-z]{1,4}[.)]$/i.test(r) ? 'ol' : 'ul'; repere?.remove()
      if (pile.length && p.previousElementSibling !== pile[0].el) pile = []
      while (pile.length && (pile.at(-1).n > n || (pile.at(-1).n === n && pile.at(-1).el.localName !== genre))) pile.pop()
      if (!pile.length || pile.at(-1).n < n) { const el = d.createElement(genre); if (genre === 'ol' && +parseInt(r) > 1) el.setAttribute('start', parseInt(r)); if (pile.length) pile.at(-1).el.lastElementChild.append(el); else p.before(el); pile.push({ n, el }) }
      const li = d.createElement('li'), q = d.createElement('p'); q.append(...p.childNodes); li.append(q); pile.at(-1).el.append(li); p.remove()
    }
  }
  return d.body.innerHTML
}
