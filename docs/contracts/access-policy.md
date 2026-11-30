# Access Policy — роли, права и политики на записи

> Статус: черновик v0. Схема: [`access-policy.schema.json`](access-policy.schema.json). Пример: [`examples/access-policy.sales-manager.json`](examples/access-policy.sales-manager.json).
> Решения: [ADR-0007](../adr/0007-single-instance-acl-based-segregation.md), [ADR-0015](../adr/0015-layered-access-model.md), [ADR-0020](../adr/0020-record-repository-on-cycle-database.md), [ADR-0023](../adr/0023-unified-expression-tree.md), [ADR-0028](../adr/0028-layout-separate-from-record-data.md), [ADR-0034](../adr/0034-access-data-delivery.md), [ADR-0036](../adr/0036-audit-and-sensitive-fields.md).

Мультитенантности в BearAP нет: организации, филиалы и клиенты внутри инстанса разводятся правами ([ADR-0007](../adr/0007-single-instance-acl-based-segregation.md)). Права складываются из слоёв ([ADR-0015](../adr/0015-layered-access-model.md)):

1. **роль**: действие × сущность (`create` и `edit` — разные права; каждое кастомное действие — отдельное право `action:<name>`);
2. **права роли на поле**: просмотр и изменение отдельно, с условием;
3. **политики на записи**: условие (Expression) по полям записи и пользователя, отдельно для каждого действия;
4. **владение и команды**: `scope` поверх `ownership` из описания сущности.

Хранит роли Identity & Access. Права по умолчанию поставляет модуль (`module.json`, [ADR-0011](../adr/0011-module-as-unit-of-delivery.md)) — это тоже слой: Studio меняет их слоем инстанса (патч по `id` прав, как у остальных метаданных), и при обновлении модуля изменения администратора сохраняются ([ADR-0024](../adr/0024-customization-packages.md)). Роли и политики могут входить в пакет кастомизации. Обеспечивает права **всегда доменный сервис**; Meta лишь убирает недоступное из раскладок.

## 1. Документ роли

```json
{
  "id": "crm_contacts.salesManager",
  "label": "crm_contacts.LBL_ROLE_SALES_MANAGER",
  "version": "1.2.0",
  "layer": { "source": "module", "sourceId": "crm_contacts" },
  "permissions": [ Permission ],
  "fieldPermissions": [ FieldPermission ]
}
```

`system: true` — служебная роль (например, роль служебного пользователя WPS Bridge, [ADR-0021](../adr/0021-wps-via-bridge-standalone-ui.md), или сервиса-расширения, который входит по OAuth2 client credentials, [ADR-0006](../adr/0006-two-extension-channels.md)).

### Permission — право на действие и политика на записи

| Ключ | Описание |
|---|---|
| `id` | стабильный id правила (`ElementId`) — по нему Studio патчит и отключает правило |
| `entity` | id сущности |
| `action` | `view`, `create`, `edit`, `delete`, `export` или `action:<name>` — право на кастомное действие из `entityDefinition.actions[].name` ([ADR-0015](../adr/0015-layered-access-model.md)): `action:merge`, `action:acme_registry.verify` (действие пакета в его неймспейсе) |
| `effect` | `allow` или `deny` |
| `scope` | `all` (по умолчанию), `owner`, `team`, `ownerOrTeam`, `subordinates` |
| `condition` | Expression — политика на запись. Объединяется со `scope` через AND |

Раскрытие `scope` (через `ownership` описания сущности; если у сущности нет `ownership`, допустим только `all` — иначе ошибка сохранения роли):

| `scope` | Expression |
|---|---|
| `all` | `true` |
| `owner` | `record.<ownerField> equals user.id` |
| `team` | `exists` по `record.<teamsRelation>` с `item.id in user.teamIds` |
| `ownerOrTeam` | `owner` OR `team` |
| `subordinates` | `record.<ownerField> equals user.id` OR `record.<ownerField> reportsTo user.id` |

Контекст `condition` по действию ([expression.md](expression.md) §8):

| Действие | Контекст | `record` — это | Когда проверяется |
|---|---|---|---|
| `view`, `export` | `readPolicy` | сохранённая запись | SQL-условие каждой выборки |
| `create` | `createPolicy` | новая запись (= `new`) | PHP, после применения значений по умолчанию и хуков `before`, до INSERT |
| `edit`, `action:<name>` | `editPolicy` | текущая запись (= `old`) | PHP; условие по `record`/`old` — до изменения, по `new`/`changed*` — после применения изменений |
| `delete` | `deletePolicy` | сохранённая запись | PHP (и SQL для массовых операций) |

Кастомное действие требует права `action:<name>` со своими политиками ([ADR-0015](../adr/0015-layered-access-model.md)); право `edit` оно не подразумевает и не требует. Если действие меняет поля записи, Kernel дополнительно применяет права на поля (Предложение v0).

### FieldPermission — право на поле

| Ключ | Описание |
|---|---|
| `entity`, `field` | поле сущности |
| `access` | `view` — видеть значение; `edit` — передавать значение при `create`/`edit` |
| `effect` | `allow` / `deny` |
| `condition` | Expression в контексте действия (`view` → `readPolicy`, `edit` → `createPolicy`/`editPolicy`) |

Поле, которое не видно пользователю, **не возвращается** в ответах и **не меняется** при записи ([ADR-0015](../adr/0015-layered-access-model.md)).

Правила для одной роли (Предложение v0, уточняет ADR-0015):

- если у роли **нет** правил на поле — поле наследует право записи: видно, если роль даёт `view` на запись; изменяемо, если роль даёт `create`/`edit`;
- если у роли **есть** хотя бы одно правило на поле — наследование для этого поля у роли выключается, действуют только перечисленные `allow`. Так роль делает поле «только для чтения» (одно `view`-правило) или «изменяемым по условию»;
- `edit` подразумевает `view`: эффективный `view = view ∨ edit`;
- право на поле никогда не расширяет право на запись: изменить поле можно, только если разрешено `edit` записи.

## 2. Комбинирование

Пользователь получает объединение прав всех своих ролей. Явный запрет сильнее любых разрешений (**union allows, deny overrides**).

Для пользователя `U` с ролями `R1…Rn`, сущности `E`, действия `A`, записи `r`:

```
allowed(A, r) = OR( scope_i ∧ condition_i  для всех allow-правил (E, A) во всех ролях )
            ∧ ¬ OR( scope_j ∧ condition_j  для всех deny-правил (E, A) во всех ролях )
```

- Нет ни одного `allow` → действие запрещено (deny by default).
- `deny` без `scope` и `condition` → действие запрещено целиком.
- Для полей формула та же, но по `fieldPermissions` с учётом наследования из §1.
- Все условия двузначны (`COALESCE(..., false)` в SQL, [expression.md](expression.md) §5): `deny` с условием по пустому полю не превращается в «неизвестно».

### Пример: «роль A может изменять запись, если пользователь указан в поле B и поле C = D»

Роль `crm_contacts.salesManager` может изменять контакт, если пользователь указан куратором (`supervisorId`) и статус — `active`:

```json
{
  "id": "contactEditSupervisedActive",
  "entity": "crm_contacts.contact",
  "action": "edit",
  "effect": "allow",
  "condition": {
    "logicalOperator": "and",
    "conditions": [
      { "id": "userIsSupervisor", "field": "record.supervisorId", "operator": "equals", "valueType": "field", "value": "user.id" },
      { "id": "statusIsActive", "field": "record.status", "operator": "equals", "value": "active" }
    ]
  }
}
```

Если поле B — список пользователей (`multienum` или связь `manyToMany` на пользователей, например `watchers`), условие записывается `contains`:

```json
{ "field": "record.watchers", "operator": "contains", "valueType": "field", "value": "user.id" }
```

### Пример: разделение по филиалам

`branchIds` — поле пользователя, добавленное в Studio в сущность `platform_iam.user` (multienum или связь на `platform_iam.branch`). Identity & Access кладёт его в атрибуты пользователя, доступные как `user.branchIds`:

```json
{
  "id": "contactViewBranch",
  "entity": "crm_contacts.contact",
  "action": "view",
  "effect": "allow",
  "condition": { "field": "record.branchId", "operator": "in", "valueType": "field", "value": "user.branchIds" }
}
```

То же условие на `create` не даёт создать контакт в чужом филиале, а `deny` на `edit` с `new.branchId` не даёт **перенести** запись в чужой филиал (проверка по новым значениям, ADR-0015):

```json
{
  "id": "contactEditNoMoveOutOfBranch", "entity": "crm_contacts.contact", "action": "edit", "effect": "deny",
  "condition": { "logicalOperator": "not", "conditions": [
    { "field": "new.branchId", "operator": "in", "valueType": "field", "value": "user.branchIds" } ] }
}
```

### Пример: условие на поле

`creditLimit` видно всегда, а менять его можно, только пока контакт в статусе `lead` (аналог «`amount` меняется, только пока `status = draft`» из ADR-0015):

```json
{ "id": "creditLimitView", "entity": "crm_contacts.contact", "field": "creditLimit", "access": "view", "effect": "allow" },
{ "id": "creditLimitEditWhileLead", "entity": "crm_contacts.contact", "field": "creditLimit", "access": "edit", "effect": "allow",
  "condition": { "field": "record.status", "operator": "equals", "value": "lead" } }
```

## 3. Атрибуты пользователя (`user.*`) и состав токена

Доставка описана в [ADR-0034](../adr/0034-access-data-delivery.md).

### Access JWT

Identity & Access выдаёт access JWT на 5 минут ([ADR-0019](../adr/0019-own-identity-provider.md), [ADR-0034](../adr/0034-access-data-delivery.md)). Claims, на которые опираются политики:

| Claim | Что это |
|---|---|
| `sub` | id пользователя (`user.id`) |
| `azp` | клиент: Shell или API-клиент. По нему Record API отличает UI от API в окне изменения схемы ([record-api.md](record-api.md#7-окно-изменения-схемы)) |
| id ролей | список `id` ролей пользователя (`user.roleIds`). Имя claim — Предложение v0: `roles` |
| `accessVersion` | версия доступа. Не совпала с версией в кеше сервиса — сервис отвечает `401`, клиент обновляет токен ([record-api.md](record-api.md#5-ошибки--rfc-9457)) |

Сервисы-расширения входят по OAuth2 client credentials как служебные пользователи ([ADR-0006](../adr/0006-two-extension-channels.md)); их токен устроен так же. Gateway держит список отозванных сессий: блокировка пользователя срабатывает сразу, не дожидаясь истечения токена.

### Атрибуты пользователя

Остальные атрибуты в JWT **не** кладутся: они меняются, и токен раздувается. Доменный сервис запрашивает их у Identity & Access по `userId` и кеширует.

| Атрибут | Источник |
|---|---|
| `id`, `roleIds` | access JWT (`sub`, id ролей) |
| `locale`, `timezone` | учётная запись |
| `teamIds` | членство в командах |
| `managerId`, `subordinateIds` | иерархия руководителей; `subordinateIds` — транзитивное замыкание (Предложение v0) |
| поля пользователя из Studio (`branchIds`, `defaultBranchId`, …) | сущность `platform_iam.user` |

- Кеш атрибутов сбрасывается по интеграционному событию `UserAccessChanged`, кеш `CompiledPolicy` — по `PoliciesChanged` и `SchemaChanged` (формат — [events.md](events.md#платформенные-события)).
- `CompiledPolicy.userAttributes` перечисляет нужные политике атрибуты — сервис не запрашивает лишнего.
- Shell узнаёт об изменении доступа через SSE-канал Gateway («доступ изменён», [ADR-0037](../adr/0037-gateway-static-sse-observability.md)).

## 4. Компиляция

### Кто что делает ([ADR-0034](../adr/0034-access-data-delivery.md))

| Шаг | Где |
|---|---|
| Проверка роли: схема, пути Expression по описаниям сущностей, `sqlTranslatable` для `view`/`export`/`delete` | Identity & Access при сохранении (через Meta — описания сущностей) |
| Слияние ролей пользователя: раскрытие `scope`, объединение allow/deny в одно Expression на действие и поле → `CompiledPolicy` | Identity & Access, кеш по `(entity, roleSetHash, policyVersion)` (ключ кеша — Предложение v0) |
| Трансляция `CompiledPolicy` в SQL и PHP-замыкания | доменный сервис (Record Repository знает колонки, проекции и схему БД, [ADR-0020](../adr/0020-record-repository-on-cycle-database.md)) |
| Применение | доменный сервис на каждом запросе |

Доменный сервис получает `CompiledPolicy` по HTTP ([ADR-0018](../adr/0018-http-json-internal-protocol.md)) и сбрасывает кеш по событиям `PoliciesChanged` и `SchemaChanged`. Формат `CompiledPolicy` — `$defs/CompiledPolicy` в схеме (Предложение v0; условия в примере сокращены):

```json
{
  "entity": "crm_contacts.contact",
  "roleIds": ["crm_contacts.salesManager"],
  "roleSetHash": "sha256:…",
  "policyVersion": 412,
  "schemaRevision": 17,
  "userAttributes": ["id", "branchIds", "subordinateIds"],
  "actions": {
    "view":   { "decision": { "field": "record.branchId", "operator": "in", "valueType": "field", "value": "user.branchIds" }, "sqlTranslatable": true },
    "edit":   { "decision": { "logicalOperator": "and", "conditions": [ { "logicalOperator": "or", "conditions": [ "…owner…", "…supervisor and active…" ] }, { "logicalOperator": "not", "conditions": [ "…deny new.branchId…" ] } ] }, "sqlTranslatable": false, "usesNew": true },
    "delete": { "decision": "…" , "sqlTranslatable": true },
    "export": { "decision": "…" , "sqlTranslatable": true },
    "create": { "decision": "…" },
    "action:merge": { "decision": "…" }
  },
  "fields": {
    "creditLimit":  { "view": true, "edit": { "field": "record.status", "operator": "equals", "value": "lead" } },
    "isVip":        { "view": true, "edit": false },
    "passportScan": { "view": false, "edit": false }
  }
}
```

`decision: false` для действия — у ролей нет `allow`: сервис отвечает `403` без запроса к БД.

### SQL-условие для выборки (`view`, `export`)

Record Repository добавляет политику в `WHERE` каждого запроса чтения — списка, одной записи, `/relationships`, подсчёта, экспорта:

```sql
SELECT … FROM crm_contacts.contact t
WHERE <фильтры запроса>
  AND COALESCE(t.branch_id = ANY(:user_branch_ids), false)
```

- `user.*` и `now` — параметры, поэтому SQL-шаблон кешируется на набор ролей, а не на пользователя.
- Запись, не прошедшая политику, для пользователя **не существует**: `GET /{entity}/{id}` → `404`, а не `403` (не раскрываем существование, [ADR-0015](../adr/0015-layered-access-model.md)).
- Права на поле при чтении: поля с `view: false` не выбираются и не отдаются; с условным `view` — вычисляются для каждой записи (`CASE WHEN <cond> …`), и если для этой записи условие ложно, поле **не возвращается** в `attributes`, а его имя попадает в `meta.hiddenFields` ([ADR-0015](../adr/0015-layered-access-model.md), [ADR-0028](../adr/0028-layout-separate-from-record-data.md)). Фильтр, сортировка и быстрый поиск `q=` по полю, недоступному для просмотра, не работают: фильтр и сортировка — `400`, `q=` поле пропускает (иначе значение можно подобрать).
- Политика чтения, которая не транслируется в SQL, **не может быть сохранена**: валидатор отвергает её ошибкой `expression-not-sql-translatable` ([expression.md](expression.md) §8).

### PHP-проверка на запись

Порядок операции записи в Kernel (Предложение v0):

1. Загрузить текущую запись (`SELECT … FOR UPDATE`) с политикой `view` в `WHERE` — нет записи → `404`.
2. `edit`/`delete`/кастомное действие: проверить части условия по `record`/`old` → иначе `403`.
3. Проверить права на поля: присланное поле, невидимое пользователю на этой записи, **не меняется** ([ADR-0015](../adr/0015-layered-access-model.md); Предложение v0: значение молча отбрасывается, чтобы ошибка не раскрыла поле). Видимое поле должно иметь `edit = true` на текущей записи → иначе `403` с problem type `field-not-editable` и списком полей. Значения, равные текущим, не считаются изменением (Предложение v0: UI может присылать форму целиком).
4. Применить изменения, значения по умолчанию, хуки `before`, `computed`. Хуки и код пакета работают с правами пользователя; поле, закрытое пользователю, код пакета может записать только явным `asSystem()` (§5).
5. Проверить части условия по `new`/`changed*` (и всё условие `create`) → иначе `403`.
6. Валидации описания сущности → `422`.
7. Записать; `UPDATE … WHERE id = :id AND row_version = :v` защищает от гонок. В той же транзакции стандартный хук Kernel пишет журнал аудита ([ADR-0036](../adr/0036-audit-and-sensitive-fields.md)).

Массовые операции (Предложение v0, если появятся) используют SQL-форму политик `edit`/`delete` там, где она транслируется.

### Как Meta использует политики

Meta не обеспечивает права, а убирает недоступное из раскладок ([ADR-0028](../adr/0028-layout-separate-from-record-data.md)). Раскладка кешируется по ключу (раскладка, набор ролей, версия слоёв), поэтому Meta смотрит только на **части решения, не зависящие от записи**:

| Решение в `CompiledPolicy` | Что делает Meta |
|---|---|
| действие `false` | удаляет кнопки/пункты меню/интенты этого действия (`create`, `delete`, `export`, `action:<name>`) |
| действие — условие | оставляет элемент; Shell включает/выключает его по `meta.allowedActions` записи из Record API (условие может зависеть от данных и атрибутов пользователя, поэтому в раскладку не вычисляется) |
| поле `view: false` | удаляет поле из форм, списков, фильтров и колонок |
| поле `edit: false` | помечает поле `readOnly` |
| поле `view` — условие | оставляет поле; Shell скрывает его по `meta.hiddenFields` записи |
| поле `edit` — условие | оставляет поле изменяемым; Shell блокирует его по `meta.readOnlyFields` записи |

Раскладка задаёт максимум по роли, ответ Record API сужает его для конкретной записи ([ADR-0028](../adr/0028-layout-separate-from-record-data.md)). Каждая запись несёт в `meta`:

```json
"meta": {
  "rowVersion": 7,
  "readOnlyFields": ["isVip", "creditLimit"],
  "hiddenFields": ["passportScan"],
  "allowedActions": ["edit", "action:merge"]
}
```

| Ключ | Что это |
|---|---|
| `readOnlyFields` | видимые поля, которые пользователь не может изменить на этой записи (по правам на поле; `readOnly` и `computed` из описания сущности не перечисляются) |
| `hiddenFields` | поля, которые раскладка по роли показала бы, но на этой записи они скрыты условным правом `view`; в `attributes` их нет |
| `allowedActions` | действия, разрешённые на этой записи: `edit`, `delete`, `action:<name>` (имена прав, §1) |

Слой пользовательских настроек накладывается в Shell после кеша раскладки. Окончательную проверку при записи всегда делает бэкенд.

Для списков `allowedActions` и `readOnlyFields` вычисляются SQL-выражениями (`CASE WHEN <edit-условие> …`) только по транслируемым частям; если условие использует `new.*`/`changed*`, действие отмечается доступным, а окончательная проверка остаётся за записью.

## 5. Код пакетов: `asSystem()`

Хуки, обработчики действий и прочий код пакетов работают с правами текущего пользователя. Записать поле, закрытое пользователю, код пакета может только явным вызовом `asSystem()` ([ADR-0015](../adr/0015-layered-access-model.md)). Такая запись попадает в журнал аудита с идентификатором пакета ([ADR-0036](../adr/0036-audit-and-sensitive-fields.md)). Сигнатура — `HookContext::asSystem()` в [events.md](events.md#1-hook).

## 6. Открытые вопросы

- Имя claim со списком ролей в JWT (`roles`) и точная семантика `accessVersion` (на пользователя или на инстанс) — Предложение v0.
- Скрытое поле в теле записи: молча отбрасывать (текущее предложение) или отвечать ошибкой.
- Ключ кеша `CompiledPolicy` и способ получения атрибутов (пакетный запрос, TTL кеша при пропуске события).
