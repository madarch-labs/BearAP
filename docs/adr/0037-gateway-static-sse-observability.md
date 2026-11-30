---
status: accepted
---
# Gateway раздаёт статику и держит SSE-канал; эталонный стек наблюдаемости

- Gateway раздаёт статику Shell и remotes.
- В MVP есть SSE-канал Gateway → Shell для событий «раскладка изменилась», «операция завершена», «доступ изменён». WebSocket не нужен: поток событий односторонний.
- Эталонный стек наблюдаемости для Docker Compose и Helm — OpenTelemetry Collector + Grafana (Tempo, Loki, Prometheus/Mimir). Он рекомендован, но не обязателен: Kernel пишет только в OTLP и Prometheus-формате.
