# 8. Сквозные концепции

Каждый пункт — краткое изложение; детали в ADR и контрактах [`../contracts/`](../contracts/).

## 8.1 Метаданные и слои кастомизации

- **Два вида ресурсов** с независимым версионированием: описание сущности (поля, типы, связи; нужно и UI, и доменным сервисам) и раскладки (как показывать; нужны только UI). Владелец — Meta ([ADR-0010](../adr/0010-entity-definition-separate-from-layout.md)). Контракты: [`entity-definition.md`](../contracts/entity-definition.md), [`edit-layout.md`](../contracts/edit-layout.md), [`detail-layout.md`](../contracts/detail-layout.md), [`menu.md`](../contracts/menu.md), общие типы — [`common.md`](../contracts/common.md).
- **Интенты** — сериализуемое описание «что показать и где»: `intentType`, область интента, источник; цепочки интентов с подстановкой `{{response.id}}` ([ADR-0001](../adr/0001-server-driven-ui-with-mf-extension-registry.md), [`intent.md`](../contracts/intent.md)). Состояние интерфейса восстанавливается из URL: основная область в пути, остальные — в `front_state` ([`routing.md`](../contracts/routing.md)).
- **Раскладка без данных.** Meta отдаёт только раскладку; данные Shell берёт у доменного сервиса по стандартному URL Record API, построенному из `entity` и `id` интента, параллельно с раскладкой; `dataSource` в раскладке — только для нестандартных источников (тогда последовательно) ([ADR-0028](../adr/0028-layout-separate-from-record-data.md)). Значения `value` в раскладках из черновиков отменены.
- **Раскладка — максимум, ответ — сужение.** Раскладка задаёт максимум по роли; ответ Record API сужает его для конкретной записи: `meta.readOnlyFields`, `meta.hiddenFields`, `meta.allowedActions`. Окончательная проверка при записи — на бэкенде ([ADR-0028](../adr/0028-layout-separate-from-record-data.md)).
- **Слои.** Модуль → пакеты расширений → Studio инстанса → роль → пользователь. Каждый слой — патч по стабильным `id` элементов, а не копия ([ADR-0017](../adr/0017-layered-metadata-by-stable-id.md), [`layout-layers.md`](../contracts/layout-layers.md)). Стабильный `id` есть у каждого элемента и входит в публичный контракт модуля.
- **Кеширование** раскладки по ключу (раскладка, набор ролей, версия слоёв); слой пользовательских настроек накладывается после кеша ([ADR-0028](../adr/0028-layout-separate-from-record-data.md)); об изменении раскладки Shell узнаёт по SSE ([ADR-0037](../adr/0037-gateway-static-sse-observability.md)); описания сущностей кешируются доменными сервисами и сбрасываются по `SchemaChanged` ([ADR-0010](../adr/0010-entity-definition-separate-from-layout.md)).
- **Studio** меняет метаданные декларативно, без кода ([ADR-0005](../adr/0005-studio-scope-no-code-workflow-external.md)); поля и сущности становятся настоящими колонками и таблицами, DDL — через окно изменения схемы ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md)); журнал изменений экспортируется пакетом кастомизации (миграции сущностей, патчи раскладок, словари, по желанию роли и политики), который применяется целиком или никак через CLI `bear customization:apply` или UI; раскладки проходят черновик → предпросмотр → публикация ([ADR-0024](../adr/0024-customization-packages.md)).
- **Изменение схемы.** Meta запускает изменение командой Schema Migrator в Kernel доменного сервиса-владельца; Migrator под advisory lock открывает окно (состояние в PostgreSQL), выполняет DDL и публикует `SchemaChanged`. Удаление поля мягкое (`deprecated`, колонка — отдельной очисткой); тип поля меняется только с расширением ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md)).
- **Именование** ([ADR-0035](../adr/0035-naming-and-routing.md)): `id` модуля глобально уникален (сторонние — с префиксом поставщика); `id` сущности — `<module>.<entity>`; поля Studio — с префиксом `x`, поля пакета — с `fieldPrefix`; сущности Studio — в псевдомодуле `studio_<service>`.
- **Стиль контрактов:** ключи camelCase; enum-значения camelCase с маленькой буквы (`list`, `edit`, `detail`, `dashboard`, `saveForm`, `cancel`, `delete`, `action`, `refresh`, `close`, `outerPage`); шаблоны `{{response.id}}`. Набор `intentArea` закрытый; в `front_state` — только `modal` и `drawer` ([ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md), [`intent.md`](../contracts/intent.md)).

## 8.2 Расширяемость

| Канал | Где | Механизм | ADR / контракт |
|---|---|---|---|
| Фронт: компоненты | Shell | Реестр расширений: новые и переопределённые типы страниц, полей, виджетов по ключу; remotes MF 2.0 | [0001](../adr/0001-server-driven-ui-with-mf-extension-registry.md), [0009](../adr/0009-react-ts-module-federation-2.md), [`extension-registry.md`](../contracts/extension-registry.md) |
| Фронт: поведение | Shell | Перехватчики `before`/`around`/`after` в Intent Dispatcher (`before`/`around` — fail-closed при ошибке или таймауте 3 с, `after` — fail-open); guard-условия в метаданных | [0022](../adr/0022-intent-dispatcher-with-interceptors.md), [`intent.md`](../contracts/intent.md) |
| Фронт: структура | Метаданные | Патч слоя по стабильным `id` (новые кнопки, поля, панели) | [0017](../adr/0017-layered-metadata-by-stable-id.md), [`layout-layers.md`](../contracts/layout-layers.md) |
| Бэк: пакеты расширений | В процессе доменного сервиса | Хуки (в т.ч. в транзакции), подписки на доменные события, эндпоинты-действия (на чужой сущности — в неймспейсе пакета, `acme_registry.verify`); попадают в образ при сборке. Единственный канал синхронной бэкенд-логики | [0006](../adr/0006-two-extension-channels.md), [0014](../adr/0014-three-level-event-model.md) |
| Бэк: сервисы-расширения | Отдельный процесс, любой язык | Интеграционные события через consumer group по документированному протоколу (SDK для PHP и TS) + вызовы к платформе HTTP/JSON (Record API, действия); аутентификация — OAuth2 client credentials как служебный пользователь. Синхронных webhook из платформы в MVP нет; HTTP-доставка событий — после MVP | [0006](../adr/0006-two-extension-channels.md), [0018](../adr/0018-http-json-internal-protocol.md), [`events.md`](../contracts/events.md), [`record-api.md`](../contracts/record-api.md) |
| Декларативно | Studio | Поля, сущности, связи, правила, guard-условия | [0005](../adr/0005-studio-scope-no-code-workflow-external.md) |

Принципы: модуль — единица поставки ([ADR-0011](../adr/0011-module-as-unit-of-delivery.md)); стандартные модули используют только публичные точки расширения; модуль декларирует хуки, события, точки расширения и remote в манифесте и проверяется при старте ([ADR-0025](../adr/0025-module-manifest-fail-fast.md), [`module-manifest.md`](../contracts/module-manifest.md)); стандартный CRUD не переопределяется — логика меняется хуками ([ADR-0029](../adr/0029-generated-uniform-record-api.md)).

## 8.3 Модель событий

| Уровень | Когда | Где | Может изменить операцию | Публичный контракт |
|---|---|---|---|---|
| Hook | Синхронно, внутри транзакции | В процессе | Да (изменить данные, отменить) | Сигнатура хука — да |
| Domain Event | После коммита | В процессе, подписчики того же доменного сервиса | Нет | Нет |
| Integration Event | Асинхронно, через outbox и EventBus | Между сервисами и интеграциями | Нет | Да, с `schemaVersion` |

- Доменные события доставляются at-most-once: при падении процесса после коммита событие теряется. Правило: побочный эффект, который нельзя потерять, — хуком в транзакции или интеграционным событием через outbox. `eventId` — UUID v7; глубина цепочки хуков ≤ 8, событий ≤ 16 ([ADR-0014](../adr/0014-three-level-event-model.md)).
- Поля `sensitive` не попадают в `payload` интеграционных событий — передаётся только факт изменения ([ADR-0036](../adr/0036-audit-and-sensitive-fields.md)).
- Доменные события в шину автоматически не транслируются. Исключение — стандартные `RecordCreated`, `RecordUpdated`, `RecordDeleted` для каждой сущности ([ADR-0014](../adr/0014-three-level-event-model.md)).
- Публикация — только через порт `EventBus` и transactional outbox; консьюмеры идемпотентны; адаптер Redis Streams (MVP) → NATS JetStream ([ADR-0004](../adr/0004-event-bus-port-with-outbox.md)).
- **Цепочка причинности:** `correlationId` и `causationId` во всех событиях и запросах — для трассировки и обнаружения циклов ([ADR-0014](../adr/0014-three-level-event-model.md)).
- Проекции чужих сущностей обновляются по интеграционным событиям — только между доменными сервисами; внутри сервиса модули читают друг друга через представления `<module>_api` ([ADR-0013](../adr/0013-cross-service-references-via-projections.md), [ADR-0033](../adr/0033-module-api-views-and-shared-connection.md)).
- Контракт: [`events.md`](../contracts/events.md).

## 8.4 Права доступа

- Один инстанс на владельца, разделение организаций и филиалов — правами, а не мультитенантностью ([ADR-0007](../adr/0007-single-instance-acl-based-segregation.md)).
- Слои прав ([ADR-0015](../adr/0015-layered-access-model.md)): роль (действие × сущность, `create` ≠ `edit`); права на поле (просмотр и изменение отдельно, с условием); политики на запись по значениям полей записи и пользователя, отдельно на каждое действие; владение и команды.
- Сочетание: разрешения ролей складываются, явный запрет сильнее (deny overrides). `create` проверяется по новым значениям, `edit` — по текущим и при необходимости новым.
- Политики хранятся в Identity & Access и компилируются в `CompiledPolicy`; SQL из неё строит Record Repository доменного сервиса (условие при выборке), при записи — проверка ([ADR-0015](../adr/0015-layered-access-model.md), [ADR-0020](../adr/0020-record-repository-on-cycle-database.md), [ADR-0034](../adr/0034-access-data-delivery.md)).
- **Доставка данных доступа** ([ADR-0034](../adr/0034-access-data-delivery.md)): access JWT (5 мин) содержит только `sub`, `azp`, `id` ролей и `accessVersion`. Атрибуты пользователя (`branchIds`, `subordinateIds`, поля из Studio) в токен не кладутся — сервисы запрашивают их у Identity & Access по `userId` и кешируют. Кеши политик и атрибутов сбрасываются по `PoliciesChanged` и `UserAccessChanged`; при расхождении `accessVersion` сервис отвечает `401`, клиент обновляет токен.
- Действие сущности — отдельное право роли `action:<name>` со своими политиками. Запись, скрытая политикой, — `404`; невидимое поле не возвращается и не меняется. Код пакета пишет закрытые пользователю поля только через `asSystem()`, такая запись попадает в аудит ([ADR-0015](../adr/0015-layered-access-model.md)).
- Meta убирает недоступное из раскладок, доменный сервис не отдаёт недоступные значения и сужает раскладку для записи через `meta.*`; обеспечивает права **всегда доменный сервис** ([ADR-0028](../adr/0028-layout-separate-from-record-data.md)).
- Контракт: [`access-policy.md`](../contracts/access-policy.md).

## 8.5 Язык выражений

Единое JSON-дерево условий (группы AND/OR, операторы сравнения), совместимое с форматом условий WPS. Используется в правилах Studio, политиках доступа, guard-условиях, вычисляемых полях. Одно выражение транслируется в SQL (фильтрация), исполняется в PHP (проверка при записи) и в JS (UI) ([ADR-0023](../adr/0023-unified-expression-tree.md), [`expression.md`](../contracts/expression.md)). Сложные фильтры Record API (с OR) передаются тем же Expression в `POST /api/v1/{entity}/query`; отдельного языка фильтров нет, простой поиск — `q=` по `searchable` полям ([ADR-0029](../adr/0029-generated-uniform-record-api.md)). Произвольный код в выражениях невозможен ([ADR-0005](../adr/0005-studio-scope-no-code-workflow-external.md)).

## 8.6 Локализация

В метаданных — ключи перевода (`crm_contacts.LBL_SAVE`), а не тексты. Словари поставляются модулями и переопределяются слоями кастомизации; Shell загружает словарь текущего языка. Готовый текст допустим только для значений, созданных в Studio на одном языке. Раскладка от языка не зависит, поэтому кешируется для всех языков одинаково ([ADR-0031](../adr/0031-translation-keys-in-metadata.md), [`common.md`](../contracts/common.md)).

## 8.7 Файлы

Клиент загружает файл в S3/MinIO по presigned URL от File Storage; запись хранит только `fileId`. При выдаче File Storage проверяет права через доменный сервис-владелец записи. Удаление — по `RecordDeleted` и периодической уборкой осиротевших файлов. Бинарные данные не проходят через доменные сервисы и БД ([ADR-0030](../adr/0030-files-via-file-storage.md)).

## 8.8 Версионирование контрактов

Публичный API по semver: JSON Schema метаданных, схемы интеграционных событий (`schemaVersion`), сигнатуры хуков и перехватчиков, стабильные `id` элементов, стандартные `intentType`, REST API. Устаревшее помечается deprecated и удаляется не раньше следующего мажора; схемы событий меняются только добавлением полей ([ADR-0026](../adr/0026-public-contract-versioning.md), [ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md)). Манифест модуля объявляет совместимый диапазон версий платформы, Kernel проверяет его при старте ([ADR-0025](../adr/0025-module-manifest-fail-fast.md)). REST — с версией в пути `/api/v1/` ([ADR-0029](../adr/0029-generated-uniform-record-api.md)). Read-only представления `<module>_api` входят в публичный контракт модуля и версионируются как API ([ADR-0033](../adr/0033-module-api-views-and-shared-connection.md)).

## 8.9 Безопасность

- **Аутентификация:** Identity & Access выдаёт access JWT (5 мин; `sub`, `azp`, `id` ролей, `accessVersion`) и refresh-токен; ключи подписи ротируются и публикуются через JWKS; токен проверяется в Gateway **и** в каждом сервисе. Внешние IdP (OIDC, LDAP, SAML) — плагины ([ADR-0019](../adr/0019-own-identity-provider.md), [ADR-0034](../adr/0034-access-data-delivery.md)). Сервисы-расширения получают токен по OAuth2 client credentials ([ADR-0006](../adr/0006-two-extension-channels.md)).
- **Отзыв доступа:** Gateway держит список отозванных сессий — блокировка пользователя срабатывает сразу; смена ролей и атрибутов — через `accessVersion` (`401` → обновление токена) и SSE-событие «доступ изменён» ([ADR-0034](../adr/0034-access-data-delivery.md), [ADR-0037](../adr/0037-gateway-static-sse-observability.md)).
- **Авторизация на бэке всегда.** Фронтовые проверки (guard-условия, перехватчики, скрытие полей) — только UX ([ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md)); данные защищают хуки и политики доменного сервиса ([ADR-0015](../adr/0015-layered-access-model.md)). Параметры из URL и `front_state` недоверенные ([`routing.md`](../contracts/routing.md)).
- **Изоляция данных модулей:** схема и роль PostgreSQL на модуль, чужие таблицы недоступны физически ([ADR-0003](../adr/0003-postgresql-schema-per-module.md)). Одно соединение на запрос, при входе в API модуля — `SET LOCAL ROLE`; соседние модули сервиса видят только read-only представления `<module>_api` ([ADR-0033](../adr/0033-module-api-views-and-shared-connection.md)).
- **Аудит и чувствительные поля:** журнал аудита — таблица в каждом доменном сервисе, пишется стандартным хуком в той же транзакции; чтение — `GET /api/v1/{entity}/{id}/audit` с проверкой прав на запись; срок хранения настраивается. Поля `sensitive` маскируются в аудите и не уходят в `payload` событий; запись через `asSystem()` помечается идентификатором пакета ([ADR-0036](../adr/0036-audit-and-sensitive-fields.md)).
- **Без кода из UI:** Studio не исполняет произвольный код ([ADR-0005](../adr/0005-studio-scope-no-code-workflow-external.md)).
- **Интеграции** работают от служебных пользователей со своими ролями; права соблюдаются (WPS Bridge — [ADR-0021](../adr/0021-wps-via-bridge-standalone-ui.md)).
- **Файлы** — короткоживущие presigned URL, права проверяет доменный сервис-владелец ([ADR-0030](../adr/0030-files-via-file-storage.md)).

## 8.10 Наблюдаемость

| Сигнал | Реализация |
|---|---|
| Трейсы | OpenTelemetry, экспорт OTLP; `correlationId` = trace context, пробрасывается через Gateway, HTTP SDK, события и WPS Bridge ([ADR-0014](../adr/0014-three-level-event-model.md), [ADR-0018](../adr/0018-http-json-internal-protocol.md)) |
| Метрики | Prometheus: RED (rate, errors, duration) по эндпоинтам; лаг консьюмеров; размер и возраст outbox; длительность окон изменения схемы и длина очереди API-записей |
| Логи | JSON в stdout и OTLP, обязательное поле `correlationId` |
| Здоровье | `/health/live`, `/health/ready` в каждом сервисе (Kernel) |

Kernel пишет только в OTLP и Prometheus-формат, конкретный бэкенд не навязывается. Эталонный стек для Docker Compose и Helm — OpenTelemetry Collector + Grafana (Tempo — трейсы, Loki — логи, Prometheus/Mimir — метрики); рекомендован, но не обязателен ([ADR-0037](../adr/0037-gateway-static-sse-observability.md)).

## 8.11 Обработка ошибок

- Все HTTP-ошибки — RFC 9457 Problem Details ([ADR-0029](../adr/0029-generated-uniform-record-api.md), [`record-api.md`](../contracts/record-api.md)).
- Хук отменяет операцию — транзакция откатывается, клиент получает ошибку с причиной; outbox откатывается вместе с ней ([ADR-0014](../adr/0014-three-level-event-model.md), [ADR-0004](../adr/0004-event-bus-port-with-outbox.md)).
- Перехватчик на фронте возвращает `abort(error)` — Shell показывает ошибку, запрос не уходит. Ошибка или таймаут (3 с) перехватчика `before`/`around` тоже блокирует действие (fail-closed); сбой `after` действие не блокирует (fail-open) ([ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md)).
- Окно изменения схемы: UI-запись (по `azp`) — `503` с problem type `schema-change-in-progress` («технические работы, повторите»); API-запись — очередь, удержание соединения до 10 с, затем `202 Accepted` + `operationId` ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md)).
- Запись, скрытая политикой, — `404`; расхождение `accessVersion` — `401`, клиент обновляет токен ([ADR-0015](../adr/0015-layered-access-model.md), [ADR-0034](../adr/0034-access-data-delivery.md)).
- Межсервисные вызовы — таймауты, ретраи, circuit breaker в SDK ([ADR-0018](../adr/0018-http-json-internal-protocol.md)).
- Несовместимость модулей — сервис не стартует (fail fast, [ADR-0025](../adr/0025-module-manifest-fail-fast.md)).

## 8.12 Идемпотентность

- Консьюмеры интеграционных событий идемпотентны: доставка at-least-once через outbox ([ADR-0004](../adr/0004-event-bus-port-with-outbox.md)); `eventId` — UUID v7 ([ADR-0014](../adr/0014-three-level-event-model.md)). Доменные события — at-most-once, гарантии доставки нет (см. 8.3).
- Ретраи HTTP в SDK ([ADR-0018](../adr/0018-http-json-internal-protocol.md)) безопасны для чтения; для создающих запросов нужен ключ идемпотентности. Формат и место хранения ключа ADR не зафиксированы — открытый вопрос Q7 в [разделе 11](11-risks-and-technical-debt.md).
- Очередь API-записей окна изменения схемы выполняется в исходном порядке, результат каждой операции доступен по `operationId` ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md)).
- `causationId` позволяет распознать повтор и цикл в интеграции с WPS ([ADR-0014](../adr/0014-three-level-event-model.md)).

## 8.13 Канал событий в Shell (SSE)

Gateway держит SSE-канал Gateway → Shell. В MVP по нему приходят события «раскладка изменилась», «операция завершена» (например, отложенная запись из окна изменения схемы с `operationId`) и «доступ изменён». WebSocket не используется: поток событий односторонний ([ADR-0037](../adr/0037-gateway-static-sse-observability.md)).
