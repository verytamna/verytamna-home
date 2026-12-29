// 베리탐나 주문서 스크립트 (index.html에서 분리: 보안 정책(CSP)상 페이지 안 인라인 스크립트를 쓰지 않는다)
// 아이콘: Font Awesome Free 6.4.0 (CC BY 4.0, https://fontawesome.com/license/free)

// ── 화면 전환 + 뒤로가기 처리 ──
// 화면을 바꿀 때마다 브라우저 방문기록(history)에 항목을 쌓아서,
// 뒤로가기 = 시스템 안에서 이전 화면으로 돌아가게 함.
var VIEWS = { order: 'orderView', lookup: 'lookupView' };
var DEFAULT_VIEW = 'order';

function applyView(name){
  if(!VIEWS[name]) name = DEFAULT_VIEW;
  for(var key in VIEWS){
    document.getElementById(VIEWS[key]).classList.toggle('active', key === name);
  }
  window.scrollTo(0,0);
}
// 요소를 화면 가운데로 부드럽게 옮긴다(움직임 줄이기 설정이면 바로).
function scrollToEl(el){
  if(!el || !el.scrollIntoView) return;
  try{ el.scrollIntoView({ behavior: window.__reduce ? 'auto' : 'smooth', block: 'center' }); }
  catch(e){ el.scrollIntoView(); }
}
function safePush(state, url){ try{ history.pushState(state, '', url); }catch(e){} }
function safeReplace(state, url){ try{ history.replaceState(state, '', url); }catch(e){} }

function navigate(name){
  if(!VIEWS[name]) name = DEFAULT_VIEW;
  var current = (history.state && history.state.view) || DEFAULT_VIEW;
  applyView(name);
  if(name === current) return;
  safePush({ view: name }, name === DEFAULT_VIEW ? '#' : '#' + name);
}
function showOrder(){ navigate('order'); }
function showLookup(){ navigate('lookup'); }
document.getElementById('btnShowLookup').addEventListener('click', showLookup);
document.getElementById('btnBackToOrder').addEventListener('click', showOrder);

function viewFromHash(){
  var h = (location.hash || '').replace('#','');
  return VIEWS[h] ? h : DEFAULT_VIEW;
}
window.addEventListener('popstate', function(e){
  var name = (e.state && e.state.view) || viewFromHash();
  applyView(name);
});
(function(){
  var initial = viewFromHash();
  applyView(initial);
  safeReplace({ view: initial }, initial === DEFAULT_VIEW ? (location.pathname + location.search) : '#' + initial);
})();

// ── 장바구니 / 진행 단계 ──
// 가격·택배비의 원본은 구글 시트 "설정" 탭이고, applySaleConfig()가 덮어쓴다.
const priceMap = { 왕특: 39000, 특대: 34000, 대: 29000 };
const soldOutMap = { 왕특: false, 특대: false, 대: false };
const cartQty = { 왕특: 0, 특대: 0, 대: 0 };
let deliveryMethod = null;
let shippingFeeAmount = 5000, freeShippingMinQty = 4;

function getItems(){ return Object.keys(cartQty).filter(k=>cartQty[k]>0).map(k=>({name:k, qty:cartQty[k], subtotal:priceMap[k]*cartQty[k]})); }
function getTotalQty(){ return Object.values(cartQty).reduce((a,b)=>a+b,0); }
function getShippingFee(){ return deliveryMethod !== '택배' || getTotalQty() === 0 ? 0 : (getTotalQty() >= freeShippingMinQty ? 0 : shippingFeeAmount); }

document.querySelectorAll('#productCards .product-card').forEach(card=>{
  const key = card.dataset.key, valEl = card.querySelector('.qtyVal');
  card.querySelector('.qtyMinus').addEventListener('click', ()=>{ cartQty[key] = Math.max(0, cartQty[key]-2); valEl.textContent = cartQty[key]; update(); });
  card.querySelector('.qtyPlus').addEventListener('click', ()=>{ if(soldOutMap[key]) return; cartQty[key] = Math.min(50, cartQty[key]+2); valEl.textContent = cartQty[key]; update(); });
});
document.querySelectorAll('.delivery-btn').forEach(btn=>{
  btn.addEventListener('click', ()=>{ deliveryMethod = btn.dataset.method; update(); });
});
['userName','userPhone','userAddress','addrRoad'].forEach(id=>document.getElementById(id).addEventListener('input', updateSteps));

// ── 주소 검색 ──
// 카카오(다음) 우편번호 검색은 관문(workers.dev, 다른 출처)의 /addr 페이지에서만 불러오고, 그 페이지를 iframe으로 띄운다.
// 출처가 달라서 그 페이지는 이 주문서의 입력값·계좌 정보에 접근할 수 없고, 고른 우편번호·도로명주소만 postMessage로 보내 온다.
// (GATEWAY_URL은 아래에서 정의되므로 출처는 쓸 때 계산한다)
let addrFrame = null;
function closeAddrPanel(){
  const panel = document.getElementById('addrPanel');
  panel.hidden = true;
  if(addrFrame){ addrFrame.remove(); addrFrame = null; }
}
document.getElementById('btnAddrSearch').addEventListener('click', ()=>{
  const panel = document.getElementById('addrPanel');
  if(addrFrame){ closeAddrPanel(); return; }
  addrFrame = document.createElement('iframe');
  addrFrame.src = GATEWAY_URL + '/addr';
  addrFrame.title = '주소 검색';
  addrFrame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms');
  addrFrame.setAttribute('referrerpolicy', 'no-referrer');
  addrFrame.style.cssText = 'width:100%;height:460px;border:0;display:block';
  panel.appendChild(addrFrame);
  panel.hidden = false;
  panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
});
document.getElementById('btnAddrClose').addEventListener('click', closeAddrPanel);
document.getElementById('btnAddrManual').addEventListener('click', ()=>{
  closeAddrPanel();
  const road = document.getElementById('addrRoad');
  document.getElementById('addrZip').value = '';
  road.readOnly = false;
  road.classList.remove('bg-slate-50');
  road.placeholder = '받으실 주소';
  road.focus();
});
window.addEventListener('message', e=>{
  if(!addrFrame || e.source !== addrFrame.contentWindow || e.origin !== new URL(GATEWAY_URL).origin) return;
  const d = e.data;
  if(!d || typeof d !== 'object') return;
  if(d.type === 'verytamna-addr-error'){ document.getElementById('btnAddrManual').click(); return; }
  if(d.type !== 'verytamna-addr') return;
  const zip = typeof d.zonecode === 'string' ? d.zonecode : '';
  const road = typeof d.road === 'string' ? d.road.replace(/[\u0000-\u001F|]/g, ' ').trim() : '';
  if(!/^\d{5}$/.test(zip) || !road || road.length > 150) return;
  document.getElementById('addrZip').value = zip;
  const roadEl = document.getElementById('addrRoad');
  roadEl.value = road;
  roadEl.readOnly = true;
  roadEl.classList.add('bg-slate-50');
  closeAddrPanel();
  updateSteps();
  document.getElementById('userAddress').focus();
});
// 시트에 저장하는 주소: 검색으로 고르면 "[우편번호] 도로명주소 | 상세주소", 직접 입력이면 "주소 상세주소"
function composeAddress(){
  const zip = document.getElementById('addrZip').value.trim();
  const road = document.getElementById('addrRoad').value.replace(/\|/g, ' ').trim();
  const detail = document.getElementById('userAddress').value.replace(/\|/g, ' ').trim();
  if(!road) return '';
  if(/^\d{5}$/.test(zip)) return '[' + zip + '] ' + road + ' | ' + (detail || '.');
  return (road + ' ' + detail).trim();
}

const ICON_CHECK_XS = '<svg class="ic text-xs" viewBox="0 0 448 512" aria-hidden="true"><path d="M438.6 105.4c12.5 12.5 12.5 32.8 0 45.3l-256 256c-12.5 12.5-32.8 12.5-45.3 0l-128-128c-12.5-12.5-12.5-32.8 0-45.3s32.8-12.5 45.3 0L160 338.7 393.4 105.4c12.5-12.5 32.8-12.5 45.3 0z"/></svg>';
function setStep(n, state){
  const li = document.querySelector('.step[data-step="'+n+'"]');
  li.classList.toggle('done', state === 'done');
  li.classList.toggle('active', state === 'active');
  li.querySelector('.step-dot').innerHTML = state === 'done' ? ICON_CHECK_XS : String(n);
}
function updateSteps(){
  const s1 = getTotalQty() > 0, s2 = deliveryMethod !== null;
  const s3 = document.getElementById('userName').value.trim() && document.getElementById('userPhone').value.trim() && (deliveryMethod === '방문' || document.getElementById('addrRoad').value.trim());
  const done = [s1, s2, !!s3];
  let activeSet = false;
  done.forEach((d,i)=>{
    if(d) setStep(i+1,'done');
    else if(!activeSet){ setStep(i+1,'active'); activeSet = true; }
    else setStep(i+1,'');
  });
  document.querySelector('.step-line[data-line="1"]').classList.toggle('done', s1);
  document.querySelector('.step-line[data-line="2"]').classList.toggle('done', s1 && s2);
}

function animateNumber(el, to){
  const from = Number(el.dataset.val || 0);
  el.dataset.val = to;
  if(from === to){ el.textContent = to.toLocaleString(); return; }
  if(window.__motionAnimate && !window.__reduce){
    window.__motionAnimate(from, to, { duration: 0.4, ease: 'easeOut', onUpdate: v => { el.textContent = Math.round(v).toLocaleString(); } });
  } else { el.textContent = to.toLocaleString(); }
}

function update(){
  const items = getItems();
  const subtotal = items.reduce((a,i)=>a+i.subtotal,0);
  const shipping = getShippingFee();
  document.querySelectorAll('#productCards .product-card').forEach(c=>c.classList.toggle('on', cartQty[c.dataset.key] > 0));
  document.querySelectorAll('.delivery-btn').forEach(b=>b.classList.toggle('on', b.dataset.method === deliveryMethod));
  // 방문 수령은 주소를 받지 않는다. 적어 둔 값은 남겨 두어 택배로 다시 바꾸면 그대로 보인다.
  if(deliveryMethod === '방문') closeAddrPanel();
  document.getElementById('addrBlock').hidden = deliveryMethod === '방문';
  const cartList = document.getElementById('cartList'), cartEmpty = document.getElementById('cartEmpty');
  if(!items.length){ cartEmpty.classList.remove('hidden'); cartList.classList.add('hidden'); cartList.innerHTML = ''; }
  else {
    cartEmpty.classList.add('hidden'); cartList.classList.remove('hidden');
    cartList.innerHTML = items.map(i=>'<div class="flex justify-between text-sm"><span class="text-slate-700">'+i.name+' '+i.qty+'kg</span><span class="font-bold text-[var(--deep)]">'+i.subtotal.toLocaleString()+'원</span></div>').join('');
  }
  document.getElementById('subtotalPrice').textContent = subtotal.toLocaleString() + '원';
  const ship = document.getElementById('shippingFeeLine');
  if(deliveryMethod === null) ship.textContent = '수령 방법을 선택해주세요';
  else if(deliveryMethod === '방문') ship.textContent = '없음 (방문 수령)';
  else if(!items.length) ship.textContent = '상품을 담으면 계산돼요';
  else if(shipping === 0) ship.textContent = '무료 (' + freeShippingMinQty + 'kg 이상)';
  else ship.textContent = shipping.toLocaleString() + '원';
  animateNumber(document.getElementById('totalPrice'), subtotal + shipping);
  updateSteps();
}

// 주문·알림 신청·조회는 Cloudflare 관문(봇 확인 · 접속별 한도)을 거쳐 구글 시트로 간다.
const GATEWAY_URL = 'https://verytamna-order.verytamna-order.workers.dev';
const TURNSTILE_SITEKEY = '0x4AAAAAAF8yb99Gz7yO3sET';
const PAGE_LOADED_AT = Date.now();

// ── 판매 설정 (구글 시트 "설정" 탭) ──
function loadSaleConfig(fresh){
  return gatewayGet('/config' + (fresh ? '?fresh=1' : ''))
    .then(d=>{ if(d && typeof d.ok === 'boolean') return d; throw new Error('bad data'); });
}

// ── Cloudflare 관문 호출 ──
function withTimeout(promise, ms){
  return new Promise((resolve, reject)=>{
    const t = setTimeout(()=>reject(new Error('timeout')), ms);
    promise.then(v=>{ clearTimeout(t); resolve(v); }, e=>{ clearTimeout(t); reject(e); });
  });
}
function gatewayGet(path){
  return withTimeout(fetch(GATEWAY_URL + path, { credentials: 'omit' }).then(r=>r.json()), 15000);
}
// 응답을 못 받으면(네트워크·시간 초과) 예외. 받으면 서버의 결과에 HTTP 상태 코드(_status)를 붙여 돌려준다.
// 본문이 JSON이 아니면(관문·서버 오류 화면 등) 서버가 바쁜 것으로 본다: { result:'error', message:'busy' }.
// 관문은 앱스 스크립트 응답을 200으로 넘기고, 앱스 스크립트가 제대로 답하지 못했을 때만 502+busy를 준다.
function gatewayPost(path, body){
  return withTimeout(fetch(GATEWAY_URL + path, {
    method: 'POST',
    credentials: 'omit',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body)
  }).then(r=>r.text().then(t=>{
    let d = null;
    try{ d = JSON.parse(t); }catch(e){}
    if(!d || typeof d !== 'object' || Array.isArray(d)) d = { result: 'error', message: r.status === 429 ? 'limit' : 'busy' };
    d._status = r.status;
    return d;
  })), 40000);
}
// 서버가 처리했는지 알 수 없는 '바쁨'(관문이 앱스 스크립트의 답을 못 받음). 앱스 스크립트가 직접 준 busy(200)는 처리 안 된 것이 확실하다.
function isUnsureBusy(d){ return !!d && d.result !== 'success' && d.message === 'busy' && d._status !== 200; }

// ── 봇 확인 (Cloudflare Turnstile) ──
// 대부분은 화면에 아무것도 안 뜨고 자동으로 통과한다. 확인이 필요할 때만 상자가 나타난다.
// 토큰은 한 번만 쓸 수 있어서 보낼 때마다 새로 받는다.
// 위젯이 안 불러와지거나 실패하면(일부 인앱 브라우저 등) { widgetFailed: true }로 보낸다. 관문이 따로 세어 받는다.
const tsWidgets = {};
const tsPending = {};      // 상자별로 지금 기다리고 있는 확인(새 확인을 시작하면 위젯이 초기화되므로 이전 것을 끝낸다)
let tsLoadFailed = false;  // 봇 확인 스크립트가 한 번 안 불러와졌으면 다음부터는 짧게만 기다린다
function waitForTurnstile(ms){
  return new Promise(resolve=>{
    const start = Date.now();
    (function check(){
      if(window.turnstile && window.turnstile.render) return resolve(true);
      if(Date.now() - start > ms) return resolve(false);
      setTimeout(check, 200);
    })();
  });
}
// opts(생략 가능): quiet = 확인 상자가 떠도 화면을 옮기지 않음(미리받기), onInteractive = 상자가 뜰 때 부를 함수.
// opts는 기다리는 도중에 바꿀 수 있다(미리받기를 제출이 이어받을 때). 상자가 떴으면 opts.interactive = true.
async function getBotCheck(action, boxId, opts){
  opts = opts || {};
  if(!(await waitForTurnstile(tsLoadFailed ? 1500 : 8000))){ tsLoadFailed = true; return { widgetFailed: true }; }
  tsLoadFailed = false;
  return new Promise(resolve=>{
    let done = false, interactive = false;
    if(tsPending[boxId]) tsPending[boxId]({ widgetFailed: true });
    const finish = v=>{ if(done) return; done = true; clearTimeout(timer); if(tsPending[boxId] === finish) delete tsPending[boxId]; resolve(v); };
    tsPending[boxId] = finish;
    let timer = setTimeout(()=>{ if(!interactive) finish({ widgetFailed: true }); }, 20000);
    const handlers = {
      callback: token=>finish({ token }),
      'error-callback': ()=>{ finish({ widgetFailed: true }); return true; },
      'expired-callback': ()=>{},
      'timeout-callback': ()=>finish({ widgetFailed: true }),
      'before-interactive-callback': ()=>{
        // 손님이 직접 확인해야 하는 경우: 상자를 보여주고 2분까지 기다린다.
        interactive = true;
        opts.interactive = true;
        clearTimeout(timer);
        timer = setTimeout(()=>finish({ widgetFailed: true }), 120000);
        if(opts.onInteractive) opts.onInteractive();
        else if(!opts.quiet) scrollToEl(document.getElementById(boxId));
      }
    };
    try{
      let w = tsWidgets[boxId];
      if(w === undefined){
        w = window.turnstile.render('#' + boxId, {
          sitekey: TURNSTILE_SITEKEY,
          action,
          execution: 'execute',
          appearance: 'interaction-only',
          language: 'ko',
          'refresh-expired': 'manual',
          callback: t=>tsWidgets[boxId + ':h'].callback(t),
          'error-callback': e=>tsWidgets[boxId + ':h']['error-callback'](e),
          'expired-callback': ()=>tsWidgets[boxId + ':h']['expired-callback'](),
          'timeout-callback': ()=>tsWidgets[boxId + ':h']['timeout-callback'](),
          'before-interactive-callback': ()=>tsWidgets[boxId + ':h']['before-interactive-callback']()
        });
        tsWidgets[boxId] = w;
      } else {
        window.turnstile.reset(w);
      }
      tsWidgets[boxId + ':h'] = handlers;
      window.turnstile.execute(w);
    }catch(e){
      finish({ widgetFailed: true });
    }
  });
}

const HERO_OPEN = { title: document.getElementById('heroTitle').innerHTML, sub: document.getElementById('heroSub').textContent };
function setSaleView(state){
  document.getElementById('saleLoading').hidden = state !== 'loading';
  document.getElementById('saleError').hidden = state !== 'error';
  document.getElementById('saleClosed').hidden = state !== 'closed';
  document.getElementById('orderForm').hidden = state !== 'open';
  document.getElementById('orderDock').hidden = state !== 'open';
  document.getElementById('orderView').classList.toggle('no-dock', state !== 'open');
  if(state === 'loading') return;
  const title = document.getElementById('heroTitle'), sub = document.getElementById('heroSub');
  title.innerHTML = state === 'open' ? HERO_OPEN.title : '베리탐나 블루베리';
  sub.textContent = state === 'open' ? HERO_OPEN.sub : '수확철에만, 당일 수확한 블루베리를 보내드려요.';
  title.style.visibility = sub.style.visibility = 'visible';
}

// 가격·품절·택배비를 화면에 반영. 품절된 등급이 장바구니에 있으면 빼고 그 이름을 돌려준다.
function applySaleConfig(c){
  const removed = [];
  Object.keys(priceMap).forEach(k=>{
    priceMap[k] = c.prices[k];
    soldOutMap[k] = !!c.soldOut[k];
    if(soldOutMap[k] && cartQty[k] > 0){ cartQty[k] = 0; removed.push(k); }
  });
  shippingFeeAmount = c.shippingFee;
  freeShippingMinQty = c.freeShippingMinQty;
  document.querySelectorAll('.js-price').forEach(el=>{
    const k = el.dataset.grade;
    el.textContent = soldOutMap[k] ? '품절' : priceMap[k].toLocaleString() + '원';
  });
  document.querySelectorAll('#productCards .product-card').forEach(card=>{
    const k = card.dataset.key;
    card.classList.toggle('sold-out', soldOutMap[k]);
    card.querySelector('.qtyVal').textContent = cartQty[k];
  });
  syncQtyButtons();
  document.getElementById('shipNote').textContent = shippingFeeAmount.toLocaleString() + '원 (' + freeShippingMinQty + 'kg↑ 무료)';
  update();
  return removed;
}

// ── 접수 중 잠금 ──
// 제출을 누른 순간의 내용이 접수되므로, 그 뒤에 바꾼 것이 조용히 빠지지 않게 접수가 끝날 때까지 입력칸을 잠근다.
// 봇 확인 상자(tsOrder)는 손님이 눌러야 하므로 잠그지 않는다.
let formLocked = false;
const LOCK_IDS = ['userName', 'userPhone', 'addrRoad', 'userAddress', 'userMemo', 'btnAddrSearch', 'btnAddrManual', 'agreePrivacy', 'agreeMarketing'];
function setFormLocked(locked){
  formLocked = locked;
  if(locked) closeAddrPanel();   // 열려 있던 주소 검색이 나중에 주소를 바꾸지 못하게
  LOCK_IDS.forEach(id=>{ document.getElementById(id).disabled = locked; });
  document.querySelectorAll('.delivery-btn').forEach(b=>{ b.disabled = locked; });
  syncQtyButtons();
}
// 품절 등급의 수량 단추는 잠금이 풀려도 계속 잠겨 있다.
function syncQtyButtons(){
  document.querySelectorAll('#productCards .product-card').forEach(card=>{
    const off = formLocked || soldOutMap[card.dataset.key];
    card.querySelector('.qtyMinus').disabled = off;
    card.querySelector('.qtyPlus').disabled = off;
  });
}

function showClosed(c){
  document.getElementById('closedTitle').textContent = c.title;
  document.getElementById('closedMessage').textContent = c.message;
  const next = document.getElementById('closedNext');
  next.textContent = c.next;
  next.style.display = c.next ? '' : 'none';
  setSaleView('closed');
}

function initSale(){
  setSaleView('loading');
  loadSaleConfig().then(c=>{
    if(!c || !c.ok) return setSaleView('error');
    applySaleConfig(c);
    if(c.open) setSaleView('open');
    else showClosed(c);
  }).catch(e=>{
    document.getElementById('saleErrorCode').textContent = String((e && e.message) || e).slice(0, 120);
    setSaleView('error');
  });
}
document.getElementById('btnRetrySale').addEventListener('click', initSale);

// ── 수확 알림 신청 ──
// 휴대폰 번호 확인(주문·알림신청 공통, 서버 Code.gs의 intakeMobile과 같은 규칙).
// 010은 뒤 8자리(010-XXXX-XXXX), 011·016·017·018·019는 뒤 7~8자리. +82로 자동 입력된 번호는 010…으로 본다.
// 맞으면 숫자만 남긴 번호, 아니면 ''.
function mobileDigits(s){
  let d = String(s || '').replace(/\D/g, '');
  const m = /^820?(1\d{8,9})$/.exec(d);
  if(m) d = '0' + m[1];
  return /^(010\d{8}|01[16789]\d{7,8})$/.test(d) ? d : '';
}
const PHONE_MSG = '휴대폰 번호를 다시 확인해 주세요. (예: 010-1234-5678)';
document.getElementById('btnNotify').addEventListener('click', async ()=>{
  const msg = document.getElementById('notifyMsg');
  const name = document.getElementById('notifyName').value.trim();
  const phone = document.getElementById('notifyPhone').value.trim();
  const fail = t=>{ msg.textContent = t; msg.hidden = false; };
  msg.hidden = true;
  if(!name) return fail('성함을 입력해주세요.');
  if(!mobileDigits(phone)) return fail(PHONE_MSG);
  if(!document.getElementById('notifyAgree').checked) return fail('개인정보 수집·이용에 동의해주세요.');
  const btn = document.getElementById('btnNotify');
  btn.disabled = true;
  try{
    const bot = await getBotCheck('notify', 'tsNotify');
    const d = await gatewayPost('/notify', { name, phone, hp: document.getElementById('hpField').value, formTime: Date.now() - PAGE_LOADED_AT, ...bot });
    if(d.result !== 'success'){
      return fail(d.message === 'limit' ? '신청이 잠시 몰렸어요. 잠시 후 다시 눌러주세요.'
        : d.message === 'bot' ? '확인이 만료됐어요. 한 번만 더 눌러주세요.'
        : d.message === 'busy' ? '신청이 저장되지 않았어요. 잠시 후 다시 시도해 주세요.'
        : d.message === 'invalid phone' ? PHONE_MSG
        : '신청 중 문제가 발생했어요. 전화로 문의 부탁드려요.');
    }
    // 실제로 명단에 저장된 신청만 서버가 saved:true를 돌려준다. 없으면 신청됐다고 보지 않는다(주문의 total과 같은 방식).
    if(d.saved !== true){
      return fail('신청이 확인되지 않았어요. 잠시 후 다시 시도하시거나 전화(010-2560-6099)로 문의해 주세요.');
    }
    document.getElementById('notifyForm').hidden = true;
    document.getElementById('notifyDone').hidden = false;
  }catch(e){
    fail('신청 중 문제가 발생했어요. 전화로 문의 부탁드려요.');
  }finally{
    btn.disabled = false;
  }
});

function buildOrderData(){
  const items = getItems();
  const subtotal = items.reduce((a,i)=>a+i.subtotal,0);
  const shipping = getShippingFee();
  return {
    // qty: 서버가 직접 금액을 재계산하는 데 쓰는 실제 데이터. 아래 items/subtotal/shippingFee/total은
    // 화면 표시·디버깅용 참고값일 뿐이며, 서버는 이 값들을 신뢰하지 않고 qty로 직접 재계산한다.
    qty: { ...cartQty },
    items: items.map(i=>`${i.name} ${i.qty}kg`).join(', '),
    totalQty: getTotalQty(),
    subtotal: subtotal,
    deliveryMethod: deliveryMethod,
    shippingFee: shipping,
    total: subtotal + shipping,
    name: document.getElementById('userName').value.trim(),
    phone: document.getElementById('userPhone').value.trim(),
    address: deliveryMethod === '방문' ? '' : composeAddress(),
    memo: document.getElementById('userMemo').value.trim().slice(0, 300),
    marketing: document.getElementById('agreeMarketing').checked,
    orderId: currentOrderId,
    hp: document.getElementById('hpField').value,
    formTime: Date.now() - PAGE_LOADED_AT
  };
}

// 접수번호: 같은 주문을 다시 제출해도 시트에 한 번만 들어가고, 제출 뒤 실제로 들어갔는지 확인하는 데 쓴다.
function newOrderId(){
  const a = new Uint8Array(12);
  (window.crypto || window.msCrypto).getRandomValues(a);
  return Array.from(a, b=>('0' + b.toString(16)).slice(-2)).join('');
}
let currentOrderId = newOrderId();

// 주문서를 작성하는 동안 봇 확인을 미리 받아 둔다(제출할 때 기다리지 않게). 토큰은 받은 때부터 5분 유효 → 4분 안에만 쓴다.
// - 미리받기는 화면을 옮기지 않는다(quiet). 확인 상자가 필요해지면 제출할 때 그 상자로 옮기고 안내한다.
// - 미리받기가 실패하면 다음 입력칸을 누를 때 다시 받는다(3번 연속 실패하면 제출 때만 받음).
// - 제출 중에는 새로 미리받지 않는다(같은 상자를 초기화해서 기다리던 확인이 끊기지 않게).
const BOT_TTL = 240000;
let orderBot = null, orderSubmitting = false, prefetchFails = 0;
function prefetchOrderBot(){
  if(orderSubmitting || prefetchFails >= 3) return;
  if(orderBot && (orderBot.pending || Date.now() - orderBot.tokenAt < BOT_TTL)) return;
  const b = { opts: { quiet: true }, pending: true, tokenAt: 0 };
  b.promise = getBotCheck('order', 'tsOrder', b.opts).then(r=>{
    b.pending = false;
    if(r.token){ b.tokenAt = Date.now(); prefetchFails = 0; }
    else { prefetchFails++; if(orderBot === b) orderBot = null; }
    return r;
  });
  orderBot = b;
}
// onInteractive: 손님이 확인 상자를 눌러야 할 때 부른다(상자로 화면 이동 + 안내).
async function takeOrderBot(onInteractive){
  const b = orderBot;
  orderBot = null;
  if(b){
    if(b.pending){
      b.opts.quiet = false;
      b.opts.onInteractive = onInteractive;
      if(b.opts.interactive) onInteractive();   // 미리받기 중 이미 상자가 떠 있음
    }
    const r = await b.promise;
    if(r.token && Date.now() - b.tokenAt < BOT_TTL) return r;
  }
  return getBotCheck('order', 'tsOrder', { onInteractive });
}
['userName', 'userPhone', 'userAddress', 'btnAddrSearch'].forEach(id=>{
  document.getElementById(id).addEventListener('focus', prefetchOrderBot);
});

const REJECT_MESSAGES = {
  'price changed': '가격이나 품절 정보가 바뀌어 금액을 다시 계산했어요. 확인 후 다시 제출해 주세요.',
  'bot': '자동 입력 확인이 만료됐어요. 제출 버튼을 한 번만 더 눌러주세요.',
  'closed': '지금은 주문을 받지 않고 있어요. 화면을 새로고침해 주세요.',
  'sold out': '담으신 등급이 방금 품절됐어요. 화면을 새로고침해 주세요.',
  'limit': '주문이 잠시 몰려 접수되지 않았어요. 잠시 후 다시 제출하시거나 전화로 주문해 주세요.',
  'busy': '주문이 잠시 몰려 접수되지 않았어요. 잠시 후 다시 제출하시거나 전화로 주문해 주세요.',
  'invalid phone': PHONE_MSG
};
const UNSURE_MSG = '접수 확인이 늦어지고 있어요. 다시 제출하셔도 중복 접수되지 않아요. 계속 안 되면 전화(010-2560-6099)로 주문해 주세요.';

// 주문서 안내 문구. 제출 버튼은 화면 아래 고정 바에 있어서, 문구가 화면 밖에 뜨면 손님이 못 본다.
// → 문구를 문제가 있는 칸 바로 아래로 옮겨 그 자리로 화면을 옮기고, 입력칸이면 커서를 둔다.
//   칸이 정해지지 않은 문구(서버 답 등)는 원래 자리(제출 안내 아래)에 두고 그 자리로 화면을 옮긴다.
const statusMsg = document.getElementById('orderStatusMsg');
const SUBMIT_HINT = document.getElementById('submitHint').textContent;
const statusHome = { parent: statusMsg.parentNode, next: statusMsg.nextSibling };
let statusField = null;
function resetStatus(){
  statusMsg.classList.add('hidden');
  if(statusMsg.parentNode !== statusHome.parent || statusMsg.nextSibling !== statusHome.next){
    statusHome.parent.insertBefore(statusMsg, statusHome.next);
  }
  if(statusField){ statusField.removeAttribute('aria-invalid'); statusField = null; }
}
// after: 문구를 둘 자리(이 요소 바로 다음), focusEl: 커서를 둘 칸(없으면 안 둠)
function showStatus(t, after, focusEl){
  resetStatus();
  statusMsg.textContent = t;
  if(after && after.parentNode) after.parentNode.insertBefore(statusMsg, after.nextSibling);
  statusMsg.classList.remove('hidden');
  if(focusEl){
    statusField = focusEl;
    focusEl.setAttribute('aria-invalid', 'true');
    try{ focusEl.focus({ preventScroll: true }); }catch(e){}
  }
  scrollToEl(statusMsg);
}
const byId = id=>document.getElementById(id);
function showFieldStatus(t, id){ const el = byId(id); showStatus(t, el, el); }

document.getElementById('btnCopyAcct').addEventListener('click', ()=>{
  const btn = document.getElementById('btnCopyAcct');
  const text = '3511335144043';
  const flash = ()=>{ btn.textContent = '복사됨'; setTimeout(()=>{ btn.textContent = '복사'; }, 1500); };
  const legacy = ()=>{
    try{
      const t = document.createElement('textarea');
      t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
      document.body.appendChild(t); t.focus(); t.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(t);
      if(ok) flash();
    }catch(e){}
  };
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(text).then(flash).catch(legacy);
  } else {
    legacy();
  }
});

// 응답을 못 받아 다시 낸 주문이 처음 내용으로 이미 접수돼 있으면, 서버가 바뀐 항목 이름(changed)을 알려 준다.
// 완료 창과 입금 안내에 저장된 상품·수령 방법과 함께 보여 준다. 바뀐 것이 없으면 숨긴다.
const CHANGED_LABELS = ['상품', '수령 방법', '성함', '연락처', '주소', '요청사항'];
function showSavedOrder(res){
  const changed = Array.isArray(res.changed) ? CHANGED_LABELS.filter(x=>res.changed.includes(x)) : [];
  ['done', 'pay'].forEach(p=>{
    byId(p + 'Changed').hidden = !changed.length;
    byId(p + 'ChangedMsg').textContent = '먼저 제출하신 내용으로 접수됐어요. 바꾸신 내용(' + changed.join(', ') + ')은 반영되지 않았어요. 입금하시기 전에 010-2560-6099로 연락해 주세요.';
    byId(p + 'SavedItems').textContent = res.items || '';
    byId(p + 'SavedMethod').textContent = res.deliveryMethod || '';
  });
}

document.getElementById('btnSubmitOrder').addEventListener('click', async ()=>{
  document.getElementById('paySlip').classList.add('hidden');
  resetStatus();
  const order = buildOrderData();
  if(order.totalQty === 0) return showStatus('상품을 1개 이상 담아주세요.', byId('productCards'));
  if(!order.deliveryMethod) return showStatus('수령 방법(방문/택배)을 선택해주세요.', document.querySelector('.delivery-btn').parentNode);
  if(!order.name) return showFieldStatus('성함을 입력해주세요.', 'userName');
  if(!order.phone) return showFieldStatus('연락처(휴대폰 번호)를 입력해주세요.', 'userPhone');
  if(!mobileDigits(order.phone)) return showFieldStatus(PHONE_MSG, 'userPhone');
  if(order.deliveryMethod === '택배' && !order.address){
    const road = byId('addrRoad');
    return showStatus('주소를 입력해주세요. 주소 검색을 눌러 골라 주세요.', byId('userAddress'), road.readOnly ? byId('btnAddrSearch') : road);
  }
  if(order.name.length > 40) return showFieldStatus('성함은 40자 이내로 입력해주세요.', 'userName');
  if(order.address.length > 200) return showStatus('주소는 200자 이내로 입력해주세요.', byId('userAddress'), byId('userAddress'));
  if(!byId('agreePrivacy').checked) return showStatus('개인정보 수집·이용에 동의해주세요.', byId('agreePrivacy').closest('div'), byId('agreePrivacy'));

  const btn = document.getElementById('btnSubmitOrder');
  const label = document.getElementById('btnSubmitLabel');
  btn.disabled = true;
  label.textContent = '접수 중...';

  const hint = document.getElementById('submitHint');
  orderSubmitting = true;
  try{
    setFormLocked(true);
    // 관문(Cloudflare)이 봇 확인 후 구글 시트에 넘기고, 접수 결과를 바로 돌려준다.
    // 판매 상태·품절·가격은 서버가 다시 확인한다. 화면 금액(expectedTotal)과 다르면 서버가 거절하고, 그때만 설정을 새로 읽는다.
    // 접수번호: 응답을 못 받아 다시 제출해도 시트에는 한 번만 들어간다.
    hint.textContent = SUBMIT_HINT;
    hint.hidden = false;
    // 손님이 확인 상자를 눌러야 하면: 상자로 화면을 옮기고, 버튼·안내 문구로 무엇을 기다리는지 알려준다.
    const bot = await takeOrderBot(()=>{
      label.textContent = '확인 상자를 눌러 주세요';
      hint.textContent = '자동 입력 방지 확인이 필요해요. 위 확인 상자를 눌러 주시면 바로 접수돼요.';
      scrollToEl(byId('tsOrder'));
      // 상자가 막 나타나는 중이면 높이가 늦게 생기므로 한 번 더 맞춘다.
      setTimeout(()=>{ if(orderSubmitting) scrollToEl(byId('tsOrder')); }, 600);
    });
    hint.textContent = SUBMIT_HINT;
    label.textContent = '접수 중...';
    order.orderId = currentOrderId;
    order.expectedTotal = order.total;
    let res;
    try{
      res = await gatewayPost('/order', { ...order, ...bot });
    }catch(e){
      label.textContent = '주문서 제출하기';
      return showStatus(UNSURE_MSG);
    }
    if(!res || res.result !== 'success'){
      label.textContent = '주문서 제출하기';
      const reason = res && res.message;
      // 관문이 앱스 스크립트의 답을 못 받은 경우: 접수됐을 수도 있으니 '안 됐다'고 하지 않고, 같은 접수번호로 다시 내게 한다.
      if(isUnsureBusy(res)) return showStatus(UNSURE_MSG);
      if(reason === 'invalid phone'){
        setFormLocked(false);   // 잠긴 칸에는 커서를 둘 수 없다
        return showFieldStatus(PHONE_MSG, 'userPhone');
      }
      if(reason === 'closed' || reason === 'sold out' || reason === 'price changed'){
        // 판매 설정이 바뀐 경우: 새로 읽어 화면에 반영한다.
        currentOrderId = newOrderId();
        try{
          const latest = await loadSaleConfig(true);
          if(latest && latest.ok){
            const removed = applySaleConfig(latest);
            if(!latest.open){ showClosed(latest); window.scrollTo(0,0); return; }
            if(removed.length) return showStatus(removed.join(', ') + ' 등급이 방금 품절되어 뺐어요. 확인 후 다시 제출해 주세요.');
          }
        }catch(e){}
        return showStatus(REJECT_MESSAGES[reason]);
      }
      // 거절이 확정됐으면 다음 제출은 새 접수번호로 한다.
      // busy·bot·limit은 같은 번호를 유지한다: 앞서 응답을 못 받은 주문이 이미 접수돼 있으면 두 번 들어가지 않게.
      if(reason && !['busy', 'bot', 'limit'].includes(reason)) currentOrderId = newOrderId();
      return showStatus(REJECT_MESSAGES[reason] ||
        '입력하신 내용으로는 접수되지 않았어요. 성함·연락처·주소를 확인해 주세요. 계속 안 되면 전화(010-2560-6099)로 주문해 주세요.');
    }
    // 실제로 시트에 기록된 주문은 서버가 계산한 금액(total)을 돌려준다. 금액이 없으면 접수됐다고 볼 수 없으니
    // 완료 창·입금 계좌를 띄우지 않는다(입금했는데 주문이 없는 일 방지). 입력한 내용은 그대로 둔다.
    if(!(typeof res.total === 'number' && res.total > 0)){
      label.textContent = '주문서 제출하기';
      return showStatus('접수가 확인되지 않았어요. 입금하지 마시고 전화(010-2560-6099)로 문의해 주세요.');
    }
    currentOrderId = newOrderId();
    label.textContent = '접수 완료!';
    // 입금 금액은 서버가 계산해 시트에 적은 값을 보여준다(화면 계산값과 다르면 서버 값이 맞다).
    const payTotal = res.total;
    const payText = Number(payTotal).toLocaleString() + '원';
    document.getElementById('payAmount').textContent = payText;
    document.getElementById('paySlip').classList.remove('hidden');
    document.getElementById('doneAmount').textContent = payText;
    showSavedOrder(res);
    document.getElementById('doneModal').hidden = false;
    document.getElementById('btnDoneClose').focus();
    ['userName','userPhone','userAddress','userMemo','addrZip','addrRoad'].forEach(id=>{ document.getElementById(id).value=''; });
    document.getElementById('agreePrivacy').checked = false;
    document.getElementById('agreeMarketing').checked = false;
    Object.keys(cartQty).forEach(k=>cartQty[k]=0);
    document.querySelectorAll('#productCards .product-card').forEach(card=>{
      card.querySelector('.qtyVal').textContent = '0';
    });
    deliveryMethod = null;
    update();
  }catch(e){
    label.textContent = '주문서 제출하기';
    showStatus('접수 중 문제가 발생했어요. 죄송하지만 전화로 문의 부탁드려요.');
  }finally{
    setFormLocked(false);
    orderSubmitting = false;
    btn.disabled = false;
    hint.hidden = true;
    hint.textContent = SUBMIT_HINT;
  }
});

// 접수 완료 창: 확인을 누르면 닫고, 아래 입금 안내로 이동한다.
document.getElementById('btnDoneClose').addEventListener('click', ()=>{
  document.getElementById('doneModal').hidden = true;
  document.getElementById('btnSubmitLabel').textContent = '주문서 제출하기';
  document.getElementById('paySlip').scrollIntoView({ behavior: 'smooth', block: 'center' });
});
document.getElementById('btnDoneCopy').addEventListener('click', ()=>{
  document.getElementById('btnCopyAcct').click();
  const b = document.getElementById('btnDoneCopy');
  b.textContent = '복사됨';
  setTimeout(()=>{ b.textContent = '복사'; }, 1500);
});

update();
initSale();

// ── 주문조회 ──
const lookupStatusMsg = document.getElementById('lookupStatusMsg');
function showLookupStatus(text, ok){
  lookupStatusMsg.textContent = text;
  lookupStatusMsg.classList.remove('hidden','text-emerald-600','text-red-500');
  lookupStatusMsg.classList.add(ok ? 'text-emerald-600' : 'text-red-500');
}
function statusLabel(raw){
  const map = { '입금확인중':'입금 확인중', '입금완료':'입금 완료 · 발송 준비중', '발송완료':'발송 완료' };
  return map[raw] || raw || '-';
}
function escapeHtml(str){
  return String(str ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function renderOrderCard(o){
  const dateStr = o.date ? new Date(o.date).toLocaleString('ko-KR') : '-';
  return `<div class="rounded-xl border border-[var(--mid)]/15 p-4 space-y-1.5">
    <div class="flex justify-between text-sm"><span class="text-slate-500">현재 상태</span><span class="font-bold text-[var(--deep)]">${escapeHtml(statusLabel(o.status))}</span></div>
    <div class="flex justify-between text-sm gap-4"><span class="text-slate-500 shrink-0">주문 상품</span><span class="text-right text-slate-700">${escapeHtml(o.items)}</span></div>
    <div class="flex justify-between text-sm"><span class="text-slate-500">수령 방법</span><span class="text-slate-700">${escapeHtml(o.deliveryMethod)}</span></div>
    <div class="flex justify-between text-sm"><span class="text-slate-500">결제금액</span><span class="font-bold text-[var(--deep)]">${Number(o.total).toLocaleString()}원</span></div>
    <div class="flex justify-between text-sm"><span class="text-slate-500">접수일시</span><span class="text-slate-700">${escapeHtml(dateStr)}</span></div>
  </div>`;
}
document.getElementById('btnLookup').addEventListener('click', async ()=>{
  const phone = document.getElementById('lookupPhone').value.trim();
  const name = document.getElementById('lookupName').value.trim();
  const resultBox = document.getElementById('lookupResult');
  resultBox.classList.add('hidden');
  resultBox.innerHTML = '';

  if(!name || !phone){
    showLookupStatus('성함과 연락처를 모두 입력해주세요.', false);
    return;
  }
  // 조회는 휴대폰만 받기 전의 주문(일반전화 등)도 찾을 수 있게 예전 기준(9~15자리)을 그대로 쓴다.
  const lookupDigits = phone.replace(/\D/g, '').length;
  if(lookupDigits < 9 || lookupDigits > 15){
    showLookupStatus('연락처를 다시 확인해 주세요. (예: 010-1234-5678)', false);
    return;
  }

  const btn = document.getElementById('btnLookup');
  const origLabel = btn.textContent;
  btn.disabled = true;
  btn.textContent = '조회 중...';

  try{
    const bot = await getBotCheck('lookup', 'tsLookup');
    const data = await gatewayPost('/lookup', { phone, name, ...bot });
    if(data.result === 'error' && data.message === 'bot'){
      showLookupStatus('확인이 만료됐어요. 조회를 한 번만 더 눌러주세요.', false);
    } else if(data.result === 'error' && data.message === 'limit'){
      showLookupStatus('조회가 너무 많아요. 잠시 후 다시 시도해주세요.', false);
    } else if(data.result === 'error' && data.message === 'busy'){
      // 관문 502+busy(앱스 스크립트가 답하지 못함) 또는 앱스 스크립트의 busy: 주문이 없는 게 아니라 서버가 바쁜 것
      showLookupStatus('서버가 잠시 바빠요. 잠시 후 다시 조회해 주세요.', false);
    } else if(data.result === 'success' && data.found && data.orders && data.orders.length){
      lookupStatusMsg.classList.add('hidden');
      resultBox.innerHTML = data.orders.map(renderOrderCard).join('');
      resultBox.classList.remove('hidden');
    } else if(data.result === 'success'){
      // 서버가 정상으로 찾아봤는데 없을 때만 '찾을 수 없어요'
      showLookupStatus('일치하는 주문을 찾을 수 없어요. 성함과 연락처를 다시 확인해주세요.', false);
    } else {
      showLookupStatus('조회 중 문제가 발생했어요. 잠시 후 다시 시도해주세요.', false);
    }
  }catch(e){
    showLookupStatus('조회 중 문제가 발생했어요. 잠시 후 다시 시도해주세요.', false);
  }finally{
    btn.disabled = false;
    btn.textContent = origLabel;
  }
});
document.getElementById('lookupPhone').addEventListener('keydown', (e)=>{
  if(e.key === 'Enter') document.getElementById('btnLookup').click();
});

// ── 애니메이션 (motion 13.2.0, vendor/motion-13.2.0.js를 먼저 불러옴) — 진입 + 스크롤 등장 ──
window.__reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
try {
  const { animate, inView, stagger } = window.Motion;
  window.__motionAnimate = animate;
  if (!window.__reduce) {
    animate("[data-in]", { opacity: [0, 1], y: [14, 0] }, { duration: 0.5, delay: stagger(0.08), ease: "easeOut" });
    inView("#orderView .card, #lookupView .card", ({ target }) => {
      animate(target, { opacity: [0, 1], y: [20, 0] }, { duration: 0.5, ease: "easeOut" });
    }, { margin: "0px 0px -10% 0px" });
  }
} catch (e) {
  // 애니메이션 파일을 못 불러와도 화면은 그대로 동작
}
