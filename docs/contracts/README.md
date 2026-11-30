# Контракты BearAP

Публичные контракты платформы (текущая редакция — 0.2.0, до первого релиза платформы контракты нестабильны). Каждый контракт — markdown-описание, JSON Schema (draft 2020-12) и пример в `examples/`. Всё перечисленное входит в публичный API и версионируется по semver ([ADR-0026](../adr/0026-public-contract-versioning.md)).

## Общие типы и UI

| Контракт | Описание |
|---|---|
| [common.md](common.md) | Общие типы: `ElementId`, `TranslationKey`, `Intent`, `Template`, `Button`, `Crumb` |
| [intent.md](intent.md) | Концепция интентов и их исполнение через Intent Dispatcher |
| [routing.md](routing.md) | Роутинг Shell: `/app/<intentType>/<metaUri>` + `front_state` |
| [menu.md](menu.md) | Раскладка главного меню |
| [list-layout.md](list-layout.md) | Раскладка списка (черновик v0) |
| [edit-layout.md](edit-layout.md) | Раскладка формы редактирования |
| [detail-layout.md](detail-layout.md) | Раскладка карточки просмотра |
| [layout-layers.md](layout-layers.md) | Слои кастомизации и формат патчей по `id` |

## Данные и доступ

| Контракт | Описание |
|---|---|
| [entity-definition.md](entity-definition.md) | Описание сущности: поля, типы, связи, проекции |
| [expression.md](expression.md) | Единый язык выражений (совместим с WPS) |
| [access-policy.md](access-policy.md) | Роли, права на поля, политики на записи |
| [record-api.md](record-api.md) | Единый REST API записей (OpenAPI) |

## Расширяемость и интеграция

| Контракт | Описание |
|---|---|
| [module-manifest.md](module-manifest.md) | `module.json`: состав, зависимости, совместимость |
| [extension-registry.md](extension-registry.md) | Реестр расширений Shell и перехватчики интентов (TypeScript SDK) |
| [events.md](events.md) | Hook, Domain Event, Integration Event; конверт события |
