import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { settingStore, type SettingStore } from '@server/core/documents/primary/settings/SettingStore';
import { freezeWorldValue, isWorldValue, validateWorldSettings, type ModuleWorldContext, type ModuleWorldSnapshot,
    type ModuleWorldIdentity, type WorldClockSnapshot, type WorldSettingDeclaration, type WorldSettingResult } from '@shared/sdk/world';
import { resolveModuleCompatibility } from '@modules/registry/lifecycle/compatibilityResolver';
import { compendiumStore } from '@server/core/compendium/CompendiumStore';
import { FoundryPackageService } from './FoundryPackageService';
import type { GameData } from '@server/core/world/types';
import { SdkError } from '@shared/sdk/errors';

export function versionMatches(version: string, range: string): boolean {
    return resolveModuleCompatibility({ coreVersion: version, requiredCoreVersion: range, providedApiContracts: {} }).compatible;
}

/** Cloned immutable snapshots, never raw Setting rows. Epoch handles retire on configure/clear. */
export class ModuleWorldContextService extends EventEmitter {
    private declarations: WorldSettingDeclaration[] = [];
    private current: Readonly<ModuleWorldSnapshot> | null = null;
    private epoch = 0;
    private revision = 0;
    private accessFingerprint = '';
    private suspended = true;
    private clockEpoch = 0;
    readonly packages: FoundryPackageService;
    constructor(private readonly store: SettingStore = settingStore) { super(); this.packages = new FoundryPackageService(store); }
    configure(instanceUrl: string, identity: Omit<ModuleWorldIdentity, 'instanceId' | 'contextRevision'>,
        declarations: WorldSettingDeclaration[] = [], packages?: Pick<GameData, 'world' | 'system' | 'modules'>): void {
        const errors = validateWorldSettings(declarations, [identity.systemId]);
        if (errors.length) throw new Error(errors.join('; '));
        if (!this.current || this.current.identity.worldId !== identity.worldId
            || this.current.identity.systemId !== identity.systemId || this.current.identity.runtimeEpoch !== identity.runtimeEpoch) this.epoch += 1;
        this.declarations = structuredClone(declarations);
        this.suspended = false;
        this.clockEpoch++;
        this.accessFingerprint = this.packAccessFingerprint();
        this.current = freezeWorldValue({ identity: { ...identity,
            instanceId: createHash('sha256').update(new URL(instanceUrl).origin + new URL(instanceUrl).pathname).digest('hex'),
            contextRevision: ++this.revision }, settings: this.resolve(identity.systemVersion) });
        this.packages.configure(instanceUrl, packages, this.epoch);
    }
    clear(): void { this.epoch += 1; this.suspended = true; this.current = null; this.declarations = []; this.packages.clear(); }
    touchDependencies(): void {
        if (!this.current) throw new Error('World context unavailable');
        this.current = freezeWorldValue({ ...this.current, identity: { ...this.current.identity, contextRevision: ++this.revision } });
    }
    markUnavailable(): void {
        this.suspended = true;
        this.clockEpoch++;
        if (!this.current) return;
        this.packages.suspend();
        this.current = freezeWorldValue({ identity: { ...this.current.identity, contextRevision: ++this.revision },
            settings: Object.fromEntries(this.declarations.map(row => [row.key, { status: 'unavailable' as const, reason: 'not-ready' as const }])) });
    }
    refresh(): { changedKeys: string[]; affectsPreparation: boolean; dependenciesChanged: boolean } {
        if (!this.current) throw new Error('World context unavailable');
        const settings = this.resolve(this.current.identity.systemVersion);
        const changedKeys = Object.keys(settings).filter(key => JSON.stringify(settings[key]) !== JSON.stringify(this.current!.settings[key]));
        const fingerprint = this.packAccessFingerprint();
        const dependenciesChanged = fingerprint !== this.accessFingerprint;
        this.accessFingerprint = fingerprint;
        if (changedKeys.length || dependenciesChanged) {
            this.current = freezeWorldValue({ identity: { ...this.current.identity, contextRevision: ++this.revision }, settings });
        }
        return { changedKeys, dependenciesChanged, affectsPreparation: this.declarations.some(row => row.affectsPreparation && changedKeys.includes(row.key)) };
    }
    snapshot(): Readonly<ModuleWorldSnapshot> {
        if (!this.current) throw new SdkError('not_ready', 'World context unavailable');
        return this.current;
    }
    private clockSnapshot(): Readonly<WorldClockSnapshot> {
        if (!this.current || this.suspended || !this.store.isReconciled()) return Object.freeze({ status: 'unavailable', reason: 'not-ready' });
        if (!this.store.hasWorldKey('core.time')) return Object.freeze({ status: 'unavailable', reason: 'not-observed' });
        const seconds = this.store.getValueByKey('core.time');
        if (typeof seconds !== 'number' || !Number.isSafeInteger(seconds)) return Object.freeze({ status: 'unavailable', reason: 'invalid-value' });
        const identity = this.current.identity;
        const revision = createHash('sha256').update(JSON.stringify([identity.instanceId, identity.worldId,
            identity.runtimeEpoch, this.epoch, this.clockEpoch, this.store.getWorldKeysRevision(['core.time'])])).digest('hex');
        return Object.freeze({ status: 'ready', seconds, revision });
    }
    handle(): ModuleWorldContext {
        const epoch = this.epoch;
        const snapshot = () => {
            if (epoch !== this.epoch) throw new SdkError('conflict', 'World context retired; refresh before another action');
            return this.snapshot();
        };
        const readClock = () => { snapshot(); return this.clockSnapshot(); };
        return Object.freeze({ snapshot, clock: Object.freeze({ snapshot: readClock, assertRevision: (revision: string) => {
            const clock = readClock();
            if (clock.status !== 'ready') throw new SdkError('not_ready', 'World time unavailable; refresh before this action');
            if (clock.revision !== revision) throw new SdkError('conflict', 'World time changed; refresh this action');
        } }), settings: Object.freeze({ get: (key: string) => snapshot().settings[key]
            ?? Object.freeze({ status: 'unavailable' as const, reason: 'undeclared' as const }) }),
        assertRevision: (revision: number) => {
            if (snapshot().identity.contextRevision !== revision) throw new SdkError('conflict', 'World context changed; refresh this action');
        } });
    }
    project(role: number): Readonly<ModuleWorldSnapshot> {
        const snapshot = this.snapshot();
        const settings = Object.fromEntries(this.declarations.filter(row => row.exposure === 'authenticated'
            || row.exposure === 'gm' && role >= 3).map(row => [row.key, snapshot.settings[row.key]]));
        return freezeWorldValue({ identity: { ...snapshot.identity }, settings: structuredClone(settings) });
    }
    publish(changedKeys: string[]): void { this.emit('changed', { revision: this.snapshot().identity.contextRevision,
        keys: this.declarations.filter(row => row.exposure !== 'server' && changedKeys.includes(row.key))
            .map(row => ({ key: row.key, exposure: row.exposure })) }); }
    /** Private dependency evidence only. Never project native ownership maps or
     * Setting rows. Deletion/reset and unchanged rule settings still retire data. */
    private packAccessFingerprint(): string {
        const config = this.store.getValueByKey('core.compendiumConfiguration');
        const configured = config && typeof config === 'object' && !Array.isArray(config)
            ? Object.entries(config).sort(([a], [b]) => a.localeCompare(b)).map(([id, row]) => [id,
                row && typeof row === 'object' ? (row as Record<string, unknown>).ownership : 'invalid']) : config;
        const metadata = compendiumStore.listPackMetadata().map(row => [row.id, row.ownership]).sort(([a], [b]) => String(a).localeCompare(String(b)));
        return createHash('sha256').update(JSON.stringify([this.store.isReady(), configured, metadata])).digest('hex');
    }
    private resolve(version: string): Record<string, WorldSettingResult> {
        return Object.fromEntries(this.declarations.map(row => {
            let result: WorldSettingResult;
            if (!this.store.isReady()) result = { status: 'unavailable', reason: 'not-ready' };
            else if (!versionMatches(version, row.systemVersion)) result = { status: 'unavailable', reason: 'unsupported-version' };
            else if (this.store.hasWorldKey(row.key)) {
                const value = this.store.getValueByKey(row.key);
                result = isWorldValue(value, row.schema) ? { status: 'world', value: structuredClone(value) }
                    : { status: 'unavailable', reason: 'invalid-value' };
            } else result = row.default && versionMatches(version, row.default.systemVersion)
                ? { status: 'registered-default', value: structuredClone(row.default.value) }
                : { status: 'unavailable', reason: 'unknown-default' };
            return [row.key, result];
        }));
    }
}
export const moduleWorldContext = new ModuleWorldContextService();
