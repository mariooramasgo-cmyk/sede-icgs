/* ===== Crear una cuenta en la sede (personas no asociadas) ===== */
const REG_CAMPOS=[["nombre","Nombre",true,"given-name"],["apellidos","Apellidos",true,"family-name"],["dni","DNI o NIE",true,"off"],["telefono","Teléfono",false,"tel"],["domicilio","Domicilio",false,"street-address"],["municipio","Municipio",false,"address-level2"],["codigo_postal","Código postal",false,"postal-code"]];
function vRegistro(){
  const b=band([["#inicio","Inicio"],["","Crear una cuenta"]],"Crear una cuenta en la sede","Para presentar solicitudes en la sede necesita una cuenta. Las personas asociadas reciben su enlace de activación del Instituto; si no es asociado, puede crear aquí la suya.");
  if(S.dbState==="cargando")return page(b,`<p class="help">Comprobando el acceso…</p>`);
  if(S.uid&&identidad())return page(b,`<div class="notice ok"><b>Ya tiene una cuenta en la sede</b> a nombre de ${esc(identidad().nombre+" "+identidad().apellidos)}${identidad().socio?", como persona asociada":""}. <a href="#carpeta">Ir a Mi carpeta</a>.</div>`);
  const d=S.regDatos||{},err=S.regErr?`<div class="notice bad" role="alert" style="margin:0">${esc(S.regErr)}</div>`:"";
  const campo=([k,l,req,ac])=>`<div class="fld"><label for="rg-${k}">${l}${req?'<span class="req">*</span>':""}</label><input type="text" id="rg-${k}" autocomplete="${ac}" value="${esc(d[k]||"")}" ${k==="dni"?'style="text-transform:uppercase"':""}></div>`;
  return page(b,`<form id="f-registro" novalidate style="max-width:760px;display:grid;gap:1.2rem">${err}
    ${S.uid?`<div class="notice" style="margin:0">Ha entrado con <b>${esc(sedeAuth.email())}</b>. Complete sus datos para terminar de crear su cuenta.</div>`
    :`<fieldset class="fs"><legend><span>1</span>Acceso</legend><div class="fs-grid">
      <div class="fld full"><label for="rg-email">Correo electrónico<span class="req">*</span></label><input type="email" id="rg-email" autocomplete="username" value="${esc(d.email||"")}"><span class="help">Con él entrará en la sede y recibirá los avisos.</span></div></div>
      <div style="margin-top:1rem">${camposPass("rgp","","Contraseña")}</div></fieldset>`}
    <fieldset class="fs"><legend><span>${S.uid?1:2}</span>Sus datos</legend><div class="fs-grid">${REG_CAMPOS.map(campo).join("")}</div>
      <p class="help" style="margin-top:.8rem">El nombre, los apellidos y el DNI o NIE quedan fijados en su cuenta y aparecerán en sus solicitudes. Para cambiarlos después tendrá que pedirlo al Instituto.</p></fieldset>
    <fieldset class="fs"><legend><span>${S.uid?2:3}</span>Declaración</legend>
      <label class="chk"><input type="checkbox" id="rg-ok" ${d.ok?"checked":""}><span>Declaro que los datos son ciertos y que he leído la <a href="#legal-privacidad">información sobre protección de datos</a>.</span></label></fieldset>
    <div style="display:flex;gap:.8rem;flex-wrap:wrap;align-items:center"><button class="btn primary" type="submit" ${S.regEnviando?"disabled":""}>${S.regEnviando?"Creando la cuenta…":"Crear mi cuenta"}</button>${S.uid?"":`<a href="#acceso" class="lnk">Ya tengo cuenta: entrar</a>`}</div>
    <p class="help" style="margin:0">Las cuentas creadas aquí son de personas no asociadas. Si es usted persona asociada, use el enlace de activación que le envió el Instituto.</p></form>`);
}
async function enviarRegistro(){
  const v=k=>(($("#rg-"+k)||{}).value||"").trim();
  const d={};REG_CAMPOS.forEach(([k])=>d[k]=v(k));d.dni=d.dni.toUpperCase().replace(/[\s.-]/g,"");d.ok=$("#rg-ok").checked;
  if(!S.uid)d.email=v("email");
  S.regDatos=d;
  const falta=REG_CAMPOS.filter(([k,,req])=>req&&!d[k]).map(([,l])=>l);
  if(!S.uid&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email)){S.regErr="Escriba una dirección de correo válida.";return render(true)}
  if(falta.length){S.regErr="Complete: "+falta.join(", ")+".";return render(true)}
  if(!dniValido(d.dni)){S.regErr="El DNI o NIE no es válido. Revise el número y la letra.";return render(true)}
  if(!d.ok){S.regErr="Debe marcar la declaración para crear la cuenta.";return render(true)}
  let pass=null;if(!S.uid){const vp=validarNueva("rgp",d.dni);if(vp.err){S.regErr=vp.err;return render(true)}pass=vp.p}
  S.regErr="";S.regEnviando=true;render(true);
  const datos={nombre:d.nombre,apellidos:d.apellidos,dni:d.dni,telefono:d.telefono,domicilio:d.domicilio,municipio:d.municipio,codigo_postal:d.codigo_postal};
  const r=await sedeAuth.crearCuenta(S.uid?null:d.email,pass,datos);
  S.regEnviando=false;
  if(r.error){S.regErr=r.error;return render(true)}
}
