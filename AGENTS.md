# Balcão: instruções para agentes

Central de chamados: API (Express + Prisma + Postgres), worker de triagem e front (React + Vite).

## Estrutura
- `api/src/main.ts`: entrada da API. `api/src/jobs/triage-worker.ts`: entrada do worker (processo separado).
- `api/src/http/` (app, rotas, middlewares, erros), `api/src/services/` (regras de negócio), `api/src/repositories/` (banco).
- `api/src/integrations/` (cliente de IA), `api/src/config/` (configuração), `api/src/domain/` (tipos), `api/src/utils/`.
- `api/prisma/` (schema, migrations, seed). Testes unitários ao lado do código; os de integração em `api/test/integration/`.
- `web/src/` (front, entrada em `web/src/main.tsx`). `blackbox/`: testes da API por fora. `kit-gates/`: kit que testa gates.

## Regras de camada
O código atual viola essas regras (ex.: rotas importam repositórios): não copie o padrão. Confira com `npm run gates` na raiz, após `npm ci` na raiz, em `api/` e em `web/` (hoje falha).
- G4: `api/src/http/` não importa `@prisma/client` nem `api/src/repositories/`.
- G5: `process.env` só em `api/src/config/`; `import.meta.env` só em `web/src/config/`.
- G6: `api/src/services/` não importa `express`, `multer` nem `api/src/http/`, nem só o tipo.
- G7: o pacote `openai` só é importado em `api/src/integrations/`.
- G8: nada em `web/` importa arquivo de `api/`, nem só o tipo.

## Como subir
Requer Node 22+ e Docker com Compose. API, worker e front rodam cada um em um terminal, a partir da raiz.

```bash
docker compose up -d --wait   # Postgres na 5432 (DB_PORT troca a porta); retorna com o banco aceitando conexões
cd api && npm ci
cp .env.example .env      # só na primeira vez; um .env antigo precisa ganhar WEB_ORIGIN
npx prisma migrate deploy
npm run seed              # pode repetir: cria só conta (por e-mail) e chamado (por título do cliente) que faltam
npm run dev               # API na porta 4000
# outro terminal, na raiz: worker
cd api && npm run worker
# outro terminal, na raiz: front em http://localhost:5173
cd web && npm ci && VITE_API_URL=http://localhost:4000 npm run dev   # a variável é obrigatória
```

Ainda não há isolamento por cópia: os padrões são 5432, 4000, 5173 e anexos em `/tmp/balcao/uploads`.
Com a 4000 ocupada, troque `PORT` em `api/.env` e informe `VITE_API_URL` ao front (e `API_URL` ao caixa-preta).
Com a 5173 ocupada, acrescente `-- --port <porta livre>` ao `npm run dev` do front e use essa porta em `WEB_ORIGIN` (`api/.env`).

## Testes
- Unitários (sem banco): `npm test` em `api/`, depois do `npm ci`.
- Caixa-preta, com seed, API e worker no ar, a partir da raiz: `cd blackbox && npm ci && API_URL=http://localhost:4000 npm test`.
- A IA roda em modo fake por padrão (`AI_MODE=fake`), sem chave.

## Proibições
- Não use `kill -9` em processo escolhido pela porta: pode ser de outro projeto. Encerre só o que você iniciou, pelo PID.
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
