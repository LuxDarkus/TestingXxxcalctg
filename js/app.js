

const THEME_STORAGE_KEY = 'tariffCalculatorTheme';
function applyTheme(isDark) {
    document.body.classList.toggle('dark-theme', isDark);
    const btn = document.getElementById('themeToggle');
    const icon = document.getElementById('themeToggleIcon');
    if (btn) {
        btn.setAttribute('aria-pressed', String(isDark));
        btn.setAttribute('aria-label', isDark ? 'Включить светлую тему' : 'Включить ночную тему');
    }
    if (icon) icon.textContent = isDark ? '☾' : '☀';
    try { localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light'); } catch (e) {}
    if (window.Telegram && window.Telegram.WebApp) {
        const color = isDark ? '#0b1220' : '#f1f5f9';
        try {
            if (window.Telegram.WebApp.setHeaderColor) window.Telegram.WebApp.setHeaderColor(color);
            if (window.Telegram.WebApp.setBackgroundColor) window.Telegram.WebApp.setBackgroundColor(color);
        } catch (e) {}
    }
}
function toggleTheme() {
    applyTheme(!document.body.classList.contains('dark-theme'));
}
(function initTheme() {
    let saved = 'light';
    try { saved = localStorage.getItem(THEME_STORAGE_KEY) || 'light'; } catch (e) {}
    // Применяем тему через общий обработчик, чтобы синхронизировать
    // не только оформление страницы, но и положение/иконку переключателя.
    applyTheme(saved === 'dark');
})();

const tg = (window.Telegram && window.Telegram.WebApp) ? window.Telegram.WebApp : null;

if (tg) {
    tg.ready();
    tg.expand();
    if (tg.disableVerticalSwipes) tg.disableVerticalSwipes();
    const initialThemeColor = document.body.classList.contains('dark-theme') ? '#0b1220' : '#f1f5f9';
    if (tg.setHeaderColor) tg.setHeaderColor(initialThemeColor);
    if (tg.setBackgroundColor) tg.setBackgroundColor(initialThemeColor);
    if (tg.BackButton) {
        tg.BackButton.onClick(function() {
            closeBanner();
        });
    }
}

let moscowTariffsData = {};
let yotaAbonementPlans = {};
let calculationRules = {};
let cloneSettings = {discountMultiplier:0.8,minimumPrice:400,maxParticipants:5};
let familyRules = {};
let discountRules = {};
function readLocalAdminConfig(name,fallback){try{const value=JSON.parse(localStorage.getItem('miniAppConfig_'+name)||'null');return value&&typeof value==='object'?value:fallback;}catch(_){return fallback;}}
Promise.all([fetch('data/tariffs.json').then(r => { if (!r.ok) throw new Error('tariffs.json'); return r.json(); }), fetch('data/prices.json').then(r => { if (!r.ok) throw new Error('prices.json'); return r.json(); })]).then(([data, prices]) => {
    const saved=(()=>{try{return JSON.parse(localStorage.getItem('miniAppTariffsOverride')||'null');}catch(_){return null;}})();
    if(saved&&saved.megafon&&saved.yota){moscowTariffsData=saved.megafon;yotaAbonementPlans=saved.yota;}
    else{moscowTariffsData=Object.fromEntries(Object.entries(data.megafon||{}).map(([k,v])=>[k,{...v,price:prices.megafon?.[k]??0}]));yotaAbonementPlans=Object.fromEntries(Object.entries(data.yota||{}).map(([k,v])=>[k,{...v,price:prices.yotaAbonements?.[k]??0}]));}
    renderMegafonTariffs();renderYotaPlans();
}).catch(err => console.error('Не удалось загрузить тарифные данные/цены', err));
Promise.all([fetch('data/calculations.json').then(r=>r.json()),fetch('data/family.json').then(r=>r.json()),fetch('data/discounts.json').then(r=>r.json()),fetch('data/clone.json').then(r=>r.json()).catch(()=>({discountMultiplier:.8,minimumPrice:400,maxParticipants:5}))]).then(([calc,family,discounts,clone])=>{
    calculationRules=readLocalAdminConfig('calculations',calc);cloneSettings=readLocalAdminConfig('clone',clone);calculationRules.clone=cloneSettings;familyRules=readLocalAdminConfig('family',family);discountRules=readLocalAdminConfig('discounts',discounts);
    const ab=discountRules.abonements||{};calculationRules.abonementDiscountMultiplier=Object.fromEntries(Object.entries(ab).map(([k,v])=>[k,v.enabled===false?1:1-(Number(v.discountPercent)||0)/100]));
}).catch(err => console.error('Не удалось загрузить правила расчёта', err));

let cloneInetSpeed = 100;
let mskTariff = null, mskInetSpeed = 100;
let toastTimer = null;

function roundMega(val) {
    let v = Math.ceil(val);
    let rem = v % 100;
    if (rem === 0) return v;
    if (rem <= 50) return (v - rem) + 50;
    return (v - rem) + 100;
}

// Абонементная скидка применяется только к стоимости самого тарифа.
// Сначала считаем весь срок тарифа со скидкой и округляем МАП,
// затем отдельно прибавляем полную АП платных участников за каждый месяц.
function calcAbonementTotal(tariffFee, months, discount, paidParticipantsMonthly) {
    const tariffPart = roundMega((tariffFee * months * discount) + 150);
    const participantsPart = paidParticipantsMonthly * months;
    return tariffPart + participantsPart;
}

function showLimitToast(msg) {
    const el = document.getElementById('limitToast');
    el.textContent = '⚠️ ' + msg;
    el.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.style.display = 'none'; }, 2800);
}

function enforceLimit(inp, maxVal, msg) {
    if (inp.value === '') return;
    let val = parseInt(inp.value);
    if (val > maxVal) {
        inp.value = maxVal;
        showLimitToast(msg);
    } else if (val < 0) {
        inp.value = 0;
    }
}

function switchTab(tab) {
    const locked = (typeof getMaintenanceKeys === 'function') ? getMaintenanceKeys(maintenanceSettings?.scope) : [];
    if (locked.includes(tab) && !(typeof isAdminUser === 'function' && isAdminUser())) {
        const fallback=(typeof getAvailableTab==='function')?getAvailableTab(locked):null;
        if(fallback){document.querySelectorAll('.page').forEach(p=>p.classList.toggle('active',p.id==='page-'+fallback));document.querySelectorAll('.nav-item').forEach(n=>n.classList.toggle('active',n.id==='nav-'+fallback));}
        if (typeof showMaintenanceNotice === 'function') showMaintenanceNotice(tab);
        return;
    }
    const overlay=document.getElementById('maintenanceOverlay'); if(overlay) overlay.style.display='none';
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    document.getElementById('page-' + tab).classList.add('active');
    document.getElementById('nav-' + tab).classList.add('active');
}

// Плавающая навигация скрывается при прокрутке вниз и возвращается при прокрутке вверх.
(() => {
    const nav = document.querySelector('.bottom-nav');
    if (!nav) return;
    let lastY = window.scrollY || 0;
    let ticking = false;
    window.addEventListener('scroll', () => {
        if (ticking) return;
        ticking = true;
        window.requestAnimationFrame(() => {
            const currentY = window.scrollY || 0;
            const delta = currentY - lastY;
            if (currentY < 24 || delta < -3) nav.classList.remove('nav-hidden');
            else if (delta > 3) nav.classList.add('nav-hidden');
            lastY = currentY;
            ticking = false;
        });
    }, { passive: true });
})();

function toggleUnlim(inpId, chkId) {
    const inp = document.getElementById(inpId);
    const chk = document.getElementById(chkId).checked;
    inp.disabled = chk;
    if (chk) inp.value = '';
}

function toggleCloneInet() {
    const on = document.getElementById('cloneInetCheck').checked;
    document.getElementById('cloneInetPanel').style.display = on ? 'block' : 'none';
    calcManual();
}

function setCloneInetSpeed(spd) {
    cloneInetSpeed = spd;
    document.getElementById('cloneSpd100').classList.toggle('active', spd === 100);
    document.getElementById('cloneSpd500').classList.toggle('active', spd === 500);
    calcManual();
}

function toggleCloneOptional() {
    const panel = document.getElementById('cloneOptionalPanel');
    const button = document.getElementById('cloneAccordionBtn');
    const expanded = button.getAttribute('aria-expanded') === 'true';
    panel.hidden = expanded;
    button.setAttribute('aria-expanded', String(!expanded));
    document.getElementById('cloneAccordionArrow').textContent = expanded ? '＋' : '−';
}

function calcClone() {
    const base = parseFloat(document.getElementById('baseFee').value);
    const out = document.getElementById('cloneOutput');
    if (!base || base <= 0) {
        out.innerHTML = `Введите исходную цену для расчета клона (-${Math.round((1-(cloneSettings?.discountMultiplier??0.8))*100)}%)`;
        return;
    }
    const cloneMultiplier=Number(cloneSettings?.discountMultiplier??0.8);const cloneMinimum=Number(cloneSettings?.minimumPrice??400);const cloneDiscountPercent=Math.round((1-cloneMultiplier)*100);
    const rawDisc = Math.round(base * cloneMultiplier);
    const disc = Math.max(cloneMinimum, rawDisc);
    const save = Math.max(0, Math.round(base - disc));
    document.getElementById('fee').value = disc;

    let minNote = rawDisc < cloneMinimum ? `<div style="font-size:12px; color:#64748b; margin-top:4px;">Минимальная цена клона: ${cloneMinimum} ₽/мес</div>` : '';
    out.innerHTML = `<div class="res-main-line"><span>Цена Клона (-${cloneDiscountPercent}%):</span><span class="clone-price">${disc} ₽/мес</span></div>
        <span class="save-badge">Выгода на связи: ${save} ₽/мес</span>${minNote}`;
    calcManual();
}

function onManualFeeInput() {
    document.getElementById('baseFee').value = '';
    document.getElementById('cloneOutput').innerHTML = `Введите исходную цену для расчета клона (-${Math.round((1-(cloneSettings?.discountMultiplier??0.8))*100)}%)`;
    calcManual();
}

function getOptionsState(mode) {
    if (mode === 'clone') {
        const msOn = document.getElementById('cloneMsCheck').checked;
        const msCount = msOn ? Math.min(Number(cloneSettings?.maxParticipants)||familyRules.megafonFamily?.maxParticipants||5, Math.max(1, parseInt(document.getElementById('cloneMsCount').value, 10) || 1)) : 0;
        const paidMsCount = msCount;
        const inetOn = document.getElementById('cloneInetCheck').checked;
        const inetPrice = inetOn ? (cloneInetSpeed === 100 ? 490 : 590) : 0;
        const inetPromo = inetOn && document.getElementById('cloneInetPromo3').checked;
        return {
            msOn, msCount, paidMsCount,
            msMonthly: paidMsCount * (familyRules.megafonFamily?.monthlyPricePerPaidParticipant ?? 300),
            msFreeCount: 0,
            inetOn, inetPrice, inetPromo,
            inetMonthlyNow: (inetOn && !inetPromo) ? inetPrice : 0
        };
    } else {
        const msOn = document.getElementById('tariffMsCheck').checked;
        const msAllowed = mskTariff?.allowMegaFamily !== false;
        const msCount = msOn && msAllowed ? Math.min(Number(mskTariff?.msMaxCount)||familyRules.megafonFamily?.maxParticipants||5, Math.max(1, parseInt(document.getElementById('tariffMsCount').value, 10) || 1)) : 0;
        const msFreeCount = mskTariff ? (familyRules.megafonFamily?.freeParticipantsByTariff?.[mskTariff.name] ?? mskTariff.msFreeCount ?? 0) : 0;
        const paidMsCount = Math.max(0, msCount - msFreeCount);
        const inetOn = document.getElementById('tariffInetCheck').checked;
        const inetPrice = inetOn ? (mskInetSpeed === 100 ? mskTariff.inet100 : mskTariff.inet500) : 0;
        const inetPromo = inetOn && document.getElementById('tariffInetPromo3').checked;
        return {
            msOn, msCount, paidMsCount,
            msMonthly: paidMsCount * (familyRules.megafonFamily?.monthlyPricePerPaidParticipant ?? 300),
            msFreeCount,
            inetOn, inetPrice, inetPromo,
            inetMonthlyNow: (inetOn && !inetPromo) ? inetPrice : 0
        };
    }
}

function toggleMsCount(mode) {
    const isClone = mode === 'clone';
    const check = document.getElementById(isClone ? 'cloneMsCheck' : 'tariffMsCheck');
    document.getElementById(isClone ? 'cloneMsCountRow' : 'tariffMsCountRow').style.display = check.checked ? 'flex' : 'none';
    if (isClone) calcManual(); else recalcMsk();
}

function buildAbonementHtml(fee, mode, refBaseFee) {
    if (!fee || fee <= 0) return 'Введите сумму выше для расчета';

    const opts = getOptionsState(mode);
    const msSimOnce = opts.msOn ? opts.msCount * (familyRules.megafonFamily?.oneTimeSimPricePerParticipant ?? 100) : 0;
    // Для платного участника МегаСемьи в МАП учитывается половина месячной платы (15 дней).
    // Сначала округляем базовую часть МАП, затем добавляем SIM и половину платы за участника.
    const msMapFee = opts.msOn && opts.msMonthly > 0 ? opts.paidMsCount * (familyRules.megafonFamily?.mapInitialMonthlyParticipantCharge ?? 150) : opts.msMonthly;
    const startFee = roundMega((fee / 2) + 150) + msMapFee + msSimOnce + opts.inetMonthlyNow;
    const nextMonthTotal = fee + opts.msMonthly + opts.inetMonthlyNow;

    let partsList = ['50% АП + 150 ₽ активация'];
    if (opts.msOn) {
        partsList.push(`${opts.msCount} уч. МегаСемьи: ${opts.paidMsCount} платн. • + ${msMapFee} ₽ МС (15 дней) + ${msSimOnce} ₽ SIM (по 100 ₽ за участника)`);
    }
    if (opts.inetOn && !opts.inetPromo) {
        partsList.push(`+ ${opts.inetPrice} ₽ ДИ`);
    }

    let monthBreakdown = [`${fee} ₽ тариф`];
    if (opts.msOn) {
        monthBreakdown.push(`${opts.msCount} уч. МС: ${opts.paidMsCount} платн. (${opts.msMonthly} ₽/мес)`);
    }
    if (opts.inetOn) {
        monthBreakdown.push(opts.inetPromo ? 'ДИ 0 ₽ (3 мес.)' : `${opts.inetPrice} ₽ ДИ`);
    }

    let promoLine = (opts.inetOn && opts.inetPromo)
        ? `<div style="font-size:12px; color:#1e40af; font-weight:600; margin-top:4px;">С 4-го месяца: ${fee + opts.msMonthly + opts.inetPrice} ₽/мес (+${opts.inetPrice} ₽ ДИ)</div>`
        : '';

    let html = `<div class="no-ab-box"><div class="no-ab-title">Без абонемента (30 дней)</div>
        <div class="no-ab-row"><span>МАП (${partsList.join(' ')}):</span><span class="start-price">${startFee} ₽</span></div>
        <div class="no-ab-ap"><span>Со 2-го месяца:</span><span class="monthly-price">${nextMonthTotal} ₽/мес</span></div>
        <div class="sub-sum" style="font-size:12px; margin-top:4px;">Состав: ${monthBreakdown.join(' + ')}</div>
        ${promoLine}
        <button class="banner-trigger-btn red-btn" onclick="openBanner('${mode}', 0, ${fee})">Показать баннер (без абонемента)</button></div>`;

    const minimumAbPrice=mode==='clone'?Number(cloneSettings?.minimumPrice??400):400;
    if (fee < minimumAbPrice) {
        return html + `<div class="warn-min">⚠️ Минимальная цена ${mode==='clone'?'клона и абонемента':'абонемента'} — ${minimumAbPrice} ₽/мес.</div>`;
    }

    // На странице клонирования: если указан исходный тариф клиента, сравниваем с ним.
    // Если поле пустое — показываем выгоду именно от скидки абонемента (10/15/20%).
    const hasReferenceTariff = mode === 'clone' && refBaseFee > 0;
    const baseCompare = mode === 'clone'
        ? (hasReferenceTariff ? refBaseFee : fee)
        : ((refBaseFee && refBaseFee > fee) ? refBaseFee : fee);

    html += `<div class="ab-section-title">Абонементы со скидкой</div>`;
    const discMapForPlans=calculationRules.abonementDiscountMultiplier||{3:.90,6:.85,12:.80};
    const plans=[3,6,12].filter(m=>discountRules?.abonements?.[String(m)]?.enabled!==false).map(m=>{const d=Number(discMapForPlans[m]??1);return {m,d,lbl:`${m} месяцев (-${Math.round((1-d)*100)}%)`};});
    plans.forEach(p => {
        const mPrice = roundMega(fee * p.d);
        const monthlyAb = mPrice + opts.msMonthly;
        const total = calcAbonementTotal(fee, p.m, p.d, opts.msMonthly);
        const save = (mode === 'clone' && !hasReferenceTariff)
            ? Math.round(fee * p.m * (1 - p.d))
            : Math.max(0, (baseCompare * p.m) - (mPrice * p.m));

        const monthlyWithAll = monthlyAb + opts.inetMonthlyNow;
        let abBreakdown = [`${mPrice} ₽ тариф`];
        if (opts.msOn) {
            abBreakdown.push(`${opts.msCount} уч. МС: ${opts.msMonthly} ₽ МС`);
        }
        if (opts.inetOn) {
            abBreakdown.push(opts.inetPromo ? 'ДИ 0 ₽ (3 мес.)' : `${opts.inetPrice} ₽ ДИ`);
        }
        let abPromoLine = (opts.inetOn && opts.inetPromo)
            ? `<div style="font-size:12px; color:#1e40af; font-weight:600; margin-bottom:6px;">С 4-го месяца: ${monthlyAb + opts.inetPrice} ₽/мес (+${opts.inetPrice} ₽ ДИ)</div>`
            : '';

        html += `<div class="res-block">
            <div class="res-main-line"><b>${p.lbl}</b><span class="price">${total} ₽</span></div>
            <div class="sub-sum" style="margin-bottom:${abPromoLine ? '2px' : '6px'};">Выходит <b>${monthlyWithAll} ₽/мес</b> (${abBreakdown.join(' + ')})</div>
            ${abPromoLine}
            <span class="save-badge">Общая выгода: ${save} ₽</span>
            <button class="banner-trigger-btn" onclick="openBanner('${mode}', ${p.m}, ${fee})">Показать баннер (${p.m} мес.)</button>
        </div>`;
    });
    return html;
}

function calcManual() {
    const fee = parseFloat(document.getElementById('fee').value);
    const baseFee = parseFloat(document.getElementById('baseFee').value) || 0;
    document.getElementById('outputClone').innerHTML = buildAbonementHtml(fee, 'clone', baseFee);
}

function renderMegafonTariffs() {
    const grid=document.getElementById('tariffGrid'); if(!grid || !moscowTariffsData) return;
    grid.innerHTML='';
    Object.entries(moscowTariffsData).forEach(([name,t])=>{
        if(t.enabled===false) return;
        const btn=document.createElement('button'); btn.type='button'; btn.className='tariff-btn'+((Number(t.msFreeCount)>0||Number(t.msCost)>0)?' ms-highlight':'');
        const inner=document.createElement('div'); inner.innerHTML=`<div class="t-name">${escapeTariffText(name)}</div><div class="t-price">${Number(t.price).toLocaleString('ru-RU')} ₽ за 30 дней</div><div class="t-specs">${escapeTariffText(t.specs||'')}</div>`;
        btn.appendChild(inner);
        if(Number(t.msFreeCount)>0||Number(t.msCost)>0){const tag=document.createElement('span');tag.className='ms-tag';tag.textContent=Number(t.msFreeCount)>0?`МегаСемья (${t.msFreeCount} бесплатно)`:'МегаСемья';btn.appendChild(tag);}
        btn.addEventListener('click',()=>selectMoscowTariff(btn,name,Number(t.price)||0)); grid.appendChild(btn);
    });
}
function renderYotaPlans() {
    const grid=document.querySelector('.yota-plan-grid'); if(!grid||!yotaAbonementPlans)return;
    grid.innerHTML='';
    Object.entries(yotaAbonementPlans).forEach(([key,p])=>{
        if(p.enabled===false)return;
        const btn=document.createElement('button');btn.type='button';btn.className='yota-plan-btn';if(key==='max')btn.id='yotaMaxPlan';
        const top=document.createElement('div');top.className='yota-plan-top';
        const title=document.createElement('span');title.className='yota-plan-name';title.textContent=p.title;
        const price=document.createElement('span');price.className='yota-plan-price';price.textContent=`${Number(p.price).toLocaleString('ru-RU')} ₽`;
        top.append(title,price);btn.appendChild(top);
        const specs=document.createElement('div');specs.className='yota-plan-specs';specs.textContent=`${p.minutes} минут • ${p.internet}${p.sms!=='—'?' • '+p.sms+' SMS':''}`;btn.appendChild(specs);
        btn.addEventListener('click',()=>selectYotaPlan(btn,String(key)));grid.appendChild(btn);
    });
}
function escapeTariffText(value){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}

function updateParticipantOptions(id,max){const select=document.getElementById(id);if(!select)return;const current=Number(select.value)||1;select.innerHTML=Array.from({length:Math.max(1,Math.min(20,Number(max)||5))},(_,i)=>`<option value="${i+1}">${i+1} ${i===0?'участник':'участника'}</option>`).join('');select.value=String(Math.min(current,Number(max)||5));}
function selectMoscowTariff(btn, name, price) {
    document.querySelectorAll('.tariff-btn').forEach(b => b.classList.remove('selected'));
    btn.classList.add('selected');
    mskTariff = { name, price, ...moscowTariffsData[name] };
    document.getElementById('selectedTariffTitle').textContent = 'Тариф «' + name + '»';

    const msBox = document.getElementById('tariffMsBox');
    const msSub = document.getElementById('tariffMsSub');
    const tariffMaxParticipants=Math.max(1,Number(mskTariff.msMaxCount)||Number(familyRules.megafonFamily?.maxParticipants)||5);
    updateParticipantOptions('tariffMsCount',tariffMaxParticipants);
    const canMs = mskTariff.allowMegaFamily !== false && (Number(mskTariff.msCost) > 0 || Number(mskTariff.msFreeCount) > 0 || Number(familyRules.megafonFamily?.freeParticipantsByTariff?.[name]) > 0);
    msBox.style.display = canMs ? 'flex' : 'none';
    if (!canMs) {
        document.getElementById('tariffMsCheck').checked = false;
    } else {
        document.getElementById('tariffMsCount').value = '1';
        document.getElementById('tariffMsCountRow').style.display = 'none';
        const freeCount = familyRules.megafonFamily?.freeParticipantsByTariff?.[name] ?? mskTariff.msFreeCount ?? 0;
        const halfCharge = familyRules.megafonFamily?.mapInitialMonthlyParticipantCharge ?? 150;
        const monthlyCharge = familyRules.megafonFamily?.monthlyPricePerPaidParticipant ?? 300;
        msSub.textContent = freeCount
            ? `${freeCount} участник(а) бесплатно • далее +${halfCharge} ₽ к МАП и +${monthlyCharge} ₽/мес за каждого`
            : `+${halfCharge} ₽ к МАП и +${monthlyCharge} ₽/мес за каждого участника`;
    }

    document.getElementById('tariffInetBox').style.display = 'block';
    document.getElementById('tariffInetSub').textContent = `${mskTariff.inet100} ₽ (100 Мбит) / ${mskTariff.inet500} ₽ (500 Мбит)`;
    document.getElementById('mskSpd100').textContent = `100 Мбит/с (${mskTariff.inet100} ₽)`;
    document.getElementById('mskSpd500').textContent = `500 Мбит/с (${mskTariff.inet500} ₽)`;

    recalcMsk();
}

function toggleMoscowInet() {
    const on = document.getElementById('tariffInetCheck').checked;
    document.getElementById('tariffInetPanel').style.display = on ? 'block' : 'none';
    recalcMsk();
}

function setMoscowInetSpeed(spd) {
    mskInetSpeed = spd;
    document.getElementById('mskSpd100').classList.toggle('active', spd === 100);
    document.getElementById('mskSpd500').classList.toggle('active', spd === 500);
    recalcMsk();
}

function recalcMsk() {
    if (!mskTariff) return;
    document.getElementById('outputTariff').innerHTML = buildAbonementHtml(mskTariff.price, 'msk', mskTariff.price);
}

let selectedYotaPlanKey=null;
function selectYotaPlan(btn, planKey) {
    selectedYotaPlanKey=planKey;
    document.querySelectorAll('.yota-plan-btn').forEach(b => b.classList.remove('selected'));
    btn.classList.add('selected');
    openYotaBanner(planKey);
}

function openYotaBanner(planKey) {
    const fallbackPlans = {
        3: { title: 'Абонемент на 3 месяца', price: 1793, internet: '50 ГБ', minutes: '100', sms: '—' },
        6: { title: 'Абонемент на 6 месяцев', price: 3083, internet: '50 ГБ', minutes: '100', sms: '—' },
        12: { title: 'Абонемент на 12 месяцев', price: 5670, internet: '50 ГБ', minutes: '100', sms: '—' },
        max: { title: 'Абонемент на Максимум', price: 1350, internet: 'Безлимитный', minutes: '800', sms: 'Безлимитные' }
    };
    const plan = yotaAbonementPlans[String(planKey)] || fallbackPlans[planKey];
    if (!plan) return;

    const bSub = document.getElementById('bSubtitle');
    bSub.style.display = 'inline-block';
    bSub.textContent = 'YOTA • АБОНЕМЕНТ';
    document.getElementById('bTitle').textContent = plan.title;
    document.getElementById('bGb').textContent = plan.internet;
    document.getElementById('bMin').textContent = plan.minutes;
    document.getElementById('bSms').textContent = plan.sms;
    document.getElementById('bSpecsGrid').style.display = 'grid';
    document.getElementById('bExtra').style.display = 'none';
    document.getElementById('bInetBox').style.display = 'none';
    document.getElementById('bPriceLabel').style.display = 'block';
    document.getElementById('bPriceLabel').textContent = 'Стоимость абонемента';
    document.getElementById('bPriceMain').textContent = `${Number(plan.price).toLocaleString('ru-RU')} ₽`;
    document.getElementById('bPriceSub').textContent = '';
    document.getElementById('bSaveBox').style.display = 'none';

    const banner = document.getElementById('clientBanner');
    banner.classList.remove('green-banner-theme');
    banner.classList.add('yota-banner-theme', 'open');
    if (tg) {
        if (tg.setHeaderColor) tg.setHeaderColor('#171717');
        if (tg.BackButton) tg.BackButton.show();
    }
}

let activeBannerContext=null;
function openBanner(mode, months, fee) {
    activeBannerContext={mode,months,fee};
    document.getElementById('clientBanner').classList.remove('yota-banner-theme');
    document.getElementById('clientBanner').classList.add('green-banner-theme');
    const bSub = document.getElementById('bSubtitle');
    const bTitle = document.getElementById('bTitle');
    const bSpecs = document.getElementById('bSpecsGrid');
    const bExtra = document.getElementById('bExtra');
    const bInetBox = document.getElementById('bInetBox');
    const bInetPromo = document.getElementById('bInetPromo');
    const bPriceLbl = document.getElementById('bPriceLabel');
    const bPriceMain = document.getElementById('bPriceMain');
    const bPriceSub = document.getElementById('bPriceSub');
    const bSave = document.getElementById('bSaveBox');

    bSpecs.style.display = 'grid';
    bExtra.style.display = 'none';
    bInetBox.style.display = 'none';

    const opts = getOptionsState(mode);
    let baseCompare = fee;

    if (mode === 'clone') {
        bSub.style.display = 'none';
        bTitle.textContent = 'Персональное предложение';
        const unlim = document.getElementById('cloneGbUnlim').checked;
        const gbVal = document.getElementById('cloneGb').value || 'Безлимитный';
        const minVal = document.getElementById('cloneMin').value || '2000';
        document.getElementById('bGb').textContent = unlim ? 'Безлимитный' : gbVal + ' ГБ';
        document.getElementById('bMin').textContent = minVal;
        document.getElementById('bSms').textContent = '100';

        const enteredBase = parseFloat(document.getElementById('baseFee').value) || 0;
        if (enteredBase > 0) baseCompare = enteredBase;

        if (opts.msOn) {
            bExtra.style.display = 'inline-block';
            bExtra.textContent = `👨‍👩‍👧‍👦 МегаСемья: ${opts.msCount} уч. (${opts.paidMsCount} платн.)`;
        }
        if (opts.inetOn) {
            bInetBox.style.display = 'block';
            document.getElementById('bInetTitle').textContent = `🌐 Дом. интернет ${cloneInetSpeed} Мбит/с`;
            document.getElementById('bInetPrice').textContent = `${opts.inetPrice} ₽/мес`;
            bInetPromo.style.display = opts.inetPromo ? 'inline-block' : 'none';
        }
    } else {
        bSub.style.display = 'inline-block';
        bSub.textContent = 'Тарифное предложение';
        const clientTariffName = mskTariff.bannerName || mskTariff.name;
        bTitle.textContent = '📱«' + clientTariffName + '»';
        document.getElementById('bGb').textContent = mskTariff.gb;
        document.getElementById('bMin').textContent = mskTariff.min;
        document.getElementById('bSms').textContent = mskTariff.sms;

        if (opts.msOn) {
            bExtra.style.display = 'inline-block';
            const freeShown = Math.min(opts.msCount, opts.msFreeCount);
            bExtra.textContent = `👨‍👩‍👧‍👦 МегаСемья: ${opts.msCount} уч. • бесплатно: ${freeShown} • платно: ${opts.paidMsCount}`;
        }
        if (opts.inetOn) {
            bInetBox.style.display = 'block';
            document.getElementById('bInetTitle').textContent = `🌐 Дом. интернет ${mskInetSpeed} Мбит/с`;
            document.getElementById('bInetPrice').textContent = `${opts.inetPrice} ₽/мес`;
            bInetPromo.style.display = opts.inetPromo ? 'inline-block' : 'none';
        }
    }

    const msSimOnce = opts.msOn ? opts.msCount * (familyRules.megafonFamily?.oneTimeSimPricePerParticipant ?? 100) : 0;
    // Для платного участника МегаСемьи в МАП учитывается половина месячной платы (15 дней).
    // Сначала округляем базовую часть МАП, затем добавляем SIM и половину платы за участника.
    const msMapFee = opts.msOn && opts.msMonthly > 0 ? opts.paidMsCount * (familyRules.megafonFamily?.mapInitialMonthlyParticipantCharge ?? 150) : opts.msMonthly;
    const startFee = roundMega((fee / 2) + 150) + msMapFee + msSimOnce + opts.inetMonthlyNow;
    const nextMonthFee = fee + opts.msMonthly;

    if (months === 0) {
        const total30Days = nextMonthFee + opts.inetMonthlyNow;
        bPriceLbl.style.display = 'block';
        bPriceLbl.textContent = 'Абонентская плата за 30 дней';
        bPriceMain.textContent = `${total30Days} ₽ / 30 дней`;
        
        let notes = [`Стартовый платёж: ${startFee} ₽`];
        if (opts.inetOn && opts.inetPromo) {
            notes.push(`С 4-го месяца: ${nextMonthFee + opts.inetPrice} ₽ / 30 дней`);
        }
        bPriceSub.innerHTML = notes.join('<br>');
        bSave.style.display = 'none';
    } else {
        const discMap = calculationRules.abonementDiscountMultiplier || { 3: 0.90, 6: 0.85, 12: 0.80 };
        const mPrice = roundMega(fee * discMap[months]);
        const monthlyAb = mPrice + opts.msMonthly;
        const total = calcAbonementTotal(fee, months, discMap[months], opts.msMonthly);
        const save = (mode === 'clone' && !(parseFloat(document.getElementById('baseFee').value) > 0))
            ? Math.round(fee * months * (1 - discMap[months]))
            : Math.max(0, (baseCompare * months) - (mPrice * months));

        bPriceLbl.style.display = 'block';
        bPriceLbl.textContent = `Абонемент на ${months} мес.`;
        bPriceMain.textContent = `${total} ₽`;

        let subLines = [`Выходит ${monthlyAb + opts.inetMonthlyNow} ₽ / 30 дней`];
        if (opts.inetOn && opts.inetPromo) {
            subLines.push(`С 4-го месяца: ${monthlyAb + opts.inetPrice} ₽ / 30 дней`);
        }
        bPriceSub.innerHTML = subLines.join('<br>');
        bSave.style.display = 'block';
        bSave.textContent = `🎉 Ваша выгода: ${save} ₽`;
    }

    document.getElementById('clientBanner').classList.add('open');
    if (tg) {
        if (tg.setHeaderColor) tg.setHeaderColor('#00b956');
        if (tg.BackButton) tg.BackButton.show();
    }
}

function closeBanner() {
    document.getElementById('clientBanner').classList.remove('open', 'yota-banner-theme', 'green-banner-theme');
    if (tg) {
        if (tg.setHeaderColor) tg.setHeaderColor('#f1f5f9');
        if (tg.BackButton) tg.BackButton.hide();
    }
}
// Функция для актуального цвета шапки с учетом текущей темы
function getThemeHeaderColor() {
    // Проверяем, включена ли темная тема (обычно класс dark-theme или dark на body)
    const isDark = document.body.classList.contains('dark-theme') || document.body.classList.contains('dark');
    return isDark ? '#0f172a' : '#f1f5f9';
}

// Настройка отступов и шапки при запуске
if (tg) {
    tg.ready();
    tg.expand();

    function updateSafeArea() {
        const top = (tg.safeAreaInset?.top || 0) + (tg.contentSafeAreaInset?.top || 0);
        const bottom = tg.safeAreaInset?.bottom || 0;
        
        document.body.style.paddingTop = (top + 14) + 'px';
        document.body.style.paddingBottom = (bottom + 88) + 'px';
    }

    updateSafeArea();
    tg.onEvent('safeAreaChanged', updateSafeArea);
    tg.onEvent('contentSafeAreaChanged', updateSafeArea);
    tg.onEvent('viewportChanged', updateSafeArea);

    // Красим шапку при старте
    if (tg.setHeaderColor) tg.setHeaderColor(getThemeHeaderColor());
    if (tg.setBackgroundColor) tg.setBackgroundColor(getThemeHeaderColor());
}

function refreshActiveCustomerBanner(){const banner=document.getElementById('clientBanner');if(!banner?.classList.contains('open'))return;if(banner.classList.contains('yota-banner-theme')&&selectedYotaPlanKey!==null){openYotaBanner(selectedYotaPlanKey);return;}if(activeBannerContext){let {mode,months,fee}=activeBannerContext;if(mode==='msk'&&mskTariff)fee=Number(mskTariff.price)||fee;if(mode==='clone'&&document.getElementById('fee')?.value)fee=Number(document.getElementById('fee').value)||fee;openBanner(mode,months,fee);}}
