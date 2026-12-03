# Эпик «Инфраструктура разработки» — черновик задач

Черновик для владельца и архитектора. В GitHub эпик и задачи пока не созданы: владелец создаёт эпик, архитектор нарезает задачи по шаблону и уточняет критерии.

Это курица и яйцо: проверки `tdd-evidence` и CI ещё нет, поэтому задачи 1–3 идут с меткой `tdd:exempt` и сливаются по упрощённым правилам (`tools/github-setup.sh` без `--with-ci`). Начиная с задачи 4 работа идёт по полному процессу.

## Ручные шаги владельца (не задачи агентов)

- **M1.** Создать аккаунты `bearap-architect` и `bearap-worker`, выпустить fine-grained токены только на `madarch-labs/BearAP` (`Contents`, `Pull requests`, `Issues`: read/write), запустить `tools/github-setup.sh`.
- **M2.** Установить архитектора на своей машине и включить cron ([`running-agents.md`](running-agents.md#4-архитектор--на-вашей-машине)).
- **M3.** Развернуть исполнителей на серверах ([`running-agents.md`](running-agents.md#5-исполнители-opencode-на-серверах)).
- **M4.** Зарегистрировать эфемерный self-hosted раннер с меткой `bearap-load` под отдельным пользователем.

## Задачи

| # | Задача | Зависит от | Метки |
|---|---|---|---|
| 1 | **Каркас монорепозитория и `Makefile`.** Каталоги из ADR-0032 (`kernel/`, `services/`, `shell/`, `sdk/`, `modules/`, `tests/`). Команды из [`testing.md`](testing.md#интерфейс-makefile), пока не реализованные, явно завершаются ошибкой «not implemented». `make check` уже запускает `tools/validate-contracts.py`. Выбрать и зафиксировать в `testing.md` линтеры и форматтеры (предложение: PHPStan, PHP-CS-Fixer, ESLint, Prettier) | — | `type:feature`, `area:infra`, `tdd:exempt` |
| 2 | **Workflow CI для PR в `dev`.** Задания `check`, `integration`, `contracts`, `tdd-evidence` (пока заглушка, всегда зелёная), триггеры `pull_request` и `merge_group`. Python-зависимости валидатора закреплены | 1 | `type:feature`, `area:infra`, `tdd:exempt` |
| 3 | **Compose-окружение.** PostgreSQL, Redis, MinIO; `make up`/`make down`; healthcheck; ожидание готовности | 1 | `type:feature`, `area:infra`, `tdd:exempt` |
| 4 | **`tdd-evidence` по TDD.** Инструмент на Python + pytest. Делает всё по [`testing.md`](testing.md#проверка-tdd-evidence): тестовые файлы PR на базе `dev`, классификация причин падения для PHPUnit и Vitest, отчёт. Подключён в CI и в `make tdd-evidence`. После слияния владелец запускает `tools/github-setup.sh --with-ci` | 2 | `type:feature`, `area:infra` |
| 5 | **Каркас PHP: Composer, PHPUnit 11, Deptrac** для `kernel/` и шаблонного сервиса, `make test-unit`, `make test-integration SERVICE=…`, первый настоящий тест Kernel | 1, 3 | `type:feature`, `area:kernel` |
| 6 | **Каркас фронта: pnpm workspace, Vitest + Testing Library** для `shell/` и `sdk/`, интеграция в `make check` | 1 | `type:feature`, `area:shell` |
| 7 | **Проверка OpenAPI** (`record-api.openapi.yaml`) в задании `contracts` | 2 | `type:feature`, `area:docs` |
| 8 | **Workflow релиза.** На PR `release/*` → `main` и push в `release/*`: `check`, `integration`, `contracts`, `release-source` (head — `release/*` или back-merge из `main`), `e2e` и `load` на раннере `bearap-load` только для веток этого репозитория | 2, M4 | `type:feature`, `area:infra` |
| 9 | **Каркас e2e на Playwright**, `make test-e2e`, один дымовой сценарий (Shell открывается через Gateway) | 6, 8 | `type:feature`, `area:shell` |
| 10 | **Каркас нагрузочных тестов k6.** Генератор фиксированного набора данных (1 млн / 10 млн записей), сценарий Record API и метаданных, пороги из целей качества, `make test-load DATASET=…` | 5, 8 | `type:feature`, `area:infra` |
| 11 | **Еженедельный нагрузочный прогон** на 10 млн записей по расписанию | 10 | `type:feature`, `area:infra` |
| 12 | **Версия и `CHANGELOG.md`.** Скрипт `tools/release-version` вычисляет следующую версию по Conventional Commits с последнего тега и генерирует раздел `CHANGELOG.md`. Нужен архитектору в релизном цикле | 1 | `type:feature`, `area:infra` |
| 13 | **Проверка заголовка PR** (Conventional Commits) и `Refs #N` в теле — задание в `check` | 2 | `type:feature`, `area:infra` |
| 14 | **Счётчик продакшен-кода.** Задание считает изменённые строки без тестов, документации и сгенерированного кода (`linguist-generated` в `.gitattributes`) и падает при > 1500 | 2 | `type:feature`, `area:infra` |

После задач 4, 8 и 12 процесс из [ADR-0038](../adr/0038-agent-development-process.md) работает полностью.
