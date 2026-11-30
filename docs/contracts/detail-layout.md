# Раскладка карточки записи

> Статус: **v0.2.0**. Схема: [`detail-layout.schema.json`](detail-layout.schema.json). Пример: [`examples/detail-layout.json`](examples/detail-layout.json).
> Общие типы — [common.md](common.md). Поля и связи — [entity-definition.md](entity-definition.md).

## 1. Общее описание

Раскладка `detail` описывает карточку просмотра одной записи: заголовок, панель действий, панели с полями и подпанели связанных записей. Раскладка не содержит данных: интент `detail` несёт `request.entity` и `request.id`, и Shell загружает запись `GET /api/v1/{entity}/{id}` параллельно с раскладкой ([ADR-0028](../adr/0028-layout-separate-from-record-data.md), [common.md](common.md) §9). Подпанели загружаются по своим раскладкам.

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `layoutType` | `"detail"` | да | Тип раскладки. |
| `layoutId` | `LayoutId` | да | Например `crm_contacts/contact-detail`. |
| `entity` | `EntityRef` | да | Сущность карточки: `crm_contacts.contact`. Совпадает с `request.entity` открывающего интента. |
| `dataSource` | `RecordDataSource` | нет | Только для нестандартного источника записи (§2); `createApi` запрещён. |
| `title` | `PageTitle` | да | Иконка, крошки, кнопки заголовка. |
| `buttonsMenu` | `Array<ButtonGroup>` | нет | Панель действий под заголовком, сгруппированная. |
| `columns` | `integer` 1–4 | нет | Число колонок сетки панелей (по умолчанию 1). |
| `panels` | `Array<Panel>` | да | Панели с полями. |
| `subpanels` | `Array<Subpanel>` | нет | Связанные записи и прочие встроенные блоки. |

---

## 2. Нестандартный источник: `dataSource`

Обычно не пишется. Нужен, только если запись читается не из `/api/v1/{entity}/{id}`; тогда данные запрашиваются после раскладки (последовательно).

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `api` | `Template` | да | URL записи; шаблоны — по `params` (`{{params.id}}`, `{{params.entity}}`, `requestParams`). Если подстановка пуста — ошибка «запись не указана». |

---

## 3. Секция `title`

`PageTitle` ([common.md](common.md) §8): `icon`, `firstRow`, `secondRow`, `titleButtons`.

Типично: `firstRow` — «Контакты» (`link` → `list`) и имя записи (`text`, `labelText: "{{record.fullName}}"`); `secondRow` — крошка `field` с `updatedAt`; `titleButtons` — «Редактировать» и кнопка открытия боковой панели (`drawer`).

---

## 4. Секция `buttonsMenu`

Массив групп кнопок (`ButtonGroup`, [common.md](common.md) §7.2). Shell рисует группы слева направо с разделителями; кнопки `type: dropdown` раскрывают `children` («Ещё…»).

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `id` | `ElementId` | да | Идентификатор группы. |
| `buttons` | `Array<Button>` | да | Кнопки группы. |

### 4.1 Условия показа и права

| Черновик | Новый контракт |
|---|---|
| `custom_acl_check: { acl_module_name, acl_action_name }` | Не пишется. Meta проверяет права роли и **удаляет** кнопку, если действие недоступно. Право на действие определяется по интенту кнопки: `edit` — право `edit` на `request.entity`, `delete` — `delete`, `action` на `…/actions/<name>` — отдельное право `action:<name>` ([ADR-0015](../adr/0015-layered-access-model.md)). Для конкретной записи Shell дополнительно скрывает кнопку, если действия нет в `meta.allowedActions` ответа Record API ([common.md](common.md) §9.2). |
| `custom_acl_check: { acl_module_cheker }` у подпанели | Не пишется. Meta удаляет подпанель, если у роли нет права `view` на сущность её раскладки. |
| `custom_display: true` (показ по условию) | `guard` с `effect: hide` / `disable` / `block` и выражением по `record`, `user`, `params`. |
| Первый интент цепочки — «проверка» (`check_blocked_to_add_popup`) | `guard` с `effect: block` и `otherwise`, либо перехватчик `before` из пакета ([ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md)). |

Пример: «Привязать к контрагенту» доступна, только если у контакта ещё нет контрагента; иначе по клику открывается карточка текущего контрагента.

```json
"guard": {
  "expression": { "field": "record.accountId", "operator": "isEmpty" },
  "effect": "block",
  "message": "crm_contacts.ERR_ALREADY_LINKED",
  "otherwise": [
    {
      "intentArea": "drawer",
      "intentType": "detail",
      "request": {
        "url": "/meta/v1/layouts/crm_accounts/account-detail",
        "entity": "crm_accounts.account",
        "id": "{{record.accountId}}"
      }
    }
  ]
}
```

---

## 5. Секции `columns` и `panels`

Сетка панелей та же, что в форме ([common.md](common.md) §10). Особенности для `detail`:

| Ключ `FieldCell` | Поведение в `detail` |
|---|---|
| `variant: heading` | Крупный заголовочный текст (бывшие `custom_style: title`, `style_type: [h1, …]`). |
| `inlineEdit` | Разрешить правку поля прямо в карточке. Сохранение — `PATCH /api/v1/{entity}/{id}` (при нестандартном источнике — `PATCH dataSource.api`) одного поля. Meta снимает флаг, если у роли нет права изменять поле; Shell — если поле есть в `meta.readOnlyFields` записи. |
| `readOnly`, `defaultValue`, `placeholder` | Не используются. |

Значения отображаются компонентами по типу поля из описания сущности: enum — переведённая подпись опции, связь — ссылка на карточку связанной записи, файл — превью из File Storage. Составные поля (средства связи, теги) — отдельные типы полей описания сущности, их компонент регистрирует модуль в Реестре расширений; в раскладке они такие же ячейки `field`.

---

## 6. Секция `subpanels`

Подпанель — встроенный блок под панелями карточки, обычно список связанных записей. В отличие от черновика, подпанель **не интент**: она не открывается в области, а встраивается, и её содержимое описывается собственной раскладкой.

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `id` | `ElementId` | да | Идентификатор подпанели. |
| `type` | `"list"` / `ExtensionKey` | да | `list` — встроенная раскладка списка ([list-layout.md](list-layout.md)); иначе компонент расширения (комментарии, лента активностей). |
| `label` / `labelText` | `TranslationKey` / `string` | да (один из) | Заголовок. |
| `icon` | `IconKey` | нет | Иконка. |
| `relationship` | `string` | нет | Имя связи из описания сущности. Нужно Studio и для счётчика. |
| `request` | `IntentRequest` | да | Раскладка содержимого и параметры: `requestParams: { "contactId": "{{record.id}}" }` становятся `params` встроенной раскладки. |
| `showCount` | `boolean` | нет | Показывать число записей в заголовке (бывшее «Вакансии(2)» в тексте `lbl`). Число берётся из ответа Record API встроенного списка. |
| `collapsed` | `boolean` | нет | Свёрнута по умолчанию; содержимое загружается при раскрытии. |
| `guard` | `Guard` | нет | Условие показа. |

| `type` | Ожидаемое действие Shell |
|---|---|
| `list` | Загрузить раскладку по `request.url`, отрисовать компактный список; интенты его строк работают как обычно (`rowIntents` обычно открывают `drawer`). |
| `vendor.module.name` | Отрисовать компонент из Реестра расширений, передав ему вычисленные `request.url` и `requestParams`. Пример — стандартный компонент Shell `bearap.shell.auditLog`, который показывает журнал аудита записи из `GET /api/v1/{entity}/{id}/audit` ([ADR-0036](../adr/0036-audit-and-sensitive-fields.md)). |

---

## 7. Интерпретация `intentArea` в карточке

| Где | Типичная область | Пример |
|---|---|---|
| `titleButtons` «Редактировать» | `mainContent` | Переход на `edit` той же записи. |
| Кнопка связанной записи | `drawer` | Карточка контрагента сбоку (бывшая `RightPanel`). |
| Быстрое создание связанной записи | `modal` + `size` | Создание контрагента (бывшие `Popup`/`CustomPopup` с `size: S/M/L`). |
| Эндпоинт-действие | `null` | `action` → `POST /api/v1/crm_contacts.contact/{id}/actions/sendInvite` ([ADR-0029](../adr/0029-generated-uniform-record-api.md)); право `action:sendInvite`. |
| Удаление | `null` | `delete` с `request.entity`/`request.id`, затем `list` в `mainContent`. |
| Обновить карточку | `null` | `refresh` после `action`, который изменил запись. |

---

## 8. Полный пример

Канонический файл — [`examples/detail-layout.json`](examples/detail-layout.json); он проверяется по схеме, при расхождении верен файл.

```json
{
  "layoutType": "detail",
  "layoutId": "crm_contacts/contact-detail",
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
        "type": "text",
        "labelText": "{{record.fullName}}"
      }
    ],
    "secondRow": [
      {
        "id": "lastModified",
        "type": "field",
        "label": "platform.LBL_LAST_MODIFIED",
        "field": "updatedAt"
      }
    ],
    "titleButtons": [
      {
        "id": "edit",
        "label": "platform.LBL_EDIT",
        "icon": "edit",
        "iconOnly": true,
        "variant": "primary",
        "size": "large",
        "guard": {
          "expression": {
            "field": "record.status",
            "operator": "notEquals",
            "value": "archived"
          },
          "effect": "disable",
          "message": "crm_contacts.ERR_ARCHIVED_READONLY"
        },
        "intents": [
          {
            "intentArea": "mainContent",
            "intentType": "edit",
            "request": {
              "url": "/meta/v1/layouts/crm_contacts/contact-edit",
              "entity": "crm_contacts.contact",
              "id": "{{record.id}}"
            }
          }
        ]
      },
      {
        "id": "convert",
        "label": "crm_contacts.LBL_CONVERT",
        "icon": "convert",
        "variant": "secondary",
        "size": "large",
        "intents": [
          {
            "intentArea": "modal",
            "intentType": "edit",
            "size": "medium",
            "request": {
              "url": "/meta/v1/layouts/crm_contacts/contact-convert",
              "entity": "crm_contacts.contact",
              "id": "{{record.id}}"
            }
          }
        ]
      },
      {
        "id": "accountCard",
        "label": "crm_contacts.LBL_ACCOUNT_CARD",
        "icon": "menu-left",
        "variant": "tertiary",
        "size": "large",
        "guard": {
          "expression": {
            "field": "record.accountId",
            "operator": "isNotEmpty"
          },
          "effect": "hide"
        },
        "intents": [
          {
            "intentArea": "drawer",
            "intentType": "detail",
            "size": "medium",
            "request": {
              "url": "/meta/v1/layouts/crm_accounts/account-detail",
              "entity": "crm_accounts.account",
              "id": "{{record.accountId}}"
            }
          }
        ]
      }
    ]
  },
  "buttonsMenu": [
    {
      "id": "mainActions",
      "buttons": [
        {
          "id": "linkAccount",
          "label": "crm_contacts.LBL_LINK_ACCOUNT",
          "icon": "plus",
          "guard": {
            "expression": {
              "field": "record.accountId",
              "operator": "isEmpty"
            },
            "effect": "block",
            "message": "crm_contacts.ERR_ALREADY_LINKED",
            "otherwise": [
              {
                "intentArea": "drawer",
                "intentType": "detail",
                "request": {
                  "url": "/meta/v1/layouts/crm_accounts/account-detail",
                  "entity": "crm_accounts.account",
                  "id": "{{record.accountId}}"
                }
              }
            ]
          },
          "intents": [
            {
              "intentArea": "modal",
              "intentType": "list",
              "size": "large",
              "request": {
                "url": "/meta/v1/layouts/crm_accounts/account-picker",
                "requestParams": {
                  "contactId": "{{record.id}}"
                }
              }
            }
          ]
        },
        {
          "id": "createAccount",
          "label": "crm_accounts.LBL_NEW_ACCOUNT",
          "icon": "building-plus",
          "intents": [
            {
              "intentArea": "modal",
              "intentType": "edit",
              "size": "large",
              "request": {
                "url": "/meta/v1/layouts/crm_accounts/account-edit",
                "entity": "crm_accounts.account",
                "requestParams": {
                  "primaryContactId": "{{record.id}}"
                }
              }
            }
          ]
        },
        {
          "id": "more",
          "type": "dropdown",
          "label": "platform.LBL_MORE_ACTIONS",
          "icon": "more-vertical",
          "iconOnly": true,
          "children": [
            {
              "id": "sendInvite",
              "label": "crm_contacts.LBL_ACTION_SEND_INVITE",
              "icon": "download",
              "intents": [
                {
                  "intentArea": null,
                  "intentType": "action",
                  "request": {
                    "url": "/api/v1/crm_contacts.contact/{{record.id}}/actions/sendInvite"
                  }
                }
              ]
            },
            {
              "id": "duplicate",
              "label": "crm_contacts.LBL_DUPLICATE",
              "icon": "copy",
              "intents": [
                {
                  "intentArea": "modal",
                  "intentType": "edit",
                  "size": "large",
                  "request": {
                    "url": "/meta/v1/layouts/crm_contacts/contact-edit",
                    "entity": "crm_contacts.contact",
                    "requestParams": {
                      "copyFrom": "{{record.id}}"
                    }
                  }
                }
              ]
            },
            {
              "id": "delete",
              "label": "platform.LBL_DELETE",
              "icon": "trash",
              "variant": "danger",
              "intents": [
                {
                  "intentArea": null,
                  "intentType": "delete",
                  "request": {
                    "entity": "crm_contacts.contact",
                    "id": "{{record.id}}"
                  }
                },
                {
                  "intentArea": "mainContent",
                  "intentType": "list",
                  "request": {
                    "url": "/meta/v1/layouts/crm_contacts/contact-list"
                  }
                }
              ]
            }
          ]
        }
      ]
    }
  ],
  "columns": 2,
  "panels": [
    {
      "id": "defaultPanel",
      "rows": [
        {
          "id": "defaultRow1",
          "cells": [
            {
              "id": "fullName",
              "type": "field",
              "field": "fullName",
              "variant": "heading"
            },
            {
              "id": "photo",
              "type": "field",
              "field": "photo",
              "rowSpan": 3
            }
          ]
        },
        {
          "id": "defaultRow2",
          "cells": [
            {
              "id": "accountName",
              "type": "field",
              "field": "account.name"
            }
          ]
        },
        {
          "id": "defaultRow3",
          "cells": [
            {
              "id": "phone",
              "type": "field",
              "field": "phone"
            },
            {
              "id": "email",
              "type": "field",
              "field": "email"
            }
          ]
        }
      ]
    },
    {
      "id": "commonInfoPanel",
      "label": "crm_contacts.LBL_PANEL_COMMON_INFO",
      "collapsible": true,
      "rows": [
        {
          "id": "commonRow1",
          "cells": [
            {
              "id": "status",
              "type": "field",
              "field": "status",
              "inlineEdit": true
            },
            {
              "id": "birthDate",
              "type": "field",
              "field": "birthDate",
              "inlineEdit": true
            }
          ]
        },
        {
          "id": "commonRow2",
          "cells": [
            {
              "id": "tags",
              "type": "field",
              "field": "tags",
              "inlineEdit": true
            },
            {
              "id": "isVip",
              "type": "field",
              "field": "isVip",
              "inlineEdit": true
            }
          ]
        },
        {
          "id": "commonRow3",
          "cells": [
            {
              "id": "assignedUser",
              "type": "field",
              "field": "assignedUser.fullName"
            }
          ]
        },
        {
          "id": "commonRow4",
          "cells": [
            {
              "id": "createdAt",
              "type": "field",
              "field": "createdAt"
            },
            {
              "id": "commonSpacer",
              "type": "spacer"
            }
          ]
        }
      ]
    }
  ],
  "subpanels": [
    {
      "id": "phones",
      "type": "list",
      "label": "crm_contacts.LBL_SUBPANEL_PHONES",
      "icon": "phone",
      "relationship": "phones",
      "showCount": true,
      "request": {
        "url": "/meta/v1/layouts/crm_contacts/contact-phones-subpanel",
        "requestParams": {
          "contactId": "{{record.id}}"
        }
      }
    },
    {
      "id": "related",
      "type": "list",
      "label": "crm_contacts.LBL_SUBPANEL_RELATED",
      "icon": "users",
      "relationship": "related",
      "request": {
        "url": "/meta/v1/layouts/crm_contacts/related-contacts-subpanel",
        "requestParams": {
          "contactId": "{{record.id}}"
        }
      }
    },
    {
      "id": "history",
      "type": "bearap.shell.auditLog",
      "label": "platform.LBL_SUBPANEL_HISTORY",
      "icon": "clock",
      "collapsed": true,
      "request": {
        "url": "/api/v1/crm_contacts.contact/{{record.id}}/audit"
      }
    }
  ]
}
```

---

## 9. Рекомендации по реализации

1. **Загрузка.** Параллельно: раскладка (Meta), описание сущности и запись `GET /api/v1/{entity}/{id}` по `request.entity`/`request.id`. Если раскладка уже в кеше Shell, в запрос записи можно добавить `fields=<поля панелей, шаблонов и guard>`; при холодном кеше запрос уходит без `fields`. При нестандартном `dataSource` запись запрашивается после раскладки.
   Перед отрисовкой Shell накладывает `meta.hiddenFields`, `meta.readOnlyFields`, `meta.allowedActions` из ответа ([common.md](common.md) §9.2).
2. **Guard.** Вычисляются после загрузки записи. До загрузки элементы с guard показываются неактивными (скелетон).
3. **Подпанели.** Загружаются лениво: при появлении в области видимости или при раскрытии.
4. **Обновление.** После `saveForm` в модалке/панели, которая затрагивает текущую запись, и по интенту `refresh` Shell перезапрашивает запись и видимые подпанели. Изменения от других пользователей Shell узнаёт по SSE-каналу Gateway ([ADR-0037](../adr/0037-gateway-static-sse-observability.md)).
5. **Ошибки.** `404` от Record API (в том числе запись, скрытая политикой, [ADR-0015](../adr/0015-layered-access-model.md)) — заглушка «запись не найдена или недоступна» вместо карточки; раскладка при этом не перезапрашивается.

---

## 10. Изменения относительно черновика `detail.json`

| Было | Стало |
|---|---|
| Поля панелей с полным vardef (`dbType`, `len`, `massupdate`, `importable`, `studio`, `audited`, …), `value`, `option`, `lbl` | Ячейка `{ id, type: field, field }`. Свойства поля — в описании сущности, значения — из Record API. |
| `title.main` / `title.secondary` | `title.firstRow` / `title.secondRow` |
| Крошка `menu_button` с именем кандидата | `text` + `labelText: "{{record.fullName}}"` |
| `lbl.fromField: "date_modified"` | Крошка `type: field`, `field: updatedAt` |
| `buttons_menu: Array<Array<Button>>` | `buttonsMenu: Array<ButtonGroup>` (группе нужен `id` для патчей) |
| `type: parent` у кнопки | `type: dropdown` |
| `customRightPanelButton` + `intentArea: RightPanel` | Обычная кнопка, `intentArea: drawer` |
| `custom_acl_check`, `custom_display` | Удаление элемента Meta + `guard` |
| `subpanels.panelColumn[]` с `intentArea: subpanelUpload` | `subpanels[]` с `type` и `request` на раскладку списка |
| Интенты с `module`, `action`, `size: S/M/L`, legacy-URL | `request.url` на `/meta/v1/layouts/…` или `/api/v1/…`, `request.entity`/`request.id` для записи, `size: small/medium/large/full` |
| Запись — по `dataSource` раскладки | Запись — по `entity`/`id` интента; `dataSource` только для нестандартного источника |
| Иконки — пути к SVG модуля | `IconKey` |
