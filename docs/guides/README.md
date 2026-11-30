# Руководства разработчика BearAP

Руководства описывают, как расширять **BearAP (Bear Automation Platform)**: писать модули, пакеты расширений, сервисы-расширения и настраивать инстанс в Studio.

> **Статус: скелеты.** Кода платформы ещё нет. Все примеры кода, пути, имена классов, функций и CLI-команд — **API предварительный (v0)**: они показывают форму решения, а не окончательные сигнатуры. Нормативный источник — контракты в [`docs/contracts/`](../contracts/) и решения в [`docs/adr/`](../adr/). Термины — по [`GLOSSARY.md`](../../GLOSSARY.md).

## С чего начать

Сначала определите, какой канал расширения вам нужен. Таблица выбора — в разделе [«Модуль, пакет расширения, Studio или сервис-расширение»](module-development.md#1-что-выбрать-модуль-пакет-расширения-studio-или-сервис-расширение).

| Руководство | Для кого | О чём |
|---|---|---|
| [Как написать модуль](module-development.md) | Разработчик предметной функциональности | Новый модуль со своими сущностями: структура пакета, манифест, сущности и миграции, раскладки, права, хуки и события, action-эндпоинты, публичный API и представления `<module>_api`, фронтенд-remote, тесты, сборка образа, версионирование |
| [Как написать пакет расширения](extension-package.md) | Интегратор, разработчик доработок под заказчика | Изменение поведения чужого модуля без форка: патч слоя раскладки, перехватчик интента, хук, новое поле, действие и `asSystem()`, удаление пакета. Сквозной пример на `crm_contacts/contact-detail` |
| [Как написать сервис-расширение](extension-service.md) | Разработчик интеграций на любом языке | Внешний процесс: чтение интеграционных событий своей consumer group, OAuth2 client credentials, Record API от служебного пользователя. Синхронных webhook из платформы в MVP нет. Пример — WPS Bridge |
| [Кастомизация в Studio](studio-customization.md) | Администратор инстанса | Раскладки, поля, сущности, связи, правила и политики без кода; окно изменения схемы; черновик и публикация; перенос dev → prod пакетом кастомизации (`bear customization:apply`) |

## Связанные документы

- Глоссарий: [`GLOSSARY.md`](../../GLOSSARY.md).
- Решения: [`docs/adr/`](../adr/). Ключевые для расширяемости: [ADR-0006](../adr/0006-two-extension-channels.md), [ADR-0011](../adr/0011-module-as-unit-of-delivery.md), [ADR-0017](../adr/0017-layered-metadata-by-stable-id.md), [ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md), [ADR-0024](../adr/0024-customization-packages.md), [ADR-0025](../adr/0025-module-manifest-fail-fast.md), [ADR-0026](../adr/0026-public-contract-versioning.md), [ADR-0033](../adr/0033-module-api-views-and-shared-connection.md), [ADR-0035](../adr/0035-naming-and-routing.md).
- Контракты ([`docs/contracts/`](../contracts/)):

| Контракт | Что описывает |
|---|---|
| [`common.md`](../contracts/common.md) | Общие соглашения: идентификаторы, camelCase, ошибки RFC 9457, версии |
| [`intent.md`](../contracts/intent.md) | Интент, области и типы интентов (в т. ч. `delete`, `action`, `refresh`, `close`), перехватчики |
| [`routing.md`](../contracts/routing.md) | Отображение интентов в URL Shell |
| [`menu.md`](../contracts/menu.md) | Раскладка главного меню |
| [`edit-layout.md`](../contracts/edit-layout.md) | Раскладка формы редактирования |
| [`detail-layout.md`](../contracts/detail-layout.md) | Раскладка просмотра записи |
| [`list-layout.md`](../contracts/list-layout.md) | Раскладка списка |
| [`module-manifest.md`](../contracts/module-manifest.md) | `module.json` |
| [`entity-definition.md`](../contracts/entity-definition.md) | Описание сущности и миграции описаний |
| [`layout-layers.md`](../contracts/layout-layers.md) | Слои кастомизации и операции патча |
| [`expression.md`](../contracts/expression.md) | Единое JSON-дерево выражений |
| [`access-policy.md`](../contracts/access-policy.md) | Роли, права на поля, политики |
| [`events.md`](../contracts/events.md) | Хуки, доменные и интеграционные события, конверт события |
| [`record-api.md`](../contracts/record-api.md) | Генерируемый REST API записей и action-эндпоинты |
| [`extension-registry.md`](../contracts/extension-registry.md) | Реестр расширений Shell: типы интентов, поля, виджеты, перехватчики |

## Соглашения во всех руководствах

- Ключи JSON — в camelCase. `id` элементов стабильны и входят в публичный контракт модуля ([ADR-0017](../adr/0017-layered-metadata-by-stable-id.md)).
- Имена: `id` модуля глобально уникален, сторонние — с префиксом поставщика (`acme_registry`); сущность — `<module>.<entity>`; поля Studio начинаются с `x`, поля пакета — с его `fieldPrefix` ([ADR-0035](../adr/0035-naming-and-routing.md)).
- CLI платформы — `bear` (`bear modules:check`, `bear layouts:check`, `bear customization:apply`).
- В метаданных хранятся ключи перевода, а не тексты ([ADR-0031](../adr/0031-translation-keys-in-metadata.md)).
- Всё, что защищает данные, проверяется на бэкенде хуком или политикой. Фронтовые проверки нужны только для UX ([ADR-0022](../adr/0022-intent-dispatcher-with-interceptors.md)).
- Пакеты подключаются при сборке образа. Горячей подгрузки кода нет ([ADR-0006](../adr/0006-two-extension-channels.md)).
- Пометка **«API предварительный (v0)»** означает: форма соответствует принятым решениям, а имена и сигнатуры уточнит контракт.
