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


/**
 * Deletes the test user logged in on `page` via the test-delete-user
 * endpoint (which only allows test-prefixed usernames). Call this in
 * teardown for every registered test user so runs don't accumulate
 * users/games/notifications in the database. Best-effort: logs instead
 * of throwing so a cleanup hiccup doesn't mask the real test result.
 */
export const deleteTestUser = async (page: any, label: string) => {
    try {
        const result = await page.evaluate(async () => {
            const token = localStorage.getItem('authToken');
            if (!token) return { ok: false, msg: 'No auth token (user may not have registered)' };
            const res = await fetch('/.netlify/functions/test-delete-user', {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` },
            });
            return { ok: res.ok, msg: res.ok ? '' : await res.text() };
        });
        if (result.ok) console.log(`[cleanup] ${label} deleted.`);
        else console.error(`[cleanup] Failed to delete ${label}:`, result.msg);
    } catch (e) {
        console.error(`[cleanup] Failed to delete ${label}:`, e);
    }
};
