// Общая подготовка окружения для тестов: минимальные заглушки браузерных API,
// без которых модули систем не загружаются в Node (localStorage, window, события).
const store = {};
globalThis.localStorage ??= {
  getItem: (k) => store[k] ?? null,
  setItem: (k, v) => (store[k] = String(v)),
  removeItem: (k) => delete store[k],
};
globalThis.window ??= globalThis;
globalThis.addEventListener ??= () => {};
globalThis.removeEventListener ??= () => {};
globalThis.innerWidth ??= 1280;
globalThis.innerHeight ??= 720;
