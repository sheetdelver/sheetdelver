import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import LoadingModal from '../../../client/ui/components/LoadingModal';
import { MockSDKProvider, createMockSdkComponents } from '../../../shared/sdk/testing';
import { LegacySharedUIConsumer } from './shared-ui-consumer.fixture';
import { dialogTokenStyle } from '../../../client/ui/components/dialogTokens';
import { DialogInteractionContext } from '../../../client/ui/components/dialogEnvironment';

export function run() {
    assert.deepEqual(dialogTokenStyle(), {});
    assert.deepEqual(dialogTokenStyle({ colorScheme: 'light' }), { colorScheme: 'light' });
    assert.deepEqual(dialogTokenStyle({ colorScheme: 'dark' }), { colorScheme: 'dark' });
    assert.deepEqual(dialogTokenStyle({ colorScheme: 'normal; color:red' as 'light' }), {});
    const palette = dialogTokenStyle({ surface: 'var(--paper)', foreground: '#30251c', accentForeground: '#fff', fontFamily: 'Georgia, serif' });
    assert.equal(palette['--sd-ui-surface-raised' as keyof typeof palette], 'var(--paper)');
    assert.equal(palette['--sd-ui-accent-contrast' as keyof typeof palette], '#fff');
    assert.equal(palette.fontFamily, 'Georgia, serif');
    assert.deepEqual(dialogTokenStyle({ surface: 'url(https://invalid/image)', foreground: 'red; color: blue', fontFamily: '<style>' }), {});
    assert.deepEqual(dialogTokenStyle({ surface: 'x'.repeat(257) }), {});
    assert.equal(renderToStaticMarkup(createElement(DialogInteractionContext.Provider, { value: false },
        createElement(LoadingModal, { message: 'Stale operation' }))), '');
    // Existing actual loading behavior: no message is valid, explicit visibility
    // suppresses the overlay, and both text slots preserve custom CSS classes.
    assert.equal(renderToStaticMarkup(createElement(LoadingModal, { visible: false, message: 'Hidden' })), '');
    assert.ok(renderToStaticMarkup(createElement(LoadingModal, {})).includes('sd-ui-spinner'));
    const rendered = renderToStaticMarkup(createElement(LoadingModal, {
        message: '<Loading>', submessage: '<Rules>', theme: { text: 'paper-title', subtext: 'paper-muted' },
    }));
    assert.match(rendered, /class="paper-title"[^>]*>&lt;Loading&gt;/);
    assert.match(rendered, /class="paper-muted"[^>]*>&lt;Rules&gt;/);

    // Default test doubles honor visibility but do not run domain callbacks or
    // pretend to simulate focus/portals. Consumers may override them for interaction tests.
    const components = createMockSdkComponents();
    assert.ok(components.Dialog);
    const { Dialog: _optional, ...oldHost } = components;
    // An older host's injection record remains assignable; adoption is opt-in.
    const legacyHost: typeof components = oldHost;
    assert.equal(legacyHost.Dialog, undefined);
    assert.equal(renderToStaticMarkup(createElement(components.Dialog, { isOpen: false, title: 'Hidden', onClose: () => {} })), '');
    let submitted = false;
    const confirmation = { title: 'Confirm', message: 'Continue?', onConfirm: () => { submitted = true; }, onCancel: () => {} };
    assert.equal(renderToStaticMarkup(createElement(components.ConfirmationModal, confirmation)), '');
    assert.equal(renderToStaticMarkup(createElement(components.LoadingModal, { visible: false })), '');
    assert.equal(renderToStaticMarkup(createElement(components.RollDialog, {
        isOpen: false, title: 'Roll', type: 'ability', onConfirm: () => { submitted = true; }, onClose: () => {},
    })), '');
    const consumer = renderToStaticMarkup(createElement(MockSDKProvider, { components }, createElement(LegacySharedUIConsumer)));
    assert.equal((consumer.match(/data-mock="LoadingModal"/g) ?? []).length, 1);
    assert.equal((consumer.match(/data-mock="RollDialog"/g) ?? []).length, 3);
    assert.equal((consumer.match(/data-mock="ConfirmationModal"/g) ?? []).length, 1);
    assert.equal(renderToStaticMarkup(createElement(components.SharedContentModal, {})), '');
    assert.equal(submitted, false);
    console.log('shared UI contracts: legacy consumer rendering and loading visibility passed');
}

if (import.meta.url === `file://${process.argv[1]}`) run();
