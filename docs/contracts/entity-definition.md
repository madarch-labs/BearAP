# Entity Definition — описание сущности

> Статус: черновик v0. Схема: [`entity-definition.schema.json`](entity-definition.schema.json). Пример: [`examples/entity-definition.contact.json`](examples/entity-definition.contact.json).
> Решения: [ADR-0003](../adr/0003-postgresql-schema-per-module.md), [ADR-0010](../adr/0010-entity-definition-separate-from-layout.md), [ADR-0013](../adr/0013-cross-service-references-via-projections.md), [ADR-0016](../adr/0016-studio-fields-as-real-columns.md), [ADR-0017](../adr/0017-layered-metadata-by-stable-id.md), [ADR-0024](../adr/0024-customization-packages.md), [ADR-0030](../adr/0030-files-via-file-storage.md), [ADR-0031](../adr/0031-translation-keys-in-metadata.md), [ADR-0033](../adr/0033-module-api-views-and-shared-connection.md), [ADR-0035](../adr/0035-naming-and-routing.md), [ADR-0036](../adr/0036-audit-and-sensitive-fields.md).

Описание сущности — JSON-документ о составе сущности: поля, типы, связи, индексы, валидации и действия. Им пользуются доменный сервис (хранение, валидация, генерация Record API, компиляция политик) и UI. Как сущность **показывается**, описывают раскладки — это отдельный ресурс ([ADR-0010](../adr/0010-entity-definition-separate-from-layout.md)).

Владелец — Meta. Доменный сервис кеширует описания своих сущностей по `(id, revision)` и обновляет кеш по интеграционному событию `SchemaChanged`.

## 1. Слои и собранный вид

Описание собирается из слоёв (как раскладки, [ADR-0017](../adr/0017-layered-metadata-by-stable-id.md)):

```
module (module.json → entities/*.json)  →  package (пакеты расширений)  →  studio (журнал изменений инстанса)
```

Роль и пользователь **не** являются слоями описания сущности: они влияют только на права и раскладки.

- Каждый слой — патч по стабильным ключам: `name` поля и связи, `id` индекса и валидации, `value` варианта enum.
- Схема описывает **собранный** вид. У каждого элемента есть `layer: { source, sourceId, since }` — какой слой его добавил. Для патча на чужой элемент (например, Studio меняет `label` поля модуля) `layer` элемента не меняется; история изменений — в журнале Studio.
- Слой сущности (`layer` верхнего уровня) — кто создал сущность: модуль, пакет или Studio.
- Формат патчей общий с раскладками и описан в [layout-layers.md](layout-layers.md).

## 2. Верхний уровень

| Ключ | Обяз. | Описание |
|---|---|---|
| `id` | да | `<moduleId>.<entityName>`, например `crm_contacts.contact` ([ADR-0035](../adr/0035-naming-and-routing.md)). Неизменяем, часть публичного контракта; по нему Gateway направляет `/api/v1/{entity}` в сервис-владелец |
| `version` | да | semver описания у слоя-владельца ([ADR-0026](../adr/0026-public-contract-versioning.md)) |
| `revision` | да | монотонная ревизия собранного вида на инстансе; растёт при любом применённом изменении |
| `module`, `domainService` | да | модуль-владелец и доменный сервис |
| `label`, `labelPlural`, `description` | `label` — да | ключи перевода (`TranslationKey`, [ADR-0031](../adr/0031-translation-keys-in-metadata.md)) |
| `storage` | да | `schema` (схема модуля, [ADR-0003](../adr/0003-postgresql-schema-per-module.md)), `table`, `softDelete` (Предложение v0) |
| `layer` | да | источник сущности |
| `recordTitle` | нет | поля для заголовка записи (ссылки, проекции в других сущностях) |
| `ownership` | нет | `ownerField` (поле `relate` на пользователя) и `teamsRelation` (связь на команды) для политик ([access-policy.md](access-policy.md)) |
| `fields` | да | поля (§3) |
| `relations` | нет | связи (§4) |
| `indexes` | нет | индексы (§5) |
| `validations` | нет | валидации (§6) |
| `actions` | нет | кастомные действия — `POST /api/v1/{entity}/{id}/actions/{name}`. Каждое действие — отдельное право роли `action:<name>` ([ADR-0015](../adr/0015-layered-access-model.md), [access-policy.md](access-policy.md)). Пакет добавляет действие к чужой сущности только в своём неймспейсе: `acme_registry.verify` |

### Системные поля (Предложение v0)

Kernel добавляет их в каждую сущность сам; в `fields` они не перечисляются, имена зарезервированы:

| Поле | Тип | Колонка | Описание |
|---|---|---|---|
| `id` | UUID v7 (строка) | `id` PK | генерирует сервер |
| `createdAt`, `updatedAt` | `datetime` | `created_at`, `updated_at` | |
| `createdById`, `updatedById` | `relate` → `platform_iam.user` | `created_by_id`, `updated_by_id` | |
| `rowVersion` | `int` | `row_version` | оптимистическая блокировка: `ETag`/`If-Match` в Record API |
| `deletedAt` | `datetime` | `deleted_at` | только при `storage.softDelete: true` |

## 3. Поля

| Ключ | Описание |
|---|---|
| `name` | **стабильный id поля**, camelCase. Это же ключ в Record API и сегмент пути в Expression (`record.<name>`). Переименование — ломающее изменение |
| `type` | тип из стандартного набора (таблица ниже). Новые типы данных расширения не добавляют: расширения регистрируют только **виджеты** для существующих типов ([ADR-0001](../adr/0001-server-driven-ui-with-mf-extension-registry.md)) |
| `label`, `help` | ключи перевода |
| `column` | имя колонки; по умолчанию `snake_case(name)` |
| `required` | обязательность (`NOT NULL` + проверка в Kernel) |
| `unique` | уникальность (unique-индекс) |
| `readOnly` | не принимается из API; заполняется системой, хуком или вычислением |
| `default` | литерал или `{ "expression": ValueExpression }` (контекст `default`: `user`, `params`, `now`) |
| `length`, `precision`, `scale`, `min`, `max` | ограничения по типу |
| `options` | `enum`/`multienum`: `{ value, label, color?, deprecated? }` |
| `relation` | `relate`: имя связи `manyToOne`, чей FK хранит поле |
| `file` | `file`/`image`: `maxSizeBytes`, `mimeTypes` |
| `currency` | `defaultCurrency`, `allowedCurrencies` |
| `computed` | `{ expression, resultType, stored }` |
| `filterable`, `sortable` | можно ли фильтровать и сортировать по полю в Record API |
| `searchable` | поле участвует в быстром поиске `q=` Record API ([ADR-0029](../adr/0029-generated-uniform-record-api.md), [record-api.md](record-api.md#быстрый-поиск-q)) |
| `sensitive` | чувствительное поле ([ADR-0036](../adr/0036-audit-and-sensitive-fields.md)): значение **не попадает** в `payload` интеграционных событий (передаётся только факт изменения — имя в `changedFields`), в журнале аудита маскируется |
| `pii` | персональные данные: маскирование в логах и экспорте (Предложение v0). Не влияет на события — для этого `sensitive` |
| `layer`, `deprecated` | источник и статус. `deprecated: true` — поле мягко удалено (§7): скрыто, колонка ещё есть |

### Стандартные типы

| Тип | PostgreSQL | Значение в Record API | Примечание |
|---|---|---|---|
| `varchar` | `varchar(length)` | строка | `length` по умолчанию 255 |
| `text` | `text` | строка | не сортируется по умолчанию |
| `int` | `bigint` | число JSON | |
| `decimal` | `numeric(precision, scale)` | **строка** `"1200.50"` | без потери точности |
| `bool` | `boolean` | `true`/`false` | |
| `date` | `date` | `"2026-11-29"` | |
| `datetime` | `timestamptz` | `"2026-11-29T10:15:00Z"` (UTC) | |
| `enum` | `varchar(100)` + CHECK по активным вариантам (Предложение v0) | строка `value` | |
| `multienum` | `text[]` | массив строк | GIN-индекс |
| `relate` | `uuid` | строка id | FK только при `scope: module` |
| `file`, `image` | `uuid` | строка `fileId` | бинарные данные — в File Storage ([ADR-0030](../adr/0030-files-via-file-storage.md)) |
| `email`, `phone` | `varchar(255)`, `varchar(50)` | строка | формат проверяется Kernel; телефон нормализуется в E.164 (Предложение v0) |
| `currency` | `numeric` + `char(3)` (`<column>_amount`, `<column>_currency`) | `{ "amount": "1200.50", "currency": "RUB" }` | Предложение v0 |
| `json` | `jsonb` | любой JSON | не фильтруется в v0 |
| `computed` | колонка `resultType` (если `stored`) или нет колонки | по `resultType` | всегда `readOnly` |

Ключи перевода вариантов enum (`options[].label`) — обычные `TranslationKey`. Для полей и вариантов, созданных в Studio, ключи генерируются в словаре инстанса (`custom.LBL_…`); готовый текст на одном языке допустим по ADR-0031 и определяется типом `TranslationKey` в [common.md](common.md).

### Вычисляемые поля

`computed.expression` — `ValueExpression` ([expression.md](expression.md) §4) с корнем только `record`.

- `stored: true` — значение пересчитывает Kernel при каждой записи (внутри транзакции, после хуков `before`), хранится в колонке, индексируется. `now` запрещён (недетерминированность).
- `stored: false` — вычисляется при чтении: в SQL (подстановкой выражения), если поле `filterable`/`sortable`, иначе в PHP.
- Ссылка на поле через связь в computed: `scope: module` — любое поле цели; `scope: service` — поле, опубликованное в представлении `<module>_api` цели ([ADR-0033](../adr/0033-module-api-views-and-shared-connection.md)); `scope: crossService` — только поле проекции. Циклы computed → computed — ошибка сохранения.

### Имена полей кастомизации ([ADR-0035](../adr/0035-naming-and-routing.md))

Чтобы обновление модуля не сталкивалось с полями инстанса:

- поля Studio начинаются с `x`: `xLoyaltyLevel` (колонка `x_loyalty_level`);
- поля пакета расширения начинаются с `fieldPrefix` пакета из его манифеста: `acmeScore`;
- поле, которое пакет или Studio добавляют к чужой сущности, — колонка в таблице модуля-владельца сущности ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md)). При удалении пакета его колонки остаются до явной очистки (purge, §7);
- модуль не может добавить поле, имя которого начинается с `x` + заглавная буква (Предложение v0). Конфликт имён между модулем и пакетом — ошибка старта (fail fast, [ADR-0025](../adr/0025-module-manifest-fail-fast.md)).

## 4. Связи

| Ключ | Описание |
|---|---|
| `name` | стабильный id связи; это `{link}` в `/relationships/{link}` и сегмент пути в Expression |
| `kind` | `manyToOne`, `oneToMany`, `manyToMany` |
| `target` | id целевой сущности |
| `scope` | `module` (цель в том же модуле), `service` (другой модуль того же доменного сервиса), `crossService` (другой доменный сервис). Вычисляется Meta по манифестам и реестру модулей |
| `targetService` | для `crossService` |
| `field` | `manyToOne`: поле `relate` с id цели |
| `inverseOf` | `oneToMany`: имя `manyToOne` в цели (FK живёт у цели) |
| `inverse` | имя обратной связи у цели, если объявлена |
| `onDelete` | `restrict`, `setNull`, `cascade`, `noAction` |
| `junction` | `manyToMany`: `{ table, fields[] }` — таблица связи в схеме **этой** сущности и поля связи (аналог `meta.relationship` в контракте WPS) |
| `projection` | поля цели, реплицируемые локально — **только для `crossService`** ([ADR-0013](../adr/0013-cross-service-references-via-projections.md), [ADR-0033](../adr/0033-module-api-views-and-shared-connection.md)) |

### Что хранится физически

| `scope` | `manyToOne` | `manyToMany` | Фильтр/сортировка по полям цели |
|---|---|---|---|
| `module` | `uuid` + FK | таблица связи с FK на обе стороны | JOIN (любое поле цели) |
| `service` | `uuid` без FK (таблицы цели недоступны роли БД, [ADR-0003](../adr/0003-postgresql-schema-per-module.md)) | таблица связи с FK только на свою сторону | JOIN по read-only представлению `<module>_api` цели — любое поле, опубликованное в нём |
| `crossService` | `uuid` без FK | то же | только поля `projection` |

**Связь внутри доменного сервиса** (`scope: service`, [ADR-0033](../adr/0033-module-api-views-and-shared-connection.md)):

- модуль-цель публикует read-only представления в схеме `<module>_api` (например, `crm_accounts_api.account`); они входят в его публичный контракт и версионируются как API ([ADR-0026](../adr/0026-public-contract-versioning.md));
- роль модуля-источника имеет на них `SELECT`; Record Repository делает по ним JOIN для фильтров, сортировки, `fields=account.name` и путей Expression `record.account.name`;
- проекций нет: значения читаются из представления в момент запроса, синхронизация не нужна;
- писать в цель можно только через публичный API её модуля (в той же транзакции, [ADR-0012](../adr/0012-module-interaction-within-domain-service.md));
- поле цели, которого нет в представлении `<module>_api`, недоступно (ошибка сохранения выражения, `400` в Record API).

**Проекция** (`projection: [fields]`, только `scope: crossService`):

- для `manyToOne` — колонки `<связь>__<поле>` в таблице сущности (`account__name`, `account__industry`);
- для `manyToMany` — таблица `proj_<связь>` в схеме модуля: `id` цели + поля проекции (Предложение v0); таблица связи хранит только пары id;
- в Expression и Record API поле проекции адресуется как `record.account.name` / `filter[account.name][startsWith]=…` / `fields=account.name`;
- поля проекции только для чтения; тип берётся из описания цели;
- обновление — по интеграционным событиям `recordUpdated`/`recordDeleted` цели ([ADR-0013](../adr/0013-cross-service-references-via-projections.md)); поля цели с `sensitive: true` в событиях не передаются и поэтому в проекцию не включаются ([ADR-0036](../adr/0036-audit-and-sensitive-fields.md));
- при записи id связи (`assignedUserId`) Kernel синхронно запрашивает цель **один раз** (через Record API сервиса-цели) и заполняет проекцию; если цель недоступна — запись принимается, проекция дозаполняется по событию (Предложение v0);
- добавление поля в `projection` запускает фоновую повторную синхронизацию; до её окончания значения `null`;
- `onDelete` для `service`/`crossService` исполняется без FK. Для `crossService` — подписчиком на интеграционное событие `recordDeleted` цели; `restrict` недоступен (Предложение v0). Для `service` — в той же транзакции: Kernel регистрирует для модуля-источника хук `beforeDelete` на сущности-цели, который выполняет `restrict`/`setNull`/`cascade` над записями источника (Предложение v0; на доменных событиях каскад не строится — они at-most-once, [ADR-0014](../adr/0014-three-level-event-model.md)).

`oneToMany` не хранится на этой стороне: это обратная сторона `manyToOne` у цели. Для `oneToMany` в другой модуль/сервис список связанных записей отдаётся через API цели с фильтром по FK.

## 5. Индексы

`{ id, fields[], unique, method, where }`. Поле с `-` — `DESC`. `where` — частичный индекс: `Expression`, транслируемое в SQL, только по `record`. Поле проекции (`crossService`) допустимо (`candidate.stage`); поле цели `scope: service` — нет (оно живёт в чужой таблице).

Индексы создаются `CREATE INDEX CONCURRENTLY` **вне** окна изменения схемы: запись в сущность не блокируется (Предложение v0). Уникальный индекс при наличии дублей не создаётся, изменение Studio завершается ошибкой со списком id конфликтующих записей.

## 6. Валидации

```json
{ "id": "…", "on": ["create","edit"], "when": Expression, "assert": Expression, "message": TranslationKey, "fields": ["…"], "severity": "error" }
```

- Контекст `validation`: `record` = итоговые значения, `old`, `new`, `user`, `params`, `now`; разрешены `changed*`.
- Порядок: встроенные проверки типов и `required`/`unique` → валидации описания → хуки `before` модулей.
- `severity: warning` не блокирует запись, а возвращается в `meta.warnings` ответа (Предложение v0).
- Ошибка — `422` с problem type `validation-failed` и `errors[]: { field, validationId, message }` ([record-api.md](record-api.md)).
- Те же выражения Shell вычисляет в JS для мгновенной подсказки; источник истины — сервер.

## 7. Эволюция схемы

Описание меняется двумя путями, которые сводятся к одному механизму ([ADR-0024](../adr/0024-customization-packages.md)): **миграцией** в модуле/пакете (код) и **из Studio** (изменение пишется в журнал инстанса и экспортируется пакетом кастомизации).

### Что допустимо где

| Изменение | Studio | Миграция модуля/пакета | Окно изменения схемы |
|---|---|---|---|
| Добавить поле (nullable или с `default`) | да | да | да |
| Добавить обязательное поле без `default` в непустую таблицу | нет | да, с заполнением данных в миграции | да |
| Изменить `label`, `help`, порядок/цвет вариантов, `searchable`, `sensitive` | да (патчем на любой слой) | да | нет |
| Добавить вариант enum/multienum | да | да | да (CHECK) |
| Пометить вариант `deprecated` | да | да | нет |
| Удалить вариант | нет (только `deprecated`) | только мажорная версия, с миграцией данных | да |
| Сменить тип **с расширением**: `varchar(100)` → `varchar(255)`, `int` → `decimal`, увеличить `precision` (Предложение v0: также `varchar` → `text`, `enum` → `varchar`) | да | да | да |
| Любая другая смена типа или сужение (длина, точность, `decimal` → `int`, …) | нет | нет: новое поле + перенос данных миграцией кодом + старое поле `deprecated` ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md)) | — |
| Сделать поле обязательным | да, если нет `null` (проверка перед применением) | да | да |
| Снять обязательность, `unique` | да | да | да |
| Добавить `unique`, индекс | да (ошибка при дублях) | да | нет (`CONCURRENTLY`) |
| Добавить/изменить валидацию, `computed` (`stored: false`) | да | да | нет |
| Добавить `computed` `stored: true` | да | да | да + фоновый пересчёт |
| Добавить связь | да | да | да (колонки) |
| Добавить поле в `projection` (`crossService`) | да | да | да (колонки) + фоновая синхронизация |
| Удалить поле или связь, созданные в Studio | да, **мягко**: если на них не ссылаются выражения, политики, раскладки, проекции других сущностей (иначе ошибка со списком ссылок), поле скрывается и помечается `deprecated`; колонка остаётся до очистки | — | нет (колонка не удаляется) |
| Удалить поле или связь модуля | нет (Studio может скрыть в раскладках и запретить правами) | только мажорная версия; сначала `deprecated` минимум на один мажор ([ADR-0026](../adr/0026-public-contract-versioning.md)); удаление тоже мягкое | нет |
| Удалить пакет расширения | — | его поля в чужих сущностях скрываются, колонки остаются до явной очистки | нет |
| Очистка (purge) колонок мягко удалённых полей и удалённых пакетов | явная команда администратора после срока хранения | — | да |
| Переименовать поле (`name`) или сущность (`id`) | нет | нет (добавить новое + перенести данные + `deprecated`) | — |
| Создать сущность | да (`layer.source: studio`; сущность Studio принадлежит псевдомодулю `studio_<service>` выбранного доменного сервиса, таблица — в его схеме, [ADR-0035](../adr/0035-naming-and-routing.md)) | да | нет (новая таблица) |

**Мягкое удаление поля** ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md)): поле получает `deprecated: true`, исчезает из Record API, раскладок, фильтров и событий, данные в колонке сохраняются. Колонку удаляет отдельная очистка после срока хранения; до неё изменение можно откатить. Срок хранения и команда очистки — Предложение v0 (настройка инстанса).

Изменения из Studio применяются сразу, через окно изменения схемы (раскладки, в отличие от полей, идут через черновик → предпросмотр → публикацию). Пакет кастомизации применяется целиком или никак; при конфликте выдаётся отчёт ([ADR-0024](../adr/0024-customization-packages.md)).

### Окно изменения схемы и `SchemaChanged`

Кто что делает ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md)):

| Участник | Роль |
|---|---|
| Studio | инициирует изменение и показывает результат |
| Meta | валидирует изменение, отправляет команду Schema Migrator доменного сервиса-владельца сущности, возвращает результат в Studio |
| Schema Migrator (Kernel доменного сервиса-владельца) | берёт advisory lock, открывает и закрывает окно, выполняет DDL, публикует `SchemaChanged` |

Последовательность:

1. Meta проверяет изменение: схема JSON, ссылки в Expression, трансляция в SQL там, где она обязательна, конфликты имён, проверка данных (дубли, `null`).
2. Meta отправляет команду Schema Migrator в Kernel доменного сервиса-владельца (по реестру модулей, [ADR-0035](../adr/0035-naming-and-routing.md)). Формат команды — внутренний HTTP-вызов ([ADR-0018](../adr/0018-http-json-internal-protocol.md)), Предложение v0.
3. Migrator берёт advisory lock на сущность: DDL применяет один экземпляр, а не каждая реплика.
4. **Migrator открывает окно изменения схемы** для этой сущности. Состояние окна хранится в PostgreSQL и видно всем репликам сервиса. Запись в сущность приостанавливается, чтение работает. UI-запросы на запись получают `503 schema-change-in-progress`, API-запросы ждут до N = 10 с, затем получают `202` (см. [record-api.md](record-api.md#7-окно-изменения-схемы)). UI отличается от API по claim `azp` в access JWT.
5. В одной транзакции PostgreSQL: DDL + новая ревизия описания (`revision + 1`) + запись в outbox события `SchemaChanged`.
6. Коммит. Migrator закрывает окно; запросы из очереди выполняются в исходном порядке по новой ревизии. Запрос, не прошедший валидацию по новой схеме, завершается ошибкой со статусом по `operationId`.
7. Реплики сервиса и другие подписчики получают `SchemaChanged`, сбрасывают кеш описания, перекомпилируют Record API, политики и computed. Meta возвращает результат в Studio.

При ошибке DDL транзакция откатывается целиком (транзакционный DDL — причина выбора PostgreSQL, [ADR-0003](../adr/0003-postgresql-schema-per-module.md)), окно закрывается, ревизия не меняется, Meta возвращает ошибку в Studio.

`SchemaChanged` — интеграционное событие с типом `<entity>.schemaChanged` (конверт и схема payload — в [events.md](events.md#платформенные-события)). Полезная нагрузка (Предложение v0):

```json
{
  "entity": "crm_contacts.contact",
  "fromRevision": 16,
  "toRevision": 17,
  "version": "1.2.0",
  "source": { "source": "studio", "sourceId": "instance", "changeId": "change-0042" },
  "changes": [
    { "op": "addField", "name": "xLoyaltyLevel" },
    { "op": "addIndex", "id": "contactActiveEmail" }
  ],
  "requiresReindex": false
}
```

`changes[].op`: `addField`, `updateField`, `deprecateField` (мягкое удаление), `purgeField` (очистка колонки), `addRelation`, `updateRelation`, `deprecateRelation`, `addIndex`, `removeIndex`, `updateValidations`, `addEntity`, `deprecateEntity`.

Изменения, не требующие DDL (`label`, валидации, `computed` без `stored`), тоже увеличивают `revision` и публикуют `SchemaChanged`, но **без** окна.

## 8. Пример

Полный пример — [`examples/entity-definition.contact.json`](examples/entity-definition.contact.json): контакт CRM со всеми стандартными типами, связями всех видов (в своём модуле; в другом модуле сервиса — `account`, без проекции, через `crm_accounts_api`; в другие сервисы — `assignedUser`, `branch`, `candidate`, `teams`, с проекциями), полями `searchable` и `sensitive`, мягко удалённым полем, полем и индексом из Studio, валидациями на Expression, кастомными действиями модуля и действием пакета в его неймспейсе.

## 9. Открытые вопросы

- Как реплики подтверждают загрузку новой ревизии до приёма запросов из очереди (ADR-0016 фиксирует только хранение состояния окна в PostgreSQL).
- Срок хранения мягко удалённых колонок и форма команды purge.
- Политика `view` цели при JOIN по `<module>_api` для фильтра и сортировки (`filter[account.name]`): применяется ли политика модуля-цели к представлению.
- Соотношение `pii` (Предложение v0) и `sensitive` (ADR-0036): оставить два признака или объединить.
