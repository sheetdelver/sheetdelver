import { ModuleRuntime } from './runtime';
import type { ComponentType } from 'react';
import type { InitiativeRollModalProps } from './ui';
import type { ModuleWorldSnapshot, WorldSettingDeclaration } from './world';
import type { NativeSystemRequirements } from '../contracts/systemRequirements';

// ---------------------------------------------------------------------------
// Foundry document primitives
// ---------------------------------------------------------------------------

export interface FoundryDocument extends Record<string, unknown> {
    _id: string;
    name: string;
    type: string;
    img: string | null;
    system: Record<string, unknown>;
    flags?: Record<string, unknown>;
    ownership?: Record<string, number>;
    _stats?: {
        systemId?: string;
        systemVersion?: string;
        coreVersion?: string;
        createdTime?: number;
        modifiedTime?: number;
        lastModifiedBy?: string;
        [key: string]: unknown;
    };
}

export interface FoundryActor extends FoundryDocument {
    items: FoundryItem[];  // always present but may be empty
    effects?: unknown[];
    folder?: string | null;
}

export interface FoundryItem extends FoundryDocument {
    parent: string | null;
}

// ---------------------------------------------------------------------------
// Actor data shapes
// ---------------------------------------------------------------------------

export interface ActorCardBlock {
    title: string;
    value: string | number;
    subValue?: string | number;
    valueClass?: string;
}

export interface ActorCardData {
    /** Presentation override; Core supplies the prepared Actor name when omitted. */
    name?: string;
    /** Presentation override; Core supplies the prepared Actor image when omitted. */
    img?: string;
    subtext?: string;
    blocks?: ActorCardBlock[];
    footer?: unknown;
    /** Optional read-only statuses; requires info.json dashboardStatus: true. */
    statuses?: ActorCardStatus[];
}

export interface ActorCardStatus {
    id: string;
    label: string;
    icon?: 'circle' | 'heart' | 'skull' | 'shield' | 'sparkles' | 'warning' | 'clock'
        | 'snowflake' | 'droplet' | 'flame' | 'zap' | 'sun' | 'brain' | 'waves'
        | 'hammer' | 'swords' | 'arrow-up-right' | 'orbit' | 'flask';
    /** Optional named-icon color from Core's fixed palette; never CSS or a URL.
     * Introduced in SDK 3.11 / UI API 3.9. Does not recolor native images. */
    color?: 'blue' | 'purple' | 'red' | 'green' | 'yellow' | 'cyan' | 'gray' | 'pink' | 'orange';
    /** Optional Foundry-relative static image path; named icon remains the fallback. */
    img?: string;
    tone?: 'neutral' | 'success' | 'attention' | 'danger';
    /** Badge shows its label; indicator is compact with an accessible label. */
    display?: 'badge' | 'indicator';
    /** Optional plain-text section heading (up to 40 characters). Group these
     * entries below the card's stats; omitted entries stay near its name. */
    section?: string;
}

export interface ActorSheetData {
    id: string;
    name: string;
    type: string;
    img: string;
    system: Record<string, unknown>;
    items: FoundryItem[];
    effects?: unknown[];
    derived: Record<string, unknown>;
    [key: string]: unknown;
}

/**
 * Immutable inputs supplied by core while preparing one Actor source revision
 * (ADR-0038). Preparation must remain deterministic and user-invariant.
 */
export interface ActorPreparationContext {
    world?: Readonly<ModuleWorldSnapshot>;
    contextRevision?: number;
    worldEpoch: number;
    sourceRevision: number;
    systemId: string;
    systemVersion?: string;
    moduleId?: string;
    moduleVersion?: string;
}

/**
 * Core-cached Actor model produced by a system adapter. The complete Foundry
 * source shape is retained so card and roll hooks can consume the same model
 * as sheets, while normalized and derived fields have one canonical home.
 */
export interface PreparedActorData extends FoundryActor {
    id: string;
    img: string;
    derived: Record<string, unknown>;
    categorizedItems?: Record<string, FoundryItem[]>;
}

// ---------------------------------------------------------------------------
// Roll types
// ---------------------------------------------------------------------------

export type RollMode = 'publicroll' | 'gmroll' | 'blindroll' | 'selfroll';

export interface RollDataOptions {
    rollMode?: RollMode;
    speaker?: { actor?: string; alias?: string };
    [key: string]: unknown;
}

export interface RollData {
    formula?: string;
    label?: string;
    flags?: unknown;
    isAutomated?: boolean;
    [key: string]: unknown;
}

// ---------------------------------------------------------------------------
// Compendium packs
// ---------------------------------------------------------------------------

export const CompendiumPackDocumentType = {
    Item: 'Item',
    Actor: 'Actor',
    JournalEntry: 'JournalEntry',
    Scene: 'Scene',
    Macro: 'Macro',
    RollTable: 'RollTable',
} as const;

export type CompendiumPackDocumentType =
    typeof CompendiumPackDocumentType[keyof typeof CompendiumPackDocumentType];

export interface CompendiumPackDeclaration {
    id: string;
    type: CompendiumPackDocumentType;
    hydrate: boolean;
    fields?: string[];
    /** References a package in foundry.systems or foundry.modules. */
    provider?: { kind: 'system' | 'module'; id: string };
    /** Legacy omission skips absent packs but fails present-pack read errors. */
    availability?: 'essential' | 'supplemental';
    /** Feature/content affected when this pack is unavailable. */
    purpose?: string;
}

export interface CompendiumPackConfig {
    packs: CompendiumPackDeclaration[];
    /** Optional author-supported content choices; never replace essential inputs. */
    categories?: import('../contracts/compendiumSelections').CompendiumCategory[];
}
export type { CompendiumCategory, CompendiumCategorySelection } from '../contracts/compendiumSelections';

// ---------------------------------------------------------------------------
// Module info.json manifest
// ---------------------------------------------------------------------------

export type ModuleTrustTier = 'first-party' | 'verified-third-party' | 'unverified';

export interface ModuleTrustDeclaration {
    tier: ModuleTrustTier;
}

export interface ModulePermissionDeclaration {
    network?: {
        outbound?: boolean;
        allowHosts?: string[];
    };
    filesystem?: {
        read?: string[];
        write?: string[];
    };
    adminRoutes?: boolean;
    sensitiveData?: string[];
}

export interface ModuleManifestPaths {
    ui: string;
    logic: string;
    server?: string;
}

export interface ModulePackageDeclaration {
    include?: string[];
}

/**
 * A single module setting declared in `info.json` `settings` (ADR-0027 decision 21).
 * `useModuleSettings()` reads these to seed defaults; values persist to localStorage
 * namespaced by the host-provided `worldId + moduleId`.
 */
export interface ModuleSettingDeclaration {
    key: string;
    type: 'string' | 'number' | 'boolean' | 'select';
    default?: unknown;
    label?: string;
    description?: string;
    /** Allowed values for `type: 'select'`. */
    options?: Array<{ value: string; label: string }>;
    /** Optional inclusive bounds for finite numbers. */
    min?: number;
    max?: number;
    /** Optional length bounds for strings. */
    minLength?: number;
    maxLength?: number;
}

/** Optional, read-only combat display suggestion for Core's GM manager. */
export interface ModuleCombatStatLayout {
    columnSpan: number;
    rowSpan: number;
    textRows: number;
}

export interface ModuleCombatStatAttribute {
    key: string;
    label: string;
    path: string;
    kind: 'number' | 'text' | 'resource' | 'textarea';
    /** SDK 3.2/module-api 1.4 detail hints: columns 1–3, rows 1–6, textRows 1–12. */
    layout?: ModuleCombatStatLayout;
    /** Textarea only. Absent means literal plain text; HTML is host-sanitized. */
    contentFormat?: 'plain' | 'html';
    actorTypes?: string[];
    /** Suggest a compact roster pill; forbidden for textarea. Never grants writes. */
    showInRoster?: boolean;
}

export interface ModuleInfo {
    id: string;
    /** Absent means a legacy system integration. Plugins are not executable. */
    kind?: 'system';
    /** Native prerequisites; explicit systems replace legacy id/alias matching. */
    foundry?: NativeSystemRequirements;
    title: string;
    version?: string;
    aliases?: string[];
    experimental?: boolean;
    trust?: ModuleTrustDeclaration;
    permissions?: ModulePermissionDeclaration;
    compatibility?: {
        coreVersion?: string;
        apiContracts?: Record<string, string>;
    };
    manifest: ModuleManifestPaths;
    compendiumPacks?: CompendiumPackConfig;
    /** Declared client settings schema (decision 21). */
    settings?: ModuleSettingDeclaration[];
    worldSettings?: WorldSettingDeclaration[];
    /** Suggested GM combat stats; GMs may override these for their world. */
    combatTracking?: { attributes: ModuleCombatStatAttribute[] };
    /** Opt in to system-defined, read-only actor-card statuses. Absent/false is silent. */
    dashboardStatus?: boolean;
    package?: ModulePackageDeclaration;
    dependencies?: string[];
    conflicts?: string[];
    /**
     * Reserved, packager-managed: path (relative to module root) of the compiled, scoped
     * Tailwind artifact produced from `src/styles/tailwind.css` at package time (ADR-0027
     * decisions 37, 38). Authors do not set this — `module:package` writes it into the
     * artifact's info.json so the client injector loads it first. Absent in local dev.
     */
    compiledStyles?: string;
}

// ---------------------------------------------------------------------------
// Theming
// ---------------------------------------------------------------------------

export interface SystemThemeColors {
    bg?: string;
    panelBg?: string;
    text?: string;
    accent?: string;
    button?: string;
    headerFont?: string;
    input?: string;
    success?: string;
    [key: string]: string | undefined;
}

/**
 * Chat-card render contract (ADR-0027 decision 15). A module produces a `ChatCard`
 * (e.g. from an automated-sequence route) and the platform renders it, styled by
 * `SystemComponentStyles.chat`. Pairs with the server-side `parseRollResult` helper.
 */
export interface ChatCardRoll {
    formula: string;
    total: number;
    flavor?: string;
}

export interface ChatCardButton {
    text: string;
    /** Opaque value echoed back to the module's route when the button is used. */
    value?: string;
    /** Action key the module's route dispatches on. */
    action?: string;
}

export interface ChatCard {
    /** One module-computed result, preferred over native total boxes when valid. */
    result?: import('./roll-presentation').ChatCardResult;
    /** Presentation roles bound to original evaluated d10 results; never new dice values. */
    diceAppearance?: readonly import('./roll-presentation').RecordedDieAppearance[];
    title?: string;
    flavor?: string;
    /** Pre-rendered HTML/text body. */
    content?: string;
    /** Display-only summaries. Never sent as native ChatMessage rolls or used to animate dice. */
    rolls?: ChatCardRoll[];
    /** Recorded RollResult.rolls JSON strings, posted unchanged as native ChatMessage rolls. */
    evaluatedRolls?: string[];
    /** Animate top-level recorded Rolls in order, advancing on settlement. Default is one simultaneous throw. */
    diceSequence?: 'linked';
    /** Interactive buttons rendered with `componentStyles.chat.button*`. */
    buttons?: ChatCardButton[];
    [key: string]: unknown;
}

export interface SystemComponentStyles {
    chat?: {
        container?: string;
        header?: string;
        msgContainer?: (isRoll: boolean) => string;
        user?: string;
        time?: string;
        flavor?: string;
        content?: string;
        rollResult?: string;
        rollFormula?: string;
        rollTotal?: string;
        button?: string;
        buttonText?: string;
        buttonValue?: string;
        scrollButton?: string;
        inputContainer?: string;
        inputField?: string;
        sendBtn?: string;
    };
    diceTray?: {
        container?: string;
        rollModeGroup?: string;
        rollModeBtn?: (active: boolean) => string;
        header?: string;
        textarea?: string;
        clearBtn?: string;
        diceRow?: string;
        diceBtn?: string;
        modGroup?: string;
        modBtn?: string;
        advGroup?: string;
        advBtn?: (active: boolean, type: 'normal' | 'adv' | 'dis') => string;
        sendBtn?: string;
        helpText?: string;
        button?: string;
        input?: string;
    };
    modal?: {
        overlay?: string;
        container?: string;
        header?: string;
        title?: string;
        body?: string;
        footer?: string;
        confirmBtn?: (isDanger?: boolean) => string;
        cancelBtn?: string;
        closeBtn?: string;
    };
    rollDialog?: {
        overlay?: string;
        container?: string;
        header?: string;
        title?: string;
        body?: string;
        inputGroup?: string;
        label?: string;
        input?: string;
        footer?: string;
        rollBtn?: (mode: 'normal' | 'adv' | 'dis') => string;
        closeBtn?: string;
        select?: string;
        selectArrow?: string;
    };
    loadingModal?: {
        overlay?: string;
        container?: string;
        spinner?: string;
        text?: string;
        subtext?: string;
    };
    globalChat?: {
        window?: string;
        header?: string;
        title?: string;
        diceWindow?: string;
        chatWindow?: string;
        toggleBtn?: (isOpen: boolean, isDice?: boolean) => string;
        closeBtn?: string;
    };
}

// ---------------------------------------------------------------------------
// SystemAdapter — the contract between modules and the platform
// ---------------------------------------------------------------------------

export interface SystemAdapter {
    // --- Identity ---
    systemId: string;

    // --- Required: core always calls these (pure projection, no client — ADR-0027) ---
    normalizeActorData(actor: FoundryActor): ActorSheetData;
    match(actor: FoundryActor): boolean;

    /**
     * Canonical Actor preparation entry point (ADR-0038). Optional during the
     * SDK 1.x migration so already-packaged modules can use the host's bounded
     * normalizeActorData + computeActorData compatibility bridge.
     */
    prepareActorData?(
        actor: FoundryActor,
        context: Readonly<ActorPreparationContext>,
    ): PreparedActorData;

    // --- Optional: core calls if present (all verified by runtime grep) ---
    initialize?(runtime: ModuleRuntime): Promise<void>;
    onWorldContextChanged?(next: Readonly<ModuleWorldSnapshot>, change: { keys: readonly string[]; recovery: boolean; packs?: readonly string[] }): Promise<void>;
    /**
     * Optional courtesy teardown on a world state transition (return-to-setup / shutdown,
     * ADR-0027 decision 22) — for state-saving, not a per-operation resource contract.
     * Called fire-and-forget as the active adapter is cleared.
     */
    dispose?(runtime: ModuleRuntime): void | Promise<void>;
    /** Read-only system data the adapter produces for the /system/data route; sources from its runtime. */
    getSystemData?(options?: { minimal?: boolean }): Promise<unknown>;
    /** Caller-safe replacement for publishing bootstrap caches to non-GMs. Never use privileged cached rows here. */
    getSystemDataForUser?(context: Pick<import('./runtime').ModuleRequestRuntime, 'compendium' | 'access' | 'world'> & { documents: import('./runtime').ReadonlyDocumentStore }): Promise<unknown>;
    getCompendiumPackConfig?(): CompendiumPackConfig;
    /** Build a dashboard projection from the current prepared Actor revision. */
    getActorCardData?(actor: PreparedActorData): ActorCardData;
    /** Return null for unsupported sources. Core supplies only caller-readable
     * original compendium data and rechecks authority after this optional hook. */
    prepareReferenceView?(context: Readonly<import('./referenceViews').CompendiumReferenceContext>,
        runtime: import('./referenceViews').CompendiumReferenceRuntime): Promise<import('./referenceViews').CompendiumReferenceModel | null>;

    /** Optional caller-bound display override. Null preserves the existing image.
     * Must not use the privileged initialize() runtime or mutate source data.
     */
    resolveDisplayArtwork?(context: Readonly<import('./displayArtwork').DisplayArtworkContext>,
        runtime: import('./displayArtwork').DisplayArtworkRuntime): Promise<import('./displayArtwork').DisplayArtworkResult | null>;
    computeActorData?(actor: ActorSheetData): Record<string, unknown>;
    categorizeItems?(actor: ActorSheetData): Record<string, FoundryItem[]>;
    /** Resolve a roll from the same prepared Actor revision used by cards and sheets. */
    getRollData?(actor: PreparedActorData, type: string, key: string, options?: RollDataOptions): RollData | null;
    /** Resolve initiative from the current prepared Actor revision. */
    getInitiativeFormula?(actor: PreparedActorData): string;
    validateUpdate?(path: string, value: unknown): boolean;
    // performAutomatedSequence + resolveActorNames removed (ADR-0027): automated rolls are a
    // module-authored route over req.runtime; name resolution flows through runtime.compendium.

    // --- Visual theming ---
    theme?: SystemThemeColors;
    componentStyles?: SystemComponentStyles;
}

// ---------------------------------------------------------------------------
// UI module manifest
// ---------------------------------------------------------------------------

export interface ModuleDashboardDialogProps {
    onClose: () => void;
}

export interface ModuleSettingsTabProps {
    /** Aborted before deselection, close or forced scope retirement. Never undoes a write. */
    signal: AbortSignal;
    /** Report local unsaved edits; clear only after a successful save or explicit discard. */
    onDirtyChange: (dirty: boolean) => void;
}

export interface ModuleSettingsTab {
    id: string;
    label: string;
    /** Visibility only; gm includes Assistants. Defaults to all. */
    audience?: 'all' | 'gm';
    load: () => Promise<{ default: ComponentType<ModuleSettingsTabProps> }>;
}

interface ModuleDashboardActionBase {
    /** Dashboard placement only. GM Tools is shown to GMs/Assistants; APIs retain their own authorization. Defaults to tools. */
    section?: 'tools' | 'gm';
    /** Stable, module-local action identifier. */
    id: string;
    label: string;
    description?: string;
}

export type ModuleDashboardAction = ModuleDashboardActionBase & (
    | { kind: 'tool'; toolId: string }
    | { kind: 'dialog'; dialog: () => Promise<{ default: ComponentType<ModuleDashboardDialogProps> }> }
);

export interface UIModuleManifest {
    /** Optional informational views of original Actor/Item compendium sources. */
    referenceViews?: Partial<Record<import('./referenceViews').CompendiumReferenceType, import('./referenceViews').CompendiumReferenceViewer>>;
    info: ModuleInfo;
    /** Client-owned presentation; callbacks must not cross the JSON status boundary. */
    theme?: SystemThemeColors;
    componentStyles?: SystemComponentStyles;
    sheet: () => Promise<{ default: unknown }>;
    /** Initiative presentation only; Core supplies formula, policy and callback. */
    rollModal?: () => Promise<{ default: ComponentType<InitiativeRollModalProps> }>;
    actorPage?: () => Promise<{ default: unknown }>;
    tools?: Record<string, () => Promise<{ default: unknown }>>;
    /** Core-rendered dashboard cards; module pages and dialogs retain their own presentation. */
    dashboardActions?: ModuleDashboardAction[];
    /** Module content in Core-themed settings panels. Use semantic controls; no module theme wrapper. */
    settingsTabs?: ModuleSettingsTab[];
    /**
     * Path(s) to CSS file(s) relative to the module root (e.g. "assets/styles.css"),
     * or an array of them. The platform injects each as a <link rel="stylesheet"> when the
     * module mounts, in declaration order. Each file must be present in the module's assets/
     * directory. Multiple stylesheets compose via the normal CSS cascade under the module's
     * `.sdk-module--<id>` scope root — they are never merged (ADR-0027 decision 36). The
     * package-time compiled Tailwind artifact (`assets/<id>.tailwind.css`, decision 37) is
     * loaded automatically and need not be listed here.
     */
    stylesheet?: string | string[];
}

export interface ModuleManifest extends UIModuleManifest {
    adapter: new () => SystemAdapter;
}
