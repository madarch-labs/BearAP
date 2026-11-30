# Раскладка формы редактирования

> Статус: **v0.2.0**. Схема: [`edit-layout.schema.json`](edit-layout.schema.json). Пример: [`examples/edit-layout.json`](examples/edit-layout.json).
> Общие типы — [common.md](common.md). Поля и их типы — [entity-definition.md](entity-definition.md).

## 1. Общее описание

Раскладка `edit` описывает форму создания и редактирования одной записи: заголовок с крошками и кнопками, панели с полями и скрытые поля. Shell получает раскладку от Meta (`GET /meta/v1/layouts/<module>/<layoutName>`), а запись — отдельно и параллельно из Record API по `request.entity` и `request.id` открывшего интента ([ADR-0028](../adr/0028-layout-separate-from-record-data.md), [common.md](common.md) §9).

Одна раскладка обслуживает оба режима:

| Режим | Когда | Данные | Сохранение |
|---|---|---|---|
| Создание | У интента нет `request.id` (или он пуст после подстановки) | Значения по умолчанию из описания сущности, `defaultValue` ячеек, `hiddenFields` | `POST /api/v1/{entity}` |
| Редактирование | Есть `request.id` | `GET /api/v1/{entity}/{id}` | `PATCH /api/v1/{entity}/{id}` (только изменённые поля) |

`{entity}` и `{id}` берутся из интента; в раскладке они доступны как `{{params.entity}}` и `{{params.id}}`.

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `layoutType` | `"edit"` | да | Тип раскладки. |
| `layoutId` | `LayoutId` | да | Например `crm_contacts/contact-edit`. |
| `entity` | `EntityRef` | да | Сущность формы: `crm_contacts.contact`. Отсюда Shell берёт типы, обязательность, enum-опции, подписи и значения по умолчанию полей; Meta — проверку полей и права. Совпадает с `request.entity` открывающего интента. |
| `dataSource` | `RecordDataSource` | нет | Только для нестандартного источника записи (§2); здесь `createApi` обязателен. |
| `title` | `PageTitle` | да | Заголовок: иконка, крошки, кнопки. |
| `form` | `Form` | да | Сетка панелей и скрытые поля. |

---

## 2. Нестандартный источник: `dataSource`

Обычно `dataSource` не пишется: Shell сам строит URL Record API по `entity` и `id` интента. `dataSource` нужен, только если запись читается и сохраняется не через стандартный `/api/v1/{entity}/{id}` ([ADR-0028](../adr/0028-layout-separate-from-record-data.md)). Тогда Shell запрашивает данные только после получения раскладки (последовательно).

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `api` | `Template` | да | URL записи; чтение — `GET`, сохранение — `PATCH`. Пустая подстановка — режим создания. |
| `createApi` | `Template` | да | URL для `POST` при создании. |

Шаблоны вычисляются по `params`: в них есть `{{params.entity}}`, `{{params.id}}` и `requestParams` интента.

---

## 3. Секция `title`

Тип `PageTitle` ([common.md](common.md) §8).

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `icon` | `IconKey` | нет | Иконка страницы. |
| `firstRow` | `Array<Crumb>` | да | Крошки: раздел → запись → «Редактирование». |
| `secondRow` | `Array<Crumb>` | нет | Служебная строка (дата изменения — крошка `type: field`). |
| `titleButtons` | `Array<Button>` | нет | Обычно «Отменить» (`cancel`) и «Сохранить» (`saveForm` → `detail`). |

Данные записи в заголовке — только через шаблоны и крошки-поля:

```jsonc
{ "id": "crumbRecord", "type": "link", "labelText": "{{record.fullName}}", "intents": [ … ] }
{ "id": "lastModified", "type": "field", "label": "platform.LBL_LAST_MODIFIED", "field": "updatedAt" }
```

В режиме создания записи нет, поэтому такие крошки скрываются `guard` по `params.id` (см. пример): `params.id` — это `request.id` открывшего интента.

### 3.1 Кнопки формы

| intentType | Описание |
|---|---|
| `saveForm` | `intentArea: null`. Валидирует и сохраняет форму. Результат (`response`) — сохранённая запись. |
| `cancel` | `intentArea: null`. Закрывает форму без сохранения. |
| `close` | `intentArea: null`. Закрывает модалку/панель с формой; обычно идёт после `saveForm`. |

После `saveForm` обычно идёт переход на карточку: интент `detail` с `"entity": "crm_contacts.contact"` и `"id": "{{response.id}}"`. Если форма открыта в модалке, вместо перехода ставится `close`: список под модалкой обновится по событию сохранения.

---

## 4. Секция `form`

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `columns` | `integer` 1–4 | да | Число колонок сетки (бывший `schema.columns`). |
| `panels` | `Array<Panel>` | да | Панели с полями ([common.md](common.md) §10). |
| `hiddenFields` | `Array<HiddenField>` | нет | Поля, которые не показываются, но отправляются при сохранении. |

### 4.1 Панель (`Panel`), строка (`PanelRow`), ячейка (`Cell`)

Описаны в [common.md](common.md) §10. Кратко:

```json
{
  "id": "mainPanel",
  "label": "crm_contacts.LBL_PANEL_MAIN",
  "collapsible": true,
  "rows": [
    {
      "id": "mainRow1",
      "cells": [
        { "id": "lastName", "type": "field", "field": "lastName" },
        { "id": "birthDate", "type": "field", "field": "birthDate" }
      ]
    }
  ]
}
```

Ячейка поля ссылается на поле описания сущности по `field` и **не содержит** значения, типа, обязательности и опций. Особенности для `edit`:

| Ключ `FieldCell` | Поведение в `edit` |
|---|---|
| `readOnly` | Поле показывается, но не редактируется и не отправляется. Meta ставит `readOnly: true`, если у роли есть право на просмотр поля, но нет права на изменение ([ADR-0015](../adr/0015-layered-access-model.md)). Поле без права просмотра Meta удаляет. Для конкретной записи Shell дополнительно делает поле `readOnly` по `meta.readOnlyFields` и скрывает по `meta.hiddenFields` ответа Record API ([common.md](common.md) §9.2). |
| `defaultValue` | Начальное значение в режиме создания: `"{{params.accountId}}"` (создание контакта из карточки контрагента) или литерал. |
| `placeholder`, `help` | Ключи перевода. |
| `widget` | Переопределение редактора: `textarea` вместо однострочного поля и т. п. |
| `inlineEdit` | Не используется. |

### 4.2 Скрытое поле (`HiddenField`)

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `id` | `ElementId` | да | Идентификатор. |
| `field` | `FieldName` | да | Поле описания сущности. |
| `value` | `TemplateValue` | да | Значение: шаблон (`{{params.candidateId}}`) или литерал. |
| `applyOn` | `enum` | нет | `create` (по умолчанию) — только при создании; `always` — и при каждом сохранении. |

Скрытое поле — не способ передать данные записи в раскладку: значение всегда вычисляется из `params`, `user` или литерала.

---

## 5. Как Shell отрисовывает поле

Компонент ячейки выбирается так: `widget` ячейки → иначе компонент по типу поля из описания сущности, зарегистрированный в Реестре расширений. Обязательность, ограничения (длина, диапазон), опции enum, формат даты/числа — тоже из описания сущности.

| Тип поля (entity-definition) | Компонент по умолчанию |
|---|---|
| строковые | Текстовое поле |
| дата, дата-время | Выбор даты в формате пользователя (`user.locale`, `user.timezone`) |
| enum / multienum | Выпадающий список; опции и их ключи перевода — из описания сущности |
| связь manyToOne | Поиск записи связанной сущности |
| файл / изображение | Загрузка в File Storage по presigned URL, запись хранит `fileId` ([ADR-0030](../adr/0030-files-via-file-storage.md)) |

Точный перечень типов полей и компонентов — в [entity-definition.md](entity-definition.md).

---

## 6. Интерпретация `intentType` в форме

| intentType | Ожидаемое действие Shell |
|---|---|
| `saveForm` | Валидация на клиенте (обязательность, типы) → `POST /api/v1/{entity}` или `PATCH /api/v1/{entity}/{id}` (при `dataSource` — `POST createApi` / `PATCH api`) → ошибки RFC 9457 показываются у полей, цепочка прерывается → при успехе `response` = запись. |
| `cancel` | Есть изменения — подтверждение. Закрыть модалку/панель или вернуться к предыдущему основному интенту. |
| `close` | Закрыть модалку/панель формы (после успешного `saveForm`). |
| `list`, `detail` | Навигация из крошек и после сохранения. |

---

## 7. Полный пример

Канонический файл — [`examples/edit-layout.json`](examples/edit-layout.json); он проверяется по схеме, при расхождении верен файл.

```json
{
  "layoutType": "edit",
  "layoutId": "crm_contacts/contact-edit",
  "entity": "crm_contacts.contact",
  "title": {
    "icon": "users",
    "firstRow": [
      {
        "id": "crumbList",
        "type": "link",
        "label": "crm_contacts.LBL_MODULE_NAME",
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
        "id": "crumbRecord",
        "type": "link",
        "labelText": "{{record.fullName}}",
        "guard": {
          "expression": {
            "field": "params.id",
            "operator": "isNotEmpty"
          },
          "effect": "hide"
        },
        "intents": [
          {
            "intentArea": "mainContent",
            "intentType": "detail",
            "request": {
              "url": "/meta/v1/layouts/crm_contacts/contact-detail",
              "entity": "crm_contacts.contact",
              "id": "{{record.id}}"
            }
          }
        ]
      },
      {
        "id": "crumbModeEdit",
        "type": "text",
        "label": "platform.LBL_EDITING",
        "guard": {
          "expression": {
            "field": "params.id",
            "operator": "isNotEmpty"
          },
          "effect": "hide"
        }
      },
      {
        "id": "crumbModeCreate",
        "type": "text",
        "label": "platform.LBL_CREATING",
        "guard": {
          "expression": {
            "field": "params.id",
            "operator": "isEmpty"
          },
          "effect": "hide"
        }
      }
    ],
    "secondRow": [
      {
        "id": "lastModified",
        "type": "field",
        "label": "platform.LBL_LAST_MODIFIED",
        "field": "updatedAt",
        "guard": {
          "expression": {
            "field": "params.id",
            "operator": "isNotEmpty"
          },
          "effect": "hide"
        }
      }
    ],
    "titleButtons": [
      {
        "id": "cancel",
        "label": "platform.LBL_CANCEL",
        "variant": "secondary",
        "size": "large",
        "intents": [
          {
            "intentArea": null,
            "intentType": "cancel"
          }
        ]
      },
      {
        "id": "save",
        "label": "platform.LBL_SAVE",
        "variant": "primary",
        "size": "large",
        "intents": [
          {
            "intentArea": null,
            "intentType": "saveForm"
          },
          {
            "intentArea": "mainContent",
            "intentType": "detail",
            "request": {
              "url": "/meta/v1/layouts/crm_contacts/contact-detail",
              "entity": "crm_contacts.contact",
              "id": "{{response.id}}"
            }
          }
        ]
      }
    ]
  },
  "form": {
    "columns": 2,
    "panels": [
      {
        "id": "headerPanel",
        "rows": [
          {
            "id": "headerRow1",
            "cells": [
              {
                "id": "photo",
                "type": "field",
                "field": "photo",
                "rowSpan": 3
              }
            ]
          }
        ]
      },
      {
        "id": "mainPanel",
        "label": "crm_contacts.LBL_PANEL_MAIN",
        "collapsible": true,
        "rows": [
          {
            "id": "mainRow1",
            "cells": [
              {
                "id": "lastName",
                "type": "field",
                "field": "lastName"
              },
              {
                "id": "birthDate",
                "type": "field",
                "field": "birthDate"
              }
            ]
          },
          {
            "id": "mainRow2",
            "cells": [
              {
                "id": "firstName",
                "type": "field",
                "field": "firstName"
              },
              {
                "id": "email",
                "type": "field",
                "field": "email"
              }
            ]
          },
          {
            "id": "mainRow3",
            "cells": [
              {
                "id": "accountId",
                "type": "field",
                "field": "accountId",
                "defaultValue": "{{params.accountId}}"
              },
              {
                "id": "status",
                "type": "field",
                "field": "status",
                "defaultValue": "lead"
              }
            ]
          },
          {
            "id": "mainRow4",
            "cells": [
              {
                "id": "phone",
                "type": "field",
                "field": "phone"
              },
              {
                "id": "tags",
                "type": "field",
                "field": "tags"
              }
            ]
          },
          {
            "id": "mainRow5",
            "cells": [
              {
                "id": "notes",
                "type": "field",
                "field": "notes",
                "widget": "textarea",
                "colSpan": 2,
                "help": "crm_contacts.HLP_NOTES"
              }
            ]
          }
        ]
      },
      {
        "id": "financePanel",
        "label": "crm_contacts.LBL_PANEL_FINANCE",
        "collapsible": true,
        "collapsed": true,
        "guard": {
          "expression": {
            "field": "record.status",
            "operator": "notEquals",
            "value": "lead"
          },
          "effect": "hide"
        },
        "rows": [
          {
            "id": "financeRow1",
            "cells": [
              {
                "id": "creditLimit",
                "type": "field",
                "field": "creditLimit",
                "readOnly": true
              },
              {
                "id": "discountPercent",
                "type": "field",
                "field": "discountPercent"
              }
            ]
          }
        ]
      }
    ],
    "hiddenFields": [
      {
        "id": "candidateId",
        "field": "candidateId",
        "value": "{{params.candidateId}}",
        "applyOn": "create"
      }
    ]
  }
}
```

---

## 8. Рекомендации по реализации

1. **Загрузка.** Shell параллельно запрашивает раскладку (Meta), описание сущности `request.entity` (кеш) и, в режиме редактирования, запись `GET /api/v1/{entity}/{id}`. Если раскладка уже в кеше Shell, в запрос записи можно добавить `fields=<поля раскладки>`. При нестандартном `dataSource` запись запрашивается после раскладки.
2. **Режим.** Режим создания определяется отсутствием `request.id` (при `dataSource` — пустым `api` после подстановки). В этом режиме крошки и панели с `guard` по `record`/`params.id` скрываются.
3. **Сужение по записи.** Перед отрисовкой Shell накладывает `meta.hiddenFields`, `meta.readOnlyFields` и `meta.allowedActions` из ответа Record API ([common.md](common.md) §9.2).
4. **Рендеринг.** Сетка из `columns` колонок; в каждой строке ячейки занимают `colSpan` колонок, `rowSpan` растягивает ячейку вниз (фото). Панель без заголовка — шапка формы.
5. **Валидация.** На клиенте — только для UX, по описанию сущности. Доменный сервис валидирует всегда; его ошибки RFC 9457 сопоставляются с ячейками по имени поля.
6. **Сохранение.** `PATCH` отправляет только изменённые поля и `hiddenFields` с `applyOn: always`; `POST` — все заполненные поля и все `hiddenFields`. `readOnly`-поля не отправляются.
7. **Окно изменения схемы.** Если доменный сервис ответил `503` с problem type `schema-change-in-progress` ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md)), Shell сохраняет введённые данные в форме и предлагает повторить.
8. **Кастомизация.** Новое поле Studio добавляет в описание сущности (имя начинается с `x`, [ADR-0035](../adr/0035-naming-and-routing.md)) и патчем в раскладку (новая ячейка с `id`, например `studio.xLoyaltyLevel`). Пакет расширения добавляет кнопку патчем в `title.titleButtons` и, при необходимости, перехватчик на `save` ([ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md)).

---

## 9. Изменения относительно черновика `edit_meta_concept.md`

| Было | Стало |
|---|---|
| `first_row`, `second_row`, `title_buttons`, `hidden_fields`, `panel_id`, `schema.columns` | `firstRow`, `secondRow`, `titleButtons`, `hiddenFields`, `id` панели, `form.columns` |
| `icon` + `icon_uri` | `icon` (`IconKey`) |
| Крошка с именем записи «Смирнов Дмитрий» и датой «21.12.2023 15:30» | `labelText: "{{record.fullName}}"` и крошка `type: field` с `field: updatedAt` |
| Кнопка `type: menu_button`, `colorVisualClass`, `sizeVisualClass`, `name` | `Button` с `id`, `variant`, `size` |
| `SaveForm` с `url: /crm_entity_service/contacts/save` | `saveForm` без `request`: сохраняет в стандартный Record API по `entity`/`id` интента (или в `dataSource`) |
| `{$responce.id}` | `{{response.id}}` |
| Поле: `name`, `type`, `lbl`, `required`, `value`, `options`, `comments`, `actions` | Ячейка: `id`, `type: field`, `field`; тип, обязательность, опции, подпись — из описания сущности; значение — из Record API; `comments` — в описании сущности |
| `rows: Array<Array<Field>>` | `rows: Array<PanelRow>` с `id` и `cells` |
| `type: image` с `actions.link`/`actions.delete` | Тип поля «файл/изображение» из описания сущности, File Storage |
| Скрытое поле со значением `value: ""` | `HiddenField` с шаблоном `value` и `applyOn` |
| Добавлены: `layoutType`, `layoutId`, `entity`, необязательный `dataSource`, `guard`, `readOnly`, `defaultValue`, `colSpan`, `widget`, ячейки `spacer`/`widget` | |
