# Balcão: instruções para agentes

Central de chamados: API (Express + Prisma + Postgres), worker de triagem e front (React + Vite).
Placeholders: `<api>` = endereço da API impresso pelo `up`; `<arquivo>` = nome de um patch de `scripts/exemplos/`; `<porta>` = qualquer número de porta.

## Estrutura
- `api/src/main.ts`: entrada da API. `api/src/jobs/triage-worker.ts`: entrada do worker (processo separado).
- `api/src/composition.ts`: cria os serviços (com os repositórios) e o cliente de IA para o `createApp` de `api/src/main.ts`.
- `api/src/http/` (app, rotas, middlewares, erros), `api/src/services/` (regras de negócio), `api/src/repositories/` (banco).
- `api/src/integrations/` (cliente de IA), `api/src/config/` (configuração), `api/src/domain/` (tipos e erro de domínio).
- `api/prisma/` (schema, migrations, seed). Testes unitários ao lado do código; os de integração em `api/test/integration/`.
- `web/src/` (front, entrada em `web/src/main.tsx`). `blackbox/`: testes da API por fora. `kit-gates/`: kit que testa gates.

## Gates
Requer Node `^22.13.0 || >=24`, Git e Docker com Compose. Rode `npm ci` na raiz, em `api/` e em `web/`.
- `npm run gates` (raiz): roda todas as regras, mesmo que uma falhe. Termina com `Gates OK` (rc 0) ou com `Violações:` e uma linha por violação, com a regra (G1 a G12) e o arquivo (rc 1).
- `node scripts/gates.mjs G1 G2`: só as regras pedidas (o hook de commit roda estas duas). Código em `scripts/gates.mjs`.
- `bash kit-gates/verificar.sh . "npm run gates"`: planta violações de G1 a G10 e confere. Exige `git status` limpo.
- Ferramentas: `eslint.config.mjs` (G2), `.dependency-cruiser.cjs` (G4, G6 a G9, G12), `api/knip.json` e `web/knip.json` (G10); G5 e G11 são varreduras de texto em `scripts/gates.mjs`.
- G1 tipos. G2 lint sem aviso. G3 testes unitários. G10 sem arquivo, export nem dependência sem uso.
- G4: `api/src/http/` não importa `@prisma/client` nem `api/src/repositories/`. G12: em `api/src/`, `@prisma/client` só em `api/src/repositories/`.
- G5: em `api/src/`, `process.env` só em `api/src/config/`; em `web/src/`, `import.meta.env` só em `web/src/config/`.
- G6: `api/src/services/` não importa `express`, `multer` nem `api/src/http/`, nem só o tipo.
- G7: o pacote `openai` só é importado em `api/src/integrations/`.
- G8: nada em `web/` importa arquivo de `api/`, nem só o tipo.
- G9: sem import circular em `api/src/` nem em `web/src/`.
- G11: sem `localhost:<porta>`, `127.0.0.1:<porta>` nem `/tmp` no código; o endereço vem da configuração.
- Exemplos que violam G11 e G12: `git apply scripts/exemplos/<arquivo>.patch`, `npm run gates` (rc 1, linha `G11`/`G12`), `git apply -R` do mesmo patch.

## Como subir e derrubar
Na raiz do clone ou da worktree:

```bash
npm run up     # instala o que falta, migra, roda a seed e deixa banco, API, worker e front em segundo plano
npm run down   # encerra API, worker e front desta cópia e remove o container do banco (dados e anexos ficam)
```

O `up` informa API, Front, Banco (com o projeto compose), Anexos e Logs; portas e anexos são de cada cópia, e ele ativa o hook `.githooks/pre-commit`.
Pode repetir: processo vivo continua (reinicia se o endereço mudar); porta tomada por outro é trocada com aviso. Um `up` ou `down` por vez na máquina: o segundo espera o primeiro terminar.
O `.env` da API é gerado a cada `up` a partir de `api/.env.example`: não guarde nada só nele. A seed cria só conta (por e-mail) e chamado (por título do cliente) que faltam.
`up` e `down` sinalizam grupo confirmado por `.dev/estado.json`: líder vivo com a hora de início anotada ou, com o líder morto (só no Linux), todos os membros com a marca anotada (o `up` reinicia o serviço). Na dúvida, falham e instruem.
API e worker não recarregam sozinhos: depois de editar o código de um deles, rode `npm run down` e `npm run up`.

## Testes
- Unitários (sem banco): `npm test` em `api/`, depois do `npm run up` ou de `npm ci`.
- Caixa-preta, com a cópia no ar: `cd blackbox && npm ci && API_URL=<api> npm test`. A IA roda em modo fake (`AI_MODE=fake`), sem chave.

## Proibições
- Encerre serviço da cópia com `npm run down`, não com `kill` no PID (o sinal só no líder pode deixar filhos vivos); processo avulso que você iniciou, pelo PID. Não use `kill -9` em processo escolhido pela porta (pode ser de outro projeto).
- Não use `docker compose down -v`: apaga o banco.
- Não use `any` nem comentário de supressão (`eslint-disable`, `@ts-ignore`, `@ts-expect-error`) para calar o TypeScript ou o lint.
- Não use `npm install` para o que já está no lockfile: use `npm ci`.

## Contas da seed
`admin@balcao.dev` / `Admin@123` (admin), `agente@balcao.dev` / `Agente@123` (atendente), `cliente@balcao.dev` / `Cliente@123` (cliente).

## Onde está o detalhe
`README.md` (como rodar, contas, gates com ferramenta e limitações, decisões, incidentes), `docs/incidentes.md` (erros de agentes e a mudança de harness de cada um), `ENUNCIADO.md` (invariantes G1 a G10), `scripts/exemplos/`.
