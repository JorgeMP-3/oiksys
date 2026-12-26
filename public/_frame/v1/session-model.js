// OikSys frame v1 · two decisions about the session, kept apart from the DOM so tests/ can run them.

// Only the BFF answering 401 to /auth/session means the session ended. A 5xx, a timeout or a file that did
// not load is a failure to retry: the person is still signed in.
export const sessionProblem = (error) => (error?.status === 401 ? "ended" : "unavailable");

// Signing out worked if the BFF said so, or if there was no session left to close.
export const signedOut = (response) => Boolean(response) && (response.ok || response.status === 401);
