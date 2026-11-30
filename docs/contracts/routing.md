# Роутинг Shell

> Статус: **v0.2.0**. Формат URL — публичный контракт: на него опираются глубокие ссылки, закладки пользователей и внешние системы.
> Связанные документы: [intent.md](intent.md), [common.md](common.md) §5. Решения: [ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md), [ADR-0028](../adr/0028-layout-separate-from-record-data.md).

## 1. Общее описание

URL приложения полностью описывает открытый интерфейс: какой интент занимает основную область и какие модалки и боковые панели открыты поверх. Роутер Shell не знает про сущности и страницы — он восстанавливает интенты из URL и передаёт их в Intent Dispatcher.

```
/app/<intentType>/<metaUri>?<бизнес-параметры>&front_state=<JSON>
```

| Часть | Описание |
|---|---|
| `/app/` | Префикс приложения Shell. |
| `<intentType>` | Первый сегмент: тип интента основной области (`list`, `edit`, `detail`, `dashboard`, `search` или тип расширения `vendor.module.type`). |
| `<metaUri>` | Остаток пути: `request.url` основного интента без префикса `/meta/v1/layouts/`, то есть `LayoutId` (`<module>/<layoutName>`). |
| `<бизнес-параметры>` | `requestParams` основного интента после вычисления шаблонов, плюс параметры, которые меняет сам компонент (фильтры, сортировка, курсор списка). У интентов записи (`edit`, `detail`) сюда же попадают `request.entity` и `request.id` — как параметры `entity` и `id`. |
| `front_state` | Зарезервированный параметр: URL-кодированный JSON-массив вспомогательных интентов. Допускаются только области `modal` и `drawer` ([ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md)). Отсутствует, если массив пуст. |

Пример: список контактов с открытой модалкой редактирования.

```
/app/list/crm_contacts/contact-list
  ?filter[status][in]=active
  &sort=-updatedAt
  &front_state=%5B%7B%22instanceId%22%3A%22m1%22%2C...
```

`front_state` после декодирования:

```json
[
  {
    "instanceId": "m1",
    "intentArea": "modal",
    "intentType": "edit",
    "size": "large",
    "request": {
      "url": "/meta/v1/layouts/crm_contacts/contact-edit",
      "entity": "crm_contacts.contact",
      "id": "550e8400-e29b-41d4-a716-446655440000"
    }
  }
]
```

---

## 2. Соответствие интента и URL

### 2.1 Основной интент (`intentArea: mainContent`)

| Интент | URL |
|---|---|
| `{ "intentType": "list", "request": { "url": "/meta/v1/layouts/crm_contacts/contact-list" } }` | `/app/list/crm_contacts/contact-list` |
| `{ "intentType": "detail", "request": { "url": "/meta/v1/layouts/crm_contacts/contact-detail", "entity": "crm_contacts.contact", "id": "{{record.id}}" } }` при `record.id = 550e…` | `/app/detail/crm_contacts/contact-detail?entity=crm_contacts.contact&id=550e…` |
| `{ "intentType": "edit", "request": { "url": "/meta/v1/layouts/crm_contacts/contact-edit", "entity": "crm_contacts.contact" } }` | `/app/edit/crm_contacts/contact-edit?entity=crm_contacts.contact` (создание) |

Правила:

1. Роутится только интент, у которого `request.url` начинается с `/meta/v1/layouts/`. Интенты-действия (`intentArea: null`) и `outerPage` в URL не попадают.
2. `requestParams` вычисляются **до** записи в URL. В URL нет шаблонов — только значения.
3. Значения-объекты и массивы сериализуются как `key[]=a&key[]=b` (массив) или JSON (объект). Скаляры — как есть.
4. Тип расширения роутится, только если его обработчик помечен в Реестре расширений как маршрутизируемый ([extension-registry.md](extension-registry.md)).
5. У `edit` и `detail` `request.entity` и `request.id` пишутся в query как `entity` и `id`. Для этих типов имена `entity` и `id` зарезервированы и не могут быть ключами `requestParams` ([common.md](common.md) §5.1). Так роутер восстанавливает интент записи без раскладки, и Shell грузит раскладку и запись параллельно даже по ссылке из закладки ([ADR-0028](../adr/0028-layout-separate-from-record-data.md)).

### 2.2 Вспомогательные интенты (`modal`, `drawer`) → `front_state`

Элемент массива `front_state`:

| Ключ | Тип | Обязательное | Описание |
|---|---|---|---|
| `instanceId` | `string` | да | Идентификатор экземпляра области в пределах URL (`m1`, `d1`). Генерирует Shell. Нужен, чтобы различать две однотипные модалки. Не путать с `ElementId`. |
| `intentArea` | `enum` | да | `modal` или `drawer`. |
| `intentType` | `IntentType` | да | Тип интента показа. |
| `size` | `enum` | нет | Как в `Intent`. |
| `request` | `IntentRequest` | да | `url` (только `/meta/v1/layouts/…`), для `edit`/`detail` — `entity` и вычисленный `id`, и вычисленные `requestParams`. |

Порядок элементов — z-порядок: последний элемент сверху.

---

## 3. Логика роутера

1. **Разбор пути.** `intentType` = первый сегмент после `/app/`; `metaUri` = остаток пути.
2. **Разбор query.** `front_state` декодируется (`decodeURIComponent` → `JSON.parse`) и валидируется (§5). Все остальные параметры — бизнес-параметры.
3. **Восстановление основного интента.**
   ```
   { intentArea: "mainContent", intentType, request: { url: "/meta/v1/layouts/" + metaUri, requestParams: <бизнес-параметры> } }
   ```
   Для `edit` и `detail` параметры `entity` и `id` переносятся из `requestParams` в `request.entity` и `request.id`. Интент отправляется в Intent Dispatcher как обычный (перехватчики видят и его).
4. **Запросы.** Раскладка запрашивается как `GET /meta/v1/layouts/<metaUri>` **без бизнес-параметров**: раскладка не зависит от записи и кешируется ([ADR-0028](../adr/0028-layout-separate-from-record-data.md)). Для `edit`/`detail` одновременно уходит `GET /api/v1/{entity}/{id}` (у `edit` без `id` — не уходит). Бизнес-параметры становятся корнем `params` раскладки; для списка и нестандартного `dataSource` они подставляются в `dataSource` после получения раскладки.
5. **Вспомогательные области.** Для каждого элемента `front_state` — то же самое, параллельно. Раскладки кешируются по `url`, данные — по `instanceId`.
6. **Рендеринг.** Основная область — по основному интенту; модалки и панели — по элементам `front_state` в порядке массива.

> Отличие от черновика: раньше бизнес-параметры уходили в MetaService (`/meta-service/<uri>?offset=…`). Теперь Meta их не получает; они идут только в Record API — через `entity`/`id` интента записи или через `dataSource` раскладки.

---

## 4. Реакция на действия пользователя

| Действие | Изменение URL |
|---|---|
| Смена фильтра, сортировки, страницы в основном списке | Меняются только бизнес-параметры; `front_state` сохраняется. Используется `history.replaceState`, чтобы не засорять историю. |
| Открытие модалки или панели (интент с `modal`/`drawer`) | Новый элемент добавляется в конец `front_state` (`pushState`). |
| Закрытие (`cancel`, `close`, крестик, «назад» в браузере) | Элемент удаляется по `instanceId`. Пустой массив — параметр удаляется. |
| Навигация внутри модалки (например, переход на вкладку) | Обновляется элемент с тем же `instanceId` (`replaceState`). |
| Новый основной интент (меню, крошка, `detail` после сохранения) | Меняется путь. `front_state` очищается, если у интента нет `preserveFrontState: true`. |

Если при очистке `front_state` в закрываемой форме есть несохранённые изменения, Shell спрашивает подтверждение (то же поведение, что у `cancel`).

---

## 5. Безопасность и валидация `front_state`

`front_state` — клиентский параметр, его могут подделать (например, прислать ссылку).

1. Роутер принимает в `front_state` только интенты показа (`list`, `edit`, `detail`, `dashboard`, `search` или маршрутизируемые типы расширений) в областях `modal`/`drawer` ([ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md)) и только с `url`, начинающимся с `/meta/v1/layouts/`. Остальные элементы отбрасываются с предупреждением. Так ссылка не может запустить действие (`saveForm`, `delete`, `action`, `refresh`, `close`, `cancel`) или открыть внешний сайт.
2. Значения в `front_state` — вычисленные. Строки, похожие на шаблон (`{{…}}`), не вычисляются повторно.
3. Все запросы по-прежнему проходят авторизацию: Meta отдаёт раскладку с учётом прав, доменный сервис проверяет права на запись. Если запись удалена или скрыта политикой, доменный сервис отвечает `404` (RFC 9457, [ADR-0015](../adr/0015-layered-access-model.md)), и Shell закрывает область с уведомлением. Подменённый `entity` в URL ничего не даёт: права проверяет сервис-владелец сущности.
4. Бэкенд-сервисы не используют `front_state`. Shell не передаёт его ни в Meta, ни в Record API. Имя `front_state` зарезервировано и не может быть бизнес-параметром; у `edit`/`detail` зарезервированы также `entity` и `id` (§2.1).

---

## 6. Сценарии

### Сценарий A: список контактов + модалка создания

1. Меню → «Контакты»: основной интент `list`, `/meta/v1/layouts/crm_contacts/contact-list`. URL: `/app/list/crm_contacts/contact-list`.
2. Кнопка «Новый контакт» → интент `modal` / `edit` с `entity`, без `id`. URL: `/app/list/crm_contacts/contact-list?front_state=[{"instanceId":"m1","intentArea":"modal","intentType":"edit","size":"large","request":{"url":"/meta/v1/layouts/crm_contacts/contact-edit","entity":"crm_contacts.contact"}}]` (в URL — закодировано).
3. Meta вызывается дважды (если раскладок нет в кеше): за списком и за формой. Record API — один раз, за списком: у формы в режиме создания данных нет.

### Сценарий A2: карточка по ссылке при холодном кеше

Пользователь открывает закладку `/app/detail/crm_contacts/contact-detail?entity=crm_contacts.contact&id=550e…`. Роутер восстанавливает интент `detail` с `request.entity` и `request.id`, и Shell одновременно отправляет `GET /meta/v1/layouts/crm_contacts/contact-detail` и `GET /api/v1/crm_contacts.contact/550e…`. Ответ Record API сужает раскладку по `meta.*` ([common.md](common.md) §9.2).

### Сценарий B: пагинация без потери модалки

Пользователь листает список: меняется `page[after]`, `front_state` сохраняется, модалка остаётся открытой. Раскладка списка берётся из кеша, повторно запрашиваются только данные.

### Сценарий C: переход в другой раздел

Пользователь с открытой модалкой выбирает «Контрагенты» в меню. URL: `/app/list/crm_accounts/account-list`, `front_state` очищается (у пункта меню нет `preserveFrontState`). Если в модалке есть несохранённые изменения — подтверждение.

### Сценарий D: несколько областей

Карточка контакта в основной области, поверх — боковая панель контрагента (`drawer`) и модалка редактирования контрагента из этой панели (`modal`). `front_state` содержит два элемента: `drawer` (`d1`) и `modal` (`m1`); модалка сверху.

---

## 7. Ограничения

- **Длина URL.** Для 1–3 вспомогательных интентов не критична. Если станет проблемой — сжатие (LZ-string) с префиксом версии формата: `front_state=z1:<сжатое>`. Это минорное расширение.
- **Несохранённое состояние формы** в URL не попадает: при перезагрузке форма открывается заново с данными из Record API.
- **Совместимость ссылок.** Переименование `LayoutId` ломает закладки. Модуль, который переименовывает раскладку, оставляет старый `LayoutId` как алиас минимум на одну мажорную версию.

---

## 8. Изменения относительно черновика `front_rrouter_concept.md`

| Было | Стало |
|---|---|
| `/app/list/list/crm_contacts/main-list` (metaUri = хвост `/meta-service/…`) | `/app/list/crm_contacts/contact-list` (metaUri = `LayoutId`, хвост `/meta/v1/layouts/…`) |
| Бизнес-параметры уходят в MetaService | Meta получает только `LayoutId`; бизнес-параметры → `params`; запись — по `entity`/`id` интента или по `dataSource` |
| `intentId` (необязательный) | `instanceId` (обязательный, генерирует Shell) |
| `preserveModals` / «флаг в меню» | `preserveFrontState` в `Intent` |
| `Modal`, `Drawer`, `Popup` | `modal`, `drawer` (попап = `modal` + `size`) |
| `front_state` принимает любые интенты | Только интенты показа в `modal`/`drawer` с URL раскладки ([ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md)) |
