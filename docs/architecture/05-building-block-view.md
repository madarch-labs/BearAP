# 5. Строительные блоки

Диаграммы:
- [`../diagrams/c4-l2-containers.puml`](../diagrams/c4-l2-containers.puml) — контейнеры (уровень 2);
- [`../diagrams/c4-l3-kernel.puml`](../diagrams/c4-l3-kernel.puml) — компоненты Kernel (уровень 3);
- [`../diagrams/c4-l3-shell.puml`](../diagrams/c4-l3-shell.puml) — компоненты Shell (уровень 3).

## 5.1 Иерархия предметной функциональности

| Уровень | Что это | Граница | Пример (MVP) |
|---|---|---|---|
| **Решение** (Solution) | Набор доменных сервисов и модулей под нишу; отдельный репозиторий, подключающий пакеты платформы ([ADR-0032](../adr/0032-platform-monorepo.md)) | Репозиторий / дистрибуция | CRM |
| **Доменный сервис** (Domain Service) | Отдельно развёртываемая единица, группа модулей одной предметной области ([ADR-0002](../adr/0002-domain-services-as-module-groups.md)) | Процесс, образ, независимый релиз; наружу — только HTTP/JSON и интеграционные события | CRM-сервис |
| **Модуль** (Module) | Единица функциональности и поставки: бэкенд-код, фронтенд-remote, метаданные, миграции ([ADR-0011](../adr/0011-module-as-unit-of-delivery.md)) | Своя схема и роль PostgreSQL ([ADR-0003](../adr/0003-postgresql-schema-per-module.md)); с соседями — запись через публичный API в процессе, общая транзакция допустима ([ADR-0012](../adr/0012-module-interaction-within-domain-service.md)); чтение и JOIN — по read-only представлениям `<module>_api` ([ADR-0033](../adr/0033-module-api-views-and-shared-connection.md)) | Контакты, Контрагенты |
| **Сущность / Запись** | Тип бизнес-объекта модуля и его экземпляр | Описание сущности в Meta ([ADR-0010](../adr/0010-entity-definition-separate-from-layout.md)) | Контакт, Контрагент |

Модуль объявляет себя в манифесте `module.json` ([ADR-0025](../adr/0025-module-manifest-fail-fast.md), контракт [`../contracts/module-manifest.md`](../contracts/module-manifest.md)).

Именование ([ADR-0035](../adr/0035-naming-and-routing.md)): `id` модуля глобально уникален (стандартные — без префикса, сторонние — с префиксом поставщика, `acme_registry`); `id` сущности — `<module>.<entity>` (`crm_contacts.contact`); поля из Studio начинаются с `x`, поля из пакета — с `fieldPrefix` пакета; сущности из Studio живут в псевдомодуле `studio_<service>`. Пакет расширения подключается к доменному сервису или Shell тем же способом, через точки расширения ([ADR-0006](../adr/0006-two-extension-channels.md)).

## 5.2 Уровень 2: контейнеры

| Контейнер | Тип | Ответственность | Хранилища |
|---|---|---|---|
| **Shell** | Платформа, фронтенд (React/TS, MF 2.0 host) | Загружает расширения, исполняет интенты в областях интерфейса, рисует раскладки | — (состояние в URL) |
| **Gateway** | Платформенный сервис | Единая входная точка: проверка access JWT по JWKS и списку отозванных сессий ([ADR-0034](../adr/0034-access-data-delivery.md)); маршрутизация `/api/v1/{entity}` в сервис-владелец по реестру модулей из Meta ([ADR-0035](../adr/0035-naming-and-routing.md)); раздача статики Shell и MF-remotes ([ADR-0037](../adr/0037-gateway-static-sse-observability.md), [ADR-0025](../adr/0025-module-manifest-fail-fast.md)); SSE-канал в Shell: «раскладка изменилась», «операция завершена», «доступ изменён» ([ADR-0037](../adr/0037-gateway-static-sse-observability.md)); проброс trace context | Redis (кеш) |
| **Identity & Access** | Платформенный сервис | Пользователи, роли, команды, права на поля, политики доступа; выдача access JWT (5 мин: `sub`, `azp`, `id` ролей, `accessVersion`) и refresh-токенов, JWKS с ротацией ключей; компиляция ролей в `CompiledPolicy`; выдача атрибутов пользователя по `userId`; события `PoliciesChanged`, `UserAccessChanged`; OAuth2 client credentials для служебных пользователей сервисов-расширений; плагины OIDC/LDAP/SAML ([ADR-0019](../adr/0019-own-identity-provider.md), [ADR-0015](../adr/0015-layered-access-model.md), [ADR-0034](../adr/0034-access-data-delivery.md), [ADR-0006](../adr/0006-two-extension-channels.md)). Модули MVP: Пользователи, Роли, Команды | PostgreSQL |
| **Meta** (со Studio) | Платформенный сервис | Владелец описаний сущностей и раскладок ([ADR-0010](../adr/0010-entity-definition-separate-from-layout.md)); сборка раскладки из слоёв ([ADR-0017](../adr/0017-layered-metadata-by-stable-id.md)) с удалением недоступного; меню и интенты; список включённых remotes для Shell; реестр модулей доменных сервисов для маршрутизации Gateway ([ADR-0035](../adr/0035-naming-and-routing.md)); словари переводов; Studio, журнал изменений и пакеты кастомизации ([ADR-0024](../adr/0024-customization-packages.md)); запуск изменения схемы командой Schema Migrator доменного сервиса-владельца ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md)) | PostgreSQL, Redis (кеш раскладок) |
| **File Storage** | Платформенный сервис | Выдача presigned URL, учёт `fileId`, проверка прав на файл через доменный сервис-владелец записи, уборка осиротевших файлов ([ADR-0030](../adr/0030-files-via-file-storage.md)) | PostgreSQL, S3/MinIO |
| **CRM** | Доменный сервис | Модули Контакты и Контрагенты; генерируемый Record API; хуки, политики, outbox; журнал аудита ([ADR-0036](../adr/0036-audit-and-sensitive-fields.md)); при старте регистрирует свои модули в Meta ([ADR-0035](../adr/0035-naming-and-routing.md)) | PostgreSQL (схема и представления `<module>_api` на модуль) |
| **EventBus** | Инфраструктура за портом | Доставка интеграционных событий; MVP — Redis Streams, цель — NATS JetStream ([ADR-0004](../adr/0004-event-bus-port-with-outbox.md)); сервисы-расширения читают через consumer group по документированному протоколу (SDK для PHP и TS, [ADR-0006](../adr/0006-two-extension-channels.md)) | Redis / NATS |
| **WPS Bridge** | Сервис-расширение | Трансляция `Record*` в стрим WPS, REST в стиле JSON:API для WPS через Gateway, служебный пользователь ([ADR-0021](../adr/0021-wps-via-bridge-standalone-ui.md)) | — |

Платформенные сервисы построены на том же Kernel, что и доменные (глоссарий: Platform Service). Пользователи, Роли и Команды — обычные модули Identity & Access, а не особые системные модули ([ADR-0011](../adr/0011-module-as-unit-of-delivery.md)).

Ключевые связи:
- Shell → Gateway: статика Shell и remotes ([ADR-0037](../adr/0037-gateway-static-sse-observability.md)).
- Shell → Gateway → Meta: раскладки, меню, словари, список remotes.
- Shell → Gateway → доменный сервис: данные записей по стандартному URL Record API, построенному из `entity` и `id` интента, параллельно с раскладкой; `dataSource` из раскладки — только для нестандартных источников ([ADR-0028](../adr/0028-layout-separate-from-record-data.md)). Gateway выбирает сервис-владелец по реестру модулей ([ADR-0035](../adr/0035-naming-and-routing.md)).
- Gateway → Shell: SSE-канал событий ([ADR-0037](../adr/0037-gateway-static-sse-observability.md)).
- Доменный сервис → Identity & Access: `CompiledPolicy` и атрибуты пользователя по `userId` с кешем; сброс по `PoliciesChanged` / `UserAccessChanged` ([ADR-0034](../adr/0034-access-data-delivery.md)).
- Доменный сервис → Meta: регистрация своих модулей при старте ([ADR-0035](../adr/0035-naming-and-routing.md)); описания своих сущностей, кеш сбрасывается по `SchemaChanged` ([ADR-0010](../adr/0010-entity-definition-separate-from-layout.md)).
- Meta → доменный сервис: команда Schema Migrator на изменение схемы ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md)).
- Сервис-расширение → Gateway: Record API и действия от служебного пользователя (OAuth2 client credentials). Синхронных webhook-вызовов из платформы во внешние сервисы в MVP нет ([ADR-0006](../adr/0006-two-extension-channels.md)).
- File Storage → доменный сервис: проверка прав на запись-владельца файла ([ADR-0030](../adr/0030-files-via-file-storage.md)).
- Все сервисы ↔ EventBus: интеграционные события через outbox.

## 5.3 Уровень 3: Kernel

Kernel — общая основа всех сервисов BearAP поверх SwooleApp ([ADR-0008](../adr/0008-swooleapp-framework.md)). Компоненты, полезные любому приложению (DI, пулы, контекст корутины), по возможности реализуются в самом SwooleApp; Kernel их использует.

| Компонент | Ответственность | Где реализуется | ADR / контракт |
|---|---|---|---|
| **Module Loader** | Читает `module.json` всех модулей и пакетов образа, проверяет совместимость с версией платформы и зависимости, регистрирует хуки, подписки, точки расширения; при конфликте — сервис не стартует; регистрирует модули сервиса в Meta для маршрутизации Gateway | Kernel | [0025](../adr/0025-module-manifest-fail-fast.md), [0035](../adr/0035-naming-and-routing.md), [`module-manifest.md`](../contracts/module-manifest.md) |
| **DI Container** | Сборка сервисов модулей, области жизни (на процесс / на запрос) | SwooleApp (upstream) | [0008](../adr/0008-swooleapp-framework.md) |
| **Connection Pools** | Пулы PostgreSQL и Redis на воркер, выдача соединения корутине | SwooleApp (upstream) | [0008](../adr/0008-swooleapp-framework.md) |
| **Роль модуля и представления `<module>_api`** | Одно соединение на запрос; при входе в API модуля — `SET LOCAL ROLE` роли модуля; модули сервиса читают чужие данные только через read-only представления `<module>_api` (часть публичного контракта модуля, версионируются как API) | Kernel | [0033](../adr/0033-module-api-views-and-shared-connection.md), [0003](../adr/0003-postgresql-schema-per-module.md), [0026](../adr/0026-public-contract-versioning.md) |
| **Request Context** | Контекст корутины: пользователь, роли, `azp`, язык, `correlationId`/`causationId`, транзакция; единственное место состояния запроса | SwooleApp (upstream) + Kernel | [0008](../adr/0008-swooleapp-framework.md), [0014](../adr/0014-three-level-event-model.md) |
| **Entity Definition Cache** | Кеш описаний сущностей сервиса из Meta, сброс по `SchemaChanged` | Kernel | [0010](../adr/0010-entity-definition-separate-from-layout.md), [`entity-definition.md`](../contracts/entity-definition.md) |
| **Record Repository** | Чтение и запись записей динамических сущностей по описанию поверх `cycle/database`; встраивает SQL-условия политик | Kernel | [0020](../adr/0020-record-repository-on-cycle-database.md) |
| **Hook Pipeline** | Синхронные хуки операции над записью внутри транзакции: могут изменить данные или отменить операцию. Стандартные хуки: валидация по описанию, правила Studio, права на поля, аудит изменений. Глубина цепочки хуков ≤ 8 | Kernel | [0014](../adr/0014-three-level-event-model.md), [`events.md`](../contracts/events.md) |
| **Audit Log** | Таблица аудита в БД доменного сервиса; пишется стандартным хуком в той же транзакции; `sensitive` поля маскируются; записи через `asSystem()` помечаются идентификатором пакета; срок хранения настраивается; чтение — `GET /api/v1/{entity}/{id}/audit` | Kernel | [0036](../adr/0036-audit-and-sensitive-fields.md) |
| **Domain Event Dispatcher** | Доставка доменных событий подписчикам того же сервиса в процессе после коммита; at-most-once (неотменяемые эффекты — хуком или outbox); глубина цепочки событий ≤ 16; `eventId` — UUID v7 | Kernel | [0014](../adr/0014-three-level-event-model.md) |
| **Outbox + EventBus port** | Запись интеграционных событий в outbox в той же транзакции, релей в брокер, идемпотентный приём; адаптеры Redis Streams / NATS JetStream. Поля `sensitive` не попадают в `payload` — передаётся только факт изменения | Kernel | [0004](../adr/0004-event-bus-port-with-outbox.md), [`events.md`](../contracts/events.md) |
| **Policy Engine** | Получение `CompiledPolicy` и атрибутов пользователя (`branchIds`, `subordinateIds`, поля из Studio) из Identity & Access по `userId`, кеш со сбросом по `PoliciesChanged` / `UserAccessChanged`; объединение прав ролей, deny overrides; SQL-условие при выборке (строит Record Repository), проверка при записи; права на поля (просмотр/изменение, с условием); права на действия `action:<name>`; вычисление `meta.readOnlyFields` / `meta.hiddenFields` / `meta.allowedActions` для ответа | Kernel | [0015](../adr/0015-layered-access-model.md), [0034](../adr/0034-access-data-delivery.md), [0028](../adr/0028-layout-separate-from-record-data.md), [`access-policy.md`](../contracts/access-policy.md) |
| **Expression Evaluator** | Исполнение JSON-дерева условий в PHP и трансляция в SQL | Kernel (JS-исполнитель — в SDK Shell) | [0023](../adr/0023-unified-expression-tree.md), [`expression.md`](../contracts/expression.md) |
| **Schema Migrator / Schema Change Window** | Принимает команду Meta на изменение схемы; применяет миграции модулей и изменения из Studio как DDL одним координатором под advisory lock; состояние окна — в PostgreSQL, видно всем репликам; публикует `SchemaChanged`; блокировка записи в изменяемую сущность: UI (по `azp`) — `503 schema-change-in-progress`, API — очередь в PostgreSQL, удержание N = 10 с, затем `202` + `operationId` | Kernel | [0016](../adr/0016-studio-fields-as-real-columns.md), [0024](../adr/0024-customization-packages.md) |
| **Generated Record API** | CRUD `/api/v1/{entity}[/{id}]`, фильтры, `q=` (поиск по `searchable` полям), `POST /api/v1/{entity}/query` с Expression, сортировка, курсорная пагинация, `fields`, `/relationships/{link}`, эндпоинты-действия, `/{id}/audit`; блок `meta.*` в ответе; скрытая политикой запись — `404`; ошибки RFC 9457 | Kernel | [0029](../adr/0029-generated-uniform-record-api.md), [`record-api.md`](../contracts/record-api.md) |
| **HTTP Client SDK** | Межсервисные вызовы HTTP/JSON: таймауты, ретраи, circuit breaker, проброс trace context | SDK платформы | [0018](../adr/0018-http-json-internal-protocol.md) |
| **Auth Middleware** | Проверка access JWT по JWKS в сервисе, сверка `accessVersion` с кешем (расхождение — `401`), заполнение Request Context | Kernel | [0019](../adr/0019-own-identity-provider.md), [0034](../adr/0034-access-data-delivery.md) |
| **Observability** | Экспорт только в OTLP (трейсы, логи) и Prometheus-формат (метрики: RED, лаг консьюмеров и outbox); JSON-логи с `correlationId`; `/health/live`, `/health/ready` | Kernel | [0037](../adr/0037-gateway-static-sse-observability.md), [раздел 8.10](08-crosscutting-concepts.md#810-наблюдаемость) |

Типичный конвейер записи: Generated Record API → Auth Middleware → Policy Engine (проверка) → Hook Pipeline (`before*`) → Record Repository (в транзакции) + Audit Log + Outbox → коммит → Domain Event Dispatcher → релей outbox → EventBus. Подробно — [раздел 6.2](06-runtime-view.md#62-сохранение-записи).

## 5.4 Уровень 3: Shell

Shell — основное фронтенд-приложение, MF 2.0 host ([ADR-0009](../adr/0009-react-ts-module-federation-2.md)). Shell не содержит предметной логики.

| Компонент | Ответственность | ADR / контракт |
|---|---|---|
| **Router** | URL вида `/app/<intentType>/<uri>` для основной области; остальные открытые интенты (модальные окна, боковые панели) — в параметре `front_state`; восстановление всего состояния из URL; бизнес-параметры отделены от `front_state` и не передаются бэкенду | [`routing.md`](../contracts/routing.md) |
| **Intent Dispatcher** | Единая точка исполнения интентов; цепочка перехватчиков `before`/`around`/`after` с селекторами; результат `continue` / `abort(error)` / `replace(intents[])`; ошибка или таймаут 3 с у `before`/`around` блокирует действие (fail-closed), у `after` — нет (fail-open); проверка guard-условий. Стандартные `intentType` включают `delete`, `action`, `refresh`, `close`; набор `intentArea` закрытый | [0022](../adr/0022-intent-dispatcher-with-interceptors.md), [`intent.md`](../contracts/intent.md) |
| **Extension Registry** | Каталог типов интентов, страниц, полей, виджетов, перехватчиков и переопределений по ключу; загрузка remotes по списку от Meta через рантайм MF 2.0 | [0001](../adr/0001-server-driven-ui-with-mf-extension-registry.md), [`extension-registry.md`](../contracts/extension-registry.md) |
| **Layout Renderer** | Отрисовка раскладки: компонент по ключу из Реестра расширений; запрос данных по стандартному URL Record API из `entity` + `id` интента параллельно с раскладкой (`dataSource` — только для нестандартных источников, тогда последовательно); наложение `meta.readOnlyFields` / `meta.hiddenFields` / `meta.allowedActions` из ответа на раскладку | [0028](../adr/0028-layout-separate-from-record-data.md), [`edit-layout.md`](../contracts/edit-layout.md), [`detail-layout.md`](../contracts/detail-layout.md), [`menu.md`](../contracts/menu.md) |
| **Standard Components** | Ограниченный стандартный набор типов страниц (`list`, `edit`, `detail`, `dashboard`), полей и виджетов; используют те же точки расширения, что и сторонние | [0001](../adr/0001-server-driven-ui-with-mf-extension-registry.md), [0011](../adr/0011-module-as-unit-of-delivery.md) |
| **Shell Event Bus** | События внутри браузера между компонентами и расширениями (не путать с EventBus бэкенда) | [`extension-registry.md`](../contracts/extension-registry.md) |
| **Expression Evaluator (JS)** | Исполнение JSON-дерева условий для guard-условий, видимости и вычисляемых полей в UI | [0023](../adr/0023-unified-expression-tree.md), [`expression.md`](../contracts/expression.md) |
| **i18n** | Загрузка словаря текущего языка, подстановка по ключам перевода | [0031](../adr/0031-translation-keys-in-metadata.md) |
| **Platform SDK (фронт)** | API для remotes: регистрация в Реестре, HTTP-клиент с JWT и trace context, доступ к i18n; singleton вместе с react и дизайн-системой | [0009](../adr/0009-react-ts-module-federation-2.md) |

Shell и remotes загружаются со статики Gateway; по SSE-каналу Gateway Shell получает события «раскладка изменилась», «операция завершена», «доступ изменён» ([ADR-0037](../adr/0037-gateway-static-sse-observability.md)).
