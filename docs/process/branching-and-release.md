# Ветки и релизы

## Ветки

| Ветка | Откуда | Куда | Как попадают изменения | Кто сливает |
|---|---|---|---|---|
| `main` | — | — | Только PR из `release/*`, merge-коммитом. На каждом слиянии стоит тег `vX.Y.Z` | Архитектор |
| `dev` | `main` (один раз при старте) | — | PR из `agent/*` через merge queue, squash. Back-merge из `main` — merge-коммитом | Архитектор |
| `agent/<issue>-<slug>` | `origin/dev` | `dev` | Коммиты исполнителя. Разрешён `--force-with-lease` | — |
| `release/vX.Y.Z` | `origin/dev` | `main` | Коммиты архитектора (версия, `CHANGELOG.md`) и исполнителя по `release-blocker` | Архитектор |

Hotfix-веток нет: любое исправление попадает в `main` только через релиз.

```mermaid
gitGraph
  commit id: "v0.3.0" tag: "v0.3.0"
  branch dev
  checkout dev
  commit id: "squash #41"
  commit id: "squash #42"
  commit id: "squash #44"
  branch release/v0.4.0
  checkout release/v0.4.0
  commit id: "chore(release): v0.4.0"
  checkout dev
  commit id: "squash #45"
  checkout release/v0.4.0
  commit id: "fix: release-blocker #47"
  checkout main
  merge release/v0.4.0 tag: "v0.4.0"
  checkout dev
  merge main id: "back-merge v0.4.0"
```

## Слияние задачи в `dev`

1. Исполнитель открывает PR `agent/*` → `dev` после локально зелёных `make check` и интеграционных тестов.
2. CI на PR: `check`, `integration`, `contracts`, `tdd-evidence`.
3. Архитектор ревьюит. Если замечаний нет, он одобряет PR (approve) и ставит его в merge queue.
4. Merge queue проверяет PR вместе с `dev` и с PR, стоящими в очереди перед ним. Если всё зелёное, PR сливается squash-коммитом. Заголовок squash-коммита — заголовок PR в формате Conventional Commits, в теле `Refs #N`.
5. Если PR выпал из очереди (красный в сочетании или конфликт), архитектор ставит задаче `status:changes-requested` + `review:rebase`.
6. После слияния архитектор закрывает задачу.

## Релизный цикл

Архитектор запускает его раз в день.

1. **Открытый релиз есть** (`release/*` с открытым PR в `main`) → шаг «Сопровождение релиза». Новый релиз не создаётся.
2. **Нужен ли новый релиз.** Архитектор считает задачи `type:feature` и `type:bug`, чьи squash-коммиты попали в `dev` после последнего тега. Номера задач берутся из `Refs #N`. Релиз нужен, если таких задач **3 или больше** или есть открытая задача владельца с меткой `release:request`. Задачи `tech-debt` и `docs` в счётчик не входят, но в релиз попадают.
3. **Номер версии** по Conventional Commits с последнего тега:
   - `BREAKING CHANGE` → major (до `1.0.0` — minor);
   - `feat` → minor;
   - только `fix` и прочее → patch.
4. **Создание:**
   1. `git switch -c release/vX.Y.Z origin/dev`;
   2. коммит `chore(release): vX.Y.Z` с обновлённым `CHANGELOG.md` и версиями пакетов;
   3. пуш;
   4. PR в `main` с заголовком `release: vX.Y.Z` и списком задач.

   Если релиз создан по `release:request`, архитектор закрывает эту задачу ссылкой на PR.
5. **Сопровождение релиза.** На PR релиза и после каждого нового коммита в `release/*` CI запускает полный набор: `check`, `integration`, `contracts`, `e2e`, `load`, `release-source`.
   - **Всё зелёное и нет `release:hold`** → архитектор сливает PR merge-коммитом, затем:
     1. создаёт GitHub Release с тегом `vX.Y.Z` на `main` и текстом из `CHANGELOG.md`;
     2. делает back-merge: PR `main` → `dev`, который архитектор сливает **merge-коммитом в обход очереди**. Squash здесь сломал бы историю следующих релизов;
     3. если back-merge конфликтует, создаёт задачу `type:bug`, `priority:p0`, `area:infra`. Исполнитель разрешает конфликт в ветке `agent/<issue>-backmerge-vX.Y.Z`, созданной от `main`, с `dev`, влитой в неё.
   - **Есть красные проверки** → архитектор разбирает падение и создаёт задачу `release-blocker`, `type:bug`, `priority:p0`. В задаче: ветка `release/vX.Y.Z`, какая проверка упала, ссылка на запуск, гипотеза о причине. Новые задачи `release-blocker` не создаются, пока предыдущая не закрыта: по релизу одновременно работает один исполнитель.
   - **Релиз не откатывается** и не эскалируется по времени: его чинят, пока он не станет зелёным.
6. Пока релиз открыт, задачи продолжают сливаться в `dev`. В открытый релиз они не попадают.

## Защита веток (rulesets)

Настраивается скриптом [`tools/github-setup.sh`](../../tools/github-setup.sh), который владелец запускает под своим аккаунтом.

| Ветка | Правила |
|---|---|
| `dev` | Запрет удаления и force push. Только через PR с 1 одобрением от code owner (`bearap-architect`, см. `.github/CODEOWNERS`). Обязательные проверки `check`, `integration`, `contracts`, `tdd-evidence`. Merge queue (squash). Обойти правила через PR может только роль репозитория Maintain (её имеет только `bearap-architect`) и администраторы — это нужно для back-merge |
| `main` | Запрет удаления и force push. Только через PR. Обязательные проверки, включая `e2e`, `load` и `release-source` (PR должен идти из `release/*`). Изменять ветку может только роль Maintain (`bearap-architect`) и администраторы |
| `release/*` | Запрет удаления и force push. Создавать ветку может только роль Maintain (`bearap-architect`) и администраторы |

Merge queue и rulesets требуют, чтобы workflow CI реагировал на событие `merge_group`. Это одна из задач эпика [«Инфраструктура разработки»](bootstrap-epic.md).

## Self-hosted раннер

E2e и нагрузочные тесты релиза идут на self-hosted раннере владельца с фиксированными ресурсами. Репозиторий публичный, поэтому:
- задания на self-hosted раннере запускаются только для `pull_request`, где head — ветка `release/*` **этого** репозитория, и для `push` в `release/*`. PR из форков туда не попадают;
- для workflow из PR внешних участников обязательно ручное одобрение (настраивается скриптом);
- раннер эфемерный (`--ephemeral`), он запускается под отдельным пользователем без доступа к секретам владельца.
