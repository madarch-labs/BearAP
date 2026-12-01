#!/usr/bin/env bash
# Настройка GitHub-репозитория под процесс разработки агентами (ADR-0038,
# docs/process/branching-and-release.md).
#
# Запускает ВЛАДЕЛЕЦ под своим аккаунтом (нужны права администратора организации).
# Скрипт идемпотентен: повторный запуск обновляет метки и rulesets.
#
#   tools/github-setup.sh               # первичная настройка, без обязательных проверок CI
#   tools/github-setup.sh --with-ci     # после того как в CI появились задания check, integration, ...
#   DRY_RUN=1 tools/github-setup.sh     # только показать, что будет сделано
#
# Аккаунты bearap-architect и bearap-worker скрипт не создаёт: их заводят вручную.
# Если аккаунта ещё нет, соответствующий шаг пропускается с предупреждением.

set -euo pipefail

ORG="${ORG:-madarch-labs}"
REPO="${REPO:-BearAP}"
OWNER_LOGIN="${OWNER_LOGIN:-SidorkinAlex}"
ARCHITECT_LOGIN="${ARCHITECT_LOGIN:-bearap-architect}"
WORKER_LOGIN="${WORKER_LOGIN:-bearap-worker}"
ARCHITECTS_TEAM="${ARCHITECTS_TEAM:-bearap-architects}"
DRY_RUN="${DRY_RUN:-0}"

WITH_CI=0
for arg in "$@"; do
  case "$arg" in
    --with-ci) WITH_CI=1 ;;
    -h|--help) sed -n '2,15p' "$0"; exit 0 ;;
    *) echo "Неизвестный аргумент: $arg" >&2; exit 2 ;;
  esac
done

# Имена обязательных проверок = имена заданий (jobs) в workflow CI.
DEV_CHECKS=(check integration contracts tdd-evidence)
MAIN_CHECKS=(check integration contracts e2e load release-source)

R="repos/$ORG/$REPO"

log()  { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m!!\033[0m %s\n' "$*" >&2; }

# gh api с поддержкой DRY_RUN. Тело запроса (если есть) читается из stdin.
api() {
  if [[ "$DRY_RUN" == 1 ]]; then
    echo "DRY_RUN: gh api $*"
    if [[ ! -t 0 ]]; then sed 's/^/    /'; fi
    return 0
  fi
  gh api "$@"
}

user_exists() { gh api "users/$1" --silent 2>/dev/null; }

checks_json() {
  local first=1
  printf '['
  for c in "$@"; do
    [[ $first == 1 ]] || printf ','
    printf '{"context":"%s"}' "$c"
    first=0
  done
  printf ']'
}

# ---------------------------------------------------------------------------
log "Проверка авторизации"
gh auth status >/dev/null
gh api "$R" --silent

# ---------------------------------------------------------------------------
log "Настройки репозитория: squash и merge-коммиты, без rebase, автослияние, удаление веток"
api -X PATCH "$R" \
  -F allow_squash_merge=true \
  -F allow_merge_commit=true \
  -F allow_rebase_merge=false \
  -F allow_auto_merge=true \
  -F delete_branch_on_merge=true \
  -f squash_merge_commit_title=PR_TITLE \
  -f squash_merge_commit_message=PR_BODY >/dev/null

log "Workflow из PR внешних участников запускаются только после одобрения"
echo '{"approval_policy":"all_external_contributors"}' |
  api -X PUT "$R/actions/permissions/fork-pr-contributor-approval" --input - >/dev/null ||
  warn "Не удалось настроить одобрение workflow для внешних участников — проверьте вручную (Settings → Actions)."

# ---------------------------------------------------------------------------
log "Метки"
label() { # name color description
  if [[ "$DRY_RUN" == 1 ]]; then echo "DRY_RUN: label $1"; return; fi
  gh label create "$1" --repo "$ORG/$REPO" --color "$2" --description "$3" --force >/dev/null
}
label "status:triage"            "ededed" "Создана исполнителем, ждёт разбора архитектором"
label "status:ready"             "0e8a16" "Готова к работе"
label "status:in-progress"       "1d76db" "Захвачена исполнителем"
label "status:review"            "5319e7" "PR открыт, ждёт ревью архитектора"
label "status:changes-requested" "d93f0b" "Возвращена на доработку"
label "status:needs-decision"    "b60205" "Ждёт ответа владельца или архитектора"
label "status:blocked"           "000000" "Ждёт другую задачу (Blocked by #N)"
label "type:feature"   "a2eeef" "Новое поведение"
label "type:bug"       "d73a4a" "Исправление ошибки"
label "type:tech-debt" "fef2c0" "Технический долг"
label "type:docs"      "0075ca" "Документация"
label "type:epic"      "3e4b9e" "Эпик владельца"
label "priority:p0" "b60205" "Наивысший приоритет"
label "priority:p1" "d93f0b" "Обычный приоритет"
label "priority:p2" "fbca04" "Низкий приоритет"
for a in kernel meta iam gateway eventbus files studio shell sdk crm infra docs; do
  label "area:$a" "c5def5" "Область: $a"
done
label "release-blocker" "b60205" "Исправление открытого релиза"
label "tdd:exempt"      "cccccc" "tdd-evidence не требуется (ставит архитектор)"
label "review:rebase"   "f9d0c4" "Возврат только ради rebase; не считается кругом ревью"
label "owner:decision"  "b60205" "Нужно решение владельца"
label "release:request" "0e8a16" "Владелец просит выпустить релиз"
label "release:hold"    "000000" "Владелец остановил слияние релиза"

# ---------------------------------------------------------------------------
log "Ветка dev"
if gh api "$R/branches/dev" --silent 2>/dev/null; then
  echo "    dev уже существует"
else
  main_sha="$(gh api "$R/git/ref/heads/main" --jq .object.sha)"
  api -X POST "$R/git/refs" -f ref=refs/heads/dev -f sha="$main_sha" >/dev/null
fi

# ---------------------------------------------------------------------------
log "Команда $ARCHITECTS_TEAM и доступы агентов"
if ! gh api "orgs/$ORG/teams/$ARCHITECTS_TEAM" --silent 2>/dev/null; then
  api -X POST "orgs/$ORG/teams" -f name="$ARCHITECTS_TEAM" -f privacy=closed \
    -f description="Агент-архитектор BearAP (ADR-0038)" >/dev/null
fi
api -X PUT "orgs/$ORG/teams/$ARCHITECTS_TEAM/repos/$ORG/$REPO" -f permission=push >/dev/null

if user_exists "$ARCHITECT_LOGIN"; then
  api -X PUT "orgs/$ORG/teams/$ARCHITECTS_TEAM/memberships/$ARCHITECT_LOGIN" -f role=member >/dev/null
else
  warn "Аккаунт $ARCHITECT_LOGIN не найден — добавьте его в команду $ARCHITECTS_TEAM после создания и перезапустите скрипт."
fi

if user_exists "$WORKER_LOGIN"; then
  api -X PUT "$R/collaborators/$WORKER_LOGIN" -f permission=push >/dev/null
else
  warn "Аккаунт $WORKER_LOGIN не найден — пригласите его с правом write после создания и перезапустите скрипт."
fi

team_id="$(gh api "orgs/$ORG/teams/$ARCHITECTS_TEAM" --jq .id 2>/dev/null || echo 0)"

# ---------------------------------------------------------------------------
# Создать или обновить ruleset по имени. Тело — JSON из stdin.
upsert_ruleset() {
  local name="$1" body id
  body="$(cat)"
  id="$(gh api "$R/rulesets" --jq ".[] | select(.name == \"$name\") | .id" 2>/dev/null || true)"
  if [[ -n "$id" ]]; then
    printf '%s' "$body" | api -X PUT "$R/rulesets/$id" --input - >/dev/null
    echo "    обновлён ruleset «$name»"
  else
    printf '%s' "$body" | api -X POST "$R/rulesets" --input - >/dev/null
    echo "    создан ruleset «$name»"
  fi
}

architects_bypass() { # mode
  printf '[{"actor_type":"Team","actor_id":%s,"bypass_mode":"%s"},{"actor_type":"OrganizationAdmin","actor_id":1,"bypass_mode":"always"}]' \
    "$team_id" "$1"
}

if [[ $WITH_CI == 1 ]]; then
  dev_ci_rules=",
    {\"type\":\"required_status_checks\",\"parameters\":{\"strict_required_status_checks_policy\":false,\"required_status_checks\":$(checks_json "${DEV_CHECKS[@]}")}},
    {\"type\":\"merge_queue\",\"parameters\":{\"merge_method\":\"SQUASH\",\"grouping_strategy\":\"ALLGREEN\",\"max_entries_to_build\":5,\"min_entries_to_merge\":1,\"max_entries_to_merge\":5,\"min_entries_to_merge_wait_minutes\":5,\"check_response_timeout_minutes\":60}}"
  main_ci_rules=",
    {\"type\":\"required_status_checks\",\"parameters\":{\"strict_required_status_checks_policy\":false,\"required_status_checks\":$(checks_json "${MAIN_CHECKS[@]}")}}"
else
  dev_ci_rules=""
  main_ci_rules=""
  warn "Без --with-ci: обязательные проверки и merge queue не включены. Перезапустите с --with-ci, когда CI будет готов."
fi

log "Rulesets"
upsert_ruleset "bearap: dev" <<EOF
{
  "name": "bearap: dev",
  "target": "branch",
  "enforcement": "active",
  "conditions": {"ref_name": {"include": ["refs/heads/dev"], "exclude": []}},
  "bypass_actors": $(architects_bypass pull_request),
  "rules": [
    {"type": "deletion"},
    {"type": "non_fast_forward"},
    {"type": "pull_request", "parameters": {
      "required_approving_review_count": 1,
      "dismiss_stale_reviews_on_push": true,
      "require_code_owner_review": true,
      "require_last_push_approval": false,
      "required_review_thread_resolution": false
    }}$dev_ci_rules
  ]
}
EOF

upsert_ruleset "bearap: main" <<EOF
{
  "name": "bearap: main",
  "target": "branch",
  "enforcement": "active",
  "conditions": {"ref_name": {"include": ["~DEFAULT_BRANCH"], "exclude": []}},
  "bypass_actors": $(architects_bypass pull_request),
  "rules": [
    {"type": "deletion"},
    {"type": "non_fast_forward"},
    {"type": "update"},
    {"type": "pull_request", "parameters": {
      "required_approving_review_count": 0,
      "dismiss_stale_reviews_on_push": false,
      "require_code_owner_review": false,
      "require_last_push_approval": false,
      "required_review_thread_resolution": false
    }}$main_ci_rules
  ]
}
EOF

upsert_ruleset "bearap: release" <<EOF
{
  "name": "bearap: release",
  "target": "branch",
  "enforcement": "active",
  "conditions": {"ref_name": {"include": ["refs/heads/release/*"], "exclude": []}},
  "bypass_actors": $(architects_bypass always),
  "rules": [
    {"type": "deletion"},
    {"type": "non_fast_forward"},
    {"type": "creation"}
  ]
}
EOF

log "Готово"
cat <<EOF

Дальше вручную:
  1. Создать аккаунты $ARCHITECT_LOGIN и $WORKER_LOGIN (если ещё нет), выпустить им
     fine-grained токены только на $ORG/$REPO и перезапустить этот скрипт.
  2. Когда в CI появятся задания: ${DEV_CHECKS[*]} / ${MAIN_CHECKS[*]} —
     запустить: tools/github-setup.sh --with-ci
  3. Зарегистрировать self-hosted раннер для e2e и load (docs/process/branching-and-release.md).
EOF
