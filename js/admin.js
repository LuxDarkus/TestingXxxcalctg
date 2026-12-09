/* Client-side admin for TEST branch only. Authorization is a convenience gate, not security. */
const ADMIN_ACCESS_KEY = 'miniAppAdminAccess';
const MAINTENANCE_STORAGE_KEY = 'miniAppMaintenanceSettings';
const TARIFFS_STORAGE_KEY = 'miniAppTariffsOverride';
let adminIds = [];
let maintenanceSettings = {scope:'off', message:'Раздел временно недоступен. Ведутся технические работы.', eta:''};
let editableTariffs = null;
let adminConfigs = {discounts:null,family:null,calculations:null,clone:null,announcements:null};

function getTelegramUserId() {
  try { return String(window.Telegram?.WebApp?.initDataUnsafe?.user?.id || ''); } catch (_) { return ''; }
}
function isAdminUser() { const id=getTelegramUserId(); return !!id && adminIds.includes(id); }
function openAdminPanel() {
  if (!isAdminUser()) { alert('Административный доступ не настроен для этого Telegram ID.'); return; }
  const panel=document.getElementById('adminPanel'); if(panel) panel.style.display='block';
  loadAdminFields();
}
function closeAdminPanel() { const panel=document.getElementById('adminPanel'); if(panel) panel.style.display='none'; }
function loadAdminFields() {
  const scope=document.getElementById('maintenanceScope'), msg=document.getElementById('maintenanceMessage'), eta=document.getElementById('maintenanceEta');
  if(scope) scope.value=maintenanceSettings.scope;
  if(msg) msg.value=maintenanceSettings.message;
  if(eta) eta.value=maintenanceSettings.eta;
  const ta=document.getElementById('adminTariffsJson'); if(ta && editableTariffs) ta.value=JSON.stringify(editableTariffs,null,2);
  Object.entries(adminConfigs).forEach(([key,value])=>{const el=document.getElementById('admin'+key[0].toUpperCase()+key.slice(1)+'Json');if(el&&value)el.value=JSON.stringify(value,null,2);});
}
function saveMaintenanceSettings() {
  if(!isAdminUser()) return;
  maintenanceSettings={scope:document.getElementById('maintenanceScope').value,message:document.getElementById('maintenanceMessage').value.trim(),eta:document.getElementById('maintenanceEta').value.trim(),updatedAt:new Date().toISOString()};
  try { localStorage.setItem(MAINTENANCE_STORAGE_KEY,JSON.stringify(maintenanceSettings)); } catch(e) {}
  applyMaintenanceSettings();
  const st=document.getElementById('adminStatus'); if(st) st.textContent='Сохранено в этом браузере. Для распространения среди сотрудников скачай JSON и опубликуй data/maintenance.json в тестовой ветке.';
}
function getMaintenanceKeys(scope) {
  if(scope==='off') return [];
  if(scope==='all') return ['clone','tariffs','yota'];
  return String(scope||'').split(',').filter(k=>['clone','tariffs','yota'].includes(k));
}
function applyMaintenanceSettings() {
  const keys=getMaintenanceKeys(maintenanceSettings.scope);
  const overlay=document.getElementById('maintenanceOverlay');
  const current=document.querySelector('.page.active');
  const currentKey=current?.id?.replace('page-','');
  if(currentKey && keys.includes(currentKey) && !isAdminUser()) { const fallback=getAvailableTab(keys); if(fallback) navigateAvailableTab(fallback); showMaintenanceNotice(currentKey); }
  if(overlay && (!keys.length || isAdminUser())) overlay.style.display='none';
}
function getAvailableTab(locked=getMaintenanceKeys(maintenanceSettings.scope)){return ['clone','tariffs','yota'].find(k=>!locked.includes(k))||null;}
function navigateAvailableTab(tab){document.querySelectorAll('.page').forEach(p=>p.classList.toggle('active',p.id==='page-'+tab));document.querySelectorAll('.nav-item').forEach(n=>n.classList.toggle('active',n.id==='nav-'+tab));}
function closeMaintenanceNotice(){const locked=getMaintenanceKeys(maintenanceSettings.scope),target=getAvailableTab(locked);const overlay=document.getElementById('maintenanceOverlay');if(overlay)overlay.style.display='none';if(target)navigateAvailableTab(target);}
function showMaintenanceNotice(key) {
  const overlay=document.getElementById('maintenanceOverlay'); if(!overlay) return;
  const msg=maintenanceSettings.message || 'Раздел временно недоступен.';
  const eta=maintenanceSettings.eta ? `<p>Ожидаемое восстановление: ${escapeHtml(maintenanceSettings.eta)}</p>` : '';
  const locked=getMaintenanceKeys(maintenanceSettings.scope);const choices=['clone','tariffs','yota'].filter(k=>!locked.includes(k));const buttons=choices.map(k=>`<button onclick="closeMaintenanceNotice();navigateAvailableTab('${k}')" style="margin:5px;padding:10px 14px;border-radius:10px">Перейти: ${k==='clone'?'Клон':k==='tariffs'?'МегаФон':'Yota'}</button>`).join('');
  overlay.style.cssText='display:flex;position:fixed;inset:0;z-index:99999;background:rgba(15,23,42,.96);color:#fff;align-items:center;justify-content:center;padding:24px;text-align:center;';
  overlay.innerHTML=`<div style="max-width:520px"><button onclick="closeMaintenanceNotice()" aria-label="Закрыть" style="float:right;padding:8px 12px">✕ Закрыть</button><h2>🛠️ Технические работы</h2><p>${escapeHtml(msg)}</p>${eta}<p style="font-size:12px;opacity:.75">Недоступный раздел: ${escapeHtml(key)}</p><p>Выберите доступный раздел:</p>${buttons}</div>`;
}
function escapeHtml(v){return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
async function downloadJson(filename,data){
 const text=JSON.stringify(data,null,2)+'\n';const blob=new Blob([text],{type:'application/json'});
 // Telegram WebView often ignores an automatic hidden-anchor download. Show a visible user-tappable link instead.
 const url=URL.createObjectURL(blob);let modal=document.getElementById('jsonDownloadModal');if(!modal){modal=document.createElement('div');modal.id='jsonDownloadModal';modal.style.cssText='position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.78);display:flex;align-items:center;justify-content:center;padding:16px;';document.body.appendChild(modal);}
 modal.innerHTML=`<div style="width:min(520px,100%);background:var(--card-bg,#fff);color:var(--text-color,#111);border-radius:16px;padding:18px;box-shadow:0 10px 35px #0005"><h3 style="margin-top:0">Экспорт файла</h3><p>${escapeHtml(filename)} готов. В Telegram нажмите на ссылку ниже, чтобы открыть или сохранить файл.</p><a href="${url}" download="${escapeHtml(filename)}" target="_blank" rel="noopener" style="display:block;text-align:center;padding:13px;border-radius:10px;background:#1687e8;color:white;text-decoration:none;font-weight:bold">⬇ Скачать ${escapeHtml(filename)}</a><button type="button" onclick="copyExportText()" style="width:100%;margin-top:8px;padding:11px">Копировать JSON</button><button type="button" onclick="closeJsonDownload()" style="width:100%;margin-top:8px;padding:11px">Закрыть</button><textarea id="jsonExportText" readonly style="width:100%;height:80px;margin-top:8px;opacity:.75">${escapeHtml(text)}</textarea></div>`;
 modal.style.display='flex';modal.dataset.url=url;modal.dataset.filename=filename;modal.dataset.json=text;
}
async function shareExportFile(){const modal=document.getElementById('jsonDownloadModal');if(!modal)return;try{const file=new File([modal.dataset.json||''],modal.dataset.filename||'export.json',{type:'application/json'});if(navigator.share&&navigator.canShare&&navigator.canShare({files:[file]})){await navigator.share({files:[file],title:modal.dataset.filename||'JSON'});}else alert('Поделиться файлом через системное меню на этом устройстве не поддерживается. Используйте ссылку «Скачать».');}catch(e){if(e?.name!=='AbortError')alert('Не удалось открыть меню отправки файла: '+e.message);}}
async function copyExportText(){const text=document.getElementById('jsonExportText')?.value||'';try{if(window.Telegram?.WebApp?.clipboardWriteText){window.Telegram.WebApp.clipboardWriteText(text);alert('JSON отправлен в буфер обмена Telegram.');return;}await navigator.clipboard.writeText(text);alert('JSON скопирован.');}catch(e){const ta=document.getElementById('jsonExportText');if(ta){ta.focus();ta.select();alert('Выделите текст и скопируйте вручную.');}}}
function closeJsonDownload(){const modal=document.getElementById('jsonDownloadModal');if(!modal)return;const url=modal.dataset.url;if(url)URL.revokeObjectURL(url);modal.style.display='none';modal.innerHTML='';}
async function importTariffFiles(event){if(!isAdminUser()||!editableTariffs)return;const files=[...(event.target.files||[])];if(!files.length)return;try{for(const file of files){const text=typeof file.text==='function'?await file.text():await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result||''));r.onerror=()=>reject(r.error);r.readAsText(file);});const data=JSON.parse(text);if(data.megafon&&data.yota){const previous=editableTariffs;editableTariffs={megafon:Object.fromEntries(Object.entries(data.megafon).map(([k,v])=>[k,{...v,price:previous.megafon?.[k]?.price??0}])),yota:Object.fromEntries(Object.entries(data.yota).map(([k,v])=>[k,{...v,price:previous.yota?.[k]?.price??0}]))};}else if(data.megafon||data.yotaAbonements){if(data.megafon)Object.entries(data.megafon).forEach(([k,v])=>{if(editableTariffs.megafon[k])editableTariffs.megafon[k].price=Number(v)||0;});if(data.yotaAbonements)Object.entries(data.yotaAbonements).forEach(([k,v])=>{if(editableTariffs.yota[k])editableTariffs.yota[k].price=Number(v)||0;});}else throw new Error('Формат файла не распознан как tariffs.json или prices.json.');}
localStorage.setItem(TARIFFS_STORAGE_KEY,JSON.stringify(editableTariffs));moscowTariffsData=editableTariffs.megafon||{};yotaAbonementPlans=editableTariffs.yota||{};refreshTariffPresentation();renderTariffVisualEditor();const st=document.getElementById('adminStatus');if(st)st.textContent='Импорт завершён. Проверьте данные, затем примените тарифы локально.';}catch(e){alert('Импорт тарифов не выполнен: '+e.message);}finally{event.target.value='';}}

function exportAdminBackup(){if(!isAdminUser())return;downloadJson('miniapp-test-backup.json',{maintenance:maintenanceSettings,tariffs:editableTariffs,configs:adminConfigs,exportedAt:new Date().toISOString()});}
function exportMaintenanceJson(){if(!isAdminUser())return;downloadJson('maintenance.json',maintenanceSettings);}
function exportTariffsJson(){if(!isAdminUser()||!editableTariffs)return;const t=JSON.parse(JSON.stringify(editableTariffs));Object.values(t.megafon||{}).forEach(v=>delete v.price);Object.values(t.yota||{}).forEach(v=>delete v.price);downloadJson('tariffs.json',t);}
function exportPricesJson(){if(!isAdminUser()||!editableTariffs)return;downloadJson('prices.json',{megafon:Object.fromEntries(Object.entries(editableTariffs.megafon||{}).map(([k,v])=>[k,Number(v.price)||0])),yotaAbonements:Object.fromEntries(Object.entries(editableTariffs.yota||{}).map(([k,v])=>[k,Number(v.price)||0]))});}
function applyConfigJson(name){
 if(!isAdminUser())return;const id='admin'+name[0].toUpperCase()+name.slice(1)+'Json';
 try{const parsed=JSON.parse(document.getElementById(id).value);adminConfigs[name]=parsed;localStorage.setItem('miniAppConfig_'+name,JSON.stringify(parsed));
  if(name==='family'&&typeof familyRules!=='undefined'){familyRules=parsed;if(typeof mskTariff!=='undefined'&&mskTariff)recalcMsk();if(document.getElementById('fee').value)calcManual();}
  if(name==='calculations'&&typeof calculationRules!=='undefined')calculationRules=parsed;
  if(name==='discounts'&&typeof calculationRules!=='undefined'){discountRules=parsed;calculationRules.abonementDiscountMultiplier=Object.fromEntries(Object.entries(parsed.abonements||{}).map(([k,v])=>[k,1-(Number(v.discountPercent)||0)/100]));if(typeof mskTariff!=='undefined'&&mskTariff)recalcMsk();if(document.getElementById('fee').value)calcManual();}
  if(name==='announcements'){/* configuration export is available; banner presentation is not part of the current source app */}
  const st=document.getElementById('adminStatus');if(st)st.textContent=name+' применено/сохранено локально. Для публикации скачай JSON и замени data/'+name+'.json в репозитории.';
 }catch(e){alert('JSON не применён: '+e.message);}
}
function exportConfigJson(name){if(!isAdminUser()||!adminConfigs[name])return;downloadJson(name+'.json',adminConfigs[name]);}

function applyTariffJson(){
  if(!isAdminUser())return;
  try {
    const parsed=JSON.parse(document.getElementById('adminTariffsJson').value);
    if(!parsed || typeof parsed.megafon!=='object' || typeof parsed.yota!=='object') throw new Error('Ожидаются разделы megafon и yota.');
    editableTariffs=parsed; localStorage.setItem(TARIFFS_STORAGE_KEY,JSON.stringify(parsed));
    if(typeof moscowTariffsData!=='undefined') moscowTariffsData=parsed.megafon;
    if(typeof yotaAbonementPlans!=='undefined') yotaAbonementPlans=parsed.yota;
    refreshTariffPresentation();
    const st=document.getElementById('adminStatus');if(st)st.textContent='Тарифы применены локально. Чтобы опубликовать для сотрудников, скачай tariffs.json и замени файл в GitHub.';
  } catch(e){alert('JSON не применён: '+e.message);}
}
function refreshTariffPresentation(){
  if(typeof renderMegafonTariffs==='function')renderMegafonTariffs();
  if(typeof renderYotaPlans==='function')renderYotaPlans();
  if(typeof selectedYotaPlanKey!=='undefined'&&selectedYotaPlanKey!==null&&document.getElementById('clientBanner')?.classList.contains('open')&&typeof openYotaBanner==='function')openYotaBanner(selectedYotaPlanKey);
  if(typeof mskTariff!=='undefined'&&mskTariff&&editableTariffs?.megafon?.[mskTariff.name]){
    const name=mskTariff.name;const t=editableTariffs.megafon[name];const btn=[...document.querySelectorAll('.tariff-btn')].find(b=>b.querySelector('.t-name')?.textContent===name);
    if(btn)selectMoscowTariff(btn,name,Number(t.price)||0);
  }
  if(typeof refreshActiveCustomerBanner==='function')refreshActiveCustomerBanner();
}


async function importAdminBackup(event){
 if(!isAdminUser())return;const file=event.target.files?.[0];if(!file)return;
 try{const fileText=typeof file.text==='function'?await file.text():await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result||''));reader.onerror=()=>reject(reader.error||new Error('Ошибка чтения файла'));reader.readAsText(file);});const data=JSON.parse(fileText);if(data.maintenance){maintenanceSettings=data.maintenance;localStorage.setItem(MAINTENANCE_STORAGE_KEY,JSON.stringify(maintenanceSettings));}if(data.tariffs){editableTariffs=data.tariffs;localStorage.setItem(TARIFFS_STORAGE_KEY,JSON.stringify(editableTariffs));}if(data.configs){adminConfigs=data.configs;for(const [name,value] of Object.entries(adminConfigs))if(value)localStorage.setItem('miniAppConfig_'+name,JSON.stringify(value));if(adminConfigs.family&&typeof familyRules!=='undefined')familyRules=adminConfigs.family;if(adminConfigs.calculations&&typeof calculationRules!=='undefined')calculationRules=adminConfigs.calculations;if(adminConfigs.clone){cloneSettings=adminConfigs.clone;calculationRules.clone=cloneSettings;}if(adminConfigs.discounts&&typeof calculationRules!=='undefined'){discountRules=adminConfigs.discounts;calculationRules.abonementDiscountMultiplier=Object.fromEntries(Object.entries(discountRules.abonements||{}).map(([k,v])=>[k,v.enabled===false?1:1-(Number(v.discountPercent)||0)/100]));}}loadAdminFields();applyMaintenanceSettings();refreshTariffPresentation();const st=document.getElementById('adminStatus');if(st)st.textContent='Резервная копия восстановлена локально.';}catch(e){alert('Не удалось импортировать JSON: '+e.message);}
}
async function initAdmin(){
 try{const r=await fetch('data/access.json');if(r.ok){const cfg=await r.json();adminIds=(cfg.admins||[]).map(String);}}catch(e){console.warn('access.json unavailable',e)}
 try{const r=await fetch('data/maintenance.json');if(r.ok)maintenanceSettings={...maintenanceSettings,...await r.json()};}catch(e){}
 try{const saved=JSON.parse(localStorage.getItem(MAINTENANCE_STORAGE_KEY)||'null');if(saved)maintenanceSettings={...maintenanceSettings,...saved};}catch(e){}
 try{const [tr,pr]=await Promise.all([fetch('data/tariffs.json'),fetch('data/prices.json')]);if(tr.ok&&pr.ok){const t=await tr.json(),prices=await pr.json();editableTariffs={megafon:Object.fromEntries(Object.entries(t.megafon||{}).map(([k,v])=>[k,{...v,price:prices.megafon?.[k]??0}])),yota:Object.fromEntries(Object.entries(t.yota||{}).map(([k,v])=>[k,{...v,price:prices.yotaAbonements?.[k]??0}]))};}}catch(e){}
 try{const saved=JSON.parse(localStorage.getItem(TARIFFS_STORAGE_KEY)||'null');if(saved)editableTariffs=saved;}catch(e){}
 for(const name of ['discounts','family','calculations','clone','announcements']){try{const r=await fetch('data/'+name+'.json');if(r.ok)adminConfigs[name]=await r.json();const saved=JSON.parse(localStorage.getItem('miniAppConfig_'+name)||'null');if(saved)adminConfigs[name]=saved;}catch(e){}}
 if(adminConfigs.family&&typeof familyRules!=='undefined')familyRules=adminConfigs.family;
 if(adminConfigs.calculations&&typeof calculationRules!=='undefined')calculationRules=adminConfigs.calculations;if(adminConfigs.clone){cloneSettings=adminConfigs.clone;calculationRules.clone=cloneSettings;}
 if(adminConfigs.discounts&&typeof calculationRules!=='undefined'){discountRules=adminConfigs.discounts;calculationRules.abonementDiscountMultiplier=Object.fromEntries(Object.entries(discountRules.abonements||{}).map(([k,v])=>[k,v.enabled===false?1:1-(Number(v.discountPercent)||0)/100]));}
 const access=document.getElementById('adminAccess');if(access&&isAdminUser())access.style.display='block';
 if(editableTariffs){if(typeof moscowTariffsData!=='undefined')moscowTariffsData=editableTariffs.megafon||{};if(typeof yotaAbonementPlans!=='undefined')yotaAbonementPlans=editableTariffs.yota||{};refreshTariffPresentation();}
 renderTariffVisualEditor();renderVisualConfig('discounts');renderVisualConfig('family');renderVisualConfig('announcements');renderCloneVisualSettings();renderAnnouncementBanners();applyMaintenanceSettings();
}
document.addEventListener('DOMContentLoaded',initAdmin);

/* Graphical administration layer: tariff and rule data are edited in structured controls. */
function adminInput(label,path,value,type='text'){
 const safe=escapeHtml(path); const v=escapeHtml(value??'');
 if(typeof value==='boolean')return `<label>${escapeHtml(label)}<select data-path="${safe}"><option value="true" ${value?'selected':''}>Включено</option><option value="false" ${!value?'selected':''}>Выключено</option></select></label>`;
 return `<label>${escapeHtml(label)}<input data-path="${safe}" ${type==='number'?'data-numeric="true" inputmode="decimal" type="text"':'type="text"'} value="${v}" autocomplete="off"></label>`;
}
function renderTariffVisualEditor(){
 const root=document.getElementById('tariffVisualEditor');if(!root||!editableTariffs)return;
 root.innerHTML=['megafon','yota'].map(group=>`<div class="visual-admin-card"><h4>${group==='megafon'?'МегаФон':'Yota'} — независимые параметры</h4>${Object.entries(editableTariffs[group]||{}).map(([key,obj])=>{
 const fields=(group==='megafon'?adminInput('Название тарифа','__rename.'+key,key):'')+Object.entries(obj).filter(([k,v])=>['string','number','boolean'].includes(typeof v)).map(([k,v])=>adminInput(k==='title'?'Название абонемента':k,key+'.'+k,v,typeof v==='number'?'number':'text')).join('');
 const legacyFamilyEnabled=Number(obj.msCost)>0||Number(obj.msFreeCount)>0||Number(familyRules.megafonFamily?.freeParticipantsByTariff?.[key]||0)>0;const familyEnabled=obj.allowMegaFamily===undefined?legacyFamilyEnabled:obj.allowMegaFamily!==false;const familyFields=group==='megafon'?`<label>МегаСемья разрешена<select data-path="${key}.__allowFamily"><option value="true" ${familyEnabled?'selected':''}>Да</option><option value="false" ${!familyEnabled?'selected':''}>Нет</option></select></label>${adminInput('Бесплатные участники МегаСемьи',key+'.__freeCount',familyRules.megafonFamily?.freeParticipantsByTariff?.[key]??obj.msFreeCount??0,'number')}${adminInput('Максимум участников',key+'.__maxCount',obj.msMaxCount??familyRules.megafonFamily?.maxParticipants??5,'number')}`:'';
 return `<div class="visual-admin-card"><h4>${escapeHtml(key)}</h4><div class="visual-admin-grid">${fields}${familyFields}</div><div class="visual-admin-actions"><button onclick="duplicateTariff('${group}','${escapeHtml(key)}')">Дублировать</button><button onclick="deleteTariff('${group}','${escapeHtml(key)}')">Удалить</button><button onclick="moveTariff('${group}','${escapeHtml(key)}',-1)">↑</button><button onclick="moveTariff('${group}','${escapeHtml(key)}',1)">↓</button></div></div>`;
 }).join('')}</div>`).join('');
}
function collectEditorObject(root,base){
 const result=JSON.parse(JSON.stringify(base));root.querySelectorAll('[data-path]').forEach(el=>{const path=el.dataset.path.split('.');let target=result;for(let i=0;i<path.length-1;i++){if(!target[path[i]]||typeof target[path[i]]!=='object')target[path[i]]={};target=target[path[i]];}const key=path[path.length-1];let val=el.value;if(el.tagName==='SELECT'&&(val==='true'||val==='false'))val=val==='true';else if(el.dataset.numeric==='true'){const normalized=String(val).trim().replace(',','.');val=normalized===''?0:Number(normalized);if(!Number.isFinite(val))val=0;}target[key]=val;});return result;
}
function applyVisualTariffs(){if(!isAdminUser()||!editableTariffs)return;const root=document.getElementById('tariffVisualEditor');const collected=collectEditorObject(root,editableTariffs);const renames=collected.__rename||{};delete collected.__rename;Object.entries(renames).forEach(([oldKey,newKey])=>{newKey=String(newKey||oldKey).trim();if(newKey&&newKey!==oldKey&&!collected.megafon[newKey]){collected.megafon[newKey]=collected.megafon[oldKey];delete collected.megafon[oldKey];if(familyRules.megafonFamily?.freeParticipantsByTariff){familyRules.megafonFamily.freeParticipantsByTariff[newKey]=familyRules.megafonFamily.freeParticipantsByTariff[oldKey]??0;delete familyRules.megafonFamily.freeParticipantsByTariff[oldKey];}if(typeof mskTariff!=='undefined'&&mskTariff?.name===oldKey)mskTariff.name=newKey;}});editableTariffs=collected;
 Object.entries(editableTariffs.megafon||{}).forEach(([key,obj])=>{if(obj.__freeCount!==undefined){familyRules.megafonFamily=familyRules.megafonFamily||{};familyRules.megafonFamily.freeParticipantsByTariff=familyRules.megafonFamily.freeParticipantsByTariff||{};familyRules.megafonFamily.freeParticipantsByTariff[key]=Number(obj.__freeCount)||0;obj.msFreeCount=Number(obj.__freeCount)||0;delete obj.__freeCount;}if(obj.__allowFamily!==undefined){obj.allowMegaFamily=obj.__allowFamily;delete obj.__allowFamily;}if(obj.__maxCount!==undefined){obj.msMaxCount=Number(obj.__maxCount)||1;delete obj.__maxCount;}});
 localStorage.setItem(TARIFFS_STORAGE_KEY,JSON.stringify(editableTariffs));localStorage.setItem('miniAppConfig_family',JSON.stringify(adminConfigs.family=familyRules));
 moscowTariffsData=editableTariffs.megafon||{};yotaAbonementPlans=editableTariffs.yota||{};refreshTariffPresentation();renderTariffVisualEditor();if(typeof mskTariff!=='undefined'&&mskTariff&&typeof recalcMsk==='function')recalcMsk();const st=document.getElementById('adminStatus');if(st)st.textContent='Тарифы, цены и условия применены. Расчётные карточки и баннер обновлены.';
}
function addTariff(group){if(!isAdminUser()||!editableTariffs||!editableTariffs[group])return;let n=1,key;do{key=group==='megafon'?`Новый тариф ${n}`:`new-${n}`;n++;}while(editableTariffs[group][key]);const obj=group==='megafon'?{bannerName:key,gb:'Введите пакет ГБ',min:'Введите минуты',sms:'Введите SMS',inet100:0,inet500:0,msCost:0,msFreeCount:0,specs:'Заполните параметры тарифа',enabled:true,price:0,allowMegaFamily:false,msMaxCount:5}:{title:`Новый абонемент ${n-1}`,internet:'Введите интернет',minutes:'Введите минуты',sms:'—',enabled:true,price:0};editableTariffs[group][key]=obj;renderTariffVisualEditor();const st=document.getElementById('adminStatus');if(st)st.textContent='Создана новая карточка. Заполните поля и нажмите «Применить тарифы локально» — она появится в расчётах.';}
function duplicateTariff(group,key){const name=prompt('Название копии тарифа:',key+' копия');if(!name||editableTariffs[group][name])return;editableTariffs[group][name]=JSON.parse(JSON.stringify(editableTariffs[group][key]));if(group==='megafon'){editableTariffs[group][name].name=name;editableTariffs[group][name].bannerName=name;}else editableTariffs[group][name].title=name;renderTariffVisualEditor();}
function deleteTariff(group,key){if(!confirm('Удалить тариф «'+key+'»?'))return;delete editableTariffs[group][key];renderTariffVisualEditor();}
function moveTariff(group,key,delta){const entries=Object.entries(editableTariffs[group]);const i=entries.findIndex(([k])=>k===key),j=i+delta;if(i<0||j<0||j>=entries.length)return;[entries[i],entries[j]]=[entries[j],entries[i]];editableTariffs[group]=Object.fromEntries(entries);renderTariffVisualEditor();}
function renderVisualConfig(name){const root=document.getElementById(name==='discounts'?'discountVisualEditor':name==='family'?'familyVisualEditor':'announcementVisualEditor');if(!root)return;const cfg=adminConfigs[name];if(!cfg)return;
 if(name==='announcements'){const items=cfg.items||[];root.innerHTML=items.map((item,i)=>`<div class="visual-admin-card"><h4>Объявление ${i+1}</h4><div class="visual-admin-grid">${adminInput('Заголовок','items.'+i+'.title',item.title||'')}${adminInput('Текст','items.'+i+'.text',item.text||'')}${adminInput('Активно','items.'+i+'.enabled',item.enabled!==false)}${adminInput('Цвет/тип','items.'+i+'.type',item.type||'info')}</div><div class="visual-admin-actions"><button onclick="deleteAnnouncement(${i})">Удалить</button></div></div>`).join('')||'<p>Пока нет объявлений. Добавьте новое.</p>';return;}
 root.innerHTML=Object.entries(cfg).filter(([k])=>k!=='note').map(([k,v])=>`<div class="visual-admin-card"><h4>${escapeHtml(k)}</h4><div class="visual-admin-grid">${renderConfigFields(v,k)}</div></div>`).join('');
}
function applyVisualConfig(name){if(!isAdminUser())return;const root=document.getElementById(name==='discounts'?'discountVisualEditor':name==='family'?'familyVisualEditor':'announcementVisualEditor');if(!root||!adminConfigs[name])return;adminConfigs[name]=collectEditorObject(root,adminConfigs[name]);localStorage.setItem('miniAppConfig_'+name,JSON.stringify(adminConfigs[name]));
 if(name==='family'){familyRules=adminConfigs.family;if(typeof recalcMsk==='function')recalcMsk();if(typeof refreshActiveCustomerBanner==='function')refreshActiveCustomerBanner();if(document.getElementById('fee')?.value&&typeof calcManual==='function')calcManual();}
 if(name==='discounts'){discountRules=adminConfigs.discounts;calculationRules.abonementDiscountMultiplier=Object.fromEntries(Object.entries(discountRules.abonements||{}).map(([k,v])=>[k,v.enabled===false?1:1-(Number(v.discountPercent)||0)/100]));if(typeof recalcMsk==='function')recalcMsk();if(document.getElementById('fee')?.value&&typeof calcManual==='function')calcManual();if(typeof refreshActiveCustomerBanner==='function')refreshActiveCustomerBanner();}
 if(name==='announcements')renderAnnouncementBanners();const st=document.getElementById('adminStatus');if(st)st.textContent=name+' настройки применены и сохранены локально.';renderVisualConfig(name);
}
function addAnnouncement(){if(!adminConfigs.announcements)adminConfigs.announcements={items:[]};adminConfigs.announcements.items=adminConfigs.announcements.items||[];adminConfigs.announcements.items.push({title:'Новое объявление',text:'Текст объявления',enabled:true,type:'info'});renderVisualConfig('announcements');}
function deleteAnnouncement(i){adminConfigs.announcements.items.splice(i,1);renderVisualConfig('announcements');}
function renderAnnouncementBanners(){const active=(adminConfigs.announcements?.items||[]).filter(x=>x.enabled!==false);const markup=active.map(x=>`<div class="admin-announcement"><strong>${escapeHtml(x.title||'Объявление')}</strong><p>${escapeHtml(x.text||'')}</p></div>`).join('');const preview=document.getElementById('announcementPreview'),employees=document.getElementById('employeeAnnouncements');if(preview)preview.innerHTML=markup;if(employees)employees.innerHTML=markup;}

function renderCloneVisualSettings(){const root=document.getElementById('cloneVisualEditor');if(!root)return;const cfg=adminConfigs.clone||{discountMultiplier:.8,minimumPrice:400,maxParticipants:5};if(typeof updateParticipantOptions==='function')updateParticipantOptions('cloneMsCount',cfg.maxParticipants??5);root.innerHTML=`<div class="visual-admin-card"><h4>Параметры расчёта Клона</h4><div class="visual-admin-grid">${adminInput('Коэффициент скидки (0.8 = −20%)','clone.discountMultiplier',cfg.discountMultiplier??.8,'number')}${adminInput('Минимальная месячная цена, ₽','clone.minimumPrice',cfg.minimumPrice??400,'number')+adminInput('Максимум участников МегаСемьи','clone.maxParticipants',cfg.maxParticipants??5,'number')}</div></div>`;}
function applyCloneVisualSettings(){if(!isAdminUser())return;const root=document.getElementById('cloneVisualEditor');const temp={clone:adminConfigs.clone||{discountMultiplier:.8,minimumPrice:400,maxParticipants:5}};const updated=collectEditorObject(root,temp);adminConfigs.clone=updated.clone;cloneSettings=JSON.parse(JSON.stringify(updated.clone));calculationRules.clone=cloneSettings;localStorage.setItem('miniAppConfig_clone',JSON.stringify(adminConfigs.clone));if(document.getElementById('baseFee')?.value)calcClone();if(typeof refreshActiveCustomerBanner==='function')refreshActiveCustomerBanner();const st=document.getElementById('adminStatus');if(st)st.textContent='Настройки Клона обновлены независимо от тарифов МегаФон и Yota.';renderCloneVisualSettings();}
function exportCloneSettings(){if(!isAdminUser())return;downloadJson('clone.json',adminConfigs.clone||cloneSettings||{discountMultiplier:.8,minimumPrice:400,maxParticipants:5});}

function renderConfigFields(obj,path){if(obj&&typeof obj==='object'&&!Array.isArray(obj))return Object.entries(obj).map(([k,v])=>renderConfigFields(v,path+'.'+k)).join('');if(['string','number','boolean'].includes(typeof obj)){const leaf=path.split('.').slice(-1)[0];return adminInput(leaf,path,obj,typeof obj==='number'?'number':'text');}return ''; }
