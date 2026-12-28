-- Export Word : sauts de page, notes au bas de la page, listes serrées, images sans cadre.
local SAUT = '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr><w:r><w:br w:type="page"/></w:r></w:p>'
local function saut() return pandoc.RawBlock('openxml', SAUT) end
local function serrer(l) for _, point in ipairs(l.content) do for i, b in ipairs(point) do if b.t == 'Para' then point[i] = pandoc.Plain(b.content) end end end return l end
-- Sans largeurs, pandoc donne aux tableaux une largeur fixe, plus grande que cette page : on les répartit selon le texte des colonnes.
local function largeurs(t)
  local n, poids, somme = #t.colspecs, {}, 0
  for i = 1, n do poids[i] = 8 end
  local function lire(rangees) for _, g in ipairs(rangees) do for i, c in ipairs(g.cells) do if c.col_span == 1 and i <= n then poids[i] = math.max(poids[i], math.min(40, utf8.len(pandoc.utils.stringify(c.contents)) or 8)) end end end end
  lire(t.head.rows); for _, b in ipairs(t.bodies) do lire(b.head); lire(b.body) end
  for i = 1, n do somme = somme + poids[i] end
  local colonnes = {}; for i, c in ipairs(t.colspecs) do colonnes[i] = { c[1], poids[i] / somme } end
  t.colspecs = colonnes
  return { t, pandoc.RawBlock('openxml', '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="190" w:lineRule="exact"/></w:pPr></w:p>') }
end
-- Le dernier point d'une liste retrouve l'espace normal d'un paragraphe.
local function aerer(l) local p = l.content[#l.content]; local b = p and p[#p]; if not b then return end if b.t == 'Plain' then p[#p] = pandoc.Para(b.content) elseif b.t == 'BulletList' or b.t == 'OrderedList' then aerer(b) end end
-- Une liste arrive dans un cadre qui dit son modèle : chaque point le garde, serveur/docx.mjs en fait de vrais numéros Word.
local listes = 0
local function modele(d)
  if not d.classes:includes('modele') then return end
  local l = d.content[1]; listes = listes + 1
  local signe = pandoc.RawInline('openxml', '<!--rep:' .. listes .. ';' .. d.attributes.repere .. '-->')
  for i, point in ipairs(l.content) do
    if point[1] and (point[1].t == 'Plain' or point[1].t == 'Para') then point[1].content:insert(1, signe) else table.insert(point, 1, pandoc.Plain({ signe })) end
    l.content[i] = point
  end
  return l
end
-- Renvois, numéros de légende et listes : de vrais champs Word, avec leur résultat déjà écrit.
local signets, ouverts = 9000, {}
local function ech(t) return (t:gsub('&', '&amp;'):gsub('<', '&lt;'):gsub('>', '&gt;'):gsub('"', '&quot;')) end
local function brut(x) return pandoc.RawInline('openxml', x) end
local function texte(t) return '<w:r><w:t xml:space="preserve">' .. ech(t) .. '</w:t></w:r>' end
local function cote(genre) return '<w:r><w:fldChar w:fldCharType="' .. genre .. '"/></w:r>' end
local function ordre(t) return '<w:r><w:instrText xml:space="preserve"> ' .. ech(t) .. ' </w:instrText></w:r>' end
local function portee(s)
  local c, nom = s.classes, s.attributes.nom
  if c:includes('note-bas') then return pandoc.Note({ pandoc.Para(s.content) }) end
  if c:includes('signet') then signets = signets + 1; ouverts[nom] = signets; return brut('<w:bookmarkStart w:id="' .. signets .. '" w:name="' .. nom .. '"/>') end
  if c:includes('signet-fin') then return brut('<w:bookmarkEnd w:id="' .. (ouverts[nom] or 0) .. '"/>') end
  if c:includes('champ') then
    local genre, plus = s.attributes.champ, s.attributes.plus or ''
    if genre == 'SEQ' then plus = '\\* ARABIC ' .. plus else plus = plus .. ' \\h' end
    return brut(cote('begin') .. ordre(genre .. ' ' .. nom .. ' ' .. plus) .. cote('separate') .. texte(pandoc.utils.stringify(s.content)) .. cote('end'))
  end
end
-- La liste porte déjà ses lignes ; Word y ajoute les pages quand il met les champs à jour.
local function liste(d)
  local genre, l = d.attributes.liste, {}
  local champ = genre == 'titres' and 'TOC \\o "1-3" \\h \\z \\u' or ('TOC \\h \\z \\c "' .. (genre == 'figure' and 'Figure' or 'Tableau') .. '"')
  local lignes = {}; for _, b in ipairs(d.content) do lignes[#lignes + 1] = pandoc.utils.stringify(b) end
  local x = { '<w:p><w:pPr><w:pStyle w:val="TitreListe"/><w:keepNext/></w:pPr>' .. texte(d.attributes.titre) .. '</w:p>' }
  local niveaux = d.attributes.niveaux or ''
  for i, t in ipairs(lignes) do
    local n = niveaux:sub(i, i); if n == '' then n = '1' end
    x[#x + 1] = '<w:p><w:pPr><w:pStyle w:val="' .. (genre == 'titres' and ('TOC' .. n) or 'TableofFigures') .. '"/></w:pPr>' .. (i == 1 and (cote('begin') .. ordre(champ) .. cote('separate')) or '') .. texte(t) .. (i == #lignes and cote('end') or '') .. '</w:p>'
  end
  return pandoc.RawBlock('openxml', table.concat(x))
end
return { {
  Div = function(d) if d.classes:includes('liste-auto') then return liste(d) end return modele(d) end,
  Span = portee,
  Figure = function(f) return f.content end,
  Table = largeurs,
  BulletList = serrer, OrderedList = serrer,
}, {
  Pandoc = function(doc)
    local chapitres, l = doc.meta.chapitres ~= nil, pandoc.List()
    for i, b in ipairs(doc.blocks) do
      if i > 1 and ((b.t == 'Header' and ((chapitres and b.level == 1) or b.classes:includes('page-suivante'))) or (b.t == 'Div' and b.classes:includes('page-suivante'))) then l:insert(saut()) end
      if b.t == 'BulletList' or b.t == 'OrderedList' then aerer(b) end
      l:insert(b)
    end
    doc.blocks = l; doc.meta.chapitres = nil; return doc
  end } }
