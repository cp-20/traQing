export const weakMemoize = <Key extends object, Value>(createValue: (key: Key) => Value) => {
  const cache = new WeakMap<Key, Value>();

  return (key: Key) => {
    if (cache.has(key)) {
      return cache.get(key) as Value;
    }

    const value = createValue(key);
    cache.set(key, value);
    return value;
  };
};
