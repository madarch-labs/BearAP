# Реестр расширений Shell и перехватчики интентов

Версия контракта: **0.2.0** (черновик, ADR-0026). Типы публичного SDK: [`extension-registry.d.ts`](extension-registry.d.ts) (пакет `@bearap/sdk`).

Основание: [ADR-0001](../adr/0001-server-driven-ui-with-mf-extension-registry.md) (метаданные — «что», Реестр — «чем»), [ADR-0009](../adr/0009-react-ts-module-federation-2.md) (React + TS + MF 2.0), [ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md) (Intent Dispatcher и перехватчики), [ADR-0025](../adr/0025-module-manifest-fail-fast.md) (remotes из манифеста, список — от Meta), [ADR-0035](../adr/0035-naming-and-routing.md) (имена модулей), [ADR-0037](../adr/0037-gateway-static-sse-observability.md) (статика и SSE через Gateway), [ADR-0026](../adr/0026-public-contract-versioning.md), [ADR-0011](../adr/0011-module-as-unit-of-delivery.md). Жизненный цикл интента — [intent.md](intent.md#3-жизненный-цикл-в-intent-dispatcher); манифест — [module-manifest.md](module-manifest.md#frontend). **«Предложение v0»** — деталь, которой нет в ADR.

## Назначение

Метаданные с сервера говорят, **что** показать (`intentType`, `widget`, ключи компонентов). Реестр расширений отвечает, **чем** это нарисовать и как исполнить. Метаданные ссылаются только на **ключи** и никогда на бандлы. Стандартные компоненты Shell регистрируются тем же Реестром и тем же API, что и расширения (ADR-0011): у Shell нет привилегированного пути.

## Что регистрируется

| Вид (`kind` в `module.json`) | Метод | На что ссылаются метаданные | Назначение |
|---|---|---|---|
| `intentType` | `registerIntentType(key, { component, areas? })` | `intent.intentType` с `intentArea` ≠ `null` | Страница/попап/панель: компонент, который показывает интент в области. |
| `action` | `registerAction(key, { run })` | `intent.intentType` с `intentArea: null` | Интент-действие расширения без UI: возвращает `response` для следующего интента цепочки. Делит неймспейс с `intentType`. Для простого вызова эндпоинта-действия регистрировать ничего не нужно: есть стандартный `intentType: "action"` ([intent.md](intent.md#4-интерпретация-intenttype-и-ожидаемое-поведение-shell)). |
| `fieldWidget` | `registerFieldWidget(key, { dataTypes, view?, edit?, cell?, filter? })` | `FieldCell.widget`, `Column.widget` | Компонент показа/ввода поля для **существующего** типа данных. Новые типы данных расширения не добавляют ([entity-definition.md](entity-definition.md)). |
| `widget` | `registerWidget(key, { component, propsSchema? })` | `WidgetCell.widget`, `Subpanel.type` | Самостоятельный виджет раскладки (дашборд, панель, подпанель). |
| `componentOverride` | `overrideComponent(target, { component, priority? })` | — (подменяет по ключу) | Замена или обёртка стандартного компонента (`intentType`, `fieldWidget`, `widget`, внутренний компонент `bearap.shell.*`). |
| `interceptor` | `registerInterceptor({ key, phase, selector, handle, ... })` | — (селектор) | Код до, вместо или после интента. |
| `expressionOperator` | `registerExpressionOperator({ name, evaluate })` | оператор в Expression | **Предложение v0, экспериментально.** См. ниже. |

**Guard-функции не регистрируются.** Guard — декларативное условие в метаданных (ADR-0022, [common.md](common.md)); код-проверки — это перехватчики `before`.

### Ключи и неймспейсы

- Формат ключа — `vendor.module.name` (`ExtensionKey` из [common.schema.json](common.schema.json)): `acme.acme_fns_check.blockedPopup`. `vendor` и `module` — поля `vendor` и `id` из `module.json` (`id` стороннего модуля уже начинается с префикса поставщика, [ADR-0035](../adr/0035-naming-and-routing.md)); Реестр привязан к remote и отклоняет ключ из чужого неймспейса (`RegistryError.code = 'keyNamespace'`).
- Стандартные ключи Shell: стандартные `intentType` без неймспейса (`list`, `edit`, `detail`, `dashboard`, `search`, `saveForm`, `cancel`, `outerPage`, `delete`, `action`, `refresh`, `close` — [ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md)), стандартные виджеты полей — короткие имена (`textarea`, `richText`, …), внутренние компоненты Shell с публичным ключом — `bearap.shell.*`. Их можно только **переопределить**.
- Повторная регистрация того же ключа (не через `overrideComponent`) — ошибка `duplicateKey`. Её же ловят заранее Kernel и Meta по `frontend.exposes` ([module-manifest.md](module-manifest.md#проверки-kernel-при-старте-fail-fast)).
- Каждая регистрация должна быть объявлена в `frontend.exposes`; незаявленная отклоняется (`undeclared`). Так Meta знает, какой remote загрузить для ключа из раскладки, ещё до загрузки кода.

### Переопределение компонентов

```ts
registry.overrideComponent<FieldWidgetProps>(
  { kind: 'fieldWidget', key: 'phone' },
  { component: () => import('./PhoneWithCallButton'), priority: 600 },
);
```

- Переопределения одного ключа упорядочиваются по `(priority, порядок загрузки)`; **побеждает последнее** — как у слоёв метаданных.
- Компонент получает `Original` — нижележащую реализацию (стандартную или предыдущего переопределения) — и может обернуть её вместо полной замены. Это рекомендуемый способ: обёртка переживает обновления стандартного компонента.
- Props стандартных компонентов (`IntentViewProps`, `FieldWidgetProps`, `WidgetProps`) — публичный API SDK. Внутренняя разметка стандартных компонентов — нет.

## Загрузка remotes и фаза регистрации

1. Shell запрашивает у Meta список включённых remotes (ADR-0025): `{ moduleId, vendor, version, remote, manifestUrl, eager, exposes[] }` в **порядке загрузки модулей** ([module-manifest.md](module-manifest.md#порядок-загрузки)). Meta исключает remotes с несовместимым `frontend.sdk` и с конфликтующими ключами (ошибка видна администратору).
2. Shell регистрирует remotes в рантайме MF 2.0 (`registerRemotes`) по `manifestUrl`. Статику Shell и remotes раздаёт Gateway ([ADR-0037](../adr/0037-gateway-static-sse-observability.md)).
3. **Eager-remotes** (все, у кого есть `interceptor` или `expressionOperator`, плюс `eager: true`) загружаются до первого интента: Shell вызывает их `./register` последовательно в порядке загрузки. На `register()` отводится 5 с (Предложение v0); не уложившийся или упавший remote отключается целиком (его регистрации откатываются), в консоль и в телеметрию уходит ошибка, Shell продолжает работу.
4. Остальные remotes грузятся **лениво**: при первой встрече ключа из их `exposes` Shell загружает remote, вызывает `register()` и затем `expose` компонента.
5. После `register()` реестр для этого remote закрыт (`registrationClosed`).

Порядок загрузки определяет порядок перехватчиков с равным приоритетом и порядок переопределений — поэтому он одинаков на бэке, в Meta и в Shell.

## Перехватчики

### Сигнатура

```ts
type InterceptorPhase = 'before' | 'around' | 'after';

interface InterceptorSelector {           // все указанные поля — AND; массив селекторов — OR
  layoutId?: LayoutId;                    // раскладка элемента-источника
  elementId?: ElementId;                  // id элемента-источника
  intentType?: IntentType;
  intentArea?: IntentArea;
}

type InterceptorDecision =
  | { kind: 'continue' }
  | { kind: 'abort'; problem: Problem }   // RFC 9457
  | { kind: 'replace'; intents: Intent[] };

interface BeforeInterceptor { phase: 'before'; handle(ctx): InterceptorDecision | Promise<InterceptorDecision> }
interface AroundInterceptor { phase: 'around'; handle(ctx, proceed): Promise<IntentOutcome | InterceptorDecision> }
interface AfterInterceptor  { phase: 'after';  handle(ctx & { outcome }): InterceptorDecision | Promise<InterceptorDecision> }
```

Общие поля определения: `key` (ExtensionKey), `selector`, `priority?` (0–1000, по умолчанию 500). Таймаут и поведение при ошибке не настраиваются (см. «Таймауты и ошибки»).

Фабрики решений: `decision.continue()`, `decision.abort(problem)`, `decision.replace(intents)`.

### Контекст (`InterceptorContext`)

| Поле | Описание |
|---|---|
| `intent` | Интент после подстановки шаблонов (только чтение). |
| `origin` | `{ layoutId?, elementId?, area, index, replacedBy[] }` — элемент-источник и позиция в цепочке. |
| `record` | Снимок записи области-источника (`id`, `entity`, `values`, `meta`, `dirty`, `draft?`) или `null`. Поля без права просмотра отсутствуют; `meta` — `readOnlyFields`, `hiddenFields`, `allowedActions` из ответа Record API ([ADR-0028](../adr/0028-layout-separate-from-record-data.md)). |
| `params`, `response` | Корни `{{params}}` и `{{response}}` ([intent.md](intent.md#2-цепочка-интентов)). |
| `user` | Текущий пользователь: `id`, `roles`, `locale`, … |
| `api` | HTTP-клиент к Gateway с токеном, `correlationId`/`causationId`, ретраями; `api.action()` для эндпоинтов-действий ADR-0029. |
| `i18n`, `log`, `trace` | Перевод, логгер с контекстом, `correlationId`/`causationId`. |
| `signal` | `AbortSignal`: таймаут перехватчика или уход со страницы. |

### Семантика решений

| Фаза | `continue` | `abort(problem)` | `replace(intents)` |
|---|---|---|---|
| `before` | Следующий перехватчик / исполнение интента. | Интент и остаток цепочки элемента не выполняются; Shell показывает `problem` (toast или ошибки полей). | Текущий интент не выполняется; вместо него выполняются `intents` (каждый — через полный цикл Dispatcher, со своими перехватчиками); затем — остаток цепочки элемента. Пустой массив — молча ничего не делать. |
| `around` | Возврат `continue` без `proceed()` = `proceed()`. Обычно around вызывает `proceed(intent?)` и возвращает его `IntentOutcome` (можно изменить интент того же `intentType`). | Как у `before`. | Как у `before`. |
| `after` | Без изменений. | Показать `problem`; оставшиеся интенты цепочки элемента не выполняются (сам интент уже выполнен). | Заменить **оставшиеся** интенты цепочки элемента на `intents`. |

Защита от зацикливания `replace` (Предложение v0): перехватчик не вызывается для интентов, которые породил он сам (`origin.replacedBy`); глубина замен ограничена 8, превышение — `abort` с `.../replace-depth-exceeded`.

Порождённые `replace` интенты сохраняют `origin.layoutId`/`elementId` исходного элемента — поэтому селекторы других пакетов по элементу продолжают срабатывать на заменённое поведение.

### Порядок выполнения

```
guard элемента (декларативный, Studio)
  └─ для каждого intent цепочки:
       before[0] → before[1] → … → around[0]( around[1]( … handler … ) ) → after[0] → after[1] → …
```

- Подходящие перехватчики каждой фазы сортируются по `priority` по возрастанию, затем по порядку загрузки remotes, затем по порядку регистрации внутри remote.
- `around[0]` (наименьший приоритет) — **внешний**.
- Первый `abort` или `replace` в фазе `before` прерывает фазу: остальные `before` и `around` для этого интента не вызываются; `after` не вызываются.
- `after` вызываются для `IntentOutcome.status = completed | failed` (не для `aborted`).

Guard выполняется до перехватчиков ([intent.md](intent.md#3-жизненный-цикл-в-intent-dispatcher)): декларативное правило владельца инстанса решает первым, код пакета видит уже допущенный интент.

### Таймауты и ошибки

Решение — [ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md): таймаут перехватчика — 3 с; `before` и `around` при ошибке или таймауте блокируют действие (fail-closed), `after` — не блокирует (fail-open). Перехватчик не может это переопределить.

| Фаза | Таймаут | Исключение / таймаут |
|---|---|---|
| `before` | 3 с | **fail-closed**: `abort` с `.../interceptor-failed` или `.../interceptor-timeout`; пользователь видит «Действие временно недоступно» + `correlationId`. |
| `around` | 3 с на собственный код (время `proceed()` не считается) | **fail-closed**, как у `before`. Если исключение после `proceed()` — результат `proceed()` сохраняется, ошибка логируется. |
| `after` | 3 с | **fail-open**: ошибка логируется, остальные `after` и цепочка продолжаются. |

**Почему fail-closed для `before`/`around`.** Перехватчик `before` существует именно затем, чтобы не допустить или заменить стандартное поведение (сценарий ADR-0022: «проверить и показать ошибку или другой попап»). Если при его сбое тихо выполнить стандартный интент, пользователь получит именно то поведение, которое пакет должен был предотвратить, а сбой останется незамеченным. Fail-closed делает поломку видимой и обратимой (повторить действие), а цена — временно недоступная кнопка. Безопасность данных от этого выбора не зависит: всё, что защищает данные, проверяется на бэке хуком или политикой (ADR-0022). Необязательную логику (аналитика, подсказки), сбой которой не должен мешать пользователю, пишите перехватчиком `after`.

Долгие проверки (внешний реестр, медленный API) не укладывайте в перехватчик: вынесите их в эндпоинт-действие, которое сохраняет результат в поле записи, а перехватчик пусть читает это поле или вызывает действие с быстрым ответом.

Все сбои перехватчиков пишутся в телеметрию Shell с `key`, версией remote, `correlationId`; администратор может отключить remote через Meta без пересборки.

## Shared-зависимости Module Federation

Singleton-зависимости (ADR-0009) задаёт Shell. Предложение v0 — конфигурация remote (`@module-federation/enhanced`, Rspack):

```ts
// rspack.config.ts remote-пакета
new ModuleFederationPlugin({
  name: 'acme_fns_check',                 // = module.json frontend.remote
  exposes: {
    './register': './src/register.ts',
    './BlockedPopup': './src/BlockedPopup.tsx',
    './RegistryCheckPopup': './src/RegistryCheckPopup.tsx',
  },
  manifest: true,                         // mf-manifest.json
  shared: {
    react:              { singleton: true, requiredVersion: '^19.0.0', import: false },
    'react-dom':        { singleton: true, requiredVersion: '^19.0.0', import: false },
    '@bearap/sdk':      { singleton: true, requiredVersion: '^1.0.0',  import: false },
    '@bearap/ui':       { singleton: true, requiredVersion: '^1.0.0',  import: false },
  },
});
```

- `import: false` — remote **не** несёт свою копию: используется только экземпляр Shell. Несовпадение версий → remote не загружается (ошибка в консоли и телеметрии), Shell продолжает работу. Это фронтовый аналог fail fast: лучше без расширения, чем с двумя React.
- Список singletons: `react`, `react-dom`, `@bearap/sdk`, `@bearap/ui` (дизайн-система; имя пакета — Предложение v0). Прочие зависимости remote бандлит сам или делит как не-singleton.
- Версии React и дизайн-системы фиксирует мажор платформы; их смена — мажор `@bearap/sdk`.

## Версия SDK и semver-гарантии

- `@bearap/sdk` версионируется по semver (ADR-0026). Предложение v0: мажор SDK совпадает с мажором платформы; `module.json` → `frontend.sdk` задаёт диапазон (`^1.0.0`), Meta не включает remote с несовместимым диапазоном.
- **Публичный API** — всё, что экспортируется из корня `@bearap/sdk` и не помечено `@experimental`/`@internal`: типы и методы Реестра, сигнатура перехватчика, форма контекста, props стандартных компонентов, стандартные `intentType`, `bearap.shell.*`-ключи и события Shell Event Bus.
- **Минор** может: добавить методы, необязательные поля в типы, которые расширение передаёт в SDK; добавить поля в контекст и props; **добавить значения в union-типы, которые SDK передаёт расширению** (`IntentOutcome.status`, `IntentArea`, стандартные события) — расширение обязано обрабатывать неизвестные значения.
- **Минор не может**: удалить или переименовать экспорт, поле, метод; сделать необязательное поле обязательным во входных типах; изменить семантику решений перехватчика или порядок фаз.
- Устаревшее помечается `@deprecated` с указанием замены и удаляется не раньше следующего мажора.
- Рантайм-проверка возможностей: `registry.supports('expressionOperators')`, `registry.sdkVersion`.
- `@experimental` API (в т. ч. операторы выражений) может меняться в минорах.

## Кастомные операторы выражений

**Предложение v0, экспериментально.** Выражение должно одинаково работать в SQL, PHP и JS (ADR-0023), поэтому оператор, реализованный только во фронтенде, сломал бы политики и фильтры. Правила:

- Оператор `vendor.module.name` объявляется модулем в `extensionPoints.provides.expressionOperators` и реализуется на бэке (PHP-вычисление + SQL-трансляция) — это бэкенд-контракт, пока не описанный в ADR.
- JS-часть регистрируется `registerExpressionOperator({ name, evaluate })`; remote обязан быть eager. Реестр принимает регистрацию, только если Meta сообщила, что бэкенд-часть оператора доступна.
- Пока ADR-0023 не расширен, рекомендуется добавлять недостающие операторы в общий набор BearAP/WPS, а не через расширения ([expression.md](expression.md)).

## Shell Event Bus

Непостоянный pub/sub между Shell и remotes ([events.md](events.md#6-shell-event-bus-фронтенд)): `sdk.events.publish(type, payload)`, `sdk.events.subscribe(typeOrPattern, handler) → unsubscribe`. Стандартные события — `bearap.shell.recordSaved`, `recordDeleted`, `intentCompleted`, `layoutInvalidated`, `localeChanged`; события расширений — в неймспейсе `vendor.module.*`. Серверные события «раскладка изменилась», «операция завершена», «доступ изменён» приходят в Shell по SSE-каналу Gateway ([ADR-0037](../adr/0037-gateway-static-sse-observability.md)), и Shell переизлучает их в Event Bus (например, `layoutInvalidated`). Не механизм безопасности и не замена интентам: действие пользователя всегда идёт через Dispatcher.

## Пример remote пакета расширения

Сценарий ADR-0022: пакет `acme_fns_check` (vendor `acme`) перед стандартной кнопкой «Конвертировать» (`convert`) карточки контакта проверяет контрагента в реестре и в зависимости от результата (a) пропускает стандартный попап, (b) показывает ошибку, (c) показывает свой попап вместо стандартного. Кнопку «Проверить в реестре» тот же пакет добавляет патчем слоя ([layout-layers.md](layout-layers.md#пример)). Серверная проверка дублируется хуком `crm_contacts.contact.beforeConvert` — фронт отвечает только за UX. По [ADR-0035](../adr/0035-naming-and-routing.md) `id` стороннего пакета начинается с префикса поставщика: `acme_fns_check`.

### `module.json` пакета

```json
{
  "manifestVersion": 1,
  "id": "acme_fns_check",
  "vendor": "acme",
  "fieldPrefix": "acmeFnsCheck",
  "version": "1.0.0",
  "kind": "extensionPackage",
  "platform": "^1.2.0",
  "domainService": "crm",
  "requires": [ { "module": "crm_contacts", "version": "^1.2.0" } ],
  "backend": {
    "namespace": "Acme\\FnsCheck\\",
    "bootstrap": "Acme\\FnsCheck\\FnsCheckPackage",
    "hooks": [
      { "id": "blockConvert", "point": "crm_contacts.contact.beforeConvert", "handler": "Acme\\FnsCheck\\Hook\\BlockConvertOfBlockedContact", "priority": 300 }
    ],
    "actions": [
      { "id": "verify", "entity": "crm_contacts.contact", "name": "acme_fns_check.verify", "scope": "record", "handler": "Acme\\FnsCheck\\Action\\Verify" }
    ]
  },
  "metadata": {
    "entityMigrations": "metadata/entity-migrations/",
    "layoutPatches": ["metadata/layout-patches/*.json"],
    "translations": { "path": "metadata/i18n/{lang}.json", "languages": ["ru", "en"] }
  },
  "extensionPoints": {
    "uses": [
      { "kind": "hook", "id": "crm_contacts.contact.beforeConvert" },
      { "kind": "selectors", "id": "crm_contacts/contact-detail", "elements": ["convert", "save", "mainActions"] }
    ]
  },
  "frontend": {
    "remote": "acme_fns_check",
    "manifest": "frontend/dist/mf-manifest.json",
    "sdk": "^1.0.0",
    "eager": true,
    "exposes": [
      { "kind": "interceptor", "key": "acme.acme_fns_check.convertGuard", "priority": 300 },
      { "kind": "intentType", "key": "acme.acme_fns_check.blockedPopup", "expose": "./BlockedPopup" },
      { "kind": "intentType", "key": "acme.acme_fns_check.registryCheck", "expose": "./RegistryCheckPopup" }
    ]
  }
}
```

### `src/register.ts`

```ts
import { decision, defineRegister, type BeforeInterceptor, type Intent } from '@bearap/sdk';

interface RegistryStatus {
  status: 'clean' | 'blocked' | 'liquidated';
  reason?: string;
  checkedAt: string;
}

/** Перед стандартной кнопкой «Конвертировать» карточки контакта — проверка в реестре. */
const convertGuard: BeforeInterceptor = {
  key: 'acme.acme_fns_check.convertGuard',
  phase: 'before',
  selector: { layoutId: 'crm_contacts/contact-detail', elementId: 'convert' },
  priority: 300,
  // ошибка или таймаут 3 с → abort (fail-closed, ADR-0022)

  async handle(ctx) {
    const inn = ctx.record?.values['acmeFnsCheckInn'];
    if (typeof inn !== 'string' || inn === '') {
      return decision.continue();                       // (a) стандартный попап
    }

    const res = await ctx.api.action<RegistryStatus>(
      { entity: 'crm_contacts.contact', id: ctx.record!.id, name: 'acme_fns_check.verify' },
      undefined,
      { signal: ctx.signal },
    );

    if (res.status === 'clean') {
      return decision.continue();                       // (a) стандартный попап
    }

    if (res.status === 'liquidated') {
      return decision.abort({                           // (b) ошибка
        type: 'https://bearap.dev/problems/acme_fns_check/contact-liquidated',
        title: 'acme_fns_check.ERR_CONTACT_LIQUIDATED',
        params: { inn },
      });
    }

    const popup: Intent = {                             // (c) свой попап вместо стандартного
      intentArea: 'modal',
      intentType: 'acme.acme_fns_check.blockedPopup',
      size: 'medium',
      request: {
        url: `/api/v1/crm_contacts.contact/${ctx.record!.id}/actions/acme_fns_check.verify`,
        requestParams: { contactId: ctx.record!.id, reason: res.reason ?? null },
      },
    };
    return decision.replace([popup]);
  },
};

export default defineRegister((registry) => {
  registry.registerInterceptor(convertGuard);

  registry.registerIntentType('acme.acme_fns_check.blockedPopup', {
    component: () => import('./BlockedPopup'),
    areas: ['modal'],
  });

  registry.registerIntentType('acme.acme_fns_check.registryCheck', {
    component: () => import('./RegistryCheckPopup'),
    areas: ['modal', 'drawer'],
  });
});
```

Что происходит при обновлении ядра: если `crm_contacts` в новом мажоре переименует `convert`, а в `provides.selectors[].elementAliases` объявит `"convert": "<новый id>"`, селектор перехватчика продолжит работать; если элемент удалён без алиаса — перехватчик просто перестанет срабатывать, Shell пишет предупреждение «селектор не совпал ни с одним элементом раскладки» (при загрузке раскладки с `layoutId` селектора), а Studio показывает его в отчёте рядом с осиротевшими патчами. Предложение v0.
