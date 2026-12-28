#!/usr/bin/env python3
"""Fabrique livre.docx, le modèle Word de l'export : page de 16 × 24 cm, Georgia 11, numéro en bas de page.
À relancer seulement pour changer la mise en page : python3 modeles/fabriquer.py (demande pandoc)."""
import io, re, subprocess, zipfile, pathlib
ICI = pathlib.Path(__file__).parent
base = subprocess.run(['pandoc', '--print-default-data-file', 'reference.docx'], capture_output=True, check=True).stdout
z = zipfile.ZipFile(io.BytesIO(base)); f = {n: z.read(n) for n in z.namelist()}
tx = lambda n: f[n].decode('utf-8')
P = 20  # vingtièmes de point
def style(id, nom, parent='', suite='', taille=None, avant=0, apres=0, ligne=None, gras=None, ital=None, couleur=None, plus='', genre='paragraph'):
    r = ('' if gras is None else f'<w:b w:val="{int(gras)}"/>') + ('' if ital is None else f'<w:i w:val="{int(ital)}"/>') + (f'<w:color w:val="{couleur}"/>' if couleur else '') + (f'<w:sz w:val="{round(taille*2)}"/><w:szCs w:val="{round(taille*2)}"/>' if taille else '')
    s = f'<w:spacing w:before="{round(avant*P)}" w:after="{round(apres*P)}"' + (f' w:line="{round(ligne*P)}" w:lineRule="atLeast"' if ligne else '') + '/>'
    av, ap = plus if isinstance(plus, tuple) else (plus, '')
    return f'<w:style w:type="paragraph" w:customStyle="{0 if id in IDS else 1}" w:styleId="{id}"><w:name w:val="{nom}"/>' + (f'<w:basedOn w:val="{parent}"/>' if parent else '') + (f'<w:next w:val="{suite}"/>' if suite else '') + f'<w:qFormat/><w:pPr>{av}{s}{ap}</w:pPr><w:rPr>{r}</w:rPr></w:style>'
st = tx('word/styles.xml'); IDS = set(re.findall(r'w:styleId="([^"]+)"', st))
TITRE = '<w:keepNext/><w:keepLines/>'
def niveau(n): return ('', f'<w:outlineLvl w:val="{n}"/>')
BORD = lambda c: f'<w:pBdr><w:left w:val="single" w:sz="18" w:space="9" w:color="{c}"/></w:pBdr>'
E = 11
nouveaux = {
  'BodyText': style('BodyText', 'Body Text', 'Normal', apres=.85*E, ligne=1.5*E),
  'FirstParagraph': style('FirstParagraph', 'First Paragraph', 'BodyText', 'BodyText', apres=.85*E),
  'Compact': style('Compact', 'Compact', 'BodyText', apres=.35*E),
  'Title': style('Title', 'Title', 'Normal', 'BodyText', 25, 0, 6.5, 29, plus=TITRE),
  'Subtitle': style('Subtitle', 'Subtitle', 'Normal', 'BodyText', 14.5, 0, 12, 21, couleur='546464', plus=TITRE),
  'Heading1': style('Heading1', 'heading 1', 'Normal', 'BodyText', 19, 30, 11.5, 23.5, True, plus=(TITRE, '<w:outlineLvl w:val="0"/>')),
  'Heading2': style('Heading2', 'heading 2', 'Normal', 'BodyText', 15, 22, 7.5, 19, True, plus=(TITRE, '<w:outlineLvl w:val="1"/>')),
  'Heading3': style('Heading3', 'heading 3', 'Normal', 'BodyText', 12.5, 16, 5, 18.5, True, plus=(TITRE, '<w:outlineLvl w:val="2"/>')),
  'Heading4': style('Heading4', 'heading 4', 'Normal', 'BodyText', 11, 13, 3.5, 16.5, True, True, plus=(TITRE, '<w:outlineLvl w:val="3"/>')),
  'BlockText': style('BlockText', 'Block Text', 'BodyText', 'BodyText', apres=.85*E, plus=(BORD('B9CCCB'), '<w:ind w:left="340"/>')),
  'FootnoteText': style('FootnoteText', 'footnote text', 'Normal', taille=9, apres=2, ligne=12.6),
  'Chapeau': style('Chapeau', 'Chapeau', 'BodyText', 'BodyText', 12.5, apres=.85*E, couleur='2F4D4B'),
  'Encadre': style('Encadre', 'Encadré', 'BodyText', 'BodyText', apres=.85*E, plus=(BORD('2B6A68') + '<w:shd w:val="clear" w:color="auto" w:fill="EEF4F3"/>', '<w:ind w:left="220" w:right="110"/>')),
  'Legende': style('Legende', 'Légende', 'BodyText', 'BodyText', 9.5, apres=8, ligne=14, couleur='546464'),
  'PageSuivante': style('PageSuivante', 'Page suivante', 'BodyText', 'BodyText', apres=.85*E, plus='<w:pageBreakBefore/>'),
  'Centre': style('Centre', 'Centré', 'BodyText', apres=.85*E, plus=('', '<w:jc w:val="center"/>')),
  'ADroite': style('ADroite', 'Aligné à droite', 'BodyText', apres=.85*E, plus=('', '<w:jc w:val="right"/>')),
  'Justifie': style('Justifie', 'Justifié', 'BodyText', apres=.85*E, plus=('', '<w:jc w:val="both"/>')),
  'Footer': style('Footer', 'footer', 'Normal', taille=9, couleur='546464', plus=('', '<w:jc w:val="center"/>')),
}
for i, x in nouveaux.items():
    if i in IDS: st, n = re.subn(rf'<w:style [^>]*w:styleId="{i}".*?</w:style>', lambda m: x, st, flags=re.S); assert n == 1, i
    else: st = st.replace('</w:styles>', x + '</w:styles>')
POLICE = '<w:rFonts w:ascii="Georgia" w:hAnsi="Georgia" w:eastAsia="Georgia" w:cs="Georgia"/>'
st = re.sub(r'<w:rPrDefault>.*?</w:rPrDefault>', f'<w:rPrDefault><w:rPr>{POLICE}<w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="fr-BE" w:eastAsia="fr-BE" w:bidi="ar-SA"/></w:rPr></w:rPrDefault>', st, flags=re.S)
st = re.sub(r'<w:pPrDefault>.*?</w:pPrDefault>', '<w:pPrDefault><w:pPr><w:widowControl/><w:spacing w:after="0"/></w:pPr></w:pPrDefault>', st, flags=re.S)
filet = lambda n: f'<w:{n} w:val="single" w:sz="4" w:space="0" w:color="B9CCCB"/>'
st, n = re.subn(r'<w:style [^>]*w:styleId="Table".*?</w:style>', '<w:style w:type="table" w:default="1" w:styleId="Table"><w:name w:val="Table"/><w:qFormat/><w:pPr><w:spacing w:after="0" w:line="270" w:lineRule="atLeast"/></w:pPr><w:rPr><w:sz w:val="19"/><w:szCs w:val="19"/></w:rPr><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblBorders>' + ''.join(map(filet, ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'])) + '</w:tblBorders><w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="110" w:type="dxa"/><w:bottom w:w="30" w:type="dxa"/><w:right w:w="110" w:type="dxa"/></w:tblCellMar></w:tblPr><w:trPr><w:cantSplit/></w:trPr><w:tblStylePr w:type="firstRow"><w:rPr><w:b/></w:rPr></w:tblStylePr></w:style>', st, flags=re.S); assert n == 1
f['word/styles.xml'] = st.encode()
W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
f['word/footer1.xml'] = f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr {W}><w:p><w:pPr><w:pStyle w:val="Footer"/></w:pPr><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>'.encode()
mm = lambda v: round(v / 25.4 * 1440)
sect = f'<w:sectPr><w:footerReference w:type="default" r:id="rId90"/><w:pgSz w:w="{mm(160)}" w:h="{mm(240)}"/><w:pgMar w:top="{mm(20.2)}" w:right="{mm(21)}" w:bottom="{mm(21.9)}" w:left="{mm(21)}" w:header="{mm(9)}" w:footer="{mm(9)}" w:gutter="0"/></w:sectPr>'
d, n = re.subn(r'<w:sectPr>.*?</w:sectPr>', sect, tx('word/document.xml'), flags=re.S); assert n == 1
if 'xmlns:r=' not in d: d = d.replace('<w:document ', '<w:document xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ', 1)
f['word/document.xml'] = d.encode()
f['word/_rels/document.xml.rels'] = tx('word/_rels/document.xml.rels').replace('</Relationships>', '<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Id="rId90" Target="footer1.xml"/></Relationships>').encode()
f['[Content_Types].xml'] = tx('[Content_Types].xml').replace('</Types>', '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>').encode()
with zipfile.ZipFile(ICI / 'livre.docx', 'w', zipfile.ZIP_DEFLATED) as s:
    for n, c in f.items(): s.writestr(zipfile.ZipInfo(n, (2026, 1, 1, 0, 0, 0)), c, zipfile.ZIP_DEFLATED)
print('modeles/livre.docx', (ICI / 'livre.docx').stat().st_size, 'octets')
