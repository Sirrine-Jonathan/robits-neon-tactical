/**
 * Generates a unique, secure hash prefix for test users.
 * This ensures we don't collide with real users and can safely cleanup.
 */
const generateRandomId = () => Math.random().toString(36).substring(2, 10);
const sessionSuffix = generateRandomId();

export const getTestPrefix = () => {
    const base = process.env.TEST_SESSION_ID || sessionSuffix;
    return `rob_${base}_`;
};

export const generateTestUsername = (base: string) => {
    return `${getTestPrefix()}${base}`;
};

export const generateTestEmail = (base: string) => {
    return `${getTestPrefix()}${base}@robits.test`;
};

