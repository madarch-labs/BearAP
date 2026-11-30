# События: Hook, Domain Event, Integration Event

Версия контракта: **0.1.0** (черновик, ADR-0026). Схема конверта интеграционного события: [`events.schema.json`](events.schema.json). Пример: [`examples/event.record-updated.json`](examples/event.record-updated.json).

Основание: [ADR-0014](../adr/0014-three-level-event-model.md) (три уровня), [ADR-0004](../adr/0004-event-bus-port-with-outbox.md) (порт `EventBus`, outbox, Redis Streams → NATS JetStream), [ADR-0006](../adr/0006-two-extension-channels.md), [ADR-0012](../adr/0012-module-interaction-within-domain-service.md), [ADR-0021](../adr/0021-wps-via-bridge-standalone-ui.md) (WPS Bridge), [ADR-0026](../adr/0026-public-contract-versioning.md), [ADR-0008](../adr/0008-swooleapp-framework.md), [ADR-0015](../adr/0015-layered-access-model.md) (`asSystem()`), [ADR-0016](../adr/0016-studio-fields-as-real-columns.md) (`SchemaChanged`), [ADR-0034](../adr/0034-access-data-delivery.md) (`PoliciesChanged`, `UserAccessChanged`), [ADR-0036](../adr/0036-audit-and-sensitive-fields.md) (аудит, `sensitive`), [ADR-0037](../adr/0037-gateway-static-sse-observability.md) (SSE). Регистрация обработчиков — в [`module.json`](module-manifest.md). **«Предложение v0»** — деталь, которой нет в ADR.

## Обзор

| | Hook | Domain Event | Integration Event |
|---|---|---|---|
| Когда | Внутри операции, синхронно, **в транзакции** | После коммита | После коммита, асинхронно |
| Где | Процесс доменного сервиса | Процесс доменного сервиса | Через `EventBus` (шину) |
| Кто подписан | Модули и пакеты расширений своего сервиса | Модули и пакеты своего сервиса | Другие сервисы, сервисы-расширения (consumer group), WPS Bridge, модули своего сервиса |
| Может изменить операцию | Да: изменить данные, отменить с ошибкой | Нет | Нет |
| Контракт | Сигнатура PHP-интерфейса (публичный API, ADR-0026) | PHP-класс события (внутренний API сервиса) | JSON Schema с `schemaVersion` (публичный API) |
| Гарантия доставки | Выполняется всегда в рамках операции | **At-most-once** ([ADR-0014](../adr/0014-three-level-event-model.md)) | At-least-once (outbox) |

Domain Event **не транслируются** в шину автоматически. Исключение — стандартные `recordCreated`, `recordUpdated`, `recordDeleted` каждой сущности: их Kernel публикует сам (ADR-0014).

Во всех хуках, событиях и исходящих запросах передаются `correlationId` и `causationId` (цепочка причинности).

**Правило выбора уровня** ([ADR-0014](../adr/0014-three-level-event-model.md)): побочный эффект, который нельзя потерять, делается хуком в транзакции или интеграционным событием через outbox. Доменное событие может потеряться, если процесс упадёт после коммита.

**Синхронных webhook из платформы во внешние сервисы в MVP нет** ([ADR-0006](../adr/0006-two-extension-channels.md)). Синхронная логика пишется только пакетом внутри процесса (хуки). «Синхронные вызовы» сервиса-расширения — это его вызовы к платформе (Record API, действия). Сервисы-расширения читают шину через consumer group по документированному протоколу (SDK для PHP и TS) и аутентифицируются по OAuth2 client credentials как служебные пользователи. HTTP-доставка событий (webhook delivery) — после MVP.

---

## 1. Hook

Синхронная точка расширения внутри операции над записью. Регистрация — `backend.hooks[]` в `module.json`.

### Стандартные точки

Порядок для `create`/`update` (одна транзакция):

```
beforeValidate → [Kernel: типы, required, права на поля] → validate → beforeSave → [Kernel: computed stored, INSERT/UPDATE] → afterSave → [Kernel: журнал аудита, outbox Record*] → COMMIT → Domain Events
```

Для `delete`:

```
beforeDelete → [Kernel: DELETE, каскады связей] → afterDelete → [Kernel: журнал аудита, outbox recordDeleted] → COMMIT → Domain Events
```

| Точка | Может менять `record` | Может отменить | Может писать другие записи | Назначение |
|---|---|---|---|---|
| `beforeValidate` | да | да | нет (Предложение v0) | Нормализация, значения по умолчанию, вычисления до валидации. |
| `validate` | нет | только через ошибки валидации | нет | Добавить ошибки полей. Все `validate`-хуки выполняются до конца; если есть ошибки — операция отменяется с `422` и всеми ошибками сразу. |
| `beforeSave` | да | да | да (в той же транзакции) | Последние изменения данных, проверки, которым нужны другие записи, блокировки. |
| `afterSave` | нет | да (откат всей транзакции) | да (в той же транзакции) | Связанные изменения: обновить другие записи, проекции, свои таблицы. Запись уже имеет `id`. |
| `beforeDelete` | — | да | да | Запрет удаления, подготовка каскада. |
| `afterDelete` | — | да (откат) | да | Очистка связанных данных своего модуля. |

Права на запись и поля (ADR-0015) Kernel проверяет до `beforeValidate` (по текущему состоянию) и после `beforeSave` (по новым значениям): хук не может «протащить» изменение поля, на которое у пользователя нет права. Поле, закрытое пользователю, код пакета пишет **только явным** `HookContext::asSystem()` ([ADR-0015](../adr/0015-layered-access-model.md)); такая запись попадает в журнал аудита с идентификатором пакета ([ADR-0036](../adr/0036-audit-and-sensitive-fields.md)). Какие права действуют под `asSystem()` (служебный пользователь модуля или без проверок) — Предложение v0: права служебного пользователя модуля.

Журнал аудита пишет стандартный хук Kernel в той же транзакции, что и изменение ([ADR-0036](../adr/0036-audit-and-sensitive-fields.md)); чтение — `GET /api/v1/{entity}/{id}/audit` ([record-api.md](record-api.md)).

Модуль может объявить собственные точки (`extensionPoints.provides.hooks`, например `crm_contacts.contact.beforeConvert`) — они вызываются из его кода через `HookDispatcher` и подчиняются тем же правилам приоритетов.

### Сигнатура (псевдокод PHP)

```php
namespace BearAP\Kernel\Hook;

enum HookPoint: string {
    case BeforeValidate = 'beforeValidate';
    case Validate       = 'validate';
    case BeforeSave     = 'beforeSave';
    case AfterSave      = 'afterSave';
    case BeforeDelete   = 'beforeDelete';
    case AfterDelete    = 'afterDelete';
}

enum Operation: string { case Create = 'create'; case Update = 'update'; case Delete = 'delete'; }

/** Регистрируется в module.json: backend.hooks[].handler */
interface RecordHook
{
    /**
     * Не возвращает значение. Чтобы отменить операцию — $ctx->abort(...).
     * Любое необработанное исключение = отмена операции (500, откат транзакции).
     */
    public function __invoke(HookContext $ctx): void;
}

final class HookContext
{
    public readonly HookPoint $point;
    public readonly Operation $operation;
    public readonly string $entity;                 // 'crm_contacts.contact'
    public readonly ?RecordSnapshot $before;         // null для create; неизменяемый
    public readonly MutableRecord $record;           // set()/get(); set() разрешён только в beforeValidate и beforeSave
    public readonly ValidationErrors $errors;        // add(field, TranslationKey $code, array $params = []) — только в validate
    public readonly Actor $actor;                    // userId, type: user|service
    public readonly Trace $trace;                    // correlationId, causationId, baggage
    public readonly Transaction $tx;                 // текущая транзакция (ADR-0012)
    public readonly RecordRepository $records;       // доступ к записям с правами actor (или asSystem())

    /** Отменить операцию: RFC 9457 problem; транзакция откатывается. */
    public function abort(Problem $problem): never;

    /** Изменённые поля относительно $before (для update). */
    public function changedFields(): array;

    /** Явно выполнить следующее действие от имени системы (ADR-0015): можно писать поля, закрытые пользователю.
     *  Запись попадает в аудит с идентификатором пакета (ADR-0036). */
    public function asSystem(): HookContext;
}

final class Problem   // RFC 9457
{
    public function __construct(
        public readonly string $type,       // 'https://bearap.dev/problems/acme_fns_check/contact-blocked'
        public readonly string $title,      // TranslationKey: 'acme_fns_check.ERR_CONTACT_BLOCKED'
        public readonly int $status = 422,
        public readonly array $params = [], // параметры перевода, детали
    ) {}
}
```

### Приоритеты и порядок

- `priority` 0–1000, по умолчанию 500. **Меньше — раньше.**
- При равном `priority` — порядок загрузки модулей ([module-manifest.md](module-manifest.md#порядок-загрузки)): владелец сущности раньше пакетов, которые от него зависят.
- Первый `abort()` прерывает цепочку; последующие хуки этой точки не вызываются (кроме `validate`, где ошибки собираются со всех).
- Рекомендуемые диапазоны (Предложение v0): 0–199 — нормализация владельца; 200–799 — бизнес-логика пакетов; 800–1000 — побочные эффекты (обновление связанных записей).

### Вложенность и циклы

Хук может сохранять другие записи — их хуки выполняются в той же транзакции. `causationId` вложенной операции = id внешней операции. Глубина цепочки хуков — не больше **8** ([ADR-0014](../adr/0014-three-level-event-model.md)); превышение — `abort` с проблемой `bearap.kernel.hookDepthExceeded`. Повторное сохранение той же записи внутри её собственной цепочки хуков запрещено (`bearap.kernel.hookReentry`).

### Чего хук делать не должен

- Ходить в другие доменные сервисы синхронно внутри транзакции (держит транзакцию и соединение). Для этого — Integration Event или действие после коммита.
- Публиковать в шину напрямую. Только `EventPublisher::publish()` — запись в outbox в той же транзакции.

---

## 2. Domain Event

Сообщение о свершившемся факте **внутри** доменного сервиса. Отправляется после коммита; изменить операцию нельзя.

```php
namespace BearAP\Kernel\Event;

interface DomainEvent
{
    public function trace(): Trace;          // correlationId, causationId
}

/** Стандартные доменные события Kernel для каждой сущности */
final class RecordCreated implements DomainEvent { /* entity, id, record, actor, trace */ }
final class RecordUpdated implements DomainEvent { /* entity, id, record, before, changedFields, actor, trace */ }
final class RecordDeleted implements DomainEvent { /* entity, id, before, actor, trace */ }

interface DomainEventListener
{
    public function __invoke(DomainEvent $event): void;
}

interface DomainEventRecorder   // доступен в хуках и сервисах модуля
{
    /** Событие будет отправлено подписчикам только после успешного коммита. */
    public function record(DomainEvent $event): void;
}
```

- Подписки — `backend.subscriptions.domainEvents[]` (`event` — класс события или `<entity>.recordCreated|recordUpdated|recordDeleted`).
- Подписчики — модули и пакеты **того же** доменного сервиса. Класс события — API модуля для соседей (ADR-0012), не публичный контракт платформы.
- Порядок — `priority` (меньше — раньше), затем порядок загрузки.
- Выполнение (Предложение v0): после коммита в том же корутинном контексте запроса, до отправки ответа; каждый подписчик изолирован — исключение логируется с `correlationId`, остальные подписчики выполняются, ответ клиенту не меняется. Каждый подписчик работает в своей транзакции.
- Гарантия — **at-most-once** ([ADR-0014](../adr/0014-three-level-event-model.md)): если процесс упал между коммитом и отправкой, событие потеряно. Всё, что должно выполниться гарантированно, делается хуком в транзакции (`afterSave`) или через Integration Event (outbox). Поэтому на доменных событиях не строятся каскады связей, проекции и аудит.

---

## 3. Integration Event

Публичный контракт для других сервисов и интеграций. Публикуется только через порт `EventBus` и transactional outbox (ADR-0004).

### Конверт

```json
{
  "eventId": "01936f2e-8a4b-7c3d-9e21-5f6a7b8c9d0e",
  "type": "crm_contacts.contact.recordUpdated",
  "schemaVersion": "1.0.0",
  "occurredAt": "2026-11-29T09:41:07.512Z",
  "producer": { "service": "crm", "module": "crm_contacts", "version": "1.4.0" },
  "correlationId": "01936f2e-7d10-7a00-8b00-1c2d3e4f5a6b",
  "causationId": "01936f2e-7d10-7a00-8b00-1c2d3e4f5a6b",
  "actor": { "userId": "0192f0aa-1111-7222-8333-444455556666", "type": "user" },
  "partitionKey": "crm_contacts.contact:0192f1b4-9c3e-7d21-a4f5-6b7c8d9e0f12",
  "sequence": 184467,
  "baggage": {},
  "payload": { "id": "...", "entity": "crm_contacts.contact", "record": { }, "before": { }, "changedFields": ["phone", "status"] }
}
```

| Поле | Обязательно | Описание |
|---|---|---|
| `eventId` | да | UUID v7 ([ADR-0014](../adr/0014-three-level-event-model.md)). Ключ идемпотентности. |
| `type` | да | `<moduleId>.<entityName>.<eventName>` или `<moduleId>.<eventName>`. См. «Именование типов». |
| `schemaVersion` | да | semver схемы `payload` этого `type`. |
| `occurredAt` | да | Время факта (коммита), RFC 3339 UTC. |
| `producer` | да | `{ service, module, version, instance? }`. |
| `correlationId` | да | Id исходной операции; один на всю цепочку причинности. |
| `causationId` | да | Id непосредственной причины: HTTP-запрос, запуск cron, `eventId` обработанного события. |
| `actor` | да | `{ userId, type: user\|service, serviceName? }` — от чьего имени произошло изменение. |
| `partitionKey` | для `Record*` | `<entity>:<id>`. Порядок гарантируется в пределах ключа. Предложение v0. |
| `sequence` | нет | Номер строки outbox сервиса-производителя. Предложение v0. |
| `baggage` | нет | Пары, которые Kernel проносит по всей цепочке без изменений (как W3C Baggage). Предложение v0. |
| `payload` | да | Данные события; схема — по `type` + `schemaVersion`. |

### Именование типов

Предложение v0: **всегда полный тип** `<entity>.<eventName>` — `crm_contacts.contact.recordUpdated`, а сущность дополнительно указывается в `payload.entity`. Это даёт:

- маршрутизацию и подписку по subject без разбора payload (`*.*.recordUpdated` — все обновления всех сущностей, `crm_contacts.contact.*` — всё о контактах);
- независимое версионирование `schemaVersion` для каждого типа.

Общего типа `recordUpdated` без сущности нет; консьюмер, которому нужны «все Record*», подписывается шаблоном.

Пользовательские события модуля: `crm_contacts.contact.converted`, `crm_deals.dealWon`. `eventName` — camelCase, факт в прошедшем времени.

### Payload стандартных событий записи

| Тип | `record` | `before` | `changedFields` |
|---|---|---|---|
| `<entity>.recordCreated` | состояние после создания | `null` | поля, заданные при создании (непустые) |
| `<entity>.recordUpdated` | состояние после | состояние до | изменённые поля (≥ 1) |
| `<entity>.recordDeleted` | `null` | последнее состояние | `[]` |

Общие поля: `id`, `entity`, `entityRevision?` (revision описания сущности, Предложение v0). Значения полей — в том же формате, что отдаёт Record API (ADR-0029). Если запись не изменилась (UPDATE без фактических изменений), `recordUpdated` не публикуется.

**Чувствительные поля** ([ADR-0036](../adr/0036-audit-and-sensitive-fields.md)): поля с `sensitive: true` в описании сущности **не попадают** в `record` и `before`. Передаётся только факт изменения — имя поля в `changedFields`. Консьюмер, которому нужно значение, читает его через Record API с правами своего служебного пользователя. Признак `pii` на события не влияет. Мягко удалённые (`deprecated`) поля в payload не включаются. В [примере](examples/event.record-updated.json) поле `internalRating` — `sensitive`: оно есть в `changedFields`, но не в `record` и `before`.

### Платформенные события

Интеграционные события платформы используют тот же конверт и те же правила именования, что события модулей. Схемы payload — `$defs` в [`events.schema.json`](events.schema.json); схема проверяет payload по `type`.

| Событие | `type` | Производитель (`producer`) | `partitionKey` | Кто подписан | Решение |
|---|---|---|---|---|---|
| `SchemaChanged` | `<entity>.schemaChanged` | Schema Migrator в Kernel доменного сервиса-владельца; `producer.module` — модуль-владелец сущности | `<entity>` | реплики сервиса-владельца и другие доменные сервисы (кеш описаний, проекции) | [ADR-0016](../adr/0016-studio-fields-as-real-columns.md), [entity-definition.md](entity-definition.md#окно-изменения-схемы-и-schemachanged) |
| `PoliciesChanged` | `platform_iam.policiesChanged` | Identity & Access | `platform_iam.policies` | доменные сервисы (кеш `CompiledPolicy`) | [ADR-0034](../adr/0034-access-data-delivery.md) |
| `UserAccessChanged` | `platform_iam.userAccessChanged` | Identity & Access | `platform_iam.user:<userId>` | доменные сервисы (кеш атрибутов пользователя), Gateway (SSE «доступ изменён») | [ADR-0034](../adr/0034-access-data-delivery.md) |
| `OperationCompleted` | `<entity>.operationCompleted` | Kernel доменного сервиса, выполнивший отложенную операцию | `<entity>:<recordId>` или `<entity>` | автор запроса (сервис-расширение, интеграция), Gateway (SSE «операция завершена») | [ADR-0016](../adr/0016-studio-fields-as-real-columns.md), [record-api.md](record-api.md#7-окно-изменения-схемы) |

Конкретные строки `type` (`<entity>.schemaChanged`, `platform_iam.*`) и состав payload — Предложение v0, по общим правилам именования выше.

Payload (Предложение v0):

- **`SchemaChanged`** — `{ entity, fromRevision, toRevision, version, source, changes[], requiresReindex }`, пример — в [entity-definition.md](entity-definition.md#окно-изменения-схемы-и-schemachanged).
- **`PoliciesChanged`** — `{ policyVersion, roleIds[], entities[] }`: новая версия политик, изменённые роли и затронутые сущности. Подписчик сбрасывает кеш `CompiledPolicy` для этих сущностей (или весь, если `entities` пуст).
- **`UserAccessChanged`** — `{ userId, accessVersion, reason }`, `reason`: `rolesChanged`, `attributesChanged`, `blocked`, `sessionRevoked`. Подписчик сбрасывает кеш атрибутов пользователя и запоминает `accessVersion`: токен со старой версией получает `401` ([ADR-0034](../adr/0034-access-data-delivery.md)).
- **`OperationCompleted`** — `{ operationId, entity, status, method, path, recordId?, resultStatus?, problemType? }`; `status`: `succeeded` или `failed`. Тело результата не передаётся — его отдаёт `GET /api/v1/operations/{operationId}` автору. `actor` конверта — автор запроса.

Shell получает часть этих событий через SSE-канал Gateway → Shell: «раскладка изменилась», «операция завершена», «доступ изменён» ([ADR-0037](../adr/0037-gateway-static-sse-observability.md), §6).

### Схемы и версии: только добавление

- `schemaVersion` относится к `payload` конкретного `type`. Конверт версионируется вместе с этим контрактом.
- Минор/патч: **только добавление** необязательных полей (ADR-0026). Нельзя удалять, переименовывать, менять тип и смысл поля, делать поле обязательным, сужать enum.
- Консьюмеры обязаны игнорировать неизвестные поля и неизвестные значения enum (обрабатывать как «другое»).
- Ломающее изменение (Предложение v0): новый мажор `schemaVersion`; производитель публикует **оба** мажора параллельно (два сообщения с разными `eventId`, одинаковым `correlationId`) минимум до следующего мажора платформы; консьюмер объявляет свой мажор в `events.consumes` (`^1.0.0`), транспорт доставляет только подходящий.
- Для Record* схема `record` выводится из описания сущности: добавление поля — минор; удаление/переименование поля сущности — ломающее изменение `recordUpdated` этой сущности.
- CI-проверка `bear events:check` сравнивает схемы с предыдущим релизом и падает на неаддитивных изменениях.

### Outbox

Предложение v0 (детали реализации порта ADR-0004):

- Таблица `bearap_kernel.event_outbox` в базе доменного сервиса. Модули пишут в неё в той же транзакции, что и данные; роли модулей имеют только `INSERT` (ADR-0003).

  | Колонка | Тип | Описание |
  |---|---|---|
  | `seq` | `bigserial` PK | Порядок публикации; уходит в `sequence`. |
  | `event_id` | `uuid` UNIQUE | `eventId`. |
  | `type` | `text` | |
  | `schema_version` | `text` | |
  | `partition_key` | `text` | |
  | `envelope` | `jsonb` | Полный конверт. |
  | `created_at` | `timestamptz` | |
  | `published_at` | `timestamptz` NULL | NULL — ещё не опубликовано. |
  | `attempts` | `int` | Попытки relay. |
  | `last_error` | `text` NULL | |

- **Relay** — один активный на сервис (лидер через advisory lock PostgreSQL, как координатор DDL). Будится `LISTEN/NOTIFY` после коммита и опросом раз в 1 с; читает `WHERE published_at IS NULL ORDER BY seq LIMIT N`, публикует через адаптер `EventBus` и отмечает `published_at`.
- **Порядок.** Relay публикует строго по `seq`. При ошибке публикации сообщения relay не перескакивает его, а повторяет с backoff — так сохраняется порядок в пределах сервиса и, следовательно, в пределах `partitionKey`.
- Опубликованные строки удаляются фоновой задачей через N дней (по умолчанию 7) — для разбора инцидентов.
- Публикация из кода: `EventPublisher::publish(string $type, array $payload, ?string $partitionKey = null)` — Kernel заполняет конверт (`eventId`, `occurredAt`, `producer`, `actor`, `trace`) и проверяет payload по схеме из `events.publishes` (в dev/test — всегда, в prod — настраивается).

### Доставка: at-least-once, идемпотентность, dead-letter

- Гарантия — **at-least-once**: одно событие может прийти повторно (повтор relay после сбоя, повтор консьюмера).
- Сервисы-расширения подключаются как consumer group по документированному протоколу транспорта (ниже); SDK есть для PHP и TS. Аутентификация — OAuth2 client credentials, служебный пользователь ([ADR-0006](../adr/0006-two-extension-channels.md)).
- Консьюмер обязан быть идемпотентным. SDK (Предложение v0) даёт `IdempotentConsumer`: таблица `processed_events(consumer_group, event_id, processed_at)` в схеме модуля; запись о обработке и эффекты обработчика коммитятся в одной транзакции; повтор с тем же `eventId` пропускается.
- Порядок у консьюмера: при `ordered: true` (по умолчанию) SDK обрабатывает события одного `partitionKey` последовательно; разные ключи — параллельно. Для проекций (ADR-0013) рекомендуется дополнительно сравнивать `sequence`/`occurredAt` и игнорировать устаревшие.
- Повторы: экспоненциальный backoff (1 с, 2 с, 4 с … до 5 мин), до `maxAttempts` (по умолчанию 10).
- **Dead-letter**: после исчерпания попыток или при ошибке десериализации/валидации событие перекладывается в DLQ consumer group с метаданными `{ consumerGroup, attempts, lastError, failedAt }`; основная очередь продолжает обрабатываться. Команды: `bearap events:dlq:list`, `bearap events:dlq:replay <consumerGroup> [--eventId]`, `bearap events:dlq:drop`. Размер DLQ — метрика и алерт.
- Обработчик консьюмера выполняется с `correlationId` события и `causationId = eventId`; всё, что он порождает (запросы, новые события), продолжает цепочку причинности.

### Транспорт: топики и стримы

Предложение v0. Модули видят только порт `EventBus`; имена ниже — деталь адаптеров.

| | Redis Streams (dev/MVP) | NATS JetStream (prod) |
|---|---|---|
| Поток | Стрим `bearap:events:<service>` (один на сервис-производитель) | Stream `BEARAP_<SERVICE>` с subjects `bearap.<service>.>` |
| Адрес события | Поле `type` в сообщении | Subject `bearap.<service>.<type>`, например `bearap.crm.crm_contacts.contact.recordUpdated` |
| Подписка | Consumer group `<consumerService>.<moduleId>.<subscriptionId>`; фильтр по `type` на стороне SDK | Durable consumer с тем же именем и `filter_subject` (wildcard `*`/`>`) |
| Ретеншн | `MAXLEN ~` (по умолчанию 1 млн) | Limits: 7 дней |
| DLQ | `bearap:dlq:<consumerGroup>` | Stream `BEARAP_DLQ`, subject `bearap.dlq.<consumerGroup>` |

Один поток на сервис сохраняет порядок outbox при пересылке; JetStream позволяет переиграть историю для новой проекции.

---

## 4. Причинность и защита от циклов

- Gateway присваивает каждому внешнему запросу `correlationId` (если клиент не передал `X-Correlation-Id`) и `causationId` = id запроса. Заголовки: `X-Correlation-Id`, `X-Causation-Id`, `X-BearAP-Baggage` (Предложение v0).
- Kernel кладёт их в контекст корутины; они попадают в хуки, доменные события, outbox, исходящие HTTP-вызовы SDK.
- Консьюмер интеграционного события работает с `causationId = eventId`.
- Защита от циклов: глубина цепочки событий — не больше **16**, цепочки хуков — не больше **8** ([ADR-0014](../adr/0014-three-level-event-model.md)). Kernel считает глубину (`baggage["bearap.depth"]`, увеличивается на каждом переходе событие → обработчик, Предложение v0) и при превышении отклоняет обработку с переводом события в DLQ и алертом.

## 5. Маппинг в WPS (`crm_events`)

Перевод делает **WPS Bridge** (сервис-расширение, ADR-0021); доменные сервисы о формате WPS не знают. Bridge подписан на `*.*.recordCreated`, `*.*.recordUpdated`, `*.*.recordDeleted` (фильтр сущностей — в его конфигурации) и пишет в Redis Stream `crm_events`:

| Поле `crm_events` | Источник в конверте | Примечание |
|---|---|---|
| `module` | `payload.entity` | `crm_contacts.contact`. Предложение v0: Bridge может маппить на имя, которое ожидает процесс WPS, через свою конфигурацию. |
| `id` | `payload.id` | |
| `event_type` | `type` (суффикс) | `recordCreated` → `create`, `recordUpdated` → `update`, `recordDeleted` → `delete` (Предложение v0 — сверить с перечнем значений WPS). |
| `before` | `payload.before` | JSON-строка; для `recordCreated` — `null`. |
| `changed_fields` | `payload.changedFields` | JSON-массив. |
| `event_id` | `eventId` | WPS использует для дедупликации. |
| `wps_origin` | `baggage["wps.origin"]` | См. ниже. |

**`wps_origin` через цепочку причинности.** Когда WPS вызывает REST BearAP через Bridge с заголовками `X-WPS-*`, Bridge кладёт их сериализованное значение в `X-BearAP-Baggage: wps.origin=<…>` и передаёт `X-Correlation-Id`. Kernel проносит `baggage` во все порождённые события. При обратном переводе Bridge выставляет `wps_origin` из `baggage["wps.origin"]` — WPS видит, что изменение порождено его же процессом, и не зацикливается. Это частный случай общей цепочки причинности (ADR-0014).

Bridge работает от служебного пользователя с собственными ролями (ADR-0021); сообщения, которые он не смог перевести, уходят в его DLQ.

## 6. Shell Event Bus (фронтенд)

Отдельный, **непостоянный** pub/sub внутри браузера для общения Shell и remotes. Не связан с шиной бэкенда напрямую и не является механизмом безопасности.

- Тип события — `ShellEvent<T> = { type, payload, source, correlationId?, at }`, где `type` — `vendor.module.name` для событий расширений или стандартный `bearap.shell.*` (`bearap.shell.recordSaved`, `bearap.shell.recordDeleted`, `bearap.shell.intentCompleted`, `bearap.shell.layoutInvalidated`, `bearap.shell.localeChanged`).
- API — `sdk.events.publish(type, payload)` / `sdk.events.subscribe(type | pattern, handler) → unsubscribe` (типы — в [`extension-registry.d.ts`](extension-registry.d.ts)).
- Доставка синхронная в пределах вкладки, без гарантий и без повторов; ошибка подписчика не влияет на остальных. Для синхронизации вкладок — `BroadcastChannel` (Предложение v0).
- Изменения на сервере Shell узнаёт через SSE-канал Gateway → Shell ([ADR-0037](../adr/0037-gateway-static-sse-observability.md)): «раскладка изменилась», «операция завершена» (`OperationCompleted`), «доступ изменён» (`UserAccessChanged`, `PoliciesChanged`). Gateway транслирует их в `bearap.shell.*`. WebSocket не используется: поток односторонний. Формат сообщений канала — вне этого контракта (Предложение v0).

## 7. Открытые вопросы

- Строки `type` и состав payload платформенных событий (`schemaChanged`, `policiesChanged`, `userAccessChanged`, `operationCompleted`) — Предложение v0.
- Права под `asSystem()`: служебный пользователь модуля или без проверок.
- Формат сообщений SSE-канала и маппинг интеграционных событий в `bearap.shell.*`.
- Протокол consumer group для сервисов-расширений поверх Redis Streams / NATS JetStream (документ SDK).
