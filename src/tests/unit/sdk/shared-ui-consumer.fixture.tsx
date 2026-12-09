import type ConfiguredRollDialog from '../../../client/ui/components/ConfiguredRollDialog';
import type { ComponentProps } from 'react';
import { useSDKComponents, type SDKComponentsValue, type RollDialogProps, type SharedContentModalProps, type SharedContentModalMountProps } from '../../../shared/sdk/entry-react';
import type LoadingModal from '../../../client/ui/components/LoadingModal';
import type Dialog from '../../../client/ui/components/Dialog';
import type RollDialog from '../../../client/ui/components/RollDialog';
import type { ConfirmationModal } from '../../../client/ui/components/ConfirmationModal';
import type { SharedContentModal } from '../../../client/ui/components/SharedContentModal';

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type Expect<T extends true> = T;
export type ConfiguredRollContract = Expect<Equal<ComponentProps<typeof ConfiguredRollDialog>, ComponentProps<NonNullable<SDKComponentsValue['ConfiguredRollDialog']>>>>;
export type DialogContract = Expect<Equal<ComponentProps<typeof Dialog>, ComponentProps<NonNullable<SDKComponentsValue['Dialog']>>>>;

// Compiled by tsc, not merely transpiled by tsx. Check the real implementations
// against the public injection contract so an any-valued SDK cannot hide drift.
export type LoadingContract = Expect<Equal<ComponentProps<typeof LoadingModal>, ComponentProps<SDKComponentsValue['LoadingModal']>>>;
export type RollContract = Expect<Equal<ComponentProps<typeof RollDialog>, ComponentProps<SDKComponentsValue['RollDialog']>>>;
export type ConfirmationContract = Expect<Equal<ComponentProps<typeof ConfirmationModal>, ComponentProps<SDKComponentsValue['ConfirmationModal']>>>;
// The inert implementation also permits direct legacy calls without an argument.
export type SharedContentContract = Expect<Equal<NonNullable<ComponentProps<typeof SharedContentModal>>, ComponentProps<SDKComponentsValue['SharedContentModal']>>>;
export type ContentMountContract = Expect<Equal<SharedContentModalMountProps, ComponentProps<SDKComponentsValue['SharedContentModal']>>>;
// Existing consumers can still read required fields from their legacy data type.
export type LegacyContentClose = Expect<Equal<SharedContentModalProps['onClose'], () => void>>;
export type LegacyContentType = Expect<Equal<SharedContentModalProps['type'], 'image' | 'journal' | null>>;

const noop = () => {};

// Representative existing consumer shapes: CoC7 sheet check, Shadowdark sheet
// and initiative, Mörk Borg confirmation and legacy prop-free content mounts.
// Domain rules deliberately remain outside this presentation fixture.
export function LegacySharedUIConsumer() {
    const { LoadingModal, RollDialog, ConfirmationModal, SharedContentModal } = useSDKComponents();
    const sheetKind: 'attack' | 'ability' | 'spell' = 'attack';
    return <>
        <LoadingModal />
        <LoadingModal message="Loading" visible={false} submessage="Rules" theme={{ subtext: 'module-muted' }} />
        <RollDialog isOpen title="Percentile check" type="ability"
            defaults={{ advantageMode: 'normal', abilityBonus: 0, showItemBonus: false }}
            onConfirm={(options: { rollingMode: string; advantageMode: 'normal' | 'advantage' | 'disadvantage'; manualValue?: number }) => {
                void options.manualValue;
            }} onClose={noop} />
        <RollDialog isOpen title="Attack" type={sheetKind}
            defaults={{ itemBonus: 1, talentBonus: 2 }} theme={{ rollBtn: mode => `roll-${mode}` }}
            onConfirm={options => { const bonus: number = options.itemBonus; void bonus; }} onClose={noop} />
        <RollDialog isOpen title="Initiative" type="initiative" combatantName="Hero"
            formula="1d20+2" source="module" rollAvailable manualAvailable advantageAvailable audience="public"
            onConfirm={choice => { if (choice.kind === 'manual') { const total: number = choice.total; void total; } }} onClose={noop} />
        <ConfirmationModal isOpen title="Confirm" message="Continue?" onConfirm={async () => {}} onCancel={noop} />
        <ConfirmationModal topLayer title="Legacy hidden" message="Hidden without isOpen" onConfirm={noop} onCancel={noop} />
        <SharedContentModal />
        <SharedContentModal type="image" data={{ url: '/image.webp', title: 'Image' }} onClose={noop} />
    </>;
}

// Never invoked: negative compile-time coverage must fail if SDK props become any.
export function InvalidSharedUIConsumer(components: SDKComponentsValue) {
    const { LoadingModal, RollDialog, ConfirmationModal, SharedContentModal } = components;
    const Dialog = components.Dialog;
    if (Dialog) {
        // @ts-expect-error tokens are named presentation values, not arbitrary CSS
        const unsafe = <Dialog isOpen title="Check" onClose={noop} tokens={{ backgroundImage: 'url(/private)' }} />;
        void unsafe;
    }
    // @ts-expect-error visibility is a boolean, not a string
    const loading = <LoadingModal visible="false" />;
    // @ts-expect-error explicit confirmation visibility must be a boolean
    const confirmation = <ConfirmationModal isOpen="yes" title="Confirm" message="Continue?" onConfirm={noop} onCancel={noop} />;
    // @ts-expect-error initiative requires its resolved formula and capability fields
    const initiative = <RollDialog isOpen title="Initiative" type="initiative" onConfirm={noop} onClose={noop} />;
    // @ts-expect-error system-specific fields are not silently accepted by the legacy roller
    const configured = <RollDialog isOpen title="Check" type="ability" difficulty="hard" onConfirm={noop} onClose={noop} />;
    // @ts-expect-error legacy content type is image or journal, not arbitrary text
    const content = <SharedContentModal type="actor" />;
    // @ts-expect-error roll manual totals remain numeric
    const defaults: RollDialogProps = { isOpen: true, title: 'Check', type: 'ability', defaults: { abilityBonus: '2' }, onConfirm: noop, onClose: noop };
    return { loading, confirmation, initiative, configured, content, defaults };
}

export function ConfiguredConsumer() {
    const { ConfiguredRollDialog } = useSDKComponents();
    if (!ConfiguredRollDialog) return null;
    return <ConfiguredRollDialog isOpen title="Skill check" manual={{ kind: 'disabled' }}
        fields={[{ kind: 'number', id: 'bonus', label: 'Bonus dice', min: 0, max: 2, integer: true, defaultValue: 0 }]}
        onClose={noop} onConfirm={async input => {
            const value: number | string | boolean = input.values.bonus;
            if (input.kind === 'manual') { const total: number = input.total; void total; }
            void value;
        }} />;
}
export function InvalidConfiguredConsumer({ ConfiguredRollDialog }: SDKComponentsValue) {
    if (!ConfiguredRollDialog) return null;
    // @ts-expect-error manual policy is explicit, even when disabled
    const missing = <ConfiguredRollDialog isOpen title="Roll" fields={[]} onClose={noop} onConfirm={noop} />;
    // @ts-expect-error executable schema is not supported
    const script = <ConfiguredRollDialog isOpen title="Roll" manual={{ kind: 'disabled' }} fields={[{ kind: 'script', id: 'x', label: 'X', execute: noop }]} onClose={noop} onConfirm={noop} />;
    return <>{missing}{script}</>;
}
