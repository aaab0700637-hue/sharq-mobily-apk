const DB_KEY = "sharq_demo_v2";
const RATES = { YER_SAR: 0.002, SAR_YER: 500, YER_USD: 0.00053, USD_YER: 1880, SAR_USD: 0.2667, USD_SAR: 3.75 };
let currentUser = null;
let showBal = false;

function loadDB() {
  const raw = localStorage.getItem(DB_KEY);
  return raw ? JSON.parse(raw) : { accounts: {}, tx: [] };
}
function saveDB(db) { localStorage.setItem(DB_KEY, JSON.stringify(db)); }

function showMsg(id, text, isErr = false) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = text;
  el.className = "msg " + (isErr ? "err" : "ok");
  setTimeout(() => { el.className = "msg"; }, 3500);
}
function toast(t) { showMsg("msg-app", t); showMsg("msg-auth", t); }

function togglePass() {
  const i = document.getElementById("login-pass");
  i.type = i.type === "password" ? "text" : "password";
}
function openRegister() {
  const c = document.getElementById("reg-card");
  c.style.display = c.style.display === "none" ? "block" : "none";
}
function forgotPass() { showMsg("msg-auth", "ميزة استعادة كلمة المرور تجريبية فقط"); }
function demoBio() { showMsg("msg-auth", "بصمة تجريبية - أدخل رقم الموبايل وكلمة المرور"); }

function createAccount() {
  const name = document.getElementById("reg-name").value.trim();
  const phone = document.getElementById("reg-phone").value.trim();
  const pass = document.getElementById("reg-pass").value.trim();
  if (!name || !phone || pass.length < 4) return showMsg("msg-auth", "أدخل الاسم والهاتف وكلمة مرور من 4 خانات فأكثر", true);
  const db = loadDB();
  if (db.accounts[phone]) return showMsg("msg-auth", "الرقم مسجل مسبقاً", true);
  db.accounts[phone] = { name, phone, pass, YER: 50000, SAR: 100, USD: 20 };
  saveDB(db);
  currentUser = phone;
  enterHome();
}

function loginAccount() {
  const phone = document.getElementById("login-phone").value.trim();
  const pass = document.getElementById("login-pass").value.trim();
  const acc = loadDB().accounts[phone];
  if (!acc || acc.pass !== pass) return showMsg("msg-auth", "بيانات الدخول غير صحيحة", true);
  currentUser = phone;
  enterHome();
}

function logout() {
  currentUser = null;
  document.getElementById("screen-home").classList.remove("active");
  document.getElementById("screen-auth").classList.add("active");
}

function enterHome() {
  document.getElementById("screen-auth").classList.remove("active");
  document.getElementById("screen-home").classList.add("active");
  updateUI();
  renderHistory();
}

function updateUI() {
  const acc = loadDB().accounts[currentUser];
  if (!acc) return;
  document.getElementById("acc-name").textContent = acc.name;
  document.getElementById("acc-bal-txt").textContent = showBal
    ? "رصيدك : " + acc.YER.toLocaleString("en-US", { minimumFractionDigits: 2 }) + " YER"
    : "رصيدك : ##.###,#";
  document.getElementById("all-balances").innerHTML =
    "ريال يمني: <b>" + acc.YER.toFixed(2) + "</b><br>" +
    "ريال سعودي: <b>" + acc.SAR.toFixed(2) + "</b><br>" +
    "دولار أمريكي: <b>" + acc.USD.toFixed(2) + "</b>";
}

function toggleBal() { showBal = !showBal; updateUI(); }

function openTool(name) {
  ["accounts", "deposit", "transfer", "fx"].forEach(p => {
    document.getElementById("panel-" + p).style.display = "none";
  });
  if (name === "history") {
    document.getElementById("tx-list").scrollIntoView({ behavior: "smooth" });
    return;
  }
  const target = document.getElementById("panel-" + name);
  if (target) { target.style.display = "block"; target.scrollIntoView({ behavior: "smooth" }); }
}

function addTx(db, phone, cur, amt, desc) {
  db.tx.unshift({
    phone, cur, amt, desc,
    time: new Date().toLocaleString("en-GB")
  });
}

function doDeposit() {
  const cur = document.getElementById("dep-cur").value;
  const amt = parseFloat(document.getElementById("dep-amt").value || "0");
  const note = document.getElementById("dep-note").value.trim() || "إيداع تجريبي";
  if (amt <= 0) return showMsg("msg-app", "أدخل مبلغاً صحيحاً", true);
  const db = loadDB();
  db.accounts[currentUser][cur] += amt;
  addTx(db, currentUser, cur, amt, note);
  saveDB(db);
  document.getElementById("dep-amt").value = "";
  updateUI(); renderHistory();
  showMsg("msg-app", "تم الإيداع بنجاح");
}

function syncRate() {
  const f = document.getElementById("fx-from").value;
  const t = document.getElementById("fx-to").value;
  if (f === t) { document.getElementById("fx-rate").value = 1; return; }
  if (RATES[f + "_" + t]) document.getElementById("fx-rate").value = RATES[f + "_" + t];
}

function doFx() {
  const f = document.getElementById("fx-from").value;
  const t = document.getElementById("fx-to").value;
  const amt = parseFloat(document.getElementById("fx-amt").value || "0");
  const rate = parseFloat(document.getElementById("fx-rate").value || "0");
  if (f === t || amt <= 0 || rate <= 0) return showMsg("msg-app", "تحقق من العملات والمبلغ", true);
  const db = loadDB();
  const acc = db.accounts[currentUser];
  if (acc[f] < amt) return showMsg("msg-app", "الرصيد غير كافٍ", true);
  const conv = amt * rate;
  acc[f] -= amt; acc[t] += conv;
  addTx(db, currentUser, f, amt, "مصارفة من " + f + " إلى " + t);
  addTx(db, currentUser, t, conv, "استلام مصارفة من " + f);
  saveDB(db);
  document.getElementById("fx-amt").value = "";
  updateUI(); renderHistory();
  showMsg("msg-app", "تمت المصارفة: " + conv.toFixed(2) + " " + t);
}

function doTransfer() {
  const rec = document.getElementById("tr-receiver").value.trim();
  const cur = document.getElementById("tr-cur").value;
  const amt = parseFloat(document.getElementById("tr-amt").value || "0");
  if (!rec || rec === currentUser || amt <= 0) return showMsg("msg-app", "تحقق من رقم المستلم والمبلغ", true);
  const db = loadDB();
  if (!db.accounts[rec]) return showMsg("msg-app", "حساب المستلم غير موجود", true);
  if (db.accounts[currentUser][cur] < amt) return showMsg("msg-app", "الرصيد غير كافٍ", true);
  db.accounts[currentUser][cur] -= amt;
  db.accounts[rec][cur] += amt;
  addTx(db, currentUser, cur, amt, "حوالة داخلية إلى " + rec);
  addTx(db, rec, cur, amt, "استلام حوالة من " + currentUser);
  saveDB(db);
  document.getElementById("tr-amt").value = "";
  updateUI(); renderHistory();
  showMsg("msg-app", "تم التحويل بنجاح");
}

function renderHistory() {
  const list = document.getElementById("tx-list");
  const rows = loadDB().tx.filter(x => x.phone === currentUser).slice(0, 20);
  if (!rows.length) {
    list.innerHTML = '<li class="tx-item"><div class="tx-desc">لا توجد عمليات بعد.</div></li>';
    return;
  }
  list.innerHTML = rows.map(r =>
    '<li class="tx-item"><div><div class="tx-desc">' + r.desc + '</div><div class="tx-date">' + r.time + '</div></div><div class="tx-amt">' + r.amt.toFixed(2) + ' ' + r.cur + '</div></li>'
  ).join("");
}
