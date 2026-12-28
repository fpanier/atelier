// Stand-in for the `claude` command in the tests: reads the request, returns a plausible answer. Calls no service.
let s = ''; process.stdin.on('data', d => { s += d }); process.stdin.on('end', () => {
  const i = process.argv.indexOf('--json-schema'), schema = i < 0 ? {} : JSON.parse(process.argv[i + 1]).properties, dire = r => console.log(JSON.stringify({ type: 'result', is_error: false, ...r }))
  if (i < 0) { // live proofreading and suggestions: the answer comes as text
    const lignes = [...s.matchAll(/^\[(\d+)\|[^\]]+\] (.*)$/gm)], fautes = [['teh ', 'the '], ['tres ', 'très ']]
    if (/BLOCKS TO READ|BLOCS À LIRE/.test(s)) return dire({ result: JSON.stringify({ suggestions: lignes.filter(m => /maybe|peut-être/.test(m[2])).map(m => ({ bloc: +m[1], type: 'clarte', phrase: /[^.!?]*(?:maybe|peut-être)[^.!?]*[.!?]/.exec(m[2])[0].trim(), constat: /maybe/.test(m[2]) ? 'The reader does not know what makes you doubt.' : 'Le lecteur ne sait pas ce qui te fait douter.', options: [] })) }) })
    return dire({ result: JSON.stringify({ corrections: lignes.flatMap(m => fautes.filter(([a]) => m[2].includes(a)).map(([avant, apres]) => ({ bloc: +m[1], avant, apres }))) }) })
  }
  const vise = /^>>> \[(\d+)\|[\w-]+\] (.*)$/m.exec(s), bloc = vise ? +vise[1] : 1, texte = vise?.[2] ?? '', anglais = /YOUR|AUTHOR/.test(s)
  if (schema.alertes) return dire({ structured_output: { alertes: [], a_verifier: [] } })
  if (schema.styles) return dire({ structured_output: { reponse: anglais ? 'I shortened the sentence.' : 'J’ai raccourci la phrase.', nature: 'forme', corrections: [{ bloc, avant: texte, apres: anglais ? 'A shorter sentence.' : 'Une phrase plus courte.', motif: anglais ? 'shorter' : 'plus court' }] } })
  dire({ structured_output: { reponse: anglais ? 'Two versions to choose from.' : 'Deux versions au choix.', ...(schema.corrections && { corrections: [] }), ...(schema.verdicts && { verdicts: [] }), ...(schema.faits && { faits: [] }), suggestions: [{ bloc, avant: texte, motif: anglais ? 'Lighter' : 'Plus léger', options: [{ texte: anglais ? 'First version.' : 'Première version.', note: '1' }, { texte: anglais ? 'Second version.' : 'Deuxième version.', note: '2' }] }] } })
})
