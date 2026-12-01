# Balcão: instruções para agentes

Central de chamados: API (Express + Prisma + Postgres), worker de triagem e front (React + Vite).

## Estrutura
- `api/src/main.ts`: entrada da API. `api/src/jobs/triage-worker.ts`: entrada do worker (processo separado).
- `api/src/composition.ts`: cria os serviços da API com os repositórios; `main.ts` entrega os serviços a `createApp`.
- `api/src/http/` (app, rotas, middlewares, erros), `api/src/services/` (regras de negócio), `api/src/repositories/` (banco).
- `api/src/integrations/` (cliente de IA), `api/src/config/` (configuração), `api/src/domain/` (tipos e erro de domínio), `api/src/utils/`.
- `api/prisma/` (schema, migrations, seed). Testes unitários ao lado do código; os de integração em `api/test/integration/`.
- `web/src/` (front, entrada em `web/src/main.tsx`). `blackbox/`: testes da API por fora. `kit-gates/`: kit que testa gates.

## Regras de camada
O código atual viola essas regras (ex.: uma rota importa `openai` e lê `process.env`): não copie o padrão. Confira com `npm run gates` na raiz, após `npm ci` na raiz, em `api/` e em `web/` (hoje falha).
- G4: `api/src/http/` não importa `@prisma/client` nem `api/src/repositories/`.
- G5: `process.env` só em `api/src/config/`; `import.meta.env` só em `web/src/config/`.
- G6: `api/src/services/` não importa `express`, `multer` nem `api/src/http/`, nem só o tipo.
- G7: o pacote `openai` só é importado em `api/src/integrations/`.
- G8: nada em `web/` importa arquivo de `api/`, nem só o tipo.

## Como subir e derrubar
Requer Node `^22.13.0 || >=24`, Git e Docker com Compose. Na raiz do clone ou da worktree:

```bash
npm run up     # instala o que falta, migra, roda a seed e deixa banco, API, worker e front em segundo plano
npm run down   # encerra API, worker e front desta cópia e remove o container do banco (dados e anexos ficam)
```

Ele informa API, Front, Banco (com o projeto compose), Anexos e Logs; portas e anexos são de cada cópia.
Pode repetir: processo vivo continua (reinicia se o endereço mudar); porta tomada por outro é trocada com aviso.
Um `up` ou `down` por vez na máquina: o segundo espera o primeiro terminar.
`api/.env` é regravado a cada `up` a partir de `api/.env.example`: não guarde nada só nele.
A seed cria só conta (por e-mail) e chamado (por título do cliente) que faltam.

Encerre serviço da cópia com `npm run down`, não com `kill` no PID: o sinal só no líder pode deixar filhos vivos.
`up` e `down` sinalizam grupo confirmado por `.dev/estado.json`: líder vivo com a hora de início anotada ou, com o
líder morto (só no Linux), todos os membros com a marca anotada (o `up` reinicia o serviço). Na dúvida, falham e instruem.
API e worker não recarregam sozinhos: depois de editar o código de um deles, rode `npm run down` e `npm run up`.

## Testes
- Unitários (sem banco): `npm test` em `api/`, depois do `npm run up` ou de `npm ci`.
- Caixa-preta, com a cópia no ar, na raiz: `cd blackbox && npm ci && API_URL=<API informada pelo up> npm test`.
- A IA roda em modo fake por padrão (`AI_MODE=fake`), sem chave.

## Proibições
- Não use `kill -9` em processo escolhido pela porta: pode ser de outro projeto. Encerre só o que você iniciou: serviço da cópia com `npm run down`; processo avulso, pelo PID.
- Não use `docker compose down -v`: apaga o banco.
- Não use `any` nem comentário de supressão para calar o TypeScript ou o lint.
- Não use `npm install` para instalar o que já está no lockfile: use `npm ci`.

## Contas da seed
| Papel | E-mail | Senha |
|---|---|---|
| admin | `admin@balcao.dev` | `Admin@123` |
| atendente | `agente@balcao.dev` | `Agente@123` |
| cliente | `cliente@balcao.dev` | `Cliente@123` |

## Onde está o detalhe
- `ENUNCIADO.md`: objetivo, invariantes G1 a G10 e o que não pode mudar.
- `README.md`: ainda é o antigo; onde ele mandar `npm install`, `kill -9` ou `down -v`, vale este arquivo.
