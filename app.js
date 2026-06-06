// ===== グローバル状態 =====
let methods = loadMethods();
let categories = loadCategories();
let imageStore = JSON.parse(localStorage.getItem("imageStore") || "{}");
let currentOcr = null;
let editingId = null;

let cropper = null;
let croppedDataUrl = null;

// ===== 初期化 =====
window.addEventListener("DOMContentLoaded", () => {
  renderButtons();
  renderHistory();
});

// ===== 支払い方法・カテゴリのロード／セーブ =====
function loadMethods() {
  const s = localStorage.getItem("kakeibo_methods");
  if (s) return JSON.parse(s);
  return ["現金","VISA","Master","JCB","PayPay","楽天Pay","交通系IC"];
}
function saveMethods() {
  localStorage.setItem("kakeibo_methods", JSON.stringify(methods));
}
function loadCategories() {
  const s = localStorage.getItem("kakeibo_categories");
  if (s) return JSON.parse(s);
  return ["食費","日用品","交通","医療","娯楽","固定費","その他"];
}
function saveCategories() {
  localStorage.setItem("kakeibo_categories", JSON.stringify(categories));
}

// ===== 入力画面ボタン描画 =====
let selectedMethod = "";
let selectedCategory = "";

function renderButtons() {
  const m = document.getElementById("methodButtons");
  const c = document.getElementById("categoryButtons");
  m.innerHTML = "";
  c.innerHTML = "";

  methods.forEach(x => {
    const btn = document.createElement("button");
    btn.textContent = x;
    btn.onclick = () => {
      selectedMethod = x;
      document.querySelectorAll("#methodButtons button").forEach(b => b.classList.remove("btn-selected"));
      btn.classList.add("btn-selected");
    };
    m.appendChild(btn);
  });

  categories.forEach(x => {
    const btn = document.createElement("button");
    btn.textContent = x;
    btn.onclick = () => {
      selectedCategory = x;
      document.querySelectorAll("#categoryButtons button").forEach(b => b.classList.remove("btn-selected"));
      btn.classList.add("btn-selected");
    };
    c.appendChild(btn);
  });
}

// ===== 撮影・トリミング（Cropper.js） =====
function loadImage(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    const img = document.getElementById("cropImage");
    img.src = ev.target.result;
    if (cropper) cropper.destroy();
    cropper = new Cropper(img, {
      viewMode: 1,
      dragMode: 'move',
      autoCropArea: 0.9,
      movable: true,
      zoomable: true,
      rotatable: true,
      scalable: true
    });
  };
  reader.readAsDataURL(file);
}

function confirmCrop() {
  if (!cropper) {
    alert("画像を選択してください");
    return;
  }
  const canvas = cropper.getCroppedCanvas({
    width: 1000,
    imageSmoothingQuality: 'high'
  });
  croppedDataUrl = canvas.toDataURL("image/jpeg", 0.9);
  alert("トリミング完了 → OCRできます");
}

function rotateLeft() {
  if (cropper) cropper.rotate(-90);
}
function rotateRight() {
  if (cropper) cropper.rotate(90);
}
function zoomIn() {
  if (cropper) cropper.zoom(0.1);
}
function zoomOut() {
  if (cropper) cropper.zoom(-0.1);
}

// ===== Google Vision APIキー =====
function saveApiKey() {
  const key = document.getElementById("visionKey").value.trim();
  if (key) localStorage.setItem("vision_api_key", key);
  document.getElementById("visionKey").value = "";
  alert("APIキーを保存しました");
}
function getApiKey() {
  return localStorage.getItem("vision_api_key") || "";
}

// ===== OCR呼び出し =====
async function callVisionOCR() {
  if (!croppedDataUrl) {
    alert("先にトリミングしてください");
    return;
  }
  const apiKey = getApiKey();
  if (!apiKey) {
    alert("APIキーが未設定です");
    return;
  }

  const base64 = croppedDataUrl.split(",")[1];
  const body = {
    requests: [{
      image: { content: base64 },
      features: [{ type: "TEXT_DETECTION" }]
    }]
  };

  const res = await fetch(
    `https://vision.googleapis.com/v1/images:annotate?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }
  );
  const json = await res.json();
  const text = json.responses?.[0]?.fullTextAnnotation?.text || "";

  const match = text.match(/(\d{3,6})円?/);
  const total = match ? Number(match[1]) : "";
  const store = text.split("\n")[0];

  if (total) document.getElementById("amount").value = total;
  if (store) document.getElementById("memo").value = store;

  currentOcr = {
    ocrText: text,
    total,
    store,
    imagePath: makeImagePath(),
    base64: croppedDataUrl
  };

  alert("OCR完了：金額・店名を反映しました");
}

function makeImagePath() {
  const d = new Date();
  const ymd = d.toISOString().slice(0,10).replace(/-/g,"");
  const h = String(d.getHours()).padStart(2,"0");
  const m = String(d.getMinutes()).padStart(2,"0");
  const s = String(d.getSeconds()).padStart(2,"0");
  return `img/${ymd}_${h}${m}${s}.jpg`;
}

// ===== 保存処理 =====
function saveData() {
  const amount = Number(document.getElementById("amount").value);
  const memo = document.getElementById("memo").value;

  if (!amount || !selectedMethod || !selectedCategory) {
    alert("金額・支払い方法・カテゴリを入力してください");
    return;
  }

  const data = {
    id: crypto.randomUUID(),
    date: new Date().toISOString().slice(0,10),
    amount,
    method: selectedMethod,
    category: selectedCategory,
    memo,
    imagePath: currentOcr?.imagePath || "",
    ocrText: currentOcr?.ocrText || ""
  };

  const list = JSON.parse(localStorage.getItem("kakeibo") || "[]");
  list.push(data);
  localStorage.setItem("kakeibo", JSON.stringify(list));

  if (currentOcr?.imagePath) {
    imageStore[currentOcr.imagePath] = currentOcr.base64;
    localStorage.setItem("imageStore", JSON.stringify(imageStore));
  }

  // リセット
  document.getElementById("amount").value = "";
  document.getElementById("memo").value = "";
  selectedMethod = "";
  selectedCategory = "";
  currentOcr = null;
  document.querySelectorAll("#methodButtons button,#categoryButtons button")
    .forEach(b => b.classList.remove("btn-selected"));

  renderHistory();
  alert("保存しました");
}

// ===== 履歴表示・編集 =====
function renderHistory() {
  const list = JSON.parse(localStorage.getItem("kakeibo") || "[]");
  const h = document.getElementById("history");
  h.innerHTML = "";
  list.slice().reverse().forEach(x => {
    const div = document.createElement("div");
    div.className = "history-item";
    div.innerHTML = `
      <div>${x.date}｜${x.amount}円｜${x.method}｜${x.category}</div>
      <div><span class="tag">${x.memo}</span></div>
    `;
    div.onclick = () => openEditDialog(x.id);
    h.appendChild(div);
  });
}

function openEditDialog(id) {
  const list = JSON.parse(localStorage.getItem("kakeibo") || "[]");
  const item = list.find(x => x.id === id);
  if (!item) return;

  editingId = id;
  document.getElementById("editAmount").value = item.amount;
  document.getElementById("editMemo").value = item.memo;
  document.getElementById("editImagePath").value = item.imagePath;
  document.getElementById("editOcrText").value = item.ocrText;

  renderEditButtons(item.method, item.category);
  document.getElementById("editModal").style.display = "block";
}

function renderEditButtons(method, category) {
  const m = document.getElementById("editMethodButtons");
  const c = document.getElementById("editCategoryButtons");
  m.innerHTML = "";
  c.innerHTML = "";

  methods.forEach(x => {
    const btn = document.createElement("button");
    btn.textContent = x;
    if (x === method) btn.classList.add("btn-selected");
    btn.onclick = () => {
      document.querySelectorAll("#editMethodButtons button").forEach(b => b.classList.remove("btn-selected"));
      btn.classList.add("btn-selected");
    };
    m.appendChild(btn);
  });

  categories.forEach(x => {
    const btn = document.createElement("button");
    btn.textContent = x;
    if (x === category) btn.classList.add("btn-selected");
    btn.onclick = () => {
      document.querySelectorAll("#editCategoryButtons button").forEach(b => b.classList.remove("btn-selected"));
      btn.classList.add("btn-selected");
    };
    c.appendChild(btn);
  });
}

function saveEdit() {
  const list = JSON.parse(localStorage.getItem("kakeibo") || "[]");
  const idx = list.findIndex(x => x.id === editingId);
  if (idx < 0) return;

  const methodBtn = [...document.querySelectorAll("#editMethodButtons button")]
    .find(b => b.classList.contains("btn-selected"));
  const categoryBtn = [...document.querySelectorAll("#editCategoryButtons button")]
    .find(b => b.classList.contains("btn-selected"));

  list[idx] = {
    ...list[idx],
    amount: Number(document.getElementById("editAmount").value),
    memo: document.getElementById("editMemo").value,
    method: methodBtn ? methodBtn.textContent : list[idx].method,
    category: categoryBtn ? categoryBtn.textContent : list[idx].category,
    imagePath: document.getElementById("editImagePath").value,
    ocrText: document.getElementById("editOcrText").value
  };

  localStorage.setItem("kakeibo", JSON.stringify(list));
  closeEdit();
  renderHistory();
}

function closeEdit() {
  document.getElementById("editModal").style.display = "none";
}

// ===== 設定画面（支払い方法・カテゴリ編集） =====
function openSettings() {
  renderSettings();
  document.getElementById("settingsModal").style.display = "block";
}

function renderSettings() {
  const m = document.getElementById("methodList");
  const c = document.getElementById("categoryList");
  m.innerHTML = "";
  c.innerHTML = "";

  methods.forEach((x,i) => {
    const div = document.createElement("div");
    div.textContent = x + " ";
    const del = document.createElement("button");
    del.textContent = "削除";
    del.className = "small-btn";
    del.onclick = () => {
      methods.splice(i,1);
      saveMethods();
      renderSettings();
      renderButtons();
    };
    div.appendChild(del);
    m.appendChild(div);
  });

  categories.forEach((x,i) => {
    const div = document.createElement("div");
    div.textContent = x + " ";
    const del = document.createElement("button");
    del.textContent = "削除";
    del.className = "small-btn";
    del.onclick = () => {
      categories.splice(i,1);
      saveCategories();
      renderSettings();
      renderButtons();
    };
    div.appendChild(del);
    c.appendChild(div);
  });
}

function addMethod() {
  const v = document.getElementById("newMethod").value.trim();
  if (!v) return;
  methods.push(v);
  document.getElementById("newMethod").value = "";
  saveMethods();
  renderSettings();
  renderButtons();
}

function addCategory() {
  const v = document.getElementById("newCategory").value.trim();
  if (!v) return;
  categories.push(v);
  document.getElementById("newCategory").value = "";
  saveCategories();
  renderSettings();
  renderButtons();
}

function closeSettings() {
  document.getElementById("settingsModal").style.display = "none";
}

// ===== ZIP出力（CSV＋画像） =====
async function exportZip() {
  const list = JSON.parse(localStorage.getItem("kakeibo") || "[]");
  const imageStore = JSON.parse(localStorage.getItem("imageStore") || "{}");

  const zip = new JSZip();
  const imgFolder = zip.folder("img");

  const header = ["日付","金額","支払い方法","カテゴリ","メモ","画像パス","画像リンク","OCRテキスト"];
  const rows = [header];

  for (const x of list) {
    const link = x.imagePath
      ? `=HYPERLINK("${x.imagePath}","レシート")`
      : "";

    rows.push([
      x.date,
      x.amount,
      x.method,
      x.category,
      x.memo,
      x.imagePath,
      link,
      (x.ocrText || "").replace(/\r?\n/g," ")
    ]);

    if (x.imagePath && imageStore[x.imagePath]) {
      const base64 = imageStore[x.imagePath].split(",")[1];
      const filename = x.imagePath.replace("img/","");
      imgFolder.file(filename, base64, { base64:true });
    }
  }

  const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g,'""')}"`).join(",")).join("\r\n");
  zip.file("kakeibo.csv", csv);

  const blob = await zip.generateAsync({ type:"blob" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "kakeibo.zip";
  a.click();
}
