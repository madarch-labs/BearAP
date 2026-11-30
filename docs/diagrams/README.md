# Диаграммы архитектуры BearAP

Термины — по [GLOSSARY.md](../../GLOSSARY.md), решения — по [ADR](../adr/). Старая C2-диаграмма `docs/legacy-drafts/concept.puml` устарела и заменена этими файлами.

## C4

| Файл | Что показывает |
|---|---|
| [c4-l1-context.puml](c4-l1-context.puml) | Контекст: BearAP, пользователь, администратор/Studio-кастомизатор, разработчик модулей, WPS, внешние IdP, сторонние сервисы-расширения. |
| [c4-l2-containers.puml](c4-l2-containers.puml) | Контейнеры: Shell, Gateway (статика, SSE, маршрутизация по реестру модулей), Identity & Access, Meta, File Storage, доменный сервис CRM, EventBus, Redis, PostgreSQL, S3/MinIO, WPS Bridge, WPS, стек наблюдаемости — со связями и протоколами. |
| [c4-l3-kernel.puml](c4-l3-kernel.puml) | Компоненты Kernel внутри доменного сервиса: представления `<module>_api`, кеш политик и атрибутов с инвалидацией по событиям, хук аудита; модули и пакеты расширений на точках расширения. |
| [c4-l3-shell.puml](c4-l3-shell.puml) | Компоненты Shell: Bootstrap, MF runtime, Extension Registry, Router, Intent Dispatcher с перехватчиками и guard, Layout Renderer, Data client, i18n, remotes. |

## Sequence

| Файл | Сценарий |
|---|---|
| [seq-open-record.puml](seq-open-record.puml) | Открытие карточки: раскладка из Meta (с кешем, пользовательский слой после кеша) и запись по `entity` + `id` из доменного сервиса параллельно; наложение `meta.*`; права в обоих местах. |
| [seq-save-record.puml](seq-save-record.puml) | Сохранение записи: политики (`404`/`403`), хуки beforeSave/validate/afterSave, аудит и outbox в одной транзакции, `sensitive` поля вне `payload`, доменные события (at-most-once), relay в EventBus. |
| [seq-intent-interception.puml](seq-intent-interception.puml) | Клик по кнопке: guard, перехватчик before из пакета со своим бэкенд-действием, abort / replace / continue. |
| [seq-studio-add-field.puml](seq-studio-add-field.puml) | Добавление поля в Studio: Meta → Schema Migrator доменного сервиса, advisory lock, окно для одной сущности (UI по `azp` → `503`, API → очередь, N = 10 с), DDL, `SchemaChanged`. |
| [seq-wps-integration.puml](seq-wps-integration.puml) | WPS через WPS Bridge: Record* → стрим WPS → действие процесса → Gateway → доменный сервис; отсечение цикла по цепочке причинности. |

## Как рендерить

```sh
plantuml docs/diagrams/*.puml          # PNG рядом с исходниками
plantuml -tsvg -o /tmp/out docs/diagrams/*.puml
```

C4-диаграммы используют стандартную библиотеку PlantUML (`!include <C4/...>`), отдельно скачивать C4-PlantUML не нужно. Подойдёт и плагин PlantUML для IDE (IntelliJ, VS Code). Сгенерированные изображения в репозиторий не коммитим.
