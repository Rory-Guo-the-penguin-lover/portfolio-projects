const storageKey = 'duck-field-demo-v1';
const listeners = new Set();
const disconnectPaths = new Set();
let memory = {};

function read() {
  try {
    return JSON.parse(localStorage.getItem(storageKey) || '{}');
  } catch {
    return memory;
  }
}

function valueAt(data, path) {
  for (const part of path.split('/')) data = data?.[part];
  return data ?? null;
}

function snapshot(data, path) {
  return { val: () => valueAt(data, path) };
}

function notify() {
  const data = read();
  for (const listener of listeners) listener(data);
}

function write(path, getValue) {
  const data = read();
  const parts = path.split('/');
  const key = parts.pop();
  let node = data;
  for (const part of parts) node = node[part] ??= {};
  const value = getValue(node[key]);
  if (value == null) delete node[key];
  else node[key] = value;
  memory = data;
  try {
    localStorage.setItem(storageKey, JSON.stringify(data));
  } catch (error) {
    if (error.name !== 'SecurityError') throw error;
  }
  queueMicrotask(notify);
}

addEventListener('storage', event => {
  if (event.key === storageKey || event.key === null) notify();
});

addEventListener('pagehide', event => {
  if (!event.persisted) {
    for (const path of disconnectPaths) write(path, () => null);
  }
});

export const ref = (_database, path) => path;
export const get = async path => snapshot(read(), path);
export const set = async (path, value) => write(path, () => value);
export const update = async (path, changes) => write(path, value => ({ ...value, ...changes }));
export const remove = async path => write(path, () => null);

export async function push(path, value) {
  const key = crypto.randomUUID();
  const child = `${path}/${key}`;
  await set(child, value);
  return child;
}

export function onValue(path, callback) {
  let previous;
  const listener = data => {
    const next = snapshot(data, path);
    const serialized = JSON.stringify(next.val());
    if (serialized === previous) return;
    previous = serialized;
    callback(next);
  };
  listeners.add(listener);
  queueMicrotask(notify);
  return () => listeners.delete(listener);
}

export const onDisconnect = path => ({ remove: () => disconnectPaths.add(path) });
