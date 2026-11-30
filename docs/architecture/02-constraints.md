# 2. Ограничения

## 2.1 Технические ограничения

| № | Ограничение | Обоснование / источник |
|---|---|---|
| TC1 | Бэкенд на PHP + Swoole, фреймворк SwooleApp; поверх него собственный Kernel | [ADR-0008](../adr/0008-swooleapp-framework.md). Hyperf и Laravel Octane отклонены |
| TC2 | Долгоживущие процессы Swoole: нет горячей подгрузки кода, пакеты попадают в образ при сборке, включаются rolling-перезапуском | [ADR-0006](../adr/0006-two-extension-channels.md) |
| TC3 | Изоляция состояния на корутину: в процессе нет состояния запроса вне Request Context; полная ORM с identity map для динамических сущностей не используется | [ADR-0020](../adr/0020-record-repository-on-cycle-database.md) |
| TC4 | СУБД — PostgreSQL; схема и роль БД на модуль; транзакционный DDL обязателен для Studio | [ADR-0003](../adr/0003-postgresql-schema-per-module.md), [ADR-0016](../adr/0016-studio-fields-as-real-columns.md) |
| TC5 | Доступ к БД — `cycle/database` (query builder, миграции); полная Cycle ORM разрешена модулям только для собственных статических таблиц | [ADR-0020](../adr/0020-record-repository-on-cycle-database.md) |
| TC6 | Фронтенд — React + TypeScript, Module Federation 2.0 (`@module-federation/enhanced`, Rspack); singleton: react, дизайн-система, SDK платформы | [ADR-0009](../adr/0009-react-ts-module-federation-2.md) |
| TC7 | Синхронный обмен — HTTP/JSON, контракты в OpenAPI; gRPC не используется | [ADR-0018](../adr/0018-http-json-internal-protocol.md) |
| TC8 | Шина событий только через порт `EventBus`; MVP — Redis Streams, цель — NATS JetStream; Kafka не используется в MVP | [ADR-0004](../adr/0004-event-bus-port-with-outbox.md) |
| TC9 | Файлы — в S3-совместимом хранилище (MinIO для self-hosted); бинарные данные не проходят через доменные сервисы и БД | [ADR-0030](../adr/0030-files-via-file-storage.md) |
| TC10 | Аутентификация — собственный Identity & Access (JWT + JWKS); внешний IdP не обязателен, OIDC/LDAP/SAML — плагины | [ADR-0019](../adr/0019-own-identity-provider.md) |
| TC11 | Язык выражений — JSON-дерево условий, совместимое с WPS; исполняется в SQL, PHP и JS | [ADR-0023](../adr/0023-unified-expression-tree.md) |
| TC12 | Контракты: ключи JSON в camelCase; enum-значения в camelCase с маленькой буквы (`list`, `edit`, `detail`, `dashboard`, `saveForm`, `cancel`, `outerPage`); шаблоны подстановки `{{response.id}}`; у каждого элемента метаданных стабильный `id` | Договорённость по стилю контрактов, [ADR-0017](../adr/0017-layered-metadata-by-stable-id.md) |
| TC13 | В метаданных — ключи перевода, а не тексты | [ADR-0031](../adr/0031-translation-keys-in-metadata.md) |
| TC14 | Прод — Kubernetes; локальная разработка — Docker Compose | Договорённость по инфраструктуре, [раздел 7](07-deployment-view.md) |

## 2.2 Организационные ограничения

| № | Ограничение | Обоснование / источник |
|---|---|---|
| OC1 | Лицензия MIT для ядра и стандартных модулей; решения и коммерческие модули — любая лицензия | [ADR-0027](../adr/0027-mit-open-core.md) |
| OC2 | Self-hosted: один инстанс на владельца, без встроенной мультитенантности; установка не должна требовать тяжёлых отдельных компонентов (например, Keycloak) | [ADR-0007](../adr/0007-single-instance-acl-based-segregation.md), [ADR-0019](../adr/0019-own-identity-provider.md) |
| OC3 | Никакого произвольного кода из UI: код поставляется только пакетами расширений, Studio — только декларативно | [ADR-0005](../adr/0005-studio-scope-no-code-workflow-external.md) |
| OC4 | Бизнес-процессы не реализуются в платформе — только во внешнем WPS; контракт WPS под платформу не меняется | [ADR-0005](../adr/0005-studio-scope-no-code-workflow-external.md), [ADR-0021](../adr/0021-wps-via-bridge-standalone-ui.md) |
| OC5 | Стандартные модули не имеют привилегий перед сторонними | [ADR-0011](../adr/0011-module-as-unit-of-delivery.md) |
| OC6 | Монорепозиторий платформы (`kernel/`, `services/`, `shell/`, `sdk/`, `modules/`, `docs/`); решения — отдельные репозитории | [ADR-0032](../adr/0032-platform-monorepo.md) |
| OC7 | Небольшая команда с влиянием на SwooleApp: общие для любого приложения доработки (DI, пулы, контекст корутины) делаются upstream в SwooleApp | [ADR-0008](../adr/0008-swooleapp-framework.md) |
| OC8 | Публичные контракты версионируются по semver; удаление — не раньше следующего мажора | [ADR-0026](../adr/0026-public-contract-versioning.md) |
| OC9 | Документация и термины — по [`GLOSSARY.md`](../../GLOSSARY.md); исторические названия (BearERP, BearCRM, EntityService, UIApp) не используются | Глоссарий |

## 2.3 Конвенции

- Архитектурные решения фиксируются в ADR ([`../adr/`](../adr/)); раздел 9 — их реестр.
- Границы доменных сервисов проверяются линтером архитектуры в CI ([ADR-0002](../adr/0002-domain-services-as-module-groups.md)).
- Ошибки HTTP API — RFC 9457 (Problem Details) ([ADR-0029](../adr/0029-generated-uniform-record-api.md)).
