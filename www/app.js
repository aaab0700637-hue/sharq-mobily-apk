const STORAGE_KEY = "sharq_mobily_data_v1";
const DEFAULT_RATES = {
  YER_SAR: 0.002,
  SAR_YER: 500,
  YER_USD: 0.00053,
  USD_YER: 1880,
  SAR_USD: 0.2667,
  USD_SAR: 3.75,
};
let currentUser = null;

function loadDB() {
  const raw = localStorage.getItem(STORAGE_KEY);
  return raw ? JSON.parse(raw) : { accounts: {}, txs: [] };
}

function saveDB(db) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
}

function showMsg(text, isErr = false) {
  const el = document.getElementById("msg");
  el.textContent = text;
  el.className = "msg " + (isErr ? "err" : "ok");
  setTimeout(() => { el.className = "msg"; }, 4000);
}

function showTab(name, btn) {
  document.querySelectorAll(".screen").forEach(s => s.classList.remove("active"));
  document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
  document.getElementById("screen-" + name).classList.add("active");
  btn.classList.add("active");
  if (name === "history") renderHistory();
}

function syncRate() {
  const f = document.getElementById("fx-from").value;
  const t = document.getElementById("fx-to").value;
  const inp = document.getElementById("fx-rate");
  if (f === t) { inp.value = 1; return; }
  if (DEFAULT_RATES[f + "_" + t]) inp.value = DEFAULT_RATES[f + "_" + t];
}

function createAccount() {
  const phone = document.getElementById("acc-phone").value.trim();
  const name = document.getElementById("acc-name").value.trim();
  const pin = document.getElementById("acc-pin").value.trim();
  if (!phone || !name || pin.length < 4) {
    return showMsg("أكمل رقم الهاتف والاسم ورمز PIN (4 أرقام فأكثر).", true);
  }
  const db = loadDB();
  if (db.accounts[phone]) return showMsg("هذا الرقم مسجل مسبقاً.", true);
  db.accounts[phone] = { phone, name, pin, YER: 0, SAR: 0, USD: 0 };
  saveDB(db);
  currentUser = phone;
  updateUI();
  showMsg("تم إنشاء الحساب وتسجيل الدخول بنجاح!");
}

function loginAccount() {
  const phone = document.getElementById("acc-phone").value.trim();
  const pin = document.getElementById("acc-pin").value.trim();
  const acc = loadDB().accounts[phone];
  if (!acc || acc.pin !== pin) return showMsg("رقم الهاتف أو رمز PIN غير صحيح.", true);
  currentUser = phone;
  updateUI();
  showMsg("أهلاً بك، " + acc.name);
}

function updateUI() {
  const card = document.getElementById("balance-card");
  const headerUser = document.getElementById("header-user");
  if (!currentUser) {
    card.style.display = "none";
    headerUser.textContent = "تطبيق مالي تجريبي مستقل";
    return;
  }
  const acc = loadDB().accounts[currentUser];
  headerUser.textContent = acc.name + " (" + acc.phone + ")";
  document.getElementById("bal-yer").textContent = acc.YER.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  document.getElementById("bal-sar").textContent = acc.SAR.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  document.getElementById("bal-usd").textContent = acc.USD.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  card.style.display = "block";
}

function addTx(db, phone, cur, type, amount, note) {
  db.txs.unshift({
    phone,
    cur,
    type,
    amount,
    note,
    time: new Date().toLocaleTimeString("ar-YE", { hour: "2-digit", minute: "2-digit" }),
  });
}

function doDeposit() {
  if (!currentUser) return showMsg("سجّل الدخول أولاً من الرئيسية.", true);
  const cur = document.getElementById("dep-cur").value;
  const amt = parseFloat(document.getElementById("dep-amt").value || "0");
  const note = document.getElementById("dep-note").value.trim() || "إيداع مباشر";
  if (amt <= 0) return showMsg("أدخل مبلغاً أكبر من صفر.", true);
  const db = loadDB();
  db.accounts[currentUser][cur] += amt;
  addTx(db, currentUser, cur, "إيداع", amt, note);
  saveDB(db);
  updateUI();
  document.getElementById("dep-amt").value = "";
  showMsg(`تم إيداع ${amt} ${cur} بنجاح.`);
}

function doFx() {
  if (!currentUser) return showMsg("سجّل الدخول أولاً من الرئيسية.", true);
  const fc = document.getElementById("fx-from").value;
  const tc = document.getElementById("fx-to").value;
  const amt = parseFloat(document.getElementById("fx-amt").value || "0");
  const rate = parseFloat(document.getElementById("fx-rate").value || "0");
  if (fc === tc || amt <= 0 || rate <= 0) return showMsg("تحقق من العملات والمبلغ وسعر الصرف.", true);
  const db = loadDB();
  const acc = db.accounts[currentUser];
  if (acc[fc] < amt) return showMsg("الرصيد غير كافٍ.", true);
  const converted = amt * rate;
  acc[fc] -= amt;
  acc[tc] += converted;
  addTx(db, currentUser, fc, "صرف صادر", amt, `إلى ${tc}`);
  addTx(db, currentUser, tc, "صرف وارد", converted, `من ${fc}`);
  saveDB(db);
  updateUI();
  document.getElementById("fx-amt").value = "";
  showMsg(`تم التحويل إلى ${converted.toFixed(2)} ${tc}`);
}

function doTransfer() {
  if (!currentUser) return showMsg("سجّل الدخول أولاً من الرئيسية.", true);
  const receiver = document.getElementById("tr-receiver").value.trim();
  const cur = document.getElementById("tr-cur").value;
  const amt = parseFloat(document.getElementById("tr-amt").value || "0");
  if (!receiver || receiver === currentUser || amt <= 0) return showMsg("تحقق من رقم المستلم والمبلغ.", true);
  const db = loadDB();
  if (!db.accounts[receiver]) return showMsg("حساب المستلم غير موجود.", true);
  if (db.accounts[currentUser][cur] < amt) return showMsg("الرصيد غير كافٍ.", true);
  db.accounts[currentUser][cur] -= amt;
  db.accounts[receiver][cur] += amt;
  addTx(db, currentUser, cur, "تحويل صادر", amt, `إلى ${receiver}`);
  addTx(db, receiver, cur, "تحويل وارد", amt, `من ${currentUser}`);
  saveDB(db);
  updateUI();
  document.getElementById("tr-amt").value = "";
  showMsg(`تم تحويل ${amt} ${cur} إلى ${receiver}`);
}

function renderHistory() {
  const list = document.getElementById("tx-list");
  if (!currentUser) {
    list.innerHTML = '<li><span class="tx-note">سجّل الدخول لعرض العمليات.</span></li>';
    return;
  }
  const rows = loadDB().txs.filter(t => t.phone === currentUser).slice(0, 20);
  if (rows.length === 0) {
    list.innerHTML = '<li><span class="tx-note">لا توجد عمليات حتى الآن.</span></li>';
    return;
  }
  list.innerHTML = rows.map(t => `
    <li>
      <div><strong>${t.type}</strong> <span class="tx-note">(${t.note})</span></div>
      <div><strong>${t.amount.toFixed(2)} ${t.cur}</strong> <span class="tx-note">${t.time}</span></div>
    </li>
  `).join("");
}
