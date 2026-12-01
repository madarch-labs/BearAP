# Процесс разработки BearAP

Платформу пишут ИИ-агенты. Решение и его причины — в [ADR-0038](../adr/0038-agent-development-process.md), общие правила для агентов — в [`AGENTS.md`](../../AGENTS.md).

| Документ | Что внутри |
|---|---|
| [`task-lifecycle.md`](task-lifecycle.md) | Метки, статусы задачи, захват, отметки активности, круги ревью |
| [`branching-and-release.md`](branching-and-release.md) | Ветки, merge queue, релизный цикл, back-merge, защита веток |
| [`testing.md`](testing.md) | TDD, проверка `tdd-evidence`, пирамида тестов, конвейер CI, интерфейс `Makefile` |
| [`bootstrap-epic.md`](bootstrap-epic.md) | Черновик задач первого эпика «Инфраструктура разработки» |
| [`../agents/worker.md`](../agents/worker.md) | Инструкция исполнителя |
| [`../agents/architect.md`](../agents/architect.md) | Инструкция архитектора |

## Роли

| Роль | Где работает | Аккаунт GitHub | Что делает |
|---|---|---|---|
| Владелец | — | `SidorkinAlex` | Пишет эпики. Отвечает `Решение:` на вопросы. Принимает ADR и изменения процесса. Ставит `release:request` и `release:hold`. Разбирает задачи `owner:decision` |
| Архитектор | Claude Code на машине владельца, по cron | `bearap-architect` | Нарезает эпики на задачи. Ревьюит PR. Ставит одобренные PR в merge queue. Снимает зависшие захваты. Создаёт и сливает релизы. Заводит `release-blocker` |
| Исполнитель | OpenCode на серверах, несколько экземпляров | `bearap-worker` | Захватывает задачу. Пишет код по TDD. Открывает PR в `dev`. Исправляет релиз по `release-blocker` |

## Общая схема

```mermaid
flowchart LR
  O[Владелец: эпик] --> A1[Архитектор: задачи status:ready]
  A1 --> W1[Исполнитель: захват]
  W1 --> W2[TDD: красный → зелёный → рефакторинг]
  W2 --> W3[make check + интеграционные тесты]
  W3 --> PR[PR в dev, status:review]
  PR --> R{Ревью архитектора}
  R -- замечания --> CR[status:changes-requested] --> W2
  R -- одобрено --> MQ[merge queue → squash в dev]
  MQ --> D[(dev)]
  D -- раз в день, ≥3 задач --> REL[release/vX.Y.Z + PR в main]
  REL --> T{Все тесты: unit, integration, e2e, load}
  T -- красные --> RB[Архитектор: release-blocker] --> WF[Исполнитель: коммит в release/*] --> T
  T -- зелёные --> M[(main) + тег vX.Y.Z]
  M -- back-merge --> D
```

## Ритм

| Что | Когда |
|---|---|
| Цикл ревью архитектора | Каждые 30 минут, пока включена машина владельца |
| Релизный цикл архитектора | Раз в день в фиксированное время |
| Отметка активности исполнителя | Не реже раза в 2 дня. По `release-blocker` — раз в 12 часов |
| Снятие зависшего захвата | После 6 дней без активности. По `release-blocker` — после 1 дня |
| Нагрузочный тест на 10 млн записей | Раз в неделю и перед мажорным релизом |
