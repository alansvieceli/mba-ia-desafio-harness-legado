# Incidentes

Erros reais de agentes durante o trabalho neste repositório, cada um com a mudança de harness (gate, script ou documento para agentes) que impede a repetição e o commit dela. Para ver o que cada commit mudou: `git show --stat <hash>`.

## 2026-11-29 — gate de testes não apontava o arquivo de um erro não tratado
- **Agente/ferramenta:** agente implementador, ao entregar o gate de testes (G3).
- **O que aconteceu:** uma rejeição de promessa solta ou um `throw` dentro de timer num teste saía só como "falhou ao executar", sem o nome do arquivo; junto de outra falha, o arquivo sumia da lista. Detectado na revisão e reproduzido com testes de exemplo antes da correção.
- **Mudança no harness:** `testes()` em `scripts/gates.mjs` passou a somar os arquivos citados na linha "This error originated in" do runner.
- **Commit:** `407da8d`

## 2026-11-29 — checagem de tipos deixava passar pasta nova de um pacote
- **Agente/ferramenta:** agentes planejador e implementador, na configuração de tipos (G1).
- **O que aconteceu:** o `include` dos `tsconfig` listava pastas; um erro de tipo em `api/scripts/x.ts` ou numa pasta nova de `web/` terminava em `Gates OK`. A correção prescrita só acrescentava os arquivos da raiz de cada pacote e continuaria deixando passar. Achado numa sonda manual, além da bateria de variações.
- **Mudança no harness:** `include` com `**/*.ts`, `**/*.tsx`, `**/*.mts` e `**/*.cts` nos dois `tsconfig`, que passam a cobrir o pacote inteiro.
- **Commit:** `206dccf`

## 2026-11-30 — `up` tratava watcher vivo como API no ar
- **Agente/ferramenta:** agente implementador, no comando `npm run up`.
- **O que aconteceu:** a tarefa foi entregue com o caso declarado como limite. Com a aplicação caída e o `tsx watch` vivo, a repetição do `up` falhava; com outra cópia no ar, o `up` de uma cópia anunciava a API da outra. O erro foi pego na revisão, antes do commit; o commit já traz a correção.
- **Mudança no harness:** `scripts/dev.mjs` sobe a API com `npm run start`, sem watcher: se ela cair, o grupo termina.
- **Commit:** `fa90828`

## 2026-11-30 — `down` deixava processos órfãos e o `AGENTS.md` levava a isso
- **Agente/ferramenta:** agente implementador, no comando `npm run down`.
- **O que aconteceu:** a tarefa foi entregue com o limite "líder morto exige encerramento manual", e o `AGENTS.md` mandava encerrar serviço "pelo PID", o que deixa filhos vivos. Com o líder `npm` morto, `down` e `up` saíam com código 1; com o líder morto durante o `up`, o grupo antigo sumia do estado sem ser encerrado. Detectado na revisão e reproduzido antes da correção.
- **Mudança no harness:** `scripts/dev.mjs` confirma o grupo sem líder pela marca no ambiente dos processos (só no Linux) e o `AGENTS.md` passou a mandar usar `npm run down`, não `kill` no PID.
- **Commit:** `f987c41`
