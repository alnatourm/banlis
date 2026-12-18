import type AsyncStorage from '@react-native-async-storage/async-storage'

type Storage = Pick<typeof AsyncStorage, 'getItem' | 'setItem' | 'removeItem'>

function memoryStorage(): Storage {
  const values = new Map<string, string>()
  return {
    getItem: async key => values.get(key) ?? null,
    async setItem(key, value) { values.set(key, value) },
    async removeItem(key) { values.delete(key) },
  }
}

// Don't load native bindings in Node tests or during static rendering.
export const storage: Storage =
  typeof process !== 'undefined' && process.versions?.node
    ? memoryStorage()
    : require('@react-native-async-storage/async-storage').default
