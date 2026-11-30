# Expression — единый язык выражений

> Статус: черновик v0. Схема: [`expression.schema.json`](expression.schema.json). Решение: [ADR-0023](../adr/0023-unified-expression-tree.md).
> Входит в публичный API и версионируется по semver ([ADR-0026](../adr/0026-public-contract-versioning.md)).

Expression — JSON-дерево условий и вычислений. Один и тот же формат используют:

| Где | Что вычисляется | Контекст |
|---|---|---|
| Политики доступа ([access-policy.md](access-policy.md)) | условие на запись для действия (`view`, `create`, `edit`, `delete`, `export`, `action:<name>`) | `readPolicy`, `createPolicy`, `editPolicy`, `deletePolicy` |
| Права на поле | условие просмотра/изменения поля | как у действия |
| Валидации в описании сущности ([entity-definition.md](entity-definition.md)) | запись допустима | `validation` |
| Вычисляемые поля (`computed`) и значения по умолчанию | значение | `computed`, `default` |
| Guard-условия раскладок ([ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md)) | поведение UI | `guard` |
| Фильтры списков и Record API: `filter[…]` и тело `POST /api/v1/{entity}/query` ([ADR-0029](../adr/0029-generated-uniform-record-api.md), [record-api.md](record-api.md)) | выборка | `readPolicy` (те же ограничения) |
| Условия бизнес-процессов WPS | запуск процесса | экспорт через WPS Bridge |

Одно выражение переводится в **SQL** (выборка), выполняется в **PHP** (Kernel, проверка при записи) и в **JS** (SDK Shell, поведение UI). Семантика во всех трёх средах обязана совпадать; общий набор тестов-векторов (выражение, данные, ожидаемый результат) — часть SDK (Предложение v0).

## 1. Структура дерева

Корень — `Expression`: **группа** или **строка условия**.

### Группа

```json
{ "id": "g1", "logicalOperator": "and", "conditions": [ /* Expression */ ] }
```

| Ключ | Значение |
|---|---|
| `logicalOperator` | `and`, `or`, `not` |
| `conditions` | вложенные выражения; глубина не ограничена схемой, валидатор ограничивает 10 уровнями (Предложение v0) |
| `id` | необязательный стабильный id узла (`ElementId`) |

- `and` — истина, если истинны все; пустая группа — истина.
- `or` — истина, если истинна хотя бы одна; **пустая группа — истина** (так в WPS; Studio не даёт сохранить пустую `or`, Предложение v0).
- `not` — ровно один вложенный узел. **В WPS нет** (см. §7).

### Строка условия

```json
{
  "id": "c1",
  "field": "record.amount",
  "operator": "greaterThan",
  "valueType": "static",
  "value": "100000",
  "cast": "decimal",
  "castOptions": { "scale": 2 },
  "onCastError": "false"
}
```

| Ключ | Обязателен | Значение |
|---|---|---|
| `field` | да | путь слева (`Path`, §2) |
| `operator` | да | оператор (§3) |
| `valueType` | нет, по умолчанию `static` | `static` — литерал; `field` — путь (`Path`); `expression` — вычисляемое значение (`ValueExpression`, §4) |
| `value` | зависит от оператора | правая часть; для `between`/`notBetween` — пара; для `in`/`notIn`/`contains*` при `static` — массив (1..500 элементов, как в WPS) |
| `cast` | нет | `string`, `int`, `decimal`, `date`, `datetime`, `bool`, `list`. По умолчанию **выводится из типа поля** в описании сущности (§5) |
| `castOptions` | нет | `caseSensitive` (`true`), `trim` (`false`), `scale` (0..20), `timezone` |
| `onCastError` | нет | `"false"` (условие ложно) или `"error"` (ошибка вычисления) |
| `where` | только `exists`/`notExists` | условие на связанную запись, пути от корня `item` |

### Вычисляемое значение (`ValueExpression`)

```json
{ "const": 30 }
{ "ref": "record.amount" }
{ "fn": "mul", "args": [ { "ref": "record.amount" }, { "const": "0.8" } ] }
```

Первый аргумент `if` может быть логическим `Expression`:

```json
{ "fn": "if", "args": [
  { "field": "record.status", "operator": "equals", "value": "active" },
  { "const": "A" }, { "const": "B" } ] }
```

## 2. Корни путей

| Корень | Что это | Где доступен |
|---|---|---|
| `record` | значения записи, к которой применяется выражение. Для чтения и удаления — сохранённые; для `create` — новые; для `edit` — **текущие (до изменения)** (ADR-0015); для валидаций и computed — итоговые | везде, кроме `default` |
| `old` | значения **до** операции; при `create` все поля `null` | `editPolicy`, `validation`, `guard` |
| `new` | значения **после** применения изменений (полная запись: сохранённые + присланные) | `createPolicy`, `editPolicy`, `validation`, `guard` |
| `user` | текущий пользователь: системные атрибуты `id`, `roleIds`, `teamIds`, `subordinateIds`, `managerId`, `locale`, `timezone` и **поля пользователя, добавленные в Studio** (например, `user.branchIds`). `id` и `roleIds` берутся из access JWT (`sub` и id ролей), остальные атрибуты сервис запрашивает у Identity & Access по `userId` и кеширует ([ADR-0034](../adr/0034-access-data-delivery.md), [access-policy.md](access-policy.md#3-атрибуты-пользователя-user)) | везде |
| `now` | момент вычисления (UTC). Без полей: `"field": "now"` или `{ "ref": "now" }`. Все `now` одного вычисления равны | везде, кроме сохраняемых computed-полей |
| `params` | параметры контекста: параметры действия (`/actions/{name}`), guard-а, интента или константы инстанса (Предложение v0: `params` — словарь, объявленный тем, кто вычисляет выражение) | везде |
| `item` | связанная запись внутри `where` у `exists`/`notExists` | только в `where` |

Сегменты пути — `name` полей и связей из описания сущности:

- `record.status` — поле;
- `record.account.name` — поле через связь `manyToOne`: внутри своего модуля — любое поле цели; в другой модуль того же доменного сервиса — поле, опубликованное в read-only представлении `<module>_api` цели ([ADR-0033](../adr/0033-module-api-views-and-shared-connection.md)); в другой доменный сервис — **только поля проекции** (`projection`, [ADR-0013](../adr/0013-cross-service-references-via-projections.md));
- пути внутрь `json`-полей в v0 не поддерживаются (Предложение v0).

Неизвестный путь — **ошибка сохранения** выражения, а не «ложь при вычислении», как в WPS: у BearAP есть типизированные описания сущностей, и валидатор проверяет пути заранее.

## 3. Операторы

Коды — camelCase-формы компараторов WPS (`not_equals` → `notEquals`). Семантика взята из WPS (`doc/ru/03-user-guide/triggers-and-conditions.md`), расхождения — в §6.

| Оператор | WPS | Правая часть | Истинно, когда | SQL (PostgreSQL) |
|---|---|---|---|---|
| `equals` | `equals` | значение | равны после приведения | `a = b` |
| `notEquals` | `not_equals` | значение | различаются; `null` ≠ непустое | `a IS DISTINCT FROM b` |
| `greaterThan` | `greater_than` | значение | `a > b` | `a > b` |
| `greaterOrEqual` | `greater_or_equal` | значение | `a ≥ b` | `a >= b` |
| `lessThan` | `less_than` | значение | `a < b` | `a < b` |
| `lessOrEqual` | `less_or_equal` | значение | `a ≤ b` | `a <= b` |
| `between` | `between` | пара `[от, до]` | `от ≤ a ≤ до` | `a BETWEEN x AND y` |
| `notBetween` | `not_between` | пара | `a < от` или `a > до`; `null` → ложь | `a NOT BETWEEN x AND y` |
| `in` | `in` | список | `a` равно одному из элементов | `a = ANY(:list)` |
| `notIn` | `not_in` | список | `a` не равно ни одному; `null` → истина (как `nin` в API WPS) | `a IS NULL OR a <> ALL(:list)` |
| `contains` | `contains` | значение | `varchar/text/email/phone`: подстрока; `multienum`/список/`manyToMany`: элемент входит в список | `a LIKE '%'‖b‖'%'` / `b = ANY(a)` / `EXISTS(...)` |
| `notContains` | `not_contains` | значение | отрицание `contains`; `null` → истина | `NOT (...)` с `COALESCE` |
| `startsWith` | `starts_with` | строка (непустая) | префикс | `a LIKE b‖'%'` (экранирование `%`,`_`,`\`) |
| `endsWith` | `ends_with` | строка (непустая) | суффикс | `a LIKE '%'‖b` |
| `containsAny` | `contains_any` | список | пересечение не пусто | `a && :list` |
| `containsAll` | `contains_all` | список | правая часть ⊆ поля | `a @> :list` |
| `containsNone` | `contains_none` | список | пересечения нет; пустой/`null` список → истина | `NOT COALESCE(a && :list, false)` |
| `isEmpty` | `is_empty` | — | `null`, `''`/пробелы, пустой список | `a IS NULL OR btrim(a) = ''` / `cardinality(a) = 0` |
| `isNotEmpty` | `is_not_empty` | — | отрицание `isEmpty` | |
| `isNull` | `is_null` | — | `null` | `a IS NULL` |
| `isNotNull` | `is_not_null` | — | не `null` | `a IS NOT NULL` |
| `changed` | `changed` | — | `old.f` ≠ `new.f` после приведения | **не транслируется** |
| `notChanged` | `not_changed` | — | `old.f` = `new.f` | **не транслируется** |
| `changedTo` | `changed_to` | значение | изменилось и `new.f` = значение | **не транслируется** |
| `changedFrom` | `changed_from` | значение | изменилось и `old.f` = значение | **не транслируется** |
| `reportsTo` | — (**новый**) | `user.id` (`valueType: field`) | пользователь в поле записи — подчинённый текущего пользователя (транзитивно) | `a = ANY(:user.subordinateIds)` |
| `exists` | — (**новый**) | `where` | есть связанная запись (`oneToMany`/`manyToMany`), удовлетворяющая `where` | `EXISTS (SELECT 1 … WHERE <where>)` |
| `notExists` | — (**новый**) | `where` | такой записи нет | `NOT EXISTS (…)` |

У операторов изменений (`changed*`) левая часть — только `record.<поле>`: сравниваются `old.<поле>` и `new.<поле>`. Как в WPS, они не принимают `valueType: expression`.

`reportsTo` (Предложение v0) в v0 принимает справа только `user.id`: иерархия живёт в Identity & Access, и в SQL оператор превращается в проверку по заранее вычисленному атрибуту `user.subordinateIds`. Произвольное «A подчинён B» по двум полям записи не транслируется в SQL.

### Относительные даты

При `cast` `date`/`datetime` статическое значение может быть относительной датой в грамматике WPS: `today+30d`, `now-24h`, `start_of_quarter`, `end_of_month-1d` (якоря и единицы `min,h,d,w,mo,y` — как в WPS). Якоря считаются в поясе `castOptions.timezone`, по умолчанию — в поясе пользователя (`user.timezone`), для фоновых операций — в поясе инстанса (Предложение v0). В SQL относительная дата вычисляется в PHP в момент компиляции запроса и подставляется параметром.

## 4. Функции (минимальный набор v0)

Предложение v0: в BearAP — только функции, которые одинаково реализуемы в SQL, PHP и JS и существуют в WPS. Расширение набора — минорная версия контракта.

| Функция | Аргументы | WPS-формула | SQL |
|---|---|---|---|
| `add`, `sub`, `mul`, `div`, `mod` | 2 числа | `a + b`, `a - b`, `a * b`, `a / b`, `a % b` | `+ - * / %` (`div` на 0 → `NULL` через `NULLIF`) |
| `neg` | 1 | `-a` | `-a` |
| `round` | число, [точность] | `round(a, n)` | `round(a::numeric, n)` |
| `floor`, `ceil`, `abs` | 1 | то же | то же |
| `min`, `max` | 2+ | то же | `LEAST`, `GREATEST` |
| `concat` | 1+ | `concat(...)` | `concat(...)` |
| `upper`, `lower`, `trim`, `len` | 1 | `upper`, `lower`, `trim`, `len` | `upper`, `lower`, `btrim`, `char_length` |
| `substr` | строка, старт (с 0), [длина] | `substr` | `substr(a, start+1, len)` |
| `coalesce` | 1+ | `coalesce` | `COALESCE` |
| `if` | условие, тогда, иначе | `if(c, a, b)` | `CASE WHEN c THEN a ELSE b END` |
| `today`, `now` | — | `today()`, `now()` | параметр, вычисленный в PHP |
| `addDays`, `addMonths` | дата, число | `add_days`, `add_months` | `a + n * interval '1 day'` / `'1 month'` |
| `dateDiff` | дата, дата, единица (`d`,`mo`,`y`) | `date_diff` | `date_part`/`age` (Предложение v0) |
| `year`, `month`, `day` | дата | то же | `extract(...)` |

`null` в арифметике даёт `null` (как в SQL); WPS превращает отсутствующее поле в `''`/`0` — Bridge при экспорте оборачивает ссылки в `coalesce(...)` только если это явно задано в дереве.

## 5. Типы и приведение

`cast` в BearAP необязателен: тип берётся из описания поля.

| Тип поля | `cast` по умолчанию | Допустимые операторы |
|---|---|---|
| `varchar`, `text`, `email`, `phone` | `string` | равенство, `in`, `contains`, `startsWith`, `endsWith`, пустота |
| `int` | `int` | равенство, порядок, `between`, `in` |
| `decimal`, `currency` (по сумме) | `decimal` | то же |
| `date` | `date` | то же + относительные даты |
| `datetime` | `datetime` | то же |
| `bool` | `bool` | `equals`, `notEquals`, `isNull` |
| `enum`, `relate` | `string` | равенство, `in`, пустота, `reportsTo` (для `relate` на пользователей) |
| `multienum`, `manyToMany` | `list` | `contains*`, `containsAny/All/None`, пустота |
| `file`, `image` | `string` (fileId) | `isNull`, `isNotNull` |
| `json` | — | только `isNull`/`isNotNull` (v0) |
| `computed` | по `resultType` | по `resultType` |

Явный `cast`, противоречащий типу поля (например, `cast: int` у `varchar`), допустим только с `onCastError` и **не транслируется в SQL** (Предложение v0: валидатор политики чтения отвергает).

Сравнение строк по умолчанию **с учётом регистра** (как в WPS); `caseSensitive: false` → `lower(a) = lower(b)` в SQL, `mb_strtolower` в PHP, `toLocaleLowerCase('und')` в JS.

**Трёхзначная логика.** Каждая строка условия даёт `true`/`false`, никогда `null`: в SQL строка оборачивается в `COALESCE(<cond>, false)`. Так `not` и `deny` работают одинаково в SQL, PHP и JS. Сравнение с `null` ложно, кроме `isNull`, `isEmpty`, `notEquals`, `notIn`, `notContains`, `containsNone`, где `null` считается «отличается/не содержит».

## 6. Совместимость с WPS: маппинг 1:1

WPS Bridge конвертирует условия в обе стороны (например, чтобы показать в WPS UI правило Studio или импортировать условие процесса в guard). Правила маппинга:

| BearAP | WPS | Комментарий |
|---|---|---|
| ключи camelCase: `logicalOperator`, `valueType`, `castOptions`, `onCastError`, `caseSensitive` | snake_case: `logical_operator`, `value_type`, `cast_options`, `on_cast_error`, `case_sensitive` | механически |
| `logicalOperator: "and"`/`"or"` | `"AND"`/`"OR"` | WPS принимает без учёта регистра |
| `conditions` с вложенными группами | `conditions` и/или `groups` | BearAP пишет группы только в `conditions` (WPS это допускает) |
| коды операторов camelCase | snake_case | механически, 25 операторов 1:1 |
| `valueType: "field"` | `value_type: "from_object_field"` | переименование |
| `valueType: "expression"` + дерево `ValueExpression` | `value_type: "expression"` + текстовая формула | Bridge печатает дерево формулой (`{fn:"mul"}` → `a * b`, `addDays` → `add_days`); обратный разбор — парсером формул WPS, только для функций из §4 |
| `record.f` | `object.f` | в WPS `object` — запись события (новые значения) |
| `new.f` | `object.f` | |
| `old.f` | `coalesce(object_before.f, object.f)` в выражении | в WPS `object_before` содержит только **изменённые** поля |
| `user.id` | `sys.user_id` | другие поля пользователя в WPS недоступны — условие не экспортируется (§7) |
| `now` | `sys.now` / `now()` | |
| `params.x` | `config.x` | только если параметр объявлен константой процесса |
| `cast` опущен | `cast` из типа поля | Bridge всегда пишет `cast` явно, т.к. WPS не читает метаданные |
| `id` узла | — | WPS ключ игнорирует; при импорте Bridge генерирует `id` |

**Расхождения в семантике** (WPS ↔ BearAP):

1. Отсутствующее поле: в WPS — «ложь при любом операторе, кроме `is_null`»; в BearAP пути проверяются при сохранении, отсутствующих полей не бывает.
2. `cast` по умолчанию: WPS — `string` (числа сравниваются текстом); BearAP — тип поля. Поэтому Bridge обязан выставлять `cast`.
3. `notEquals`/`notIn`/`notContains` и `null`: BearAP считает `null` отличающимся (как API-фильтр `neq`/`nin` в контракте CRM WPS); WPS-компаратор сравнивает пустое значение как `''` — результат совпадает для текстовых полей, для типизированных с `cast` WPS даёт «ложь» на пустом значении. Bridge при экспорте `notEquals` по nullable-полю добавляет `or (isNull)` группу.
4. `castOptions` `format`, `separator`, `wrapper`, `value_list_options` — не поддерживаются: в BearAP `multienum` всегда JSON-массив.
5. Ленивая предзагрузка и переменные `v1…` — понятие WPS-процесса; в BearAP вместо них пути через связи (`record.account.name`) и `exists`.
6. `not`, `exists`, `notExists`, `reportsTo`, корни `user.*` (кроме `id`) и `params` — в WPS нет; такие условия Bridge не экспортирует (ошибка `expression-not-exportable`).

## 7. Операторы и возможности, которых не хватает в WPS для политик

Согласно ADR-0023 недостающее добавляется в оба проекта. Список для задачи в WPS:

| Чего нет | Зачем политикам | Предлагаемое в WPS |
|---|---|---|
| Группа `NOT` | явные запреты, «не в статусе из набора X и Y одновременно» | `logical_operator: "NOT"` с одним элементом |
| Корень «текущий пользователь» с произвольными полями (`user.branchIds`, `user.teamIds`) | разделение по филиалам/командам: `record.branchId in user.branchIds` | переменная `user.*` (поля пользователя, предзагружаемые по `sys.user_id`) |
| `reportsTo` (иерархия руководителей) | «руководитель видит записи подчинённых» | оператор `reports_to` с правой частью-пользователем |
| `exists` / `not_exists` по связанным записям | «контакт с хотя бы одной открытой сделкой», «участник команды записи» через связь многие-ко-многим | оператор над связью с вложенным условием |
| Разделение `old` / `new` для всех полей | условие `edit` по новым значениям («нельзя перевести в статус X»), сравнение до/после для неизменённых полей | `object_before` с полным снимком или корень `object_after` |
| Пустой `or` = ложь (опционально) | безопасное значение по умолчанию для политик | флаг строгого режима; в BearAP решено валидатором (пустую `or` не сохранять) |
| Типизация по метаданным полей | корректное сравнение без ручного `cast` | не требуется: Bridge выставляет `cast` |

Операторы `in`, `contains` (элемент списка), `containsAny` с правой частью из поля (`value_type: from_object_field`) уже покрывают случаи «пользователь входит в поле-список» (`record.watcherIds contains user.id`) и «пересечение команд» (`record.teamIds containsAny user.teamIds`), если в WPS появится корень `user`.

## 8. Трансляция

### Контексты и что разрешено

| Контекст | Корни | `changed*` | `exists` | Транслируется в SQL обязательно |
|---|---|---|---|---|
| `readPolicy` (view, export, фильтры списков, `filter[…]` и `/query` Record API) | `record`, `user`, `params`, `now` | нет | да | **да** |
| `deletePolicy` | `record`, `user`, `params`, `now` | нет | да | да (используется и для массового удаления, Предложение v0) |
| `createPolicy` | `record` (= `new`), `new`, `user`, `params`, `now` | нет | нет | нет (PHP) |
| `editPolicy` (`edit`, `action:<name>`) | `record` (= `old`), `old`, `new`, `user`, `params`, `now` | да | да | условие без `new`/`changed*` дополнительно транслируется в SQL для `meta.allowedActions` и `meta.readOnlyFields` в списках |
| `validation` | `record` (= `new`), `old`, `new`, `user`, `params`, `now` | да | да | нет |
| `computed` | `record` | нет | нет | да, если поле `filterable`/`sortable` и не `stored` |
| `default` | `user`, `params`, `now` | нет | нет | нет |
| `guard` (JS) | `record`, `old`, `new`, `user`, `params`, `now` | да | нет (в JS нет связанных записей) | нет |

### SQL

Компилятор (Kernel, Record Repository, [ADR-0020](../adr/0020-record-repository-on-cycle-database.md)):

1. Пути `record.<поле>` → колонки таблицы сущности; `record.<связь>.<поле>` → JOIN по FK к таблице **того же модуля**, JOIN по id к представлению `<module>_api` модуля **того же сервиса** ([ADR-0033](../adr/0033-module-api-views-and-shared-connection.md)) или колонка проекции (`<связь>__<поле>`) для **другого сервиса**; `multienum` → колонка `text[]`; `manyToMany` → `EXISTS` по таблице связи в схеме сущности.
2. Пути `user.*`, `params.*`, `now`, относительные даты, статические значения → **именованные параметры**, значения подставляются при выполнении запроса. Поэтому скомпилированный фрагмент кешируется по (сущность, набор ролей, версия политик, ревизия схемы), а не по пользователю. Кеш сбрасывается по `PoliciesChanged` и `SchemaChanged` ([events.md](events.md#платформенные-события)).
3. Каждая строка → `COALESCE(<cond>, false)`; группы → `AND`/`OR`/`NOT`.
4. `computed`-поле в условии → подстановка его выражения (или колонка, если `stored`).

**Не транслируется в SQL** (такое выражение нельзя использовать в `readPolicy`/`deletePolicy`, фильтре Record API и сортировке — **валидатор обязан отвергнуть** при сохранении политики или поля с ошибкой `expression-not-sql-translatable` и указать узел по `id`/JSON Pointer):

- корни `old`, `new`;
- операторы `changed`, `notChanged`, `changedTo`, `changedFrom`;
- пути к полям другого модуля того же сервиса, которых нет в его представлении `<module>_api`; пути к полям другого сервиса, не входящим в `projection`;
- `reportsTo` с правой частью, отличной от `user.id`;
- `exists` по связи с сущностью другого доменного сервиса; `exists` по связи с сущностью другого модуля того же сервиса — только если `where` ссылается на поля его представления `<module>_api` (к таблицам чужой схемы у роли БД доступа нет, [ADR-0003](../adr/0003-postgresql-schema-per-module.md), [ADR-0033](../adr/0033-module-api-views-and-shared-connection.md));
- `cast`, противоречащий типу поля; пути внутрь `json`;
- вычисляемые поля, чьё выражение само не транслируется.

### PHP

Kernel вычисляет дерево интерпретатором над массивом значений (`record`/`old`/`new` из Record Repository; `user.id`/`user.roleIds` — из access JWT, остальные `user.*` — из кеша атрибутов Identity & Access, [ADR-0034](../adr/0034-access-data-delivery.md)). Используется для `create`/`edit`/`action:<name>`-политик, прав на поле, валидаций, `computed` (если не `stored` и не читается из SQL), значений по умолчанию. Для `exists` в PHP выполняется запрос через Record Repository (по своей схеме и представлениям `<module>_api`).

### JS

SDK Shell (`@bearap/expression`, Предложение v0) вычисляет `guard`, видимость/доступность полей, предпросмотр `computed` в форме. `exists` в JS не поддерживается — права, зависящие от таких условий, доменный сервис вычисляет на сервере и отдаёт результатом в `meta.readOnlyFields`, `meta.hiddenFields`, `meta.allowedActions` записи ([ADR-0028](../adr/0028-layout-separate-from-record-data.md)).

## 9. Пример: политика с группами

```json
{
  "logicalOperator": "and",
  "conditions": [
    { "id": "isSupervisor", "field": "record.supervisorId", "operator": "equals", "valueType": "field", "value": "user.id" },
    { "id": "isActive", "field": "record.status", "operator": "equals", "value": "active" },
    { "logicalOperator": "not", "conditions": [
      { "field": "record.tags", "operator": "containsAny", "value": ["blocked", "legal"] }
    ] }
  ]
}
```

Экспорт в WPS невозможен из-за группы `not` (`user.id` переводится в `sys.user_id`). SQL:

```sql
COALESCE(t.supervisor_id = :user_id, false)
AND COALESCE(t.status = 'active', false)
AND NOT COALESCE(t.tags && ARRAY['blocked','legal']::text[], false)
```
