# 9. Архитектурные решения

Решения фиксируются в формате ADR в каталоге [`../adr/`](../adr/). Все решения на текущий момент имеют статус `accepted`. Часть ранних ADR дополнена разделами «Уточнения (раунд N)» в конце файла; ADR 0033–0037 приняты в раунде 5; на них ссылаются уточнения ADR 0003, 0012, 0015, 0016, 0019, 0029. Где решение влияет на разделы этого документа — см. сводку «цель → подход → ADR» в [разделе 4](04-solution-strategy.md).

| ADR | Название | Статус |
|---|---|---|
| [ADR-0001](../adr/0001-server-driven-ui-with-mf-extension-registry.md) | UI по метаданным с сервера + реестр расширений на Module Federation | accepted |
| [ADR-0002](../adr/0002-domain-services-as-module-groups.md) | Доменные сервисы как группы модулей с жёсткими границами | accepted |
| [ADR-0003](../adr/0003-postgresql-schema-per-module.md) | PostgreSQL, отдельная схема и роль на модуль | accepted |
| [ADR-0004](../adr/0004-event-bus-port-with-outbox.md) | Шина событий за портом EventBus, transactional outbox, Redis Streams → NATS JetStream | accepted |
| [ADR-0005](../adr/0005-studio-scope-no-code-workflow-external.md) | Границы Studio: без кода; бизнес-процессы во внешнем движке | accepted |
| [ADR-0006](../adr/0006-two-extension-channels.md) | Два канала расширения бэкенда: пакеты внутри процесса и внешние сервисы | accepted |
| [ADR-0007](../adr/0007-single-instance-acl-based-segregation.md) | Один инстанс на владельца; разделение данных через права доступа, а не мультитенантность | accepted |
| [ADR-0008](../adr/0008-swooleapp-framework.md) | Бэкенд на SwooleApp + собственный Kernel платформы | accepted |
| [ADR-0009](../adr/0009-react-ts-module-federation-2.md) | Фронтенд: React + TypeScript + Module Federation 2.0 | accepted |
| [ADR-0010](../adr/0010-entity-definition-separate-from-layout.md) | Описание сущности отделено от раскладок | accepted |
| [ADR-0011](../adr/0011-module-as-unit-of-delivery.md) | Модуль — единица поставки; стандартные модули на общих правах | accepted |
| [ADR-0012](../adr/0012-module-interaction-within-domain-service.md) | Модули внутри доменного сервиса: синхронный API и общая транзакция | accepted |
| [ADR-0013](../adr/0013-cross-service-references-via-projections.md) | Связи между доменными сервисами: ID + локальная проекция | accepted |
| [ADR-0014](../adr/0014-three-level-event-model.md) | Три уровня событий: Hook, Domain Event, Integration Event | accepted |
| [ADR-0015](../adr/0015-layered-access-model.md) | Многослойная модель прав вместо мультитенантности | accepted |
| [ADR-0016](../adr/0016-studio-fields-as-real-columns.md) | Поля и сущности из Studio — настоящие колонки и таблицы | accepted |
| [ADR-0017](../adr/0017-layered-metadata-by-stable-id.md) | Метаданные собираются слоями патчей по стабильным ключам | accepted |
| [ADR-0018](../adr/0018-http-json-internal-protocol.md) | Синхронное взаимодействие сервисов — HTTP/JSON + OpenAPI | accepted |
| [ADR-0019](../adr/0019-own-identity-provider.md) | Собственный Identity & Access; внешние IdP — плагинами | accepted |
| [ADR-0020](../adr/0020-record-repository-on-cycle-database.md) | Свой Record Repository на cycle/database вместо полной ORM | accepted |
| [ADR-0021](../adr/0021-wps-via-bridge-standalone-ui.md) | Workflow через WPS Bridge; WPS UI — отдельное приложение | accepted |
| [ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md) | Кастомизация поведения фронта: Intent Dispatcher с перехватчиками | accepted |
| [ADR-0023](../adr/0023-unified-expression-tree.md) | Единый язык выражений — JSON-дерево условий, совместимое с WPS | accepted |
| [ADR-0024](../adr/0024-customization-packages.md) | Изменения из Studio экспортируются как пакет кастомизации | accepted |
| [ADR-0025](../adr/0025-module-manifest-fail-fast.md) | Манифест модуля и проверка совместимости при старте | accepted |
| [ADR-0026](../adr/0026-public-contract-versioning.md) | Версионирование публичных контрактов по semver | accepted |
| [ADR-0027](../adr/0027-mit-open-core.md) | Лицензия: MIT для платформы, open core для решений | accepted |
| [ADR-0028](../adr/0028-layout-separate-from-record-data.md) | Раскладка и данные записи отдаются отдельно | accepted |
| [ADR-0029](../adr/0029-generated-uniform-record-api.md) | Единый REST API записей, генерируемый Kernel | accepted |
| [ADR-0030](../adr/0030-files-via-file-storage.md) | Файлы хранятся в File Storage, записи хранят только fileId | accepted |
| [ADR-0031](../adr/0031-translation-keys-in-metadata.md) | В метаданных — ключи перевода, а не тексты | accepted |
| [ADR-0032](../adr/0032-platform-monorepo.md) | Монорепозиторий платформы, отдельные репозитории решений | accepted |
| [ADR-0033](../adr/0033-module-api-views-and-shared-connection.md) | Чтение между модулями одного сервиса — через read-only представления `<module>_api` | accepted |
| [ADR-0034](../adr/0034-access-data-delivery.md) | Доставка политик и атрибутов пользователя; роли в JWT | accepted |
| [ADR-0035](../adr/0035-naming-and-routing.md) | Имена модулей и сущностей; маршрутизация Record API | accepted |
| [ADR-0036](../adr/0036-audit-and-sensitive-fields.md) | Аудит в каждом доменном сервисе; чувствительные поля не уходят в события | accepted |
| [ADR-0037](../adr/0037-gateway-static-sse-observability.md) | Gateway раздаёт статику и держит SSE-канал; эталонный стек наблюдаемости | accepted |
| [ADR-0038](../adr/0038-agent-development-process.md) | Разработка ведут ИИ-агенты: строгий TDD, ветки `dev` → `release/*` → `main`, сливает архитектор | accepted |

## Группировка по темам

| Тема | ADR |
|---|---|
| Структура системы и границы | 0002, 0003, 0011, 0012, 0013, 0032, 0033, 0035 |
| Бэкенд-платформа | 0008, 0018, 0020, 0025, 0029, 0035 |
| Фронтенд и метаданные UI | 0001, 0009, 0010, 0017, 0022, 0028, 0031 |
| События и интеграции | 0004, 0006, 0014, 0021, 0036 |
| Studio и кастомизация | 0005, 0016, 0023, 0024 |
| Доступ и безопасность | 0007, 0015, 0019, 0034, 0036 |
| Файлы | 0030 |
| Эксплуатация: статика, SSE, наблюдаемость | 0037 |
| Расширяемость и совместимость | 0006, 0026 |
| Лицензия | 0027 |
| Процесс разработки | 0038 |
