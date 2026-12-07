/* ===== Clave de administración (Supabase) ===== */
const claveValida=a=>a.length>=10&&/[A-Za-z]/.test(a)&&/\d/.test(a);
function formClaveAdmin(){
  const ea=sedeAdmin.estado(),err=S.claErr?`<div class="notice bad" role="alert" style="margin:0">${esc(S.claErr)}</div>`:"";
  if(!ea.tiene_clave)return `<form id="f-clave-admin" novalidate style="max-width:560px;display:grid;gap:1rem">
    <div class="notice" style="margin:0"><b>Cree su clave de administración.</b> Es una segunda contraseña, distinta de la de su acceso, que se le pedirá cada vez que entre en la administración. Debe tener al menos 10 caracteres, con letras y números.</div>${err}
    <div class="fld"><label for="cla-n1">Clave de administración<span class="req">*</span></label><input type="password" id="cla-n1" autocomplete="off"></div>
    <div class="fld"><label for="cla-n2">Repita la clave<span class="req">*</span></label><input type="password" id="cla-n2" autocomplete="off"></div>
    <div><button class="btn primary" type="submit">Guardar la clave y entrar</button></div></form>`;
  return `<form id="f-clave-admin" novalidate style="max-width:460px;display:grid;gap:1rem">${err}
    <div class="fld"><label for="cla-clave">Clave de administración</label><input type="password" id="cla-clave" autocomplete="off"></div>
    <div><button class="btn primary" type="submit">Entrar en la administración</button></div>
    <p class="help" style="margin:0">La administración se cierra sola tras 30 minutos sin actividad. Puede cambiar la clave en «Mis datos».</p></form>`;
}
async function enviarClaveAdmin(){
  const ea=sedeAdmin.estado();let r;
  if(!ea.tiene_clave){const a=$("#cla-n1").value,b=$("#cla-n2").value;
    if(!claveValida(a)){S.claErr="La clave debe tener al menos 10 caracteres, con letras y números.";return render(true)}
    if(a!==b){S.claErr="Las claves no coinciden.";return render(true)}
    r=await sedeAdmin.fijar(null,a);if(r.error){S.claErr=r.error;return render(true)}
    try{sessionStorage.setItem("icgs-aviso","Clave de administración creada.")}catch(e){}
    location.hash="admin";location.reload();return}
  r=await sedeAdmin.abrir($("#cla-clave").value);if(r&&r.error){S.claErr=r.error;render(true)}
}
function bloqueClaveAdmin(){
  const ea=sedeAdmin.estado();if(!ea.es_admin||!ea.tiene_clave)return "";
  return `<form id="f-clave-admin-cambio" novalidate style="margin-top:1.4rem"><fieldset class="fs"><legend><span>4</span>Clave de administración</legend>
    <div class="fs-grid"><div class="fld"><label for="ca-actual">Clave actual<span class="req">*</span></label><input type="password" id="ca-actual" autocomplete="off"></div>
    <div class="fld"><label for="ca-n1">Nueva clave<span class="req">*</span></label><input type="password" id="ca-n1" autocomplete="off"></div>
    <div class="fld"><label for="ca-n2">Repita la nueva clave<span class="req">*</span></label><input type="password" id="ca-n2" autocomplete="off"></div></div>
    <p class="help">Al menos 10 caracteres, con letras y números.</p><div id="ca-msg" style="margin-top:1rem"></div>
    <div class="actions"><button class="btn primary" type="submit">Cambiar la clave de administración</button></div></fieldset></form>`;
}
async function cambiarClaveAdmin(){
  const msg=$("#ca-msg"),a=$("#ca-n1").value,b=$("#ca-n2").value;
  if(!claveValida(a)){msg.innerHTML=`<div class="notice bad" role="alert">La clave debe tener al menos 10 caracteres, con letras y números.</div>`;return}
  if(a!==b){msg.innerHTML=`<div class="notice bad" role="alert">Las claves no coinciden.</div>`;return}
  const r=await sedeAdmin.fijar($("#ca-actual").value,a);
  if(r.error){msg.innerHTML=`<div class="notice bad" role="alert">${esc(r.error)}</div>`;return}
  document.activeElement&&document.activeElement.blur();toast("Clave de administración cambiada");render(true);
}
