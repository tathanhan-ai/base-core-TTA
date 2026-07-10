export type WebAuthSession<User> = {
  user: User | null;
  accessToken: string | null;
  refreshToken?: string | null;
};

export type WebAuthStorage = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
};

export const createBrowserTokenStore = (
  storageKey: string,
  storage?: WebAuthStorage,
  refreshStorageKey = `${storageKey}:refresh`
) => ({
  getAccessToken: () => storage?.getItem(storageKey) || null,
  setAccessToken: (token: string) => storage?.setItem(storageKey, token),
  getRefreshToken: () => storage?.getItem(refreshStorageKey) || null,
  setRefreshToken: (token: string) => storage?.setItem(refreshStorageKey, token),
  clear: () => {
    storage?.removeItem(storageKey);
    storage?.removeItem(refreshStorageKey);
  },
});
