# Как написать сервис-расширение

> **Статус: скелет.** Код платформы ещё не написан. Все примеры — **API предварительный (v0)**: структура и шаги соответствуют принятым ADR, а имена заголовков, полей конверта, эндпоинтов и функций SDK уточнят контракты в [`docs/contracts/`](../contracts/).

**Сервис-расширение** — внешний процесс, который расширяет платформу через интеграционные события и синхронные вызовы, не находясь внутри её процессов ([ADR-0006](../adr/0006-two-extension-channels.md)). «Синхронные вызовы» — это вызовы **от сервиса к платформе** (Record API, эндпоинты-действия). Синхронных webhook-хуков из платформы во внешние сервисы в MVP нет. Сервис развёртывается и релизится отдельно, может быть написан на любом языке и не роняет доменный сервис при сбое.

Когда выбирать сервис-расширение, а не модуль или пакет, — см. [таблицу выбора](module-development.md#1-что-выбрать-модуль-пакет-расширения-studio-или-сервис-расширение). Коротко: асинхронная логика, интеграции, изоляция, другой язык или свой цикл релизов. Если нужно **отменить или изменить** операцию в её транзакции — это хук, и он живёт в [пакете расширения](extension-package.md), а не в сервисе: синхронная логика пишется только пакетом внутри процесса.

---

## 1. Как сервис видит платформу

```text
                  интеграционные события (EventBus: Redis Streams → NATS JetStream)
 Доменный сервис ──outbox──▶ [ шина ] ──────────────────────────────▶ Сервис-расширение
        ▲                                                                   │
        │   HTTP/JSON (OpenAPI), JWT служебного пользователя (OAuth2 CC)    │
        └──────────── Gateway ◀────────────────────────────────────────────┘
```

| Канал | Направление | Контракт |
|---|---|---|
| Интеграционные события | Платформа → сервис, асинхронно, at-least-once; сервис читает шину своей consumer group по документированному протоколу (SDK для PHP и TS) | [`events.md`](../contracts/events.md), [ADR-0004](../adr/0004-event-bus-port-with-outbox.md), [ADR-0006](../adr/0006-two-extension-channels.md), [ADR-0014](../adr/0014-three-level-event-model.md) |
| Record API и action-эндпоинты | Сервис → платформа, синхронно через Gateway | [`record-api.md`](../contracts/record-api.md), [ADR-0029](../adr/0029-generated-uniform-record-api.md), [ADR-0018](../adr/0018-http-json-internal-protocol.md) |
| Аутентификация и права | OAuth2 client credentials → JWT служебного пользователя; роль и политики в Identity & Access | [`access-policy.md`](../contracts/access-policy.md), [ADR-0006](../adr/0006-two-extension-channels.md), [ADR-0015](../adr/0015-layered-access-model.md), [ADR-0019](../adr/0019-own-identity-provider.md), [ADR-0034](../adr/0034-access-data-delivery.md) |
| Платформа → сервис синхронно (webhook) | **Нет в MVP.** HTTP-доставка событий (webhook delivery) — после MVP | [ADR-0006](../adr/0006-two-extension-channels.md) |

Сервис **никогда** не ходит в базу данных платформы и не читает её таблицы или представления ([ADR-0002](../adr/0002-domain-services-as-module-groups.md)). Представления `<module>_api` ([ADR-0033](../adr/0033-module-api-views-and-shared-connection.md)) — контракт для модулей внутри доменного сервиса, не для внешних процессов.

---

## 2. Шаги

1. Завести в Identity & Access **служебного пользователя** с OAuth2-клиентом (client credentials) и **роль** с минимально нужными правами (сущности, действия, поля, политики).
2. Подписаться на нужные интеграционные события своей consumer group через SDK (PHP или TS) или клиент брокера по документированному протоколу.
3. Сделать обработчик идемпотентным по `eventId`.
4. Передавать `correlationId` и `causationId` во все исходящие запросы и события; отбрасывать события, порождённые своими же записями.
5. Вызывать Record API от имени служебного пользователя через Gateway, с таймаутами, ретраями и circuit breaker из SDK.
6. Развернуть отдельным контейнером со своим циклом релизов.

---

## 3. Служебный пользователь, OAuth2 и роль

Сервис работает от служебного пользователя BearAP с собственной ролью, поэтому **права доступа соблюдаются** так же, как для людей ([ADR-0021](../adr/0021-wps-via-bridge-standalone-ui.md)). Не давайте сервису «суперпользователя»: если он скомпрометирован, роль ограничивает ущерб.

```jsonc
// роль служебного пользователя — формат access-policy.md (сокращённо)
{
  "id": "acme_sync.serviceRole",
  "label": "acme_sync.LBL_SERVICE_ROLE",
  "version": "1.0.0",
  "layer": { "source": "studio", "sourceId": "acme_sync" },
  "system": true,                                       // служебная роль, людям через UI не назначается
  "permissions": [
    { "id": "contactsList", "entity": "crm_contacts.contact", "action": "view", "effect": "allow", "scope": "all" },
    { "id": "contactsEdit", "entity": "crm_contacts.contact", "action": "edit", "effect": "allow", "scope": "all" }
    // без create и delete; эндпоинт-действие — отдельное право, например "action:convert"
  ],
  "fieldPermissions": [
    { "id": "externalIdEdit", "entity": "crm_contacts.contact", "field": "externalId", "access": "edit", "effect": "allow" }
  ]
}
```

**Аутентификация — OAuth2 client credentials** ([ADR-0006](../adr/0006-two-extension-channels.md)). Сервис получает `client_id`/`client_secret` служебного пользователя и обменивает их в Identity & Access на короткоживущий access JWT (5 минут). В токене — `sub`, `azp` (клиент), список `id` ролей и `accessVersion` ([ADR-0034](../adr/0034-access-data-delivery.md)). Ключи подписи публикуются через JWKS, токен проверяют Gateway и сервисы ([ADR-0019](../adr/0019-own-identity-provider.md)). SDK получает и обновляет токен сам.

- Ответ `401` при действующем токене означает, что права изменились (`accessVersion` устарел): получите новый токен и повторите запрос. SDK делает это автоматически.
- Блокировка служебного пользователя срабатывает сразу, не дожидаясь истечения токена: Gateway держит список отозванных сессий.

---

## 4. Подписка на интеграционные события

Публичны только интеграционные события: стандартные `RecordCreated`, `RecordUpdated`, `RecordDeleted` для каждой сущности и события, которые модули объявили явно ([ADR-0014](../adr/0014-three-level-event-model.md)). Внутренние доменные события в шину не попадают. Значения полей с пометкой `sensitive` в `payload` не передаются — только факт изменения ([ADR-0036](../adr/0036-audit-and-sensitive-fields.md)); нужное значение запросите через Record API (права проверятся).

Конверт события (v0, нормативно — [`events.md`](../contracts/events.md)):

```jsonc
{
  "eventId": "0193a1c2-…",              // UUID v7; уникален; ключ идемпотентности
  "type": "crm_contacts.contact.recordUpdated",
  "schemaVersion": "1.3.0",             // semver; меняется только добавлением полей
  "occurredAt": "2026-11-29T10:15:00Z",
  "correlationId": "01JDX7…",           // общий для всей цепочки, начатой одним запросом
  "causationId": "01JDX7…",             // id запроса или события, которое породило это
  "actor": { "userId": "…" },
  "payload": { "id": "…", "changes": { "status": { "old": "lead", "new": "converted" } } }
}
```

### Идемпотентность по `eventId`

Доставка — at-least-once: публикация через transactional outbox, консьюмеры обязаны быть идемпотентными ([ADR-0004](../adr/0004-event-bus-port-with-outbox.md)). Одно и то же событие может прийти повторно.

```ts
// API предварительный (v0) — TypeScript SDK; PHP SDK аналогичен, протокол чтения шины документирован (events.md)
import { createEventConsumer } from '@bearap/sdk/events';

const consumer = createEventConsumer({
  group: 'acme_sync',                                     // своя consumer group: у каждого сервиса свой курсор
  credentials: oauthClientCredentials,                    // OAuth2 client credentials служебного пользователя
  types: ['crm_contacts.contact.recordUpdated'],
  acceptSchema: '^1',                                      // мажор, который понимаем
});

consumer.on(async (event) => {
  await db.transaction(async (tx) => {
    // 1. Дедупликация: в одной транзакции с эффектом
    const inserted = await tx.insertIgnore('processed_events', { eventId: event.eventId });
    if (!inserted) return;                                 // уже обработано — просто подтверждаем

    // 2. Защита от петли: изменение сделали мы сами
    if (event.actor.userId === SERVICE_USER_ID) return;

    // 3. Эффект
    await pushToExternalCrm(tx, event.payload);
  });
});                                                        // ack только после коммита
```

Правила:

- Храните обработанные `eventId` в своей БД и фиксируйте их **в той же транзакции**, что и результат.
- Неизвестные поля в `payload` игнорируйте: схемы растут добавлением полей ([ADR-0026](../adr/0026-public-contract-versioning.md)). Проверяйте мажор `schemaVersion`.
- Не полагайтесь на глобальный порядок событий. Для обновлений сравнивайте версию или время изменения записи.
- Повторяемые ошибки отдавайте брокеру на повтор, неисправимые — в свою dead-letter очередь с алертом.

### `correlationId` и `causationId`

Цепочка причинности связывает запрос и всё, что он породил ([ADR-0014](../adr/0014-three-level-event-model.md)). Сервис обязан её продолжать:

- при вызове API в ответ на событие передайте `correlationId` события без изменений, а `causationId` = `eventId` события;
- платформа проставит их в события, порождённые вашим вызовом;
- по ним вы и платформа обнаруживаете циклы: если пришло событие, порождённое вашим же вызовом, не реагируйте на него повторно (в WPS-интеграции этот механизм известен как `wps_origin`).

---

## 5. Вызов Record API от служебного пользователя

Все сущности имеют одинаковый API ([ADR-0029](../adr/0029-generated-uniform-record-api.md), [`record-api.md`](../contracts/record-api.md)). В пути — `id` сущности `<module>.<entity>`; Gateway сам направляет запрос в доменный сервис — владелец сущности ([ADR-0035](../adr/0035-naming-and-routing.md)):

```http
GET /api/v1/crm_contacts.contact?filter[status][equals]=lead&sort=-updatedAt&fields=firstName,lastName,phone&page[after]=…
Authorization: Bearer <JWT служебного пользователя>
X-Correlation-Id: 01JDX7…
X-Causation-Id: 01JDX8…
```

```http
PATCH /api/v1/crm_contacts.contact/{id}
POST  /api/v1/crm_contacts.contact/{id}/actions/convert       # нужно право action:convert
POST  /api/v1/crm_contacts.contact/query                       # сложный фильтр: Expression в теле
GET   /api/v1/crm_contacts.contact/{id}/relationships/account
```

```ts
// API предварительный (v0)
import { createRecordClient } from '@bearap/sdk/records';

const records = createRecordClient({
  baseUrl: process.env.BEARAP_GATEWAY_URL,
  credentials: oauthClientCredentials,     // OAuth2 client credentials (ADR-0006)
  timeoutMs: 3000,
  retry: { attempts: 3, backoff: 'exponential', onlyIdempotent: true },
  circuitBreaker: { failureThreshold: 5, resetAfterMs: 30_000 },
});

await records('crm_contacts.contact').update(id, { externalId }, {
  correlationId: event.correlationId,
  causationId: event.eventId,
});
```

Что обрабатывать:

| Ответ | Значение | Что делать |
|---|---|---|
| 4xx RFC 9457 | Валидация, права, хук отклонил | Не повторять; залогировать `type`, `detail` |
| 401 | Токен истёк или права изменились (`accessVersion`) | Получить новый токен и повторить (SDK делает сам) |
| 403 / 404 / пустая выборка | Роли не хватает прав; запись, скрытая политикой, отдаёт `404` ([ADR-0015](../adr/0015-layered-access-model.md)) | Это не ошибка платформы — проверьте роль служебного пользователя |
| `202 Accepted` + `operationId` | Сущность в окне изменения схемы, запрос поставлен в очередь ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md)) | Опросить эндпоинт статуса операции или дождаться события |
| 5xx, таймаут | Временный сбой | Повтор с backoff (только идемпотентные операции) |

Ссылки на сущности **другого** доменного сервиса хранятся как ID + проекция ([ADR-0013](../adr/0013-cross-service-references-via-projections.md)): фильтровать по связанным полям можно только по проекции.

---

## 6. Синхронные вызовы

Синхронное взаимодействие — только HTTP/JSON с контрактами в OpenAPI. gRPC не используется, чтобы сервис можно было написать на любом языке без кодогенерации ([ADR-0018](../adr/0018-http-json-internal-protocol.md)).

**Сервис → платформа.** Record API и action-эндпоинты через Gateway (раздел 5). Таймауты, ретраи и circuit breaker берите из SDK, а не пишите сами.

**Платформа → сервис.** Синхронных вызовов из платформы в сервис-расширение в MVP **нет** ([ADR-0006](../adr/0006-two-extension-channels.md)): нет webhook-хуков «до сохранения», и платформа не ждёт ответа внешнего сервиса внутри операции. Если ваша логика должна участвовать в решении:

- **нужно отменить или изменить операцию** — это хук в [пакете расширения](extension-package.md), внутри процесса доменного сервиса;
- **нужен результат внешней системы** — получите его заранее и запишите в поле записи (сервис обновляет поле через Record API по событию, или пакет делает это эндпоинтом-действием); хук проверит это поле;
- **нужна реакция после факта** — подпишитесь на интеграционное событие (раздел 4).

HTTP-доставка событий в ваш эндпоинт (webhook delivery) появится после MVP; до этого сервис сам читает шину своей consumer group.

---

## 7. Пример: WPS Bridge в общих чертах

WPS Bridge — сервис-расширение, которое связывает BearAP с внешним движком бизнес-процессов Workflow-Processing-Service ([ADR-0021](../adr/0021-wps-via-bridge-standalone-ui.md), [ADR-0005](../adr/0005-studio-scope-no-code-workflow-external.md)). Цель — не менять контракт WPS под платформу.

```text
BearAP ──Record* события──▶ WPS Bridge ──стрим WPS──▶ WPS
BearAP ◀──Record API через Gateway── WPS Bridge ◀──JSON:API-подобный REST── WPS
```

| Задача Bridge | Как устроено |
|---|---|
| Сообщить WPS об изменениях | Подписка своей consumer group на `RecordCreated`, `RecordUpdated`, `RecordDeleted`; перевод в формат стрима WPS; дедупликация по `eventId` |
| Дать WPS доступ к данным | REST в стиле JSON:API для WPS; маршрутизация запросов в нужный доменный сервис через Gateway |
| Соблюдать права | Работа от служебного пользователя BearAP (OAuth2 client credentials) с собственными ролями |
| Имена, которые WPS не принимает | Псевдонимы на стороне Bridge (например, для `crm_contacts.contact`), а не переименование в BearAP ([ADR-0035](../adr/0035-naming-and-routing.md)) |
| Не зациклиться | Запросы WPS идут с `correlationId`/`causationId`; события, порождённые действиями самого процесса, помечаются и не запускают его повторно (`wps_origin`) |
| Условия процессов | Тот же формат выражений, что в правилах и политиках BearAP ([ADR-0023](../adr/0023-unified-expression-tree.md), [`expression.md`](../contracts/expression.md)) |

Bridge тонкий: Record API по форме близок к тому, что ожидает WPS ([ADR-0029](../adr/0029-generated-uniform-record-api.md)). UI WPS — отдельное приложение, в Shell он не встраивается.

---

## 8. Развёртывание и совместимость

- Отдельный контейнер, свой цикл релизов. Платформу пересобирать не нужно.
- Фиксируйте, какие мажоры схем событий и какую версию REST API вы поддерживаете. Схемы событий меняются только добавлением полей, устаревшее удаляется не раньше следующего мажора платформы ([ADR-0026](../adr/0026-public-contract-versioning.md)).
- Брокер скрыт за портом `EventBus`: при переходе с Redis Streams на NATS JetStream сервис на SDK не меняется ([ADR-0004](../adr/0004-event-bus-port-with-outbox.md)).

## 9. Тесты

| Что | Как (v0) |
|---|---|
| Идемпотентность | Подать одно событие дважды — эффект один |
| Защита от петли | Событие с `actor` = служебный пользователь или с `causationId` из своего вызова не вызывает повторной записи |
| Совместимость схем | Валидация входящих фикстур по JSON Schema событий из [`events.md`](../contracts/events.md); событие с лишними полями обрабатывается |
| Работа с API | Контрактные тесты по OpenAPI Record API; сценарии 401 (обновление токена), 403/404, RFC 9457, `202 + operationId` |
| Сквозной | Стенд: доменный сервис + шина + сервис-расширение |
