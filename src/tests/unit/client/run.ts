import { run as runConfiguredRoll } from './configured-roll.test';
import { run as runActorCardStatuses } from './actor-card-statuses.test';
import { run as runModuleStyleInvalidation } from './module-style-invalidation.test';
import { run as runMigrationRecovery } from './migration-recovery.test';
import { run as runPageHeader } from './page-header.test';
import { run as runSharedUI } from '../sdk/shared-ui.test';
import { run as runModulePresentation } from './module-presentation.test';
import { run as runAdminNotifications } from './admin-notifications.test';
import { run as runDiceQueue } from './dice-queue.test';
import { run as runDiceSharedRenderer } from './dice-shared-renderer.test';
import { run as runDiceRendering } from './dice-rendering.test';
import { run as runDiceViewport } from './dice-viewport.test';
import { run as runDiceTrayLifecycle } from './dice-tray-lifecycle.test';
import { run as runDiceFollowups } from './dice-followups.test';
import { run as runDiceDisposal } from './dice-disposal.test';
import { run as runChatToast } from './chat-toast.test';
import { run as runUiContextStability } from './ui-context-stability.test';
import { run as runBottomNavigation } from './bottom-navigation.test';
import { run as runSharedJournalView } from './shared-journal-view.test';
import { run as runDiceBehavior } from './dice-behavior.test';
import { run as runDiceAppearance } from './dice-appearance.test';
import { run as runDiceAudio } from './dice-audio.test';
import { run as runDicePresentation } from './dice-presentation.test';
import { run as runFoundryStateHelpers } from './foundry-state-helpers.test';
import { run as runRuntimeSurface } from './runtime-surface.test';
import { run as runSharedContentRealtime } from './shared-content-realtime.test';
import { run as runDocumentSource } from './document-source.test';
import { run as runSdkEventBus } from './sdk-event-bus.test';
import { run as runCoalescedFetch } from './coalesced-fetch.test';
import { run as runCombatHudState } from './combat-hud-state.test';
import { run as runInitiativeRollDialog } from './initiative-roll-dialog.test';
import { run as runJournalOrdering } from './journal-ordering.test';
import { run as runGenericSheetFieldState } from './generic-sheet-field-state.test';
import { run as runGenericSheet } from './generic-sheet.test';
import { run as runCatalogReleaseState } from './catalog-release-state.test';
import { run as runPlayerAppearance } from './player-appearance.test';
import { run as runDashboardActions } from './dashboard-actions.test';
import { run as runSettingsTabs } from './settings-tabs.test';
import { run as runPlayerWorldBoundaryPolicy } from './player-world-boundary-policy.test';

import { run as runNotifications } from './notification-store.test';
import { run as runChatPresentation } from './chat-presentation.test';

export async function run() {
    runActorCardStatuses();
    runConfiguredRoll();
    runSharedUI();
    runPageHeader();
    runMigrationRecovery();
    runAdminNotifications();
    runDiceQueue();
    runDiceSharedRenderer();
    runDiceRendering();
    runModulePresentation();
    runDiceViewport();
    runNotifications();
    runChatPresentation();
    runDiceDisposal();
    runChatToast();
    runUiContextStability();
    runBottomNavigation();
    await runSharedJournalView();
    runFoundryStateHelpers();
    runRuntimeSurface();
    runSharedContentRealtime();
    await runDocumentSource();
    runSdkEventBus();
    await runCoalescedFetch();
    await runCombatHudState();
    runInitiativeRollDialog();
    runJournalOrdering();
    runGenericSheetFieldState();
    runGenericSheet();
    runCatalogReleaseState();
    runPlayerAppearance();
    runDashboardActions();
    runSettingsTabs();
    runPlayerWorldBoundaryPolicy();
    runDicePresentation();
    runDiceFollowups();
    runDiceTrayLifecycle();
    runDiceAppearance();
    runDiceBehavior();
    await runDiceAudio();
    runModuleStyleInvalidation();
}

if (import.meta.url === `file://${process.argv[1]}`) {
    run()
        .then(() => console.log('client unit tests passed'))
        .catch((error) => { console.error(error); process.exit(1); });
}
