---
status: accepted
---
# Фронтенд: React + TypeScript + Module Federation 2.0

Shell и расширения пишутся на React + TypeScript и собираются через Module Federation 2.0 (`@module-federation/enhanced`, Rspack). Общие singleton-зависимости: react, дизайн-система, SDK платформы. MF 2.0 выбран за манифесты remotes, типы для удалённых модулей и рантайм-плагины. Это нужно, чтобы загружать расширения по метаданным с сервера, а не по конфигурации на этапе сборки.
