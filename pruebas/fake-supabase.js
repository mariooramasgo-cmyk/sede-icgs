/* Supabase simulado para pruebas locales: auth por correo, tabla docs con las mismas reglas RLS que el proyecto real */
(function(){
  var K = "fake-sb-estado";
  var cfg = window.__SBCFG || {};
  var est = null;
  try { est = JSON.parse(localStorage.getItem(K) || "null"); } catch(e) {}
  if (!est) { est = { docs: {}, users: {}, admins: cfg.admins || [], session: null }; Object.keys(cfg.store || {}).forEach(function(p){ est.docs[p] = { data: cfg.store[p] }; }); (cfg.users || []).forEach(function(u){ est.users[u.email] = { id: u.id, pass: u.pass }; }); }
  var guardar = function(){ localStorage.setItem(K, JSON.stringify(est)); };
  guardar();
  window.__SB = est;
  var L = { view: 1, interact: 2, admin: 3, owner: 4 };
  var REGLAS = (cfg.reglas || []).map(function(r){ return { path: r.path, r: L[r.read], w: L[r.write] }; });
  var clone = function(v){ return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); };
  var uid = function(){ return est.session ? est.session.user.id : null; };
  var nivelUsuario = function(){ var u = uid(); if (!u) return 1; var em = Object.keys(est.users).find(function(e){ return est.users[e].id === u; }); var i = est.admins.indexOf(em); if (i < 0 || !(est.abierta || {})[em]) return 2; return i === 0 ? 4 : 3; };
  var emailActual = function(){ return est.session ? est.session.user.email : null; };
  var nivelReq = function(p, w){
    var u = uid() || "~sin~", mejor = null;
    REGLAS.forEach(function(r){ var pat = r.path.replace("{self}", u); if ((p === pat || p.indexOf(pat + "/") === 0) && (!mejor || r.path.length > mejor.path.length)) mejor = r; });
    return mejor ? (w ? mejor.w : mejor.r) : 4;
  };
  var puede = function(p, w){ return nivelUsuario() >= nivelReq(p, w); };
  var padre = function(p){ return p.replace(/\/[^\/]+$/, ""); };
  var canales = [];
  var emitir = function(p){ setTimeout(function(){ canales.forEach(function(f){ f({ new: { path: p } }); }); }, 5); };
  var denegado = { code: "42501", message: "new row violates row-level security policy" };
  var mezclar = function(a, b){ if (a && b && typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)) { var o = Object.assign({}, a); Object.keys(b).forEach(function(k){ o[k] = (k in a) ? mezclar(a[k], b[k]) : clone(b[k]); }); return o; } return clone(b); };

  function consulta(){
    var f = [], modo = "select", fila = null, rango = null, unico = false;
    var q = {
      select: function(){ return q; },
      eq: function(c, v){ f.push([c, v]); return q; },
      order: function(){ return q; },
      range: function(a, b){ rango = [a, b]; return q; },
      maybeSingle: function(){ unico = true; return q; },
      upsert: function(row){ modo = "upsert"; fila = row; return q; },
      delete: function(){ modo = "delete"; return q; },
      then: function(ok, ko){ return Promise.resolve(ejecutar()).then(ok, ko); }
    };
    function filas(){ return Object.keys(est.docs).map(function(p){ return { path: p, parent: padre(p), data: est.docs[p].data }; }).filter(function(r){ return f.every(function(x){ return r[x[0]] === x[1]; }); }); }
    function ejecutar(){
      if (modo === "select") {
        var rs = filas().filter(function(r){ return puede(r.path, false); }).sort(function(a, b){ return a.path < b.path ? -1 : 1; });
        if (rango) rs = rs.slice(rango[0], rango[1] + 1);
        rs = rs.map(function(r){ return { path: r.path, data: clone(r.data) }; });
        return { data: unico ? (rs[0] || null) : rs, error: null };
      }
      if (modo === "upsert") {
        if (!puede(fila.path, true)) return { data: null, error: denegado };
        est.docs[fila.path] = { data: clone(fila.data) }; guardar(); emitir(fila.path); return { data: null, error: null };
      }
      if (modo === "delete") {
        filas().forEach(function(r){ if (puede(r.path, true)) { delete est.docs[r.path]; emitir(r.path); } }); guardar(); return { data: null, error: null };
      }
    }
    return q;
  }
  var escuchasAuth = [];
  var avisarAuth = function(ev){ var s = est.session; setTimeout(function(){ escuchasAuth.forEach(function(f){ f(ev, s); }); }, 0); };
  var nuevaSesion = function(email){ est.session = { user: { id: est.users[email].id, email: email } }; guardar(); };
  window.__correos = [];
  window.supabase = { createClient: function(){
    return {
      auth: {
        getSession: async function(){ return { data: { session: est.session } }; },
        onAuthStateChange: function(f){ escuchasAuth.push(f); return { data: { subscription: { unsubscribe: function(){} } } }; },
        signInWithPassword: async function(o){ var u = est.users[o.email]; if (!u || u.pass !== o.password) return { error: { message: "Invalid login credentials" } }; nuevaSesion(o.email); avisarAuth("SIGNED_IN"); return { data: { session: est.session } }; },
        signUp: async function(o){ if (est.users[o.email]) return { data: { user: { identities: [] } } }; est.users[o.email] = { id: "u-" + Math.random().toString(36).slice(2, 10), pass: o.password }; nuevaSesion(o.email); avisarAuth("SIGNED_IN"); return { data: { user: { identities: [{}] }, session: est.session } }; },
        resetPasswordForEmail: async function(email){ window.__correos.push({ tipo: "reset", email: email }); return { data: {} }; },
        updateUser: async function(o){ var em = est.session.user.email; est.users[em].pass = o.password; guardar(); return { data: {} }; },
        signOut: async function(){ est.session = null; guardar(); avisarAuth("SIGNED_OUT"); return {}; }
      },
      from: function(){ return consulta(); },
      rpc: async function(n, a){
        if (n === "nivel_usuario") return { data: nivelUsuario(), error: null };
        if (n === "ahora") return { data: new Date().toISOString(), error: null };
        var em = emailActual(); est.claves = est.claves || {}; est.abierta = est.abierta || {};
        if (n === "estado_admin") return { data: est.admins.indexOf(em) < 0 ? { es_admin: false } : { es_admin: true, tiene_clave: !!est.claves[em], abierta: !!est.abierta[em] }, error: null };
        if (n === "fijar_clave_admin") { if (est.admins.indexOf(em) < 0) return { data: { ok: false, error: "no_admin" } }; if (!a.nueva || a.nueva.length < 10) return { data: { ok: false, error: "debil" } }; if (est.claves[em] && est.claves[em] !== a.actual) return { data: { ok: false, error: "incorrecta" } }; est.claves[em] = a.nueva; est.abierta[em] = true; guardar(); return { data: { ok: true } }; }
        if (n === "abrir_admin") { if (!est.claves[em]) return { data: { ok: false, error: "sin_clave" } }; if (est.claves[em] !== a.clave) return { data: { ok: false, error: "incorrecta" } }; est.abierta[em] = true; guardar(); return { data: { ok: true } }; }
        if (n === "renovar_admin") return { data: est.abierta[em] ? true : null, error: null };
        if (n === "cerrar_admin") { est.abierta[em] = false; guardar(); return { data: null, error: null }; }
        if (n === "doc_mezclar") { if (!est.docs[a.p]) return { error: { code: "P0002", message: "not_found" } }; if (!puede(a.p, true)) return { error: denegado }; est.docs[a.p].data = mezclar(est.docs[a.p].data, a.cambios); guardar(); emitir(a.p); return { data: est.docs[a.p].data, error: null }; }
        return { error: { message: "rpc desconocida" } };
      },
      channel: function(){ var c = { on: function(t, o, f){ canales.push(f); return c; }, subscribe: function(){ return c; } }; return c; }
    };
  } };
})();
