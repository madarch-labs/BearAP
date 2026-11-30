# Общие типы UI-метаданных

> Статус: **v0.2.0**, публичный контракт ([ADR-0026](../adr/0026-public-contract-versioning.md)).
> Схема: [`common.schema.json`](common.schema.json) (`$id: https://bearap.dev/contracts/common.schema.json`, JSON Schema draft 2020-12).

## 1. Общее описание

Этот документ описывает типы, которые используют все раскладки: меню ([menu.md](menu.md)), список ([list-layout.md](list-layout.md)), форма редактирования ([edit-layout.md](edit-layout.md)), карточка ([detail-layout.md](detail-layout.md)). Раскладки ссылаются на них через `$ref: "common.schema.json#/$defs/<Тип>"` и не описывают их заново.

Сквозные правила для всех раскладок:

1. **Ключи — camelCase**, значения enum — camelCase с маленькой буквы (`mainContent`, `saveForm`).
2. **У каждого элемента есть стабильный `id`** (`ElementId`). Это публичный API модуля: по нему слои кастомизации накладывают патчи ([ADR-0017](../adr/0017-layered-metadata-by-stable-id.md), [layout-layers.md](layout-layers.md)), а перехватчики выбирают элемент ([ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md), [extension-registry.md](extension-registry.md)).
3. **Тексты — ключи перевода** (`label`), а не строки ([ADR-0031](../adr/0031-translation-keys-in-metadata.md)).
4. **Раскладка не содержит данных записи** ([ADR-0028](../adr/0028-layout-separate-from-record-data.md)). Данные Shell загружает из Record API по `entity` и `id` интента (или по `dataSource`, если источник нестандартный), в раскладку попадают только ссылки на поля и шаблоны `{{record.…}}`.
5. **Права в раскладке не описываются.** Meta применяет права ролей пользователя и удаляет недоступные элементы до отдачи раскладки ([ADR-0015](../adr/0015-layered-access-model.md)): раскладка — это максимум по роли. Для конкретной записи его сужает ответ Record API (`meta.readOnlyFields`, `meta.hiddenFields`, `meta.allowedActions`, §9.2, [ADR-0028](../adr/0028-layout-separate-from-record-data.md)). Условия, которые зависят от значений записи, задаются `guard`.

| Тип | Назначение |
|---|---|
| `ElementId` | Стабильный идентификатор элемента. |
| `LayoutId` | Идентификатор раскладки `<module>/<layoutName>`. |
| `TranslationKey` | Ключ перевода. |
| `Template` / `TemplateValue` / `TemplateParams` | Строка с подстановками `{{…}}` и словари параметров. |
| `IconKey`, `ExtensionKey`, `WidgetKey` | Ключи из дизайн-системы и Реестра расширений. |
| `EntityRef`, `FieldName` | Ссылки на описание сущности и её поля. |
| `IntentArea`, `IntentType`, `IntentRequest`, `Intent` | Интенты. |
| `Guard` | Охранное условие элемента. |
| `Button`, `ButtonGroup` | Кнопки. |
| `Crumb`, `PageTitle` | Хлебные крошки и заголовок страницы. |
| `RecordDataSource` | Нестандартный источник данных одной записи. |
| `Panel`, `PanelRow`, `Cell` (`FieldCell`, `SpacerCell`, `WidgetCell`) | Сетка полей формы и карточки. |

---

## 2. Идентификаторы

### 2.1 `ElementId`

| Свойство | Значение |
|---|---|
| Тип | `string`, 1–128 символов |
| Шаблон | `^[a-z][a-zA-Z0-9_]*(\.[a-z][a-zA-Z0-9_]*)*$` |
| Примеры | `save`, `mainPanel`, `crm_contacts`, `acme_sms.sendSms` |

Правила:

- `id` уникален в пределах одной раскладки. JSON Schema этого не проверяет, проверяет валидатор Meta при сборке слоёв.
- `id` не меняется между версиями модуля. Переименование или удаление `id` — несовместимое изменение (мажорная версия модуля, [ADR-0026](../adr/0026-public-contract-versioning.md)).
- Элементы, которые добавляет пакет расширения или Studio, начинаются с неймспейса источника через точку: `acme_sms.sendSms`, `studio.extraPanel`. Так добавленные элементы не конфликтуют с будущими элементами модуля.
- Для ячейки поля принято `id` = имя поля (`firstName`), если поле встречается в раскладке один раз.
- Глобальный адрес элемента для селекторов — пара `layoutId` + `id`.

### 2.2 `LayoutId`

`<module>/<layoutName>`, шаблон `^[a-z][a-z0-9_]*/[a-z][a-z0-9-]*$`. Например, `crm_contacts/contact-edit`. Совпадает с хвостом URL раскладки `/meta/v1/layouts/crm_contacts/contact-edit` и с `metaUri` в роутинге ([routing.md](routing.md)). Каждая раскладка содержит корневые ключи `layoutType` и `layoutId`.

### 2.3 `EntityRef` и `FieldName`

| Тип | Шаблон | Пример | Описание |
|---|---|---|---|
| `EntityRef` | `<module>.<entity>` | `crm_contacts.contact` | Ссылка на описание сущности ([entity-definition.md](entity-definition.md)). Сущности, созданные в Studio, живут в псевдомодуле `studio_<service>` (`studio_crm.deliveryZone`), [ADR-0035](../adr/0035-naming-and-routing.md). |
| `FieldName` | camelCase, допускается одна точка | `firstName`, `account.name` | Имя поля описания сущности. Через точку — поле связанной записи: для связи внутри доменного сервиса — из представления `<module>_api` модуля-владельца ([ADR-0033](../adr/0033-module-api-views-and-shared-connection.md)), для связи между сервисами (`crossService`) — из локальной проекции ([ADR-0013](../adr/0013-cross-service-references-via-projections.md)). Поля из Studio начинаются с `x` (`xLoyaltyLevel`), поля пакета — с `fieldPrefix` пакета ([ADR-0035](../adr/0035-naming-and-routing.md)). |

Тип поля, обязательность, перечень значений enum, формат и подпись по умолчанию берутся из описания сущности, а не из раскладки.

---

## 3. Тексты: `TranslationKey`, `label`, `labelText`

### 3.1 `TranslationKey`

Шаблон `^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*\.[A-Z][A-Z0-9_]*$`: неймспейс (модуль) + ключ в верхнем регистре. Примеры: `crm_contacts.LBL_SAVE`, `platform.LBL_CANCEL`. Словари поставляются модулями и переопределяются слоями кастомизации. Shell загружает словарь текущего языка один раз и подставляет тексты сам ([ADR-0031](../adr/0031-translation-keys-in-metadata.md)).

### 3.2 Поля текста у элементов

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `label` | `TranslationKey` | нет* | Основной способ задать текст. |
| `labelText` | `string` / `Template` | нет* | **Исключение.** Готовый текст без перевода. |
| `labelParams` | `TemplateParams` | нет | Значения плейсхолдеров в переводе: `{ "name": "{{record.fullName}}" }` для перевода `"Контакт {name}"`. |

\* `label` и `labelText` взаимоисключающие. Для кнопок, пунктов меню, подпанелей и ссылочных/текстовых крошек нужен ровно один из них (`LabelRequired`). У ячеек полей, колонок и фильтров оба необязательны: подпись берётся из описания сущности.

`labelText` допустим только в двух случаях:

1. **Строка, созданная в Studio на одном языке** (например, название инстанса «Acme CRM» в логотипе или заголовок панели, которую администратор добавил без перевода). Studio при экспорте в пакет кастомизации предлагает превратить такую строку в ключ.
2. **Чистые данные записи**, которые не переводятся: `"labelText": "{{record.fullName}}"` в крошке с именем контакта.

Структура `Lbl { name, type, value }` из черновиков упразднена.

---

## 4. Шаблоны: `Template`

### 4.1 Синтаксис

Шаблон — строка, в которой может встречаться подстановка `{{<корень>[.<поле>|[<индекс>]]…}}`. Пробелы внутри скобок допускаются: `{{ record.id }}`.

```
/api/v1/crm_contacts.contact/{{params.id}}
{{record.accountId}}
{{response.items[0].id}}
```

Шаблон проверяется схемой: фигурные скобки вне подстановок запрещены, корень должен быть из списка ниже. Фильтры и форматирование (`{{x | date}}`) не поддерживаются: значение поля с форматированием по типу показывают крошкой или ячейкой с `field`.

### 4.2 Корни

| Корень | Что содержит | Где доступен |
|---|---|---|
| `input` | Значение, введённое в элемент типа `input` (строка поиска в меню). Скаляр, без пути. | Интенты элемента `input`. |
| `response` | Результат предыдущего интента в цепочке `intents` (для `saveForm` — сохранённая запись из Record API). | Второй и следующие интенты цепочки. |
| `record` | Текущая запись из Record API (§9). В списке — запись строки. | `edit` (режим редактирования), `detail`, строки `list`. |
| `params` | Параметры, с которыми открыта раскладка: `requestParams` открывшего интента, его `request.entity` и `request.id` (как `params.entity` и `params.id`) и бизнес-параметры URL ([routing.md](routing.md)). | Везде. |
| `user` | Текущий пользователь. Гарантированы `id`, `locale`, `timezone`; остальные поля — по контракту Identity & Access. | Везде. |
| `selection` | **Черновик v0**, только [list-layout.md](list-layout.md): выбранные строки списка (`selection.ids`). | `massActions` списка. |

### 4.3 Правила вычисления

1. Если строка целиком состоит из одной подстановки (`"{{record.id}}"`), результат сохраняет тип значения: число, булево, массив, объект.
2. Если подстановка встроена в текст (`"/api/v1/x/{{params.id}}"`), значение превращается в строку; в URL-путях оно кодируется `encodeURIComponent`.
3. Отсутствующее значение даёт `null` (правило 1) или пустую строку (правило 2). Shell пишет предупреждение в консоль. Пустой `request.id` у `edit` означает режим создания; пустая подстановка в URL нестандартного `dataSource.api` — тоже (см. §9).
4. Шаблоны вычисляет только Shell (Intent Dispatcher) в момент исполнения интента или отрисовки элемента. Meta шаблоны не вычисляет: иначе раскладку нельзя кешировать.
5. Экранирования `{{` нет. Литеральные фигурные скобки в метаданных не нужны; если понадобятся — это минорное расширение синтаксиса.

### 4.4 `TemplateValue` и `TemplateParams`

`TemplateValue` — шаблон или скаляр (`number`, `boolean`, `null`). `TemplateParams` — объект `string → TemplateValue`, имена ключей могут содержать `[` `]` `.` `-` (например `filter[status][equals]`).

---

## 5. Интенты

Концепция и исполнение интентов описаны в [intent.md](intent.md). Здесь — только структура.

### 5.1 `Intent`

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `intentArea` | `IntentArea` | да | Область интерфейса. `null` — интент-действие без области. |
| `intentType` | `IntentType` | да | Что сделать: показать список, форму, сохранить и т. п. |
| `request` | `IntentRequest` | зависит от типа | Откуда взять раскладку или куда отправить запрос. |
| `size` | `enum` | нет | Размер области для `modal` и `drawer`: `small`, `medium`, `large`, `full`. |
| `preserveFrontState` | `boolean` | нет | Только для `mainContent`: не закрывать модалки и панели при навигации ([routing.md](routing.md)). По умолчанию `false`. |

Ограничения, которые проверяет схема:

| `intentType` | Допустимые `intentArea` | `request` |
|---|---|---|
| `list`, `dashboard`, `search` | `mainContent`, `modal`, `drawer` | обязателен: `url`; `entity`/`id` запрещены |
| `edit` | `mainContent`, `modal`, `drawer` | обязателен: `url`, `entity`; `id` — для редактирования, без него режим создания |
| `detail` | `mainContent`, `modal`, `drawer` | обязателен: `url`, `entity`, `id` |
| `outerPage` | `outerPage` | обязателен: `url` (внешний URL) |
| `action` | `null` | обязателен: `url` эндпоинта-действия |
| `delete` | `null` | обязателен: `entity`, `id`; `url` запрещён |
| `saveForm`, `cancel`, `refresh`, `close` | `null` | запрещён |
| `vendor.module.type` (расширение) | любая | по контракту расширения |

У `edit` и `detail` ключи `id` и `entity` в `requestParams` запрещены: они задаются полями `request.id` и `request.entity`.

### 5.2 `IntentArea`

| Значение | Описание |
|---|---|
| `mainContent` | Основная рабочая область. Определяет путь URL `/app/<intentType>/<metaUri>`. |
| `modal` | Модальное окно поверх текущего контента. Сериализуется в `front_state`. |
| `drawer` | Боковая выдвижная панель. Сериализуется в `front_state`. |
| `outerPage` | Переход на внешний URL (новая вкладка). |
| `null` | Действие без области: сохранить форму, отменить, вызвать эндпоинт-действие. |

Набор областей закрытый ([ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md)): новые области меняют контракт Shell (минорная версия). В `front_state` URL попадают только интенты в областях `modal` и `drawer` ([routing.md](routing.md)).

### 5.3 `IntentType`

Стандартный набор:

| Значение | Описание |
|---|---|
| `list` | Список записей ([list-layout.md](list-layout.md)). |
| `edit` | Форма создания/редактирования ([edit-layout.md](edit-layout.md)). |
| `detail` | Карточка просмотра записи ([detail-layout.md](detail-layout.md)). Значение `view` не используется. |
| `dashboard` | Дашборд с виджетами. |
| `search` | Результаты глобального поиска. |
| `saveForm` | Сохранить ближайшую форму (`edit`), в контексте которой находится элемент. |
| `cancel` | Отменить ввод: закрыть текущую область или вернуться к предыдущему основному интенту. |
| `outerPage` | Открыть внешний URL. |
| `delete` | Удалить запись `request.entity` / `request.id` стандартным `DELETE /api/v1/{entity}/{id}`. |
| `action` | Вызвать эндпоинт-действие `request.url` ([ADR-0029](../adr/0029-generated-uniform-record-api.md)). |
| `refresh` | Перезапросить данные области, в которой находится элемент. |
| `close` | Закрыть область (`modal`/`drawer`), в которой находится элемент. |

Поведение каждого типа — [intent.md](intent.md) §4. Набор дополнен `delete`, `action`, `refresh`, `close` по [ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md).

**Типы расширений.** Пакет расширения регистрирует свой тип в Реестре расширений ([extension-registry.md](extension-registry.md)) под ключом с неймспейсом `vendor.module.type` (шаблон `ExtensionKey`: `^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*\.[a-z][a-zA-Z0-9]*$`), например `bearap.crm_contacts.sendInvite` или `acme.crm_sms.sendSms`. Короткие имена без неймспейса зарезервированы за стандартным набором. Стандартные типы — публичный API ([ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md)): их добавление — минорная версия, изменение семантики — мажорная.

### 5.4 `IntentRequest`

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `url` | `Template` | по типу (§5.1) | Для показа раскладки — `/meta/v1/layouts/<module>/<layoutName>`. Для `action` — эндпоинт (например `/api/v1/crm_contacts.contact/{{record.id}}/actions/sendInvite`, [ADR-0029](../adr/0029-generated-uniform-record-api.md)). Для `outerPage` — внешний URL. |
| `entity` | `EntityRef` | для `edit`, `detail`, `delete` | Сущность записи. По `entity` и `id` Shell сам строит URL Record API, не дожидаясь раскладки ([ADR-0028](../adr/0028-layout-separate-from-record-data.md), §9). |
| `id` | `TemplateValue` | для `detail`, `delete` | Id записи. У `edit` без `id` (или с пустым значением после подстановки) — режим создания. |
| `requestParams` | `TemplateParams` | нет | Параметры. Для раскладки они **не отправляются в Meta**, а становятся корнем `params` открытой раскладки и бизнес-параметрами URL ([routing.md](routing.md)). Для `action` — тело запроса. |

```json
{
  "intentArea": "mainContent",
  "intentType": "detail",
  "request": {
    "url": "/meta/v1/layouts/crm_contacts/contact-detail",
    "entity": "crm_contacts.contact",
    "id": "{{response.id}}"
  }
}
```

## 6. `Guard`

Охранное условие элемента ([ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md), [ADR-0023](../adr/0023-unified-expression-tree.md)). Shell вычисляет выражение в контексте `record`, `user`, `params` при отрисовке и ещё раз перед исполнением интентов. Guard отвечает только за UX: всё, что защищает данные, проверяет доменный сервис.

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `expression` | `Expression` | да | Условие, при истинности которого элемент активен. Формат — [expression.md](expression.md), `$ref: expression.schema.json#/$defs/Expression`. |
| `effect` | `enum` | нет | Что сделать, если условие ложно. По умолчанию `block`. |
| `message` | `TranslationKey` | нет | Пояснение: подсказка для `disable`, текст ошибки для `block`. |
| `messageText` | `string` | нет | Исключение для Studio (см. §3.2). Взаимоисключающее с `message`. |
| `otherwise` | `Array<Intent>` | нет | Только для `block`: интенты, которые выполняются вместо основных. |

| `effect` | Поведение Shell |
|---|---|
| `hide` | Элемент не отрисовывается. |
| `disable` | Элемент виден, но неактивен; `message` — подсказка. |
| `block` | Элемент активен. По клику вместо `intents` выполняются `otherwise`, а если их нет — показывается ошибка `message`. |

```json
"guard": {
  "expression": { "field": "record.status", "operator": "notEquals", "value": "archived" },
  "effect": "disable",
  "message": "crm_contacts.ERR_ARCHIVED_READONLY"
}
```

**Guard и права.** Права без условий по записи (роль может/не может `edit`, `action:convert`) Meta применяет сама: удаляет элемент. Права, которые зависят от конкретной записи, Shell применяет по `meta.allowedActions` ответа Record API (§9.2). Права с условием по полям записи (ADR-0015: «`amount` можно менять, пока `status = draft`») Meta может превратить в `guard` с `effect: disable` на соответствующем элементе. Автор раскладки подсказки по правам (`acl`) не пишет. Поля `custom_acl_check` и `custom_display` из черновиков упразднены.

---

## 7. `Button` и `ButtonGroup`

### 7.1 `Button`

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `id` | `ElementId` | да | Стабильный идентификатор. |
| `type` | `enum` | нет | `button` (по умолчанию) или `dropdown`. |
| `label` / `labelText` | `TranslationKey` / `Template` | да (один из) | Текст. Нужен и для кнопки-иконки: используется как `aria-label` и подсказка. |
| `labelParams` | `TemplateParams` | нет | Параметры перевода. |
| `icon` | `IconKey` | нет | Ключ иконки. |
| `iconOnly` | `boolean` | нет | Показывать только иконку. |
| `variant` | `enum` | нет | `primary`, `secondary` (по умолчанию), `tertiary`, `danger`. |
| `size` | `enum` | нет | `small`, `medium` (по умолчанию), `large`. |
| `guard` | `Guard` | нет | Охранное условие. |
| `intents` | `Array<Intent>` | для `button` | Цепочка интентов, выполняется последовательно. |
| `children` | `Array<Button>` | для `dropdown` | Пункты выпадающего меню. |

| `type` | Описание |
|---|---|
| `button` | Обычная кнопка. По клику Intent Dispatcher выполняет `intents`. |
| `dropdown` | Кнопка, которая раскрывает `children`. Сама интентов не имеет. |

Визуальные классы черновиков (`colorVisualClass: blue/darkblue/white`, `sizeVisualClass: big`) заменены семантическими `variant` и `size`; цвета задаёт дизайн-система.

### 7.2 `ButtonGroup`

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `id` | `ElementId` | да | Идентификатор группы (нужен, чтобы патч мог добавить кнопку в конкретную группу). |
| `buttons` | `Array<Button>` | да | Кнопки группы. |

---

## 8. `Crumb` и `PageTitle`

### 8.1 `Crumb`

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `id` | `ElementId` | да | Стабильный идентификатор. |
| `type` | `enum` | да | `link`, `text` или `field`. |
| `label` / `labelText` | `TranslationKey` / `Template` | да для `link`, `text` | Текст. Для `field` — необязательная подпись перед значением. |
| `labelParams` | `TemplateParams` | нет | Параметры перевода. |
| `field` | `FieldName` | для `field` | Поле записи, значение которого показывается с форматированием по типу из описания сущности. |
| `intents` | `Array<Intent>` | для `link` | Куда перейти по клику. |
| `guard` | `Guard` | нет | Например, скрыть крошку записи в режиме создания. |

| `type` | Описание |
|---|---|
| `link` | Кликабельная крошка, выполняет `intents`. |
| `text` | Некликабельный текст (обычно текущая страница). |
| `field` | Значение поля записи (`updatedAt` → «21.12.2023 15:30» в формате пользователя). Заменяет черновой `lbl.fromField`. |

### 8.2 `PageTitle`

Секция `title` в раскладках `edit`, `detail`, `list`.

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `icon` | `IconKey` | нет | Иконка страницы. Заменяет пару `icon`/`icon_uri`. |
| `firstRow` | `Array<Crumb>` | да | Хлебные крошки. |
| `secondRow` | `Array<Crumb>` | нет | Вторая строка: служебная информация. |
| `titleButtons` | `Array<Button>` | нет | Кнопки в заголовке. |

---

## 9. Данные записи: стандартный источник, `RecordDataSource`, сужение по ответу API

### 9.1 Откуда берутся данные

Интенты записи (`edit`, `detail`, `delete`) несут `request.entity` и `request.id` ([ADR-0028](../adr/0028-layout-separate-from-record-data.md)). Поэтому Shell строит стандартные URL Record API ([ADR-0029](../adr/0029-generated-uniform-record-api.md), [record-api.md](record-api.md)) сам, без раскладки:

| Операция | Запрос |
|---|---|
| Чтение записи (`detail`, `edit` с `id`) | `GET /api/v1/{entity}/{id}` |
| Создание (`saveForm` в `edit` без `id`) | `POST /api/v1/{entity}` |
| Изменение (`saveForm`, `inlineEdit`) | `PATCH /api/v1/{entity}/{id}` |
| Удаление (`delete`) | `DELETE /api/v1/{entity}/{id}` |

Поэтому раскладка и данные запрашиваются **параллельно**. Gateway направляет `/api/v1/{entity}` в доменный сервис — владелец сущности по реестру модулей в Meta ([ADR-0035](../adr/0035-naming-and-routing.md)).

**`RecordDataSource`** нужен только для нестандартного источника — например, запись берётся через связь или из эндпоинта модуля. Тогда Shell сначала получает раскладку и только потом данные (запросы идут последовательно).

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `api` | `Template` | да | URL записи. Шаблоны вычисляются по `params`, в том числе `{{params.entity}}` и `{{params.id}}`. Если подстановка пустая, записи нет (режим создания в `edit`). Чтение — `GET api`, сохранение — `PATCH api`. |
| `createApi` | `Template` | только `edit`, там обязательно | URL для `POST` при создании. |

Сущность раскладки задаёт корневой ключ `entity` раскладки `edit`/`detail` (а не `dataSource`): по нему Meta проверяет поля и применяет права, а Shell берёт типы, обязательность и подписи полей. `request.entity` открывающего интента должен с ним совпадать; при расхождении Shell не открывает раскладку и пишет ошибку в консоль.

### 9.2 Сужение раскладки по ответу Record API

Раскладка задаёт **максимум по роли**: Meta убрала элементы, недоступные набору ролей. Ответ Record API сужает этот максимум для конкретной записи ([ADR-0028](../adr/0028-layout-separate-from-record-data.md)); формат полей `meta` — в [record-api.md](record-api.md).

| Поле ответа | Что делает Shell |
|---|---|
| `meta.hiddenFields` | Ячейки и колонки с этими полями не отрисовываются. |
| `meta.readOnlyFields` | Ячейки в `edit` становятся `readOnly`, `inlineEdit` в `detail` выключается. Такие поля не отправляются при сохранении. |
| `meta.allowedActions` | Элементы, чьи интенты требуют недоступного действия, скрываются: `edit` (форма с `id`) — право `edit`, `delete` — `delete`, `action` на `…/actions/<name>` — право `action:<name>` ([ADR-0015](../adr/0015-layered-access-model.md)). |

Сужение — только UX. Окончательную проверку при записи делает доменный сервис: поле, которое пользователь не видит, не возвращается в ответе и не меняется при записи; запись, скрытая политикой, отдаёт `404` ([ADR-0015](../adr/0015-layered-access-model.md)).

## 10. Сетка полей: `Panel`, `PanelRow`, `Cell`

Общая для `edit` и `detail`.

### 10.1 `Panel`

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `id` | `ElementId` | да | Идентификатор панели (бывший `panel_id`). |
| `label` / `labelText` | `TranslationKey` / `string` | нет | Заголовок. Без заголовка — панель-шапка. |
| `collapsible` | `boolean` | нет | Можно ли свернуть. |
| `collapsed` | `boolean` | нет | Свёрнута по умолчанию. |
| `guard` | `Guard` | нет | Условие показа панели (`effect: hide`). |
| `rows` | `Array<PanelRow>` | да | Строки панели. |

### 10.2 `PanelRow`

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `id` | `ElementId` | да | Идентификатор строки: патч может вставить строку после строки `X`. |
| `cells` | `Array<Cell>` | да | Ячейки. Сумма `colSpan` не больше числа колонок раскладки. |

### 10.3 `Cell`

Дискриминатор — `type`.

| `type` | Описание |
|---|---|
| `field` | Поле записи (`FieldCell`). |
| `spacer` | Пустая ячейка для выравнивания сетки. |
| `widget` | Компонент расширения (`WidgetCell`), например карта или график. |

**`FieldCell`**

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `id` | `ElementId` | да | По соглашению равен имени поля. |
| `type` | `"field"` | да | |
| `field` | `FieldName` | да | Поле описания сущности. |
| `label` / `labelText` | `TranslationKey` / `string` | нет | Переопределение подписи из описания сущности. |
| `help` | `TranslationKey` | нет | Подсказка пользователю. |
| `placeholder` | `TranslationKey` | нет | Плейсхолдер (только `edit`). |
| `widget` | `WidgetKey` | нет | Переопределение компонента: стандартный (`textarea`, `richText`) или из расширения. По умолчанию компонент выбирается по типу поля. |
| `variant` | `enum` | нет | `default` или `heading` (крупный текст, бывший `custom_style: title`). |
| `readOnly` | `boolean` | нет | Только просмотр в `edit`. Ставит автор раскладки или Meta, если у роли нет права на изменение поля; для конкретной записи — Shell по `meta.readOnlyFields` (§9.2). |
| `inlineEdit` | `boolean` | нет | Только `detail`: редактирование поля прямо в карточке. |
| `defaultValue` | `TemplateValue` | нет | Только `edit`, режим создания: начальное значение (`"{{params.accountId}}"`). Перекрывает значение по умолчанию из описания сущности. |
| `colSpan` / `rowSpan` | `integer` | нет | Сколько колонок/строк занимает ячейка. |
| `guard` | `Guard` | нет | Условие показа или доступности. |

Ячейка **не содержит** `value`, `options`, `required`, `type` данных, `actions` (URL загрузки/удаления файла): это данные записи или свойства поля из описания сущности. Файлы загружаются через File Storage ([ADR-0030](../adr/0030-files-via-file-storage.md)).

**`SpacerCell`**: `id`, `type: "spacer"`, `colSpan`.

**`WidgetCell`**: `id`, `type: "widget"`, `widget` (`ExtensionKey`), `props` (`TemplateParams`), `colSpan`, `rowSpan`, `guard`.

---

## 11. Ключи иконок и компонентов

| Тип | Шаблон | Пример | Описание |
|---|---|---|---|
| `IconKey` | `^[a-z][a-z0-9_-]*(\.[a-z][a-zA-Z0-9_-]*)*$` | `users`, `user-plus`, `acme_sms.sms` | Иконка из дизайн-системы или из реестра расширений. Пути к файлам (`/modules/.../Users.svg`) запрещены ([ADR-0001](../adr/0001-server-driven-ui-with-mf-extension-registry.md)). |
| `ExtensionKey` | `vendor.module.name` | `bearap.crm_contacts.sendInvite` | Тип интента, виджет или компонент из Реестра расширений. |
| `WidgetKey` | camelCase или `ExtensionKey` | `textarea`, `acme.maps.addressMap` | Компонент отображения поля. |

---

## 12. Рекомендации по реализации

1. **Валидация.** Meta валидирует каждую собранную раскладку по схеме и дополнительно проверяет: уникальность `id`; что `field` существует в описании сущности `entity` раскладки; что ключи `ExtensionKey` зарегистрированы включёнными модулями ([module-manifest.md](module-manifest.md)). Ошибка в слое модуля — fail fast при старте; ошибка в слое Studio — отказ в публикации.
2. **Перевод.** Shell подставляет текст по ключу; если ключа нет в словаре, показывает сам ключ и пишет предупреждение.
3. **Шаблоны.** Вычисляются только в Shell, единой функцией Intent Dispatcher; одна и та же реализация используется для `labelText`, `requestParams`, `request.id`, `dataSource.api`, `defaultValue`.
4. **Guard.** Вычисляется JS-реализацией выражений ([expression.md](expression.md)) с корнями `record`, `user`, `params`. Если выражение не удалось вычислить (нет данных записи), элемент считается неактивным.
5. **Совместимость.** Неизвестный `intentType` Shell не исполняет: показывает заглушку «требуется обновление» и пишет предупреждение. Неизвестные ключи в раскладке — ошибка схемы (`additionalProperties: false`): расширять раскладки можно только через новую версию контракта.
