# 4. Стратегия решения

## 4.1 Ключевые идеи

1. **UI по метаданным с сервера.** Meta отдаёт интенты и раскладки (что показать), Shell рисует их компонентами из Реестра расширений (чем показать). Метаданные ссылаются только на ключи, не на бандлы ([ADR-0001](../adr/0001-server-driven-ui-with-mf-extension-registry.md)).
2. **Общий Kernel для всех сервисов.** Платформенные и доменные сервисы построены на одном Kernel поверх SwooleApp ([ADR-0008](../adr/0008-swooleapp-framework.md)). Модуль — единица поставки ([ADR-0011](../adr/0011-module-as-unit-of-delivery.md)).
3. **Доменные сервисы как группы модулей с жёсткими границами.** Внутри сервиса — синхронный API и общая транзакция; между сервисами — только HTTP/JSON и интеграционные события ([ADR-0002](../adr/0002-domain-services-as-module-groups.md), [ADR-0012](../adr/0012-module-interaction-within-domain-service.md)).
4. **Слои вместо копий.** Метаданные собираются патчами по стабильным `id` (модуль → пакеты → Studio инстанса → роль → пользователь) ([ADR-0017](../adr/0017-layered-metadata-by-stable-id.md)).
5. **Один язык условий везде.** Правила, политики, guard-условия, вычисляемые поля и условия WPS — одно JSON-дерево ([ADR-0023](../adr/0023-unified-expression-tree.md)).
6. **Права обеспечивает доменный сервис.** Политики компилируются в SQL-условия и проверки при записи; UI только прячет недоступное ([ADR-0015](../adr/0015-layered-access-model.md)).

## 4.2 Цель → подход → ADR

| Цель / требование | Подход | ADR |
|---|---|---|
| Расширение без переписывания (фронт) | Реестр расширений на MF 2.0: новые и переопределённые типы страниц, полей, виджетов по ключу | [0001](../adr/0001-server-driven-ui-with-mf-extension-registry.md), [0009](../adr/0009-react-ts-module-federation-2.md) |
| Расширение поведения фронта | Intent Dispatcher с перехватчиками `before`/`around`/`after`; guard-условия в метаданных | [0022](../adr/0022-intent-dispatcher-with-interceptors.md) |
| Расширение без переписывания (бэк) | Два канала: пакеты расширений внутри процесса (хуки, в т.ч. в транзакции) и сервисы-расширения снаружи (события, HTTP) | [0006](../adr/0006-two-extension-channels.md) |
| Обновления не теряют кастомизацию | Слои метаданных по стабильным `id`; кастомизации инстанса отдельным слоем | [0017](../adr/0017-layered-metadata-by-stable-id.md), [0016](../adr/0016-studio-fields-as-real-columns.md) |
| Обновление ядра не ломает пакеты | Semver публичных контрактов, deprecated до следующего мажора, схемы событий только расширяются | [0026](../adr/0026-public-contract-versioning.md) |
| Ранняя диагностика несовместимости | Манифест модуля `module.json`, проверка при старте, fail fast | [0025](../adr/0025-module-manifest-fail-fast.md) |
| Стандартные модули не привилегированы | Стандартные модули собираются тем же механизмом и теми же точками расширения | [0011](../adr/0011-module-as-unit-of-delivery.md) |
| Настройка без кода | Studio: раскладки, поля, сущности, связи, правила; без произвольного кода | [0005](../adr/0005-studio-scope-no-code-workflow-external.md) |
| Поля Studio пригодны для индексов и отчётов | Настоящие колонки и таблицы; DDL одним координатором под advisory lock; окно изменения схемы | [0016](../adr/0016-studio-fields-as-real-columns.md) |
| Схема и кодом, и из UI | Журнал изменений Studio → пакет кастомизации (миграции описаний + патчи раскладок) | [0024](../adr/0024-customization-packages.md) |
| Разделение описания и представления | Описание сущности и раскладки — независимые ресурсы Meta | [0010](../adr/0010-entity-definition-separate-from-layout.md) |
| Кешируемость интерфейса | Раскладка отдельно от данных записи, кеш по (раскладка, набор ролей, версия слоёв); ключи перевода вместо текстов | [0028](../adr/0028-layout-separate-from-record-data.md), [0031](../adr/0031-translation-keys-in-metadata.md) |
| Независимое масштабирование и релизы доменов | Доменные сервисы — отдельно развёртываемые единицы | [0002](../adr/0002-domain-services-as-module-groups.md) |
| Физическая изоляция данных модулей | Схема и роль PostgreSQL на модуль | [0003](../adr/0003-postgresql-schema-per-module.md) |
| Чтение соседних модулей сервиса без проекций | Read-only представления `<module>_api` в публичном контракте модуля; одно соединение на запрос, `SET LOCAL ROLE` при входе в API модуля | [0033](../adr/0033-module-api-views-and-shared-connection.md) |
| Единая точка входа без префикса сервиса в URL | Глобально уникальные `id` модулей, `id` сущности `<module>.<entity>`; реестр модулей в Meta, маршрутизация Gateway по нему | [0035](../adr/0035-naming-and-routing.md) |
| Связи между доменными сервисами без распределённых JOIN | ID + локальная проекция, обновляемая событиями | [0013](../adr/0013-cross-service-references-via-projections.md) |
| Надёжная доставка событий, смена брокера | Порт `EventBus`, transactional outbox, идемпотентные консьюмеры; Redis Streams → NATS JetStream | [0004](../adr/0004-event-bus-port-with-outbox.md) |
| Не утекает внутренняя модель | Три уровня событий: Hook / Domain Event / Integration Event | [0014](../adr/0014-three-level-event-model.md) |
| Трассировка и защита от циклов | `correlationId` и `causationId` во всех событиях и запросах | [0014](../adr/0014-three-level-event-model.md) |
| Расширения на любом языке | HTTP/JSON + OpenAPI; таймауты, ретраи, circuit breaker в SDK | [0018](../adr/0018-http-json-internal-protocol.md) |
| Единообразный API, тонкий WPS Bridge | Kernel генерирует CRUD для каждой сущности; нестандартное — эндпоинты-действия | [0029](../adr/0029-generated-uniform-record-api.md) |
| Контроль над SQL прав, работа в корутинах | Собственный Record Repository на `cycle/database` | [0020](../adr/0020-record-repository-on-cycle-database.md) |
| Безопасность доступа без мультитенантности | Многослойная модель прав: роли, права на поле, политики на запись, владение и команды; deny overrides | [0007](../adr/0007-single-instance-acl-based-segregation.md), [0015](../adr/0015-layered-access-model.md) |
| Self-hosted без тяжёлых компонентов | Собственный Identity & Access, JWT + JWKS; внешние IdP плагинами | [0019](../adr/0019-own-identity-provider.md) |
| Компактный токен и быстрый отзыв доступа | В JWT только `sub`, `azp`, роли, `accessVersion`; `CompiledPolicy` и атрибуты — по запросу с кешем и инвалидацией по событиям; список отозванных сессий в Gateway | [0034](../adr/0034-access-data-delivery.md) |
| Аудит атомарен с изменением; чувствительные данные не утекают | Таблица аудита в каждом доменном сервисе, стандартный хук в транзакции; `sensitive` поля не в `payload` событий | [0036](../adr/0036-audit-and-sensitive-fields.md) |
| Простая раздача фронта и обратная связь в UI | Gateway раздаёт статику Shell и remotes, SSE-канал Gateway → Shell | [0037](../adr/0037-gateway-static-sse-observability.md) |
| Бизнес-процессы без собственного движка | WPS через WPS Bridge; WPS UI — отдельное приложение | [0005](../adr/0005-studio-scope-no-code-workflow-external.md), [0021](../adr/0021-wps-via-bridge-standalone-ui.md) |
| Одинаковые условия в UI, БД и WPS | Единое JSON-дерево условий, трансляция в SQL / PHP / JS | [0023](../adr/0023-unified-expression-tree.md) |
| Файлы не нагружают сервисы и БД | File Storage + S3/MinIO, presigned URL, запись хранит `fileId` | [0030](../adr/0030-files-via-file-storage.md) |
| Контроль над фреймворком | SwooleApp + собственный Kernel; общие доработки — upstream | [0008](../adr/0008-swooleapp-framework.md) |
| Атомарные изменения ядра, SDK и модулей | Монорепозиторий платформы, отдельные репозитории решений | [0032](../adr/0032-platform-monorepo.md) |
| Широкое принятие | MIT, open core для решений | [0027](../adr/0027-mit-open-core.md) |

## 4.3 Технологические решения

| Область | Выбор | ADR |
|---|---|---|
| Бэкенд | PHP, Swoole, SwooleApp + Kernel | [0008](../adr/0008-swooleapp-framework.md) |
| Доступ к данным | `cycle/database`, Record Repository | [0020](../adr/0020-record-repository-on-cycle-database.md) |
| СУБД | PostgreSQL (HA через Patroni в проде) | [0003](../adr/0003-postgresql-schema-per-module.md) |
| Шина | Redis Streams (MVP) → NATS JetStream | [0004](../adr/0004-event-bus-port-with-outbox.md) |
| Фронтенд | React, TypeScript, MF 2.0, Rspack | [0009](../adr/0009-react-ts-module-federation-2.md) |
| Файлы | S3 / MinIO | [0030](../adr/0030-files-via-file-storage.md) |
| Наблюдаемость | OTLP и Prometheus-формат; эталонный стек — OpenTelemetry Collector + Grafana (Tempo, Loki, Prometheus/Mimir) | [0037](../adr/0037-gateway-static-sse-observability.md), [раздел 8.10](08-crosscutting-concepts.md#810-наблюдаемость) |
| Развёртывание | Kubernetes (прод), Docker Compose (локально) | [раздел 7](07-deployment-view.md) |
