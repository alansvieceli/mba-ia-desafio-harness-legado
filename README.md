# Balcão

Central de chamados. Clientes abrem chamados, uma IA faz a triagem (categoria e prioridade) em segundo plano, atendentes assumem, respondem e resolvem, e o admin acompanha as estatísticas.

- `api/`: API em Express + Prisma e o worker de triagem.
- `web/`: front em React + Vite.
- `blackbox/`: testes caixa-preta da API.
- `kit-gates/`: kit (Bash e Node) que planta violações e confere se os gates as acusam.

## Como rodar

Pré-requisitos (Git, Docker, Node): Linux ou macOS (no Windows, use o WSL), Git, Docker com Compose v2 e Node.js 22.13 ou superior na linha 22, ou 24 e superiores (o mesmo `engines` do `package.json` da raiz).

Na raiz do clone ou da worktree:

```bash
npm run up     # instala o que falta (npm ci), migra, roda a seed e sobe banco, API, worker e front em segundo plano
npm run down   # encerra API, worker e front desta cópia e remove o container do banco; dados e anexos ficam
npm run gates  # roda todas as verificações (veja a seção Gates)
```

O `up` imprime, para a cópia em que foi rodado:

- **API**: endereço da API.
- **Front**: endereço do front.
- **Banco**: porta do Postgres e o projeto compose da cópia.
- **Anexos**: pasta dos anexos enviados.
- **Logs**: pasta dos logs de cada serviço.

Ele pode ser repetido: serviço vivo continua de pé, o que faltar sobe, e porta tomada por outro processo é trocada com aviso. O `up` também ativa o hook de commit (`.githooks/pre-commit`, que roda G1 e G2). Duas cópias (por exemplo, duas worktrees) sobem lado a lado, cada uma com seu banco, suas portas e seus anexos. Um `up` ou `down` por vez na máquina: o segundo espera o primeiro terminar.

O `api/.env` é regravado a cada `up` a partir de `api/.env.example`. A IA roda em modo fake (`AI_MODE=fake`), sem chave; para usar a OpenAI, altere `AI_MODE=openai` e preencha `OPENAI_API_KEY` no `api/.env` (que o próximo `up` regrava, então não guarde a chave só nele).

Testes: unitários com `npm test` em `api/` (sem banco); caixa-preta com a cópia no ar, `cd blackbox && npm ci && API_URL=<endereço da API impresso pelo up> npm test`.

Para encerrar os serviços use `npm run down`, não `kill` no PID nem na porta: o sinal só no líder do grupo pode deixar filhos vivos, e a porta pode ser de outro projeto. Não derrube o Compose com a opção que remove volumes: ela apaga o banco.

## Contas da seed

| Papel | E-mail | Senha |
|---|---|---|
| admin | `admin@balcao.dev` | `Admin@123` |
| atendente | `agente@balcao.dev` | `Agente@123` |
| cliente | `cliente@balcao.dev` | `Cliente@123` |

A seed cria só a conta (por e-mail) e o chamado (por título do cliente) que ainda não existem.

## Gates

`npm run gates` (na raiz, depois de `npm ci` na raiz, em `api/` e em `web/`) roda todas as regras sem parar na primeira falha. Se tudo passa, termina com `Gates OK` e rc 0. Se não, imprime `Violações:` e uma linha por violação, com o ID da regra e o arquivo (`G4 api/src/http/routes/stats.ts`; para dependência sem uso, a linha traz também o nome da dependência), e sai com rc 1. `node scripts/gates.mjs G1 G2` roda só as regras pedidas.

| Regra | Invariante | Ferramenta |
|---|---|---|
| G1 | Sem erro de tipo em `api/` e em `web/` | `tsc --noEmit` de cada pacote |
| G2 | Lint sem erro nem aviso, acusando variável ou import sem uso e `any` explícito | ESLint (`eslint.config.mjs`, `--max-warnings 0`) |
| G3 | Testes unitários da API passam | Vitest (`vitest run` em `api/`) |
| G4 | `api/src/http/` não importa `@prisma/client` nem `api/src/repositories/` | dependency-cruiser (`.dependency-cruiser.cjs`) |
| G5 | Em `api/src/`, `process.env` só em `api/src/config/`; em `web/src/`, `import.meta.env` só em `web/src/config/` | varredura de texto em `scripts/gates.mjs` |
| G6 | `api/src/services/` não importa `express`, `multer` nem `api/src/http/`, nem só o tipo | dependency-cruiser |
| G7 | O pacote `openai` só é importado em `api/src/integrations/` | dependency-cruiser |
| G8 | Nada em `web/` importa arquivo de `api/`, nem só o tipo | dependency-cruiser |
| G9 | Sem import circular em `api/src/` nem em `web/src/` | dependency-cruiser |
| G10 | Sem arquivo, export (inclusive de tipo) nem dependência sem uso em `api/` e em `web/` | knip (`api/knip.json`, `web/knip.json`) |
| G11 | Sem endereço fixo no código de `api/src/` e `web/src/` (regra própria) | varredura de texto em `scripts/gates.mjs` |
| G12 | Em `api/src/`, `@prisma/client` só em `api/src/repositories/` (regra própria) | dependency-cruiser |

O dependency-cruiser roda com `tsPreCompilationDeps`, então `import type` conta no grafo.

### Kit

`bash kit-gates/verificar.sh . "npm run gates"` planta violações de G1 a G10, uma por vez, e confere se a linha esperada aparece. Exige `git status` limpo.

### Regras próprias (G11 e G12)

**G11, sem endereço fixo.** Ao cobrir a subida em mais de uma cópia, apareceram endereços escritos no código: a URL da API no front, a origem do CORS na API e o diretório de anexos em `/tmp`. Duas cópias na mesma máquina colidiam nessas portas e nesse diretório. A regra barra, em `api/src/` e `web/src/`, `localhost`, `127.0.0.1`, `0.0.0.0` ou `[::1]` seguidos de porta, e o diretório `/tmp`; o endereço passa a vir da configuração.

**G12, Prisma só nos repositórios.** O worker de triagem criava o próprio cliente Prisma, lendo o ambiente por conta própria, fora da camada de dados. A G4 só olha `api/src/http/`; a G12 estende a ideia a todo `api/src/`. `api/prisma/seed.ts` fica de fora, porque usa o Prisma legitimamente.

Exemplo de violação de cada uma, em arquivo novo e versionado fora de `api/src/` e `web/src/`. Aplicar, rodar os gates (rc 1, com a linha da regra) e desfazer:

```bash
git apply scripts/exemplos/G11-endereco-fixo.patch
npm run gates          # rc 1, linha: G11 api/src/services/endereco-relatorio.ts
git apply -R scripts/exemplos/G11-endereco-fixo.patch

git apply scripts/exemplos/G12-prisma-fora-dos-repositorios.patch
npm run gates          # rc 1, linha: G12 api/src/jobs/limpeza.ts
git apply -R scripts/exemplos/G12-prisma-fora-dos-repositorios.patch
```

### Limitações conhecidas

- G1 e G2 cobrem arquivos TS, TSX, MTS e CTS de `api/` e `web/`. JS não é lintado (não há JS nesses pacotes, e lintar exigiria declarar `globals` por ambiente).
- G4 a G9 não enxergam `require` indireto (`module.require`, `createRequire`).
- G8 não enxerga `new URL('../api/...', import.meta.url)` nem `@import` de CSS.
- G5 não enxerga `g(process)`, `Reflect.get(import.meta, 'env')` nem um cast cujo tipo tem parênteses.
- G10 não acusa export sem uso em arquivo de entrada, arquivo `.d.ts` sem uso, nem `optionalDependencies` ou `peerDependencies` sem uso.

## Decisões

### Isolamento das cópias

Cada cópia tem o próprio Postgres, num projeto compose derivado do nome e do caminho da pasta, então o `down` de uma não toca a outra. Na primeira subida o `scripts/dev.mjs` escolhe portas livres (API a partir de 4000, front a partir de 5173, banco a partir de 5432) e as grava em `.dev/estado.json`, que as próximas subidas reaproveitam. A pasta `.dev/` (ignorada pelo Git) guarda também os logs, os anexos e os PIDs dos grupos de processos; o `down` sinaliza o grupo anotado, e não o processo achado pela porta. O `api/.env` é gerado com os valores da cópia, e o front e a API recebem o endereço um do outro (`VITE_API_URL` e `WEB_ORIGIN` para o CORS), de modo que o front de uma cópia fala com a API da mesma cópia.

### Correção das violações que já existiam

- Composição: um módulo em `api/src/composition.ts` cria repositórios e serviços e entrega ao `createApp`; as rotas viram fábricas que recebem os serviços, e `api/src/http/` deixou de importar repositório e Prisma (G4).
- Erro de domínio: `AppError` em `api/src/domain/` substitui o erro HTTP nos serviços, que também deixaram de receber `Request` (G6); status e corpo das respostas não mudaram.
- Configuração: `api/src/config/` virou o único leitor de `process.env` e `web/src/config/` o único de `import.meta.env` (G5).
- Integração de IA: o pacote `openai` ficou em `api/src/integrations/` (G7).
- Ciclo de imports quebrado (G9) e tipos do front que vinham de `api/` passaram a ser declarados no próprio `web/` (G8).
- Código sem uso removido (G10) e `any` trocado por tipos (G2).
- O worker passou a usar um repositório em vez de criar o próprio cliente Prisma (G12).

O comportamento não mudou: a suíte caixa-preta serviu de referência.

### Documentação para agentes

O `CLAUDE.md` agora só aponta para o `AGENTS.md`. O `AGENTS.md` é um índice curto (no máximo 60 linhas): como subir, derrubar e rodar os gates, as contas da seed, as regras de camada e onde está o detalhe. As instruções do README antigo que o contradiziam foram removidas: a instalação sem lockfile, matar processo pela porta e apagar o volume do banco.

## Incidentes

O registro do que deu errado durante o trabalho, com a mudança feita no harness e o commit de cada caso, está em [docs/incidentes.md](docs/incidentes.md).
