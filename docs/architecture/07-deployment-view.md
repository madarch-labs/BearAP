# 7. Развёртывание

Принцип: каждый инстанс BearAP — отдельная инсталляция одного владельца ([ADR-0007](../adr/0007-single-instance-acl-based-segregation.md)). Сервисы не хранят состояние в процессе; состояние только в PostgreSQL, шине, Redis и S3/MinIO. Целевая ёмкость инстанса MVP: до 1000 одновременных пользователей, до 10 млн записей в сущности ([раздел 10](10-quality-requirements.md)).

## 7.1 Продакшен: Kubernetes

```
                    Ingress (TLS)
                         │
                  ┌──────▼──────┐  Deployment, ≥2 реплики, HPA, PDB
                  │   Gateway   │  статика Shell и MF-remotes, SSE → Shell
                  └──┬───┬───┬──┘
        ┌────────────┘   │   └──────────────┬───────────────┐
 ┌──────▼─────┐  ┌───────▼──────┐  ┌────────▼─────┐  ┌──────▼──────┐
 │ Identity & │  │ Meta(Studio) │  │ File Storage │  │ CRM (домен) │   каждый: Deployment,
 │   Access   │  └──────────────┘  └──────────────┘  └─────────────┘   ≥2 реплики, HPA, PDB
 └────────────┘
        │  WPS Bridge (Deployment, ≥2 реплики)
        ▼
 Состояние: PostgreSQL HA (Patroni) · Redis (кеш, Streams в MVP) / NATS JetStream · S3 / MinIO
 Наблюдаемость (эталон): OpenTelemetry Collector → Grafana Tempo / Loki / Prometheus-Mimir
```

| Элемент | Размещение | Масштабирование | Отказоустойчивость |
|---|---|---|---|
| Gateway | Deployment; раздаёт статику Shell и remotes, держит SSE-каналы к Shell ([ADR-0037](../adr/0037-gateway-static-sse-observability.md)); маршрутизирует Record API по реестру модулей из Meta ([ADR-0035](../adr/0035-naming-and-routing.md)) | HPA по CPU / RPS | ≥2 реплики, PDB, без sticky-сессий; список отозванных сессий — общий для реплик ([ADR-0034](../adr/0034-access-data-delivery.md)) |
| Identity & Access, Meta, File Storage | Deployment на сервис | HPA | ≥2 реплики, PDB; ключи JWKS публикуются, токен проверяется локально ([ADR-0019](../adr/0019-own-identity-provider.md)) |
| Доменные сервисы (CRM) | Deployment на сервис; образ содержит модули, пакеты расширений и статику их remotes ([ADR-0006](../adr/0006-two-extension-channels.md), [ADR-0025](../adr/0025-module-manifest-fail-fast.md)) | HPA независимо для каждого доменного сервиса ([ADR-0002](../adr/0002-domain-services-as-module-groups.md)) | ≥2 реплики, PDB |
| Релей outbox, консьюмеры событий | Внутри процессов сервисов | Вместе с сервисом; консьюмер-группы делят поток | Идемпотентные консьюмеры, повторная доставка ([ADR-0004](../adr/0004-event-bus-port-with-outbox.md)) |
| WPS Bridge | Deployment | HPA | ≥2 реплики, идемпотентный приём событий |
| PostgreSQL | Кластер HA (Patroni) | Вертикально; схема и роль на модуль позволяют вынести модуль в другую базу ([ADR-0003](../adr/0003-postgresql-schema-per-module.md)) | Синхронная/асинхронная реплика, автоматический failover, WAL-архив и бэкапы под RPO ≤ 15 мин |
| Redis | Кеш, Redis Streams (MVP) | — | Персистентность Streams обязательна, пока шина на Redis (см. [раздел 11](11-risks-and-technical-debt.md)) |
| NATS JetStream | Целевая шина (после MVP) | Кластер | Кластерный, с ретеншном и повторным чтением ([ADR-0004](../adr/0004-event-bus-port-with-outbox.md)) |
| S3 / MinIO | Объектное хранилище файлов | — | Средствами хранилища ([ADR-0030](../adr/0030-files-via-file-storage.md)) |
| Наблюдаемость | Эталонный стек в Helm: OpenTelemetry Collector + Grafana (Tempo, Loki, Prometheus/Mimir). Рекомендован, не обязателен: сервисы пишут только в OTLP и Prometheus-формат, их можно направить в любой совместимый бэкенд ([ADR-0037](../adr/0037-gateway-static-sse-observability.md)) | Средствами стека | Не на пути запросов: отказ стека наблюдаемости не влияет на обслуживание |

Правила:
- **Без sticky-сессий.** Любая реплика обслуживает любой запрос; состояние запроса — только в Request Context корутины. Состояние окна изменения схемы хранится в PostgreSQL и видно всем репликам ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md)).
- **Регистрация модулей.** Доменный сервис при старте регистрирует свои модули в Meta; по этому реестру Gateway маршрутизирует `/api/v1/{entity}` ([ADR-0035](../adr/0035-naming-and-routing.md)).
- **Пробы.** `/health/live` — процесс жив; `/health/ready` — модули загружены, манифесты совместимы, миграции применены, пулы PostgreSQL/Redis доступны. Несовместимый модуль — под не становится ready, сервис не стартует (fail fast, [ADR-0025](../adr/0025-module-manifest-fail-fast.md)).
- **Изменение кода — только новым образом.** Горячей подгрузки нет; пакет включается rolling-обновлением Deployment ([ADR-0006](../adr/0006-two-extension-channels.md)). Изменения из Studio образа не требуют ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md)).
- **Graceful shutdown.** При rolling-обновлении воркер Swoole завершает текущие запросы до остановки; PDB гарантирует, что не меньше одной реплики в работе.

## 7.2 Миграции через координатор

Схема БД меняется из двух источников: миграции модулей при обновлении образа и изменения из Studio / пакеты кастомизации на живом инстансе. В обоих случаях DDL применяет **один координатор — Schema Migrator в Kernel доменного сервиса — под PostgreSQL advisory lock**, а не каждая реплика ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md)). Изменения на живом инстансе запускает Meta командой Schema Migrator сервиса-владельца; результат Meta возвращает в Studio (сценарий — [раздел 6.4](06-runtime-view.md#64-добавление-поля-из-studio)).

1. Новая реплика при старте проверяет манифесты (Module Loader) и версию схемы своих модулей.
2. Если нужны миграции, реплика пытается взять advisory lock сервиса. Взявшая становится координатором и применяет DDL транзакционно, через окно изменения схемы для затронутых сущностей.
3. Остальные реплики ждут завершения и до этого не отвечают ready.
4. После применения публикуется `SchemaChanged`; кеши описаний сущностей сбрасываются ([ADR-0010](../adr/0010-entity-definition-separate-from-layout.md)).
5. Слой кастомизации инстанса хранится отдельно, поэтому миграция стандартного модуля его не затирает ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md), [ADR-0017](../adr/0017-layered-metadata-by-stable-id.md)). Права по умолчанию из модуля — тоже слой: изменения администратора при обновлении модуля сохраняются ([ADR-0024](../adr/0024-customization-packages.md)). Конфликт имён исключён префиксами: поля Studio — `x…`, поля пакета — `fieldPrefix` ([ADR-0035](../adr/0035-naming-and-routing.md)).
6. Колонки удалённых полей и пакетов не удаляются миграцией — только отдельной очисткой (purge) после срока хранения ([ADR-0016](../adr/0016-studio-fields-as-real-columns.md)).

## 7.3 Раздача фронтенда

- Shell — статический бандл (MF 2.0 host), раздаётся **Gateway** ([ADR-0037](../adr/0037-gateway-static-sse-observability.md)).
- Статика MF-remotes модулей и пакетов лежит в образе соответствующего доменного сервиса и раздаётся **через Gateway** ([ADR-0037](../adr/0037-gateway-static-sse-observability.md)). Список включённых remotes Shell получает от Meta ([ADR-0025](../adr/0025-module-manifest-fail-fast.md)). Метаданные ссылаются на ключи в Реестре расширений, а не на бандлы ([ADR-0001](../adr/0001-server-driven-ui-with-mf-extension-registry.md)).
- Версия remote меняется вместе с образом доменного сервиса; при rolling-обновлении сосуществуют две версии remote — их совместимость обеспечивает semver контрактов ([ADR-0026](../adr/0026-public-contract-versioning.md)).
- Gateway держит SSE-канал в Shell (события «раскладка изменилась», «операция завершена», «доступ изменён»). WebSocket не используется: поток односторонний ([ADR-0037](../adr/0037-gateway-static-sse-observability.md)). При Ingress перед Gateway нужно учитывать долгоживущие HTTP-соединения SSE (таймауты прокси).

## 7.4 Локальная разработка: Docker Compose

| Сервис Compose | Назначение |
|---|---|
| `gateway`, `identity-access`, `meta`, `file-storage`, `crm` | По одному контейнеру на сервис, исходники монтируются; перезапуск контейнера вместо горячей подгрузки |
| `shell` | Dev-сервер Rspack для Shell и локальных remotes |
| `postgres` | Один экземпляр PostgreSQL, схемы на модуль |
| `redis` | Кеш и Redis Streams |
| `minio` | S3-совместимое хранилище |
| `wps`, `wps-bridge` (опционально) | Для разработки интеграции с бизнес-процессами |
| Наблюдаемость (опционально) | Эталонный стек: OpenTelemetry Collector + Grafana, Tempo, Loki, Prometheus/Mimir ([ADR-0037](../adr/0037-gateway-static-sse-observability.md)) |

Compose использует те же образы и тот же порядок старта (координатор миграций, пробы `/health/ready`), что и Kubernetes, но с одной репликой и без HA.

## 7.5 Резервное копирование и восстановление

| Цель | Средство |
|---|---|
| RPO ≤ 15 мин | Непрерывная архивация WAL PostgreSQL + регулярные базовые бэкапы; версионирование/репликация бакета S3/MinIO |
| RTO ≤ 1 ч | Восстановление PostgreSQL на точку во времени, повторное развёртывание сервисов из образов; пересборка кешей Redis с нуля |
| Шина | Неотправленные события остаются в outbox в PostgreSQL и восстанавливаются вместе с БД ([ADR-0004](../adr/0004-event-bus-port-with-outbox.md)) |

Кеши (Redis) не являются источником истины и восстанавливаются из PostgreSQL. Redis Streams в MVP — исключение, см. [раздел 11](11-risks-and-technical-debt.md).
