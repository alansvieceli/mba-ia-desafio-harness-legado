// Sobe o Balcão desta cópia do projeto: banco, migrations, seed, API, worker e front.
// Uso: npm run up
// Cada cópia (clone ou worktree) tem projeto compose, portas, banco e anexos próprios, anotados
// em .dev/ (ignorado pelo Git). Rodar de novo reaproveita o que já está no ar.
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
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

if (process.argv.slice(2).join(' ') !== 'up') {
  console.error('Uso: node scripts/dev.mjs up')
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

// Um "up" por vez na máquina: dois na mesma cópia disputariam a instalação e a seed, e dois em
// cópias diferentes poderiam escolher a mesma porta livre. A trava é uma porta local, que o
// sistema libera sozinho quando o processo termina, mesmo morto à força.
async function travar() {
  const limite = Date.now() + ESPERA_DA_TRAVA
  for (let tentativa = 0; ; tentativa++) {
    const { servidor, erro } = await escutar(PORTA_DA_TRAVA, '127.0.0.1')
    if (servidor) return servidor.unref()
    if (erro !== 'EADDRINUSE' || Date.now() > limite) {
      falhar(`não consegui a trava na porta 127.0.0.1:${PORTA_DA_TRAVA} (${erro}); há outro "npm run up" parado?`)
    }
    if (tentativa === 0) console.log(`Aguardando outro "npm run up" terminar (porta ${PORTA_DA_TRAVA})...`)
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

// ponytail: dentro da mesma inicialização, um grupo novo que reuse o número passa por vivo;
// se isso aparecer, comparar também a hora de início do processo.
const vivo = (servico) => Boolean(servico) && mesmoBoot(servico.boot) && sinalizar(servico.pid, 0)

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

// Sobe o serviço, a menos que o anotado continue vivo com os mesmos argumentos e endereços.
async function garantir(estado, { nome, pasta, args, env }) {
  const configuracao = JSON.stringify([args, env])
  const anterior = estado.processos[nome]
  if (vivo(anterior)) {
    if (anterior.configuracao === configuracao) {
      console.log(`${nome}: já no ar (PID ${anterior.pid})`)
      return
    }
    console.log(`${nome}: os endereços mudaram; reiniciando`)
    await encerrar(anterior.pid)
  }
  const log = openSync(arquivoDeLog(nome), 'w')
  const opcoes = { cwd: join(raiz, pasta), env: { ...process.env, ...env }, detached: true }
  const filho = spawn('npm', args, { ...opcoes, stdio: ['ignore', log, log] })
  filho.unref()
  closeSync(log)
  estado.processos[nome] = { pid: filho.pid, boot, configuracao }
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

await travar()
mkdirSync(anexos, { recursive: true })
mkdirSync(logs, { recursive: true })
const estado = lerEstado()

// "npm ci" apaga node_modules, que pode estar em uso: só roda se a instalação não terminou
// (o npm grava .package-lock.json no fim).
for (const pasta of ['.', 'api', 'web']) {
  if (!existsSync(join(raiz, pasta, 'node_modules', '.package-lock.json'))) rodar('npm', ['ci'], { pasta })
}
rodar('npm', ['run', 'db:generate'], { pasta: 'api' })

const { portas: anotadas, processos } = estado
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
