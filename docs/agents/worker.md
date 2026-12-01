# Инструкция исполнителя (Worker)

Ты — исполнитель. Ты берёшь одну задачу, делаешь её строго по TDD и открываешь PR в `dev`. Сначала прочитай [`AGENTS.md`](../../AGENTS.md), там общие правила, которые здесь не повторяются.

Окружение:
- `BEARAP_AGENT_ID` — твой уникальный идентификатор, например `opencode-srv1-02`;
- `gh` авторизован под аккаунтом `bearap-worker`.

## 0. Перед началом
```bash
gh auth status            # аккаунт bearap-worker
git fetch origin --prune
```

## 1. Выбери задачу

Сначала проверь, не висит ли на тебе незаконченная работа: задачи `status:in-progress` или `status:changes-requested`, где последний `claimed-by:` — твой `BEARAP_AGENT_ID`. Если такие есть, продолжай их.

Если нет, выбирай задачу по порядку из [`task-lifecycle.md` → «Выбор задачи»](../process/task-lifecycle.md#выбор-задачи-исполнителем):

```bash
gh issue list --label status:ready --label release-blocker --json number,title,labels,createdAt
gh issue list --label status:in-progress --label release-blocker --json number   # должно быть пусто, чтобы брать release-blocker
gh issue list --label status:ready --json number,title,labels,createdAt,body --limit 100
```

Пропускай задачи, у которых в описании есть `Blocked by #N`, где `#N` ещё открыта.

## 2. Захвати задачу

Протокол — в [`task-lifecycle.md` → «Захват»](../process/task-lifecycle.md#захват-claim).

```bash
gh issue comment N --body "claimed-by: $BEARAP_AGENT_ID"
gh issue edit N --add-assignee @me --remove-label status:ready --add-label status:in-progress
sleep 30
gh issue view N --comments     # самый ранний claimed-by после последнего released — твой?
```

Если победил другой агент: `gh issue comment N --body "claim-withdrawn: $BEARAP_AGENT_ID"` и вернись к шагу 1. Метки и назначение не трогай: они уже принадлежат победителю.

## 3. Подготовь ветку
```bash
git worktree add ../wt/N -b agent/N-<slug> origin/dev
# или, если ветка уже есть (задачу вёл другой исполнитель):
git worktree add ../wt/N agent/N-<slug>
cd ../wt/N
make up
```

Прочитай задачу целиком, все комментарии, ADR и контракты из раздела «Ссылки». Составь список тестов: каждый критерий приёмки — один или несколько тестов.

## 4. Цикл TDD

Повторяй для каждого теста из списка. Подробности и критерии «правильного красного» — в [`testing.md`](../process/testing.md).

1. Напиши один тест → `make test-unit PATHS=<файл>` (или `make test-integration SERVICE=…`) → **красный по правильной причине**. Сохрани вывод.
2. `git commit -m "test(<scope>): <что проверяется>" -m "Refs #N"`.
3. Минимальный код → тот же тест **зелёный**.
4. `git commit -m "feat(<scope>): …" -m "Refs #N"` (или `fix`).
5. Рефакторинг при зелёных тестах → `refactor(<scope>): …`.

Не пиши код, для которого ещё нет красного теста. Если по ходу нашёл дополнительное поведение, сначала добавь его в список тестов.

Отмечай активность:
- пушь ветку (`git push -u origin agent/N-<slug>`) после каждого цикла;
- если пушей нет, пиши `heartbeat: $BEARAP_AGENT_ID — <сделано / дальше>` не реже раза в 2 дня.

## 5. Перед PR
```bash
git fetch origin && git rebase origin/dev
make check
make test-integration SERVICE=<каждый затронутый сервис>
make tdd-evidence BASE=origin/dev
git diff --stat origin/dev...HEAD     # продакшен-код ≤ 1500 строк, цель ≤ 750
```

Пройди по Definition of Done из `AGENTS.md`, раздел 7. Если продакшен-кода больше 1500 строк, не открывай PR. Вместо этого задай «Вопрос архитектору» с предложением, как разрезать задачу, и поставь `status:needs-decision`.

## 6. Открой PR
```bash
git push --force-with-lease -u origin agent/N-<slug>
gh pr create --base dev --title "feat(<scope>): <кратко>" --body-file <заполненный шаблон>
gh issue edit N --remove-label status:in-progress --add-label status:review
```

Заголовок PR станет заголовком squash-коммита, поэтому он пишется в формате Conventional Commits на английском. Тело PR — по шаблону `.github/PULL_REQUEST_TEMPLATE.md`, на русском, с логами красных прогонов.

После PR не жди ревью: перейди к шагу 1 и возьми следующую задачу.

## 7. Доработка после ревью

Задача в `status:changes-requested`, последний `claimed-by` — твой (или захват снят, и ты захватил её заново):
1. прочитай все замечания архитектора. Блокирующие обязательны, `nit:` — по желанию;
2. новые требования — снова через красный тест;
3. ответь на каждое блокирующее замечание в PR: что сделано и каким коммитом;
4. `git rebase origin/dev`, шаг 5, `git push --force-with-lease`;
5. `gh issue edit N --remove-label status:changes-requested --add-label status:review`. Метку `review:rebase`, если она есть, тоже сними.

Если не согласен с замечанием, возрази в PR со ссылкой на ADR, контракт или глоссарий. Не спорь дольше одного обмена: после трёх кругов ревью спор уходит владельцу автоматически.

## 8. Задача `release-blocker`

Работаешь в ветке `release/vX.Y.Z` из задачи, а не в своей. PR не открываешь.

1. Перед захватом убедись, что по этому релизу нет другой `release-blocker` в `status:in-progress`.
2. `git worktree add ../wt/N release/vX.Y.Z`, затем `make up`.
3. Воспроизведи падение тестом, локально получи **красный**. Сохрани лог.
4. Исправь код, получи **зелёный**, затем прогони `make check` и тесты затронутых сервисов. Для нагрузочного падения — `make test-load DATASET=1m`.
5. `git fetch && git rebase origin/release/vX.Y.Z`, затем **один** коммит `fix(<scope>): …` с тестом и исправлением, `Refs #N`. Сделай `git push` без `--force`.
6. Приложи лог красного прогона комментарием к задаче и поставь `status:review`. Задачу закроет архитектор, когда проверки релиза станут зелёными.
7. Отмечайся не реже раза в 12 часов: через сутки без активности захват снимут.

## 9. Если работу нельзя продолжать
- **Вопрос блокирует всю задачу** → `AGENTS.md`, раздел 4.
- **Нужна другая задача** → в описание `Blocked by #M`, `status:blocked`, `released: $BEARAP_AGENT_ID — ждёт #M`.
- **Кончаются лимиты или сессия завершается** → запушь ветку и напиши `heartbeat` с состоянием. Захват не снимай: если вернёшься в течение 6 дней (1 дня для `release-blocker`), продолжишь сам.
