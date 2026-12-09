// Redirect the `server-only` guard to an empty module so server-side libs
// can be unit-tested in plain Node. Next.js resolves the "react-server"
// export condition instead (where server-only is empty), which is why the
// app itself builds fine with the guard in place.
//
// MUST be imported before any module that reaches src/lib/supabase/admin.ts.
const Module = require("module");
const path = require("path");

const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request === "server-only") {
    return path.join(__dirname, "empty-module.js");
  }
  return originalResolve.call(this, request, parent, ...rest);
};

// Local Node 20 has no global WebSocket (Vercel's runtime is Node 22+, so
// production is unaffected). supabase-js's realtime layer refuses to
// construct without one — a no-op stand-in is enough because these tests
// never open a realtime connection.
if (typeof globalThis.WebSocket === "undefined") {
  globalThis.WebSocket = class WebSocketStub {
    constructor() {}
    close() {}
    send() {}
    addEventListener() {}
    removeEventListener() {}
  };
}

module.exports = {};
