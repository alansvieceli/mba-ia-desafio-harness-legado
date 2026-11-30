// Comando único de gates: roda todas as etapas, mesmo que uma falhe, e termina com
// uma linha "G<n> <arquivo>" por violação.
// Uso: npm run gates            (todas)
//      npm run gates G1 G2      (só as regras pedidas)
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { stripVTControlCharacters } from 'node:util'

const raiz = fileURLToPath(new URL('..', import.meta.url))
const caminho = (arquivo, base = raiz) => relative(raiz, resolve(base, arquivo))

// Cada ferramenta roda pelo próprio script de entrada, com o mesmo Node deste processo.
function node(args, cwd = raiz) {
  const r = spawnSync(process.execPath, args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  if (r.error) throw r.error
  return { status: r.status, stdout: r.stdout, saida: r.stdout + r.stderr }
}

function tipos(pacote) {
  const cwd = join(raiz, pacote)
  const { status, saida } = node(['node_modules/typescript/bin/tsc', '--noEmit', '--pretty', 'false', '-p', '.'], cwd)
  const erros = saida.matchAll(/^(.+?)\(\d+,\d+\): error TS\d+/gm)
  return { status, saida, arquivos: [...erros].map((m) => caminho(m[1], cwd)) }
}

function lint() {
  const args = ['node_modules/eslint/bin/eslint.js', 'api', 'web', '--max-warnings', '0', '--format', 'json']
  const { status, stdout, saida } = node(args)
  // 0 = limpo, 1 = problemas de lint; outro código é falha do próprio ESLint.
  if (status !== 0 && status !== 1) return { status, saida, arquivos: [] }
  const comProblema = JSON.parse(stdout).filter((r) => r.errorCount + r.warningCount > 0)
  return {
    status,
    saida: comProblema
      .flatMap((r) => r.messages.map((m) => `${caminho(r.filePath)}:${m.line}:${m.column} ${m.message} (${m.ruleId})`))
      .join('\n'),
    arquivos: comProblema.map((r) => caminho(r.filePath)),
  }
}

function testes() {
  const pasta = mkdtempSync(join(tmpdir(), 'gates-'))
  try {
    const relatorio = join(pasta, 'vitest.json')
    // O relatório "default" explica a falha para quem lê; o "json" dá os arquivos.
    const reporters = ['--reporter=default', '--reporter=json', `--outputFile.json=${relatorio}`]
    const api = join(raiz, 'api')
    const { status, saida } = node(['node_modules/vitest/vitest.mjs', 'run', ...reporters], api)
    if (!existsSync(relatorio)) return { status: status || 1, saida, arquivos: [] }
    const { testResults } = JSON.parse(readFileSync(relatorio, 'utf8'))
    const falhas = testResults.filter((r) => r.status === 'failed').map((r) => caminho(r.name))
    // Erro não tratado (rejeição solta, exceção num timer) não reprova arquivo no relatório
    // "json": o arquivo de origem só aparece no texto do relatório "default".
    const origens = stripVTControlCharacters(saida).matchAll(/This error originated in "(.+?)" test file/g)
    return { status, saida, arquivos: [...falhas, ...[...origens].map((m) => caminho(m[1], api))] }
  } finally {
    rmSync(pasta, { recursive: true, force: true })
  }
}

// G5 é uma varredura de texto (vale também para comentários): acesso direto ou por
// colchetes (inclusive entre parênteses ou com cast), desestruturação, apelido e, na API,
// imports do módulo "process" que entregam o ambiente ou o próprio objeto com outro nome.
const LEITURAS_DE_AMBIENTE = {
  'api/src': [
    /\bprocess(?:['"`]\s*\])?(?:(?:\s+(?:as|satisfies)\s[^()]*?)?\s*\))*\s*!?\s*(?:(?:\?\.|\.)\s*env\b|(?:\?\.\s*)?\[\s*['"`]env['"`]\s*\])/g,
    /(?<![=!<>])=\s*(?:(?:globalThis|global)\s*(?:(?:\?\.|\.)\s*process\b|(?:\?\.\s*)?\[\s*['"`]process['"`]\s*\])|process\b)(?!\s*!?\s*(?:\?\.|\.|\[|\())/g,
    /\bprocess\b[^;=]*\}\s*=\s*(?:globalThis|global)\b/g,
    /\b(?:import|export)\b[^;'"]*\benv\b[^;'"]*\bfrom\s*['"](?:node:)?process['"]/g,
    /\bimport\s+(?:\*\s*as\s+)?(?!process\b)\w+\s+from\s*['"](?:node:)?process['"]/g,
    /\bimport\s+(?!process\b|type\b)\w+\s*,[^;'"]*from\s*['"](?:node:)?process['"]/g,
    /\bdefault\s+as\s+(?!process\b)\w+[^;'"]*from\s*['"](?:node:)?process['"]/g,
    /\b(?:import|require)\s*\(\s*['"`](?:node:)?process['"`]\s*\)/g,
  ],
  'web/src': [
    /\bimport\s*\.\s*meta(?:(?:\s+(?:as|satisfies)\s[^()]*?)?\s*\))*\s*!?\s*(?:(?:\?\.|\.)\s*env\b|(?:\?\.\s*)?\[\s*['"`]env['"`]\s*\])/g,
    /(?<![=!<>])=\s*import\s*\.\s*meta\b(?!\s*!?\s*(?:\?\.|\.|\[))/g,
  ],
}

// G11, também textual: host local seguido de número de porta, ou o diretório /tmp, valem
// para uma única cópia do projeto.
const ENDERECOS_FIXOS = [
  /(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\]):\d{2,5}|(?<![\w.-])(?:\/var)?\/tmp(?![\w.-])/g,
]

function linhaDe(texto, indice) {
  return texto.slice(0, indice).split('\n').length
}

// Procura os padrões de cada pasta nos arquivos de código dela, menos os isentos.
function varredura(padroesPorPasta, motivo, isento = () => false) {
  const achados = Object.entries(padroesPorPasta).flatMap(([pasta, padroes]) =>
    readdirSync(join(raiz, pasta), { recursive: true, withFileTypes: true })
      // Uma pasta pode ter nome com extensão de código: só arquivos são lidos.
      .filter((e) => e.isFile() && /\.[cm]?[jt]sx?$/.test(e.name))
      .map((e) => caminho(join(e.parentPath, e.name)))
      .filter((arquivo) => !isento(relative(pasta, arquivo)))
      .flatMap((arquivo) => {
        const texto = readFileSync(join(raiz, arquivo), 'utf8')
        return padroes
          .flatMap((padrao) => [...texto.matchAll(padrao)])
          .map((m) => ({ arquivo, linha: linhaDe(texto, m.index) }))
      }),
  )
  return {
    status: achados.length > 0 ? 1 : 0,
    saida: achados.map((a) => `${a.arquivo}:${a.linha} ${motivo}`).join('\n'),
    arquivos: achados.map((a) => a.arquivo),
  }
}

// A única exceção da G5 é a pasta que define a regra: config/ na raiz de cada src.
const ambiente = () =>
  varredura(LEITURAS_DE_AMBIENTE, 'leitura de ambiente fora de config/', (nome) => nome.startsWith('config/'))

// A G11 não tem exceção.
const enderecos = () =>
  varredura({ 'api/src': ENDERECOS_FIXOS, 'web/src': ENDERECOS_FIXOS }, 'endereço ou caminho fixo')

// Arquivo, export (inclusive de tipo) e dependência sem uso; as entradas de cada pacote
// estão no knip.json dele. Para export e dependência, a linha traz também o nome.
function semUso(pacote) {
  const tipos = ['files', 'exports', 'types', 'dependencies', 'devDependencies']
  // --no-gitignore: o "dist" do .gitignore esconderia também uma pasta dist dentro de src;
  // o build na raiz do pacote sai pelo "project" do knip.json.
  const args = ['node_modules/knip/bin/knip.js', '--directory', pacote, '--reporter', 'json', '--no-gitignore']
  // O knip junta a "dependencies" os peers opcionais referenciados, que não são sem uso.
  const filtro = ['--include', tipos.join(','), '--exclude', 'optionalPeerDependencies']
  const { status, stdout, saida } = node([...args, ...filtro])
  // 0 = limpo, 1 = achados; outro código é falha do próprio knip.
  if (status !== 0 && status !== 1) return { status, saida, arquivos: [] }
  const arquivos = JSON.parse(stdout).issues.flatMap((item) => {
    const arquivo = caminho(item.file, join(raiz, pacote))
    return tipos.flatMap((tipo) =>
      (item[tipo] ?? []).map((achado) => (tipo === 'files' ? arquivo : `${arquivo} ${achado.name}`)),
    )
  })
  return { status, saida: arquivos.join('\n'), arquivos }
}

// Um único cruzamento do grafo de imports atende todas as regras de .dependency-cruiser.cjs.
let cruzamento
function grafo(regra) {
  const args = ['node_modules/dependency-cruiser/bin/dependency-cruiser.mjs', 'api', 'web']
  cruzamento ??= node([...args, '--config', '.dependency-cruiser.cjs', '--output-type', 'json'])
  const { status, stdout, saida } = cruzamento
  if (status !== 0) return { status, saida, arquivos: [] }
  const violacoes = JSON.parse(stdout).summary.violations.filter((v) => v.rule.name === regra)
  // Num ciclo, cada ciclo vem uma vez só: todos os arquivos dele entram na lista.
  const cadeias = violacoes.map((v) => [v.from, ...(v.cycle?.map((c) => c.name) ?? [v.to])])
  return {
    status,
    saida: cadeias.map((c) => c.join(' -> ')).join('\n'),
    arquivos: violacoes.flatMap((v) => [v.from, ...(v.cycle?.map((c) => c.name) ?? [])]),
  }
}

// Primeiro argumento de import.meta.glob: um literal ou uma lista deles.
const CHAMADAS_GLOB =
  /\bimport\s*\.\s*meta\s*\.\s*glob\s*(?:<[^()]*>)?\s*\(\s*(\[(?:'[^']*'|"[^"]*"|`[^`]*`|[^\]'"`])*\]|'[^']*'|"[^"]*"|`[^`]*`)/g

// O Vite também importa por import.meta.glob, que o grafo não vê: em cada arquivo de web/,
// os literais são resolvidos a partir da pasta dele (ou de web/, se começam com "/").
function front() {
  const imports = grafo('G8')
  if (imports.status !== 0) return imports
  const globs = JSON.parse(cruzamento.stdout)
    .modules.map((m) => m.source)
    .filter((arquivo) => /^web\/(?!node_modules\/|dist\/).*\.[cm]?[jt]sx?$/.test(arquivo))
    .flatMap((arquivo) => {
      const texto = readFileSync(join(raiz, arquivo), 'utf8')
      return [...texto.matchAll(CHAMADAS_GLOB)].flatMap((chamada) =>
        [...chamada[1].matchAll(/(['"`])(.*?)\1/g)]
          .map((m) => m[2])
          .filter((literal) => !literal.startsWith('!')) // "!" exclui arquivos, não importa
          .map((literal) =>
            literal.startsWith('/')
              ? caminho(`.${literal}`, join(raiz, 'web'))
              : caminho(literal, join(raiz, dirname(arquivo))),
          )
          .filter((alvo) => alvo.startsWith('api/'))
          .map((alvo) => ({ arquivo, linha: linhaDe(texto, chamada.index), alvo })),
      )
    })
  const linhas = globs.map((g) => `${g.arquivo}:${g.linha} import.meta.glob alcança ${g.alvo}`)
  return {
    status: imports.status,
    saida: [imports.saida, ...linhas].join('\n'),
    arquivos: [...imports.arquivos, ...globs.map((g) => g.arquivo)],
  }
}

const etapas = [
  { id: 'G1', nome: 'G1 tipos (api)', rodar: () => tipos('api') },
  { id: 'G1', nome: 'G1 tipos (web)', rodar: () => tipos('web') },
  { id: 'G2', nome: 'G2 lint', rodar: lint },
  { id: 'G3', nome: 'G3 testes unitários', rodar: testes },
  { id: 'G4', nome: 'G4 HTTP sem acesso ao banco', rodar: () => grafo('G4') },
  { id: 'G5', nome: 'G5 ambiente só em config/', rodar: ambiente },
  { id: 'G6', nome: 'G6 serviços sem HTTP', rodar: () => grafo('G6') },
  { id: 'G7', nome: 'G7 openai só nas integrações', rodar: () => grafo('G7') },
  { id: 'G8', nome: 'G8 front sem imports da API', rodar: front },
  { id: 'G9', nome: 'G9 sem import circular', rodar: () => grafo('G9') },
  { id: 'G10', nome: 'G10 sem código morto (api)', rodar: () => semUso('api') },
  { id: 'G10', nome: 'G10 sem código morto (web)', rodar: () => semUso('web') },
  { id: 'G11', nome: 'G11 sem endereço fixo', rodar: enderecos },
  { id: 'G12', nome: 'G12 Prisma só nos repositórios', rodar: () => grafo('G12') },
]

const pedidas = process.argv.slice(2)
const desconhecidas = pedidas.filter((id) => !etapas.some((e) => e.id === id))
if (desconhecidas.length > 0) {
  console.error(`Regra desconhecida: ${desconhecidas.join(', ')}`)
  process.exit(2)
}

const violacoes = []
for (const etapa of etapas.filter((e) => pedidas.length === 0 || pedidas.includes(e.id))) {
  console.log(`== ${etapa.nome}`)
  try {
    const { status, saida, arquivos } = etapa.rodar()
    if (saida.trim()) console.log(saida.trim())
    if (status !== 0 && arquivos.length === 0) {
      throw new Error(`Saída com código ${status} sem nenhum arquivo identificado.`)
    }
    violacoes.push(...arquivos.map((arquivo) => `${etapa.id} ${arquivo}`))
  } catch (erro) {
    console.log(erro.message)
    violacoes.push(`GATES ${etapa.nome} falhou ao executar`)
  }
}

const lista = [...new Set(violacoes)].sort()
console.log(lista.length > 0 ? `\nViolações:\n${lista.join('\n')}` : '\nGates OK')
process.exitCode = lista.length > 0 ? 1 : 0
