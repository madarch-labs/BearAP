/**
 * @bearap/sdk — публичные типы Реестра расширений Shell и Intent Dispatcher.
 *
 * Версия контракта: 0.2.0 (черновик). Описание — extension-registry.md.
 * Основание: ADR-0001, ADR-0009, ADR-0022, ADR-0026, ADR-0028.
 *
 * Всё, что экспортируется из корня пакета `@bearap/sdk` и не помечено `@experimental`
 * или `@internal`, — публичный API по semver. Пометка «Предложение v0» — деталь,
 * которой нет в ADR.
 */

import type { ComponentType, ReactNode } from 'react';

// ─────────────────────────────────────────────────────────────────────────────
// Общие типы (зеркало common.schema.json; источник истины — JSON Schema)
// ─────────────────────────────────────────────────────────────────────────────

/** Ключ Реестра расширений: `vendor.module.name`, например `acme.acme_fns_check.convertGuard`. */
export type ExtensionKey = `${string}.${string}.${string}`;

/** Стандартные типы интентов Shell (common.schema.json#/$defs/StandardIntentType, ADR-0022). */
export type StandardIntentType =
  | 'list'
  | 'edit'
  | 'detail'
  | 'dashboard'
  | 'search'
  | 'saveForm'
  | 'cancel'
  | 'outerPage'
  | 'delete'
  | 'action'
  | 'refresh'
  | 'close';

export type IntentType = StandardIntentType | ExtensionKey;

/** null — интент-действие без области. Набор закрытый (ADR-0022). */
export type IntentArea = 'mainContent' | 'modal' | 'drawer' | 'outerPage' | null;

/** `<module>/<layoutName>`, например `crm_contacts/contact-detail`. */
export type LayoutId = `${string}/${string}`;

/** Стабильный id элемента раскладки. */
export type ElementId = string;

/** Ключ перевода `<namespace>.<KEY>`. */
export type TranslationKey = string;

/** `<module>.<entity>`, например `crm_contacts.contact`. */
export type EntityRef = `${string}.${string}`;

export type TemplateValue = string | number | boolean | null;

/**
 * Обязательность полей зависит от intentType (common.md §5.1):
 * edit — url + entity (+ id для редактирования); detail — url + entity + id;
 * delete — entity + id; action, outerPage, list, dashboard, search — url.
 */
export interface IntentRequest {
  /** Раскладка `/meta/v1/layouts/...`, эндпоинт-действие или внешний URL. */
  url?: string;
  /** Интенты записи: сущность; по entity и id Shell строит URL Record API сам (ADR-0028). */
  entity?: EntityRef;
  /** Интенты записи: id записи. В раскладке доступен как `{{params.id}}`. */
  id?: TemplateValue;
  requestParams?: Record<string, TemplateValue>;
}

/** Интент (common.schema.json#/$defs/Intent). */
export interface Intent {
  intentArea: IntentArea;
  intentType: IntentType;
  request?: IntentRequest;
  size?: 'small' | 'medium' | 'large' | 'full';
  preserveFrontState?: boolean;
}

/** Интент после подстановки шаблонов — то, что видят перехватчики и обработчики. */
export type ResolvedIntent = Readonly<Intent>;

/** RFC 9457 Problem Details; `title` — ключ перевода или готовый текст. */
export interface Problem {
  type: string;
  title: TranslationKey | string;
  status?: number;
  detail?: string;
  instance?: string;
  /** Параметры перевода и детали. */
  params?: Record<string, unknown>;
  /** Ошибки полей (для saveForm). */
  errors?: ReadonlyArray<{ field: string; code: TranslationKey; params?: Record<string, unknown> }>;
  /** Заполняет Shell. */
  correlationId?: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Контекст рантайма
// ─────────────────────────────────────────────────────────────────────────────

export interface CurrentUser {
  readonly id: string;
  readonly displayName: string;
  readonly roles: readonly string[];
  readonly locale: string;
  readonly timeZone: string;
}

/** Поля `meta` ответа Record API, которые сужают раскладку для записи (ADR-0028). */
export interface RecordMeta {
  readonly readOnlyFields: readonly string[];
  readonly hiddenFields: readonly string[];
  readonly allowedActions: readonly string[];
}

/** Снимок записи, показанной в области, из которой пришёл интент. Только чтение. */
export interface RecordSnapshot {
  readonly id: string;
  readonly entity: EntityRef;
  /** Значения полей в формате Record API (ADR-0029). Поля без права просмотра отсутствуют. */
  readonly values: Readonly<Record<string, unknown>>;
  /**
   * Сужение раскладки для этой записи из ответа Record API (ADR-0028).
   * Формат элементов — record-api.md.
   */
  readonly meta: RecordMeta;
  /** Есть ли в форме несохранённые изменения (только для edit). */
  readonly dirty: boolean;
  /** Текущие (в т. ч. несохранённые) значения формы edit. */
  readonly draft?: Readonly<Record<string, unknown>>;
}

export interface ApiRequestOptions {
  query?: Record<string, string | number | boolean | undefined>;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** По умолчанию 10 000 мс (Предложение v0). */
  timeoutMs?: number;
}

/**
 * HTTP-клиент к Gateway. Сам добавляет токен, `X-Correlation-Id`, `X-Causation-Id`,
 * ретраи и circuit breaker (ADR-0018). Ошибки RFC 9457 бросаются как ApiError.
 */
export interface ApiClient {
  get<T = unknown>(url: string, options?: ApiRequestOptions): Promise<T>;
  post<T = unknown>(url: string, body?: unknown, options?: ApiRequestOptions): Promise<T>;
  patch<T = unknown>(url: string, body?: unknown, options?: ApiRequestOptions): Promise<T>;
  delete<T = unknown>(url: string, options?: ApiRequestOptions): Promise<T>;
  /** POST /api/v1/{entity}/{id}/actions/{name} (или без id для collection-действий). */
  action<T = unknown>(
    target: { entity: EntityRef; id?: string; name: string },
    body?: unknown,
    options?: ApiRequestOptions,
  ): Promise<T>;
}

export interface ApiError extends Error {
  readonly problem: Problem;
  readonly status: number;
}

export interface Translator {
  t(key: TranslationKey, params?: Record<string, unknown>): string;
  readonly locale: string;
}

export interface Logger {
  debug(message: string, data?: Record<string, unknown>): void;
  info(message: string, data?: Record<string, unknown>): void;
  warn(message: string, data?: Record<string, unknown>): void;
  error(message: string, data?: Record<string, unknown>): void;
}

export interface Trace {
  readonly correlationId: string;
  readonly causationId: string;
}

/** Откуда пришёл интент. */
export interface DispatchOrigin {
  readonly layoutId?: LayoutId;
  readonly elementId?: ElementId;
  /** Область, в которой находится элемент-источник. */
  readonly area: IntentArea;
  /** Позиция интента в массиве intents элемента. */
  readonly index: number;
  /**
   * Ключи перехватчиков, чьи replace() породили этот интент (по порядку).
   * Перехватчик не вызывается повторно для интентов, которые породил он сам.
   */
  readonly replacedBy: readonly ExtensionKey[];
}

// ─────────────────────────────────────────────────────────────────────────────
// Перехватчики (ADR-0022)
// ─────────────────────────────────────────────────────────────────────────────

export type InterceptorPhase = 'before' | 'around' | 'after';

/**
 * Селектор: все указанные поля должны совпасть (AND). Пустой селектор запрещён.
 * Массив селекторов в определении перехватчика — OR.
 * `layoutId`/`elementId` — элемент-источник (DispatchOrigin), не целевая раскладка интента.
 */
export interface InterceptorSelector {
  layoutId?: LayoutId;
  elementId?: ElementId;
  intentType?: IntentType;
  intentArea?: IntentArea;
}

export interface ContinueDecision {
  readonly kind: 'continue';
}
export interface AbortDecision {
  readonly kind: 'abort';
  readonly problem: Problem;
}
export interface ReplaceDecision {
  readonly kind: 'replace';
  /** Пустой массив = молча ничего не делать. */
  readonly intents: readonly Intent[];
}
export type InterceptorDecision = ContinueDecision | AbortDecision | ReplaceDecision;

/** Фабрики решений. `decision.continue()` — `continue` допустим как имя свойства. */
export declare const decision: {
  continue(): ContinueDecision;
  abort(problem: Problem): AbortDecision;
  replace(intents: readonly Intent[]): ReplaceDecision;
};

/** Результат исполнения интента. Новые значения `status` могут появиться в миноре. */
export interface IntentOutcome {
  readonly status: 'completed' | 'aborted' | 'failed';
  /** Корень `{{response}}` для следующего интента цепочки. */
  readonly response: unknown;
  readonly problem?: Problem;
}

export interface InterceptorContext {
  readonly intent: ResolvedIntent;
  readonly origin: DispatchOrigin;
  /** Запись области-источника; null, если интент не из карточки/формы. */
  readonly record: RecordSnapshot | null;
  /** Корень `{{params}}` раскладки-источника. */
  readonly params: Readonly<Record<string, unknown>>;
  /** Корень `{{response}}`: результат предыдущего интента цепочки. */
  readonly response: unknown;
  readonly user: CurrentUser;
  readonly api: ApiClient;
  readonly i18n: Translator;
  readonly log: Logger;
  readonly trace: Trace;
  /** Срабатывает по таймауту перехватчика или при уходе пользователя со страницы. */
  readonly signal: AbortSignal;
}

export interface AfterInterceptorContext extends InterceptorContext {
  readonly outcome: IntentOutcome;
}

/** Выполнить оставшуюся часть цепочки (внутренние around + обработчик). */
export type Proceed = (intent?: Intent) => Promise<IntentOutcome>;

interface InterceptorBase {
  /** Уникальный ключ перехватчика в неймспейсе пакета. */
  key: ExtensionKey;
  selector: InterceptorSelector | readonly InterceptorSelector[];
  /** 0–1000, по умолчанию 500. Меньше — раньше (для around — внешнее). */
  priority?: number;
  // Таймаут и поведение при ошибке не настраиваются (ADR-0022): таймаут 3 с
  // (для around — без времени proceed()); before/around при ошибке или таймауте
  // блокируют действие (fail-closed), after — не блокирует (fail-open).
}

export interface BeforeInterceptor extends InterceptorBase {
  phase: 'before';
  handle(ctx: InterceptorContext): InterceptorDecision | Promise<InterceptorDecision>;
}

export interface AroundInterceptor extends InterceptorBase {
  phase: 'around';
  /**
   * Вызвать proceed() — продолжить (можно с изменённым интентом того же intentType);
   * вернуть abort/replace без proceed() — отменить или заменить.
   * Возврат decision.continue() без вызова proceed() равен `return proceed()`.
   */
  handle(
    ctx: InterceptorContext,
    proceed: Proceed,
  ): Promise<IntentOutcome | InterceptorDecision>;
}

export interface AfterInterceptor extends InterceptorBase {
  phase: 'after';
  /**
   * continue — без изменений; abort(problem) — показать проблему и не выполнять
   * оставшиеся интенты цепочки элемента; replace(intents) — заменить оставшиеся интенты.
   */
  handle(ctx: AfterInterceptorContext): InterceptorDecision | Promise<InterceptorDecision>;
}

export type InterceptorDefinition = BeforeInterceptor | AroundInterceptor | AfterInterceptor;

/** Стандартные problem.type, которые выставляет Dispatcher. */
export type DispatcherProblemType =
  | 'https://bearap.dev/problems/shell/interceptor-failed'
  | 'https://bearap.dev/problems/shell/interceptor-timeout'
  | 'https://bearap.dev/problems/shell/replace-depth-exceeded'
  | 'https://bearap.dev/problems/shell/unknown-intent-type';

// ─────────────────────────────────────────────────────────────────────────────
// Компоненты: intentType, action, fieldWidget, widget, override
// ─────────────────────────────────────────────────────────────────────────────

/** Компонент или ленивый импорт (`() => import('./X')`). */
export type Lazy<P> = ComponentType<P> | (() => Promise<{ default: ComponentType<P> }>);

export interface Sdk {
  readonly version: string;
  readonly api: ApiClient;
  readonly i18n: Translator;
  readonly user: CurrentUser;
  readonly events: ShellEventBus;
  /** Выполнить интенты через Intent Dispatcher (с guard и перехватчиками). */
  dispatch(intents: readonly Intent[], origin?: Partial<DispatchOrigin>): Promise<IntentOutcome>;
}

/** Props компонента, который показывает интент в области. */
export interface IntentViewProps {
  readonly intent: ResolvedIntent;
  readonly area: Exclude<IntentArea, null | 'outerPage'>;
  readonly params: Readonly<Record<string, unknown>>;
  /** Закрыть область (modal/drawer); для mainContent — вернуться назад. */
  close(): void;
  readonly sdk: Sdk;
}

export interface IntentTypeDefinition {
  component: Lazy<IntentViewProps>;
  /** Допустимые области; по умолчанию все, кроме null и outerPage. */
  areas?: ReadonlyArray<Exclude<IntentArea, null | 'outerPage'>>;
}

export interface ActionContext {
  readonly intent: ResolvedIntent;
  readonly origin: DispatchOrigin;
  readonly record: RecordSnapshot | null;
  readonly params: Readonly<Record<string, unknown>>;
  readonly response: unknown;
  readonly sdk: Sdk;
  readonly signal: AbortSignal;
}

/** Интент-действие (intentArea: null): возвращает response или бросает ApiError/Problem. */
export interface ActionDefinition {
  run(ctx: ActionContext): Promise<unknown>;
}

/** Тип данных поля из описания сущности (entity-definition.md). Расширения не добавляют типы данных. */
export type FieldDataType = string;

export interface FieldWidgetProps<V = unknown> {
  readonly field: string;
  readonly dataType: FieldDataType;
  readonly value: V;
  readonly record: RecordSnapshot | null;
  readonly readOnly: boolean;
  /** Только в режиме edit. */
  onChange?(value: V): void;
  readonly sdk: Sdk;
}

export interface FieldWidgetDefinition {
  /** Для каких типов данных годится виджет. */
  dataTypes: readonly FieldDataType[];
  view?: Lazy<FieldWidgetProps>;
  edit?: Lazy<FieldWidgetProps>;
  /** Ячейка списка; по умолчанию view. */
  cell?: Lazy<FieldWidgetProps>;
  filter?: Lazy<FieldWidgetProps>;
}

export interface WidgetProps {
  /** props из WidgetCell после подстановки шаблонов. */
  readonly props: Readonly<Record<string, unknown>>;
  readonly record: RecordSnapshot | null;
  readonly sdk: Sdk;
}

export interface WidgetDefinition {
  component: Lazy<WidgetProps>;
  /** JSON Schema props — для Studio. */
  propsSchema?: object;
}

/** Что переопределяется: стандартный ключ Shell или ключ другого расширения. */
export type OverrideTarget =
  | { kind: 'intentType'; key: IntentType }
  | { kind: 'fieldWidget'; key: string }
  | { kind: 'widget'; key: string }
  /** Внутренний компонент Shell с публичным ключом `bearap.shell.*` (список — в документации SDK). */
  | { kind: 'component'; key: ExtensionKey };

export interface OverrideProps<P> {
  /** Переопределённый (нижележащий) компонент — для обёртки вместо полной замены. */
  readonly Original: ComponentType<P>;
}

export interface ComponentOverride<P = Record<string, unknown>> {
  component: Lazy<P & OverrideProps<P>>;
  /** 0–1000, по умолчанию 500. Побеждает последний в порядке (priority, порядок загрузки). */
  priority?: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// Кастомные операторы выражений — Предложение v0, экспериментально
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @experimental Предложение v0. JS-реализация оператора выражений (ADR-0023).
 * Регистрация принимается, только если оператор объявлен модулем в
 * `extensionPoints.provides.expressionOperators` (PHP + SQL реализации есть на бэке).
 */
export interface ExpressionOperatorDefinition {
  name: ExtensionKey;
  /** Должна быть чистой и синхронной. */
  evaluate(left: unknown, right: unknown, ctx: { user: CurrentUser; now: Date }): boolean;
}

// ─────────────────────────────────────────────────────────────────────────────
// Реестр
// ─────────────────────────────────────────────────────────────────────────────

export type SdkFeature = 'interceptors' | 'componentOverrides' | 'expressionOperators' | (string & {});

export type RegistryErrorCode =
  | 'keyNamespace' // ключ вне `<vendor>.<moduleId>.`
  | 'duplicateKey' // ключ уже зарегистрирован не как override
  | 'undeclared' // регистрации нет в module.json frontend.exposes
  | 'invalidSelector' // пустой селектор перехватчика
  | 'registrationClosed' // register() вызван после завершения фазы регистрации
  | 'unsupported'; // возможность выключена/недоступна

export interface RegistryError extends Error {
  readonly code: RegistryErrorCode;
  readonly key?: string;
}

/**
 * Реестр, привязанный к конкретному remote: Shell знает владельца и проверяет
 * неймспейс ключей и соответствие module.json.
 */
export interface ExtensionRegistry {
  readonly sdkVersion: string;
  readonly owner: { readonly vendor: string; readonly module: string; readonly version: string };
  supports(feature: SdkFeature): boolean;

  registerIntentType(key: ExtensionKey, definition: IntentTypeDefinition): void;
  registerAction(key: ExtensionKey, definition: ActionDefinition): void;
  registerFieldWidget(key: ExtensionKey, definition: FieldWidgetDefinition): void;
  registerWidget(key: ExtensionKey, definition: WidgetDefinition): void;
  overrideComponent<P = Record<string, unknown>>(target: OverrideTarget, override: ComponentOverride<P>): void;
  registerInterceptor(definition: InterceptorDefinition): void;
  /** @experimental Предложение v0. */
  registerExpressionOperator(definition: ExpressionOperatorDefinition): void;
}

/**
 * Сигнатура default-экспорта expose `./register` (module.json frontend.entry).
 * Должна завершиться за 5 с (Предложение v0); после этого реестр закрывается для remote.
 */
export type RegisterFn = (registry: ExtensionRegistry) => void | Promise<void>;

// ─────────────────────────────────────────────────────────────────────────────
// Shell Event Bus (events.md §6)
// ─────────────────────────────────────────────────────────────────────────────

export interface ShellEvent<T = unknown> {
  /** `vendor.module.name` или стандартный `bearap.shell.*`. */
  readonly type: string;
  readonly payload: T;
  /** remote-источник или 'shell'. */
  readonly source: string;
  readonly at: string;
  readonly correlationId?: string;
}

export interface StandardShellEvents {
  'bearap.shell.recordSaved': { entity: EntityRef; id: string; created: boolean };
  'bearap.shell.recordDeleted': { entity: EntityRef; id: string };
  'bearap.shell.intentCompleted': { intent: ResolvedIntent; outcome: IntentOutcome };
  'bearap.shell.layoutInvalidated': { layoutIds: readonly LayoutId[]; layersVersion: string };
  'bearap.shell.localeChanged': { locale: string };
}

export interface ShellEventBus {
  publish<K extends keyof StandardShellEvents>(type: K, payload: StandardShellEvents[K]): void;
  publish<T>(type: ExtensionKey, payload: T): void;
  /** pattern: точный тип или с `*` в сегменте (`bearap.shell.*`). Возвращает отписку. */
  subscribe<K extends keyof StandardShellEvents>(
    type: K,
    handler: (event: ShellEvent<StandardShellEvents[K]>) => void,
  ): () => void;
  subscribe<T = unknown>(pattern: string, handler: (event: ShellEvent<T>) => void): () => void;
}

/** Доступ к SDK из компонентов remote. */
export declare function useSdk(): Sdk;

/** Хелпер для типизации expose `./register`. */
export declare function defineRegister(fn: RegisterFn): RegisterFn;

/** Узел для подстановки переведённого текста с разметкой (используется компонентами). */
export type Renderable = ReactNode;
