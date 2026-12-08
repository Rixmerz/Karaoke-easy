/* Versión Windows 7: la interfaz corre en el navegador. Este puente imita las pocas APIs nativas
   de Tauri que usa la app (diálogos de archivo, abrir carpetas/enlaces) pidiéndoselas al motor local.
   Dentro de Tauri no hace nada. */
(function () {
  if (window.__TAURI__) return;
  const tok = new URLSearchParams(location.search).get("t");
  if (!tok) return;
  const call = async (op, args) => {
    const r = await fetch(location.origin + "/api/native", { method: "POST", headers: { "X-Token": tok, "Content-Type": "application/json" }, body: JSON.stringify(Object.assign({ op }, args || {})) });
    if (!r.ok) throw new Error("native " + r.status);
    return (await r.json()).result;
  };
  window.__KE_NATIVE__ = {
    dialog: { open: o => call("open", o), save: o => call("save", o) },
    opener: { openUrl: u => call("url", { path: u }), openPath: p => call("path", { path: p }), revealItemInDir: p => call("reveal", { path: p }) },
  };
})();
