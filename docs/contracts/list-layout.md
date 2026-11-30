# Раскладка списка — черновик v0

> **Статус: черновик v0 (`0.0.2`).** Контракт может меняться несовместимо до версии 1.0; модули могут его использовать, но должны быть готовы к миграции. Черновика в `legacy-drafts` для списка не было, документ составлен по аналогии с `edit` и `detail` и по правилам Record API ([ADR-0029](../adr/0029-generated-uniform-record-api.md), [record-api.md](record-api.md)).
> Схема: [`list-layout.schema.json`](list-layout.schema.json). Пример: [`examples/list-layout.json`](examples/list-layout.json). Общие типы — [common.md](common.md).

## 1. Общее описание

Раскладка `list` описывает таблицу записей одной сущности: колонки, фильтры, быстрый поиск, массовые действия и что происходит при клике по строке. Данные Shell запрашивает у Record API по `dataSource`, добавляя к постоянным параметрам раскладки фильтры, сортировку и курсор, выбранные пользователем.

Та же раскладка используется как подпанель карточки ([detail-layout.md](detail-layout.md) §6) и как список выбора в модалке.

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `layoutType` | `"list"` | да | Тип раскладки. |
| `layoutId` | `LayoutId` | да | Например `crm_contacts/contact-list`. |
| `dataSource` | `ListDataSource` | да | Сущность, URL коллекции, постоянные параметры запроса. |
| `title` | `PageTitle` | нет | Заголовок и кнопки (обычно «Создать»). Во встроенном списке (подпанели) не показывается. |
| `columns` | `Array<Column>` | да | Колонки таблицы. |
| `quickSearch` | `QuickSearch` | нет | Строка быстрого поиска над таблицей. |
| `filters` | `Array<Filter>` | нет | Доступные фильтры. |
| `massActions` | `Array<Button>` | нет | Действия над выбранными строками. |
| `rowIntents` | `Array<Intent>` | нет | Что сделать по клику на строку. В шаблонах `record` — запись строки. |
| `rowActions` | `Array<Button>` | нет | Меню действий строки. |

---

## 2. Секция `dataSource` (`ListDataSource`)

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `entity` | `EntityRef` | да | `crm_contacts.contact`. |
| `api` | `Template` | да | URL коллекции: `/api/v1/crm_contacts.contact`. Для подпанели может быть URL связи: `/api/v1/crm_accounts.account/{{params.accountId}}/relationships/contacts`. |
| `query` | `object` | нет | Постоянные параметры, которые пользователь не может снять: `filter[<field>]`, `filter[<field>][<op>]`, `sort`. Значения — `TemplateValue`, для `in`/`between` — массив. |
| `pageSize` | `integer` | нет | `page[size]`; по умолчанию — 20, как в Record API. |

Итоговый запрос Shell:

```
GET {api}
  ?{query раскладки}                       ← постоянные, из раскладки
  &filter[<field>][<op>]=…                  ← фильтры пользователя (бизнес-параметры URL)
  &q=…                                      ← быстрый поиск (§4.1)
  &sort=-updatedAt                       ← сортировка пользователя, иначе query.sort
  &page[size]=25&page[after]=…             ← курсорная пагинация
  &fields=<поля колонок и шаблонов>
```

Фильтры пользователя, сортировка и курсор — бизнес-параметры URL ([routing.md](routing.md)): `/app/list/crm_contacts/contact-list?filter[status][in]=active&sort=fullName`. При конфликте постоянный фильтр раскладки сильнее пользовательского (они объединяются по AND).

Имена параметров (`filter`, `q`, `sort`, `page[size]`, `page[after]`, `fields`) и операторы (`FilterOperator` — подмножество операторов [expression.md](expression.md): `equals`, `in`, `contains`, `between`, `isEmpty`…) — по [record-api.openapi.yaml](record-api.openapi.yaml). Условия `filter[…]` объединяются через AND. Сложные фильтры (с OR) — `POST /api/v1/{entity}/query` с Expression в теле ([ADR-0029](../adr/0029-generated-uniform-record-api.md)); отдельного языка фильтров нет.

---

## 3. Колонка (`Column`)

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `id` | `ElementId` | да | По соглашению равен имени поля. |
| `field` | `FieldName` | да | Поле описания сущности или поле связанной записи (`account.name`, [common.md](common.md) §2.3). |
| `label` / `labelText` | `TranslationKey` / `string` | нет | Переопределение заголовка; по умолчанию — подпись поля. |
| `widget` | `WidgetKey` | нет | Компонент ячейки; по умолчанию — по типу поля. |
| `width` | `integer` | нет | Ширина в px; без значения — авто. |
| `align` | `enum` | нет | `start`, `center`, `end`. |
| `sortable` | `boolean` | нет | Разрешить сортировку (`sort=<field>` / `sort=-<field>`). Сортировка по полю связи: внутри доменного сервиса — по представлению `<module>_api` модуля-владельца ([ADR-0033](../adr/0033-module-api-views-and-shared-connection.md)), между сервисами — только по полям проекции ([ADR-0013](../adr/0013-cross-service-references-via-projections.md)). |
| `defaultHidden` | `boolean` | нет | Колонка доступна в настройке видимости, но скрыта по умолчанию. |
| `intents` | `Array<Intent>` | нет | Ячейка — ссылка; клик выполняет эти интенты вместо `rowIntents`. |
| `guard` | `Guard` | нет | Условие показа колонки (по `user`, `params`; не по `record`). |

Личные настройки пользователя (порядок, видимость, ширина колонок) — верхний слой кастомизации, патч по `id` колонок ([ADR-0017](../adr/0017-layered-metadata-by-stable-id.md)).

---

## 4. Быстрый поиск (`QuickSearch`) и фильтры (`Filter`)

### 4.1 `QuickSearch`

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `id` | `ElementId` | да | Идентификатор. |
| `placeholder` | `TranslationKey` | нет | Плейсхолдер. |

Введённая строка уходит в Record API параметром `q=`. Поиск идёт по полям, помеченным `searchable` в описании сущности ([ADR-0029](../adr/0029-generated-uniform-record-api.md), [entity-definition.md](entity-definition.md)); набор полей задаёт описание сущности, а не раскладка. Строка поиска — бизнес-параметр URL, как фильтры.

### 4.2 `Filter`

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `id` | `ElementId` | да | Идентификатор. |
| `field` | `FieldName` | да | Поле фильтра. |
| `label` / `labelText` | `TranslationKey` / `string` | нет | Переопределение подписи. |
| `operators` | `Array<string>` | да | Разрешённые операторы. |
| `defaultOperator` | `string` | нет | Оператор по умолчанию; иначе первый из `operators`. |
| `defaultValue` | `TemplateValue` | нет | Значение при первом открытии списка, например `{{user.id}}` для «Мои контакты». Пользователь может его снять. |
| `quick` | `boolean` | нет | Показывать фильтр в строке над таблицей, а не только в панели фильтров. |
| `widget` | `WidgetKey` | нет | Компонент ввода значения; по умолчанию — по типу поля. |

Фильтр превращается в параметр `filter[<field>][<operator>]=<value>`. Опции для enum-фильтров — из описания сущности.

---

## 5. Действия: `massActions`, `rowIntents`, `rowActions`

| Секция | Контекст шаблонов | Описание |
|---|---|---|
| `massActions` | `selection`, `params`, `user` | Кнопки над таблицей, активны при выборе строк. `{{selection.ids}}` — массив id выбранных записей. **Корень `selection` — часть черновика v0.** |
| `rowIntents` | `record` (строка), `params`, `user` | Клик по строке. Обычно `detail` в `mainContent`; в подпанели — `detail` в `drawer`. |
| `rowActions` | `record` (строка), `params`, `user` | Меню «⋯» в строке: редактировать в модалке, действия. `guard` вычисляется для каждой строки. |

Массовое действие — стандартный интент `action` на эндпоинт уровня коллекции (`POST /api/v1/crm_contacts.contact/actions/archive`), за ним `refresh`. Право на него — `action:archive` ([ADR-0015](../adr/0015-layered-access-model.md)). Эндпоинты уровня коллекции в Record API пока не закреплены ADR (§9); действие `archive` в примере условное — его нужно объявить в `actions` описания сущности.

---

## 6. Интерпретация `intentType` в списке

| intentType | Где | Ожидаемое действие Shell |
|---|---|---|
| `detail` | `rowIntents`, колонки | Открыть карточку записи строки: `request.entity` и `request.id: "{{record.id}}"`. |
| `edit` | `title.titleButtons`, `rowActions` | Форма создания (только `request.entity`) или редактирования (`request.id`), обычно в `modal`. После закрытия модалки список перезапрашивает текущую страницу. |
| `delete` | `rowActions` | Удалить запись строки, затем список перезапрашивает текущую страницу. |
| `action` | `massActions`, `rowActions` | Вызвать эндпоинт-действие; для массового — с `requestParams: { "ids": "{{selection.ids}}" }`. |
| `refresh` | после `action` | Перезапросить текущую страницу и сбросить выбор. |
| `vendor.module.type` | `massActions` | Обработчик расширения получает вычисленные `requestParams` с `ids`. После успешного выполнения список перезапрашивается и выбор сбрасывается. |

---

## 7. Полный пример

Канонический файл — [`examples/list-layout.json`](examples/list-layout.json); он проверяется по схеме, при расхождении верен файл.

```json
{
  "layoutType": "list",
  "layoutId": "crm_contacts/contact-list",
  "dataSource": {
    "entity": "crm_contacts.contact",
    "api": "/api/v1/crm_contacts.contact",
    "query": {
      "filter[status][notEquals]": "archived",
      "sort": "-updatedAt"
    },
    "pageSize": 25
  },
  "title": {
    "icon": "users",
    "firstRow": [
      {
        "id": "crumbList",
        "type": "text",
        "label": "crm_contacts.LBL_MODULE_NAME"
      }
    ],
    "titleButtons": [
      {
        "id": "create",
        "label": "crm_contacts.LBL_NEW_CONTACT",
        "icon": "user-plus",
        "variant": "primary",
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
      }
    ]
  },
  "columns": [
    {
      "id": "fullName",
      "field": "fullName",
      "sortable": true,
      "width": 240
    },
    {
      "id": "accountName",
      "field": "account.name",
      "sortable": true,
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
    },
    {
      "id": "email",
      "field": "email"
    },
    {
      "id": "status",
      "field": "status",
      "sortable": true,
      "align": "center"
    },
    {
      "id": "updatedAt",
      "field": "updatedAt",
      "sortable": true,
      "align": "end"
    },
    {
      "id": "createdById",
      "field": "createdById",
      "defaultHidden": true
    }
  ],
  "quickSearch": {
    "id": "quickSearch",
    "placeholder": "crm_contacts.LBL_SEARCH_PLACEHOLDER"
  },
  "filters": [
    {
      "id": "statusFilter",
      "field": "status",
      "operators": [
        "equals",
        "in"
      ],
      "defaultOperator": "in",
      "quick": true
    },
    {
      "id": "accountFilter",
      "field": "accountId",
      "operators": [
        "equals",
        "isEmpty"
      ],
      "quick": true
    },
    {
      "id": "assignedUserFilter",
      "field": "assignedUserId",
      "label": "crm_contacts.LBL_MY_CONTACTS",
      "operators": [
        "equals"
      ],
      "defaultValue": "{{user.id}}"
    },
    {
      "id": "updatedAtFilter",
      "field": "updatedAt",
      "operators": [
        "between",
        "greaterOrEqual",
        "lessOrEqual"
      ]
    }
  ],
  "massActions": [
    {
      "id": "massArchive",
      "label": "crm_contacts.LBL_ARCHIVE_SELECTED",
      "icon": "archive",
      "variant": "danger",
      "intents": [
        {
          "intentArea": null,
          "intentType": "action",
          "request": {
            "url": "/api/v1/crm_contacts.contact/actions/archive",
            "requestParams": {
              "ids": "{{selection.ids}}"
            }
          }
        },
        {
          "intentArea": null,
          "intentType": "refresh"
        }
      ]
    }
  ],
  "rowIntents": [
    {
      "intentArea": "mainContent",
      "intentType": "detail",
      "request": {
        "url": "/meta/v1/layouts/crm_contacts/contact-detail",
        "entity": "crm_contacts.contact",
        "id": "{{record.id}}"
      }
    }
  ],
  "rowActions": [
    {
      "id": "rowEdit",
      "label": "platform.LBL_EDIT",
      "icon": "edit",
      "intents": [
        {
          "intentArea": "modal",
          "intentType": "edit",
          "size": "large",
          "request": {
            "url": "/meta/v1/layouts/crm_contacts/contact-edit",
            "entity": "crm_contacts.contact",
            "id": "{{record.id}}"
          }
        }
      ]
    }
  ]
}
```

---

## 8. Рекомендации по реализации

1. **Загрузка.** Раскладка — из кеша Meta; данные — `GET api` с параметрами из §2. `fields` = поля колонок + поля из шаблонов `rowIntents`/`rowActions`/колонок (`account.id`). Колонки по полям, которые пользователю не видны, Meta удаляет из раскладки; значения таких полей Record API не возвращает ([ADR-0015](../adr/0015-layered-access-model.md)).
2. **Пагинация.** Только курсорная: «следующая страница» по курсору из ответа Record API; общее число записей — если Record API его отдаёт.
3. **Состояние в URL.** Фильтры, сортировка, курсор — бизнес-параметры, меняются через `replaceState` ([routing.md](routing.md) §4).
4. **Выбор строк.** Выбор живёт только в памяти страницы; при смене фильтра сбрасывается.
5. **Встроенный режим.** В подпанели не показываются `title`, панель фильтров и `massActions`; `pageSize` уменьшается до 5–10 (решает Shell).

---

## 9. Открытые вопросы черновика v0

1. Корень шаблонов `selection` — оставить в общем контракте или передавать выбор обработчику массового действия неявно.
2. Эндпоинты-действия уровня коллекции (`POST /{entity}/actions/{name}`) в Record API помечены как Предложение v0; ADR-0029 описывает только `/{entity}/{id}/actions/{name}`. Нужно подтвердить и договориться, как передаются `ids`.
3. Сохранённые фильтры пользователя (бывший `save_query`): хранить как слой «личные настройки» или как отдельную сущность.
4. Группировка, итоги по колонкам, режимы `kanban`/карточек — отдельные типы интентов или варианты `list`.
5. Как пользователь задаёт сложный фильтр с OR в интерфейсе списка (Record API для него — `POST /api/v1/{entity}/query`, ADR-0029) и как такой фильтр сериализуется в URL.
