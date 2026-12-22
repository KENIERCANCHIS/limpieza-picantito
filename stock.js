(() => {
  "use strict";
  const config = window.PICANTITO_STOCK_CONFIG || {};
  const root = document.createElement("div");
  root.className = "stock";
  const key = "picantito2-stock-session";
  const number = new Intl.NumberFormat("es-PE");
  const displayDay = day => day.split("-").reverse().join("/");
  const displayTime = time => new Intl.DateTimeFormat("es-PE", {
    dateStyle: "short", timeStyle: "short", timeZone: "America/Lima",
  }).format(new Date(time));
  const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
  const states = {
    cantidad: "Cantidad", disponible: "Disponible", agotado: "Agotado", sin_confirmar: "Sin confirmar",
  };
  const empty = () => ({ categoria: "", producto: "", estado: "sin_confirmar", cantidad: "", unidad: "", nota: "" });
  let session;
  let rememberSession = false;
  try {
    const tabSession = sessionStorage.getItem(key);
    const savedSession = tabSession ? null : localStorage.getItem(key);
    session = JSON.parse(tabSession || savedSession);
    rememberSession = Boolean(savedSession);
  } catch { session = null; }
  let photoUrl;
  let loading = false;
  let publicLoading = false;
  const panelMode = new URLSearchParams(location.search).get("stock");

  function setSession(next) {
    session = next;
    try {
      sessionStorage.removeItem(key);
      localStorage.removeItem(key);
      if (next) (rememberSession ? localStorage : sessionStorage).setItem(key, JSON.stringify(next));
    } catch { /* Session still works while this page is open. */ }
  }

  async function signIn(grant, values) {
    const res = await fetch(config.url + "/auth/v1/token?grant_type=" + grant, {
      method: "POST", headers: { apikey: config.publishableKey, "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });
    if (!res.ok) {
      if (grant === "refresh_token") setSession(null);
      throw new Error(grant === "password" ? "No se pudo iniciar sesión. Revisa tu correo y contraseña." : "Tu sesión venció.");
    }
    const data = await res.json();
    setSession({ access_token: data.access_token, refresh_token: data.refresh_token, expires_at: data.expires_at });
  }

  async function api(op, { day, review, draft, body, type } = {}) {
    if (session?.expires_at <= Date.now() / 1000 + 30) {
      await signIn("refresh_token", { refresh_token: session.refresh_token });
    }
    const query = new URLSearchParams({ op });
    if (day) query.set("day", day);
    if (review) query.set("review", "1");
    if (draft) query.set("draft", draft);
    const headers = { apikey: config.publishableKey, Authorization: "Bearer " + session?.access_token };
    if (type) headers["Content-Type"] = type;
    const res = await fetch(config.url + "/functions/v1/stock?" + query, {
      method: body ? "POST" : "GET", headers, body, cache: "no-store",
    });
    if (!res.ok) {
      if (res.status === 401) setSession(null);
      const error = await res.json().catch(() => ({}));
      throw new Error(error.error || "No se pudo consultar el stock. Intenta de nuevo.");
    }
    return op === "photo" ? res.blob() : res.json();
  }

  function status(message) {
    const target = root.querySelector("[data-stock-status]");
    if (target) target.textContent = message;
  }

  function layout(content, message = "") {
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    photoUrl = null;
    root.innerHTML = '<div class="page-h"><h2>Productos · Picantito 2</h2></div>' +
      '<p data-stock-status role="status" aria-live="polite">' + esc(message) + "</p>" + content;
  }

  async function protect(action, submit) {
    if (loading) return;
    loading = true;
    if (submit) submit.disabled = true;
    try { await action(); }
    catch (error) {
      if (!session) login(error.message);
      else status(error.message || "No se pudo completar la operación.");
    } finally {
      loading = false;
      if (submit) submit.disabled = false;
    }
  }

  function login(message = "") {
    layout('<form class="stock-panel" data-stock-login><h3>Acceso del equipo</h3>' +
      '<label>Correo <input name="email" type="email" autocomplete="username" required></label>' +
      '<label>Contraseña <input name="password" type="password" autocomplete="current-password" required></label>' +
      '<label class="stock-remember"><input name="remember" type="checkbox"> Mantener sesión en este equipo</label>' +
      '<button class="btn" type="submit">Entrar</button></form>', message);
    root.querySelector("form").onsubmit = event => {
      event.preventDefault();
      const form = event.currentTarget;
      protect(async () => {
        status("Iniciando sesión…");
        const fields = new FormData(form);
        rememberSession = fields.has("remember");
        await signIn("password", { email: fields.get("email"), password: fields.get("password") });
        form.reset();
        await open();
      }, event.submitter);
    };
  }

  function available(items) {
    if (!items) return '<p class="stock-panel">Stock pendiente de publicación.</p>';
    const groups = new Map();
    for (const item of items) {
      if (!groups.has(item.categoria)) groups.set(item.categoria, []);
      groups.get(item.categoria).push(item);
    }
    return Array.from(groups, ([category, rows]) => '<section class="stock-panel"><h3>' + esc(category) +
      '</h3><dl>' + rows.map(item => {
        const stock = item.estado === "cantidad"
          ? number.format(item.cantidad) + (item.unidad ? " " + item.unidad : "")
          : states[item.estado] || states.sin_confirmar;
        return '<div><dt>' + esc(item.producto) + '</dt><dd>' + esc(stock) + '</dd></div>';
      }).join("") + '</dl></section>').join("");
  }

  const toolbar = '<div class="stock-actions"><button type="button" class="btn ghost" data-stock-refresh>Actualizar</button>' +
    '<button type="button" class="btn ghost" data-stock-logout>Salir</button></div>';

  function uploadForm() {
    return '<form class="stock-panel" data-stock-upload><h3>Cargar foto de cocina</h3>' +
      '<p>Adjunta la misma foto que enviaste al grupo de WhatsApp.</p>' +
      '<label>Foto del inventario <input name="photo" type="file" accept="image/*" required></label>' +
      '<button type="submit" class="btn">Subir foto del kardex</button></form>';
  }

  async function jpeg(file) {
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const ratio = Math.min(1, 2100 / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * ratio));
      canvas.height = Math.max(1, Math.round(image.height * ratio));
      const context = canvas.getContext("2d");
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.9));
      if (!blob || blob.size > 5_000_000) throw new Error("Foto demasiado grande");
      return blob;
    } catch {
      throw new Error("No se pudo abrir la foto. Prueba con una imagen JPEG o PNG de la galería.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function itemEditor(item) {
    const input = (label, name, type = "text", attrs = "") => '<label>' + label +
      ' <input name="' + name + '" type="' + type + '" value="' + esc(item[name]) + '" ' + attrs + '></label>';
    const options = Object.entries(states).map(([value, label]) => '<option value="' + value + '"' +
      (item.estado === value ? " selected" : "") + '>' + label + '</option>').join("");
    return '<fieldset class="stock-row">' + input("Producto", "producto", "text", 'maxlength="90" required') +
      input("Categoría", "categoria", "text", 'maxlength="65" required') +
      '<label>Estado <select name="estado">' + options + '</select></label>' +
      '<div class="stock-quantity">' + input("Cantidad", "cantidad", "number", 'min="0" max="99999" step="any"') +
      input("Unidad", "unidad", "text", 'maxlength="30"') + '</div>' +
      (item.nota ? '<p class="stock-warning">Revisar: ' + esc(item.nota) + '</p>' : "") +
      '<button class="btn ghost" type="button" data-stock-remove>Quitar producto</button></fieldset>';
  }

  function wireEditor(row) {
    const estado = row.querySelector('[name="estado"]');
    const cantidad = row.querySelector('[name="cantidad"]');
    estado.onchange = () => {
      const applies = estado.value === "cantidad";
      row.querySelector(".stock-quantity").hidden = !applies;
      cantidad.required = applies;
      cantidad.disabled = !applies;
    };
    estado.onchange();
    row.querySelector("[data-stock-remove]").onclick = () => row.remove();
  }

  function reviewForm(data) {
    if (!data.draft_id) return '<p class="stock-panel">No hay fotos pendientes para esta fecha.</p>';
    const heading = data.draft_auto_published ? "Revisar stock publicado" : "Revisar borrador";
    return '<form class="stock-panel" data-stock-publish><h3>' + heading + '</h3>' +
      '<p>Compara cada producto con la foto antes de publicar.</p>' +
      (data.draft_warning ? '<p class="stock-warning">' + esc(data.draft_warning) + '</p>' : "") +
      '<details><summary>Ver foto de cocina</summary><img alt="Inventario enviado por cocina" data-stock-photo hidden></details>' +
      '<div data-stock-rows>' + (data.draft_items?.length ? data.draft_items : [empty()]).map(itemEditor).join("") + '</div>' +
      '<div class="stock-actions"><button class="btn ghost" type="button" data-stock-add>Añadir producto</button>' +
      '<button class="btn" type="submit">Publicar stock</button></div></form>';
  }

  async function open(day, message = "") {
    const identity = await api("read");
    const manager = identity.role === "encargado";
    const canUpload = manager || identity.role === "cocina";
    const uploadOnly = panelMode === "cocina" && canUpload;
    const review = manager && !uploadOnly;
    const selected = canUpload ? (day || (uploadOnly || !manager ? identity.tomorrow : identity.today)) : identity.today;
    const data = selected === identity.today && !review ? identity : await api("read", { day: selected, review });
    const settings = canUpload ? '<label class="stock-date">Fecha del servicio <select data-stock-day>' +
      [data.today, data.tomorrow].map(value => '<option value="' + value + '"' +
        (value === selected ? " selected" : "") + '>' + displayDay(value) + '</option>').join("") +
      '</select></label>' : "";
    const published = '<h3>Stock confirmado · ' + displayDay(data.day) + '</h3>' +
      (data.published_at ? '<p>Actualizado: ' + esc(displayTime(data.published_at)) + '</p>' : "") +
      available(data.published_items);
    layout(toolbar + settings + (canUpload ? uploadForm() : "") +
      (review ? reviewForm(data) : "") + (uploadOnly ? "" : published), message);
    root.querySelector("[data-stock-logout]").onclick = () => { setSession(null); login(); };
    root.querySelector("[data-stock-refresh]").onclick = () => protect(() => open(canUpload ? selected : undefined));
    const dayPicker = root.querySelector("[data-stock-day]");
    if (dayPicker) dayPicker.onchange = () => protect(() => open(dayPicker.value));
    const upload = root.querySelector("[data-stock-upload]");
    if (upload) upload.onsubmit = event => {
      event.preventDefault();
      protect(async () => {
        status("Leyendo la foto. Esto puede tardar unos segundos…");
        const photo = await jpeg(upload.elements.photo.files[0]);
        const result = await api("upload", { day: selected, body: photo, type: "image/jpeg" });
        await open(selected, result.published
          ? "Stock publicado para el " + displayDay(selected) + "."
          : "Foto recibida. El encargado debe revisar el borrador antes de publicarlo.");
      }, event.submitter);
    };

    const publish = root.querySelector("[data-stock-publish]");
    if (!publish) return;
    const rows = publish.querySelector("[data-stock-rows]");
    rows.querySelectorAll("fieldset").forEach(wireEditor);
    publish.querySelector("[data-stock-add]").onclick = () => {
      if (rows.children.length >= 100) return status("El máximo es de 100 productos.");
      rows.insertAdjacentHTML("beforeend", itemEditor(empty()));
      wireEditor(rows.lastElementChild);
      rows.lastElementChild.querySelector("input").focus();
    };
    const details = publish.querySelector("details");
    details.ontoggle = () => {
      if (details.open && !photoUrl) protect(async () => {
        const img = details.querySelector("img");
        const photo = await api("photo", { day: selected, draft: data.draft_id });
        if (!img.isConnected) return;
        photoUrl = URL.createObjectURL(photo);
        img.src = photoUrl;
        img.hidden = false;
      });
    };
    publish.onsubmit = event => {
      event.preventDefault();
      protect(async () => {
        status("Publicando el stock…");
        const items = Array.from(rows.children, row => {
          const fields = Object.fromEntries(Array.from(row.querySelectorAll("input, select"), field => [field.name, field.value]));
          return { ...fields, cantidad: fields.estado === "cantidad" ? Number(fields.cantidad) : null };
        });
        await api("publish", { day: selected, type: "application/json", body: JSON.stringify({ draft: data.draft_id, items }) });
        await open(selected, "Stock publicado para el " + displayDay(selected) + ".");
      }, event.submitter);
    };
  }

  async function showPublicStock() {
    if (publicLoading) return;
    publicLoading = true;
    const controls = '<div class="stock-actions"><button type="button" class="btn ghost" data-public-refresh>Actualizar</button>' +
      '<a class="btn ghost" href="?stock=encargado#productos">Administrar stock</a></div>';
    try {
      layout(controls, "Consultando el stock de hoy…");
      const res = await fetch(config.url + "/rest/v1/rpc/stock_public_today", {
        headers: { apikey: config.publishableKey }, cache: "no-store",
      });
      if (!res.ok) throw new Error("No se pudo consultar el stock. Intenta de nuevo.");
      const data = await res.json();
      const lastUpdated = data.published_at ? '<p>Actualizado: ' + esc(displayTime(data.published_at)) + '</p>' : "";
      layout('<h3>Stock del ' + esc(displayDay(data.day)) + '</h3>' + lastUpdated +
        controls + available(data.published_items));
    } catch {
      layout(controls, "No se pudo consultar el stock. Intenta de nuevo.");
    } finally {
      publicLoading = false;
      root.querySelector("[data-public-refresh]").onclick = showPublicStock;
    }
  }

  window.mountPicantitoStock = container => {
    if (root.parentElement !== container) container.replaceChildren(root);
    if (!config.url || !config.publishableKey) {
      layout('<p class="stock-panel">El stock de Picantito 2 se habilitará cuando esté conectado el servicio.</p>');
    } else if (panelMode !== "cocina" && panelMode !== "encargado") {
      showPublicStock();
    } else if (!session) {
      login();
    } else if (!root.firstChild || !root.querySelector("[data-stock-publish]")) {
      protect(() => open());
    }
  };
})();
