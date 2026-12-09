/* Client-side admin for TEST branch only. Authorization is a convenience gate, not security. */
const ADMIN_ACCESS_KEY = 'miniAppAdminAccess';
const MAINTENANCE_STORAGE_KEY = 'miniAppMaintenanceSettings';
const TARIFFS_STORAGE_KEY = 'miniAppTariffsOverride';
let adminIds = [];
let maintenanceSettings = {scope:'off', message:'Раздел временно недоступен. Ведутся технические работы.', eta:''};
let editableTariffs = null;
let adminConfigs = {discounts:null,family:null,calculations:null,announcements:null};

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
  if(currentKey && keys.includes(currentKey) && !isAdminUser()) showMaintenanceNotice(currentKey);
  if(overlay && (!keys.length || isAdminUser())) overlay.style.display='none';
}
function showMaintenanceNotice(key) {
  const overlay=document.getElementById('maintenanceOverlay'); if(!overlay) return;
  const msg=maintenanceSettings.message || 'Раздел временно недоступен.';
  const eta=maintenanceSettings.eta ? `<p>Ожидаемое восстановление: ${escapeHtml(maintenanceSettings.eta)}</p>` : '';
  overlay.style.cssText='display:flex;position:fixed;inset:0;z-index:99999;background:rgba(15,23,42,.96);color:#fff;align-items:center;justify-content:center;padding:24px;text-align:center;';
  overlay.innerHTML=`<div style="max-width:520px"><h2>🛠️ Технические работы</h2><p>${escapeHtml(msg)}</p>${eta}<p style="font-size:12px;opacity:.75">Недоступный раздел: ${escapeHtml(key)}</p><p>Чтобы вернуться к работе, дождитесь окончания обслуживания.</p></div>`;
}
function escapeHtml(v){return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function downloadJson(filename,data){const blob=new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;a.click();URL.revokeObjectURL(url);}
function exportAdminBackup(){if(!isAdminUser())return;downloadJson('miniapp-test-backup.json',{maintenance:maintenanceSettings,tariffs:editableTariffs,configs:adminConfigs,exportedAt:new Date().toISOString()});}
function exportMaintenanceJson(){if(!isAdminUser())return;downloadJson('maintenance.json',maintenanceSettings);}
function exportTariffsJson(){if(!isAdminUser()||!editableTariffs)return;const t=JSON.parse(JSON.stringify(editableTariffs));Object.values(t.megafon||{}).forEach(v=>delete v.price);Object.values(t.yota||{}).forEach(v=>delete v.price);downloadJson('tariffs.json',t);}
function exportPricesJson(){if(!isAdminUser()||!editableTariffs)return;downloadJson('prices.json',{megafon:Object.fromEntries(Object.entries(editableTariffs.megafon||{}).map(([k,v])=>[k,Number(v.price)||0])),yotaAbonements:Object.fromEntries(Object.entries(editableTariffs.yota||{}).map(([k,v])=>[k,Number(v.price)||0])),clone:{discountMultiplier:0.8,minimumPrice:400}});}
function applyConfigJson(name){
 if(!isAdminUser())return;const id='admin'+name[0].toUpperCase()+name.slice(1)+'Json';
 try{const parsed=JSON.parse(document.getElementById(id).value);adminConfigs[name]=parsed;localStorage.setItem('miniAppConfig_'+name,JSON.stringify(parsed));
  if(name==='family'&&typeof familyRules!=='undefined'){familyRules=parsed;if(typeof mskTariff!=='undefined'&&mskTariff)recalcMsk();if(document.getElementById('fee').value)calcManual();}
  if(name==='calculations'&&typeof calculationRules!=='undefined')calculationRules=parsed;
  if(name==='discounts'&&typeof calculationRules!=='undefined'){discountRules=parsed;calculationRules.abonementDiscountMultiplier=Object.fromEntries(Object.entries(parsed.abonements||{}).map(([k,v])=>[k,1-(Number(v.discountPercent)||0)/100]));if(parsed.clone)calculationRules.clone={discountMultiplier:1-(Number(parsed.clone.discountPercent)||0)/100,minimumPrice:Number(parsed.clone.minimumMonthlyPrice)||400};if(typeof mskTariff!=='undefined'&&mskTariff)recalcMsk();if(document.getElementById('fee').value)calcManual();}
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
  if(typeof mskTariff!=='undefined'&&mskTariff&&editableTariffs?.megafon?.[mskTariff.name]){
    const name=mskTariff.name;const t=editableTariffs.megafon[name];const btn=[...document.querySelectorAll('.tariff-btn')].find(b=>b.querySelector('.t-name')?.textContent===name);
    if(btn)selectMoscowTariff(btn,name,Number(t.price)||0);
  }
}


async function importAdminBackup(event){
 if(!isAdminUser())return;const file=event.target.files?.[0];if(!file)return;
 try{const data=JSON.parse(await file.text());if(data.maintenance){maintenanceSettings=data.maintenance;localStorage.setItem(MAINTENANCE_STORAGE_KEY,JSON.stringify(maintenanceSettings));}if(data.tariffs){editableTariffs=data.tariffs;localStorage.setItem(TARIFFS_STORAGE_KEY,JSON.stringify(editableTariffs));}if(data.configs){adminConfigs=data.configs;for(const [name,value] of Object.entries(adminConfigs))if(value)localStorage.setItem('miniAppConfig_'+name,JSON.stringify(value));if(adminConfigs.family&&typeof familyRules!=='undefined')familyRules=adminConfigs.family;if(adminConfigs.calculations&&typeof calculationRules!=='undefined')calculationRules=adminConfigs.calculations;if(adminConfigs.discounts&&typeof calculationRules!=='undefined'){discountRules=adminConfigs.discounts;calculationRules.abonementDiscountMultiplier=Object.fromEntries(Object.entries(discountRules.abonements||{}).map(([k,v])=>[k,1-(Number(v.discountPercent)||0)/100]));if(discountRules.clone)calculationRules.clone={discountMultiplier:1-(Number(discountRules.clone.discountPercent)||0)/100,minimumPrice:Number(discountRules.clone.minimumMonthlyPrice)||400};}}loadAdminFields();applyMaintenanceSettings();refreshTariffPresentation();const st=document.getElementById('adminStatus');if(st)st.textContent='Резервная копия восстановлена локально.';}catch(e){alert('Не удалось импортировать JSON: '+e.message);}
}
async function initAdmin(){
 try{const r=await fetch('data/access.json');if(r.ok){const cfg=await r.json();adminIds=(cfg.admins||[]).map(String);}}catch(e){console.warn('access.json unavailable',e)}
 try{const r=await fetch('data/maintenance.json');if(r.ok)maintenanceSettings={...maintenanceSettings,...await r.json()};}catch(e){}
 try{const saved=JSON.parse(localStorage.getItem(MAINTENANCE_STORAGE_KEY)||'null');if(saved)maintenanceSettings={...maintenanceSettings,...saved};}catch(e){}
 try{const [tr,pr]=await Promise.all([fetch('data/tariffs.json'),fetch('data/prices.json')]);if(tr.ok&&pr.ok){const t=await tr.json(),prices=await pr.json();editableTariffs={megafon:Object.fromEntries(Object.entries(t.megafon||{}).map(([k,v])=>[k,{...v,price:prices.megafon?.[k]??0}])),yota:Object.fromEntries(Object.entries(t.yota||{}).map(([k,v])=>[k,{...v,price:prices.yotaAbonements?.[k]??0}]))};}}catch(e){}
 try{const saved=JSON.parse(localStorage.getItem(TARIFFS_STORAGE_KEY)||'null');if(saved)editableTariffs=saved;}catch(e){}
 for(const name of ['discounts','family','calculations','announcements']){try{const r=await fetch('data/'+name+'.json');if(r.ok)adminConfigs[name]=await r.json();const saved=JSON.parse(localStorage.getItem('miniAppConfig_'+name)||'null');if(saved)adminConfigs[name]=saved;}catch(e){}}
 if(adminConfigs.family&&typeof familyRules!=='undefined')familyRules=adminConfigs.family;
 if(adminConfigs.calculations&&typeof calculationRules!=='undefined')calculationRules=adminConfigs.calculations;
 if(adminConfigs.discounts&&typeof calculationRules!=='undefined'){discountRules=adminConfigs.discounts;calculationRules.abonementDiscountMultiplier=Object.fromEntries(Object.entries(discountRules.abonements||{}).map(([k,v])=>[k,1-(Number(v.discountPercent)||0)/100]));if(discountRules.clone)calculationRules.clone={discountMultiplier:1-(Number(discountRules.clone.discountPercent)||0)/100,minimumPrice:Number(discountRules.clone.minimumMonthlyPrice)||400};}
 const access=document.getElementById('adminAccess');if(access&&isAdminUser())access.style.display='block';
 if(editableTariffs){if(typeof moscowTariffsData!=='undefined')moscowTariffsData=editableTariffs.megafon||{};if(typeof yotaAbonementPlans!=='undefined')yotaAbonementPlans=editableTariffs.yota||{};refreshTariffPresentation();}
 applyMaintenanceSettings();
}
document.addEventListener('DOMContentLoaded',initAdmin);
