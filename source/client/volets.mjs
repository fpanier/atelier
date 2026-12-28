// Les deux volets : largeur réglée à la souris ou au clavier, masqués ou affichés d'un clic, gardés sur cet ordinateur.
export const VOLETS = { g: { min: 190, max: 620, origine: 264 }, d: { min: 270, max: 860, origine: 372 } }
const TEXTE = 360 // largeur que le texte garde toujours
/** Largeur possible d'un volet, selon la fenêtre et la place prise par l'autre. */
export const largeurVolet = (cote, v, fenetre, autre) => { const { min, max } = VOLETS[cote]; return Math.round(Math.max(min, Math.min(v, max, fenetre - autre - TEXTE))) }
/** En dessous de cette largeur, lâcher la poignée masque le volet. */
export const tropEtroit = (cote, v) => v < VOLETS[cote].min - 70

/** outils : { nom, largeur(cote), poser(cote, v), masquer(cote), finir(cote) } ; poser reçoit null pour la largeur d'origine. */
export function poignee(h, cote, o) {
  const sens = cote === 'g' ? 1 : -1, dire = () => { const v = o.largeur(cote); e.setAttribute('aria-valuenow', v); e.setAttribute('aria-valuetext', `${v} pixels`) }
  const regler = v => { o.poser(cote, v); dire() }
  const e = h('div', {
    classe: 'poignee', role: 'separator', tabindex: 0, 'aria-orientation': 'vertical', 'aria-label': `Largeur du volet ${o.nom}`, 'aria-valuemin': VOLETS[cote].min, 'aria-valuemax': VOLETS[cote].max,
    donnees: { aide: 'Fais glisser pour élargir ou réduire. Double-clic : largeur d’origine. Tout au bord : le volet se masque.' },
    ondblclick: () => { regler(null); o.finir(cote) },
    onkeydown: x => { const k = { ArrowRight: 24 * sens, ArrowLeft: -24 * sens }[x.key]; if (k) regler(o.largeur(cote) + k); else if (x.key === 'Home') regler(null); else if (x.key === 'Enter') return o.masquer(cote); else return; x.preventDefault(); o.finir(cote) },
    onpointerdown: x => {
      if (x.button) return; x.preventDefault(); const depart = x.clientX, large = o.largeur(cote); let v = large, image = 0; e.setPointerCapture(x.pointerId); document.body.classList.add('glisse')
      const suivre = y => { v = large + (y.clientX - depart) * sens; cancelAnimationFrame(image); image = requestAnimationFrame(() => { e.classList.toggle('ferme', tropEtroit(cote, v)); regler(v) }) }
      const finir = () => { cancelAnimationFrame(image); e.removeEventListener('pointermove', suivre); e.classList.remove('ferme'); document.body.classList.remove('glisse'); if (tropEtroit(cote, v)) { regler(large); o.masquer(cote) } else if (v !== large) regler(v); o.finir(cote) }
      e.addEventListener('pointermove', suivre); e.addEventListener('lostpointercapture', finir, { once: true })
    },
  })
  setTimeout(dire); return e
}
