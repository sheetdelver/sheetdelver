import { strict as assert } from 'node:assert';
import { EngagementService } from '@server/services/world';

export async function run() {
    const service = new EngagementService();
    let returned = 0;
    service.on('returnedToEngagement', () => { returned += 1; });
    assert.deepEqual(service.setActiveBrowserCount(1), { previousCount: 0, browserCount: 1, becameEngaged: true });
    service.setActiveBrowserCount(2);
    assert.equal(returned, 1);
    service.setActiveBrowserCount(-1);
    assert.equal(service.getActiveBrowserCount(), 0);
    service.setActiveBrowserCount(1);
    assert.equal(returned, 2);
}

if (import.meta.url === `file://${process.argv[1]}`) {
    run().then(() => console.log('engagement-service.test.ts passed')).catch(error => { console.error(error); process.exitCode = 1; });
}
