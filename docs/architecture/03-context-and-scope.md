# 3. Контекст и границы

Диаграмма: [`../diagrams/c4-l1-context.puml`](../diagrams/c4-l1-context.puml) (C4, уровень 1).

## 3.1 Бизнес-контекст

```
 Конечный пользователь ──HTTPS──┐
                                │
 Администратор инстанса ─HTTPS──┼──►  BearAP (инстанс)  ◄──HTTP/JSON, события──  Сервисы-расширения / интеграции
   (Studio)                     │        │   │   │
 Разработчик модуля ─образ/пакет┘        │   │   └──S3 API──► S3 / MinIO
                                         │   └──OIDC/LDAP/SAML──► Внешние IdP
                                         └──WPS Bridge (стрим, REST)──► WPS
```

| Участник / система | Тип | Что получает от BearAP | Что передаёт в BearAP |
|---|---|---|---|
| Конечный пользователь | Человек | Интерфейс Shell: меню, списки, формы, просмотр записей | Действия с записями (интенты), файлы |
| Администратор инстанса | Человек | Studio: раскладки, поля, сущности, связи, правила, роли и политики; экспорт пакета кастомизации | Изменения метаданных, пакеты кастомизации с другого инстанса ([ADR-0024](../adr/0024-customization-packages.md)) |
| Разработчик модуля / решения | Человек | SDK, публичные контракты, OpenAPI, JSON Schema метаданных | Модули и пакеты расширений, собранные в образ доменного сервиса ([ADR-0006](../adr/0006-two-extension-channels.md), [ADR-0011](../adr/0011-module-as-unit-of-delivery.md)) |
| WPS (Workflow-Processing-Service) | Внешняя система | Интеграционные события `RecordCreated`/`RecordUpdated`/`RecordDeleted` в формате стрима WPS | Запросы на чтение и изменение записей через REST в стиле JSON:API ([ADR-0021](../adr/0021-wps-via-bridge-standalone-ui.md)) |
| Внешние IdP (OIDC, LDAP, SAML) | Внешняя система | Запросы аутентификации | Подтверждение личности пользователя; подключаются плагинами Identity & Access ([ADR-0019](../adr/0019-own-identity-provider.md)) |
| S3-совместимое хранилище (S3 / MinIO) | Внешняя система | Бинарные данные файлов (через presigned URL) | Файлы по presigned URL ([ADR-0030](../adr/0030-files-via-file-storage.md)) |
| Сервисы-расширения и интеграции | Внешние процессы | Интеграционные события, Record API | Вызовы Record API и эндпоинтов-действий, собственные интеграционные события ([ADR-0006](../adr/0006-two-extension-channels.md), [ADR-0029](../adr/0029-generated-uniform-record-api.md)) |

## 3.2 Технический контекст

| Канал | Протокол / формат | Граница | Контракт |
|---|---|---|---|
| Браузер ↔ Gateway | HTTPS, JSON; статика Shell и MF-remotes; SSE Gateway → Shell ([ADR-0037](../adr/0037-gateway-static-sse-observability.md)) | Единственная входная точка снаружи | [`../contracts/record-api.md`](../contracts/record-api.md), [`../contracts/routing.md`](../contracts/routing.md) |
| Интеграции → Gateway | HTTPS, JSON, access JWT служебного пользователя (OAuth2 client credentials, [ADR-0006](../adr/0006-two-extension-channels.md)) | Тот же Record API, те же права; синхронных webhook из платформы наружу в MVP нет | [`../contracts/record-api.md`](../contracts/record-api.md) |
| Внешняя шина / интеграции ↔ EventBus | Redis Streams (MVP) → NATS JetStream; consumer group по документированному протоколу, SDK для PHP и TS ([ADR-0006](../adr/0006-two-extension-channels.md)) | Только интеграционные события с `schemaVersion`; `sensitive` поля не в `payload` ([ADR-0036](../adr/0036-audit-and-sensitive-fields.md)) | [`../contracts/events.md`](../contracts/events.md) |
| WPS ↔ WPS Bridge | Стрим WPS (события), REST в стиле JSON:API | Bridge — сервис-расширение, ходит в BearAP через Gateway от служебного пользователя | [ADR-0021](../adr/0021-wps-via-bridge-standalone-ui.md) |
| Identity & Access → внешний IdP | OIDC / LDAP / SAML | Плагины Identity & Access | [ADR-0019](../adr/0019-own-identity-provider.md) |
| Браузер / File Storage → S3 | S3 API, presigned URL | Бинарные данные минуют сервисы | [ADR-0030](../adr/0030-files-via-file-storage.md) |
| Сервисы → бэкенд наблюдаемости | OTLP (трейсы, логи), Prometheus-формат (метрики) | Бэкенд выбирает оператор; эталон — OpenTelemetry Collector + Grafana Tempo/Loki/Prometheus-Mimir | [ADR-0037](../adr/0037-gateway-static-sse-observability.md) |

## 3.3 Границы системы

Внутри BearAP: Gateway, платформенные сервисы, доменные сервисы с модулями и пакетами расширений, Shell, Kernel, шина событий (как порт), хранилища состояния (PostgreSQL, Redis).

Вне BearAP:
- исполнение бизнес-процессов (WPS) и его UI — отдельное приложение ([ADR-0021](../adr/0021-wps-via-bridge-standalone-ui.md));
- хранение бинарных данных (S3/MinIO);
- бэкенд наблюдаемости (эталонный стек рекомендован, не обязателен — [ADR-0037](../adr/0037-gateway-static-sse-observability.md));
- внешние каталоги пользователей (IdP);
- WPS Bridge и другие сервисы-расширения — отдельные процессы, но распространяются как часть экосистемы BearAP;
- поиск, уведомления, отчёты — вне объёма MVP.
