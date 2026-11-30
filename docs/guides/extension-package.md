# Как написать пакет расширения

> **Статус: скелет.** Код платформы ещё не написан. Все примеры — **API предварительный (v0)**: структура и шаги соответствуют принятым ADR, а имена классов, функций, ключей операций патча и команд уточнят контракты в [`docs/contracts/`](../contracts/).

**Пакет расширения** — код, который подключается к доменному сервису или Shell и меняет поведение чужих модулей через точки расширения, **не форкая и не правя их** ([ADR-0006](../adr/0006-two-extension-channels.md), [ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md)). Пакет работает внутри процесса доменного сервиса (бэкенд) и внутри Shell (фронтенд-remote), попадает в образ при сборке и включается rolling-перезапуском.

Когда выбирать пакет, а не модуль, Studio или сервис-расширение, — см. [таблицу выбора](module-development.md#1-что-выбрать-модуль-пакет-расширения-studio-или-сервис-расширение).

---

## 1. Сквозной пример

Заказчику CRM нужно сверять контакты с внешним реестром (условно — реестром недобросовестных контрагентов). Пакет `acme_registry`:

1. **Перед стандартной кнопкой `convert`** на раскладке `crm_contacts/contact-detail` выполняет проверку в реестре:
   - проверка не прошла → показать ошибку, конвертацию не выполнять;
   - условие X (контакт найден в реестре с пометкой «требует подтверждения») → показать **свой** попап подтверждения вместо стандартного;
   - иначе → стандартный попап конвертации.
2. Добавляет кнопку **«Проверить в реестре»** после кнопки `save`.
3. Добавляет **бэкенд-хук**, который дублирует проверку на сервере: обойти UI и вызвать `convert` напрямую через API нельзя.
4. Добавляет **поле** «Статус проверки в реестре» к сущности контакта.

Как это ложится на механизмы платформы:

| Требование | Механизм | ADR / контракт |
|---|---|---|
| Новое поле | Миграция описания сущности в пакете | [ADR-0016](../adr/0016-studio-fields-as-real-columns.md), [`entity-definition.md`](../contracts/entity-definition.md) |
| Поле и кнопка в интерфейсе | Патч слоя раскладки по стабильным `id` | [ADR-0017](../adr/0017-layered-metadata-by-stable-id.md), [`layout-layers.md`](../contracts/layout-layers.md) |
| Проверка в реестре | Action-эндпоинт пакета в его неймспейсе (`acme_registry.check`), право `action:acme_registry.check` | [ADR-0029](../adr/0029-generated-uniform-record-api.md), [ADR-0015](../adr/0015-layered-access-model.md), [`record-api.md`](../contracts/record-api.md) |
| Проверка перед `convert`, ошибка или другой попап | Перехватчик `before` в Intent Dispatcher | [ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md), [`intent.md`](../contracts/intent.md), [`extension-registry.md`](../contracts/extension-registry.md) |
| Свой попап | Тип интента, зарегистрированный в Реестре расширений | [ADR-0001](../adr/0001-server-driven-ui-with-mf-extension-registry.md) |
| Серверная защита | Хук в транзакции действия `convert` | [ADR-0014](../adr/0014-three-level-event-model.md), [`events.md`](../contracts/events.md) |
| Запись закрытых пользователю полей | `asSystem()`, запись помечается в аудите пакетом | [ADR-0015](../adr/0015-layered-access-model.md), [ADR-0036](../adr/0036-audit-and-sensitive-fields.md) |

> Фронтовый перехватчик отвечает **только за UX**. Защиту данных обеспечивает бэкенд-хук ([ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md)). Если хотя бы одна из частей не нужна, хук всё равно обязателен, а перехватчик — нет.

### Нужен ли код вообще?

Простую проверку по значениям полей записи можно сделать **без пакета**: guard-условие на кнопке `convert` в Studio ([`expression.md`](../contracts/expression.md)) решает, выполнить интент, показать ошибку или выполнить другой интент. Пакет нужен здесь потому, что проверка обращается к внешнему реестру и показывает свой компонент.

---

## 2. Структура пакета

```text
acme-registry/
├── module.json                       # манифест (формат — module-manifest.md), kind: extensionPackage
├── composer.json                     # acme/bearap-registry
├── package.json                      # @acme/bearap-registry (remote)
├── src/
│   ├── Action/RegistryCheck.php      # action-эндпоинт проверки
│   ├── Hook/GuardConvert.php         # серверная защита convert
│   └── Internal/RegistryClient.php   # клиент внешнего реестра
├── metadata/
│   ├── entity-migrations/2026_11_29_0001_add_registry_fields.json
│   ├── layout-patches/
│   │   ├── crm_contacts.contact-detail.json
│   │   └── crm_contacts.contact-edit.json
│   ├── permissions.json              # права на новые поля и действие
│   └── i18n/{ru,en}.json
├── frontend/
│   └── src/
│       ├── register.ts
│       ├── interceptors/beforeConvert.ts
│       └── intents/ConvertReviewModal.tsx
└── tests/
```

**Имена** ([ADR-0035](../adr/0035-naming-and-routing.md)):

- `id` стороннего пакета начинается с префикса поставщика: `acme_registry`. Он глобально уникален.
- Поля, которые пакет добавляет в чужие сущности, начинаются с `fieldPrefix` пакета: `acmeRegistryStatus`.
- `id` элементов раскладок, ключи перевода и имена действий — в неймспейсе пакета: `acme_registry.check`, `acme_registry.LBL_CHECK`. Ключи Реестра расширений — `acme.acme_registry.*` (`vendor.module.name`).

Так ваши идентификаторы не столкнутся с будущими полями стандартного модуля и с другими пакетами.

---

## 3. Манифест

```jsonc
// module.json — по module-manifest.md (v0.2)
{
  "manifestVersion": 1,
  "id": "acme_registry",
  "vendor": "acme",
  "fieldPrefix": "acmeRegistry",
  "version": "1.0.0",
  "kind": "extensionPackage",
  "platform": "^1.0.0",                      // диапазон версий платформы
  "domainService": "crm",
  "requires": [
    { "module": "crm_contacts", "version": "^1.2.0" }   // опираемся на публичные id и действие convert модуля
  ],
  "backend": {
    "namespace": "Acme\\Registry\\",
    "bootstrap": "Acme\\Registry\\RegistryPackage",
    "actions": [
      { "id": "check", "entity": "crm_contacts.contact", "name": "acme_registry.check", "scope": "record",
        "handler": "Acme\\Registry\\Action\\RegistryCheck" }      // право — action:acme_registry.check
    ],
    "hooks": [
      { "id": "guardConvert", "point": "crm_contacts.contact.beforeConvert",
        "handler": "Acme\\Registry\\Hook\\GuardConvert" }
    ]
  },
  "metadata": {
    "entityMigrations": "metadata/entity-migrations/",
    "layoutPatches": ["metadata/layout-patches/*.json"],
    "translations": { "path": "metadata/i18n/{lang}.json", "languages": ["ru", "en"] },
    "permissions": "metadata/permissions.json"
  },
  "extensionPoints": {
    "uses": [
      { "kind": "hook", "id": "crm_contacts.contact.beforeConvert" },
      { "kind": "selectors", "id": "crm_contacts/contact-detail", "elements": ["convert", "save"] }
    ]
  },
  "frontend": {
    "remote": "acme_registry",
    "manifest": "frontend/dist/mf-manifest.json",
    "sdk": "^1.0.0",
    "eager": true,                            // есть перехватчик — remote грузится до первого интента
    "exposes": [
      { "kind": "interceptor", "key": "acme.acme_registry.beforeConvert" },
      { "kind": "intentType", "key": "acme.acme_registry.convertReview", "expose": "./ConvertReviewModal" }
    ]
  }
}
```

Kernel проверяет манифест при старте: если `crm_contacts` нет в образе или его версия вне `^1.2.0`, если `id` не начинается с `acme_`, сервис не запустится ([ADR-0025](../adr/0025-module-manifest-fail-fast.md)).

---

## 4. Поле к сущности контакта: миграция

```jsonc
// metadata/entity-migrations/2026_11_29_0001_add_registry_fields.json — API предварительный (v0), формат — entity-definition.md
{
  "id": "acme_registry.2026_11_29_0001",
  "entity": "crm_contacts.contact",
  "operations": [
    { "op": "addField", "field": {
        "name": "acmeRegistryStatus", "type": "enum", "default": "unchecked",
        "label": "acme_registry.LBL_STATUS",
        "options": [ { "value": "unchecked", "label": "acme_registry.LBL_STATUS_UNCHECKED" },
                     { "value": "clean", "label": "acme_registry.LBL_STATUS_CLEAN" },
                     { "value": "needsReview", "label": "acme_registry.LBL_STATUS_NEEDS_REVIEW" },
                     { "value": "blocked", "label": "acme_registry.LBL_STATUS_BLOCKED" } ] } },
    { "op": "addField", "field": {
        "name": "acmeRegistryCheckedAt", "type": "datetime", "label": "acme_registry.LBL_CHECKED_AT" } }
  ]
}
```

- Поле станет настоящей колонкой в таблице контактов — то есть в таблице модуля-владельца `crm_contacts`. DDL выполнит Schema Migrator доменного сервиса в окне изменения схемы ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md)): на это время запись в контакты приостановится, чтение продолжит работать.
- Изменение лежит в слое пакета. Обновление модуля `crm_contacts` его не затрёт.
- Тип поля потом можно только расширять; удалить поле — мягко (`deprecated`, колонка удаляется отдельной очисткой). См. [«Удаление пакета»](#10-сборка-включение-и-удаление).
- Права на новые поля и действие задайте явно (см. ниже), иначе их увидит только тот, кому это разрешено по умолчанию.

```jsonc
// metadata/permissions.json — формат access-policy.md (сокращённо)
{
  "id": "acme_registry.checker",               // своя роль пакета; администратор назначает её пользователям
  "label": "acme_registry.LBL_ROLE_CHECKER",
  "version": "1.0.0",
  "layer": { "source": "package", "sourceId": "acme_registry", "since": "1.0.0" },
  "permissions": [
    { "id": "acmeRegistryCheck", "entity": "crm_contacts.contact",
      "action": "action:acme_registry.check", "effect": "allow", "scope": "all" }
  ],
  "fieldPermissions": [
    { "id": "acmeRegistryStatusView", "entity": "crm_contacts.contact",
      "field": "acmeRegistryStatus", "access": "view", "effect": "allow" },     // edit не даём: меняет только действие
    { "id": "acmeRegistryCheckedAtView", "entity": "crm_contacts.contact",
      "field": "acmeRegistryCheckedAt", "access": "view", "effect": "allow" }
  ]
}
```

Права по умолчанию — слой ([ADR-0024](../adr/0024-customization-packages.md)): если администратор поменяет их в Studio, обновление пакета эти изменения сохранит.

---

## 5. Патч слоя: поле и кнопка «Проверить в реестре»

Новые элементы добавляются **патчем слоя метаданных по стабильным `id`**, а не копией раскладки и не правкой стандартных компонентов ([ADR-0017](../adr/0017-layered-metadata-by-stable-id.md)). Операции патча — по [`layout-layers.md`](../contracts/layout-layers.md).

```jsonc
// metadata/layout-patches/crm_contacts.contact-detail.json — формат layout-layers.md
{
  "id": "acme_registry.contactDetail",
  "layoutId": "crm_contacts/contact-detail",
  "layer": "extensionPackage",
  "source": { "module": "acme_registry", "version": "1.0.0" },
  "basedOn": { "module": "crm_contacts", "version": "1.2.0" },
  "operations": [
    {
      "id": "addCheckButton",
      "op": "insertAfter",
      "elementId": "save",                       // стабильный публичный id стандартной кнопки
      "element": {
        "id": "acme_registry.check",
        "label": "acme_registry.LBL_CHECK",
        "intents": [
          { "intentArea": null, "intentType": "action",
            "request": { "url": "/api/v1/crm_contacts.contact/{{record.id}}/actions/acme_registry.check" } },
          { "intentArea": null, "intentType": "refresh" }
        ]
      },
      "fallback": { "parentId": "mainActions", "collection": "buttons" }   // если save исчезнет
    },
    {
      "id": "addStatusField",
      "op": "append",
      "parentId": "commonRow3",                  // id строки панели
      "element": { "id": "acme_registry.status", "type": "field", "field": "acmeRegistryStatus" }
    }
  ]
}
```

Кнопку увидят только роли с правом `action:acme_registry.check` (Meta удаляет её у остальных), и только на записях, где действие есть в `meta.allowedActions` ответа Record API ([ADR-0028](../adr/0028-layout-separate-from-record-data.md)).

Если кнопка нужна и в форме редактирования, такой же патч пишется для `crm_contacts/contact-edit` (`metadata/layout-patches/crm_contacts.contact-edit.json`).

Слои применяются в порядке: модуль → пакеты расширений → Studio инстанса → роль → пользователь. Администратор может переставить или скрыть вашу кнопку в Studio — это нормально.

Словарь:

```jsonc
// metadata/i18n/ru.json — API предварительный (v0)
{
  "acme_registry.LBL_CHECK": "Проверить в реестре",
  "acme_registry.LBL_STATUS": "Статус в реестре",
  "acme_registry.ERR_BLOCKED": "Контакт в реестре недобросовестных контрагентов. Конвертация запрещена.",
  "acme_registry.ERR_STALE": "Проверка в реестре устарела. Проверьте контакт ещё раз."
}
```

---

## 6. Action-эндпоинт проверки (PHP)

Сетевой вызов внешнего реестра делается **вне** хука: хук работает в транзакции, и долгий запрос держал бы её открытой. Поэтому проверка — отдельное действие, которое сохраняет результат в поле записи.

```text
POST /api/v1/crm_contacts.contact/{id}/actions/acme_registry.check
→ 200 { "status": "clean" | "needsReview" | "blocked", "checkedAt": "…", "reason": "…" }
```

Действие добавлено к чужой сущности в неймспейсе пакета (`acme_registry.check`), право на него — `action:acme_registry.check` ([ADR-0015](../adr/0015-layered-access-model.md)). Kernel проверяет его до вызова обработчика.

```php
<?php
// src/Action/RegistryCheck.php — API предварительный (v0)
namespace Acme\Registry\Action;

use Acme\Registry\Internal\RegistryClient;
use BearAP\Kernel\Action\ActionContext;
use BearAP\Kernel\Action\RecordAction;

final class RegistryCheck implements RecordAction
{
    public function __construct(private RegistryClient $registry) {}

    public function __invoke(ActionContext $ctx): array
    {
        $contact = $ctx->record();                                // право action:acme_registry.check уже проверено Kernel
        $result  = $this->registry->lookup($contact->get('phone'), $contact->get('lastName'));

        // Поля закрыты для edit пользователям, поэтому пишем явным asSystem():
        // хуки и валидация работают, а запись попадает в журнал аудита с пометкой пакета acme_registry (ADR-0036)
        $ctx->asSystem()->records('crm_contacts.contact')->update($contact->id(), [
            'acmeRegistryStatus'    => $result->status,          // clean | needsReview | blocked
            'acmeRegistryCheckedAt' => $ctx->clock()->now(),
        ]);

        return ['status' => $result->status, 'checkedAt' => $ctx->clock()->now(), 'reason' => $result->reason];
    }
}
```

`asSystem()` — единственный способ для кода пакета записать поле, закрытое пользователю ([ADR-0015](../adr/0015-layered-access-model.md)). Не используйте его, чтобы обойти права «на всякий случай»: каждая такая запись видна в аудите (`GET /api/v1/{entity}/{id}/audit`) с идентификатором пакета. Сигнатура — в [`events.md`](../contracts/events.md#1-hook).

---

## 7. Перехватчик перед `convert` (TypeScript)

Перехватчик регистрируется в Реестре расширений с селектором (раскладка, `id` элемента, `intentType`) и возвращает `continue`, `abort(problem)` или `replace(intents[])` ([ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md)). Сигнатура — [`extension-registry.d.ts`](../contracts/extension-registry.d.ts), порядок и семантика — [`extension-registry.md`](../contracts/extension-registry.md).

**Таймаут и сбои.** У перехватчика 3 с. Если `before`/`around` бросил исключение или не уложился, действие блокируется (fail-closed): пользователь видит «Действие временно недоступно», стандартный интент не выполняется. Сбой `after` не блокирует (fail-open). Это не настраивается ([ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md)). Поэтому медленный внешний реестр вызывается не из перехватчика, а из действия (раздел 6), а перехватчик читает уже сохранённый результат.

```ts
// frontend/src/interceptors/beforeConvert.ts — по extension-registry.d.ts (v0.2)
import { decision, type BeforeInterceptor } from '@bearap/sdk';

export const beforeConvert: BeforeInterceptor = {
  key: 'acme.acme_registry.beforeConvert',
  phase: 'before',
  selector: { layoutId: 'crm_contacts/contact-detail', elementId: 'convert' },

  async handle(ctx) {
    const status = ctx.record?.values['acmeRegistryStatus'];

    // 1. Проверка не прошла — ошибка, стандартный интент не выполняется
    if (status === 'blocked') {
      return decision.abort({
        type: 'https://bearap.dev/problems/acme_registry/contact-blocked',
        title: 'acme_registry.ERR_BLOCKED',
      });
    }

    // 2. Условие X — свой попап вместо стандартного
    if (status === 'needsReview') {
      return decision.replace([{
        intentArea: 'modal',
        intentType: 'acme.acme_registry.convertReview',   // тип интента из нашего remote
        size: 'medium',
        request: { entity: 'crm_contacts.contact', id: ctx.record!.id },
      }]);
    }

    // 3. Иначе — стандартный попап конвертации
    return decision.continue();
  },
};
```

```tsx
// frontend/src/intents/ConvertReviewModal.tsx — API предварительный (v0)
import { useState } from 'react';
import type { IntentViewProps } from '@bearap/sdk';
import { Modal, Button, TextArea } from '@bearap/ui';

export default function ConvertReviewModal({ intent, close, sdk }: IntentViewProps) {
  const [comment, setComment] = useState('');
  const id = intent.request!.id as string;

  const confirm = async () => {
    close();
    // Открываем стандартный попап конвертации с подтверждением.
    // Источник — наша модалка, а не кнопка convert, поэтому наш перехватчик не сработает повторно;
    // хук на сервере проверит, что подтверждение передано.
    await sdk.dispatch([{
      intentArea: 'modal', intentType: 'edit', size: 'medium',
      request: { url: '/meta/v1/layouts/crm_contacts/contact-convert', entity: 'crm_contacts.contact', id,
                 requestParams: { acmeRegistryConfirmation: comment } },
    }]);
  };

  return (
    <Modal title={sdk.i18n.t('acme_registry.LBL_REVIEW_TITLE')} onClose={close}>
      <TextArea value={comment} onChange={setComment} />
      <Button onClick={confirm} disabled={!comment}>{sdk.i18n.t('acme_registry.LBL_CONFIRM_CONVERT')}</Button>
    </Modal>
  );
}
```

```ts
// frontend/src/register.ts — по extension-registry.d.ts (v0.2)
import { defineRegister } from '@bearap/sdk';
import { beforeConvert } from './interceptors/beforeConvert';

export default defineRegister((registry) => {
  registry.registerInterceptor(beforeConvert);
  registry.registerIntentType('acme.acme_registry.convertReview', {
    component: () => import('./intents/ConvertReviewModal'),
    areas: ['modal'],
  });
});
```

Перехватчик опирается только на публичное: `id` раскладки `crm_contacts/contact-detail`, `id` кнопки `convert`, SDK и дизайн-систему. Он не импортирует компоненты Shell и не ищет кнопку в DOM.

---

## 8. Бэкенд-хук: та же проверка на сервере (PHP)

Без хука конвертацию можно выполнить в обход UI: `POST /api/v1/crm_contacts.contact/{id}/actions/convert` из скрипта, WPS или сервиса-расширения. Хук срабатывает внутри транзакции действия и отменяет его.

```php
<?php
// src/Hook/GuardConvert.php — API предварительный (v0)
namespace Acme\Registry\Hook;

use BearAP\Kernel\Hook\ActionHook;
use BearAP\Kernel\Hook\ActionHookContext;

final class GuardConvert implements ActionHook
{
    private const MAX_AGE = 'PT24H';   // проверка действительна сутки

    public function __invoke(ActionHookContext $ctx): void
    {
        $contact   = $ctx->record();
        $status    = $contact->get('acmeRegistryStatus');
        $checkedAt = $contact->get('acmeRegistryCheckedAt');

        if ($status === 'blocked') {
            $ctx->reject('acme_registry.ERR_BLOCKED');                 // 422, RFC 9457
        }
        if ($checkedAt === null || $ctx->clock()->isOlderThan($checkedAt, self::MAX_AGE)) {
            $ctx->reject('acme_registry.ERR_STALE');
        }
        if ($status === 'needsReview' && !$ctx->input()->has('acmeRegistryConfirmation')) {
            $ctx->reject('acme_registry.ERR_CONFIRMATION_REQUIRED');
        }
        // сетевых вызовов здесь нет: хук работает в транзакции
    }
}
```

Хук выполняется для любого вызывающего: пользователя в Shell, служебного пользователя WPS Bridge, интеграции. Ошибка возвращается клиенту в формате RFC 9457, Shell показывает её по `messageKey`.

---

## 9. Тесты пакета

| Что | Как (v0) |
|---|---|
| Хук отклоняет `convert` для `blocked`, устаревшей проверки и `needsReview` без подтверждения | Интеграционный тест: Kernel + `crm_contacts` + пакет на PostgreSQL, вызов `POST …/actions/convert` |
| Действие пишет закрытые поля только через `asSystem()`, в аудите есть пометка пакета | Интеграционный тест: `GET /api/v1/crm_contacts.contact/{id}/audit` |
| Перехватчик возвращает `abort`, `replace`, `continue` и укладывается в 3 с | Vitest с фейковым `ctx` из SDK |
| Патчи применяются к текущей версии раскладок `crm_contacts` без осиротевших операций | Контрактный тест: `bear layouts:check --strict` (сборка слоёв модуль + пакет, все `elementId`/`parentId` найдены) |
| Миграция валидна | Валидация по JSON Schema [`entity-definition.md`](../contracts/entity-definition.md) |
| Совместимость с новыми версиями платформы и `crm_contacts` | Матрица CI: нижняя граница диапазона и последняя версия |

---

## 10. Сборка, включение и удаление

Как у модуля ([«Как написать модуль», раздел 12](module-development.md#12-включение-в-доменный-сервис-и-сборка-образа)): composer- и npm-пакет добавляются в сборку доменного сервиса CRM, образ пересобирается, Schema Migrator применяет миграцию в окне изменения схемы, воркеры перезапускаются по очереди. При старте сервис регистрирует модули и пакеты в Meta ([ADR-0035](../adr/0035-naming-and-routing.md)), Gateway раздаёт статику remote ([ADR-0037](../adr/0037-gateway-static-sse-observability.md)). Горячей подгрузки нет.

**Удаление пакета.** Пакет убирается из образа пересборкой. Код, хук, перехватчик и патчи раскладок перестают действовать сразу. Колонки `acmeRegistryStatus` и `acmeRegistryCheckedAt` остаются в таблице контактов вместе с данными до явной очистки (purge) администратором ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md)): повторная установка пакета найдёт их на месте.

---

## 11. Как не потерять совместимость при обновлении ядра

Обещание платформы: обновление ядра и стандартных модулей не ломает пакеты, которые пользуются **только публичным контрактом** ([ADR-0026](../adr/0026-public-contract-versioning.md)).

**Пользуйтесь только публичным:**

- стабильными `id` элементов раскладок и меню (`convert`, `save`, `mainActions`) — они часть контракта модуля ([ADR-0017](../adr/0017-layered-metadata-by-stable-id.md));
- селекторами перехватчиков (раскладка, `id` элемента, `intentType`) и стандартными `intentType`;
- объявленными хуками, точками расширения и их сигнатурами;
- Record API, action-эндпоинтами, схемами интеграционных событий и представлениями `<module>_api` ([ADR-0033](../adr/0033-module-api-views-and-shared-connection.md));
- `@bearap/sdk` и `@bearap/ui`, а не внутренними модулями Shell.

**Не делайте:**

- не копируйте раскладку целиком — только патч по `id`;
- не ищите элементы по DOM, CSS-классам, порядку или тексту;
- не переопределяйте стандартный CRUD и не читайте чужие таблицы — схема и роль БД модуля это физически запрещают ([ADR-0003](../adr/0003-postgresql-schema-per-module.md)); читать данные модуля можно через его представления `<module>_api`, писать — через его API или Record API;
- не полагайтесь на внутренние доменные события: публичны только интеграционные;
- не храните защиту данных только во фронтовом перехватчике.

**Объявляйте диапазоны:**

- `platform` — диапазон версий платформы, с которыми пакет проверен (`^1.0`). При выходе мажора проверьте пакет и расширьте диапазон новым релизом;
- `requires` — диапазоны модулей, на чьи `id` и действия вы опираетесь (`crm_contacts`, `^1.2.0`).

Несовместимость обнаруживается при старте сервиса, а не в рантайме у пользователя (fail fast, [ADR-0025](../adr/0025-module-manifest-fail-fast.md)). Чтобы она не доехала до прода, запускайте те же проверки в CI сборки образа (`bear modules:check`, `bear layouts:check`).

**Осиротевшие патчи.** Операция патча осиротела, если её `elementId`/`parentId` (`save`, `convert`, `commonRow3`) пропал из нижележащего слоя: элемент удалили или переименовали.

- Удалять или переименовывать `id` модуль может только в мажорной версии, после периода `deprecated`. Следите за предупреждениями о deprecated в логе старта и в CI.
- Осиротевшая операция пропускается с предупреждением и попадает в отчёт Studio; `fallback` у `insertAfter` сохраняет кнопку в другом месте ([`layout-layers.md`](../contracts/layout-layers.md#осиротевшие-операции)).
- Перехватчик с селектором на пропавший `id` просто перестаёт срабатывать. Поэтому серверная часть проверки обязана быть в хуке, а контрактный тест пакета должен проверять, что селекторы находят свои элементы.
- Ваши собственные `id` (`acme_registry.check`, `acmeRegistryStatus`) тоже становятся публичными: на них могут опираться Studio инстанса и другие пакеты. Меняйте их по тем же правилам semver.
