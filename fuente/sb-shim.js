/* Sede electrónica ICGS — capa de datos y acceso sobre Supabase.
   Ofrece a la sede la misma interfaz que tenía en Claude (window.claude.use("db"|"user"|"downloads")),
   con los datos en la tabla public.docs (permisos por ruta con RLS) y el acceso por correo y contraseña. */
(function(){
  "use strict";
  var SB_URL = "https://uufizmmfexxigwqdparv.supabase.co";
  var SB_KEY = "sb_publishable_eTuPyLM1Vo7VvkXLTUZUhA_kFzI39zF";
  var INACTIVIDAD_MIN = 30;
  window.SEDE_SB = true;
  window.SEDE_ADMIN = { es_admin: false };

  var sb = window.supabase.createClient(SB_URL, SB_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce", storageKey: "icgs-sede-auth" }
  });
  window.__sb = sb;

  var sesion = null, nivel = 1, iniciado = false;
  var listo = (async function(){
    try { var r = await sb.auth.getSession(); sesion = r.data.session || null; } catch(e){ sesion = null; }
    if (sesion) {
      try { var n = await sb.rpc("nivel_usuario"); if (!n.error) nivel = n.data || 2; } catch(e){}
      try { var ea = await sb.rpc("estado_admin"); if (!ea.error && ea.data) window.SEDE_ADMIN = ea.data; } catch(e){}
    }
    // Limpia ?code= de la dirección tras volver de un enlace de correo
    try { if (/[?&]code=/.test(location.search)) history.replaceState(null, "", location.pathname + location.hash); } catch(e){}
    iniciado = true;
  })();

  /* Cambios de sesión: la sede se vuelve a cargar con la nueva identidad */
  var recuperando = false, cerrandoAqui = false;
  sb.auth.onAuthStateChange(function(ev, s){
    if (ev === "PASSWORD_RECOVERY") { recuperando = true; try { sessionStorage.setItem("icgs-recuperar", "1"); } catch(e){} mostrarNuevaClave(); return; }
    if (ev === "SIGNED_IN") { var antes = sesion; sesion = s; if (iniciado && !antes && !recuperando && !window.__sinRecarga) setTimeout(function(){ location.reload(); }, 50); }
    if (ev === "SIGNED_OUT") { var habia = sesion; sesion = null; if (iniciado && habia) { if (!cerrandoAqui) { try { if (!sessionStorage.getItem("icgs-aviso")) sessionStorage.setItem("icgs-aviso", "Su sesión se ha cerrado. Vuelva a entrar para continuar."); } catch(e){} } setTimeout(function(){ location.hash = "inicio"; location.reload(); }, 50); } }
    if (ev === "TOKEN_REFRESHED" && s) sesion = s;
  });

  /* ===== Almacén de documentos ===== */
  var clone = function(v){ return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); };
  var padre = function(p){ return p.replace(/\/[^\/]+$/, ""); };
  var idDe = function(p){ return p.split("/").pop(); };
  function err(e){
    var x = new Error((e && e.message) || "Error de la base de datos");
    x.code = e && (e.code === "42501" || /row-level security|permission/i.test(e.message || "")) ? "permission_denied" : (e && e.code === "P0002" ? "not_found" : (e && e.code) || "error");
    return x;
  }
  var snapDoc = function(p, row){ return { exists: !!row, id: idDe(p), ref: { path: p }, data: function(){ return row ? clone(row.data) : undefined; } }; };
  var snapCol = function(rows){
    var docs = rows.map(function(r){ return { id: idDe(r.path), exists: true, ref: { path: r.path }, data: function(){ return clone(r.data); } }; });
    return { docs: docs, size: docs.length, empty: !docs.length, forEach: function(f){ docs.forEach(f); } };
  };
  async function leerDoc(p){
    var r = await sb.from("docs").select("path,data").eq("path", p).maybeSingle();
    if (r.error) throw err(r.error);
    return r.data;
  }
  async function leerCol(c){
    var todas = [], desde = 0, paso = 1000;
    for (;;) {
      var r = await sb.from("docs").select("path,data").eq("parent", c).order("path").range(desde, desde + paso - 1);
      if (r.error) throw err(r.error);
      todas = todas.concat(r.data || []);
      if (!r.data || r.data.length < paso) break;
      desde += paso;
    }
    return todas;
  }

  /* Escuchas: se refrescan con los avisos en tiempo real, tras cada escritura propia y cada cierto tiempo */
  var escuchas = [];
  function refrescar(l){
    if (l.cerrada) return;
    clearTimeout(l.t);
    l.t = setTimeout(async function(){
      try {
        if (l.tipo === "doc") { var row = await leerDoc(l.ruta); if (!l.cerrada) { l.ok = true; l.errores = 0; l.fn(snapDoc(l.ruta, row)); } }
        else { var rows = await leerCol(l.ruta); if (!l.cerrada) { l.ok = true; l.errores = 0; l.fn(snapCol(rows)); } }
      } catch(e) {
        if (l.cerrada) return;
        /* Un fallo pasajero (red al despertar el equipo, renovación de la sesión) no debe vaciar lo que ya se ve:
           solo se avisa a la sede si nunca se llegó a leer, y se reintenta con espera creciente */
        l.errores = (l.errores || 0) + 1;
        if (!l.ok && l.fallo) { try { l.fallo(e); } catch(x){} }
        if (l.errores <= 6 && e.code !== "permission_denied") setTimeout(function(){ refrescar(l); }, Math.min(30000, 1500 * Math.pow(2, l.errores - 1)));
      }
    }, 40);
  }
  function avisar(p){
    var c = padre(p);
    escuchas.forEach(function(l){ if ((l.tipo === "doc" && l.ruta === p) || (l.tipo === "col" && l.ruta === c)) refrescar(l); });
  }
  function escuchar(tipo, ruta, fn, fallo){
    var l = { tipo: tipo, ruta: ruta, fn: fn, fallo: fallo, cerrada: false, t: null };
    escuchas.push(l); refrescar(l);
    return function(){ l.cerrada = true; var i = escuchas.indexOf(l); if (i >= 0) escuchas.splice(i, 1); };
  }
  var canal = null;
  function abrirCanal(){
    try {
      canal = sb.channel("docs-cambios")
        .on("postgres_changes", { event: "*", schema: "public", table: "docs" }, function(m){
          var p = (m.new && m.new.path) || (m.old && m.old.path);
          if (p) avisar(p); else escuchas.forEach(refrescar);
        })
        .subscribe();
    } catch(e) {}
  }
  setInterval(function(){ if (!document.hidden) escuchas.forEach(refrescar); }, 45000);
  document.addEventListener("visibilitychange", function(){ if (!document.hidden) escuchas.forEach(refrescar); });

  function ref(p){
    return {
      path: p,
      get: async function(){ return snapDoc(p, await leerDoc(p)); },
      set: async function(d){
        var r = await sb.from("docs").upsert({ path: p, parent: padre(p), data: clone(d) || {} }, { onConflict: "path" });
        if (r.error) throw err(r.error); avisar(p);
      },
      update: async function(d){
        var r = await sb.rpc("doc_mezclar", { p: p, cambios: clone(d) || {} });
        if (r.error) throw err(r.error); avisar(p);
      },
      delete: async function(){
        var r = await sb.from("docs").delete().eq("path", p);
        if (r.error) throw err(r.error); avisar(p);
      },
      onSnapshot: function(fn, fallo){ return escuchar("doc", p, fn, fallo); }
    };
  }
  var db = {
    doc: function(p){ return ref(p); },
    collection: function(c){
      return {
        path: c,
        doc: function(id){ return ref(c + "/" + id); },
        get: async function(){ return snapCol(await leerCol(c)); },
        onSnapshot: function(fn, fallo){ return escuchar("col", c, fn, fallo); }
      };
    },
    horaServidor: async function(){ var r = await sb.rpc("ahora"); return r.error ? new Date().toISOString() : new Date(r.data).toISOString(); }
  };

  var user = {
    id: async function(){ return sesion ? sesion.user.id : null; },
    canEdit: async function(){ return nivel >= 3; },
    isOwner: function(){ return nivel >= 4; },
    me: async function(){ return sesion ? { id: sesion.user.id, email: sesion.user.email } : null; }
  };

  var downloads = {
    save: async function(o){
      var url = URL.createObjectURL(o.data), a = document.createElement("a");
      a.href = url; a.download = o.filename || "documento"; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function(){ URL.revokeObjectURL(url); }, 60000);
      return { ok: true };
    }
  };

  window.claude = {
    use: async function(n){
      await listo;
      if (n === "db") { if (!canal) abrirCanal(); return db; }
      if (n === "user") return user;
      if (n === "downloads") return downloads;
      return null;
    }
  };

  /* ===== Acceso: entrar, darse de alta, recordar y cambiar la contraseña ===== */
  var volverA = function(){ return location.origin + location.pathname + (location.hash || ""); };
  var traducir = function(e){
    var m = (e && e.message) || "";
    if (/invalid login credentials/i.test(m)) return "El correo o la contraseña no son correctos.";
    if (/email not confirmed/i.test(m)) return "Todavía no ha confirmado su correo. Abra el mensaje que le hemos enviado y pulse el enlace.";
    if (/already registered|already been registered|user already exists/i.test(m)) return "Ya existe un acceso con ese correo. Entre con su contraseña o pida restablecerla.";
    if (/password should be at least|weak password/i.test(m)) return "La contraseña es demasiado corta o sencilla.";
    if (/rate limit|too many/i.test(m)) return "Demasiados intentos. Espere unos minutos y vuelva a intentarlo.";
    if (/invalid email|unable to validate email/i.test(m)) return "La dirección de correo no es válida.";
    return m || "No se ha podido completar la operación. Inténtelo de nuevo.";
  };
  window.sedeAuth = {
    email: function(){ return sesion ? sesion.user.email : ""; },
    entrar: async function(email, pass){
      var r = await sb.auth.signInWithPassword({ email: String(email || "").trim(), password: pass || "" });
      if (r.error) return { error: traducir(r.error) };
      return { ok: true };
    },
    registrar: async function(email, pass){
      var r = await sb.auth.signUp({ email: String(email || "").trim(), password: pass || "", options: { emailRedirectTo: volverA() } });
      if (r.error) return { error: traducir(r.error) };
      if (r.data && r.data.user && Array.isArray(r.data.user.identities) && !r.data.user.identities.length)
        return { error: "Ya existe un acceso con ese correo. Entre con su contraseña o pida restablecerla." };
      return { ok: true, confirmar: !(r.data && r.data.session) };
    },
    recordar: async function(email){
      var r = await sb.auth.resetPasswordForEmail(String(email || "").trim(), { redirectTo: location.origin + location.pathname + "#acceso" });
      if (r.error) return { error: traducir(r.error) };
      return { ok: true };
    },
    cambiarClave: async function(actual, nueva){
      if (!sesion) return { error: "Su sesión ha caducado. Vuelva a entrar." };
      var v = await sb.auth.signInWithPassword({ email: sesion.user.email, password: actual || "" });
      if (v.error) return { error: "La contraseña actual no es correcta." };
      var r = await sb.auth.updateUser({ password: nueva });
      if (r.error) return { error: traducir(r.error) };
      return { ok: true };
    },
    nuevaClave: async function(nueva){
      var r = await sb.auth.updateUser({ password: nueva });
      if (r.error) return { error: traducir(r.error) };
      return { ok: true };
    },
    /* Crear una cuenta (persona no asociada): acceso con correo y contraseña y alta de sus datos en la sede */
    crearCuenta: async function(email, pass, datos){
      var errReg = { dni: "El DNI o NIE no es válido. Revise el número y la letra.", dni_existe: "Ya hay una persona usuaria de la sede con ese DNI o NIE. Si es usted, use el enlace de activación que le envió el Instituto o póngase en contacto con él.", ya_registrada: "Esta cuenta ya tiene sus datos registrados en la sede.", datos: "Revise el nombre, los apellidos y el resto de los datos.", sin_sesion: "Su sesión ha caducado. Vuelva a entrar." };
      if (email) {
        window.__sinRecarga = true;
        var r = await window.sedeAuth.registrar(email, pass);
        if (r.error) { window.__sinRecarga = false; return { error: r.error }; }
        if (r.confirmar) { window.__sinRecarga = false; return { error: "Le hemos enviado un correo a " + email + ". Ábralo, pulse el enlace para confirmar su dirección y vuelva a esta página para terminar." }; }
      }
      var x = await sb.rpc("registrar_persona", { datos: datos });
      var fallo = x.error ? traducir(x.error) : (!x.data || !x.data.ok) ? (errReg[(x.data || {}).error] || "No se ha podido crear la cuenta.") : null;
      if (fallo) {
        if (!email) return { error: fallo };
        try { sessionStorage.setItem("icgs-reg", JSON.stringify({ datos: datos, error: fallo })); } catch(e){}
        location.hash = "registro"; location.reload(); return { error: fallo };
      }
      try { sessionStorage.setItem("icgs-aviso", "Su cuenta se ha creado. Ya puede presentar solicitudes."); } catch(e){}
      location.hash = "carpeta"; location.reload(); return { ok: true };
    },
    salir: async function(motivo){
      try { if (motivo) sessionStorage.setItem("icgs-aviso", motivo); } catch(e){}
      try { if (window.SEDE_ADMIN && window.SEDE_ADMIN.abierta) await sb.rpc("cerrar_admin"); } catch(e){}
      cerrandoAqui = true;
      try { await sb.auth.signOut({ scope: "local" }); } catch(e){}
      location.hash = "inicio"; location.reload();
    }
  };

  /* Clave de administración: abre la administración en esta sesión durante 30 minutos, renovables con la actividad */
  var errClave = { incorrecta: "La clave de administración no es correcta.", bloqueada: "Demasiados intentos fallidos. La administración queda bloqueada 15 minutos.", debil: "La clave debe tener al menos 10 caracteres, con letras y números.", sin_clave: "Todavía no ha creado su clave de administración.", no_admin: "Su cuenta no tiene permisos de administración.", sin_sesion: "Su sesión ha caducado. Vuelva a entrar." };
  window.sedeRpc = async function(fn, args){ var r = await sb.rpc(fn, args || {}); if (r.error) throw r.error; return r.data; };
  window.sedeAdmin = {
    estado: function(){ return window.SEDE_ADMIN || { es_admin: false }; },
    abrir: async function(clave){
      var r = await sb.rpc("abrir_admin", { clave: clave || "" });
      if (r.error) return { error: traducir(r.error) };
      if (!r.data || !r.data.ok) return { error: errClave[(r.data || {}).error] || "No se ha podido abrir la administración." };
      try { sessionStorage.setItem("icgs-aviso", "Administración abierta."); } catch(e){}
      location.hash = "admin"; location.reload(); return { ok: true };
    },
    fijar: async function(actual, nueva){
      var r = await sb.rpc("fijar_clave_admin", { actual: actual || null, nueva: nueva || "" });
      if (r.error) return { error: traducir(r.error) };
      if (!r.data || !r.data.ok) return { error: errClave[(r.data || {}).error] || "No se ha podido guardar la clave." };
      return { ok: true };
    },
    cerrar: async function(){
      try { await sb.rpc("cerrar_admin"); } catch(e){}
      try { sessionStorage.setItem("icgs-aviso", "Ha cerrado la administración."); } catch(e){}
      location.hash = "inicio"; location.reload();
    }
  };
  setInterval(async function(){
    var ea = window.SEDE_ADMIN;
    if (!sesion || !ea || !ea.abierta) return;
    if (Date.now() - ultimaActividad() > 5 * 60000) {
      var r0 = await sb.rpc("estado_admin");
      if (!r0.error && r0.data && !r0.data.abierta) { try { sessionStorage.setItem("icgs-aviso", "La administración se ha cerrado por inactividad."); } catch(e){} location.reload(); }
      return;
    }
    var r = await sb.rpc("renovar_admin");
    if (!r.error && !r.data) { try { sessionStorage.setItem("icgs-aviso", "La administración se ha cerrado por inactividad."); } catch(e){} location.reload(); }
  }, 4 * 60000);

  /* Cierre por inactividad */
  /* La actividad se comparte entre las pestañas abiertas de la sede: una pestaña olvidada no cierra la sesión mientras se trabaja en otra */
  var ultimaLocal = Date.now(), ultimaGuardada = 0;
  function marcarActividad(){ ultimaLocal = Date.now(); if (ultimaLocal - ultimaGuardada > 15000) { ultimaGuardada = ultimaLocal; try { localStorage.setItem("icgs-actividad", String(ultimaLocal)); } catch(e){} } }
  function ultimaActividad(){ var c = 0; try { c = +localStorage.getItem("icgs-actividad") || 0; } catch(e){} return Math.max(ultimaLocal, c); }
  window.sedeActividad = ultimaActividad;
  marcarActividad();
  ["click", "keydown", "scroll", "touchstart", "mousemove"].forEach(function(ev){ document.addEventListener(ev, marcarActividad, { passive: true, capture: true }); });
  setInterval(function(){ if (sesion && !recuperando && Date.now() - ultimaActividad() > INACTIVIDAD_MIN * 60000) window.sedeAuth.salir("Su sesión se ha cerrado por inactividad."); }, 30000);

  /* Ventana para elegir la nueva contraseña al volver del correo de restablecimiento */
  function mostrarNuevaClave(){
    if (document.getElementById("sb-nueva")) return;
    var pintar = function(){
      var d = document.createElement("div");
      d.id = "sb-nueva";
      d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-labelledby", "sb-nueva-t");
      d.style.cssText = "position:fixed;inset:0;background:rgba(4,42,49,.55);display:grid;place-items:center;z-index:9999;padding:1rem";
      d.innerHTML = '<form style="background:#fff;max-width:26rem;width:100%;padding:1.6rem;border-top:4px solid #0b3d47;display:grid;gap:.9rem;font:inherit">'
        + '<h2 id="sb-nueva-t" style="margin:0;font-size:1.2rem;color:#0b3d47">Elija su nueva contraseña</h2>'
        + '<p style="margin:0;color:#4a5560;font-size:.92rem">Debe tener al menos 8 caracteres e incluir letras y números.</p>'
        + '<label style="display:grid;gap:.3rem;font-size:.9rem">Nueva contraseña<input type="password" id="sb-n1" autocomplete="new-password" required style="font:inherit;padding:.55rem;border:1px solid #b8c2c8"></label>'
        + '<label style="display:grid;gap:.3rem;font-size:.9rem">Repita la contraseña<input type="password" id="sb-n2" autocomplete="new-password" required style="font:inherit;padding:.55rem;border:1px solid #b8c2c8"></label>'
        + '<div id="sb-nmsg" role="alert" style="color:#a3231a;font-size:.9rem"></div>'
        + '<button type="submit" style="font:inherit;background:#0b3d47;color:#fff;border:0;padding:.65rem 1rem;cursor:pointer">Guardar la contraseña</button></form>';
      document.body.appendChild(d);
      setTimeout(function(){ var i = document.getElementById("sb-n1"); if (i) i.focus(); }, 50);
      d.querySelector("form").addEventListener("submit", async function(e){
        e.preventDefault();
        var a = document.getElementById("sb-n1").value, b = document.getElementById("sb-n2").value, m = document.getElementById("sb-nmsg");
        if (a.length < 8 || !/[A-Za-zÁÉÍÓÚÑáéíóúñ]/.test(a) || !/\d/.test(a)) { m.textContent = "La contraseña debe tener al menos 8 caracteres, con letras y números."; return; }
        if (a !== b) { m.textContent = "Las contraseñas no coinciden."; return; }
        var r = await window.sedeAuth.nuevaClave(a);
        if (r.error) { m.textContent = r.error; return; }
        recuperando = false; try { sessionStorage.removeItem("icgs-recuperar"); sessionStorage.setItem("icgs-aviso", "Su contraseña se ha cambiado."); } catch(x){}
        location.hash = "carpeta"; location.reload();
      });
    };
    if (document.body) pintar(); else document.addEventListener("DOMContentLoaded", pintar);
  }
  try { if (sessionStorage.getItem("icgs-recuperar")) listo.then(function(){ if (sesion) { recuperando = true; mostrarNuevaClave(); } }); } catch(e){}
})();
