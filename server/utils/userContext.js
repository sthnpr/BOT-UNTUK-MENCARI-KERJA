import { AsyncLocalStorage } from 'node:async_hooks';

export const userStorage = new AsyncLocalStorage();

export function runWithUserContext(userId, fn) {
  return userStorage.run({ userId: String(userId) }, fn);
}

export function getCurrentUserId() {
  const store = userStorage.getStore();
  return store?.userId || 'default';
}
