// Tiny runtime polyfills for iOS 15.0-15.3 (Safari 15.4 added these). Without
// them a plain `arr.at(-1)` or Object.hasOwn - in our code or in maplibre-gl /
// other dependencies - throws a TypeError and the screen shows "Something went
// wrong". Imported FIRST in main.jsx. Each one is a no-op where it exists.

function define(target, name, value) {
  if (target[name]) return
  Object.defineProperty(target, name, {
    value,
    writable: true,
    configurable: true,
  })
}

function relIndex(len, n) {
  const i = Math.trunc(Number(n)) || 0
  return i < 0 ? len + i : i
}

const at = function at(n) {
  const i = relIndex(this.length, n)
  return i < 0 || i >= this.length ? undefined : this[i]
}
define(Array.prototype, 'at', at)
define(String.prototype, 'at', at)

function findLastIndex(fn, thisArg) {
  for (let i = this.length - 1; i >= 0; i--) {
    if (fn.call(thisArg, this[i], i, this)) return i
  }
  return -1
}
define(Array.prototype, 'findLastIndex', findLastIndex)
define(Array.prototype, 'findLast', function findLast(fn, thisArg) {
  const i = findLastIndex.call(this, fn, thisArg)
  return i === -1 ? undefined : this[i]
})

define(Object, 'hasOwn', (obj, key) =>
  Object.prototype.hasOwnProperty.call(Object(obj), key)
)

define(String.prototype, 'replaceAll', function replaceAll(search, repl) {
  if (search instanceof RegExp) {
    if (!search.global) throw new TypeError('replaceAll needs a global regex')
    return this.replace(search, repl)
  }
  return this.split(String(search)).join(
    typeof repl === 'function' ? repl(String(search)) : repl
  )
})

// Plain-data clone (JSON-safe values); the app only clones its own JSON.
if (typeof globalThis.structuredClone !== 'function') {
  globalThis.structuredClone = (v) =>
    v === undefined ? v : JSON.parse(JSON.stringify(v))
}

if (typeof AbortSignal !== 'undefined' && !AbortSignal.timeout) {
  AbortSignal.timeout = (ms) => {
    const c = new AbortController()
    setTimeout(() => c.abort(new DOMException('Timeout', 'TimeoutError')), ms)
    return c.signal
  }
}
