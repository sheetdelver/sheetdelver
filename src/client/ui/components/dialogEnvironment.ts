'use client';

import { createContext } from 'react';

/** The existing player boundary owns readiness; dialogs never start a monitor. */
export const DialogInteractionContext = createContext(true);
