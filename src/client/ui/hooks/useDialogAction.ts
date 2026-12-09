'use client';

import { useEffect, useRef, useState } from 'react';

/** Own only presentation; callbacks retain mutation and close ownership. */
export function useDialogAction(active: boolean) {
    const generation = useRef(0);
    const busy = useRef(false);
    const alive = useRef(false);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    useEffect(() => {
        const currentGeneration = ++generation.current;
        alive.current = active;
        busy.current = false;
        setPending(false);
        setError(null);
        return () => { alive.current = false; busy.current = false; generation.current = currentGeneration + 1; };
    }, [active]);
    const run = async (action: () => void | Promise<void>) => {
        if (!alive.current || busy.current) return;
        const ticket = generation.current;
        busy.current = true;
        setPending(true);
        setError(null);
        try { await action(); }
        catch {
            // Do not leak server details or imply that rejection means no write occurred.
            if (alive.current && ticket === generation.current) setError('Could not complete the action. Check the current result before trying again.');
        } finally {
            if (alive.current && ticket === generation.current) { busy.current = false; setPending(false); }
        }
    };
    return { pending, error, run, dismiss: (close: () => void) => { if (!busy.current) close(); } };
}
