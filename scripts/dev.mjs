// Sobe ("up": banco, migrations, seed, API, worker e front) ou derruba ("down") o Balcão desta cópia.
// Uso: npm run up | npm run down
// Cada cópia (clone ou worktree) tem projeto compose, portas, banco e anexos próprios, anotados
// em .dev/ (ignorado pelo Git). Subir de novo reaproveita o que já está no ar; derrubar preserva
// o volume do banco e os anexos.
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { uptime } from 'node:os'
import { basename, join } from 'node:path'
import { setTimeout as pausa } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const ESPERA_DO_SERVICO = 120_000
const ESPERA_DA_TRAVA = 15 * 60_000
// Abaixo de 32768, onde começa a faixa padrão de portas de origem do Linux.
const PORTA_DA_TRAVA = 27615

function falhar(mensagem) {
  console.error(`\nErro: ${mensagem}`)
  process.exit(1)
}

const comando = process.argv.slice(2).join(' ')
if (comando !== 'up' && comando !== 'down') {
  console.error('Uso: node scripts/dev.mjs up|down')
  process.exit(2)
}

const pastaDoScript = fileURLToPath(new URL('.', import.meta.url))
const raiz = execFileSync('git', ['-C', pastaDoScript, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim()
// O hash do caminho separa duas cópias com o mesmo nome de pasta; o compose só aceita [a-z0-9_-].
const nomeDaPasta = basename(raiz).toLowerCase().replace(/[^a-z0-9_-]/g, '-')
const projeto = `balcao-${nomeDaPasta}-${createHash('sha256').update(raiz).digest('hex').slice(0, 6)}`
const dev = join(raiz, '.dev')
const arquivoDeEstado = join(dev, 'estado.json')
const anexos = join(dev, 'uploads')
const logs = join(dev, 'logs')
const arquivoDeLog = (nome) => join(logs, `${nome}.log`)

// Abre um servidor na porta; devolve o servidor ou o código do erro.
function escutar(port, host) {
  return new Promise((pronto) => {
    const servidor = createServer()
    servidor.once('error', (erro) => pronto({ erro: erro.code }))
    servidor.listen({ port, host }, () => pronto({ servidor }))
  })
}

// Testa os curingas e os endereços locais: no macOS, um não acusa quem ocupa só o outro.
async function livre(porta) {
  for (const host of ['0.0.0.0', '::', '127.0.0.1', '::1']) {
    const { servidor, erro } = await escutar(porta, host)
    if (erro === 'EADDRINUSE') return false
    if (servidor) await new Promise((fechado) => servidor.close(fechado))
  }
  return true
}

// Um "up" ou "down" por vez na máquina: na mesma cópia eles disputariam a instalação, a seed e o
// estado; em cópias diferentes, dois "up" poderiam escolher a mesma porta livre. A trava é uma
// porta local, que o sistema libera sozinho quando o processo termina, mesmo morto à força.
async function travar() {
  const limite = Date.now() + ESPERA_DA_TRAVA
  for (let tentativa = 0; ; tentativa++) {
    const { servidor, erro } = await escutar(PORTA_DA_TRAVA, '127.0.0.1')
    if (servidor) return servidor.unref()
    if (erro !== 'EADDRINUSE' || Date.now() > limite) {
      falhar(`não consegui a trava na porta 127.0.0.1:${PORTA_DA_TRAVA} (${erro}); há outro "npm run up" ou "down" parado?`)
    }
    if (tentativa === 0) console.log(`Aguardando outro "npm run up" ou "down" terminar (porta ${PORTA_DA_TRAVA})...`)
    await pausa(1000)
  }
}

// Um PID anotado só vale na mesma inicialização da máquina: depois de reiniciar, o número pode
// ser de um processo alheio. O Linux identifica a inicialização; sem isso (macOS), vale a hora dela.
const ID_DO_BOOT = '/proc/sys/kernel/random/boot_id'
const boot = existsSync(ID_DO_BOOT)
  ? readFileSync(ID_DO_BOOT, 'utf8').trim()
  : Math.round(Date.now() / 1000 - uptime())
const mesmoBoot = (anotado) => (typeof boot === 'string' ? anotado === boot : Math.abs(anotado - boot) < 5)

// Cada serviço lidera o próprio grupo de processos: o sinal alcança também os filhos dele.
function sinalizar(grupo, sinal) {
  try {
    process.kill(-grupo, sinal)
    return true
  } catch {
    return false
  }
}

const temProc = existsSync('/proc/self/stat')

// Campos de /proc/<pid>/stat a partir do 3º (estado, pai, grupo...). O 2º, nome do processo, pode
// ter espaços: conta a partir do último ")".
function statDe(pid) {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8')
    return stat.slice(stat.lastIndexOf(')') + 2).split(' ')
  } catch {
    return undefined
  }
}

// Hora de início do processo, que denuncia um PID reaproveitado na mesma inicialização. No Linux
// vem de /proc (22º campo); sem ele (macOS), do ps, com fuso e idioma fixos para o texto não variar.
function inicioDe(pid) {
  if (temProc) return statDe(pid)?.[19]
  const env = { ...process.env, LC_ALL: 'C', TZ: 'UTC' }
  const r = spawnSync('ps', ['-o', 'lstart=', '-p', String(pid)], { env, encoding: 'utf8' })
  return r.stdout?.trim() || undefined
}

// Cada serviço iniciado recebe no ambiente uma marca única, que os filhos herdam.
const MARCA = 'BALCAO_SUBIDA'

function temMarca(pid, marca) {
  try {
    return readFileSync(`/proc/${pid}/environ`, 'utf8').split('\0').includes(`${MARCA}=${marca}`)
  } catch {
    return false
  }
}

// Sem o líder, o grupo é desta cópia se todos os membros vivos têm a marca anotada. A leitura é
// por /proc; sem ele (macOS), ou sem marca anotada, fica "incerto".
function situacaoSemLider({ pid, marca }) {
  if (!temProc || !marca) return 'incerto'
  const membros = readdirSync('/proc').filter((nome) => {
    if (!/^\d+$/.test(nome)) return false
    const [estadoDoProcesso, , grupo] = statDe(nome) ?? []
    return grupo === String(pid) && estadoDoProcesso !== 'Z'
  })
  if (membros.length === 0) return 'parado'
  return membros.every((membro) => temMarca(membro, marca)) ? 'orfao' : 'incerto'
}

// Só grupo confirmado pode receber sinal: "nosso" (o líder está vivo e começou na hora anotada) ou
// "orfao" (o líder saiu e o que sobrou tem a marca). "incerto" é o grupo vivo sem confirmação.
function situacao(servico) {
  if (!servico || !mesmoBoot(servico.boot) || !sinalizar(servico.pid, 0)) return 'parado'
  const inicio = inicioDe(servico.pid)
  if (!inicio) return situacaoSemLider(servico)
  if (!servico.inicio) return 'incerto'
  return inicio === servico.inicio ? 'nosso' : 'parado'
}

const vivo = (servico) => situacao(servico) === 'nosso'

const pendencia = (nome, { pid }) =>
  `não sinalizei o grupo de processos ${pid} (${nome}): não dá para confirmar que é desta cópia. ` +
  `Confira com "ps -o pid,args -g ${pid}". Se for, encerre com "kill -TERM -- -${pid}"; ` +
  `se não for, apague "${nome}" de ${arquivoDeEstado}. Depois repita o comando.`

async function encerrar(grupo) {
  for (const sinal of ['SIGTERM', 'SIGKILL']) {
    if (!sinalizar(grupo, 0)) return
    sinalizar(grupo, sinal)
    for (let i = 0; i < 50 && sinalizar(grupo, 0); i++) await pausa(100)
  }
}

// O estado vindo de outro caminho (pasta copiada ou movida) é descartado: os processos dele
// não são desta cópia.
function lerEstado() {
  if (existsSync(arquivoDeEstado)) {
    const salvo = JSON.parse(readFileSync(arquivoDeEstado, 'utf8'))
    if (salvo.raiz === raiz) return salvo
  }
  return { raiz, projeto, portas: {}, processos: {} }
}

function gravar(estado) {
  writeFileSync(`${arquivoDeEstado}.tmp`, JSON.stringify(estado, null, 2))
  renameSync(`${arquivoDeEstado}.tmp`, arquivoDeEstado)
}

function rodar(comando, args, { pasta = '.', env } = {}) {
  console.log(`\n== ${comando} ${args.join(' ')} (em ${pasta})`)
  const cwd = join(raiz, pasta)
  const r = spawnSync(comando, args, { cwd, env: { ...process.env, ...env }, stdio: 'inherit' })
  if (r.error || r.status !== 0) falhar(`"${comando} ${args.join(' ')}" falhou em ${cwd} ${r.error?.message ?? ''}`)
}

// Porta em que o banco desta cópia já está publicado, se estiver no ar.
function portaDoBancoNoAr() {
  const args = ['compose', '-p', projeto, 'port', 'db', '5432']
  const r = spawnSync('docker', args, { cwd: raiz, encoding: 'utf8' })
  return r.status === 0 ? Number(r.stdout.trim().split(':').pop()) : 0
}

// Mantém a porta que a cópia já usa ou a anotada, se livre; senão, a primeira livre a partir da base.
async function escolher(nome, anotada, base, emUso) {
  if (emUso) return emUso
  if (anotada && (await livre(anotada))) return anotada
  let porta = base
  while (!(await livre(porta))) porta++
  if (anotada) console.log(`Aviso: a porta ${anotada} (${nome}) está ocupada por outro processo; usando ${porta}.`)
  return porta
}

// Antes de subir: grupo não confirmado interrompe (iniciar por cima duplicaria o serviço e perderia
// a entrada anotada); sobra de um líder que saiu é encerrada, o que libera a porta.
async function conferir(nome, servico) {
  const atual = situacao(servico)
  if (atual === 'incerto') falhar(pendencia(nome, servico))
  if (atual === 'orfao') {
    console.log(`${nome}: o líder saiu; encerrando o que sobrou (grupo ${servico.pid})`)
    await encerrar(servico.pid)
  }
}

// Sobe o serviço, a menos que o anotado continue vivo com os mesmos argumentos e endereços.
async function garantir(estado, { nome, pasta, args, env }) {
  const configuracao = JSON.stringify([args, env])
  const anterior = estado.processos[nome]
  await conferir(nome, anterior)
  if (vivo(anterior)) {
    if (anterior.configuracao === configuracao) {
      console.log(`${nome}: já no ar (PID ${anterior.pid})`)
      return
    }
    console.log(`${nome}: os endereços mudaram; reiniciando`)
    await encerrar(anterior.pid)
  }
  const log = openSync(arquivoDeLog(nome), 'w')
  const marca = randomUUID()
  const opcoes = { cwd: join(raiz, pasta), env: { ...process.env, ...env, [MARCA]: marca }, detached: true }
  const filho = spawn('npm', args, { ...opcoes, stdio: ['ignore', log, log] })
  filho.unref()
  closeSync(log)
  estado.processos[nome] = { pid: filho.pid, boot, inicio: inicioDe(filho.pid), marca, configuracao }
  gravar(estado)
  console.log(`${nome}: iniciado (PID ${filho.pid})`)
}

async function esperar(estado, nome, pronto) {
  const limite = Date.now() + ESPERA_DO_SERVICO
  while (vivo(estado.processos[nome]) && Date.now() < limite) {
    if (await pronto()) return
    await pausa(500)
  }
  const motivo = vivo(estado.processos[nome]) ? `não ficou pronto em ${ESPERA_DO_SERVICO / 1000} s` : 'encerrou'
  falhar(`o serviço "${nome}" ${motivo}; veja ${arquivoDeLog(nome)}`)
}

async function responde(url) {
  const resposta = await fetch(url, { signal: AbortSignal.timeout(5000) }).catch(() => undefined)
  return resposta?.status === 200
}

// Encerra os grupos desta cópia e remove o container do banco; sem "-v", o volume fica.
async function derrubar() {
  const estado = lerEstado()
  const pendencias = []
  for (const [nome, servico] of Object.entries(estado.processos)) {
    const antes = situacao(servico)
    if (antes === 'incerto') {
      pendencias.push(pendencia(nome, servico))
      continue
    }
    if (antes !== 'parado') {
      await encerrar(servico.pid)
      console.log(`${nome}: encerrado (PID ${servico.pid})`)
    }
    delete estado.processos[nome]
    gravar(estado)
  }
  rodar('docker', ['compose', '-p', projeto, 'down'])
  if (pendencias.length > 0) falhar(pendencias.join('\n'))
  console.log(`\nBalcão desta cópia derrubado. Os dados seguem no volume do projeto compose ${projeto}.`)
}

await travar()
if (comando === 'down') {
  await derrubar()
  process.exit(0)
}
const estado = lerEstado()
mkdirSync(anexos, { recursive: true })
mkdirSync(logs, { recursive: true })

// "npm ci" apaga node_modules, que pode estar em uso: só roda se a instalação não terminou
// (o npm grava .package-lock.json no fim).
for (const pasta of ['.', 'api', 'web']) {
  if (!existsSync(join(raiz, pasta, 'node_modules', '.package-lock.json'))) rodar('npm', ['ci'], { pasta })
}
// O hook de commit (tipos e lint) vale para a cópia depois de qualquer subida.
rodar('git', ['config', 'core.hooksPath', '.githooks'])
rodar('npm', ['run', 'db:generate'], { pasta: 'api' })

const { portas: anotadas, processos } = estado
// Antes das portas: a sobra de um serviço ainda ocuparia a dele.
for (const [nome, servico] of Object.entries(processos)) await conferir(nome, servico)
const portas = {
  banco: await escolher('banco', anotadas.banco, 5432, portaDoBancoNoAr()),
  api: await escolher('API', anotadas.api, 4000, vivo(processos.api) && anotadas.api),
  front: await escolher('front', anotadas.front, 5173, vivo(processos.front) && anotadas.front),
}
// Anotados antes de iniciar qualquer coisa, para que uma subida interrompida deixe rastro.
Object.assign(estado, { projeto, portas })
gravar(estado)

const api = `http://localhost:${portas.api}`
const front = `http://localhost:${portas.front}`
const banco = `postgresql://balcao:balcao@localhost:${portas.banco}/balcao`

// Vai para api/.env (comandos manuais) e para o ambiente dos processos, que prevalece sobre o
// arquivo: uma variável exportada no shell não desvia esta cópia.
const daCopia = {
  DATABASE_URL: banco,
  DATABASE_URL_TEST: `${banco}_test`,
  PORT: String(portas.api),
  WEB_ORIGIN: front,
  UPLOAD_DIR: anexos,
}
let ambiente = readFileSync(join(raiz, 'api', '.env.example'), 'utf8')
for (const [chave, valor] of Object.entries(daCopia)) {
  ambiente = ambiente.replace(new RegExp(`^${chave}=.*$`, 'm'), () => `${chave}="${valor}"`)
}
writeFileSync(join(raiz, 'api', '.env'), ambiente)

rodar('docker', ['compose', '-p', projeto, 'up', '-d', '--wait'], { env: { DB_PORT: String(portas.banco) } })
rodar('npm', ['run', 'db:migrate'], { pasta: 'api', env: daCopia })
rodar('npm', ['run', 'seed'], { pasta: 'api', env: daCopia })

console.log('')
// "start", sem watcher: se a aplicação cair, o grupo dela termina. Um watcher vivo passaria por API
// no ar, e a porta livre poderia ir para outra cópia, cujo health responderia no lugar dela.
await garantir(estado, { nome: 'api', pasta: 'api', args: ['run', 'start'], env: daCopia })
await garantir(estado, { nome: 'worker', pasta: 'api', args: ['run', 'worker'], env: daCopia })
await garantir(estado, {
  nome: 'front',
  pasta: 'web',
  args: ['run', 'dev', '--', '--port', String(portas.front), '--strictPort'],
  env: { VITE_API_URL: api },
})

await esperar(estado, 'api', () => responde(`${api}/api/health`))
await esperar(estado, 'front', () => responde(front))
// O worker não abre porta: a prova de que subiu é a linha que ele escreve ao começar.
await esperar(estado, 'worker', () => readFileSync(arquivoDeLog('worker'), 'utf8').includes('worker de triagem rodando'))

console.log(`
Balcão no ar.
API: ${api}
Front: ${front}
Banco: ${banco} (projeto compose ${projeto})
Anexos: ${anexos}
Logs: ${logs}`)
