(function(){
'use strict';
const KEY='pontes.perfis.locais.v1',SESSION='pontes.sessao.local.v1';
const read=()=>JSON.parse(localStorage.getItem(KEY)||'{"users":[],"audit":[]}');
function write(db){localStorage.setItem(KEY,JSON.stringify(db));}
const SEEDED_ADMIN={"id":"65ff9182-225f-4499-b9bd-92b70712cc9d","name":"Vinicius Gomes","login":"vinicius gomes","role":"admin","active":true,"version":1,"salt":"da217454ba7d83abbaae5802b9acc301","hash":"0d54628249c4e13070a6cd670e2084d63efb00f5a186b46fae59839d7bc8959a"};
const EQUIPMENT_NAMES={bailey:'Bailey',portada:'Portada',passadeira:'Passadeira',bote:'Bote',motor:'Motor'};
const SEEDED_ADMINS=[{...SEEDED_ADMIN,equipment:['bailey','portada']},...[{"id":"e604a111-601f-41e9-a569-d9575837d4dd","name":"Thiago Cunha","login":"thiago cunha","role":"admin","active":true,"version":1,"salt":"ac5151d5e765b73b639276cac7b5fd39","hash":"ee0d21aa83b1ca69281ac8fc30a46e97d9fe88ad0fcf06a04191b2ffddaaab0a","equipment":["passadeira"]},{"id":"88c621a5-e523-48d6-969b-6e0c84c1b3f9","name":"Diogo Cintra","login":"diogo cintra","role":"admin","active":true,"version":1,"salt":"1a6904db088616f66218b19eb377ca55","hash":"0f6bbbbd7386062e1079585584844b306809d0d956b9898d569fddda48288d8f","equipment":["bote","motor"]}]];
const initial=read();
if(!initial.migrations?.includes('admins-equipagens-v1')){
 initial.equipmentAdmins=initial.equipmentAdmins||{};
 for(const seed of SEEDED_ADMINS){let user=initial.users.find(u=>u.login.trim().replace(/\s+/g,' ').toLowerCase()===seed.login);
  if(!user){user=JSON.parse(JSON.stringify(seed));initial.users.push(user);}
  else {if(user.role!=='admin'||!user.active)user.version=(user.version||1)+1;user.role='admin';user.active=true;user.equipment=[...new Set([...(user.equipment||[]),...seed.equipment])];}
  for(const equipment of seed.equipment)initial.equipmentAdmins[equipment]=user.id;
 }
 initial.migrations=[...(initial.migrations||[]),'admins-equipagens-v1'];write(initial);
}

const roleName=r=>r==='admin'?'Administrador':r==='operator'?'Operador':'Visitante';
function current(){try{const s=JSON.parse(sessionStorage.getItem(SESSION)||'null');return read().users.find(u=>u.id===s?.id&&u.active&&u.version===s.version)||null;}catch{return null;}}
function requireAccess(admin=false,writing=false){const u=current();if(!u)throw Error('Entre com seu usuário local para continuar.');if(admin&&u.role!=='admin')throw Error('Esta ação é exclusiva do administrador.');if(writing&&u.role==='visitor')throw Error('Visitante pode consultar, baixar arquivos e usar o motor, mas não pode gravar alterações.');return u;}
function audit(action){const db=read();db.audit.push({at:new Date().toISOString(),user:current()?.login||'configuração inicial',action});db.audit=db.audit.slice(-1000);write(db);}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function credential(password,salt){if(!crypto.subtle)throw Error('Use um navegador atualizado em HTTPS ou abra o arquivo localmente.');const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:Uint8Array.from(salt.match(/../g),v=>parseInt(v,16)),iterations:150000,hash:'SHA-256'},key,256);return Array.from(new Uint8Array(bits),v=>v.toString(16).padStart(2,'0')).join('');}
async function makeUser(name,login,password,role){if(password.length<8)throw Error('A senha precisa ter pelo menos 8 caracteres.');login=login.trim().replace(/\s+/g,' ').toLowerCase();if(!/^[a-z0-9._ -]{3,60}$/.test(login))throw Error('Usuário: use de 3 a 60 letras sem acentos, espaços, números, ponto, traço ou sublinhado.');const salt=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');return{id:crypto.randomUUID(),name:name.trim()||login,login,role,active:true,version:1,salt,hash:await credential(password,salt)};}
window.PontesLocalAccess={current,requireAccess,audit};
// Propaga as mesmas verificações aos módulos srcdoc, que compartilham a origem.

function publicReportForm(form){return form?.id==='capacity-report-form';}
const mutationPattern=/criar|nova?\b|novo\b|cadastr|registr|salvar|gravar|confirmar|conferir|lan[çc]ar|concluir|finalizar|executar|editar|alterar|excluir|apagar|limpar|zerar|restaurar|importar|migra[çc]|remover|devolver|retornar|movimentar|emprestar|baixar saldo|aplicar|definir|adicionar|incluir|vincular|desvincular|dar baixa|atualizar|reabrir|cancelar cautela|carregar saldos|loadDocumentaryStock|addJob|addWarehouse|addEquipment|editStock|saveCapacityForDisplay|removeCapacityFromDisplay/i;
function actionWrites(el){
 const handler=el.getAttribute('onclick')||'',label=el.textContent.trim();
 // Permissões explícitas de consulta/exportação têm precedência sobre texto genérico.
 if(publicReportForm(el.closest('form')))return false;
 if(/^(?:navigate|openEquipment)\s*\(/.test(handler.trim()))return false;
 if(el.closest('nav'))return false;
 if(/^(?:printCapacity|downloadCautela|showCautelaDetails|openQrGenerator|print|exportMaterial)\s*\(/.test(handler.trim()))return false;
 const text=[label,el.title,el.id,el.name,handler].join(' ');
 return mutationPattern.test(text)||el.matches('input[type=submit]')||el.matches('input[type=file]')&&!/qr|imagem.*qr/i.test(text);
}
function formWrites(form){return !publicReportForm(form)&&!/calcul|simul|consulta|busca|filtro|search|motor/i.test([form.id,form.name,form.getAttribute('onsubmit')].join(' '));}

function guardRealm(w){
 if(w.__pontesGuard)return;w.__pontesGuard=true;w.PontesGuardRealm=guardRealm;
 let store;
 Object.defineProperty(w,'BaileyStore',{configurable:true,get:()=>store,set(value){store=value;for(const name of ['command','maintenance','importState','migrate']){const fn=store[name];if(typeof fn!=='function')continue;store[name]=async function(...args){const who=requireAccess(false,true);const result=await fn.apply(this,args);audit(name+(args[0]?.type?':'+args[0].type:''));return result;};}}});
 w.document.addEventListener('click',e=>{if(e.target.closest?.('#local-access'))return;const el=e.target.closest?.('button,a,input[type=submit],input[type=file]');if(!el)return;try{requireAccess(false,actionWrites(el));}catch(err){e.preventDefault();e.stopImmediatePropagation();alert(err.message);}},true);
 w.document.addEventListener('submit',e=>{if(e.target.closest?.('#local-access'))return;try{requireAccess(false,formWrites(e.target));}catch(err){e.preventDefault();e.stopImmediatePropagation();alert(err.message);}},true);
 installRealmHooks(w);
 const scan=()=>{for(const frame of w.document.querySelectorAll('iframe')){if(frame.__accessObserved)continue;frame.__accessObserved=true;frame.addEventListener('load',()=>{try{guardRealm(frame.contentWindow);}catch{}});}};
 new w.MutationObserver(scan).observe(w.document,{childList:true,subtree:true});scan();
}
function installRealmHooks(w){
 const proto=w.Storage?.prototype;
 if(proto&&!proto.__pontesStorageGuard){Object.defineProperty(proto,'__pontesStorageGuard',{value:true});const set=proto.setItem,remove=proto.removeItem,clear=proto.clear;
 proto.setItem=function(key,value){const u=current();if(u?.role==='visitor'&&this===w.localStorage&&key!==KEY){
  if(key==='pontes-v3'){const previous=JSON.parse(this.getItem(key)||'{}'),next=JSON.parse(value);delete previous.scenario;delete next.scenario;if(JSON.stringify(previous)!==JSON.stringify(next))throw Error('Visitante não pode modificar registros do painel.');return;}
  throw Error('Visitante não pode salvar configurações ou registros.');
 }return set.call(this,key,value);};
 proto.removeItem=function(key){if(current()?.role==='visitor'&&this===w.localStorage)requireAccess(false,true);return remove.call(this,key);};
 proto.clear=function(){if(current()?.role==='visitor'&&this===w.localStorage)requireAccess(false,true);return clear.call(this);};}
 const dbProto=w.IDBObjectStore?.prototype;
 if(dbProto&&!dbProto.__pontesWriteGuard){Object.defineProperty(dbProto,'__pontesWriteGuard',{value:true});for(const name of ['put','add','delete','clear']){const original=dbProto[name];dbProto[name]=function(...args){if(current()?.role==='visitor')requireAccess(false,true);return original.apply(this,args);};}}
 const descriptor=Object.getOwnPropertyDescriptor(w.HTMLIFrameElement?.prototype||{},'srcdoc');
 if(descriptor?.set&&!descriptor.set.__pontesHook){const set=function(v){return descriptor.set.call(this,'<script>parent.PontesGuardRealm(window);<\/script>'+v);};set.__pontesHook=true;Object.defineProperty(w.HTMLIFrameElement.prototype,'srcdoc',{...descriptor,set});}
 const inner=Object.getOwnPropertyDescriptor(w.Element?.prototype||{},'innerHTML');
 if(inner?.set&&!inner.set.__pontesHook){const set=function(v){if(typeof v==='string'&&v.includes('srcdoc='))v=v.replace(/srcdoc="/g,'srcdoc="&lt;script&gt;parent.PontesGuardRealm(window);&lt;/script&gt;');return inner.set.call(this,v);};set.__pontesHook=true;Object.defineProperty(w.Element.prototype,'innerHTML',{...inner,set});}
}
window.PontesLocalAccess.actionWrites=actionWrites;
window.PontesLocalAccess.formWrites=formWrites;
guardRealm(window);
window.PontesGuardRealm=guardRealm;
function mount(){
 const style=document.createElement('style');style.textContent='#local-access{font:14px Segoe UI,sans-serif;color:#173c30}#access-lock{position:fixed;inset:0;z-index:2147483600;background:#edf1eb;display:grid;place-items:center;padding:18px;overflow:auto}#access-card{background:white;border:1px solid #cdd8ce;border-radius:12px;padding:28px;width:min(470px,95vw)}#local-access label{display:block;margin-top:12px}#local-access input,#local-access select{width:100%;padding:10px;border:1px solid #bfcfc3;border-radius:5px}#local-access button{padding:10px 14px;margin:6px 5px 0 0;border:1px solid #244d40;border-radius:5px;background:#244d40;color:white;cursor:pointer}#access-bar{position:fixed;right:14px;bottom:14px;z-index:1000;background:white;border:1px solid #bfcfc3;border-radius:8px;padding:10px;box-shadow:0 2px 12px #0002;max-width:95vw}#access-modal{position:fixed;inset:4vh 5vw;z-index:2147483601;background:white;border:2px solid #244d40;border-radius:12px;padding:22px;overflow:auto}#access-modal table{width:100%}#access-error{color:#aa2d20;min-height:22px}body.access-locked>*:not(#local-access){visibility:hidden!important}@media print{#local-access{display:none!important}}';document.head.append(style);
 const host=document.createElement('div');host.id='local-access';document.body.append(host);
 function error(err){const e=host.querySelector('#access-error');if(e)e.textContent=err.message;else alert(err.message);}
 function login(register=false){document.body.classList.add('access-locked');host.innerHTML=`<div id="access-lock"><div id="access-card"><h1 style="font-size:25px">Equipagens de Pontes</h1><h2>${register?'Crie sua conta':'Entre no sistema'}</h2><p>${register?'Seu cadastro terá o cargo de Visitante. O administrador pode conceder acesso de Operador.':'Informe seu usuário e senha para acessar.'}</p><form>${register?'<label>Nome completo<input name="name" required autocomplete="name"></label>':''}<label>Usuário<input name="login" required autocomplete="username"></label><label>Senha<input name="password" type="password" required minlength="8" autocomplete="${register?'new-password':'current-password'}"></label>${register?'<label>Confirmar senha<input name="confirm" type="password" required minlength="8" autocomplete="new-password"></label>':''}<p id="access-error" role="alert"></p><button>${register?'Cadastrar e entrar':'Entrar'}</button></form><button type="button" id="switch-entry">${register?'Já tenho conta — entrar':'Não tenho conta — cadastrar'}</button><p style="font-size:12px">Acesso local neste navegador.</p></div></div>`;
 host.querySelector('#switch-entry').onclick=()=>login(!register);
 host.querySelector('form').onsubmit=async e=>{e.preventDefault();const b=e.target.querySelector('button');b.disabled=true;try{const v=Object.fromEntries(new FormData(e.target));let u;if(register){if(v.password!==v.confirm)throw Error('As senhas não coincidem.');u=await makeUser(v.name,v.login,v.password,'visitor');const d=read();if(d.users.some(x=>x.login===u.login))throw Error('Este usuário já está cadastrado.');d.users.push(u);write(d);}else{u=read().users.find(x=>x.login===v.login.trim().replace(/\s+/g,' ').toLowerCase()&&x.active);if(!u||await credential(v.password,u.salt)!==u.hash)throw Error('Usuário ou senha incorretos.');}sessionStorage.setItem(SESSION,JSON.stringify({id:u.id,version:u.version}));audit(register?'cadastro de visitante':'entrada');bar();}catch(err){error(err);}finally{b.disabled=false;}};
 }
 function bar(){const u=current();if(!u)return login();document.body.classList.remove('access-locked');host.innerHTML=`<div id="access-bar"><strong>${esc(u.name)}</strong> · ${roleName(u.role)} local<br>${u.role==='admin'?esc(Object.entries(read().equipmentAdmins||{}).filter(([,id])=>id===u.id).map(([key])=>EQUIPMENT_NAMES[key]||key).join(' · '))+'<br>':''}${u.role==='admin'?'<button id="users">Usuários</button>':''}<button id="password">Minha senha</button><button id="logout">Sair</button></div>`;host.querySelector('#logout').onclick=()=>{audit('saída');sessionStorage.removeItem(SESSION);login();};host.querySelector('#password').onclick=()=>password();if(u.role==='admin')host.querySelector('#users').onclick=users;}
 function modal(content){host.querySelector('#access-modal')?.remove();const m=document.createElement('div');m.id='access-modal';m.setAttribute('role','dialog');m.setAttribute('aria-modal','true');m.innerHTML='<button id="close-access">Fechar</button>'+content+'<p id="access-error" role="alert"></p>';host.append(m);m.querySelector('#close-access').onclick=()=>m.remove();return m;}
 function password(){const m=modal('<h2>Alterar minha senha</h2><form><label>Senha atual<input name="old" type="password" required autocomplete="current-password"></label><label>Nova senha<input name="next" type="password" minlength="8" required autocomplete="new-password"></label><label>Confirmar nova senha<input name="confirm" type="password" minlength="8" required autocomplete="new-password"></label><button>Salvar senha</button></form>');m.querySelector('form').onsubmit=async e=>{e.preventDefault();try{const u=requireAccess(),v=Object.fromEntries(new FormData(e.target));if(await credential(v.old,u.salt)!==u.hash)throw Error('Senha atual incorreta.');if(v.next!==v.confirm)throw Error('As senhas não coincidem.');const updated=await makeUser(u.name,u.login,v.next,u.role);const db=read(),found=db.users.find(x=>x.id===u.id);Object.assign(found,{salt:updated.salt,hash:updated.hash,version:found.version+1});write(db);sessionStorage.setItem(SESSION,JSON.stringify({id:found.id,version:found.version}));audit('alteração de senha própria');bar();}catch(err){error(err);}};}
 function users(){requireAccess(true);const db=read();const m=modal(`<h2>Usuários e responsáveis pelas equipagens</h2><p>O administrador gerencia os cadastrados e seus cargos. Operador tem acesso livre às funções do site. Visitante consulta, baixa relatórios/arquivos e usa o motor, sem gravar registros.</p><table><thead><tr><th>Nome / usuário</th><th>Perfil</th><th>Equipagens sob responsabilidade</th><th>Situação</th><th>Ação</th></tr></thead><tbody>${db.users.map(u=>`<tr><td>${esc(u.name)} / ${esc(u.login)}</td><td>${u.role==='admin'?'Administrador':`<select data-role="${u.id}"><option value="visitor" ${u.role==='visitor'?'selected':''}>Visitante</option><option value="operator" ${u.role==='operator'?'selected':''}>Operador</option></select>`}</td><td>${esc(Object.entries(db.equipmentAdmins||{}).filter(([,id])=>id===u.id).map(([key])=>EQUIPMENT_NAMES[key]||key).join(', ')||'—')}</td><td>${u.active?'Ativo':'Inativo'}</td><td><button data-toggle="${u.id}">${u.active?'Desativar':'Ativar'}</button></td></tr>`).join('')}</tbody></table><h3>Cadastrar usuário</h3><form><label>Nome<input name="name" required></label><label>Usuário<input name="login" required autocomplete="off"></label><label>Perfil<select name="role"><option value="visitor">Visitante</option><option value="operator">Operador</option></select></label><label>Senha inicial<input name="password" type="password" required minlength="8" autocomplete="new-password"></label><button>Cadastrar</button></form><h3>Atividades de acesso e gravação</h3><pre>${esc(db.audit.slice(-30).reverse().map(x=>`${x.at} · ${x.user} · ${x.action}`).join('\n'))}</pre>`);
 m.querySelectorAll('[data-role]').forEach(select=>select.onchange=()=>{try{requireAccess(true);const d=read(),u=d.users.find(x=>x.id===select.dataset.role);if(!u||u.role==='admin'||!['visitor','operator'].includes(select.value))throw Error('Cargo inválido.');u.role=select.value;u.version++;write(d);audit('cargo de '+u.login+': '+u.role);users();}catch(err){error(err);}});
 m.querySelectorAll('[data-toggle]').forEach(b=>b.onclick=()=>{try{const me=requireAccess(true),d=read(),u=d.users.find(x=>x.id===b.dataset.toggle);if(u.id===me.id)throw Error('Você não pode desativar sua própria conta.');if(u.active&&u.role==='admin'&&d.users.filter(x=>x.active&&x.role==='admin').length<=1)throw Error('É necessário manter um administrador ativo.');u.active=!u.active;u.version++;write(d);audit('situação de usuário: '+u.login);users();}catch(err){error(err);}});
 m.querySelector('form').onsubmit=async e=>{e.preventDefault();try{requireAccess(true);const v=Object.fromEntries(new FormData(e.target)),u=await makeUser(v.name,v.login,v.password,v.role);requireAccess(true);const d=read();if(d.users.some(x=>x.login===u.login))throw Error('Este usuário já existe.');d.users.push(u);write(d);audit('cadastro: '+u.login);users();}catch(err){error(err);}};
 }
 // O painel de acesso é separado dos comandos do aplicativo.
 host.addEventListener('click',e=>e.stopPropagation());host.addEventListener('submit',e=>e.stopPropagation());
 if(current())bar();else login();
 window.addEventListener('storage',e=>{if(e.key===KEY&&!current())login();});
 setInterval(()=>{if(!current()&&!host.querySelector('#access-lock'))login();},3000);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
})();

