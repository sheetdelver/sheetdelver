import type { AppConfig } from '@shared/interfaces';
import { logger } from '@shared/utils/logger';
import { getAdapter, getMatchingAdapter } from '@modules/registry/server';
import type {
    ActorDocument,
    ItemDocument,
    ActorCard,
    ActorRollPayload,
    ActorServiceClientLike,
} from '@server/shared/types/actors';
import type {
    ActorListPayload,
    ActorCardsPayload,
    ActorDetailPayload,
    ActorErrorPayload,
} from '@shared/contracts/actors';
import {
    DocumentOwnershipLevel,
    getActorOperationOwnership,
} from '@server/core/documents/primary/base/ownership';
import { userStore } from '@server/core/documents/primary/users/UserStore';
import { canReadNativePack } from '@server/core/documents/primary/base/nativePackPermissions';
import { parseDocumentUuid } from '@server/services/documents/DocumentResolver';
import { actorStore } from '@server/core/documents/primary/actors/ActorStore';
import { resolveCurrentSystemPresentation } from '@modules/registry/core/systemResolution';
import { normalizeActorCardStatuses } from '@shared/contracts/actorCardStatus';

import {
    preparedActorStore,
    PreparedActorUnavailableError,
} from '@server/core/documents/prepared/actors/PreparedActorStore';
import type { PreparedActorData } from '@shared/sdk';

interface ActorProjection extends ActorDetailPayload {
    foundryUrl?: string;
    systemId?: string;
    debugLevel?: number;
    derived?: Record<string, unknown>;
    categorizedItems?: Record<string, unknown>;
    img?: string;
    prototypeToken?: {
        texture?: {
            src?: string;
        };
    };
    [key: string]: unknown;
}

interface ActorRollData {
    formula?: string;
    label?: string;
    flags?: unknown;
    isAutomated?: boolean;
    [key: string]: unknown;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null;

/** Status labels may reveal private effects; LIMITED discovery is insufficient. */
export function canIncludeActorCardStatuses(enabled: unknown, userId: string | null | undefined, actorId: string): boolean {
    if (enabled !== true || !userId || !actorStore.isReady()) return false;
    const subject = userStore.createAccessSubject(userId);
    return Boolean(subject && actorStore.canReadDocument(actorId, subject, DocumentOwnershipLevel.OBSERVER));
}

export function buildActorCardProjection(
    actor: PreparedActorData,
    adapter: { getActorCardData?: (actor: PreparedActorData) => unknown } | null | undefined,
    statusesAllowed = false,
): ActorCard {
    const projected = adapter?.getActorCardData?.(actor);
    const card = isRecord(projected) ? projected : {};
    const projectedName = typeof card.name === 'string' && card.name.trim() ? card.name : null;
    const projectedImage = typeof card.img === 'string' && card.img.trim() ? card.img : null;
    const output = { ...card };
    delete output.statuses;
    const statuses = statusesAllowed ? normalizeActorCardStatuses(card.statuses) : [];

    // Identity belongs to the prepared Actor model. Modules may override its
    // presentation, but a partial system card must remain independently
    // refreshable when the dashboard receives an actorChanged invalidation.
    return {
        ...output,
        ...(statuses.length ? { statuses } : {}),
        name: projectedName ?? actor.name,
        img: projectedImage ?? actor.img,
    } as ActorCard;
}

interface ActorServiceDeps {
    normalizeActors: (actorList: ActorDocument[], client: ActorServiceClientLike) => Promise<ActorProjection[]>;
    getPreparedActor?: (actorId: string) => PreparedActorData;
    config: AppConfig;
}

export function createActorService(deps: ActorServiceDeps) {
    const getPreparedActor = deps.getPreparedActor
        ?? ((actorId: string) => preparedActorStore.getRequired(actorId));
    const statusesAllowed = (systemId: string, client: ActorServiceClientLike, actorId: string) => {
        return canIncludeActorCardStatuses(resolveCurrentSystemPresentation(systemId)?.info.dashboardStatus, client.userId, actorId);
    };

    // Dashboard list and card data are derived from the same actor list. Keep the
    // card projection here so `/api/actors` does not force a second actor read.
    const buildActorCards = (
        actors: ActorDocument[],
        adapter: { getActorCardData?: (actor: PreparedActorData) => unknown } | null | undefined,
        client: ActorServiceClientLike,
        systemId: string,
    ): ActorCardsPayload => {
        const cards: Record<string, ActorCard> = {};
        for (const actor of actors) {
            const id = actor._id || actor.id;
            if (!id) continue;
            try {
                cards[id] = buildActorCardProjection(getPreparedActor(id), adapter, statusesAllowed(systemId, client, id));
            } catch (error) {
                if (error instanceof PreparedActorUnavailableError) {
                    logger.warn('Core Service | Skipping unavailable prepared Actor card', {
                        actorId: id,
                        diagnostic: error.diagnostic?.message,
                    });
                    continue;
                }
                throw error;
            }
        }
        return cards;
    };

    const normalizeAvailableActors = async (
        actors: ActorDocument[],
        client: ActorServiceClientLike,
    ): Promise<ActorProjection[]> => {
        const projected = await Promise.all(actors.map(async (actor) => {
            const actorId = actor._id || actor.id;
            try {
                return (await deps.normalizeActors([actor], client))[0] ?? null;
            } catch (error) {
                if (error instanceof PreparedActorUnavailableError) {
                    logger.warn('Core Service | Skipping unavailable prepared Actor projection', {
                        actorId,
                        diagnostic: error.diagnostic?.message,
                    });
                    return null;
                }
                throw error;
            }
        }));
        return projected.filter((actor): actor is ActorProjection => actor !== null);
    };

    // Actor list projection: owned/read-only partition + normalized payload.
    const listActors = async (client: ActorServiceClientLike): Promise<ActorListPayload> => {
        const systemInfo = await client.getSystem();
        const adapter = await getAdapter(systemInfo.id.toLowerCase());
        if (!adapter) throw new Error(`Adapter for ${systemInfo.id} not found`);

        const rawActors = await client.getActors();
        const currentUserId = client.userId;

        const actorTypes = new Set(rawActors.map((a) => a.type));
        const actorFolders = new Set(rawActors.map((a) => a.folder).filter(Boolean));
        logger.info(`Core Service | Actor types found: ${Array.from(actorTypes).join(', ')}`);
        logger.info(`Core Service | Actor folders found: ${Array.from(actorFolders).join(', ')}`);

        const subject = userStore.createAccessSubject(currentUserId);
        const permissionFor = (actor: ActorDocument) => {
            if (subject) return getActorOperationOwnership(actor.ownership, subject);
            const explicit = currentUserId ? actor.ownership?.[currentUserId] : undefined;
            return explicit ?? actor.ownership?.default ?? DocumentOwnershipLevel.NONE;
        };

        const owned = rawActors.filter((actor) => permissionFor(actor) >= DocumentOwnershipLevel.OWNER);

        const observable = rawActors.filter((a) => {
            const isOwned = owned.includes(a);
            if (isOwned) return false;

            // Full read-only actor DTOs require OBSERVER. LIMITED actors are
            // represented only by adapter-produced cards below.
            const isObservable = permissionFor(a) >= DocumentOwnershipLevel.OBSERVER;
            const actorType = (a.type || '').toLowerCase();
            const isNPC = actorType === 'npc' || actorType === 'monster' || actorType === 'vehicle';

            return isObservable && !isNPC;
        });

        const ownedCharacters = owned.filter((a) => {
            const actorType = (a.type || '').toLowerCase();
            const isNPC = actorType === 'npc' || actorType === 'monster' || actorType === 'vehicle';
            return !isNPC;
        });

        logger.info(`Core Service | Filtered actors - Owned: ${ownedCharacters.length}, Observable: ${observable.length}, Total raw: ${rawActors.length}`);

        const [preparedOwned, preparedReadOnly] = await Promise.all([
            normalizeAvailableActors(ownedCharacters, client),
            normalizeAvailableActors(observable, client),
        ]);
        return {
            actors: preparedOwned,
            ownedActors: preparedOwned,
            readOnlyActors: preparedReadOnly,
            // LIMITED actors may contribute only the adapter-owned card projection.
            // Recheck visibility here so alternate clients cannot project hidden cache rows.
            actorCards: buildActorCards(rawActors.filter((a) => {
                const actorType = (a.type || '').toLowerCase();
                const isNPC = actorType === 'npc' || actorType === 'monster' || actorType === 'vehicle';
                return permissionFor(a) >= DocumentOwnershipLevel.LIMITED && !isNPC;
            }), adapter, client, systemInfo.id),
            system: systemInfo.id
        };
    };

    // Actor card projections used by dashboard card views.
    const getActorCards = async (client: ActorServiceClientLike): Promise<ActorCardsPayload> => {
        const systemInfo = await client.getSystem();
        const adapter = await getAdapter(systemInfo.id.toLowerCase());
        return buildActorCards(await client.getActors(), adapter, client, systemInfo.id);
    };

    const getActorCardById = async (
        client: ActorServiceClientLike,
        actorId: string
    ): Promise<ActorCard | ActorErrorPayload | Record<string, never>> => {
        const actor = await client.getActorCardSource(actorId);
        if (!actor || actor.error) {
            return {
                error: actor?.error || 'Actor not found',
                status: actor?.error ? 503 : 404
            };
        }

        const systemInfo = await client.getSystem();
        const adapter = await getAdapter(systemInfo.id.toLowerCase());
        const preparedActorId = actor._id || actor.id || actorId;
        return buildActorCardProjection(getPreparedActor(preparedActorId), adapter, statusesAllowed(systemInfo.id, client, preparedActorId));
    };

    // Actor detail resolver: source authorization + prepared projection + UUID resolution.
    const getActorById = async (
        client: ActorServiceClientLike,
        actorId: string
    ): Promise<ActorDetailPayload | ActorErrorPayload> => {
        const actor = await client.getActor(actorId);
        if (!actor || actor.error) {
            return {
                error: actor?.error || 'Actor not found',
                status: actor?.error ? 503 : 404
            };
        }

        const preparedActor = getPreparedActor(actorId);

        const { compendiumStore } = await import('@core/compendium');

        // Per ADR-0021, compendium UUID name resolution comes from declared
        // pack rows held in CompendiumStore. UUIDs whose pack is undeclared,
        // not pre-filed, or not yet hydrated stay unresolved (no live
        // fallback to Foundry).
        const referenceLabels: Record<string, string> = {};
        const collectLabels = (obj: unknown): void => {
            if (typeof obj === 'string') {
                if (obj.startsWith('Compendium.')) {
                    const parsed = parseDocumentUuid(obj);
                    const lookup = compendiumStore.findIndexEntry(obj);
                    if (parsed?.kind === 'compendium' && client.userId
                        && canReadNativePack(client.userId, parsed.packId) && typeof lookup?.entry.name === 'string') {
                        referenceLabels[obj] = lookup.entry.name;
                    }
                }
                return;
            }
            if (Array.isArray(obj)) { obj.forEach(collectLabels); return; }
            if (isRecord(obj)) {
                Object.values(obj).forEach(collectLabels);
            }
        };
        let resolvedActor = { ...preparedActor, referenceLabels } as ActorProjection;

        const systemInfo = await client.getSystem();
        const adapter = await getAdapter(systemInfo.id.toLowerCase())
            ?? await getMatchingAdapter(resolvedActor as ActorDocument);

        if (!adapter) throw new Error(`Adapter for ${systemInfo.id} not found`);
        const currentActor = await client.getActor(actorId);
        if (!currentActor || currentActor.error) return { error: 'Actor access changed', status: 403 };
        resolvedActor = { ...getPreparedActor(actorId), referenceLabels } as ActorProjection;
        collectLabels(resolvedActor);

        if (resolvedActor.img) {
            resolvedActor.img = client.resolveUrl(resolvedActor.img);
        }
        if (resolvedActor.prototypeToken?.texture?.src) {
            resolvedActor.prototypeToken.texture.src = client.resolveUrl(resolvedActor.prototypeToken.texture.src);
        }

        return {
            ...resolvedActor,
            worldContextRevision: preparedActorStore.getEntry(actorId)?.contextRevision,
            foundryUrl: client.url,
            systemId: adapter.systemId,
            // The Foundry system ID is always the real game system regardless of
            // whether that system's module is enabled. The client
            // uses this to stay subscribed to moduleStateChanged events even when
            // the module is disabled and systemId falls back to 'generic'.
            foundrySystemId: systemInfo.id.toLowerCase(),
            debugLevel: deps.config.debug?.level ?? 1
        };
    };

    // Actor write operations and item mutation helpers.
    const createActor = async (client: ActorServiceClientLike, actorData: Record<string, unknown>) => {
        if (actorData.items && Array.isArray(actorData.items)) {
            actorData.items.forEach((item: ItemDocument) => {
                if (item.effects && Array.isArray(item.effects)) {
                    if (item.effects.length > 0 && typeof item.effects[0] === 'string') {
                        logger.warn(`Core Service | Clearing invalid string effects for ${item.name} during creation`);
                        item.effects = [];
                    }
                }

                if (item.system) {
                    for (const key of Object.keys(item.system)) {
                        if (Array.isArray(item.system[key]) && (item.system[key].length === 0 || typeof item.system[key][0] === 'string')) {
                            delete item.system[key];
                        }
                    }
                }
            });
        }

        logger.debug('Core Service | Create Actor:', actorData);
        const newActor = await client.createActor(actorData) as ActorDocument | null | undefined;
        if (!newActor) throw new Error('Failed to create actor');

        return { success: true, id: newActor._id || newActor.id, actor: newActor };
    };

    const deleteActor = async (client: ActorServiceClientLike, actorId: string) => {
        await client.deleteActor(actorId);
        return { success: true };
    };

    const updateActor = async (client: ActorServiceClientLike, actorId: string, payload: Record<string, unknown>) => {
        const result = await client.updateActor(actorId, payload);
        return { success: true, result };
    };

    // Roll orchestration with adapter-aware automated sequence fallback.
    const rollActor = async (client: ActorServiceClientLike, actorId: string, payload: ActorRollPayload) => {
        const { type, key, options } = payload;
        const sourceActor = await client.getActor(actorId);
        if (!sourceActor || sourceActor.error) {
            return {
                error: sourceActor?.error || 'Actor not found',
                status: sourceActor?.error ? 503 : 404,
            };
        }

        const actor = getPreparedActor(actorId);

        const systemInfo = await client.getSystem();
        const adapter = await getAdapter(systemInfo.id.toLowerCase());
        if (!adapter) throw new Error(`Adapter ${systemInfo.id} not found`);

        if (type === 'use-item') {
            let itemId = key;
            const isId = actor.items?.some((i) => (i._id || i.id) === key);
            if (!isId) {
                const allItems = [
                    ...(actor.items || []),
                    ...(actor.categorizedItems?.feats || []),
                    ...(actor.categorizedItems?.uncategorized || [])
                ];
                const found = allItems.find((i) => i.name === key);
                const foundId = found?._id
                    || (typeof found?.id === 'string' ? found.id : undefined);
                if (foundId) itemId = foundId;
            }
            if (!itemId) throw new Error('Could not resolve item id');
            const result = await client.useItem(actorId, itemId);
            return { success: true, result };
        }

        let rollData: ActorRollData | undefined;
        if (type === 'formula') {
            rollData = { formula: key, label: 'Custom Roll' };
        } else if (adapter.getRollData) {
            rollData = adapter.getRollData(actor as any, type, key, options) as ActorRollData;
        }

        if (!rollData) throw new Error('Cannot determine roll formula');

        // performAutomatedSequence was removed from the adapter contract (ADR-0027):
        // automated multi-roll sequences are now a module-authored route over req.runtime
        // (rolls.roll + documents + parseRollResult), not a core-invoked adapter hook.

        if (!rollData.formula) {
            throw new Error(`No roll formula for type "${type}" key "${key}"`);
        }
        const rollLabel = rollData.label || 'Roll';

        const speaker = options?.speaker || {
            actor: actor._id || actor.id,
            alias: actor.name
        };

        const result = await client.roll(rollData.formula, rollLabel, {
            rollMode: options?.rollMode,
            speaker,
            flags: rollData.flags
        });

        return { success: true, result, label: rollLabel };
    };

    const createActorItem = async (client: ActorServiceClientLike, actorId: string, payload: Record<string, unknown>) => {
        const newItemId = await client.createActorItem(actorId, payload);
        return { success: true, id: newItemId };
    };

    const updateActorItem = async (client: ActorServiceClientLike, actorId: string, payload: Record<string, unknown>) => {
        await client.updateActorItem(actorId, payload);
        return { success: true };
    };

    const deleteActorItem = async (client: ActorServiceClientLike, actorId: string, itemId: string) => {
        if (!itemId) return { success: false, error: 'Missing itemId', status: 400 };
        await client.deleteActorItem(actorId, itemId);
        return { success: true };
    };

    // Unified update splitter for mixed actor/item patch payloads.
    const updateActorAndItems = async (client: ActorServiceClientLike, actorId: string, body: Record<string, unknown>) => {
        const actorUpdates: Record<string, unknown> = {};
        const itemUpdates: Map<string, Record<string, unknown>> = new Map();

        let updatesToProcess: Record<string, unknown> = {};
        if (body.path !== undefined && body.value !== undefined) {
            updatesToProcess[String(body.path)] = body.value;
        } else {
            updatesToProcess = body;
        }

        for (const [path, value] of Object.entries(updatesToProcess)) {
            if (path.startsWith('items.')) {
                const parts = path.split('.');
                if (parts.length >= 2) {
                    const itemId = parts[1];
                    const itemProp = parts.slice(2).join('.');
                    if (itemProp) {
                        if (!itemUpdates.has(itemId)) itemUpdates.set(itemId, {});
                        itemUpdates.get(itemId)![itemProp] = value;
                    }
                }
            } else {
                actorUpdates[path] = value;
            }
        }

        for (const [itemId, updates] of itemUpdates.entries()) {
            logger.debug(`Core Service | Routing update to item ${itemId}: ${JSON.stringify(updates)}`);
            await client.updateActorItem(actorId, { _id: itemId, ...updates });
        }

        if (Object.keys(actorUpdates).length > 0) {
            await client.updateActor(actorId, actorUpdates);
        }

        return { success: true };
    };

    return {
        listActors,
        getActorCards,
        getActorCardById,
        getActorById,
        createActor,
        deleteActor,
        updateActor,
        rollActor,
        createActorItem,
        updateActorItem,
        deleteActorItem,
        updateActorAndItems
    };
}
