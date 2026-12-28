import { run as runModuleLifecycleRecovery } from './modules/module-lifecycle-recovery.test';
import { run as runNativeVersions } from './modules/native-versions.test';
import { run as runMaintenanceNavigation } from './security/maintenance-navigation.test';
import path from 'node:path';
import { resolveDataDir, initDataDir } from '../../server/core/paths';

// ── utils ────────────────────────────────────────────────────────────────────
import { run as runFoundryUrl } from './utils/foundry-url.test';

// ── runtime ──────────────────────────────────────────────────────────────────
import { run as runFullStackRestart } from './runtime/full-stack-restart.test';
import { run as runNextDevHmr } from './runtime/next-dev-hmr.test';
import { run as runModuleUIRegistry } from './runtime/module-ui-registry.test';
import { run as runManagedBootstrap } from './runtime/managed-bootstrap.test';
import { run as runServerFileLogger } from './observability/server-file-logger.test';

// ── documentation ─────────────────────────────────────────────────────────────
import { run as runAdrMetadata } from './docs/adr-metadata.test';

// ── security ──────────────────────────────────────────────────────────────────
import { run as runSensitiveFilePermissions } from './security/sensitive-file-permissions.test';
import { run as runSafeHtml } from './security/safe-html.test';
import { run as runBrowserSecurity } from './security/browser-security.test';
import { run as runFoundrySessionStore } from './security/foundry-session-store.test';
import { run as runExternalSecret } from './security/external-secret.test';
import { run as runModulePathSecurity } from './security/module-path-security.test';
import { run as runLoginSecurity } from './session/session-manager-login.test';
import { run as runAdminStatusAuth } from './admin/admin-status-auth.test';
import { run as runRequestSecurity } from './security/request-security.test';
import { run as runSocketConnectionPolicy } from './security/socket-connection-policy.test';
import { run as runInstrumentationRuntime } from './security/instrumentation-runtime.test';
import { run as runAdminClientAddress } from './security/admin-client-address.test';
import { run as runAuthenticateSession } from './security/authenticate-session.test';
import { run as runCiWorkflowSecurity } from './security/ci-workflow-security.test';
import { run as runCiDataFixture } from './security/ci-data-fixture.test';
import { run as runRollFormulaSecurity } from './security/roll-formula-security.test';
import { run as runFoundryDieRules } from './security/foundry-die-rules.test';

// ── releases ──────────────────────────────────────────────────────────────────
import { run as runReleaseMetadata } from './releases/release-metadata.test';
import { run as runReleasePublish } from './releases/tag-release-publish.test';
import { run as runLocalReleaseTag } from './releases/tag-release.test';

// ── services ──────────────────────────────────────────────────────────────────
import { run as runPlayerLoginLimiter } from './services/player-login-limiter.test';
import { run as runStatusSanitize } from './services/status-sanitize.test';
import { run as runLocalhostPolicy } from './services/localhost-policy.test';
import { run as runAuthStatusSmoke } from './services/auth-status-smoke.test';
import { run as runChatService } from './services/chat-service.test';
import { run as runSyncTokenService } from './services/sync-token-service.test';
import { run as runEngagementService } from './services/engagement-service.test';
import { run as runStatusCompatibility } from './services/status-compatibility.test';
import { run as runDebugService } from './services/debug-service.test';
import { run as runUtilityService } from './services/utility-service.test';
import { run as runSystemService } from './services/system-service.test';

// ── client ───────────────────────────────────────────────────────────────────
import { run as runClientUnitTests } from './client/run';

// ── Foundry user connections ─────────────────────────────────────────────────
import { run as runFoundryUserConnectionRestore } from './session/session-manager-restore.test';

// ── sockets ───────────────────────────────────────────────────────────────────
import { run as runRealtimeBroadcaster } from './sockets/realtime-broadcaster.test';
import { run as runAppSocketGateway } from './sockets/app-socket-gateway.test';
import { run as runClientSocketTransport } from './sockets/client-socket-transport.test';
import { run as runDisconnectDiagnostics } from './sockets/disconnect-diagnostics.test';
import { run as runCoreSocketPackScope } from './sockets/core-socket-pack-scope.test';
import { run as runCoreSocketRecovery } from './sockets/core-socket-recovery.test';
import { run as runFoundryDocumentResponseNormalizer } from './sockets/foundry-document-response-normalizer.test';
import { run as runDocumentSynchronizationCharacterization } from './sockets/document-synchronization-characterization.test';
import { run as runFoundryPersistenceIngress } from './sockets/foundry-persistence-ingress.test';
import { run as runSocketImportBoundary } from './sockets/socket-import-boundary.test';

// ── actors ────────────────────────────────────────────────────────────────────
import { run as runActorCombatSmoke } from './actors/actor-combat-smoke.test';
import { run as runActorStore } from './actors/actor-store.test';
import { run as runPreparedActorStore } from './actors/prepared-actor-store.test';
import { run as runActorNormalization } from './actors/actor-normalization.test';

// ── combat ────────────────────────────────────────────────────────────────────
import { run as runCombatStore } from './combat/combat-store.test';
import { run as runCombatEncounterReadModel } from './combat/combat-encounter-read-model.test';
import { run as runCombatTrackerProjection } from './combat/combat-tracker-projection.test';
import { run as runCombatManager } from './combat/combat-manager.test';
import { run as runNativeCombatPermissions } from './combat/native-combat-permissions.test';
import { run as runAssistantCombatManager } from './combat/assistant-combat-manager.test';
import { run as runCombatStatPreferences } from './combat/combat-stat-preferences.test';

// ── documents ─────────────────────────────────────────────────────────────────
import { run as runPrimaryDocumentBase } from './documents/primary-document-base.test';
import { run as runChatMessageStore } from './documents/chat-message-store.test';
import { run as runFolderStore } from './documents/folder-store.test';
import { run as runUserStore } from './documents/user-store.test';
import { run as runJournalSmoke } from './documents/journal-smoke.test';
import { run as runJournalStore } from './documents/journal-store.test';
import { run as runItemStore } from './documents/item-store.test';
import { run as runRollTableStore } from './documents/roll-table-store.test';
import { run as runMacroStore } from './documents/macro-store.test';
import { run as runPlaylistStore } from './documents/playlist-store.test';
import { run as runCardsStore } from './documents/cards-store.test';
import { run as runStubStores } from './documents/stub-stores.test';
import { run as runSettingStore } from './documents/setting-store.test';
import { run as runSceneStore } from './documents/scene-store.test';
import { run as runSharedContentStore } from './documents/shared-content-store.test';
import { run as runSharedJournalView } from './documents/shared-journal-view.test';
import { run as runDocumentResolver } from './documents/document-resolver.test';

// ── routing ───────────────────────────────────────────────────────────────────
import { run as runModifyDocumentRouter } from './routing/modify-document-router.test';
import { run as runOwnershipHelpers } from './routing/ownership.test';
import { run as runRouteOwnershipThresholds } from './routing/route-ownership-thresholds.test';
import { run as runCombatRoutePreflight } from './routing/combat-route-preflight.test';
import { run as runActorMutationOutcomes } from './routing/actor-mutation-outcomes.test';
import { run as runDebugUtilityRoutes } from './routing/debug-utility-routes.test';
import { run as runAdminSystemModuleRoutes } from './routing/admin-system-module-routes.test';

// ── compendium ────────────────────────────────────────────────────────────────
import { run as runCompendiumStore } from './compendium/compendium-store.test';
import { run as runCompendiumService } from './compendium/compendium-service.test';
import { run as runCompendiumAvailability } from './compendium/compendium-availability.test';
import { run as runCompendiumSelections } from './compendium/compendium-selections.test';
import { run as runCompendiumSelectionIntegration } from './compendium/compendium-selection-integration.test';
import { run as runCompendiumHydrate } from './compendium/compendium-hydrate.test';
import { run as runModuleContextCompendiumPacks } from './compendium/module-context-compendium-packs.test';

// ── world ─────────────────────────────────────────────────────────────────────
import { run as runWorldStateStore } from './world/world-state-store.test';
import { run as runWorldLifecycleStore } from './world/world-lifecycle-store.test';
import { run as runFoundryVersionCompatibility } from './world/foundry-version-compatibility.test';
import { run as runWorldBootstrapper } from './world/world-bootstrapper.test';
import { run as runWorldTransportController } from './world/world-transport-controller.test';
import { run as runModuleWorldMigrations } from './world/module-world-migrations.test';
import { run as runCompendiumReference } from './world/compendium-reference.test';
import { run as runDisplayArtwork } from './world/display-artwork.test';
import { run as runFoundryPackages } from './world/foundry-packages.test';
import { run as runOrphanTokenCleanup } from './world/orphan-token-cleanup.test';
import { run as runMigrationCompatibilityCache } from './world/migration-compatibility-cache.test';
import { run as runMigrationSourceInputs } from './modules/migration-source-inputs.test';

// ── admin ─────────────────────────────────────────────────────────────────────
import { run as runAdminCredentialStore } from './admin/admin-credential-store.test';
import { run as runAdminSessionService } from './admin/admin-session-service.test';
import { run as runAdminAuthMiddleware } from './admin/admin-auth-middleware.test';
import { run as runAdminCsrfMiddleware } from './admin/admin-csrf-middleware.test';
import { run as runAdminRateLimiter } from './admin/admin-rate-limiter.test';
import { run as runAdminAuditLog } from './admin/admin-audit-log.test';
import { run as runSourceProfileRedaction } from './admin/source-profile-redaction.test';
import { run as runAdminOneTimeCredentialStore } from './admin/admin-one-time-credential-store.test';
import { run as runAdminImportWorlds } from './admin/admin-import-worlds.test';

// ── modules ───────────────────────────────────────────────────────────────────
import { run as runModuleProxyMatcher } from './modules/module-proxy-matcher.test';
import { run as runModuleLifecycleState } from './modules/module-lifecycle-state.test';
import { run as runModuleManifestValidation } from './modules/module-manifest-validation.test';
import { run as runNativeSystemResolution } from './modules/native-system-resolution.test';
import { run as runSystemRequirements } from './modules/system-requirements.test';
import { run as runModuleArtifactHealth } from './modules/module-artifact-health.test';
import { run as runModuleUiHealthReport } from './modules/module-ui-health-report.test';
import { run as runModuleUiSourceResolution } from './modules/module-ui-source-resolution.test';
import { run as runModuleUiRewrite } from './modules/module-ui-rewrite.test';
import { run as runModuleRegistryManager } from './modules/module-registry-manager.test';
import { run as runModuleLifecycleTransitions } from './modules/module-lifecycle-transitions.test';
import { run as runModuleManagerOperations } from './modules/module-manager-operations.test';
import { run as runModuleManagerGovernance } from './modules/module-manager-governance.test';
import { run as runModulePolicyConfig } from './modules/module-policy-config.test';
import { run as runModuleTrustPolicy } from './modules/module-trust-policy.test';
import { run as runModuleArtifactVerification } from './modules/module-artifact-verification.test';
import { run as runModulePermissionPolicy } from './modules/module-permission-policy.test';
import { run as runModuleCompatibilityResolver } from './modules/module-compatibility-resolver.test';
import { run as runModuleCompatibilityMatrix } from './modules/module-compatibility-matrix.test';
import { run as runModuleCompatibilityLifecycleIntegration } from './modules/module-compatibility-lifecycle-integration.test';
import { run as runModuleArchiveTransaction } from './modules/module-archive-transaction.test';
import { run as runModuleArchiveOperations } from './modules/module-archive-operations.test';
import { run as runIncompatibleManagedUpgrade } from './modules/incompatible-managed-upgrade.test';
import { run as runPublicDistributionClient } from './modules/public-distribution-client.test';
import { run as runPublicReleaseOperations } from './modules/public-release-operations.test';
import { run as runPublicCatalogService } from './modules/public-catalog-service.test';
import { run as runPublicCatalogProfiles } from './modules/public-catalog-profiles.test';
import { run as runModuleIndexModel } from './modules/module-index-model.test';
import { run as runModuleReleaseManifest } from './modules/module-release-manifest.test';
import { run as runModuleReleaseHistory } from './modules/module-release-history.test';
import { run as runModuleSourceAdapters } from './modules/module-source-adapters.test';
import { run as runModuleManagerDryRun } from './modules/module-manager-dry-run.test';
import { run as runModuleManagerTelemetry } from './modules/module-manager-telemetry.test';
import { run as runModuleInitScaffold } from './modules/module-init-scaffold.test';

// ── sdk ───────────────────────────────────────────────────────────────────────
import { run as runChatCardContract } from './sdk/chat-card.test';
import { run as runSdkIntegrity } from './sdk/sdk-integrity.test';
import { run as runEffectIdCreation } from './sdk/effect-id-creation.test';
import { run as runWorldClock } from './sdk/world-clock.test';
import { run as runActorCardStatus } from './actors/actor-card-status.test';
import { run as runModuleDocumentStore } from './sdk/module-document-store.test';
import { run as runModuleDataStore } from './sdk/module-datastore.test';
import { run as runSdkContract } from './sdk/contract.test';

async function runAllUnitTests() {
    // Initialize test data directory before running any tests
    const fs = await import('node:fs');
    const testDataDir = path.join(process.cwd(), 'temp', 'test-data');
    if (fs.existsSync(testDataDir)) {
        fs.rmSync(testDataDir, { recursive: true, force: true });
    }
    process.env.SHEET_DELVER_DATA = testDataDir;
    initDataDir(resolveDataDir(['--data-dir', testDataDir]));

    runFoundryUrl();
    runNativeVersions();
    runFullStackRestart();
    runNextDevHmr();
    runMaintenanceNavigation();
    runManagedBootstrap();
    await runModuleUIRegistry();
    runServerFileLogger();
    runAdrMetadata();
    await runSensitiveFilePermissions();
    runSafeHtml();
    runBrowserSecurity();
    await runFoundrySessionStore();
    runExternalSecret();
    runModulePathSecurity();
    await runRequestSecurity();
    await runAdminStatusAuth();
    await runLoginSecurity();
    runSocketConnectionPolicy();
    runAdminClientAddress();
    await runInstrumentationRuntime();
    await runAuthenticateSession();
    runCiWorkflowSecurity();
    runCiDataFixture();
    await runRollFormulaSecurity();
    await runFoundryDieRules();
    runReleaseMetadata();
    await runLocalReleaseTag();
    await runReleasePublish();
    runStatusSanitize();
    await runPlayerLoginLimiter();
    runLocalhostPolicy();
    runSyncTokenService();
    await runEngagementService();
    await runStatusCompatibility();
    await runDebugService();
    await runUtilityService();
    await runSystemService();
    await runClientUnitTests();
    await runFoundryUserConnectionRestore();
    await runAuthStatusSmoke();
    await runActorCombatSmoke();
    await runActorStore();
    await runPreparedActorStore();
    await runPrimaryDocumentBase();
    await runChatMessageStore();
    await runFolderStore();
    await runChatService();
    await runModifyDocumentRouter();
    await runUserStore();
    await runModuleProxyMatcher();
    runModuleLifecycleState();
    await runModuleLifecycleRecovery();
    runModuleManifestValidation();
    runSystemRequirements();
    await runNativeSystemResolution();
    runModuleArtifactHealth();
    await runModuleUiHealthReport();
    await runModuleUiSourceResolution();
    runModuleUiRewrite();
    await runModuleRegistryManager();
    await runActorNormalization();
    await runJournalStore();
    await runJournalSmoke();
    await runCombatStore();
    await runCombatEncounterReadModel();
    await runCombatTrackerProjection();
    await runCombatManager();
    runNativeCombatPermissions();
    await runAssistantCombatManager();
    runCombatStatPreferences();
    await runItemStore();
    await runOwnershipHelpers();
    await runRouteOwnershipThresholds();
    await runCombatRoutePreflight();
    await runActorMutationOutcomes();
    await runDebugUtilityRoutes();
    await runAdminSystemModuleRoutes();
    await runRollTableStore();
    await runMacroStore();
    await runPlaylistStore();
    await runCardsStore();
    await runStubStores();
    await runSettingStore();
    await runSceneStore();
    await runWorldStateStore();
    await runWorldLifecycleStore();
    runFoundryVersionCompatibility();
    await runWorldBootstrapper();
    await runWorldTransportController();
    await runModuleWorldMigrations();
    await runFoundryPackages();
    await runDisplayArtwork();
    await runCompendiumReference();
    await runOrphanTokenCleanup();
    await runMigrationCompatibilityCache();
    runMigrationSourceInputs();
    await runSharedContentStore();
    await runSharedJournalView();
    await runDocumentResolver();
    await runCompendiumStore();
    await runCompendiumService();
    await runCompendiumHydrate();
    await runCompendiumAvailability();
    await runCompendiumSelections();
    await runCompendiumSelectionIntegration();
    await runModuleContextCompendiumPacks();
    await runClientSocketTransport();
    runDisconnectDiagnostics();
    await runCoreSocketPackScope();
    await runCoreSocketRecovery();
    runFoundryDocumentResponseNormalizer();
    await runDocumentSynchronizationCharacterization();
    await runFoundryPersistenceIngress();
    runSocketImportBoundary();
    await runRealtimeBroadcaster();
    await runAppSocketGateway();
    await runAdminCredentialStore();
    await runAdminSessionService();
    await runAdminAuthMiddleware();
    await runAdminCsrfMiddleware();
    await runAdminRateLimiter();
    await runAdminAuditLog();
    await runSourceProfileRedaction();
    runAdminOneTimeCredentialStore();
    runAdminImportWorlds();
    runModuleLifecycleTransitions();
    await runModuleManagerOperations();
    await runModuleManagerGovernance();
    runModulePolicyConfig();
    runModuleTrustPolicy();
    runModuleArtifactVerification();
    runModulePermissionPolicy();
    runModuleCompatibilityResolver();
    runModuleCompatibilityMatrix();
    await runModuleCompatibilityLifecycleIntegration();
    await runModuleArchiveTransaction();
    await runModuleArchiveOperations();
    await runIncompatibleManagedUpgrade();
    await runPublicDistributionClient();
    await runPublicReleaseOperations();
    await runPublicCatalogService();
    runPublicCatalogProfiles();
    runModuleIndexModel();
    runModuleReleaseManifest();
    runModuleReleaseHistory();
    runModuleSourceAdapters();
    await runModuleManagerDryRun();
    await runModuleManagerTelemetry();
    await runSdkIntegrity();
    await runChatCardContract();
    await runModuleDocumentStore();
    await runEffectIdCreation();
    await runWorldClock();
    await runActorCardStatus();
    await runModuleDataStore();
    await runSdkContract();
    await runModuleInitScaffold();
}

runAllUnitTests()
    .then(() => {
        console.log('unit test suite passed');
    })
    .catch((error) => {
        console.error(error);
        process.exit(1);
    });
