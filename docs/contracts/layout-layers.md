# Слои кастомизации раскладок и патчи по `id`

Версия контракта: **0.2.0** (черновик, ADR-0026). Схема патча: [`layout-layers.schema.json`](layout-layers.schema.json). Пример: [`examples/layout-patch.json`](examples/layout-patch.json).

Основание: [ADR-0017](../adr/0017-layered-metadata-by-stable-id.md) (слои патчей по стабильным `id`), [ADR-0024](../adr/0024-customization-packages.md) (журнал Studio и пакеты кастомизации), [ADR-0028](../adr/0028-layout-separate-from-record-data.md) (кеш раскладки, слой пользователя после кеша, сужение по записи), [ADR-0031](../adr/0031-translation-keys-in-metadata.md) (язык не входит в раскладку), [ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md) (новые кнопки — патчем, а не правкой компонентов), [ADR-0015](../adr/0015-layered-access-model.md), [ADR-0035](../adr/0035-naming-and-routing.md) (имена), [ADR-0037](../adr/0037-gateway-static-sse-observability.md) (SSE-канал).

Форматы самих раскладок — [detail-layout.md](detail-layout.md), [edit-layout.md](edit-layout.md), [list-layout.md](list-layout.md), [menu.md](menu.md); общие типы (`ElementId`, `LayoutId`) — [common.md](common.md). **«Предложение v0»** — деталь, которой нет в ADR.

## Идея

Раскладка никогда не копируется целиком. Модуль поставляет базовую раскладку, а каждый следующий источник изменений — **патч**: список операций, которые адресуют элементы по стабильному `id`. Обновление модуля меняет базу, а патчи верхних слоёв накладываются на новую базу заново. Так кастомизированный инстанс продолжает получать обновления стандартных модулей (в отличие от SuiteCRM, где кастомизация копирует файл).

## Порядок слоёв

Слои применяются строго снизу вверх; каждый следующий видит результат предыдущих.

| # | Слой (`layer`) | Источник | Где хранится | Порядок внутри слоя |
|---|---|---|---|---|
| 1 | `module` | Базовая раскладка модуля-владельца (`metadata.layouts`), затем патчи этой раскладки от других **модулей** (`metadata.layoutPatches` модулей с `kind: module`) | Образ доменного сервиса → регистрация в Meta | Порядок загрузки модулей ([module-manifest.md](module-manifest.md#порядок-загрузки)) |
| 2 | `extensionPackage` | `metadata.layoutPatches` пакетов расширений | Образ → Meta | Порядок загрузки (топосорт `requires`, затем `loadPriority`, затем `id`) |
| 3 | `studio` | Опубликованная ревизия слоя Studio инстанса (включая импортированные пакеты кастомизации) | БД Meta | Порядок записей журнала |
| 4 | `role` | Патчи для ролей пользователя | БД Meta | См. «Несколько ролей» |
| 5 | `user` | Личная персонализация пользователя | БД Meta | Один патч на (пользователь, раскладка) |

Внутри одного патча операции применяются в порядке массива `operations`.

После наложения слоёв 1–4 Meta применяет фильтрацию по правам (ADR-0015, ADR-0028): убирает поля и действия, которые набор ролей не может видеть или выполнять. Результат кешируется; слой 5 Meta накладывает поверх кеша (см. «Кеш собранной раскладки»).

Так собранная раскладка — **максимум по роли**. Для конкретной записи её дальше сужает Shell по ответу Record API (`meta.readOnlyFields`, `meta.hiddenFields`, `meta.allowedActions`, [common.md](common.md) §9.2). Окончательную проверку при записи делает доменный сервис.

## Формат патча

```json
{
  "id": "acme_fns_check.contactDetailVerify",
  "layoutId": "crm_contacts/contact-detail",
  "layer": "extensionPackage",
  "source": { "module": "acme_fns_check", "version": "1.0.0" },
  "basedOn": { "module": "crm_contacts", "version": "1.4.0" },
  "operations": [ { "id": "addVerifyButton", "op": "insertAfter", "elementId": "save", "element": { ... } } ]
}
```

| Поле | Описание |
|---|---|
| `id` | Стабильный id патча. Для модулей и пакетов — `<moduleId>.<name>`; для Studio — `studio.<name>`; для `role`/`user` генерирует Meta. |
| `layoutId` | Целевая раскладка (`<module>/<layoutName>`, `LayoutId` из common). Один патч — одна раскладка. |
| `layer` | `module` \| `extensionPackage` \| `studio` \| `role` \| `user`. |
| `source` | Происхождение: `{ module, version }`, `{ package: "id@version" }`, `{ studioRevision }`. |
| `basedOn` | Версия модуля-владельца, против которой написан патч. Нужна для диагностики осиротевших операций. |
| `roleId` / `userId` | Обязательны для слоёв `role` / `user` и запрещены для остальных. |
| `operations[]` | Операции. У каждой стабильный `id` — по нему ведётся журнал и отчёт об осиротевших операциях. |

### Адресация

- **`elementId`** — стабильный `id` элемента в пределах `layoutId` (ADR-0017). Элемент ищется по всему дереву раскладки, включая вложенные коллекции (`rows`, `cells`, `buttons`, `children`).
- **`parentId`** — `id` контейнера для `append` и `move … append`. Если у контейнера несколько дочерних коллекций, указывается `collection` (`buttons`, `rows`, `cells`, `children`); иначе — его единственная коллекция.
- **`section`** — коллекция верхнего уровня раскладки, у которой нет собственного `id`: `panels`, `subpanels`, `buttonsMenu`, `title.titleButtons`, `columns`, `massActions` и т. п. Имена секций — свойства схемы конкретной раскладки и поэтому тоже часть её контракта. Предложение v0.

**Неймспейс новых `id`.** Элемент, который слой добавляет в чужую раскладку, получает `id` с префиксом источника: `<moduleId>.<name>` для модулей и пакетов (`acme_fns_check.verifyInRegistry`), `studio.<name>` для Studio. Так новые элементы не сталкиваются с `id`, которые модуль-владелец добавит в будущих версиях. Предложение v0 (согласовано с описанием `ElementId` в common).

## Операции

| `op` | Поля | Семантика |
|---|---|---|
| `insertBefore` | `elementId`, `element`, `fallback?` | Вставить `element` перед элементом `elementId` в той же коллекции. |
| `insertAfter` | `elementId`, `element`, `fallback?` | Вставить после. |
| `append` | (`parentId` \| `section`), `collection?`, `element` | Добавить в конец коллекции контейнера или секции. |
| `replace` | `elementId`, `element` | Заменить элемент целиком. `element.id` обязан совпадать с `elementId` — иначе патчи верхних слоёв, ссылающиеся на этот `id`, осиротеют. |
| `remove` | `elementId` | Удалить элемент вместе с поддеревом. |
| `update` | `elementId`, `set` | Слить свойства по RFC 7396 (JSON Merge Patch): объекты сливаются рекурсивно, массивы заменяются целиком, `null` удаляет свойство. Менять `id` нельзя; дочерние коллекции с элементами (`rows`, `buttons`, `children`…) через `update` не меняются — только операциями над элементами. |
| `move` | `elementId`, `to: { position: before\|after, anchorId }` или `to: { position: append, parentId\|section, collection? }` | Перенести элемент (с поддеревом) в новое место. |

`fallback` (Предложение v0) у `insertBefore`/`insertAfter`: если якорь `elementId` не найден, элемент добавляется в конец указанного контейнера (`{ parentId | section, collection? }`), а операция получает статус `fallbackApplied` (предупреждение, не ошибка).

**Результат сборки** обязан пройти JSON Schema своей раскладки. Если после операции раскладка стала невалидной (например, `update` записал неизвестное свойство), операция откатывается и получает статус `invalid` (см. ниже). Слои ниже не страдают.

## Что может каждый слой

| Слой | insertBefore / insertAfter / append | replace | remove | update | move |
|---|---|---|---|---|---|
| `module` (патчи чужих раскладок) | да | нет (Предложение v0: модуль не заменяет элементы другого модуля) | нет | да | да |
| `extensionPackage` | да | да | да | да | да |
| `studio` | да (только ключи, уже зарегистрированные в Реестре; кода в Studio нет, ADR-0005) | да | да | да | да |
| `role` | нет | нет | да | да, кроме `id`, `intents`, `guard`, `field`, `widget` | да |
| `user` | нет | нет | нет | только `width`, `defaultHidden` (колонки), `collapsed` (панели, подпанели) | только `before`/`after` в пределах той же коллекции (порядок колонок) |

Ограничения `role` и `user` закреплены в схеме (`RoleOperation`, `UserOperation`). Ограничение «`move` пользователя только внутри той же коллекции» проверяет Meta при сохранении.

Слой роли — Предложение v0: он **сужает и переставляет**, но не добавляет. Новые элементы для части ролей добавляются в слое `studio` с `guard` или убираются у остальных ролей через `remove`. Безопасность слой роли не обеспечивает: права на поля и записи всё равно проверяет доменный сервис (ADR-0015, ADR-0022).

### Несколько ролей

Предложение v0. У пользователя может быть несколько ролей, у каждой — свой патч. По аналогии со сложением разрешений (ADR-0015):

- `remove` срабатывает, только если элемент удаляют патчи **всех** ролей пользователя (роль без патча для раскладки считается «показывает всё»);
- `update` и `move` применяются в порядке `roleId` по возрастанию; при конфликте свойств выигрывает последняя роль.

## Осиротевшие операции

Операция **осиротела**, если после наложения нижних слоёв её цель не найдена: `elementId`, `anchorId` или `parentId` отсутствуют в раскладке (например, модуль-владелец удалил элемент в новом мажоре), либо отсутствует сама раскладка `layoutId`.

Правила:

1. Осиротевшая операция **пропускается**. Остальные операции патча и все прочие слои применяются как обычно. Рендер не ломается, сервис стартует.
2. Перед пропуском проверяются `provides.selectors[].elementAliases` модуля-владельца ([module-manifest.md](module-manifest.md#provides)): если старый `id` переименован, операция перенаправляется на новый `id` со статусом `aliased` (предупреждение).
3. Meta пишет в лог предупреждение **один раз на (версия слоёв, патч, операция)**:

   ```json
   { "level": "warning", "code": "layout.orphanedOperation", "layoutId": "crm_contacts/contact-detail",
     "layer": "extensionPackage", "patchId": "acme_fns_check.contactDetailVerify", "operationId": "addVerifyButton",
     "missingId": "save", "basedOn": "crm_contacts@1.4.0", "current": "crm_contacts@2.0.0" }
   ```

   и увеличивает метрику `bearap_layout_operations{status="orphaned"}`.
4. В Studio есть отчёт «Осиротевшие операции» с фильтром по раскладке и источнику. Для операций слоёв `studio`/`role` администратор может перенацелить операцию (выбрать новый `elementId`) или удалить её — это обычная запись журнала. Операции пакетов расширений чинятся новой версией пакета; в отчёте видны `basedOn` и текущая версия владельца.
5. CLI `bear layouts:check` выполняет ту же сборку в CI и может падать на осиротевших операциях (`--strict`) — так автор пакета узнаёт о проблеме до выкладки.

Статусы операции в отчёте сборки: `applied`, `fallbackApplied`, `aliased`, `orphaned`, `suppressed` (цель удалена слоем ниже операцией `remove` — это не ошибка, а следствие решения нижнего слоя), `conflict` (вставляемый `id` уже существует), `invalid` (результат не проходит схему раскладки).

## Кеш собранной раскладки

Ключ кеша (ADR-0028):

```
layout:{layoutId}:{rolesHash}:{layersVersion}
```

- `rolesHash` — хеш отсортированного набора `roleId` пользователя. Пользователи с одинаковым набором ролей делят одну запись кеша.
- `layersVersion` — хеш от: версий всех модулей и пакетов, чьи патчи затрагивают `layoutId`; номера опубликованной ревизии слоя `studio`; ревизий патчей ролей из набора. Любая публикация меняет `layersVersion`, поэтому старые записи не нужно удалять явно — они вытесняются по TTL/LRU. Предложение v0.
- **Язык не входит в ключ.** В раскладке только ключи перевода (ADR-0031); словарь Shell загружает отдельно.
- **Слой `user` не входит в ключ** ([ADR-0028](../adr/0028-layout-separate-from-record-data.md)): Meta берёт из кеша результат слоёв 1–4 и накладывает поверх небольшой патч пользователя. `ETag` ответа = хеш(`cacheKey`, ревизия патча пользователя).
- Данные записи в раскладку не попадают (ADR-0028), поэтому кеш не зависит от записи.

Инвалидация: при публикации Studio, изменении патча роли и регистрации новой версии модуля Meta публикует событие `meta.layout.layersChanged` (`{ layoutIds[], layersVersion }`; имя и форма — Предложение v0). Gateway доставляет его в Shell по SSE-каналу как событие «раскладка изменилась» ([ADR-0037](../adr/0037-gateway-static-sse-observability.md)); Shell сбрасывает кеш раскладок и переизлучает событие в Shell Event Bus (`bearap.shell.layoutInvalidated`).

## Слой Studio: черновик → предпросмотр → публикация

Раскладки в Studio проходят цикл ADR-0024 (поля сущностей применяются сразу, через окно изменения схемы, — это не про раскладки).

1. **Черновик.** Изменения администратора копятся как операции в черновике слоя `studio` для конкретного `layoutId`. Предложение v0: один общий черновик на раскладку; одновременная правка защищена оптимистичной блокировкой (ревизия черновика).
2. **Предпросмотр.** Meta собирает раскладку как обычно, но вместо опубликованной ревизии `studio` подставляет черновик; можно выбрать набор ролей для предпросмотра. Shell запрашивает раскладку с параметром `preview=<draftId>` (только для пользователей с правом Studio); такие ответы не кешируются общим ключом. В отчёте видны статусы операций, включая осиротевшие.
3. **Публикация.** Черновик атомарно становится новой ревизией слоя `studio` (`studioRevision` + 1), `layersVersion` затронутых раскладок меняется, публикуется `meta.layout.layersChanged`.
4. **Откат.** Публикация предыдущей ревизии как новой (журнал только дописывается).

### Журнал изменений

Каждая публикация и каждое изменение описания сущности из Studio пишутся в журнал инстанса (ADR-0024). Запись журнала (Предложение v0):

```json
{
  "changeId": "0193a1c2-5b7e-7f00-8a11-3c4d5e6f7a8b",
  "seq": 42,
  "at": "2026-11-29T10:15:00Z",
  "actor": { "userId": "u-17", "type": "user" },
  "kind": "layoutPatch",
  "layoutId": "crm_contacts/contact-detail",
  "studioRevision": 7,
  "operations": [ { "id": "addLoyaltyBadge", "op": "append", "parentId": "defaultRow1", "element": { "id": "studio.loyaltyBadge", "type": "field", "field": "xLoyaltyLevel" } } ],
  "correlationId": "0193a1c2-5b70-7000-9000-000000000001"
}
```

`kind` ∈ `layoutPatch`, `entityMigration`, `translation`, `rolePatch`, `access` (роли и политики доступа). Патчи слоя `user` в журнал не пишутся (это не кастомизация инстанса). Поля, созданные в Studio, начинаются с `x` (`xLoyaltyLevel`), сущности — в псевдомодуле `studio_<service>` ([ADR-0035](../adr/0035-naming-and-routing.md)).

### Пакет кастомизации: экспорт и применение

Состав и применение пакета — [ADR-0024](../adr/0024-customization-packages.md). Экспорт (`bear customization:export --since <seq>`, имя команды — Предложение v0) превращает журнал в пакет кастомизации — каталог с `module.json` (`kind: customizationPackage`, [module-manifest.md](module-manifest.md)):

```
acme_customizations/
  module.json                       # kind: customizationPackage, requires: модули и версии, на которые рассчитан
  metadata/entity-migrations/...    # миграции описаний сущностей
  metadata/layout-patches/*.json    # патчи этого контракта, layer: "studio"
  metadata/i18n/{lang}.json         # словари: тексты и переопределения
  metadata/permissions.json         # по желанию: роли и права
  metadata/access-policies.json     # по желанию: политики доступа
```

Применение:

- **Одинаково через CLI и UI.** `bear customization:apply <path>` и экран Studio «Применить пакет» выполняют одну и ту же операцию.
- **Целиком или никак.** Если хоть одна часть не применяется (конфликт `id`, результат не проходит схему, невалидная миграция, несовместимые версии из `requires`), не применяется ничего, а администратор получает отчёт о конфликтах со статусами операций (см. «Осиротевшие операции»).
- **Раскладки сразу публикуются.** Патчи попадают в журнал с источником `{ package: "acme_customizations@1.3.0" }` и становятся новой опубликованной ревизией слоя `studio`, без черновика. Поля и сущности применяются через окно изменения схемы ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md)).
- **Идемпотентность.** Повторное применение той же версии пакета ничего не меняет (сравнение по `id` патчей и операций). Предложение v0.
- **Права.** Роли и политики из пакета применяются как изменения инстанса. Права по умолчанию, которые поставляет модуль, — тоже слой: обновление модуля меняет этот слой, а изменения, сделанные администратором (в Studio или пакетом), сохраняются ([ADR-0024](../adr/0024-customization-packages.md), [access-policy.md](access-policy.md)).

Пакет кастомизации можно перенести внутрь модуля: его патчи станут `metadata.layoutPatches` модуля со слоем `module`/`extensionPackage` (смена `layer` и префиксов `id` — задача CLI `bear customization:promote`). Предложение v0.

## Пример

Пакет расширения `acme_fns_check` (vendor `acme`) добавляет на карточку контакта кнопку «Проверить в реестре» сразу после `save`; если `save` в будущей версии исчезнет, кнопка окажется в конце группы `mainActions`. Заодно он выводит своё поле ИНН и меняет подпись пункта «Дублировать». Полный файл — [`examples/layout-patch.json`](examples/layout-patch.json):

```json
{
  "id": "acme_fns_check.contactDetailVerify",
  "layoutId": "crm_contacts/contact-detail",
  "layer": "extensionPackage",
  "source": { "module": "acme_fns_check", "version": "1.0.0" },
  "basedOn": { "module": "crm_contacts", "version": "1.4.0" },
  "operations": [
    {
      "id": "addVerifyButton",
      "op": "insertAfter",
      "elementId": "save",
      "element": {
        "id": "acme_fns_check.verifyInRegistry",
        "label": "acme_fns_check.LBL_VERIFY_IN_REGISTRY",
        "icon": "shield-check",
        "intents": [ { "intentArea": "modal", "intentType": "acme.acme_fns_check.registryCheck", "request": { "url": "/api/v1/crm_contacts.contact/{{record.id}}/actions/acme_fns_check.verify" } } ]
      },
      "fallback": { "parentId": "mainActions", "collection": "buttons" }
    }
  ]
}
```

Поведение кнопки (попап проверки) — компонент `acme.acme_fns_check.registryCheck` из remote пакета; перехват стандартной кнопки `convert` — перехватчик, см. [extension-registry.md](extension-registry.md#пример-remote-пакета-расширения).
