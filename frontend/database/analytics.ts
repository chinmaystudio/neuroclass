/**
 * Optional third-party telemetry is intentionally disabled. A measurement ID
 * alone is not consent. Retain these signatures for callers; do not initialize
 * GA, inject tags, set cookies or transmit classroom, identity or exam events.
 * Introduce strictly public, minimized measurement only after an independent
 * consent/withdrawal design and deployment review.
 */
export const initGA = (): void => {};
export const logPageView = (_path: string): void => {};
export const logEvent = (_category: string, _action: string, _label?: string): void => {};
export const logMalpracticeDetected = (_type: string, _reason: string): void => {};
export const logClassroomCreated = (_className: string): void => {};
