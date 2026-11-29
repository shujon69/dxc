/* ============================================================
   খরচের খাতা — app logic
   ============================================================ */

const STORAGE_KEY = 'khoroch-khata-transactions-v1';
const THEME_KEY = 'khoroch-khata-theme';

const CATEGORIES = {
  expense: [
    { id: 'food',      name: 'খাবার',      emoji: '🍚' },
    { id: 'transport',  name: 'যাতায়াত',   emoji: '🚌' },
    { id: 'rent',       name: 'বাসাভাড়া',  emoji: '🏠' },
    { id: 'shopping',   name: 'কেনাকাটা',  emoji: '🛍️' },
    { id: 'bills',      name: 'বিল',        emoji: '📱' },
    { id: 'health',     name: 'স্বাস্থ্য',   emoji: '💊' },
    { id: 'education',  name: 'শিক্ষা',     emoji: '📚' },
    { id: 'entertain',  name: 'বিনোদন',    emoji: '🎬' },
    { id: 'other_exp',  name: 'অন্যান্য',   emoji: '🧾' },
  ],
  income: [
    { id: 'salary',    name: 'বেতন',    emoji: '💼' },
    { id: 'bonus',     name: 'বোনাস',    emoji: '🎁' },
    { id: 'business',  name: 'ব্যবসা',   emoji: '📈' },
    { id: 'gift',      name: 'উপহার',   emoji: '🎀' },
    { id: 'other_inc', name: 'অন্যান্য', emoji: '💰' },
  ]
};

const BN_DIGITS = ['০','১','২','৩','৪','৫','৬','৭','৮','৯'];

function toBanglaNumber(input){
  return String(input).replace(/[0-9]/g, d => BN_DIGITS[d]);
}

function formatAmount(n){
  const rounded = Math.round(Math.abs(n) * 100) / 100;
  const isInt = Number.isInteger(rounded);
  const str = isInt ? rounded.toString() : rounded.toFixed(2);
  const parts = str.split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  // Bengali lakh/crore-style grouping fallback kept simple with standard grouping.
  return toBanglaNumber(parts.join('.'));
}

function formatDateLabel(dateStr){
  const d = new Date(dateStr + 'T00:00:00');
  const today = new Date(); today.setHours(0,0,0,0);
  const yest = new Date(today); yest.setDate(yest.getDate()-1);
  const dOnly = new Date(d); dOnly.setHours(0,0,0,0);
  if (dOnly.getTime() === today.getTime()) return 'আজ';
  if (dOnly.getTime() === yest.getTime()) return 'গতকাল';
  const months = ['জানু','ফেব্রু','মার্চ','এপ্রিল','মে','জুন','জুলাই','আগস্ট','সেপ্টে','অক্টো','নভে','ডিসে'];
  return `${toBanglaNumber(d.getDate())} ${months[d.getMonth()]}, ${toBanglaNumber(d.getFullYear())}`;
}

function dateToISO(date){
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function todayISO(){ return dateToISO(new Date()); }

/* ---------------- Storage ---------------- */
function loadTx(){
  try{
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  }catch(e){ return []; }
}
function saveTx(list){
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    return true;
  } catch (error) {
    console.error('Could not save transactions:', error);
    showToast('ডেটা সংরক্ষণ করা যায়নি — স্টোরেজ খালি করুন বা ব্যাকআপ নিন');
    return false;
  }
}

let transactions = loadTx();
let currentPeriod = 'today';
let currentStatPeriod = 'week';
let customFrom = null, customTo = null;
let selectedType = 'income';
let selectedCategory = CATEGORIES.income[0].id;

/* ---------------- Theme ---------------- */
function applyTheme(theme){
  document.documentElement.setAttribute('data-theme', theme);
  document.body.setAttribute('data-theme', theme);
  const icon = document.getElementById('themeIcon');
  if (theme === 'dark'){
    icon.innerHTML = '<circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4"/>';
  } else {
    icon.innerHTML = '<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8Z"/>';
  }
}
function initTheme(){
  let saved = null;
  try { saved = localStorage.getItem(THEME_KEY); } catch (e) { /* storage may be disabled */ }
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  applyTheme(saved || (prefersDark ? 'dark' : 'light'));
}
document.getElementById('themeToggle').addEventListener('click', () => {
  const cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  const next = cur === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* theme still applies for this session */ }
  renderStats();
});

/* ---------------- Filtering ---------------- */
function getRangeForPeriod(period){
  const now = new Date(); now.setHours(0,0,0,0);
  let from, to;
  if (period === 'today'){
    from = new Date(now); to = new Date(now);
  } else if (period === 'week'){
    from = new Date(now); from.setDate(from.getDate() - 6); to = new Date(now);
  } else if (period === 'month'){
    from = new Date(now.getFullYear(), now.getMonth(), 1); to = new Date(now);
  } else if (period === 'all'){
    from = null; to = null;
  } else if (period === 'custom'){
    from = customFrom ? new Date(customFrom + 'T00:00:00') : null;
    to = customTo ? new Date(customTo + 'T00:00:00') : null;
  }
  return { from, to };
}

function filterTx(period){
  const { from, to } = getRangeForPeriod(period);
  if (!from && !to) return [...transactions];
  return transactions.filter(t => {
    const d = new Date(t.date + 'T00:00:00');
    if (from && d < from) return false;
    if (to && d > to) return false;
    return true;
  });
}

/* ---------------- Rendering: Home ---------------- */
function getCurrentBalance(){
  const totalIncome = transactions.filter(t=>t.type==='income').reduce((s,t)=>s+t.amount,0);
  const totalExpense = transactions.filter(t=>t.type==='expense').reduce((s,t)=>s+t.amount,0);
  return totalIncome - totalExpense;
}

function renderSummary(){
  const totalIncome = transactions.filter(t=>t.type==='income').reduce((s,t)=>s+t.amount,0);
  const totalExpense = transactions.filter(t=>t.type==='expense').reduce((s,t)=>s+t.amount,0);
  const balance = totalIncome - totalExpense;
  document.getElementById('balanceValue').textContent = formatAmount(balance);
  document.getElementById('totalIncome').textContent = '৳' + formatAmount(totalIncome);
  document.getElementById('totalExpense').textContent = '৳' + formatAmount(totalExpense);
}

function categoryMeta(type, catId){
  const list = CATEGORIES[type] || [];
  return list.find(c => c.id === catId) || { name: catId, emoji: type === 'income' ? '💰' : '🧾' };
}

function renderTxList(){
  const list = filterTx(currentPeriod).sort((a,b) => (b.date+b.time).localeCompare(a.date+a.time));
  const container = document.getElementById('txList');
  const empty = document.getElementById('emptyState');
  const countEl = document.getElementById('txCount');
  countEl.textContent = toBanglaNumber(list.length) + 'টি';

  if (list.length === 0){
    container.innerHTML = '';
    empty.classList.remove('hidden');
    return;
  }
  empty.classList.add('hidden');

  container.innerHTML = list.map(t => {
    const meta = categoryMeta(t.type, t.category);
    const sign = t.type === 'income' ? '+' : '−';
    return `
      <div class="tx-item ${t.type}" data-id="${t.id}">
        <div class="tx-icon">${meta.emoji}</div>
        <div class="tx-info">
          <div class="tx-cat">${meta.name}${t.note ? ' · ' + escapeHtml(t.note) : ''}</div>
          <div class="tx-date">${formatDateLabel(t.date)}</div>
        </div>
        <div class="tx-amount">${sign}৳${formatAmount(t.amount)}</div>
        <button class="tx-del" data-id="${t.id}" aria-label="মুছে ফেলুন">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2m3 0-1 14a2 2 0 01-2 2H7a2 2 0 01-2-2L4 6h16z"/></svg>
        </button>
      </div>`;
  }).join('');

  container.querySelectorAll('.tx-del').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.getAttribute('data-id');
      transactions = transactions.filter(t => t.id !== id);
      saveTx(transactions);
      renderAll();
      showToast('লেনদেন মুছে ফেলা হয়েছে');
    });
  });
}

function escapeHtml(str){
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

/* ---------------- Rendering: Stats ---------------- */
const CHART_COLORS = ['#146B4D','#C9962C','#C0392B','#2E86AB','#8E44AD','#D68910','#16A085','#7F8C8D','#E67E22'];

function renderStats(){
  const list = filterTx(currentStatPeriod).filter(t => t.type === 'expense');
  const byCat = {};
  list.forEach(t => { byCat[t.category] = (byCat[t.category]||0) + t.amount; });
  const entries = Object.entries(byCat).sort((a,b)=>b[1]-a[1]);

  const canvas = document.getElementById('catChart');
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0,0,canvas.width,canvas.height);
  const legend = document.getElementById('catLegend');
  const emptyEl = document.getElementById('statsEmpty');
  const wrap = document.getElementById('catChartWrap');

  if (entries.length === 0){
    wrap.classList.add('hidden');
    legend.innerHTML = '';
    emptyEl.classList.remove('hidden');
  } else {
    wrap.classList.remove('hidden');
    emptyEl.classList.add('hidden');
    drawDonut(ctx, canvas.width, canvas.height, entries);
    const total = entries.reduce((s,[,v])=>s+v,0);
    legend.innerHTML = entries.map(([cat, val], i) => {
      const meta = categoryMeta('expense', cat);
      const pct = total ? Math.round(val/total*100) : 0;
      return `<div class="legend-row">
        <span class="legend-dot" style="background:${CHART_COLORS[i % CHART_COLORS.length]}"></span>
        <span class="legend-name">${meta.emoji} ${meta.name}</span>
        <span class="legend-val">৳${formatAmount(val)} (${toBanglaNumber(pct)}%)</span>
      </div>`;
    }).join('');
  }

  drawTrend();
}

function drawDonut(ctx, w, h, entries){
  const total = entries.reduce((s,[,v])=>s+v,0);
  const cx = w/2, cy = h/2, rOuter = Math.min(w,h)/2 - 10, rInner = rOuter * 0.6;
  let start = -Math.PI/2;
  entries.forEach(([cat, val], i) => {
    const angle = (val/total) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx,cy);
    ctx.arc(cx, cy, rOuter, start, start+angle);
    ctx.closePath();
    ctx.fillStyle = CHART_COLORS[i % CHART_COLORS.length];
    ctx.fill();
    start += angle;
  });
  // punch inner hole
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  ctx.beginPath();
  ctx.arc(cx, cy, rInner, 0, Math.PI*2);
  ctx.fillStyle = isDark ? '#1A2620' : '#FFFFFF';
  ctx.fill();

  ctx.fillStyle = isDark ? '#EFEAE0' : '#1F2A24';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 13px "Hind Siliguri", sans-serif';
  ctx.fillText('মোট খরচ', cx, cy - 10);
  ctx.font = '700 15px "Baloo Da 2", sans-serif';
  ctx.fillText('৳' + formatAmount(total), cx, cy + 10);
}

function drawTrend(){
  const canvas = document.getElementById('trendChart');
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  ctx.clearRect(0,0,w,h);

  const days = 7;
  const now = new Date(); now.setHours(0,0,0,0);
  const buckets = [];
  for (let i = days-1; i >= 0; i--){
    const d = new Date(now); d.setDate(d.getDate() - i);
    const iso = dateToISO(d);
    const sum = transactions.filter(t => t.type==='expense' && t.date === iso).reduce((s,t)=>s+t.amount,0);
    buckets.push({ date: d, sum });
  }
  const maxVal = Math.max(...buckets.map(b=>b.sum), 1);
  const padding = 24;
  const chartW = w - padding*2;
  const chartH = h - padding*1.6;
  const barW = chartW / days * 0.55;
  const gap = chartW / days;

  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  ctx.strokeStyle = isDark ? '#2B3A33' : '#E5E1D3';
  ctx.beginPath();
  ctx.moveTo(padding, h - padding*0.9);
  ctx.lineTo(w - padding*0.4, h - padding*0.9);
  ctx.stroke();

  const dayLabels = ['রবি','সোম','মঙ্গল','বুধ','বৃহঃ','শুক্র','শনি'];

  buckets.forEach((b, i) => {
    const barH = maxVal ? (b.sum / maxVal) * chartH : 0;
    const x = padding + i*gap + (gap-barW)/2;
    const y = h - padding*0.9 - barH;
    const grad = ctx.createLinearGradient(0, y, 0, h-padding*0.9);
    grad.addColorStop(0, '#146B4D');
    grad.addColorStop(1, '#2FA57D');
    ctx.fillStyle = b.sum > 0 ? grad : (isDark ? '#243530' : '#EFEBDD');
    roundRectFill(ctx, x, y, barW, Math.max(barH,3), 4);

    ctx.fillStyle = isDark ? '#6E8078' : '#9BA79D';
    ctx.font = '500 9.5px "Hind Siliguri", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(dayLabels[b.date.getDay()], x + barW/2, h - padding*0.9 + 14);
  });
}

function roundRectFill(ctx, x, y, w, h, r){
  ctx.beginPath();
  ctx.moveTo(x+r, y);
  ctx.arcTo(x+w, y, x+w, y+h, r);
  ctx.arcTo(x+w, y+h, x, y+h, r);
  ctx.arcTo(x, y+h, x, y, r);
  ctx.arcTo(x, y, x+w, y, r);
  ctx.closePath();
  ctx.fill();
}

function renderAll(){
  renderSummary();
  renderTxList();
  renderStats();
}

/* ---------------- Navigation ---------------- */
document.querySelectorAll('.nav-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.nav-btn').forEach(b=>b.classList.remove('active'));
    btn.classList.add('active');
    const page = btn.getAttribute('data-page');
    document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
    document.getElementById('page-' + page).classList.add('active');
    if (page === 'stats') renderStats();
  });
});

document.querySelectorAll('.period-tab').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.period-tab').forEach(b=>b.classList.remove('active'));
    btn.classList.add('active');
    currentPeriod = btn.getAttribute('data-period');
    const customBox = document.getElementById('customRange');
    if (currentPeriod === 'custom'){
      customBox.classList.remove('hidden');
    } else {
      customBox.classList.add('hidden');
      renderTxList();
    }
  });
});

document.getElementById('applyCustom').addEventListener('click', () => {
  const fromValue = document.getElementById('dateFrom').value;
  const toValue = document.getElementById('dateTo').value;
  if (fromValue && toValue && fromValue > toValue) {
    showToast('শুরুর তারিখ শেষ তারিখের আগে দিন');
    return;
  }
  customFrom = fromValue || null;
  customTo = toValue || null;
  renderTxList();
});

document.querySelectorAll('.stat-period-tab').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.stat-period-tab').forEach(b=>b.classList.remove('active'));
    btn.classList.add('active');
    currentStatPeriod = btn.getAttribute('data-period');
    renderStats();
  });
});

/* ---------------- Add-transaction sheet ---------------- */
const overlay = document.getElementById('sheetOverlay');
const amountInput = document.getElementById('amountInput');
const noteInput = document.getElementById('noteInput');
const dateInput = document.getElementById('dateInput');

function renderCategoryGrid(){
  const grid = document.getElementById('categoryGrid');
  const list = CATEGORIES[selectedType];
  if (!list.find(c => c.id === selectedCategory)) selectedCategory = list[0].id;
  grid.innerHTML = list.map(c => `
    <div class="cat-chip ${c.id === selectedCategory ? 'active' : ''}" data-cat="${c.id}">
      <span class="emoji">${c.emoji}</span>
      <span>${c.name}</span>
    </div>`).join('');
  grid.querySelectorAll('.cat-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      selectedCategory = chip.getAttribute('data-cat');
      renderCategoryGrid();
    });
  });
}

const balanceHint = document.getElementById('balanceHint');
const saveTxBtn = document.getElementById('saveTxBtn');

function updateBalanceHint(){
  const balance = getCurrentBalance();
  const amount = parseFloat(amountInput.value) || 0;

  if (selectedType !== 'expense'){
    balanceHint.classList.add('hidden');
    saveTxBtn.disabled = false;
    saveTxBtn.textContent = 'সংরক্ষণ করুন';
    return;
  }

  balanceHint.classList.remove('hidden');

  if (amount > balance){
    balanceHint.className = 'balance-hint warn';
    balanceHint.textContent = balance <= 0
      ? `⚠️ আপনার ব্যালেন্স ৳${formatAmount(balance)} — খরচ যোগ করার আগে ইনকাম যোগ করুন`
      : `⚠️ শুধু ৳${formatAmount(balance)} আছে — এত খরচ করা যাবে না`;
    saveTxBtn.disabled = true;
    saveTxBtn.textContent = 'ব্যালেন্স অপর্যাপ্ত';
  } else {
    balanceHint.className = 'balance-hint ok';
    balanceHint.textContent = `উপলব্ধ ব্যালেন্স: ৳${formatAmount(balance)}`;
    saveTxBtn.disabled = false;
    saveTxBtn.textContent = 'সংরক্ষণ করুন';
  }
}

amountInput.addEventListener('input', updateBalanceHint);

function openSheet(){
  amountInput.value = '';
  noteInput.value = '';
  dateInput.value = todayISO();
  // Open the add sheet with Expense selected by default.
  selectedType = 'expense';
  selectedCategory = CATEGORIES.expense[0].id;
  document.getElementById('typeExpenseBtn').classList.add('active');
  document.getElementById('typeIncomeBtn').classList.remove('active');
  renderCategoryGrid();
  updateBalanceHint();
  overlay.classList.remove('hidden');
  setTimeout(()=>amountInput.focus(), 150);
}
function closeSheet(){ overlay.classList.add('hidden'); }

document.getElementById('addBtn').addEventListener('click', openSheet);
document.getElementById('cancelSheetBtn').addEventListener('click', closeSheet);
overlay.addEventListener('click', (e) => { if (e.target === overlay) closeSheet(); });

document.getElementById('typeIncomeBtn').addEventListener('click', () => {
  selectedType = 'income';
  document.getElementById('typeIncomeBtn').classList.add('active');
  document.getElementById('typeExpenseBtn').classList.remove('active');
  selectedCategory = CATEGORIES.income[0].id;
  renderCategoryGrid();
  updateBalanceHint();
});
document.getElementById('typeExpenseBtn').addEventListener('click', () => {
  selectedType = 'expense';
  document.getElementById('typeExpenseBtn').classList.add('active');
  document.getElementById('typeIncomeBtn').classList.remove('active');
  selectedCategory = CATEGORIES.expense[0].id;
  renderCategoryGrid();
  updateBalanceHint();
});

document.getElementById('saveTxBtn').addEventListener('click', () => {
  const amount = parseFloat(amountInput.value);
  if (!Number.isFinite(amount) || amount <= 0){
    amountInput.focus();
    showToast('সঠিক পরিমাণ লিখুন');
    return;
  }
  if (!dateInput.value || !/^\d{4}-\d{2}-\d{2}$/.test(dateInput.value)) {
    dateInput.focus();
    showToast('সঠিক তারিখ নির্বাচন করুন');
    return;
  }

  if (selectedType === 'expense'){
    const balance = getCurrentBalance();
    if (amount > balance){
      updateBalanceHint();
      showToast(balance <= 0 ? 'আগে ইনকাম যোগ করুন' : 'ব্যালেন্সের বেশি খরচ করা যাবে না');
      return;
    }
  }

  const tx = {
    id: 'tx_' + Date.now() + '_' + Math.random().toString(36).slice(2,7),
    type: selectedType,
    category: selectedCategory,
    amount: amount,
    note: noteInput.value.trim().slice(0,80),
    date: dateInput.value || todayISO(),
    time: new Date().toTimeString().slice(0,8),
  };
  transactions.push(tx);
  if (!saveTx(transactions)) {
    transactions.pop();
    return;
  }
  closeSheet();
  renderAll();
  showToast('সংরক্ষণ করা হয়েছে ✓');
});

/* ---------------- Data backup ---------------- */
const exportDataBtn = document.getElementById('exportDataBtn');
const importDataBtn = document.getElementById('importDataBtn');
const importDataInput = document.getElementById('importDataInput');

if (exportDataBtn) exportDataBtn.addEventListener('click', () => {
  const payload = { app: 'khoroch-khata', version: 1, exportedAt: new Date().toISOString(), transactions };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `khoroch-khata-backup-${todayISO()}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  showToast('ব্যাকআপ ডাউনলোড শুরু হয়েছে');
});

if (importDataBtn && importDataInput) {
  importDataBtn.addEventListener('click', () => importDataInput.click());
  importDataInput.addEventListener('change', async () => {
    const file = importDataInput.files && importDataInput.files[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const incoming = Array.isArray(parsed) ? parsed : parsed && parsed.transactions;
      if (!Array.isArray(incoming)) throw new Error('Invalid backup format');
      const valid = incoming.every(t => {
        if (!t || typeof t.id !== 'string' || !/^[\w-]{1,100}$/.test(t.id)) return false;
        if (t.type !== 'income' && t.type !== 'expense') return false;
        const allowedCategories = CATEGORIES[t.type].map(category => category.id);
        if (!allowedCategories.includes(t.category)) return false;
        if (!Number.isFinite(Number(t.amount)) || Number(t.amount) <= 0) return false;
        if (typeof t.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(t.date)) return false;
        const [year, month, day] = t.date.split('-').map(Number);
        const parsedDate = new Date(year, month - 1, day);
        if (parsedDate.getFullYear() !== year || parsedDate.getMonth() !== month - 1 || parsedDate.getDate() !== day) return false;
        return typeof t.time === 'string' && /^\d{2}:\d{2}:\d{2}$/.test(t.time);
      });
      if (!valid) throw new Error('Invalid transaction data');
      if (!confirm(`ব্যাকআপে ${incoming.length}টি লেনদেন আছে। বর্তমান সব হিসাবের বদলে এগুলো ইমপোর্ট করবেন?`)) return;
      const normalized = incoming.map(t => ({
        id: t.id, type: t.type, category: t.category, amount: Number(t.amount),
        note: typeof t.note === 'string' ? t.note.slice(0, 80) : '', date: t.date, time: t.time
      }));
      const previous = transactions;
      transactions = normalized;
      if (!saveTx(transactions)) { transactions = previous; return; }
      renderAll();
      showToast('ব্যাকআপ সফলভাবে ইমপোর্ট হয়েছে');
    } catch (error) {
      console.error('Backup import failed:', error);
      showToast('ব্যাকআপ ফাইলটি সঠিক নয়');
    } finally {
      importDataInput.value = '';
    }
  });
}

/* ---------------- Toast ---------------- */
let toastTimer = null;
function showToast(msg){
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2200);
}

/* ---------------- Init ---------------- */
initTheme();
renderAll();

/* ---------------- PWA: service worker ---------------- */
if ('serviceWorker' in navigator){
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => reg.update()).catch(() => {});
  });
}
