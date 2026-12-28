// Le mot « livre » devient « document » dans une phrase : ni dans les noms de fichiers, ni dans les styles (« titre-livre »), ni dans les noms du programme.
export const enDocument = t => t.replace(/Pages de 16 × 24 cm/g, 'Pages A4').replace(/16 × 24 cm/g, 'A4').replace(/([Pp]ages) de livre/g, '$1')
  .replace(/(?<![-\p{L}\w.'"`/])livre(?![-\p{L}\w(])/gu, 'document').replace(/(?<![-\p{L}\w])LIVRE(?![-\p{L}\w])/gu, 'DOCUMENT')
