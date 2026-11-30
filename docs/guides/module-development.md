# Как написать модуль

> **Статус: скелет.** Код платформы ещё не написан. Все примеры — **API предварительный (v0)**: структура и шаги соответствуют принятым ADR, а имена классов, функций, ключей и команд уточнят контракты в [`docs/contracts/`](../contracts/).

**Модуль** — единица предметной функциональности внутри доменного сервиса, которая владеет своими сущностями (например, «Контакты» в CRM-сервисе). Модуль поставляется одним пакетом: бэкенд-код, фронтенд-remote (если нужен), метаданные и `module.json` ([ADR-0011](../adr/0011-module-as-unit-of-delivery.md)).

Стандартные модули платформы (`modules/crm_contacts`, `modules/crm_accounts` и др.) собираются тем же механизмом и пользуются только теми точками расширения, которые доступны вам. Если чего-то не хватает стандартному модулю, точку расширения добавляют в Kernel для всех, а не делают «внутренний» обходной путь.

Сквозной пример в этом руководстве — модуль **Контакты** (`crm_contacts`) CRM-сервиса.

---

## 1. Что выбрать: модуль, пакет расширения, Studio или сервис-расширение

| Задача | Studio | Пакет расширения | Модуль | Сервис-расширение |
|---|---|---|---|---|
| Переставить поля, скрыть кнопку, поменять список | **да** | можно | — | — |
| Добавить поле к чужой сущности | **да** (на инстансе) | **да** (для всех инсталляций, миграцией) | — | — |
| Новая сущность без логики (справочник) | **да** | — | можно | — |
| Валидация, вычисляемое поле, видимость, guard | **да** (выражение) | если нужен код | — | — |
| Политика доступа по полям записи и пользователя | **да** | — | права по умолчанию | — |
| Логика в транзакции записи чужого модуля (хук) | — | **да** | — | — |
| Проверка перед стандартной кнопкой, другой попап вместо стандартного | guard (декларативно) | **да** (перехватчик) | — | — |
| Новая предметная область со своими сущностями, API, событиями | — | — | **да** | — |
| Свой тип поля, виджет, тип страницы | — | **да** (remote) | **да** (remote) | — |
| Асинхронная реакция на изменения, интеграция с внешней системой | — | — | — | **да** |
| Логика на другом языке, отдельный цикл релизов, изоляция сбоев | — | — | — | **да** |
| Бизнес-процесс «триггер → условие → действие» | — | — | — | внешний движок через WPS Bridge |

Правила выбора:

1. **Сначала Studio.** Всё, что решается декларативно, делается без кода ([ADR-0005](../adr/0005-studio-scope-no-code-workflow-external.md)). Изменения переносятся на другие инстансы [пакетом кастомизации](studio-customization.md#8-перенос-dev--prod-пакет-кастомизации).
2. **Пакет расширения**, если нужен код, но новых сущностей вы не вводите, а меняете поведение существующих. См. [«Как написать пакет расширения»](extension-package.md).
3. **Модуль**, если вы вводите собственные сущности, которыми владеете.
4. **Сервис-расширение**, если логика асинхронная, интеграционная, должна быть изолирована или написана не на PHP. См. [«Как написать сервис-расширение»](extension-service.md).

Пакет расширения и модуль работают внутри процесса доменного сервиса и попадают в образ при сборке. Сервис-расширение работает снаружи ([ADR-0006](../adr/0006-two-extension-channels.md)).

---

## 2. Структура каталога модуля

Стандартные модули лежат в монорепозитории платформы в `modules/<id>/` ([ADR-0032](../adr/0032-platform-monorepo.md)). Модули решений лежат в репозитории решения. Структура одинаковая.

**Имя модуля** глобально уникально ([ADR-0035](../adr/0035-naming-and-routing.md)): стандартные модули — без префикса (`crm_contacts`), сторонние — с префиксом поставщика (`acme_registry`). `id` сущности — `<module>.<entity>` (`crm_contacts.contact`).

```text
modules/crm_contacts/
├── module.json                  # манифест модуля (ADR-0025)
├── composer.json                # PHP-пакет, например bearap/module-crm-contacts
├── package.json                 # npm-пакет фронтенд-remote, например @bearap/module-crm-contacts
├── src/                         # бэкенд (PHP 8.3, Swoole 6, SwooleApp + Kernel)
│   ├── CrmContactsModule.php    # точка входа модуля для Kernel
│   ├── Api/                     # ПУБЛИЧНЫЙ API для других модулей того же доменного сервиса
│   ├── Hook/                    # хуки (синхронно, в транзакции)
│   ├── Listener/                # подписчики доменных событий (после коммита)
│   ├── Action/                  # обработчики action-эндпоинтов
│   ├── Event/                   # классы интеграционных и доменных событий модуля
│   └── Internal/                # всё остальное; недоступно другим модулям (deptrac)
├── migrations/                  # статические таблицы модуля и read-only представления схемы crm_contacts_api
├── api/                         # JSON Schema входа и выхода action-эндпоинтов
├── events/                      # JSON Schema публикуемых интеграционных событий
├── metadata/
│   ├── entities/                # описания сущностей (JSON)
│   │   └── contact.json
│   ├── entity-migrations/       # миграции описаний сущностей
│   ├── layouts/                 # раскладки
│   │   ├── contact-detail.json
│   │   ├── contact-edit.json
│   │   └── contact-list.json
│   ├── layout-patches/          # вклад модуля в чужие раскладки, в т. ч. в меню platform/main-menu
│   ├── permissions.json         # права ролей по умолчанию (слой, ADR-0024)
│   ├── access-policies.json     # политики по умолчанию
│   └── i18n/                    # словари переводов
│       ├── ru.json
│       └── en.json
├── frontend/                    # фронтенд-remote (React + TS + Module Federation 2.0, Rspack)
│   ├── rspack.config.ts
│   └── src/
│       └── register.ts          # регистрация в Реестре расширений
└── tests/
    ├── Unit/
    ├── Contract/                # валидация метаданных и схем событий, контроль стабильных id
    └── Integration/             # Kernel + PostgreSQL
```

Модуль без UI-кода не содержит `frontend/`: стандартные страницы рисует Shell по раскладкам ([ADR-0001](../adr/0001-server-driven-ui-with-mf-extension-registry.md)).

---

## 3. Манифест `module.json`

Манифест объявляет всё, что модуль содержит и от чего зависит. Kernel проверяет его при старте и при конфликте **не запускает сервис** (fail fast, [ADR-0025](../adr/0025-module-manifest-fail-fast.md)). Нормативный формат и полный пример — [`module-manifest.md`](../contracts/module-manifest.md), [`examples/module.crm_contacts.json`](../contracts/examples/module.crm_contacts.json). Сокращённо:

```jsonc
// module.json — по module-manifest.md (v0.2)
{
  "manifestVersion": 1,
  "id": "crm_contacts",
  "vendor": "bearap",
  "version": "1.2.0",
  "kind": "module",
  "platform": "^1.0.0",                     // совместимый диапазон версий платформы (semver)
  "domainService": "crm",                   // целевой доменный сервис
  "requires": [
    { "module": "crm_accounts", "version": "^1.0.0" }   // модули, чей публичный API и представления *_api используются
  ],
  "backend": {
    "namespace": "BearAP\\Modules\\CrmContacts\\",
    "bootstrap": "BearAP\\Modules\\CrmContacts\\CrmContactsModule",
    "hooks": [
      { "id": "normalizePhone", "entity": "crm_contacts.contact", "point": "beforeSave",
        "handler": "BearAP\\Modules\\CrmContacts\\Hook\\NormalizePhone" }
    ],
    "actions": [
      { "id": "convert", "entity": "crm_contacts.contact", "name": "convert", "scope": "record",
        "handler": "BearAP\\Modules\\CrmContacts\\Action\\Convert",
        "requestSchema": "api/convert.request.schema.json" }  // право на вызов — action:convert
    ]
  },
  "metadata": {
    "entities": ["metadata/entities/*.json"],
    "entityMigrations": "metadata/entity-migrations/",
    "layouts": ["metadata/layouts/*.json"],
    "layoutPatches": ["metadata/layout-patches/*.json"],
    "translations": { "path": "metadata/i18n/{lang}.json", "languages": ["ru", "en"] },
    "permissions": "metadata/permissions.json",
    "accessPolicies": "metadata/access-policies.json",
    "migrations": "migrations/"
  },
  "events": {
    "publishes": [{ "type": "crm_contacts.contact.converted", "schemaVersion": "1.0.0",
                    "schema": "events/contact.converted.schema.json" }]
  },
  "extensionPoints": {
    "provides": {
      "hooks": [{ "id": "crm_contacts.contact.beforeConvert", "since": "1.2.0",
                  "context": "BearAP\\Modules\\CrmContacts\\Hook\\ConvertContext" }]
    }
  },
  "frontend": {
    "remote": "crm_contacts",
    "manifest": "frontend/dist/mf-manifest.json",
    "sdk": "^1.0.0",
    "eager": false,
    "exposes": [
      { "kind": "fieldWidget", "key": "bearap.crm_contacts.phoneWithCall" },
      { "kind": "widget", "key": "bearap.crm_contacts.timeline" }
    ]
  }
}
```

Что проверяет Kernel при старте (полный список кодов — в [`module-manifest.md`](../contracts/module-manifest.md#проверки-kernel-при-старте-fail-fast)):

- версия платформы попадает в `platform`;
- все `requires` присутствуют в образе в подходящих версиях, циклов нет, зависимости только внутри своего доменного сервиса;
- `domainService` совпадает с сервисом, в который собран образ;
- `id` стороннего модуля начинается с префикса поставщика;
- метаданные валидны по JSON Schema из контрактов;
- нет двух владельцев одного `id` (сущности, хука, точки расширения, ключа реестра).

После проверок доменный сервис **регистрирует свои модули в Meta**. По этому реестру Gateway направляет `/api/v1/{entity}` в сервис — владелец сущности, а Meta проверяет глобальную уникальность `id` модулей ([ADR-0035](../adr/0035-naming-and-routing.md)).

---

## 4. Описание сущностей и миграции

Описание сущности (поля, типы, связи) отделено от раскладок и версионируется независимо ([ADR-0010](../adr/0010-entity-definition-separate-from-layout.md)). Формат — [`entity-definition.md`](../contracts/entity-definition.md).

```jsonc
// metadata/entities/contact.json — сокращённо, полный пример: examples/entity-definition.contact.json
{
  "id": "crm_contacts.contact",
  "version": "1.2.0",
  "module": "crm_contacts",
  "domainService": "crm",
  "label": "crm_contacts.LBL_CONTACT",
  "labelPlural": "crm_contacts.LBL_CONTACTS",
  "fields": [
    { "name": "firstName", "type": "varchar", "label": "crm_contacts.LBL_FIRST_NAME", "length": 100, "searchable": true },
    { "name": "lastName",  "type": "varchar", "label": "crm_contacts.LBL_LAST_NAME", "length": 100, "required": true, "searchable": true },
    { "name": "phone",     "type": "phone",   "label": "crm_contacts.LBL_PHONE" },
    { "name": "status",    "type": "enum",    "label": "crm_contacts.LBL_STATUS", "default": "lead",
      "options": [ { "value": "lead", "label": "crm_contacts.LBL_STATUS_LEAD" } ] },
    { "name": "internalRating", "type": "int", "label": "crm_contacts.LBL_INTERNAL_RATING", "sensitive": true },
    { "name": "photo",     "type": "image",   "label": "crm_contacts.LBL_PHOTO" }   // хранит только fileId (ADR-0030)
  ]
  // связи (внутри сервиса и crossService с проекцией) — см. entity-definition.md
}
```

- `searchable` — поля быстрого поиска `q=` Record API ([ADR-0029](../adr/0029-generated-uniform-record-api.md)).
- `sensitive` — значение не попадает в `payload` интеграционных событий (передаётся только факт изменения) и маскируется в журнале аудита ([ADR-0036](../adr/0036-audit-and-sensitive-fields.md)).

Физически каждое поле — настоящая колонка PostgreSQL, каждая сущность — настоящая таблица в **схеме модуля** с собственной ролью БД ([ADR-0003](../adr/0003-postgresql-schema-per-module.md), [ADR-0016](../adr/0016-studio-fields-as-real-columns.md)).

### Миграции

Есть два вида миграций:

| Вид | Что меняет | Кто применяет |
|---|---|---|
| Миграция описания сущности | Описание сущности (JSON) и, как следствие, таблицы и колонки | Один координатор через advisory lock, в окне изменения схемы ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md)) |
| Миграция статических таблиц | Собственные служебные таблицы модуля, которые он ведёт через полную Cycle ORM ([ADR-0020](../adr/0020-record-repository-on-cycle-database.md)) | Миграции `cycle/database`, тот же координатор |

```jsonc
// metadata/entity-migrations/2026_11_29_0002_add_contact_source.json — API предварительный (v0), формат — entity-definition.md
{
  "id": "crm_contacts.2026_11_29_0002",
  "entity": "crm_contacts.contact",
  "operations": [
    { "op": "addField", "field": { "name": "source", "type": "enum", "label": "crm_contacts.LBL_SOURCE",
                                 "options": [ { "value": "web", "label": "crm_contacts.LBL_SOURCE_WEB" } ] } },
    { "op": "addIndex", "fields": ["source"] }
  ]
}
```

Правила:

- Миграции только добавляются, уже выпущенные не редактируются. Идентификатор миграции стабилен.
- Удаление и переименование поля — ломающее изменение публичного контракта: сначала `deprecated`, удаление — в следующем мажоре (см. [раздел 13](#13-версионирование-и-deprecation)).
- Удаление поля мягкое: поле скрывается и помечается `deprecated`, а колонка удаляется отдельной очисткой после срока хранения ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md)).
- Тип поля можно менять только с расширением (`varchar(100)` → `varchar(255)`, `int` → `decimal`). Любое другое изменение типа — новое поле и перенос данных миграцией кодом.
- Кастомизации инстанса (Studio) лежат отдельным слоем, поэтому ваша миграция их не затирает. Не рассчитывайте на отсутствие чужих полей в таблице: в ней могут быть колонки Studio (`x…`) и пакетов (с их `fieldPrefix`), [ADR-0035](../adr/0035-naming-and-routing.md).
- Не пишите DDL руками в коде модуля: Record Repository и координатор строят его по описанию.

---

## 5. Раскладки и словари

Раскладка описывает, **что** показать; **чем** нарисовать, решает Реестр расширений ([ADR-0001](../adr/0001-server-driven-ui-with-mf-extension-registry.md)). Meta отдаёт только раскладку. Интент открытия записи несёт `entity` и `id`, поэтому Shell сам строит URL Record API `/api/v1/{entity}/{id}` и грузит раскладку и данные параллельно; `dataSource` в раскладке нужен только для нестандартного источника ([ADR-0028](../adr/0028-layout-separate-from-record-data.md)). Форматы: [`detail-layout.md`](../contracts/detail-layout.md), [`edit-layout.md`](../contracts/edit-layout.md), [`list-layout.md`](../contracts/list-layout.md), [`menu.md`](../contracts/menu.md); интенты — [`intent.md`](../contracts/intent.md).

```jsonc
// metadata/layouts/contact-detail.json — сокращённо, полный пример: examples/detail-layout.json
{
  "layoutType": "detail",
  "layoutId": "crm_contacts/contact-detail",
  "entity": "crm_contacts.contact",
  "title": {
    "firstRow": [ { "id": "crumbRecord", "type": "text", "labelText": "{{record.fullName}}" } ],
    "titleButtons": [
      { "id": "edit", "label": "platform.LBL_EDIT",
        "intents": [ { "intentArea": "mainContent", "intentType": "edit",
                       "request": { "url": "/meta/v1/layouts/crm_contacts/contact-edit",
                                    "entity": "crm_contacts.contact", "id": "{{record.id}}" } } ] },
      { "id": "convert", "label": "crm_contacts.LBL_CONVERT",
        "intents": [
          { "intentArea": null, "intentType": "action",
            "request": { "url": "/api/v1/crm_contacts.contact/{{record.id}}/actions/convert" } },
          { "intentArea": null, "intentType": "refresh" }
        ] }
    ]
  },
  "panels": [
    { "id": "main", "label": "crm_contacts.LBL_PANEL_MAIN",
      "rows": [
        { "id": "mainRow1", "cells": [ { "id": "firstName", "type": "field", "field": "firstName" },
                                       { "id": "lastName", "type": "field", "field": "lastName" } ] },
        { "id": "mainRow2", "cells": [ { "id": "phone", "type": "field", "field": "phone" },
                                       { "id": "status", "type": "field", "field": "status" } ] }
      ] }
  ]
}
```

Правила для раскладок:

- **Каждый элемент имеет стабильный `id`.** На эти `id` ссылаются патчи слоёв (Studio, пакеты, роли, пользователи) и селекторы перехватчиков ([ADR-0017](../adr/0017-layered-metadata-by-stable-id.md), [ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md)). Переименование `id` ломает чужие кастомизации — это мажорное изменение.
- Никаких текстов: только ключи перевода `crm_contacts.LBL_*` ([ADR-0031](../adr/0031-translation-keys-in-metadata.md)).
- Никаких ссылок на бандлы: нестандартные типы полей, виджетов и страниц — только по ключу Реестра расширений.
- Права в раскладке не обеспечиваются. Meta убирает элементы, недоступные ролям (раскладка — максимум по роли); Shell сужает её для конкретной записи по `meta.readOnlyFields`, `meta.hiddenFields`, `meta.allowedActions` ответа Record API; а доменный сервис не отдаёт и не меняет закрытые поля ([ADR-0015](../adr/0015-layered-access-model.md), [ADR-0028](../adr/0028-layout-separate-from-record-data.md)).
- Стандартные кнопки записываются стандартными `intentType`: `saveForm`, `cancel`, `close`, `delete`, `action` (вызов эндпоинта-действия), `refresh` ([ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md)).
- Guard-условия на кнопках — декларативные выражения ([`expression.md`](../contracts/expression.md)); их можно менять в Studio.

Словарь:

```jsonc
// metadata/i18n/ru.json — API предварительный (v0)
{
  "crm_contacts.LBL_ENTITY_CONTACTS": "Контакты",
  "crm_contacts.LBL_CONVERT": "Конвертировать",
  "crm_contacts.contactStatus.lead": "Лид"
}
```

Префикс ключа — `id` модуля. Словари переопределяются слоями кастомизации так же, как раскладки.

---

## 6. Права по умолчанию

Модуль поставляет роли и права по умолчанию; администратор меняет их в Studio. Права по умолчанию — **тоже слой** ([ADR-0024](../adr/0024-customization-packages.md)): при обновлении модуля меняется ваш слой, а изменения, сделанные администратором, сохраняются. Модель прав многослойная ([ADR-0015](../adr/0015-layered-access-model.md)), формат — [`access-policy.md`](../contracts/access-policy.md), пример — [`examples/access-policy.sales-manager.json`](../contracts/examples/access-policy.sales-manager.json).

```jsonc
// metadata/permissions.json — сокращённо, формат access-policy.md
{
  "id": "crm_contacts.manager",
  "label": "crm_contacts.LBL_ROLE_MANAGER",
  "version": "1.2.0",
  "layer": { "source": "module", "sourceId": "crm_contacts", "since": "1.0.0" },
  "permissions": [
    { "id": "contactView",   "entity": "crm_contacts.contact", "action": "view",   "effect": "allow", "scope": "all" },
    { "id": "contactCreate", "entity": "crm_contacts.contact", "action": "create", "effect": "allow" },   // create и edit — разные права
    { "id": "contactEditOwn", "entity": "crm_contacts.contact", "action": "edit",  "effect": "allow", "scope": "owner" },
    { "id": "contactConvertOwn", "entity": "crm_contacts.contact", "action": "action:convert",        // действие — отдельное право
      "effect": "allow", "scope": "owner" }
  ],
  "fieldPermissions": [
    { "id": "statusEditWhileLead", "entity": "crm_contacts.contact", "field": "status", "access": "edit", "effect": "allow",
      "condition": { "field": "record.status", "operator": "equals", "value": "lead" } }
  ]
}
```

Помните:

- Имена действий — `view`, `create`, `edit`, `delete`, `export` и `action:<name>` для эндпоинтов-действий (`action:convert`).
- Разрешения ролей складываются, явный запрет сильнее разрешения (deny overrides).
- Условие `create` проверяется по новой записи, условие `edit` — по текущей и, если нужно, по новой.
- Запись, скрытая политикой, отдаёт `404`. Поле, которое пользователь не видит, не возвращается в ответах и не меняется при записи.
- Политики компилируются в SQL-условие при выборке и в проверку при записи. Обходить их через «сырые» запросы к своим таблицам запрещено: читайте записи через Record Repository.
- Мультитенантности нет; разделение организаций и филиалов внутри инстанса — политиками ([ADR-0007](../adr/0007-single-instance-acl-based-segregation.md)).

---

## 7. Хуки и события

Три уровня событий ([ADR-0014](../adr/0014-three-level-event-model.md)), контракт — [`events.md`](../contracts/events.md).

| Уровень | Когда | Может изменить операцию | Кто подписывается |
|---|---|---|---|
| Hook | Синхронно, внутри транзакции | Да: менять данные, отменять | Модули и пакеты того же доменного сервиса |
| Domain Event | В процессе, после коммита | Нет | Модули и пакеты того же доменного сервиса |
| Integration Event | Асинхронно, через `EventBus` и outbox | Нет | Другие сервисы, сервисы-расширения, WPS |

### Хук

```php
<?php
// src/Hook/NormalizePhone.php — API предварительный (v0)
namespace BearAP\Modules\CrmContacts\Hook;

use BearAP\Kernel\Hook\RecordHook;
use BearAP\Kernel\Hook\RecordHookContext;

final class NormalizePhone implements RecordHook
{
    public function __invoke(RecordHookContext $ctx): void
    {
        $phone = $ctx->changes()->get('phone');
        if ($phone === null) {
            return;
        }
        $normalized = PhoneNormalizer::toE164($phone);
        if ($normalized === null) {
            // отменяет операцию; клиент получает ошибку RFC 9457
            $ctx->reject('crm_contacts.ERR_PHONE_INVALID', field: 'phone');
        }
        $ctx->changes()->set('phone', $normalized);
    }
}
```

Перечень точек (`beforeSave`, `beforeDelete`, хуки действий и др.) и сигнатуры — в [`events.md`](../contracts/events.md). Хук работает в транзакции: не делайте в нём сетевых вызовов к другим сервисам и долгих операций.

### Доменное событие

```php
<?php
// src/Listener/OnContactCreated.php — API предварительный (v0)
#[ListensTo(RecordCreated::class, entity: 'crm_contacts.contact')]
final class OnContactCreated
{
    public function __invoke(RecordCreated $event): void
    {
        // после коммита: кеши, уведомления внутри сервиса
    }
}
```

Доменные события доставляются не более одного раза (at-most-once): если процесс упадёт после коммита, событие потеряется. Побочный эффект, который нельзя потерять, делайте хуком в транзакции или интеграционным событием через outbox ([ADR-0014](../adr/0014-three-level-event-model.md)).

### Интеграционное событие

Стандартные `RecordCreated`, `RecordUpdated`, `RecordDeleted` публикуются в шину для каждой сущности автоматически. Поля с пометкой `sensitive` в `payload` не попадают — передаётся только факт изменения ([ADR-0036](../adr/0036-audit-and-sensitive-fields.md)). Остальные доменные события **не** транслируются в шину сами: публичное событие модуль объявляет явно, со схемой и `schemaVersion`.

```php
<?php
// src/Action/Convert.php (фрагмент) — API предварительный (v0)
// публикация через transactional outbox: событие уйдёт, только если транзакция закоммитится
$this->eventBus->publish(new ContactConverted(
    contactId: $contact->id(),
    accountId: $accountId,
));
```

`correlationId` и `causationId` Kernel проставляет из контекста запроса сам. Схемы событий меняются только добавлением полей ([ADR-0026](../adr/0026-public-contract-versioning.md)).

---

## 8. Action-эндпоинты

Стандартный CRUD Kernel генерирует по описанию сущности: `/api/v1/{entity}[/{id}]`, фильтры, сортировка, курсорная пагинация, `/relationships/{link}`, ошибки RFC 9457 ([ADR-0029](../adr/0029-generated-uniform-record-api.md), [`record-api.md`](../contracts/record-api.md)). **Модуль не переопределяет CRUD.** Логика меняется хуками, нестандартная операция — action-эндпоинтом:

```text
POST /api/v1/crm_contacts.contact/{id}/actions/convert
```

```php
<?php
// src/Action/Convert.php — API предварительный (v0)
namespace BearAP\Modules\CrmContacts\Action;

use BearAP\Kernel\Action\RecordAction;
use BearAP\Kernel\Action\ActionContext;
use BearAP\Kernel\Event\EventBus;
use BearAP\Modules\CrmAccounts\Api\AccountsApi;   // публичный API соседнего модуля

final class Convert implements RecordAction
{
    public function __construct(
        private AccountsApi $accounts,
        private EventBus $eventBus,                    // порт шины (ADR-0004), публикация через outbox
    ) {}

    public function __invoke(ActionContext $ctx): array
    {
        // Kernel до вызова уже проверил право `action:convert` и его политики на запись
        return $ctx->transaction(function () use ($ctx) {
            $contact = $ctx->record();                         // запись через Record Repository
            $accountId = $this->accounts->createFromContact($contact->toArray());
            $ctx->records('crm_contacts.contact')->update($contact->id(), ['status' => 'converted']);
            $this->eventBus->publish(new ContactConverted($contact->id(), $accountId));
            return ['accountId' => $accountId];
        });
    }
}
```

Action объявляется в манифесте (`backend.actions`) вместе со схемой входа. Право на вызов — отдельное право роли `action:convert` со своими политиками ([ADR-0015](../adr/0015-layered-access-model.md)); Meta убирает кнопку у ролей без этого права, а Shell — у записей, для которых действия нет в `meta.allowedActions`. На фронте кнопка вызывает действие стандартным интентом `action` с `request.url` эндпоинта, обычно с `refresh` следом (см. раздел 5 и [`intent.md`](../contracts/intent.md)).

---

## 9. Публичный API модуля, представления `<module>_api` и запрет на чужие таблицы

Модули **одного** доменного сервиса могут вызывать публичный API друг друга в процессе, участвовать в одной транзакции и читать опубликованные представления друг друга ([ADR-0012](../adr/0012-module-interaction-within-domain-service.md), [ADR-0033](../adr/0033-module-api-views-and-shared-connection.md)). Модули **разных** доменных сервисов общаются только через HTTP/JSON API и интеграционные события, а ссылки между ними — ID + локальная проекция ([ADR-0002](../adr/0002-domain-services-as-module-groups.md), [ADR-0013](../adr/0013-cross-service-references-via-projections.md), [ADR-0018](../adr/0018-http-json-internal-protocol.md)).

| Что нужно | Как | Чего нельзя |
|---|---|---|
| Прочитать данные соседнего модуля, сделать JOIN | `SELECT` из read-only представлений его схемы `<module>_api` (`crm_accounts_api.account`) | Читать его таблицы (`crm_accounts.account`) — у вашей роли БД нет прав |
| Изменить данные соседнего модуля | Вызвать его публичный API (`src/Api/`) | Писать в его таблицы или представления |
| Данные модуля другого доменного сервиса | Record API / события; для связи — проекция | Любой доступ к его базе |

### Свои представления `<module>_api`

Модуль публикует read-only представления в схеме `<moduleId>_api`. Они — часть публичного контракта модуля и версионируются как API ([ADR-0026](../adr/0026-public-contract-versioning.md)): удаление или переименование колонки — мажор после `deprecated`. Представления создаются миграциями статических таблиц (`metadata.migrations`), а `SELECT` на них Kernel выдаёт ролям модулей того же доменного сервиса.

```sql
-- migrations/2026_11_29_0001_api_views.sql — API предварительный (v0)
CREATE SCHEMA IF NOT EXISTS crm_contacts_api;
CREATE VIEW crm_contacts_api.contact AS
  SELECT id, full_name, email, account_id, assigned_user_id, updated_at
  FROM crm_contacts.contact;                    -- не публикуйте sensitive-поля и внутренние колонки
```

Политики доступа к записям представление само не применяет: для выборок от имени пользователя используйте Record Repository, а JOIN по представлениям — там, где нужна связь, а не отдача данных пользователю.

### Общая транзакция: одно соединение и `SET LOCAL ROLE`

Запрос обрабатывается в одном соединении с PostgreSQL. При входе в API модуля Kernel переключает роль БД командой `SET LOCAL ROLE <роль модуля>` и возвращает прежнюю на выходе ([ADR-0033](../adr/0033-module-api-views-and-shared-connection.md)). Поэтому:

- вызов соседнего модуля через его API участвует в вашей транзакции: всё коммитится или откатывается вместе;
- внутри API соседа код работает с правами его роли БД и видит его таблицы; ваш код — только свои таблицы и чужие представления `*_api`;
- не открывайте собственные соединения и не меняйте роль вручную: это ломает изоляцию и общую транзакцию.

```php
<?php
// modules/crm_accounts/src/Api/AccountsApi.php — API предварительный (v0)
namespace BearAP\Modules\CrmAccounts\Api;

interface AccountsApi
{
    /** @param array<string, mixed> $contact */
    public function createFromContact(array $contact): string;
}
```

Правила:

- Публичный API — только интерфейсы и DTO в `src/Api/`. Реализация — в `src/Internal/`, регистрируется в DI-контейнере Kernel.
- Модуль-потребитель объявляет зависимость в `requires` манифеста — и для вызова API, и для чтения представлений `*_api`.
- **Чужие таблицы недоступны физически:** у каждого модуля своя схема и роль PostgreSQL ([ADR-0003](../adr/0003-postgresql-schema-per-module.md)).
- Границы PHP-кода дополнительно проверяет **deptrac** в CI ([ADR-0002](../adr/0002-domain-services-as-module-groups.md)): модуль зависит только от `Api` соседей и публичного Kernel.

```yaml
# deptrac.yaml (фрагмент) — API предварительный (v0)
deptrac:
  layers:
    - { name: ContactsApi,      collectors: [{ type: classLike, value: 'BearAP\\Modules\\CrmContacts\\Api\\.*' }] }
    - { name: ContactsInternal, collectors: [{ type: classLike, value: 'BearAP\\Modules\\CrmContacts\\(?!Api\\).*' }] }
    - { name: AccountsApi,      collectors: [{ type: classLike, value: 'BearAP\\Modules\\CrmAccounts\\Api\\.*' }] }
    - { name: AccountsInternal, collectors: [{ type: classLike, value: 'BearAP\\Modules\\CrmAccounts\\(?!Api\\).*' }] }
    - { name: KernelPublic,     collectors: [{ type: classLike, value: 'BearAP\\Kernel\\.*' }] }
  ruleset:
    ContactsApi:      [KernelPublic]
    ContactsInternal: [ContactsApi, AccountsApi, KernelPublic]   # не AccountsInternal
    AccountsApi:      [KernelPublic]
    AccountsInternal: [AccountsApi, KernelPublic]
```

Deptrac проверяет PHP-зависимости, а SQL-границы (свои таблицы + чужие `*_api`) обеспечивают роли БД. Перенос модуля в другой доменный сервис — осознанный рефакторинг: in-process вызовы и JOIN по `*_api` придётся заменить на HTTP API, события и проекции.

---

## 10. Фронтенд-remote

Нужен, только если стандартных типов страниц, полей и виджетов Shell недостаточно. Remote — пакет на React + TypeScript, собранный Module Federation 2.0 (`@module-federation/enhanced`, Rspack) ([ADR-0009](../adr/0009-react-ts-module-federation-2.md)). Контракт — [`extension-registry.md`](../contracts/extension-registry.md).

```ts
// frontend/rspack.config.ts — API предварительный (v0)
import { ModuleFederationPlugin } from '@module-federation/enhanced/rspack';

export default {
  plugins: [
    new ModuleFederationPlugin({
      name: 'crm_contacts',                  // = module.json frontend.remote
      exposes: { './register': './src/register.ts' },
      shared: {
        react: { singleton: true },
        'react-dom': { singleton: true },
        '@bearap/design-system': { singleton: true },
        '@bearap/sdk': { singleton: true },
      },
    }),
  ],
};
```

```ts
// frontend/src/register.ts — по extension-registry.d.ts (v0.2)
import { defineRegister } from '@bearap/sdk';

export default defineRegister((registry) => {
  registry.registerFieldWidget('bearap.crm_contacts.phoneWithCall', {
    dataTypes: ['phone'],
    view: () => import('./fields/PhoneWithCallView'),
  });
  registry.registerWidget('bearap.crm_contacts.timeline', {
    component: () => import('./widgets/ContactTimeline'),
  });
  // intentTypes, overrides, interceptors — см. extension-registry.md
});
```

- Метаданные ссылаются на ключ (`bearap.crm_contacts.timeline`, формат `vendor.module.name`), а не на бандл. Каждая регистрация объявляется в `frontend.exposes` манифеста.
- Статику Shell и remotes раздаёт Gateway ([ADR-0037](../adr/0037-gateway-static-sse-observability.md)). Список включённых remotes Shell получает от Meta ([ADR-0025](../adr/0025-module-manifest-fail-fast.md)).
- Данные remote получает через SDK у доменного сервиса; права обеспечивает бэкенд.

---

## 11. Тесты

| Уровень | Что проверяет | Инструменты (v0) |
|---|---|---|
| Unit (PHP) | Хуки, действия, сервисы модуля в изоляции | PHPUnit |
| Unit (TS) | Компоненты remote, перехватчики | Vitest, Testing Library |
| Контрактные | Метаданные валидны по JSON Schema контрактов; стабильные `id` не исчезли относительно прошлого релиза; схемы событий изменены только добавлением полей; манифест корректен | JSON Schema из `sdk/`, снапшот публичных `id` |
| Архитектурные | Границы модулей: PHP-зависимости и SQL-доступ (свои таблицы + чужие `*_api`) | deptrac в CI, интеграционный тест прав ролей БД |
| Интеграционные | Модуль в Kernel на настоящем PostgreSQL: миграции, Record API, хуки, политики → SQL, outbox | PHPUnit + PostgreSQL в контейнере, тестовый стенд Kernel |

```php
<?php
// tests/Integration/ConvertTest.php — API предварительный (v0)
final class ConvertTest extends KernelTestCase   // поднимает доменный сервис с модулями и чистой БД
{
    public function testManagerCanConvertOwnLead(): void
    {
        $user = $this->actingAs(roles: ['crm_contacts.manager']);
        $id = $this->records('crm_contacts.contact')->create(['lastName' => 'Smirnov', 'assignedUserId' => $user->id]);

        $response = $this->post("/api/v1/crm_contacts.contact/{$id}/actions/convert");

        $response->assertOk();
        $this->assertOutboxContains('crm_contacts.contact.converted', ['contactId' => $id]);
    }

    public function testPolicyHidesForeignContacts(): void { /* фильтр политики попадает в SQL; чужая запись — 404 */ }
    public function testCannotReadForeignTables(): void { /* роль модуля видит только свои таблицы и *_api соседей */ }
}
```

Контрактные тесты обязательны: они ловят случайное изменение публичного контракта до релиза.

---

## 12. Включение в доменный сервис и сборка образа

Доменный сервис — набор модулей и пакетов расширений, собранный в один образ. Пакеты подключаются при сборке, горячей подгрузки нет ([ADR-0006](../adr/0006-two-extension-channels.md)).

Шаги (v0):

1. Добавить PHP-пакет модуля в composer-зависимости доменного сервиса и npm-пакет remote (если есть) в его фронтенд-сборку.
2. Собрать remotes (Rspack); статика попадает в образ.
3. Проверить манифесты на этапе сборки той же проверкой, что выполняет Kernel при старте: несовместимость должна ронять сборку, а не прод.
4. Собрать образ доменного сервиса.
5. При развёртывании координатор под advisory lock применяет новые миграции описаний сущностей, затем воркеры перезапускаются по очереди (rolling).
6. При старте доменный сервис регистрирует свои модули в Meta ([ADR-0035](../adr/0035-naming-and-routing.md)). Meta получает обновлённые описания, раскладки, словари и список remotes; Gateway по этому реестру направляет `/api/v1/{entity}` в сервис-владелец. Доменные сервисы обновляют кеш описаний по `SchemaChanged`.

```bash
# API предварительный (v0) — имена команд условные
composer require bearap/module-crm-contacts:^1.2
npm install @bearap/module-crm-contacts@^1.2
bear modules:check           # проверка манифестов и совместимости (module-manifest.md)
docker build -t my-solution/crm-service:2026.11 .
```

---

## 13. Версионирование и deprecation

Модуль версионируется по semver ([ADR-0026](../adr/0026-public-contract-versioning.md)). Публичный контракт модуля:

- описания сущностей (поля, типы, связи) и их `id`;
- стабильные `id` элементов раскладок и меню;
- read-only представления схемы `<module>_api` и их колонки ([ADR-0033](../adr/0033-module-api-views-and-shared-connection.md));
- action-эндпоинты и их схемы входа и выхода;
- схемы интеграционных событий (`schemaVersion`);
- интерфейсы в `src/Api/`;
- точки расширения, которые модуль предоставляет, и сигнатуры их обработчиков;
- ключи перевода, на которые могут ссылаться слои.

| Изменение | Версия |
|---|---|
| Добавить поле, элемент раскладки, action, событие, поле в событие | minor |
| Исправление без изменения контракта | patch |
| Удалить или переименовать поле, `id` элемента, action, метод API, колонку представления `*_api`; сменить тип поля (кроме расширения) | major, только после deprecated |

Порядок удаления:

1. Пометить элемент `"deprecated": { "since": "1.3.0", "replacement": "…" }` в метаданных или `@deprecated` в PHP/TS.
2. Kernel и Studio предупреждают о слоях и пакетах, которые используют устаревшее.
3. Удалить не раньше следующего мажора; поднять нижнюю границу `platform` или мажор модуля.
