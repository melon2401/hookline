// Runs the trained link model: two text models plus a small tree ensemble.
(function (root, factory) {
  const api = factory(typeof require === "function" ? require("./features.js") : root.HooklineFeatures);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.HooklineModel = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (F) {
  "use strict";
  let model = null;

  function bytes(b64) {
    if (typeof Buffer !== "undefined") return new Int8Array(Uint8Array.from(Buffer.from(b64, "base64")).buffer);
    const raw = atob(b64), out = new Int8Array(raw.length);
    for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
    return out;
  }
  function load(data) {
    if (!data || data.version !== 2 || data.size !== F.SIZE) { model = null; return false; }
    model = { ...data, host: { ...data.host, w: bytes(data.host.w) }, path: { ...data.path, w: bytes(data.path.w) } };
    return true;
  }
  function text(part, ids) {
    let z = 0;
    for (const i of ids) z += part.w[i];
    return Math.round((z * part.scale / Math.sqrt(Math.max(1, ids.size)) + part.bias) * 1e4) / 1e4;
  }
  function score(d) {
    const x = [text(model.host, d.host), d.path.size ? text(model.path, d.path) : 0, ...d.dense];
    let total = 0;
    for (let node of model.trees) {
      while (node.length > 1) node = x[node[0]] <= node[1] ? node[2] : node[3];
      total += node[0];
    }
    return total;
  }
  function assess(d) {
    if (!model) return null;
    const value = score(d);
    const cut = model.thresholds[d.parts.platform ? "shared" : "own"];
    return { value, look: value >= (cut.look ?? Infinity), level: value >= cut.high ? "high" : value >= cut.medium ? "medium" : "low" };
  }
  return { load, score, assess, isReady: () => Boolean(model) };
});
