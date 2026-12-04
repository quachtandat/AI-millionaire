
// Expo Go can use the same computer running Metro as the backend. A standalone
// APK has no Metro host, so set EXPO_PUBLIC_API_BASE_URL to a reachable backend.

export const API_BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL;
export const API_TIMEOUT_MS = 15000;
