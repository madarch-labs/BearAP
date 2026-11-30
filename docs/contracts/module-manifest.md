# Манифест модуля (`module.json`)

Версия контракта: **0.2.0** (черновик, ADR-0026). Схема: [`module-manifest.schema.json`](module-manifest.schema.json). Пример: [`examples/module.crm_contacts.json`](examples/module.crm_contacts.json).

Основание: [ADR-0011](../adr/0011-module-as-unit-of-delivery.md) (модуль — единица поставки), [ADR-0025](../adr/0025-module-manifest-fail-fast.md) (манифест и fail fast), [ADR-0006](../adr/0006-two-extension-channels.md) (пакеты в образе, без горячей подгрузки), [ADR-0012](../adr/0012-module-interaction-within-domain-service.md), [ADR-0014](../adr/0014-three-level-event-model.md), [ADR-0017](../adr/0017-layered-metadata-by-stable-id.md), [ADR-0016](../adr/0016-studio-fields-as-real-columns.md), [ADR-0024](../adr/0024-customization-packages.md), [ADR-0026](../adr/0026-public-contract-versioning.md), [ADR-0033](../adr/0033-module-api-views-and-shared-connection.md), [ADR-0035](../adr/0035-naming-and-routing.md), [ADR-0037](../adr/0037-gateway-static-sse-observability.md).

Пометка **«Предложение v0»** означает деталь, которой нет в ADR; она выбрана как разумный вариант по умолчанию и может измениться до 1.0.

## Назначение

`module.json` лежит в корне пакета (`modules/crm_contacts/module.json` в монорепозитории, ADR-0032). Это единственное место, где модуль заявляет:

- кто он (`id`, `vendor`, `version`, `kind`);
- с чем совместим (`platform`, `requires`, `domainService`);
- что приносит (бэкенд-код, метаданные, события, фронтенд-remote);
- какие точки расширения открывает другим и какими пользуется сам.

Kernel читает манифесты всех модулей образа при старте, проверяет их и **не запускает сервис при любом конфликте** (fail fast). Работать «частично» сервис не может.

Все пути в манифесте — относительно каталога с `module.json`, без `..`.

## Три вида пакетов, один манифест

| `kind` | Что это | Владеет сущностями | backend | frontend | events, extensionPoints | Слой метаданных |
|---|---|---|---|---|---|---|
| `module` | Предметный модуль (Контакты, Сделки) | да | да | да | да | `module` |
| `extensionPackage` | Пакет расширения: меняет поведение чужих модулей через точки расширения | нет (только добавляет поля в чужие сущности миграциями) | да | да | да | `extensionPackage` |
| `customizationPackage` | Экспорт журнала Studio (ADR-0024): только метаданные | нет | **запрещено** | **запрещено** | **запрещено** | при применении становится частью слоя `studio` |

Стандартные модули платформы (`vendor: "bearap"`) используют тот же манифест и те же точки расширения, что и сторонние (ADR-0011). Привилегированных полей манифеста нет.

**Пакет кастомизации** использует то же поле `requires` (на какие модули и версии рассчитаны его патчи), то же `platform` и тот же раздел `metadata`. Состав по [ADR-0024](../adr/0024-customization-packages.md): миграции сущностей (`entityMigrations`), патчи раскладок (`layoutPatches`), словари (`translations`) и, по желанию, роли и политики (`permissions`, `accessPolicies`). Поле `domainService` для него необязательно: миграции сущностей направляются в доменный сервис — владелец сущности, патчи раскладок — в Meta.

Пакет кастомизации применяется одинаково через CLI (`bear customization:apply <path>`) и через UI Studio, а не включается в образ. Применение атомарно: пакет применяется целиком или никак, при конфликте администратор получает отчёт. Операции записываются в журнал Studio инстанса с источником `package:<id>@<version>`, раскладки на целевом инстансе сразу публикуются (см. [layout-layers.md](layout-layers.md#пакет-кастомизации-экспорт-и-применение)). Предложение v0: пакет кастомизации можно положить и в образ — тогда Kernel/Meta применяют его при старте идемпотентно (по `id` + `version`).

## Поля верхнего уровня

| Поле | Обязательно | Описание |
|---|---|---|
| `manifestVersion` | да | Мажор формата `module.json`. Сейчас `1`. Предложение v0. |
| `id` | да | `ModuleId`: `^[a-z][a-z0-9]*(_[a-z0-9]+)*$`, ≤ 48. Глобально уникален ([ADR-0035](../adr/0035-naming-and-routing.md)): стандартные модули — без префикса (`crm_contacts`), сторонние — с префиксом поставщика `<vendor>_` (`acme_registry`, `acme_fns_check`). Это префикс всех сущностей (`crm_contacts.contact`), раскладок (`crm_contacts/contact-detail`), ключей перевода (`crm_contacts.LBL_SAVE`), типов событий (`crm_contacts.contact.converted`) и `id` элементов, которые модуль вставляет в чужие раскладки (`acme_fns_check.verifyInRegistry`), а также схемы read-only представлений `<moduleId>_api` ([ADR-0033](../adr/0033-module-api-views-and-shared-connection.md)). |
| `vendor` | да | Поставщик. Первый сегмент ключей Реестра расширений `vendor.module.name`. У платформы — `bearap`. |
| `fieldPrefix` | нет | Префикс имён полей, которые пакет добавляет в чужие сущности (`acmeFnsCheckInn`), [ADR-0035](../adr/0035-naming-and-routing.md); поля из Studio начинаются с `x`. По умолчанию — `id` в camelCase (Предложение v0). |
| `version` | да | semver модуля. |
| `kind` | да | `module` \| `extensionPackage` \| `customizationPackage`. |
| `name`, `description` | нет | Ключи перевода (ADR-0031). |
| `license` | нет | SPDX (ADR-0027). |
| `platform` | да | Диапазон версий платформы, например `^1.2.0`. |
| `domainService` | для `module` и `extensionPackage` | Целевой доменный сервис (`crm`, `ats`). |
| `loadPriority` | нет | 0–1000, по умолчанию 500. Порядок среди модулей без зависимости между собой. Предложение v0. |
| `requires` | нет | Зависимости: `{ module, version, optional? }`. |
| `backend` | нет | Бэкенд-код. |
| `metadata` | нет | Метаданные. |
| `events` | нет | Публикуемые и потребляемые интеграционные события. |
| `extensionPoints` | нет | Предоставляемые и используемые точки расширения. |
| `frontend` | нет | MF-remote и его регистрации в Реестре расширений. |

**Диапазоны версий.** Предложение v0: везде (PHP и JS) используется синтаксис node-semver: `^1.2.0`, `~1.4.0`, `>=1.2.0 <2.0.0`, `1.x`, `||`. Сборщик пакета при необходимости переводит его в composer-constraint.

### `requires`

```json
"requires": [
  { "module": "crm_accounts", "version": "^1.0.0" },
  { "module": "crm_activities", "version": "^1.1.0", "optional": true }
]
```

- Зависеть можно только от модулей **того же доменного сервиса** (ADR-0012): с модулями других сервисов взаимодействие идёт через RPC и события, а не через загрузку.
- `optional: true` (Предложение v0): если модуль есть в образе — его версия обязана подходить, и он грузится раньше; если его нет — это не ошибка, а точки расширения из него помечаются `optional` в `extensionPoints.uses`.
- Пакет расширения, который патчит раскладку или вешает хук на сущность модуля `X`, обязан указать `X` в `requires`. Так диапазон версий `X` становится явным, а топосорт гарантирует, что `X` загружен раньше.

## `backend`

```json
"backend": {
  "namespace": "BearAP\\Modules\\CrmContacts\\",
  "sourceDir": "src/",
  "bootstrap": "BearAP\\Modules\\CrmContacts\\CrmContactsModule",
  "hooks": [ ... ],
  "subscriptions": { "domainEvents": [ ... ], "integrationEvents": [ ... ] },
  "actions": [ ... ],
  "cron": [ ... ]
}
```

| Поле | Описание |
|---|---|
| `namespace` | PSR-4 префикс (оканчивается на `\`). Два модуля не могут делить префикс. |
| `sourceDir` | Каталог для PSR-4, по умолчанию `src/`. |
| `bootstrap` | Класс, реализующий `BearAP\Kernel\Module\ModuleBootstrap`. Вызывается один раз на воркер после всех проверок, в порядке загрузки. Регистрирует сервисы в DI и публичный API модуля (`extensionPoints.provides.services`). Не должен выполнять I/O к чужим модулям. |
| `hooks[]` | `{ id, entity?, point, handler, priority? }`. `point` — стандартная точка (`beforeValidate`, `validate`, `beforeSave`, `afterSave`, `beforeDelete`, `afterDelete`) или точка, объявленная модулем (`crm_contacts.contact.beforeConvert`). Для стандартных точек `entity` обязателен. `priority` 0–1000 (по умолчанию 500): **меньше — раньше**, при равенстве — порядок загрузки модулей. Контракт хуков — [events.md](events.md#1-hook). |
| `subscriptions.domainEvents[]` | `{ id, event, handler, priority? }`. `event` — PHP-класс доменного события или стандартное `<entity>.recordCreated\|recordUpdated\|recordDeleted`. Подписка возможна только на события модулей своего доменного сервиса. |
| `subscriptions.integrationEvents[]` | `{ id, event, handler, maxAttempts?, ordered? }`. `event` обязан быть объявлен в `events.consumes`. Имя consumer group: `<domainService>.<moduleId>.<id>` (Предложение v0). |
| `actions[]` | Эндпоинты-действия ADR-0029: `{ id, entity, name, scope: record\|collection, handler, requestSchema?, responseSchema?, deprecated? }` → `POST /api/v1/{entity}/{id}/actions/{name}` (`record`) или `POST /api/v1/{entity}/actions/{name}` (`collection`). Право на вызов — отдельное право роли `action:<name>` со своими политиками ([ADR-0015](../adr/0015-layered-access-model.md), [access-policy.md](access-policy.md)); поля `permission` нет. Пакет может добавить действие к чужой сущности только в своём неймспейсе: `acme_fns_check.verify` → право `action:acme_fns_check.verify`. |
| `cron[]` | `{ id, schedule, handler, timeout?, concurrency?, actor? }`. `schedule` — 5 полей cron в UTC или `@hourly`/`@daily`/... `concurrency: singleton` (по умолчанию) — один запуск на весь сервис через advisory lock PostgreSQL; `perReplica` — на каждой реплике. Задача выполняется от служебного пользователя модуля и получает свой `correlationId`. Предложение v0. |

## `metadata`

| Поле | Описание |
|---|---|
| `entities` | Пути/glob к описаниям собственных сущностей ([entity-definition.md](entity-definition.md)). Только `kind: module`. Каждая сущность имеет id `<moduleId>.<name>`. |
| `entityMigrations` | Каталог миграций описаний сущностей (ADR-0016, ADR-0024): добавление полей в свои и, для пакетов, в чужие сущности. Тот же формат, что экспортирует Studio. |
| `layouts` | Собственные раскладки. `layoutId` начинается с `<moduleId>/`. |
| `layoutPatches` | Патчи чужих раскладок ([layout-layers.md](layout-layers.md)). |
| `translations` | `{ path: "metadata/i18n/{lang}.json", languages: [...] }`. Словари с ключами `<moduleId>.*` (ADR-0031). Переопределение чужих ключей — только через патч словаря в слоях. |
| `permissions` | Права ролей по умолчанию (ADR-0015, [access-policy.md](access-policy.md)): действия `view`, `create`, `edit`, `delete`, `export`, `action:<name>`. Это **слой** ([ADR-0024](../adr/0024-customization-packages.md)): обновление модуля меняет его, а изменения, сделанные администратором поверх, сохраняются. |
| `accessPolicies` | Политики доступа по умолчанию. Тоже слой, как `permissions`. |
| `migrations` | Миграции собственных статических таблиц модуля (cycle/database, ADR-0020) в схеме модуля (ADR-0003). |

## `events`

```json
"events": {
  "publishes": [
    { "type": "crm_contacts.contact.converted", "schemaVersion": "1.1.0", "schema": "events/contact.converted.schema.json" }
  ],
  "consumes": [
    { "type": "iam_users.user.recordUpdated", "schemaVersion": "^1.0.0" }
  ]
}
```

- `publishes` — явно публикуемые интеграционные события (ADR-0014). `schema` — JSON Schema поля `payload`. Конверт общий ([events.md](events.md)).
- Стандартные `<entity>.recordCreated|recordUpdated|recordDeleted` для собственных сущностей Kernel публикует сам; объявлять их не нужно.
- `consumes` — что модуль читает из шины и какие мажоры схемы понимает. `*` в сегменте допустима для интеграционных сервисов (`*.*.recordUpdated`), но не рекомендуется для модулей.

## `extensionPoints`

### `provides`

| Поле | Описание |
|---|---|
| `hooks[]` | Собственные точки хуков модуля: `{ id: "<moduleId>.<entity>.<point>", since, context, transactional?, description?, deprecated? }`. `context` — PHP-класс контекста, который получает обработчик. Сигнатура контекста — публичный API (ADR-0026). |
| `selectors[]` | Индекс публичных точек раскладок: `{ layoutId, elements: [{ id, intentTypes?, since, deprecated? }], elementAliases? }`. По ADR-0017 **все** стабильные `id` элементов — публичный контракт; `selectors` их не ограничивает, а документирует: с какой версии элемент есть, какой `intentType` он запускает (для селекторов перехватчиков), что устарело. |
| `selectors[].elementAliases` | Предложение v0. `{ "старыйId": "новыйId" }`: если в мажоре модуль переименовал элемент, сборщик слоёв и Intent Dispatcher перенаправляют патчи и селекторы на новый `id` (с предупреждением в логе и Studio), а не делают их осиротевшими. |
| `services[]` | Публичный внутрипроцессный API модуля для модулей своего доменного сервиса (ADR-0012): `{ id, interface, since }`. Остальные классы модуля считаются внутренними. |
| `expressionOperators[]` | Предложение v0, экспериментально. Кастомные операторы выражений `vendor.module.name`, реализованные в PHP и SQL (ADR-0023). JS-часть регистрируется во фронтенде (см. [extension-registry.md](extension-registry.md#кастомные-операторы-выражений)). |

### `uses`

```json
"uses": [
  { "kind": "service", "id": "crm_accounts.accounts" },
  { "kind": "selectors", "id": "crm_accounts/account-detail", "elements": ["mainActions"] },
  { "kind": "hook", "id": "crm_contacts.contact.beforeConvert" },
  { "kind": "service", "id": "crm_activities.timeline", "optional": true }
]
```

`uses` нужен для проверки при старте и для отчётов: по нему Kernel и Studio знают, на что опирается пакет, и могут предупредить до обновления модуля-владельца. Модуль-владелец точки обязан быть в `requires`.

## `frontend`

```json
"frontend": {
  "remote": "crm_contacts",
  "manifest": "frontend/dist/mf-manifest.json",
  "entry": "./register",
  "sdk": "^1.0.0",
  "eager": false,
  "exposes": [
    { "kind": "intentType", "key": "bearap.crm_contacts.convertWizard", "expose": "./ConvertWizard" },
    { "kind": "fieldWidget", "key": "bearap.crm_contacts.messengerHandle", "expose": "./MessengerHandleField" }
  ]
}
```

| Поле | Описание |
|---|---|
| `remote` | Имя MF 2.0 remote (JS-идентификатор). Предложение v0: совпадает с `id` модуля (он глобально уникален, [ADR-0035](../adr/0035-naming-and-routing.md)). |
| `manifest` | Путь к `mf-manifest.json` в пакете. Статику Shell и remotes раздаёт Gateway ([ADR-0037](../adr/0037-gateway-static-sse-observability.md)); Предложение v0: по адресу `/remotes/<moduleId>/<version>/mf-manifest.json`. |
| `entry` | Expose с функцией `register(registry)`; по умолчанию `./register`. |
| `sdk` | Совместимый диапазон `@bearap/sdk` ([extension-registry.md](extension-registry.md#версия-sdk-и-semver-гарантии)). |
| `eager` | Грузить remote при старте Shell. **Обязательно `true`**, если remote регистрирует `interceptor` или `expressionOperator`: перехватчик должен быть в цепочке до первого интента. Остальное грузится лениво по ключу. |
| `exposes[]` | Статическая декларация регистраций: `{ kind, key, expose?, priority? }`, `kind` ∈ `intentType`, `action`, `fieldWidget`, `widget`, `componentOverride`, `interceptor`, `expressionOperator`. `fieldWidget` — компонент поля для существующего типа данных (новые типы данных расширения не добавляют, [entity-definition.md](entity-definition.md)). |

Зачем дублировать регистрации в манифесте: Meta по `exposes` знает, какой remote нужен для ключа из раскладки, и грузит его лениво; конфликты ключей видны до загрузки кода. В рантайме `register()` обязан зарегистрировать ровно то, что объявлено: незаявленная регистрация отклоняется Реестром с ошибкой в консоли, заявленная, но не выполненная — предупреждение (Предложение v0).

Список включённых remotes Shell получает от Meta (ADR-0025) — в порядке загрузки модулей (см. ниже).

## Порядок загрузки

Порядок загрузки один и тот же для бэкенда (bootstrap, хуки с равным приоритетом, подписчики), для сборки слоёв метаданных (ADR-0017) и для регистраций во фронтенде.

1. Собрать множество модулей образа (для Meta — объединение модулей всех доменных сервисов, присланных при регистрации).
2. Построить граф: ребро `A → B`, если `B.requires` содержит `A` (включая `optional`, если `A` присутствует).
3. Топологическая сортировка Kahn'а; очередь готовых узлов упорядочена по `(kindRank, loadPriority, id)` (Предложение v0):
   - `kindRank`: `module` = 0, `extensionPackage` = 1, `customizationPackage` = 2 — пакеты расширений идут после модулей, если зависимость не требует иного;
   - `loadPriority` по возрастанию (по умолчанию 500);
   - `id` лексикографически — для детерминизма.
4. Цикл в графе — ошибка старта.

Порядок детерминирован: одинаковый набор модулей даёт одинаковый порядок на всех репликах и в Meta.

## Проверки Kernel при старте (fail fast)

Kernel выполняет проверки до открытия HTTP-порта и до запуска консьюмеров. При первой же ошибке категории **E** сервис завершает процесс с ненулевым кодом и пишет в лог все найденные ошибки (не только первую). Предупреждения **W** не останавливают старт.

| Код | Уровень | Проверка |
|---|---|---|
| `manifest.invalid` | E | `module.json` не проходит JSON Schema. |
| `manifest.unsupportedVersion` | E | `manifestVersion` не поддерживается этим Kernel. |
| `module.duplicateId` | E | Два пакета с одним `id`. Между доменными сервисами глобальную уникальность проверяет Meta при регистрации: второй сервис с тем же `id` модуля получает отказ. |
| `module.vendorPrefix` | E | `id` стороннего модуля (`vendor` ≠ `bearap`) не начинается с `<vendor>_` ([ADR-0035](../adr/0035-naming-and-routing.md)). |
| `module.wrongDomainService` | E | `domainService` модуля ≠ сервис, в образе которого он лежит. |
| `platform.incompatible` | E | Версия платформы не входит в `platform`. |
| `requires.missing` | E | Обязательная зависимость отсутствует. |
| `requires.versionMismatch` | E | Версия зависимости (в т. ч. optional, если присутствует) вне диапазона. |
| `requires.crossService` | E | Зависимость от модуля другого доменного сервиса (ADR-0012). |
| `requires.cycle` | E | Цикл зависимостей. |
| `kind.forbiddenSection` | E | Пакет кастомизации содержит `backend`/`frontend`/`events`/`extensionPoints`; пакет расширения объявляет `metadata.entities`. |
| `backend.namespaceConflict` | E | Пересечение PSR-4 префиксов двух модулей. |
| `backend.classNotFound` | E | Не найден bootstrap, handler хука, подписчика, действия, задачи или не реализует нужный интерфейс. |
| `hook.unknownPoint` | E | `point` не стандартная и не объявлена в `provides.hooks` загруженного модуля из `requires`. |
| `hook.unknownEntity` | E | Хук на сущность, которой нет у модулей из `requires` (или у самого модуля). |
| `action.conflict` | E | Два действия с одинаковым `name` на одной сущности. |
| `cron.invalidSchedule` | E | Неверное cron-выражение. |
| `metadata.fileMissing` | E | Нет файла/каталога из `metadata`. |
| `metadata.invalid` | E | Файл метаданных не проходит свою JSON Schema. |
| `metadata.ownership` | E | Сущность, раскладка, ключ перевода или тип события не начинается с `id` модуля. |
| `metadata.layoutPatchTargetNotRequired` | E | Патч раскладки модуля, которого нет в `requires`. |
| `events.duplicateType` | E | Два модуля публикуют один `type`. |
| `events.schemaMissing` | E | Нет или невалидна JSON Schema публикуемого события. |
| `events.subscriptionNotDeclared` | E | Подписка на событие, которого нет в `events.consumes`. |
| `events.consumesUnknown` | W | Тип из `consumes` не публикуется модулями этого сервиса (производитель может быть в другом сервисе — проверить нельзя). |
| `extensionPoints.missing` | E | Точка из `uses` (не optional) не объявлена модулем-владельцем или владелец не в `requires`. |
| `extensionPoints.deprecated` | W | Используется точка с `deprecated`. |
| `frontend.manifestMissing` | E | Нет `mf-manifest.json` по пути `frontend.manifest`. |
| `frontend.sdkIncompatible` | E | Версия `@bearap/sdk` в Shell этой платформы вне `frontend.sdk`. |
| `frontend.keyNamespace` | E | Ключ регистрации (кроме `componentOverride`) не начинается с `<vendor>.<id>.`. |
| `frontend.duplicateKey` | E | Два модуля регистрируют один ключ не как `componentOverride`. Внутри сервиса ловит Kernel, между сервисами — Meta при сборке списка remotes (remote второго модуля не включается, ошибка видна администратору). |
| `frontend.remoteNameConflict` | E | Два модуля с одним `remote`. |

Осиротевшие `id` элементов в патчах раскладок и в селекторах перехватчиков **не** являются ошибкой старта: раскладка может быть изменена позже, а рендер не должен ломаться (см. [layout-layers.md](layout-layers.md#осиротевшие-операции)).

После успешных проверок доменный сервис регистрирует свои модули в Meta ([ADR-0035](../adr/0035-naming-and-routing.md)): список модулей с версиями и их сущностей, хеши метаданных и `frontend`-декларации (состав регистрации — Предложение v0). Meta пересобирает слои и список remotes. По этому реестру Gateway направляет `/api/v1/{entity}` в доменный сервис — владелец сущности. Все реплики одного образа отправляют одинаковую регистрацию — операция идемпотентна.

Те же проверки выполняет CLI `bear modules:check` в CI до сборки образа. Дополнительно CI проверяет additive-only для схем событий и удаление публичных `id`/точек без deprecation (ADR-0026).

## Удаление пакета расширения

Пакет удаляется из образа так же, как добавляется: пересборкой и rolling-перезапуском. Его код, хуки, remote и патчи раскладок перестают применяться сразу. Колонки, которые пакет добавил в чужие сущности (они лежат в таблице модуля-владельца, [ADR-0016](../adr/0016-studio-fields-as-real-columns.md)), **остаются** вместе с данными до явной очистки (purge) администратором. Так ошибочное удаление пакета не уничтожает данные, а повторная установка находит их на месте.

Удаление поля в миграции описания сущности тоже мягкое: поле скрывается и помечается `deprecated`, колонка удаляется отдельной очисткой после срока хранения. Тип поля можно менять только с расширением (`varchar(100)` → `varchar(255)`, `int` → `decimal`); остальное — новое поле и перенос данных миграцией кодом ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md)).

## Совместимость и версии

- Манифест — публичный контракт: изменения формата по semver, `manifestVersion` растёт только с мажором.
- Удаление или переименование элемента из `provides` — мажор модуля; до удаления — `deprecated` минимум один минор (ADR-0026).
- Новые разделы манифеста добавляются как необязательные; Kernel, не знающий раздел, отказывается стартовать (`additionalProperties: false`) — это защищает от тихого игнорирования. Предложение v0.
