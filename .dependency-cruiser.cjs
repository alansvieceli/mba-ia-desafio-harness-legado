// Regras de camada (G4, G6, G7, G8, G12) e de import circular (G9); o nome de cada regra
// é o ID que aparece na saída de `npm run gates`.

// Casa o pacote instalado (node_modules, inclusive os tipos em @types) e também o nome
// cru, que é o que sobra quando o import não resolve.
const pacote = (nomes) => `(^|node_modules/)(@types/)?(${nomes})(/|$)`

const regra = (name, comment, from, to) => ({ name, comment, severity: 'error', from, to })

module.exports = {
  forbidden: [
    regra(
      'G4',
      'api/src/http/ não importa o Prisma nem api/src/repositories/',
      { path: '^api/src/http/' },
      { path: ['^api/src/repositories/', pacote('@prisma/client|\\.prisma')] },
    ),
    regra(
      'G6',
      'api/src/services/ não importa express (nem os tipos de express-serve-static-core), multer nem api/src/http/',
      { path: '^api/src/services/' },
      { path: ['^api/src/http/', pacote('express|express-serve-static-core|multer')] },
    ),
    regra(
      'G7',
      'openai só é importado em api/src/integrations/',
      { pathNot: '^api/src/integrations/' },
      { path: pacote('openai') },
    ),
    regra('G8', 'web/ não importa arquivo de api/', { path: '^web/' }, { path: '^api/' }),
    regra('G9', 'sem import circular', { path: '^(api|web)/src/' }, { circular: true }),
    // Preso a api/src/: fora dele, api/prisma/seed.ts usa o Prisma legitimamente.
    regra(
      'G12',
      'em api/src/, o Prisma só é importado em repositories/',
      { path: '^api/src/', pathNot: '^api/src/repositories/' },
      { path: pacote('@prisma/client|\\.prisma') },
    ),
  ],
  options: {
    // Enxerga o código antes de compilar: sem isto, imports só de tipo somem do grafo.
    tsPreCompilationDeps: true,
    // Dependências instaladas e build gerado não são percorridos (o import deles aparece).
    doNotFollow: { path: '(^|/)node_modules/|^(api|web)/dist/' },
  },
}
