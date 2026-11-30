# 6. Динамика

Во всех сценариях каждый запрос и событие несут `correlationId` (trace context OpenTelemetry) и `causationId` ([ADR-0014](../adr/0014-three-level-event-model.md)). Все обращения из браузера идут через Gateway, который проверяет access JWT и список отозванных сессий ([ADR-0019](../adr/0019-own-identity-provider.md), [ADR-0034](../adr/0034-access-data-delivery.md)) и направляет `/api/v1/{entity}` в доменный сервис-владелец по реестру модулей из Meta ([ADR-0035](../adr/0035-naming-and-routing.md)).

## 6.1 Открытие записи

Диаграмма: [`../diagrams/seq-open-record.puml`](../diagrams/seq-open-record.puml).

Пользователь открывает карточку контакта из списка (или по глубокой ссылке).

1. Пользователь кликает по строке списка. Элемент раскладки содержит интент `{intentType: "detail", intentArea: ...}` с `entity` и `id` записи ([`../contracts/intent.md`](../contracts/intent.md), [ADR-0028](../adr/0028-layout-separate-from-record-data.md)).
2. **Intent Dispatcher** прогоняет интент через перехватчики (`before` → `around` → `after`) и guard-условия; ошибка или таймаут `before`/`around` блокирует открытие (fail-closed) ([ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md)).
3. **Router** обновляет URL: основная область — путь `/app/detail/...`, вспомогательные области — `front_state` ([`../contracts/routing.md`](../contracts/routing.md)). При перезагрузке страницы шаги 4–8 выполняются из URL.
4. Shell **параллельно** запрашивает:
   - а) раскладку `detail` у Meta через Gateway;
   - б) данные записи у доменного сервиса CRM через Gateway по стандартному URL `/api/v1/{entity}/{id}`, построенному из `entity` и `id` интента без раскладки ([ADR-0028](../adr/0028-layout-separate-from-record-data.md), [ADR-0029](../adr/0029-generated-uniform-record-api.md)). Gateway выбирает сервис-владелец по реестру модулей ([ADR-0035](../adr/0035-naming-and-routing.md)).

   Если раскладка задаёт нестандартный `dataSource`, данные запрашиваются после получения раскладки (последовательно).
5. **Meta** берёт раскладку из кеша по ключу (раскладка, набор ролей, версия слоёв). При промахе собирает слои модуль → пакеты → Studio → роль ([ADR-0017](../adr/0017-layered-metadata-by-stable-id.md)), убирает поля и действия, недоступные набору ролей ([ADR-0015](../adr/0015-layered-access-model.md)), кладёт результат в кеш. Слой пользовательских настроек накладывается после кеша ([ADR-0028](../adr/0028-layout-separate-from-record-data.md)). Тексты не подставляются, в ответе ключи перевода ([ADR-0031](../adr/0031-translation-keys-in-metadata.md)). Раскладка — максимум по роли.
6. **CRM** (Generated Record API): Auth Middleware (JWT, сверка `accessVersion`; расхождение — `401`, Shell обновляет токен) → Policy Engine берёт `CompiledPolicy` и атрибуты пользователя из кеша ([ADR-0034](../adr/0034-access-data-delivery.md)) и добавляет SQL-условие политики `read` → Record Repository читает запись. Поля без права на просмотр не возвращаются. Ответ содержит `meta.readOnlyFields`, `meta.hiddenFields`, `meta.allowedActions` для этой записи. Если запись скрыта политикой или не существует — `404` в формате RFC 9457 ([ADR-0015](../adr/0015-layered-access-model.md), [ADR-0029](../adr/0029-generated-uniform-record-api.md)).
7. Если раскладка ссылается на тип поля или виджет из расширения, **Extension Registry** загружает нужный remote (статику раздаёт Gateway, [ADR-0025](../adr/0025-module-manifest-fail-fast.md), [ADR-0037](../adr/0037-gateway-static-sse-observability.md)).
8. **Layout Renderer** соединяет раскладку и данные и сужает раскладку по `meta.*` из ответа: поля из `meta.hiddenFields` скрываются, из `meta.readOnlyFields` — только для чтения, действия — только из `meta.allowedActions` ([ADR-0028](../adr/0028-layout-separate-from-record-data.md)); i18n подставляет переводы; JS Expression Evaluator вычисляет условия видимости.

Результат: раскладка кешируется независимо от данных; права применены дважды (Meta прячет по роли, CRM не отдаёт и сужает по записи через `meta.*`); окончательную проверку при записи делает бэкенд.

## 6.2 Сохранение записи

Диаграмма: [`../diagrams/seq-save-record.puml`](../diagrams/seq-save-record.puml).

Пользователь нажимает «Сохранить» в форме контакта; у кнопки цепочка интентов `saveForm` → `detail` c `{{response.id}}`.

1. **Intent Dispatcher** исполняет `saveForm`: guard-условия и перехватчики (UX-проверки, [ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md)).
2. Shell отправляет `POST`/`PATCH /api/v1/{entity}[/{id}]` в CRM через Gateway (идемпотентность повторов — [раздел 8.12](08-crosscutting-concepts.md#812-идемпотентность), формат ключа — открытый вопрос Q7). Если сущность в окне изменения схемы, UI-запрос получает `503` `schema-change-in-progress` ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md)).
3. **Policy Engine**: право `create` или `edit` по роли; условие политики (для `create` — по новым значениям, для `edit` — по текущим и при необходимости новым); права на изменение полей с условиями; поле, невидимое пользователю, не меняется; deny overrides ([ADR-0015](../adr/0015-layered-access-model.md)). Запись, скрытая политикой, — `404`; отказ — `403` RFC 9457.
4. Открывается транзакция. **Hook Pipeline** выполняет `before`-хуки: валидация по описанию сущности, правила Studio (Expression Evaluator), хуки модулей и пакетов расширений. Хук может изменить данные или отменить операцию; глубина цепочки хуков ≤ 8 ([ADR-0014](../adr/0014-three-level-event-model.md)). Код пакета пишет поля, закрытые пользователю, только через `asSystem()` ([ADR-0015](../adr/0015-layered-access-model.md)). Отмена — откат и `422` RFC 9457.
5. **Record Repository** пишет запись. Модули того же сервиса могут участвовать в той же транзакции через публичный API ([ADR-0012](../adr/0012-module-interaction-within-domain-service.md)).
6. Стандартный хук аудита пишет изменения в таблицу аудита доменного сервиса в той же транзакции; `sensitive` поля маскируются; изменения через `asSystem()` помечаются идентификатором пакета ([ADR-0036](../adr/0036-audit-and-sensitive-fields.md)).
7. В **outbox** в той же транзакции пишутся интеграционные события: стандартное `RecordCreated`/`RecordUpdated` и события, явно опубликованные модулем ([ADR-0004](../adr/0004-event-bus-port-with-outbox.md)). Значения `sensitive` полей в `payload` не попадают — передаётся только факт изменения ([ADR-0036](../adr/0036-audit-and-sensitive-fields.md)).
8. Коммит.
9. **Domain Event Dispatcher** доставляет доменные события подписчикам этого же сервиса в процессе. Изменить операцию они уже не могут; в шину сами не попадают. Доставка at-most-once: при падении процесса после коммита событие теряется, поэтому неотменяемые побочные эффекты делаются на шагах 4–7 ([ADR-0014](../adr/0014-three-level-event-model.md)).
10. Ответ `200/201` с записью и блоком `meta.*`. Shell исполняет следующий интент `detail` с `{{response.id}}`.
11. Асинхронно **релей outbox** публикует события в EventBus; консьюмеры (другие доменные сервисы, File Storage, WPS Bridge, сервисы-расширения) обрабатывают их идемпотентно. Доменные сервисы, хранящие проекцию этой записи, обновляют её ([ADR-0013](../adr/0013-cross-service-references-via-projections.md)).

## 6.3 Перехват интента пакетом расширения

Диаграмма: [`../diagrams/seq-intent-interception.puml`](../diagrams/seq-intent-interception.puml).

Пакет расширения хочет перед стандартным сохранением контрагента проверить контрагента во внешнем сервисе и при проблеме показать свой попап вместо сохранения.

1. При старте Shell получает от Meta список включённых remotes и загружает remote пакета; тот регистрирует в **Extension Registry** перехватчик `before` с селектором (раскладка `edit` контрагента, `id` кнопки `save`, `intentType: saveForm`) и свой компонент попапа по ключу ([ADR-0001](../adr/0001-server-driven-ui-with-mf-extension-registry.md), [`../contracts/extension-registry.md`](../contracts/extension-registry.md)).
2. Если нужна новая кнопка, пакет добавляет её патчем слоя метаданных по стабильному `id`, а не правкой стандартного компонента ([ADR-0017](../adr/0017-layered-metadata-by-stable-id.md)).
3. Пользователь нажимает «Сохранить». **Intent Dispatcher** проверяет guard-условия из метаданных (настроены в Studio).
4. Dispatcher находит перехватчики по селектору и вызывает `before`. Перехватчик вызывает эндпоинт-действие (`POST /{entity}/{id}/actions/{name}`; действие пакета на чужой сущности — в неймспейсе пакета, например `acme_registry.verify`, право `action:<name>`, [ADR-0015](../adr/0015-layered-access-model.md)). Ошибка или таймаут перехватчика (3 с) блокирует сохранение (fail-closed, [ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md)).
5. Перехватчик возвращает одно из:
   - `continue` — стандартный `saveForm` идёт дальше (сценарий 6.2);
   - `abort(error)` — Shell показывает ошибку, сохранение не выполняется;
   - `replace(intents[])` — вместо сохранения исполняются другие интенты, например открытие попапа пакета в `intentArea: modal`.
6. Защита данных не полагается на перехватчик: та же проверка, если она защищает данные, реализуется хуком или политикой на бэке ([ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md)). Синхронного webhook-вызова из платформы во внешний сервис в MVP нет: синхронная бэкенд-логика — только пакетом в процессе ([ADR-0006](../adr/0006-two-extension-channels.md)).

Обновление Shell не теряет доработку: селектор, `id` элементов, сигнатура перехватчика и стандартные `intentType` — публичный API по semver ([ADR-0026](../adr/0026-public-contract-versioning.md)).

## 6.4 Добавление поля из Studio

Диаграмма: [`../diagrams/seq-studio-add-field.puml`](../diagrams/seq-studio-add-field.puml).

Администратор добавляет поле «ИНН» в сущность Контрагент.

1. Администратор в Studio описывает поле (тип, правила на языке выражений, права). Имя поля из Studio начинается с `x` ([ADR-0035](../adr/0035-naming-and-routing.md)). Meta записывает изменение в журнал изменений инстанса ([ADR-0024](../adr/0024-customization-packages.md)) и сохраняет новую версию описания сущности в слое кастомизации инстанса ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md)).
2. **Meta** отправляет команду **Schema Migrator** в Kernel доменного сервиса-владельца сущности (CRM; владелец — по реестру модулей, [ADR-0035](../adr/0035-naming-and-routing.md)). Migrator берёт advisory lock — DDL выполняет один экземпляр, а не каждая реплика ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md)).
3. Migrator открывает **окно изменения схемы** только для сущности Контрагент; состояние окна хранится в PostgreSQL и видно всем репликам ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md)):
   - чтение продолжает работать;
   - UI-запросы на запись (по claim `azp` в JWT) получают `503` с problem type `schema-change-in-progress` (RFC 9457) — «технические работы, повторите»;
   - API-запросы на запись ставятся в очередь в PostgreSQL; соединение держится до N = 10 с; если окно затягивается — `202 Accepted` + `operationId`, результат через эндпоинт статуса и событие.
4. Транзакционный DDL: `ALTER TABLE ... ADD COLUMN` в таблице модуля-владельца, в том числе для поля, добавленного к чужой сущности ([ADR-0003](../adr/0003-postgresql-schema-per-module.md), [ADR-0016](../adr/0016-studio-fields-as-real-columns.md)). Сбой — откат, окно закрывается, Meta возвращает ошибку в Studio.
5. Migrator публикует `SchemaChanged`; все реплики CRM сбрасывают кеш описаний ([ADR-0010](../adr/0010-entity-definition-separate-from-layout.md)), Record API начинает принимать и отдавать новое поле.
6. Окно закрывается; очередь API-записей выполняется в исходном порядке. Запрос, не прошедший валидацию по новой схеме, завершается ошибкой со статусом по `operationId`; о завершении операции Shell узнаёт и по SSE-каналу Gateway ([ADR-0037](../adr/0037-gateway-static-sse-observability.md)). Meta возвращает результат в Studio.
7. Раскладки с новым полем проходят цикл черновик → предпросмотр → публикация ([ADR-0024](../adr/0024-customization-packages.md)); публикация меняет версию слоёв, ключи кеша раскладок становятся новыми ([ADR-0028](../adr/0028-layout-separate-from-record-data.md)); открытые Shell получают по SSE событие «раскладка изменилась» ([ADR-0037](../adr/0037-gateway-static-sse-observability.md)).
8. Позже журнал экспортируется пакетом кастомизации и применяется на prod тем же механизмом — через CLI `bear customization:apply` или UI, целиком или никак; раскладки на целевом инстансе публикуются сразу ([ADR-0024](../adr/0024-customization-packages.md)).

Удаление поля — мягкое: поле скрывается и помечается `deprecated`, колонка удаляется отдельной очисткой после срока хранения. Тип поля меняется только с расширением (`varchar(100)` → `varchar(255)`, `int` → `decimal`) ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md)).

## 6.5 Интеграция с WPS через Bridge

Диаграмма: [`../diagrams/seq-wps-integration.puml`](../diagrams/seq-wps-integration.puml).

В WPS настроен процесс: при создании контрагента со статусом «новый» назначить ответственного.

1. Пользователь создаёт контрагента (сценарий 6.2, `correlationId = C1`). Outbox публикует `RecordCreated` (`causationId` — id исходного запроса).
2. **WPS Bridge** (сервис-расширение) потребляет `RecordCreated` идемпотентно через consumer group шины ([ADR-0006](../adr/0006-two-extension-channels.md)), переводит в формат стрима WPS (имена, не подходящие под ограничения WPS, заменяются псевдонимами в Bridge — [ADR-0035](../adr/0035-naming-and-routing.md)), передаёт `correlationId`/`causationId` (в терминах WPS — `wps_origin`) ([ADR-0014](../adr/0014-three-level-event-model.md), [ADR-0021](../adr/0021-wps-via-bridge-standalone-ui.md)).
3. **WPS** вычисляет условие процесса (формат условий совместим с языком выражений BearAP, [ADR-0023](../adr/0023-unified-expression-tree.md)) и выполняет действие: запрос на изменение записи в REST Bridge (JSON:API).
4. Bridge маршрутизирует запрос через Gateway в CRM от имени служебного пользователя BearAP с его ролями (токен — по OAuth2 client credentials, [ADR-0006](../adr/0006-two-extension-channels.md)); права и политики применяются как к любому клиенту ([ADR-0021](../adr/0021-wps-via-bridge-standalone-ui.md)). В запрос передаются `correlationId = C1` и `causationId` = id события `RecordCreated`.
5. CRM выполняет `PATCH` (сценарий 6.2) и публикует `RecordUpdated` с той же цепочкой причинности.
6. Bridge получает `RecordUpdated`; по цепочке причинности видно, что изменение порождено самим WPS. Это используется для обнаружения циклов (процесс не должен бесконечно реагировать на собственные изменения).
7. По `correlationId` весь путь «пользователь → CRM → шина → Bridge → WPS → Bridge → CRM» виден одним трейсом.

WPS UI не встраивается в Shell — это отдельное приложение ([ADR-0021](../adr/0021-wps-via-bridge-standalone-ui.md)).
