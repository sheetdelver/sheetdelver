import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ActorCardStatuses } from '@client/ui/main/components/ActorCardStatuses';

export function run() {
    const render = (statuses: unknown) => renderToStaticMarkup(createElement(ActorCardStatuses, {
        statuses, resolveImageUrl: path => `https://foundry.invalid/${path}`,
    }));
    const indicator = render([{ id: 'cold', label: 'Cold resistance', icon: 'snowflake', color: 'blue', display: 'indicator' }]);
    assert.match(indicator, /lucide-snowflake/);
    assert.match(indicator, /style="color:#60a5fa"/);
    assert.match(indicator, /title="Cold resistance"/);
    assert.match(indicator, /class="sr-only">Cold resistance<\/span>/);
    const badge = render([{ id: 'existing', label: 'Concentrating', icon: 'sparkles' }]);
    assert.match(badge, /lucide-sparkles/);
    assert.doesNotMatch(badge, /sr-only|style="color:/);
    const unsafe = render([{ id: 'unsafe', label: '<img onerror=alert(1)>', icon: '__proto__', color: 'url(https://invalid)' }]);
    assert.match(unsafe, /lucide-circle/);
    assert.match(unsafe, /&lt;img/);
    assert.doesNotMatch(unsafe, /<img|style="color:|url\(/);
    const image = render([{ id: 'native', label: 'Native icon', icon: 'flame', color: 'red', img: 'icons/svg/fire.svg' }]);
    assert.match(image, /src="https:\/\/foundry.invalid\/icons\/svg\/fire.svg"/);
    assert.doesNotMatch(image, /lucide-flame|style="color:/, 'Native artwork keeps precedence and its original colors');
    assert.equal(render([]), '');
    console.log('Actor card indicators: hidden accessible labels, bounded colors, escaping and native image precedence passed');
}
if (import.meta.url === `file://${process.argv[1]}`) run();
