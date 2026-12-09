"""Genera index.html (la web publicada) a partir de fuente/sede.html y fuente/sb-shim.js.
Necesita la librería de Supabase: npm i @supabase/supabase-js@2 en /tmp/sbjs, o la ruta en SB_LIB."""
import pathlib
BASE = pathlib.Path(__file__).parent
s = (BASE / "sede.html").read_text()

def R(o, n, c=1):
    global s
    k = s.count(o)
    assert k == c, (k, o[:120])
    s = s.replace(o, n)

# 1. Dirección propia de la sede (enlaces de activación, códigos QR y verificación)
R('const SEDE_ENLACE="https://claude.ai/artifact/GpENup2AsoV5hyHPK4DqaZ";',
  'const SEDE_ENLACE=location.origin+location.pathname;')

# 2. El acceso es el de Supabase (correo y contraseña): no hay segunda contraseña con el DNI
R('function tieneClave(){return !!(S.cuenta&&S.cuenta.pass)}',
  'function tieneClave(){return !window.SEDE_SB&&!!(S.cuenta&&S.cuenta.pass)}')
R('  const v=(PROTEGIDAS.includes(S.view)&&necesitaLogin())?vLogin:',
  '  const v=(PROTEGIDAS.includes(S.view)&&(necesitaLogin()||(window.SEDE_SB&&!S.uid&&S.dbState==="ok"&&S.view!=="tramite")))?vLogin:')
R('function formLogin(){\n  const id=identidad();',
  'function formLogin(){\n  if(window.SEDE_SB&&!S.uid)return formAccesoSb();\n  const id=identidad();')
R('"Iniciar sesión","Para continuar, identifíquese con su DNI y su contraseña.");',
  '"Iniciar sesión",window.SEDE_SB?"Para continuar, entre con su correo electrónico y su contraseña.":"Para continuar, identifíquese con su DNI y su contraseña.");')
R(':`<p class="desc" style="margin:0">No se ha podido identificar su acceso. Abra la sede con su sesión de usuario iniciada.</p>`}',
  ':window.SEDE_SB?formAccesoSb():`<p class="desc" style="margin:0">No se ha podido identificar su acceso. Abra la sede con su sesión de usuario iniciada.</p>`}')
R('function cerrarSesion(){escribirSesion(null);',
  'function cerrarSesion(){if(window.SEDE_SB){sedeAuth.salir("Ha cerrado la sesión.");return}escribirSesion(null);')
R('if(!force&&$("#f-login, #f-activar, #f-restablecer, #f-pub"))return renderShell();',
  'if(!force&&$("#f-login, #f-activar, #f-restablecer, #f-pub, #f-sb-login, #f-sb-alta, #f-clave-admin, #f-registro"))return renderShell();')
# Cabecera: botón para cerrar la sesión
R('`<span class="quien"><b>Sin usuario en la sede</b><small><a href="#acceso">Cómo acceder</a></small></span>`',
  '`<span class="quien"><b>Sin usuario en la sede</b><small><a href="#acceso">Cómo acceder</a></small></span>${window.SEDE_SB?`<button type="button" class="lnk" data-act="logout">Cerrar sesión</button>`:""}`')
R(':`<a href="#datos">Mis datos</a>`}`\n    :S.dbState==="cargando"',
  ':`<a href="#datos">Mis datos</a>${window.SEDE_SB?`<button type="button" class="lnk" data-act="logout">Cerrar sesión</button>`:""}`}`\n    :S.dbState==="cargando"')

# 3. Activación: primero se crea el acceso (correo y contraseña); después se confirma el DNI
R('''  if(!S.uid)return page(b,S.dbState==="cargando"?`<p class="help">Comprobando el acceso…</p>`:`<div class="notice warn">Para continuar es necesario abrir la sede con su sesión de usuario iniciada.</div>`);''',
  '''  if(!S.uid)return page(b,S.dbState==="cargando"?`<p class="help">Comprobando el acceso…</p>`:window.SEDE_SB?formAltaSb():`<div class="notice warn">Para continuar es necesario abrir la sede con su sesión de usuario iniciada.</div>`);''')
R('''Para entrar en la sede utilice su DNI y su contraseña.</div>''',
  '''Para entrar en la sede utilice ${window.SEDE_SB?"su correo electrónico y su contraseña":"su DNI y su contraseña"}.</div>''')
R('''    <fieldset class="fs"><legend><span>3</span>Contraseña de acceso</legend><p class="help">Para entrar en la sede utilizará como usuario su DNI (<b class="num">${esc(d.dni)}</b>) y esta contraseña.</p>${camposPass("act",d.dni,"Contraseña")}</fieldset>
    <fieldset class="fs"><legend><span>4</span>Declaración</legend>''',
  '''    ${window.SEDE_SB?`<fieldset class="fs"><legend><span>3</span>Acceso</legend><p class="help">Entrará en la sede con el correo <b>${esc(sedeAuth.email())}</b> y la contraseña que acaba de elegir.</p>${sedeAuth.email().toLowerCase()!==String(d.email||"").toLowerCase()?`<div class="notice warn" style="margin-top:.6rem">Ha creado su acceso con un correo distinto del que consta en el Instituto (${esc(d.email)}). Puede continuar; los avisos se enviarán al correo que consta en el Instituto.</div>`:""}</fieldset>`
    :`<fieldset class="fs"><legend><span>3</span>Contraseña de acceso</legend><p class="help">Para entrar en la sede utilizará como usuario su DNI (<b class="num">${esc(d.dni)}</b>) y esta contraseña.</p>${camposPass("act",d.dni,"Contraseña")}</fieldset>`}
    <fieldset class="fs"><legend><span>4</span>Declaración</legend>''')
R('''  const d=S.actData,v=validarNueva("act",d.dni);''',
  '''  const d=S.actData,v=window.SEDE_SB?{}:validarNueva("act",d.dni);''')
R('''  const ahora=new Date().toISOString(),pass=await cifrarPass(v.p);
  try{await db.doc("cuentas/"+S.uid).set({token:S.tokenAct,fecha:ahora,pass});
    S.cuenta={token:S.tokenAct,fecha:ahora,pass};''',
  '''  const ahora=new Date().toISOString(),pass=window.SEDE_SB?null:await cifrarPass(v.p);
  const cta=window.SEDE_SB?{token:S.tokenAct,fecha:ahora,email:sedeAuth.email()}:{token:S.tokenAct,fecha:ahora,pass};
  try{await db.doc("cuentas/"+S.uid).set(cta);
    S.cuenta=cta;''')

# 4. Restablecer la contraseña desde la administración: se envía el correo de Supabase
R('''async function resetUsuario(){
  const u={...S.usuarios[S.usrSel]};if(!u.id||u.estado!=="activo")return;''',
  '''async function resetUsuario(){
  const u={...S.usuarios[S.usrSel]};if(!u.id||u.estado!=="activo")return;
  if(window.SEDE_SB){const c=S.cuentas[u.uid]||{},em=c.email||u.email;if(!em){toast("No consta el correo de acceso de esta persona.");return}
    const r=await sedeAuth.recordar(em);if(r.error){toast(r.error);return}
    u.historial=[...(u.historial||[]),{fecha:new Date().toISOString(),accion:"Envío del correo para restablecer la contraseña a "+em}];
    try{await db.doc("usuarios/"+u.id).set(sinId(u));S.usuarios[u.id]=u;render(true)}catch(e){}
    traza("usr.reset",`${u.nombre} ${u.apellidos}`,{usr:u.id});toast("Se ha enviado a "+em+" un correo para elegir una nueva contraseña.");return}''')
R('''    const c=S.cuentas[u.uid]||{},resetVivo=u.resetToken&&u.resetCaduca>new Date().toISOString();''',
  '''    const c=S.cuentas[u.uid]||{},resetVivo=!window.SEDE_SB&&u.resetToken&&u.resetCaduca>new Date().toISOString();''')
R('''<dt>Contraseña</dt><dd>${c.pass?"Establecida el "+canaria(c.pass.fecha,false):"Sin establecer"}</dd></dl>''',
  '''${window.SEDE_SB?`<dt>Correo de acceso</dt><dd>${esc(c.email||"—")}</dd>`:`<dt>Contraseña</dt><dd>${c.pass?"Establecida el "+canaria(c.pass.fecha,false):"Sin establecer"}</dd>`}</dl>''')
R(''':`<button class="btn" data-act="usr-reset">Restablecer contraseña</button><p class="help" style="margin:0">Genera un enlace de un solo uso, válido 48 horas, para que la persona elija una nueva contraseña.</p>`}`;''',
  ''':window.SEDE_SB?`<button class="btn" data-act="usr-reset">Enviar correo para restablecer la contraseña</button><p class="help" style="margin:0">La persona recibirá en su correo de acceso un enlace para elegir una nueva contraseña.</p>`:`<button class="btn" data-act="usr-reset">Restablecer contraseña</button><p class="help" style="margin:0">Genera un enlace de un solo uso, válido 48 horas, para que la persona elija una nueva contraseña.</p>`}`;''')

# 5. Mis datos: cambiar la contraseña de acceso
R('''function bloqueClave(){
  if(!S.cuenta)return "";''', '''function bloqueClave(){
  if(window.SEDE_SB)return S.uid?bloqueClaveSb():"";
  if(!S.cuenta)return "";''')
R('''async function cambiarClave(){''', '''async function cambiarClave(){
  if(window.SEDE_SB)return sbCambiarClave();''')

# 5 bis. Clave de administración (segunda contraseña para abrir la administración)
R('  if(!S.admin)return page(band(crumbs,"Administración",""),`<div class="notice">Esta sección está reservada a la administración de la sede.</div>`);',
  '  if(!S.admin&&window.SEDE_SB&&window.SEDE_ADMIN&&SEDE_ADMIN.es_admin)return page(band(crumbs,"Administración","Para entrar en la administración, introduzca su clave de administración."),formClaveAdmin());\n  if(!S.admin)return page(band(crumbs,"Administración",""),`<div class="notice">Esta sección está reservada a la administración de la sede.</div>`);')
R('  const adm=document.getElementById("pie-admin");if(adm)adm.hidden=!puedeAdministrar();',
  '  const adm=document.getElementById("pie-admin");if(adm)adm.hidden=window.SEDE_SB?false:!puedeAdministrar();')
R('<button type="button" class="sn-plegar" data-act="nav-mini"', '${window.SEDE_SB?`<button type="button" class="sn-salir" data-act="adm-cerrar" title="Cerrar la administración">${icoA("salir")}<span class="sn-t">Cerrar la administración</span></button>`:""}<button type="button" class="sn-plegar" data-act="nav-mini"')

# 5 ter. Crear una cuenta (personas no asociadas) y acceso a los procedimientos
R('  else if(h==="acceso"||h==="datos"){S.view=h;S.errDatos={}}',
  '  else if(h==="acceso"||h==="datos"){S.view=h;S.errDatos={}}\n  else if(h==="registro"){S.view="registro"}')
R('acceso:vAcceso,datos:vDatos,activar:vActivar}[S.view]||vInicio;', 'acceso:vAcceso,datos:vDatos,activar:vActivar,registro:vRegistro}[S.view]||vInicio;')

# 6. Formularios y acciones propios del acceso con Supabase
R('''/* ===== Activación y restablecimiento (lado del interesado) ===== */''', r'''/* ===== Acceso con correo y contraseña (Supabase) ===== */
function formAccesoSb(){
  return `<form id="f-sb-login" novalidate style="display:grid;gap:1rem">
    <p class="desc" style="margin:0">Entre con su correo electrónico y su contraseña.</p>
    ${S.sbErr?`<div class="notice bad" role="alert" style="margin:0">${esc(S.sbErr)}</div>`:""}${S.sbInfo?`<div class="notice ok" role="status" style="margin:0">${esc(S.sbInfo)}</div>`:""}
    <div class="fld"><label for="sb-email">Correo electrónico</label><input type="email" id="sb-email" autocomplete="username" value="${esc(S.sbEmail||"")}"></div>
    <div class="fld"><label for="sb-pass">Contraseña</label><input type="password" id="sb-pass" autocomplete="current-password"></div>
    <div style="display:flex;gap:.8rem;flex-wrap:wrap;align-items:center"><button class="btn primary" type="submit">Entrar</button><button type="button" class="lnk" data-act="sb-olvido">He olvidado mi contraseña</button></div>
    <p class="help" style="margin:0">¿No tiene cuenta? <a href="#registro">Cree una cuenta</a>. Si es persona asociada, use el enlace de activación que le envió el Instituto.</p></form>`;
}
function formAltaSb(){
  if(S.sbModo==="entrar")return `<div style="max-width:560px">${formAccesoSb()}<p class="help" style="margin-top:1rem"><button type="button" class="lnk" data-act="sb-modo" data-m="alta">Todavía no tengo acceso: crearlo</button></p></div>`;
  if(S.sbConfirmar)return `<div class="notice ok" style="max-width:760px"><b>Le hemos enviado un correo a ${esc(S.sbEmail)}.</b> Ábralo y pulse el enlace para confirmar su dirección; volverá a esta página para terminar de activar su cuenta.</div>`;
  return `<form id="f-sb-alta" novalidate style="max-width:560px;display:grid;gap:1rem">
    <div class="notice" style="margin:0"><b>Paso 1 de 2. Cree su acceso a la sede.</b> Use su correo electrónico y elija una contraseña. En el paso siguiente confirmará sus datos.</div>
    ${S.sbErr?`<div class="notice bad" role="alert" style="margin:0">${esc(S.sbErr)}</div>`:""}
    <div class="fld"><label for="sb-a-email">Correo electrónico<span class="req">*</span></label><input type="email" id="sb-a-email" autocomplete="username" value="${esc(S.sbEmail||"")}"></div>
    ${camposPass("sba","","Contraseña")}
    <div style="display:flex;gap:.8rem;flex-wrap:wrap;align-items:center"><button class="btn primary" type="submit">Crear mi acceso</button><button type="button" class="lnk" data-act="sb-modo" data-m="entrar">Ya tengo acceso: entrar</button></div></form>`;
}
async function sbEntrar(){
  const em=$("#sb-email").value.trim(),p=$("#sb-pass").value;S.sbEmail=em;S.sbInfo="";
  if(!em||!p){S.sbErr="Escriba su correo y su contraseña.";return render(true)}
  const r=await sedeAuth.entrar(em,p);if(r.error){S.sbErr=r.error;return render(true)}
  S.sbErr="";if(S.view==="acceso")location.hash="carpeta";
}
async function sbAlta(){
  const em=$("#sb-a-email").value.trim();S.sbEmail=em;
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)){S.sbErr="Escriba una dirección de correo válida.";return render(true)}
  const v=validarNueva("sba","");if(v.err){S.sbErr=v.err;return render(true)}
  const r=await sedeAuth.registrar(em,v.p);if(r.error){S.sbErr=r.error;return render(true)}
  S.sbErr="";if(r.confirmar){S.sbConfirmar=true;render(true)}
}
async function sbOlvido(){
  const i=$("#sb-email"),em=i?i.value.trim():"";S.sbEmail=em;
  if(!em){S.sbErr="Escriba su correo electrónico y vuelva a pulsar «He olvidado mi contraseña».";S.sbInfo="";return render(true)}
  const r=await sedeAuth.recordar(em);
  if(r.error){S.sbErr=r.error;S.sbInfo=""}else{S.sbErr="";S.sbInfo="Si hay un acceso con ese correo, recibirá un mensaje con un enlace para elegir una nueva contraseña."}
  render(true);
}
function bloqueClaveSb(){
  return `<form id="f-clave" novalidate style="margin-top:1.4rem"><fieldset class="fs"><legend><span>3</span>Cambiar contraseña</legend>
    <p class="help">Correo de acceso: <b>${esc(sedeAuth.email())}</b></p>
    <div class="fs-grid"><div class="fld"><label for="cp-actual">Contraseña actual<span class="req">*</span></label><input type="password" id="cp-actual" autocomplete="current-password"></div></div>
    <div style="margin-top:1rem">${camposPass("cp",(identidad()||{}).dni)}</div><div id="cp-msg" style="margin-top:1rem"></div>
    <div class="actions"><button class="btn primary" type="submit">Cambiar contraseña</button></div></fieldset></form>${bloqueClaveAdmin()}`;
}
async function sbCambiarClave(){
  const msg=$("#cp-msg"),v=validarNueva("cp",(identidad()||{}).dni);
  if(v.err){msg.innerHTML=`<div class="notice bad" role="alert">${esc(v.err)}</div>`;return}
  const r=await sedeAuth.cambiarClave($("#cp-actual").value,v.p);
  if(r.error){msg.innerHTML=`<div class="notice bad" role="alert">${esc(r.error)}</div>`;return}
  document.activeElement&&document.activeElement.blur();toast("Contraseña actualizada");render(true);
}

''' + (BASE / "sb-admin.js").read_text() + (BASE / "sb-registro.js").read_text() + r'''
/* ===== Activación y restablecimiento (lado del interesado) ===== */''')
R('''  else if(e.target.id==="f-login")iniciarSesion();''', '''  else if(e.target.id==="f-login")iniciarSesion();
  else if(e.target.id==="f-sb-login")sbEntrar();
  else if(e.target.id==="f-sb-alta")sbAlta();
  else if(e.target.id==="f-clave-admin")enviarClaveAdmin();
  else if(e.target.id==="f-registro")enviarRegistro();
  else if(e.target.id==="f-clave-admin-cambio")cambiarClaveAdmin();''')
R('''  else if(a==="logout")cerrarSesion();''', '''  else if(a==="logout")cerrarSesion();
  else if(a==="sb-olvido")sbOlvido();
  else if(a==="sb-modo"){S.sbModo=b.dataset.m;S.sbErr="";render(true)}
  else if(a==="adm-cerrar")sedeAdmin.cerrar();''')
# Aviso pendiente tras recargar (sesión cerrada, contraseña cambiada…)
R('''/* ===== Arranque ===== */
fromHash(true);''', '''/* ===== Arranque ===== */
fromHash(true);
try{const av=sessionStorage.getItem("icgs-aviso");if(av){sessionStorage.removeItem("icgs-aviso");setTimeout(()=>toast(av),400)}}catch(e){}\ntry{const rg=JSON.parse(sessionStorage.getItem("icgs-reg")||"null");if(rg){sessionStorage.removeItem("icgs-reg");S.regDatos=rg.datos;S.regErr=rg.error}}catch(e){}''')
R('Abre la sede con tu sesión de Claude iniciada para consultar y presentar trámites.', 'Compruebe su conexión a internet y vuelva a cargar la página.')

# 7. Librería de Supabase y capa de datos, antes del programa de la sede
import os
lib = pathlib.Path(os.environ.get("SB_LIB","/tmp/sbjs/node_modules/@supabase/supabase-js/dist/umd/supabase.js")).read_text()
shim = (BASE / "sb-shim.js").read_text()
R('<script>\n/* ===== Constantes', '<script>' + lib.replace("</script", "<\\/script") + '</script>\n<script>' + shim + '</script>\n<script>\n/* ===== Constantes')

salida = os.environ.get("SB_OUT", str(BASE.parent / "index.html"))
pathlib.Path(salida).write_text(s)
print(salida, len(s))
