# Record API — единый REST API записей

> Статус: черновик v0. Спецификация-шаблон: [`record-api.openapi.yaml`](record-api.openapi.yaml) (OpenAPI 3.1).
> Решения: [ADR-0029](../adr/0029-generated-uniform-record-api.md), [ADR-0016](../adr/0016-studio-fields-as-real-columns.md) (окно изменения схемы), [ADR-0014](../adr/0014-three-level-event-model.md) (correlation/causation), [ADR-0015](../adr/0015-layered-access-model.md), [ADR-0021](../adr/0021-wps-via-bridge-standalone-ui.md), [ADR-0030](../adr/0030-files-via-file-storage.md), [ADR-0028](../adr/0028-layout-separate-from-record-data.md) (`meta.*` записи), [ADR-0033](../adr/0033-module-api-views-and-shared-connection.md), [ADR-0034](../adr/0034-access-data-delivery.md) (токен), [ADR-0035](../adr/0035-naming-and-routing.md) (маршрутизация), [ADR-0036](../adr/0036-audit-and-sensitive-fields.md) (аудит).

Kernel генерирует CRUD API для каждой сущности из её описания ([entity-definition.md](entity-definition.md)) по единым правилам. Модули не переопределяют стандартный CRUD: логика меняется хуками, нестандартные операции — действия `POST /{entity}/{id}/actions/{name}`.

`record-api.openapi.yaml` — **шаблон для одной сущности**: `{entity}` и схемы с `x-bearap-template: true` (`Attributes`, `AttributesWrite`, `FieldName`, `LinkName`, `ActionName`) Kernel заменяет сгенерированными из описания сущности. В шаблоне они заполнены по примеру `crm_contacts.contact`. Сгенерированная спецификация каждой сущности публикуется Meta (Предложение v0: `GET /api/v1/meta/openapi/{entity}`).

## 1. Ресурсы

| Метод и путь | Назначение | Право |
|---|---|---|
| `GET /api/v1/{entity}` | список (`filter[…]`, `q=`, `sort`, `fields`, `page`) | `view` (SQL-политика) |
| `POST /api/v1/{entity}/query` | список со сложным фильтром: Expression в теле (§3) | `view` (SQL-политика) |
| `POST /api/v1/{entity}` | создать | `create` + права на поля |
| `GET /api/v1/{entity}/{id}` | одна запись | `view` |
| `PATCH /api/v1/{entity}/{id}` | частично изменить | `edit` + права на поля |
| `DELETE /api/v1/{entity}/{id}` | удалить | `delete` |
| `GET /api/v1/{entity}/{id}/relationships/{link}` | связанные записи | `view` записи и `view` цели |
| `POST /api/v1/{entity}/{id}/relationships/{link}` | связать | `edit` записи (и `edit` цели для `oneToMany`) |
| `DELETE /api/v1/{entity}/{id}/relationships/{link}/{relatedId}` | разорвать связь | то же |
| `GET /api/v1/{entity}/{id}/audit` | журнал аудита записи (§9) | `view` записи |
| `POST /api/v1/{entity}/{id}/actions/{name}` | действие над записью | `action:<name>` |
| `POST /api/v1/{entity}/actions/{name}` | действие над сущностью (`scope: collection`, Предложение v0) | `action:<name>` |
| `GET /api/v1/operations/{operationId}` | статус отложенной операции | автор запроса |

`{entity}` — id сущности как есть (`<module>.<entity>`): `/api/v1/crm_contacts.contact/0193…`. Доменный сервис при старте регистрирует свои модули в Meta; по этому реестру Gateway направляет `/api/v1/{entity}` в сервис-владелец ([ADR-0035](../adr/0035-naming-and-routing.md)).

Интент открытия записи несёт `entity` и `id`, поэтому Shell строит URL `GET /api/v1/{entity}/{id}` сам и запрашивает данные параллельно с раскладкой. `dataSource` раскладки нужен только для нестандартных источников ([ADR-0028](../adr/0028-layout-separate-from-record-data.md)).

Экспорт (`export`) — отдельное право; в v0 экспортом считается `GET` списка с `Accept: text/csv` (Предложение v0), к нему применяется политика `export` вместо `view`.

## 2. Формат документа

Близок к JSON:API, как ждёт WPS:

```json
{
  "data": {
    "type": "crm_contacts.contact",
    "id": "0193a1c2-7f00-7a3e-9c51-2d4f0b1e8a10",
    "attributes": {
      "firstName": "Анна", "lastName": "Смирнова", "status": "active",
      "tags": ["vip"], "isVip": true, "birthDate": "1990-04-12",
      "creditLimit": { "amount": "150000.00", "currency": "RUB" },
      "photo": "0193a1c3-0000-7000-8000-000000000001",
      "accountId": "0193a0ff-…", "account": { "name": "Acme", "industry": "retail" },
      "createdAt": "2026-11-29T10:15:00Z"
    },
    "meta": {
      "rowVersion": 7,
      "readOnlyFields": ["isVip"],
      "hiddenFields": ["passportScan"],
      "allowedActions": ["edit", "action:merge"]
    }
  }
}
```

- `meta` записи сужает для неё права, заданные раскладкой по роли ([ADR-0028](../adr/0028-layout-separate-from-record-data.md), [access-policy.md](access-policy.md#как-meta-использует-политики)): `readOnlyFields` — видимые, но неизменяемые на этой записи поля; `hiddenFields` — поля, скрытые на этой записи условным правом `view` (их нет в `attributes`); `allowedActions` — разрешённые действия (`edit`, `delete`, `action:<name>`). Окончательная проверка — при записи.
- Поле, которое не видно пользователю, не возвращается и не меняется при записи; скрытая политикой запись — `404` ([ADR-0015](../adr/0015-layered-access-model.md)).
- Создание: `{"data": {"attributes": {…}}}`; `type` необязателен, `id` — необязательный клиентский UUID (Предложение v0).
- Изменение: `PATCH` с `{"data": {"attributes": {…}}}` — только присланные поля; `null` очищает поле. `readOnly`-поля и поля связанных записей (`account`) в теле — `400`.
- `id` — UUID v7, генерирует сервер.
- `ETag` = `rowVersion`; `If-Match` на `PATCH`/`DELETE` — оптимистическая блокировка, несовпадение → `412`. Без `If-Match` — «последняя запись побеждает».

### Формат значений

| Тип поля | JSON | Пример |
|---|---|---|
| `varchar`, `text`, `email`, `phone`, `enum` | строка | `"active"` |
| `int` | число | `42` |
| `decimal` | **строка** с точкой | `"1200.50"` |
| `currency` | объект | `{"amount": "1200.50", "currency": "RUB"}` |
| `bool` | `true`/`false` | |
| `date` | ISO 8601 дата | `"2026-11-29"` |
| `datetime` | ISO 8601, **всегда UTC** с `Z` | `"2026-11-29T10:15:00Z"`; на входе принимается любое смещение, сервер приводит к UTC |
| `multienum` | массив строк | `["vip","partner"]` |
| `relate` | строка UUID | |
| `file`, `image` | строка `fileId` | см. §8 |
| `json` | любой JSON | |
| `computed` | по `resultType` | только чтение |
| поля связанной записи | вложенный объект по имени связи | `"account": {"name": "Acme"}` — только если запрошены в `fields`. Источник: свой модуль — JOIN; другой модуль сервиса — представление `<module>_api` ([ADR-0033](../adr/0033-module-api-views-and-shared-connection.md)); другой сервис — проекция |

## 3. Выборка

### Фильтр: `filter[field][op]=value`

```
GET /api/v1/crm_contacts.contact
    ?filter[status][in][]=lead&filter[status][in][]=active
    &filter[account.name][startsWith]=Acme
    &filter[createdAt][greaterOrEqual]=2026-11-01T00:00:00Z
    &filter[birthDate][lessThan]=today-18y
    &filter[phone][isNotEmpty]=true
    &sort=-createdAt,lastName&fields=firstName,lastName,status,account.name
    &page[size]=50&count=1
```

- **Операторы совпадают с [expression.md](expression.md)** — те, что транслируются в SQL: `equals`, `notEquals`, `greaterThan`, `greaterOrEqual`, `lessThan`, `lessOrEqual`, `between`, `notBetween`, `in`, `notIn`, `contains`, `notContains`, `startsWith`, `endsWith`, `containsAny`, `containsAll`, `containsNone`, `isEmpty`, `isNotEmpty`, `isNull`, `isNotNull`. `changed*`, `reportsTo`, `exists` в фильтре недоступны.
- `filter[f]=v` — `equals`.
- Списки и пары (`in`, `notIn`, `contains*`, `between`) — повтором `[]`. Лимит списка — 500 значений.
- Поле — имя поля или поле связанной записи (`account.name`): цель в своём модуле — любое поле; в другом модуле сервиса — поле из его представления `<module>_api`; в другом сервисе — поле `projection`. Иначе → `400`.
- Для дат допустимы относительные даты Expression (`today-18y`, `start_of_month`).
- Каждое условие фильтра — строка Expression; все строки объединяются **AND**, затем с SQL-политикой `view` — тоже AND. Фильтр по полю, недоступному пользователю на просмотр, или по полю с `filterable: false` → `400`.
- Условия с OR и вложенными группами — через `POST /query` (ниже). Отдельного языка фильтров нет ([ADR-0029](../adr/0029-generated-uniform-record-api.md)).
- Типизация берётся из описания поля; значение, не приводимое к типу, → `422`.

### Быстрый поиск: `q=`

`GET /api/v1/crm_contacts.contact?q=смирн` — поиск по полям с `searchable: true` в описании сущности ([ADR-0029](../adr/0029-generated-uniform-record-api.md)). Предложение v0 для деталей:

- совпадение — `contains` без учёта регистра хотя бы в одном `searchable`-поле (OR по полям); с `filter[…]` и политикой `view` объединяется через AND;
- поля, невидимые пользователю, в поиске не участвуют;
- у сущности нет `searchable`-полей → `400`.

### Сложный фильтр: `POST /api/v1/{entity}/query`

Тело — `Expression` ([expression.md](expression.md), [ADR-0023](../adr/0023-unified-expression-tree.md)) в контексте `readPolicy`: группы `and`/`or`/`not`, `exists`, относительные даты. Выражение обязано транслироваться в SQL, иначе `400` с `expression-not-sql-translatable`.

```http
POST /api/v1/crm_contacts.contact/query?sort=-createdAt&fields=firstName,lastName,status&page[size]=50
Content-Type: application/json

{ "logicalOperator": "or", "conditions": [
  { "field": "record.status", "operator": "equals", "value": "lead" },
  { "field": "record.tags", "operator": "containsAny", "value": ["vip"] } ] }
```

- `sort`, `fields`, `page[…]`, `count`, `q`, `filter[…]` передаются в query string, как у `GET`, и объединяются с телом через AND (Предложение v0).
- Ответ — как у `GET` списка. Курсор привязан и к телу запроса.
- Это чтение: `Idempotency-Key` не нужен, окно изменения схемы на него не действует.

### Сортировка: `sort=-createdAt,name`

До 3 полей (Предложение v0; у WPS — 2), `-` — по убыванию. Последним скрытым ключом всегда идёт `id`. По умолчанию `-createdAt`. Сортировка по полям связанной записи (те же правила, что у фильтра) разрешена, по `sortable: false` и недоступным полям — `400`.

### Курсорная пагинация

`page[size]` — 1..200 (по умолчанию 20), `page[after]` — непрозрачный курсор из `meta.nextCursor`. Курсор — keyset по ключам сортировки + `id`, подписан и привязан к `filter`/`sort`; курсор другого запроса → `422`. `meta.nextCursor = null` — страниц больше нет. `count=1` добавляет `meta.total`.

```json
{ "data": [ … ], "meta": { "size": 50, "count": 37, "nextCursor": null, "total": 37 } }
```

### Поля: `fields=`

Список полей через запятую, `id` всегда есть. Без `fields` отдаются все доступные на просмотр поля, кроме `text`/`json` в списках (Предложение v0); поля связанных записей — только если явно запрошены (`account.name`). Мягко удалённые поля (`deprecated`, [ADR-0016](../adr/0016-studio-fields-as-real-columns.md)) не отдаются.

### Связи: `/relationships/{link}`

- `GET` — страница связанных записей с теми же `filter`/`sort`/`fields`/`page`. Политика `view` целевой сущности применяется: для `scope: module` — SQL сервиса; для `scope: service` — через API модуля-цели в том же процессе ([ADR-0012](../adr/0012-module-interaction-within-domain-service.md)); для `scope: crossService` — запрос проксируется в Record API сервиса-цели. Фильтр — по id (для `manyToMany` — по id из таблицы связи; для `oneToMany` — по FK) (Предложение v0). У каждой записи `manyToMany` — `meta.relationship` с полями связи.
- `POST` — `{"data": [{"id": "…", "meta": {"relationType": "colleague"}}]}`, до 100 элементов; идемпотентно: существующая связь обновляет поля связи. Ответ `{"meta": {"linked": [], "updated": [], "notFound": []}}`.
- `DELETE …/{relatedId}` — идемпотентно, `{"meta": {"removed": true|false}}`.
- `manyToOne` меняется `PATCH` поля `relate` (`accountId`), а не через `/relationships`.

## 4. Действия

`POST /api/v1/{entity}/{id}/actions/{name}` с телом `{"params": {…}}`. Право — `action:<name>` со своими политиками ([ADR-0015](../adr/0015-layered-access-model.md)); действие пакета на чужой сущности имеет имя в неймспейсе пакета (`/actions/acme_registry.verify`). Параметры проверяются по `actions[].paramsSchema` и доступны в Expression как `params.*`. Действие с `writes: true` подчиняется окну изменения схемы и идемпотентности так же, как `PATCH`. Ответ — изменённая запись (`data`) или результат действия. Логику действия реализует модуль (обработчик, зарегистрированный в Kernel), но маршрут, авторизация, ошибки и заголовки — единые.

## 5. Ошибки — RFC 9457

Все ошибки — `application/problem+json`:

```json
{
  "type": "https://bearap.dev/problems/validation-failed",
  "title": "Validation failed",
  "status": 422,
  "code": "validationFailed",
  "correlationId": "c-7f1e…",
  "errors": [ { "field": "email", "validationId": "activeNeedsEmailOrPhone", "message": "crm_contacts.ERR_ACTIVE_NEEDS_CONTACT" } ]
}
```

`message` — ключ перевода ([ADR-0031](../adr/0031-translation-keys-in-metadata.md)); `title`/`detail` — для разработчика, на английском.

| `type` (`https://bearap.dev/problems/…`) | Статус | Когда |
|---|---|---|
| `invalid-request` | 400 | синтаксис фильтра/сортировки, неизвестное поле, `readOnly`-поле в теле, фильтр по недоступному полю |
| `expression-not-sql-translatable` | 400 | тело `/query` не транслируется в SQL |
| `unauthorized` | 401 | нет, неверный или истёкший токен; сессия отозвана; `accessVersion` в токене не совпал с версией в кеше сервиса — клиент обновляет токен и повторяет запрос ([ADR-0034](../adr/0034-access-data-delivery.md)) |
| `forbidden` | 403 | нет права на действие |
| `field-not-editable` | 403 | присланное поле недоступно на изменение (`errors[].field`) |
| `not-found` | 404 | записи нет или она скрыта политикой `view` ([ADR-0015](../adr/0015-layered-access-model.md)) |
| `unique-violation` | 409 | нарушена уникальность |
| `restrict-violation` | 409 | удаление запрещено связью `onDelete: restrict` |
| `idempotency-in-progress` | 409 | запрос с тем же `Idempotency-Key` ещё выполняется |
| `precondition-failed` | 412 | `If-Match` не совпал |
| `validation-failed` | 422 | типы, `required`, валидации описания |
| `idempotency-key-reused` | 422 | тот же ключ с другим телом |
| `invalid-cursor` | 422 | курсор другого запроса |
| `schema-change-in-progress` | 503 | UI-клиент (по `azp`), сущность в окне изменения схемы |

## 6. Идемпотентность, корреляция и причинность

**`Idempotency-Key`** принимается на `POST`, `PATCH`, `DELETE` (включая связи и действия):

- результат хранится 24 часа (Предложение v0) на пару (пользователь, ключ) вместе с хешем тела;
- повтор с тем же телом → сохранённый ответ + `Idempotency-Replayed: true`;
- тот же ключ с другим телом → `422 idempotency-key-reused`; пока первый запрос выполняется → `409 idempotency-in-progress`;
- запрос, ушедший в очередь окна изменения схемы, повтором с тем же ключом получает тот же `operationId`.

**`X-Correlation-Id`** — id цепочки причинности. Если клиент не передал, его генерирует Gateway. Возвращается в каждом ответе, попадает в `correlationId` всех событий (`Record*`), логов и исходящих запросов, порождённых этим запросом ([ADR-0014](../adr/0014-three-level-event-model.md)).

**`X-Causation-Id`** — id события или запроса, который вызвал этот запрос. Сервис-расширение (входит по OAuth2 client credentials как служебный пользователь, [ADR-0006](../adr/0006-two-extension-channels.md)), реагирующее на событие, передаёт `eventId` этого события. Событие, порождённое запросом, получает `causationId` = id запроса (Предложение v0: id запроса = `X-Request-Id`, генерирует Gateway). По цепочке обнаруживаются циклы (аналог `wps_origin`); лимиты глубины — 8 для хуков и 16 для событий ([ADR-0014](../adr/0014-three-level-event-model.md), [events.md](events.md)).

## 7. Окно изменения схемы

Окно открывает и закрывает **Schema Migrator** в Kernel доменного сервиса-владельца по команде Meta; его состояние хранится в PostgreSQL и видно всем репликам ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md), [entity-definition.md](entity-definition.md#окно-изменения-схемы-и-schemachanged)). Пока сущность в окне:

- **Чтение** (`GET`, `POST /query`, `/audit`) работает как обычно, по старой ревизии описания.
- **Запись** (`POST`, `PATCH`, `DELETE`, связи, действия с `writes: true`) в эту сущность:

| Клиент | Поведение |
|---|---|
| UI (Shell) | сразу `503` + `Retry-After`, problem type `schema-change-in-progress`; Shell показывает «технические работы, повторите» и может повторить сам |
| API (интеграции, сервисы-расширения, WPS Bridge) | запрос ставится в очередь в PostgreSQL; соединение держится до **N = 10 с**. Окно закрылось вовремя — обычный ответ (`200`/`201`/`204`). Не закрылось — `202 Accepted` + `Location: /api/v1/operations/{operationId}` + тело `Operation` со статусом `queued` |

- **N = 10 с** ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md)). Клиент может уменьшить ожидание `Prefer: wait=<сек>` или сразу получить `202` через `Prefer: respond-async` (RFC 7240, Предложение v0).
- **UI отличается от API** по claim `azp` в access JWT: `azp` = клиент Shell — UI, остальные клиенты — API ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md), [ADR-0034](../adr/0034-access-data-delivery.md)).
- Очередь выполняется **в исходном порядке**. Запрос, не прошедший валидацию по новой схеме, завершается ошибкой: `Operation.status = failed`, `problem` — тот же problem details, что получил бы синхронный клиент.
- Результат: `GET /api/v1/operations/{operationId}` (`queued` → `running` → `succeeded`/`failed`, при успехе `result.status` и `result.body`) и интеграционное событие `<entity>.operationCompleted` (конверт и payload — [events.md](events.md#платформенные-события)). Shell получает «операция завершена» по SSE-каналу Gateway ([ADR-0037](../adr/0037-gateway-static-sse-observability.md)). Операция видна только её автору и хранится 24 часа (Предложение v0).

```json
HTTP/1.1 202 Accepted
Location: /api/v1/operations/0193a1d0-…
Retry-After: 5

{ "data": { "id": "0193a1d0-…", "status": "queued", "entity": "crm_contacts.contact", "method": "PATCH",
            "path": "/api/v1/crm_contacts.contact/0193a1c2-…", "createdAt": "2026-11-29T10:15:00Z" } }
```

## 8. Файлы

Поле `file`/`image` хранит только `fileId` ([ADR-0030](../adr/0030-files-via-file-storage.md)):

1. Клиент запрашивает у File Storage presigned URL и загружает файл напрямую в S3/MinIO (API File Storage — отдельный контракт).
2. Клиент передаёт `fileId` в `POST`/`PATCH` записи: `"photo": "0193a1c3-…"`. Kernel проверяет, что файл существует, загружен этим пользователем, ещё не привязан к другой записи и подходит под `file.maxSizeBytes`/`mimeTypes`; иначе `422`.
3. При чтении отдаётся `fileId` (для невидимого поля — не отдаётся). Скачивание — через File Storage, который спрашивает у доменного сервиса право `view` пользователя на запись и поле (Предложение v0: внутренний вызов `GET /internal/v1/{entity}/{id}/files/{fileId}` → `204`/`403`).
4. `null` в поле отвязывает файл; осиротевшие файлы удаляет периодическая уборка, файлы удалённой записи — обработчик интеграционного события `<entity>.recordDeleted`.

## 9. Журнал аудита

`GET /api/v1/{entity}/{id}/audit` — история изменений записи ([ADR-0036](../adr/0036-audit-and-sensitive-fields.md), [ADR-0029](../adr/0029-generated-uniform-record-api.md)).

- Журнал — таблица в каждом доменном сервисе; его пишет стандартный хук Kernel в той же транзакции, что и изменение. Срок хранения настраивается.
- Право — `view` записи (скрытая запись → `404`). Поля, невидимые пользователю, в записях журнала не показываются (Предложение v0).
- Поля с `sensitive: true` маскируются: видно, что поле изменилось, но не значения.
- Записи, сделанные кодом пакета через `asSystem()`, помечены идентификатором пакета.
- Пагинация — курсорная, как у списка (`page[size]`, `page[after]`), порядок — от новых к старым (Предложение v0).

Формат записи журнала (Предложение v0):

```json
{ "data": [ {
    "id": "0193a1d4-…", "occurredAt": "2026-11-29T10:15:00Z", "operation": "update",
    "actor": { "userId": "0192f0aa-…", "type": "user", "packageId": null },
    "correlationId": "c-7f1e…",
    "changes": [
      { "field": "status", "from": "lead", "to": "active" },
      { "field": "passportScan", "masked": true }
    ] } ],
  "meta": { "size": 20, "count": 1, "nextCursor": null } }
```

`operation`: `create`, `update`, `delete`, `action:<name>`.

## 10. Совместимость с WPS

WPS ждёт API CRM «контракта 2.0» (`doc/ru/04-operations/crm-integration.md` в WPS). Record API специально близок к нему, а оставшиеся различия переводит **WPS Bridge** ([ADR-0021](../adr/0021-wps-via-bridge-standalone-ui.md)) — WPS не меняется.

| Что ждёт WPS | Record API | Что делает WPS Bridge |
|---|---|---|
| Базовый адрес `{CRM_API_BASE_URL}/api/v{N}` (по умолчанию `/api/v8`) | `/api/v1` | Bridge сам публикует API по адресу `…/api/v8/` |
| `{module}` — `^[A-Za-z][A-Za-z0-9_]*$`, например `Contacts` | `{entity}` = `crm_contacts.contact` (с точкой — WPS отвергнет) | таблица псевдонимов ([ADR-0035](../adr/0035-naming-and-routing.md)): `Contacts` → `crm_contacts.contact` (по умолчанию `crm_contacts__contact`, Предложение v0); `GET {base}/modules` отдаёт справочник |
| `X-Auth-Key = ключ . gmdate("Y.m.d H")` | `Authorization: Bearer <JWT>` | проверяет `X-Auth-Key` (текущий и предыдущий час), ходит в Gateway от служебного пользователя со своими ролями — права соблюдаются |
| `PUT {base}/{module}/{id}` с изменёнными полями | `PATCH` | `PUT` → `PATCH` (WPS шлёт только изменённые поля) |
| `DELETE` → `200 {"meta": {"deleted": true}}`, нет записи → `404` | `204` / `404` | переписывает ответ |
| bool `1`/`0` | `true`/`false` | в обе стороны |
| datetime `Y-m-d H:i:s` UTC, date `Y-m-d` | ISO 8601 UTC `…T…Z`, `YYYY-MM-DD` | в обе стороны (в событиях тоже) |
| decimal — строка/число с точкой | строка | без изменений; `currency` → два поля `<name>` (сумма) и `<name>Currency` (Предложение v0) |
| multienum — массив или `^a^,^b^` | массив | отдаёт массив (WPS `cast: list` его принимает) |
| `filter[f][op]`: `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `like`, `in`, `nin`, `null`, `notnull` | операторы Expression | `eq`→`equals`, `neq`→`notEquals`, `gt/gte/lt/lte`→`greaterThan/greaterOrEqual/lessThan/lessOrEqual`, `in`→`in`, `nin`→`notIn`, `null`→`isNull`, `notnull`→`isNotNull`, `like 'x%'`→`startsWith`, `like '%x'`→`endsWith`, `like '%x%'`→`contains`, прочие шаблоны `like` → `422` |
| `eq ''` = «пусто или NULL» | `equals ''` — только пустая строка | `eq ''` → `isEmpty` |
| `size`/`page[size]` до `max_page_size`, `page[after]`, `count=1` | то же | без изменений |
| `meta.next_cursor`, `meta.total` | `meta.nextCursor`, `meta.total` | переименовывает |
| `sort` до 2 полей, по умолчанию `date_entered` | до 3, по умолчанию `-createdAt` | без изменений; системные имена SuiteCRM (`date_entered`, `date_modified`, `assigned_user_id`) → `createdAt`, `updatedAt`, `assignedUserId` |
| `GET {base}/capabilities` (contract 2.0) | — | Bridge отвечает сам: `filter_operators`, `filter_nin`, `sort`, `cursor_pagination`, `fields`, `count`, `delete`, `relationships`, `relationship_fields`, `event_v2`, `delete_events`, `origin_headers` |
| Ошибки `{"errors": [{status, title, detail}]}` | RFC 9457 | переводит; `503 schema-change-in-progress` и `202` см. ниже |
| Заголовки `X-WPS-Execution-Id`, `X-WPS-Process-Id`, `X-WPS-Depth` | `X-Correlation-Id`, `X-Causation-Id` | `X-Causation-Id` = `wps:<execution_id>`; `X-Correlation-Id` — из исходного события; `X-WPS-*` сохраняются в контексте запроса и возвращаются в события как `wps_origin` |
| `/relationships/{link}`, `meta.relationship` | то же | без изменений; поля связи camelCase |
| События в Redis Stream `crm_events`: плоский объект + `module`, `id`, `event_type`, `before`, `changed_fields`, `wps_event_version: 2` | интеграционные `RecordCreated`/`RecordUpdated`/`RecordDeleted` | Bridge подписан на `Record*` и публикует в стрим WPS в формате v2 с переводом значений (bool, даты) |
| Повтор шага на `5xx`, `4xx` — невосстановимая ошибка | `202` в окне изменения схемы | Bridge не отдаёт WPS `202`: опрашивает `/operations/{id}` в пределах своего таймаута и возвращает итог; не дождался — `503`, и WPS повторит шаг (`ACTION_RETRY_MAX`). Повтор безопасен: Bridge передаёт `Idempotency-Key` = `wps:<X-WPS-Execution-Id>:<sha256 метода, пути и тела>` (Предложение v0) |

Права служебного пользователя Bridge задаются обычной ролью с `system: true` ([access-policy.md](access-policy.md)); все политики, включая политики на поля, к нему применяются. Поля `sensitive` Bridge в событиях не получает ([events.md](events.md)).

## 11. Открытые вопросы

- Детали `q=` (оператор совпадения, полнотекстовый индекс) и форма тела `/query` (только Expression или объект с `sort`/`fields`) — сейчас Предложение v0.
- Формат записи журнала аудита и видимость в нём полей, скрытых правами.
- Problem type для `401` при рассинхроне `accessVersion` (отдельный тип или общий `unauthorized`).
