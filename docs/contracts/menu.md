# Раскладка главного меню

> Статус: **v0.1.0**. Схема: [`menu.schema.json`](menu.schema.json). Пример: [`examples/menu.json`](examples/menu.json).
> Общие типы (`Intent`, `Guard`, `TranslationKey`, `IconKey`) — [common.md](common.md).

## 1. Общее описание

Раскладка меню описывает шапку Shell: логотип, основную навигацию, быстрые действия и сервисное меню. Shell загружает её один раз при старте: `GET /meta/v1/layouts/platform/main-menu`. Meta собирает меню из слоёв: каждый модуль добавляет свои пункты патчем по `id` ([ADR-0017](../adr/0017-layered-metadata-by-stable-id.md)) и удаляет пункты, недоступные пользователю по правам.

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `layoutType` | `"menu"` | да | Тип раскладки. |
| `layoutId` | `LayoutId` | да | Обычно `platform/main-menu`. |
| `logo` | `Logo` | да | Логотип слева в шапке. |
| `primaryButtonArea` | `Array<MenuItem>` | да | Основная навигация по разделам. |
| `fastActionButtonArea` | `Array<MenuItem>` | да | Быстрые действия: «Создать», глобальный поиск. |
| `serviceButtonArea` | `Array<MenuItem>` | да | Сервисное меню: пользователи, настройки, справка. |

---

## 2. Секция `logo`

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `id` | `ElementId` | да | Идентификатор (обычно `logo`). |
| `icon` | `IconKey` | нет | Иконка из дизайн-системы. Взаимоисключающее с `imageFileId`. |
| `imageFileId` | `string` | нет | `fileId` изображения в File Storage, если логотип загружен в Studio ([ADR-0030](../adr/0030-files-via-file-storage.md)). |
| `label` / `labelText` | `TranslationKey` / `string` | да (один из) | Название рядом с логотипом и `alt`. Название инстанса, заданное в Studio, — типичный случай `labelText`. |
| `intents` | `Array<Intent>` | нет | Что сделать по клику (обычно открыть домашний дашборд). |

```json
"logo": {
  "id": "logo",
  "icon": "bearap-logo",
  "labelText": "Acme CRM",
  "intents": [
    { "intentArea": "mainContent", "intentType": "dashboard", "request": { "url": "/meta/v1/layouts/platform/home-dashboard" } }
  ]
}
```

---

## 3. Элемент меню (`MenuItem`)

Общий тип для `primaryButtonArea`, `fastActionButtonArea`, `serviceButtonArea`.

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `id` | `ElementId` | да | Стабильный идентификатор. Для раздела модуля принято `id` = имя модуля (`crm_contacts`). |
| `type` | `enum` | да | `menuItem`, `parent` или `input`. |
| `label` / `labelText` | `TranslationKey` / `string` | да (один из) | Текст пункта. Для `iconOnly` и `input` — `aria-label`. |
| `icon` | `IconKey` | нет | Иконка. |
| `iconOnly` | `boolean` | нет | Показывать только иконку. |
| `placeholder` | `TranslationKey` | нет | Только `input`: плейсхолдер поля ввода. |
| `guard` | `Guard` | нет | Охранное условие (обычно не нужно: права применяет Meta). |
| `intents` | `Array<Intent>` | для `menuItem`, `input` | Цепочка интентов. |
| `children` | `Array<MenuItem>` | для `parent` | Вложенные пункты выпадающего меню (рекурсивно). |

### 3.1 Значения `type`

| Значение | Описание |
|---|---|
| `menuItem` | Обычный пункт. По клику выполняет `intents`. |
| `parent` | Раскрывает выпадающее меню из `children`. Своих интентов нет. |
| `input` | Поле ввода (глобальный поиск). По Enter выполняет `intents`, введённая строка доступна как `{{input}}`. |

---

## 4. Переиспользуемые типы

- `Intent`, `IntentRequest`, `IntentArea`, `IntentType` — [common.md](common.md) §5.
- `Guard` — [common.md](common.md) §6.
- Тексты (`label`/`labelText`) — [common.md](common.md) §3.

---

## 5. Интерпретация `intentType` в меню

| intentType | Ожидаемое действие Shell |
|---|---|
| `list` | Открыть список в `mainContent` (раздел меню). |
| `edit` | Открыть форму создания, обычно в `modal` (быстрое действие «Создать»). |
| `dashboard` | Открыть дашборд в `mainContent`. |
| `search` | Открыть результаты глобального поиска; строка поиска — `{{input}}`. |
| `outerPage` | Открыть внешний URL в новой вкладке. |
| `vendor.module.type` | Обработчик расширения (например, открыть чат). |

Активным считается пункт, чей интент совпадает с текущим основным интентом по `intentType` и `request.url`.

---

## 6. Полный пример

Канонический файл — [`examples/menu.json`](examples/menu.json); он проверяется по схеме, при расхождении верен файл.

```json
{
  "layoutType": "menu",
  "layoutId": "platform/main-menu",
  "logo": {
    "id": "logo",
    "icon": "bearap-logo",
    "labelText": "Acme CRM",
    "intents": [
      {
        "intentArea": "mainContent",
        "intentType": "dashboard",
        "request": {
          "url": "/meta/v1/layouts/platform/home-dashboard"
        }
      }
    ]
  },
  "primaryButtonArea": [
    {
      "id": "dashboard",
      "type": "menuItem",
      "label": "platform.LBL_DASHBOARD",
      "icon": "apps",
      "intents": [
        {
          "intentArea": "mainContent",
          "intentType": "dashboard",
          "request": {
            "url": "/meta/v1/layouts/platform/home-dashboard"
          }
        }
      ]
    },
    {
      "id": "crm_contacts",
      "type": "menuItem",
      "label": "crm_contacts.LBL_MODULE_NAME",
      "icon": "users",
      "intents": [
        {
          "intentArea": "mainContent",
          "intentType": "list",
          "request": {
            "url": "/meta/v1/layouts/crm_contacts/contact-list"
          }
        }
      ]
    },
    {
      "id": "crm_accounts",
      "type": "menuItem",
      "label": "crm_accounts.LBL_MODULE_NAME",
      "icon": "building",
      "intents": [
        {
          "intentArea": "mainContent",
          "intentType": "list",
          "request": {
            "url": "/meta/v1/layouts/crm_accounts/account-list",
            "requestParams": {
              "filter[owner][equals]": "{{user.id}}"
            }
          }
        }
      ]
    }
  ],
  "fastActionButtonArea": [
    {
      "id": "create",
      "type": "parent",
      "label": "platform.LBL_CREATE",
      "icon": "plus",
      "iconOnly": true,
      "children": [
        {
          "id": "createContact",
          "type": "menuItem",
          "label": "crm_contacts.LBL_NEW_CONTACT",
          "icon": "user-plus",
          "intents": [
            {
              "intentArea": "modal",
              "intentType": "edit",
              "size": "large",
              "request": {
                "url": "/meta/v1/layouts/crm_contacts/contact-edit",
                "entity": "crm_contacts.contact"
              }
            }
          ]
        },
        {
          "id": "createAccount",
          "type": "menuItem",
          "label": "crm_accounts.LBL_NEW_ACCOUNT",
          "icon": "building-plus",
          "intents": [
            {
              "intentArea": "modal",
              "intentType": "edit",
              "size": "large",
              "request": {
                "url": "/meta/v1/layouts/crm_accounts/account-edit",
                "entity": "crm_accounts.account"
              }
            }
          ]
        }
      ]
    },
    {
      "id": "globalSearch",
      "type": "input",
      "label": "platform.LBL_SEARCH",
      "icon": "search",
      "placeholder": "platform.LBL_SEARCH_PLACEHOLDER",
      "intents": [
        {
          "intentArea": "mainContent",
          "intentType": "search",
          "request": {
            "url": "/meta/v1/layouts/platform/global-search",
            "requestParams": {
              "entities": "crm_contacts.contact,crm_accounts.account",
              "q": "{{input}}"
            }
          }
        }
      ]
    }
  ],
  "serviceButtonArea": [
    {
      "id": "users",
      "type": "menuItem",
      "label": "platform_users.LBL_MODULE_NAME",
      "icon": "user-cog",
      "intents": [
        {
          "intentArea": "mainContent",
          "intentType": "list",
          "request": {
            "url": "/meta/v1/layouts/platform_users/user-list"
          }
        }
      ]
    },
    {
      "id": "help",
      "type": "menuItem",
      "label": "platform.LBL_HELP",
      "icon": "help-circle",
      "intents": [
        {
          "intentArea": "outerPage",
          "intentType": "outerPage",
          "request": {
            "url": "https://docs.bearap.dev/"
          }
        }
      ]
    }
  ]
}
```

---

## 7. Рекомендации по реализации

1. **Загрузка.** Меню загружается при старте Shell вместе со словарём переводов и списком включённых remotes. Кеш — до смены набора ролей или версии слоёв (Meta сообщает её в `ETag`).
2. **Рендеринг по `type`.** `menuItem` → кнопка, которая отправляет `intents` в Intent Dispatcher с `layoutId` меню и `id` пункта. `parent` → кнопка с выпадающим меню из `children`. `input` → поле поиска; по Enter — `intents` с `input` в контексте шаблонов.
3. **Права.** Пункты, на раздел которых у пользователя нет права `view` (пункты создания — `create`), Meta удаляет ([access-policy.md](access-policy.md)). Если у `parent` не осталось `children`, Meta удаляет и его.
4. **Пункты модулей.** Модуль добавляет свой раздел патчем в `primaryButtonArea` и пункт создания — в `children` элемента `create`. Порядок пунктов задаётся патчами (`after`/`before` по `id`, [layout-layers.md](layout-layers.md)).
5. **Внешние ссылки.** `outerPage` всегда открывается в новой вкладке с `rel="noopener"`.

---

## 8. Изменения относительно черновика `menu_meta.md`

| Было | Стало |
|---|---|
| `primary_button_area`, `fast_action_button_area`, `service_button_area`, `child` | `primaryButtonArea`, `fastActionButtonArea`, `serviceButtonArea`, `children` |
| `name` + необязательный `id` | Только `id`, обязательный |
| `lbl: { name, type, value }` | `label` (ключ перевода) или `labelText` |
| `type: menu_item` | `type: menuItem` |
| `icon` — путь к SVG; `placeholder` — путь к иконке | `icon` — `IconKey`; `placeholder` — ключ перевода |
| `/meta-service/list/crm_contacts/main-list` | `/meta/v1/layouts/crm_contacts/contact-list` |
| `$input`, `request_params` | `{{input}}`, `requestParams` |
| `Dashboard`, `OuterPage` | `dashboard`, `outerPage` |
| Бизнес-параметры в меню (`offset`, `save_query`) | Убраны: пагинация и сохранённые фильтры — забота списка |
| Добавлен корень `layoutType`/`layoutId`; `guard` у пункта | |
