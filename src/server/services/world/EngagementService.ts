import { EventEmitter } from 'node:events';

export interface EngagementUpdate {
    previousCount: number;
    browserCount: number;
    becameEngaged: boolean;
}

/** Browser presence telemetry only; never controls the Foundry transport. */
export class EngagementService extends EventEmitter {
    private browserCount = 0;

    public setActiveBrowserCount(count: number): EngagementUpdate {
        const nextCount = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
        const previousCount = this.browserCount;
        this.browserCount = nextCount;
        const becameEngaged = previousCount === 0 && nextCount > 0;
        if (becameEngaged) this.emit('returnedToEngagement');
        return { previousCount, browserCount: nextCount, becameEngaged };
    }

    public getActiveBrowserCount(): number { return this.browserCount; }
}

export const engagementService = new EngagementService();
