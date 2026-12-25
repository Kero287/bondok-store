let adminToken = sessionStorage.getItem("bondok-auth-token") || "";
let adminProducts = [];
let receiptUrls = [];
let productPhotos = [""];
let productVideos = [];
let photoBusy = false;
let newBestSeller = false;
let sizeStockDraft = {};

function renderPhotoUploads() {
    const container = document.querySelector("#product-uploads");
    if (!container) return;
    container.replaceChildren();
    productPhotos.forEach((url, index) => {
        const slot = document.createElement("div");
        slot.className = "product-upload-slot";
        const label = document.createElement("label");
        label.textContent = `Upload ${index + 1}${index === 0 ? " - Main photo" : ""}`;
        if (url) {
            const preview = document.createElement("img");
            if (url === "images/product-placeholder.svg") {
                const notice = document.createElement("strong");
                notice.textContent = "Image unavailable. Upload a replacement below.";
                slot.append(notice);
            }
            preview.src = url; preview.alt = `Product photo ${index + 1}`;
            slot.append(preview);
        }
        const input = document.createElement("input");
        input.type = "file"; input.accept = "image/*";
        input.multiple = true; input.dataset.photoIndex = index;
        label.append(input); slot.append(label);
        slot.dataset.photoSlot = index;
        const link = document.createElement("input");
        link.type = "text";
        link.inputMode = "url";
        link.placeholder = "Paste image or direct image URL";
        link.setAttribute("aria-label", "Image link " + (index + 1));
        link.dataset.imageLink = index;
        const importButton = document.createElement("button");
        importButton.type = "button";
        importButton.textContent = "Import image";
        const importLink = () => uploadPhotos(index, [], link.value.trim());
        importButton.addEventListener("click", importLink);
        link.addEventListener("keydown", e => {
            if (e.key === "Enter") { e.preventDefault(); importLink(); }
        });
        slot.append(link, importButton);
        if (url || productPhotos.length > 1) {
            const remove = document.createElement("button");
            remove.type = "button"; remove.dataset.removePhoto = index;
            remove.textContent = "Remove"; slot.append(remove);
        }
        if (index > 0 && url) {
            const main = document.createElement("button");
            main.type = "button"; main.dataset.mainPhoto = index;
            main.textContent = "Make main photo"; slot.append(main);
        }
        container.append(slot);
    });
    productVideos.forEach((url, index) => {
        const slot = document.createElement("div");
        slot.className = "product-upload-slot";
        const label = document.createElement("label");
        label.textContent = `Video ${index + 1}`;
        if (url) {
            const preview = document.createElement("video");
            preview.src = url; preview.controls = true; preview.preload = "metadata";
            slot.append(preview);
        }
        const input = document.createElement("input");
        input.type = "file"; input.accept = "video/mp4,video/webm,video/quicktime";
        input.dataset.videoIndex = index;
        label.append(input); slot.append(label);
        const remove = document.createElement("button");
        remove.type = "button"; remove.dataset.removeVideo = index;
        remove.textContent = "Remove"; slot.append(remove);
        container.append(slot);
    });
    document.querySelector("[data-add-photo]").disabled = productPhotos.length >= 20;
    document.querySelector("[data-add-video]").disabled = productVideos.length >= 10;
}

// Resize locally, then send one image per request to keep hosted uploads small.
async function prepareProductPhoto(file) {
    if (file.type && !file.type.startsWith("image/")) throw new Error("Choose an image file.");
    if (file.size > 20_000_000) throw new Error("Please choose an image smaller than 20 MB.");
    const bitmap = await createImageBitmap(file).catch(() => { throw new Error("Cannot read this image. Try a screenshot or a JPG file."); });
    try {
        const canvas = document.createElement("canvas");
        const ratio = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
        canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
        canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
        canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        for (const quality of [0.85, 0.7, 0.55, 0.4]) {
            const data = canvas.toDataURL("image/webp", quality);
            if (data.length <= 950_000) return data;
        }
        throw new Error("This photo is too detailed to upload. Choose a smaller image.");
    } finally { bitmap.close(); }
}

document.querySelector("#product-uploads")?.addEventListener("change", async event => {
    const input = event.target.closest("[data-photo-index]");
    if (!input || !input.files.length || photoBusy) return;
    uploadPhotos(Number(input.dataset.photoIndex), Array.from(input.files));
});

const mediaField = document.querySelector(".product-upload-field");
function importTransfer(event, transfer) {
    const files = Array.from(transfer.files).filter(file => file.type.startsWith("image/"));
    const slot = event.target.closest("[data-photo-slot]");
    const text = transfer.getData("text/uri-list").split("\n").find(line => !line.startsWith("#")) || transfer.getData("text/plain");
    if (!files.length && (!slot || !/^(https?:|data:image)/i.test(text.trim()))) return;
    event.preventDefault();
    const empty = productPhotos.findIndex(photo => !photo || photo === "images/product-placeholder.svg");
    const index = slot ? Number(slot.dataset.photoSlot) : empty < 0 ? productPhotos.length : empty;
    uploadPhotos(index, files, text.trim());
}
document.querySelector("#product-form")?.addEventListener("paste", event => {
    if (!document.querySelector("#product-details").disabled) importTransfer(event, event.clipboardData);
});
mediaField?.addEventListener("dragover", event => event.preventDefault());
mediaField?.addEventListener("drop", event => {
    event.preventDefault();
    importTransfer(event, event.dataTransfer);
});

async function readImageLink(value) {
    if (!/^(https?:\/\/|data:image\/)/i.test(value)) throw new Error("Enter a direct image link.");
    const url = new URL(value);
    if (url.hostname === "mail.google.com") throw new Error("Private Gmail attachment. Copy the image itself and paste it here, or upload the file.");
    const response = await fetch(url, { credentials:"omit", referrerPolicy:"no-referrer", signal:AbortSignal.timeout(15000) })
        .catch(() => null);
    if (!response?.ok || !response.headers.get("content-type")?.startsWith("image/"))
        throw new Error("This site blocks importing. Copy the image itself and paste it here.");
    if (Number(response.headers.get("content-length")) > 20000000) throw new Error("Image exceeds 20 MB.");
    return response.blob();
}

async function uploadPhotos(index, files, link = "") {
    if (photoBusy) return;
    const status = document.querySelector("#upload-status");
    if (Math.max(productPhotos.length - 1, index) + (files.length || 1) > 20) {
        status.textContent = "You can add up to 20 photos per product.";
        return;
    }
    photoBusy = true;
    document.querySelector("#product-form").elements.brand.disabled = true;
    document.querySelector(".product-upload-field").disabled = true;
    document.querySelector("#product-submit").disabled = true;
    try {
        status.textContent = "Importing image...";
        if (!files.length) files = [await readImageLink(link)];
        const urls = [];
        for (const [i, file] of files.entries()) {
            status.textContent = `Uploading photo ${i + 1} of ${files.length}...`;
            const image = await prepareProductPhoto(file);
            const result = await adminApi("/api/admin/product-images", { method: "POST", body: JSON.stringify({ data: image }) });
            urls.push(result.url);
        }
        productPhotos.splice(index, 1, ...urls);
        status.textContent = "Photos uploaded. Save the product to publish your changes.";
    } catch (error) {
        status.textContent = `Upload failed: ${error.message} Your previous photos have been kept.`;
    } finally {
        photoBusy = false;
        document.querySelector("#product-form").elements.brand.disabled = false;
        document.querySelector(".product-upload-field").disabled = false;
        document.querySelector("#product-submit").disabled = false;
        renderPhotoUploads();
    }
}

document.querySelector("#product-uploads")?.addEventListener("change", async event => {
    const input = event.target.closest("[data-video-index]");
    if (!input || !input.files.length || photoBusy) return;
    const file = input.files[0];
    const status = document.querySelector("#upload-status");
    if (!["video/mp4", "video/webm", "video/quicktime"].includes(file.type) || file.size > 50_000_000) {
        status.textContent = "Choose an MP4, WebM, or MOV video under 50 MB.";
        input.value = "";
        return;
    }
    photoBusy = true;
    document.querySelector(".product-upload-field").disabled = true;
    document.querySelector("#product-submit").disabled = true;
    try {
        status.textContent = "Uploading video...";
        const reader = new FileReader();
        const data = await new Promise((resolve, reject) => {
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(new Error("The video could not be read. Please choose it again."));
            reader.readAsDataURL(file);
        });
        const result = await adminApi("/api/admin/product-images", { method: "POST", body: JSON.stringify({ data }) });
        productVideos.splice(Number(input.dataset.videoIndex), 1, result.url);
        status.textContent = "Video uploaded. Save the product to publish your changes.";
    } catch (error) {
        status.textContent = `Upload failed: ${error.message} Your previous media has been kept.`;
    } finally {
        photoBusy = false;
        document.querySelector(".product-upload-field").disabled = false;
        document.querySelector("#product-submit").disabled = false;
        renderPhotoUploads();
    }
});

renderPhotoUploads();

async function adminApi(path, options = {}) {
    const response = await fetch(path, { ...options, headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}`, ...(options.headers || {}) } });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Something went wrong.");
    return data;
}

const escapeAdmin = value => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

const price = (value) => `${Number(value).toLocaleString("en-EG")} EGP`;

function renderProducts() {
    const form = document.querySelector("#product-form");
    if (!form) return;
    const brand = form.elements.brand.value;
    const details = document.querySelector("#product-details");
    details.hidden = !brand;
    details.disabled = !brand;
    const query = document.querySelector('#catalog-search').value.trim().toLowerCase();
    const selected = document.querySelector('#catalog-brand').value;
    const stock = document.querySelector('#catalog-stock').value;
    const products = adminProducts.filter(p =>
        (!selected || (p.brand || 'Other') === selected) &&
        [p.name,p.brand,p.category].join(' ').toLowerCase().includes(query) &&
        (!stock || (stock === 'out' ? p.stock === 0 : p.stock > 0 && p.stock <= 3))
    );
    const bestSellerBrand = document.querySelector("#best-seller-brand").value;
    const bestSellers = adminProducts.filter(product => product.bestSeller && (!bestSellerBrand || (product.brand || "Other") === bestSellerBrand));
    const formStatus = document.querySelector("#product-form-status");
    formStatus.hidden = !newBestSeller || !!brand;
    formStatus.textContent = newBestSeller && !brand ? "Choose a brand above to continue adding your new Best Seller." : "";
    document.querySelector("#admin-products-title").textContent = "Products (" + products.length + " / " + adminProducts.length + ")";
    document.querySelector("#admin-best-sellers-title").textContent = bestSellerBrand ? `${bestSellerBrand} · Best Sellers (${bestSellers.length})` : `Best Sellers (${bestSellers.length})`;
    const row = (product, featured = false) => `<div class="admin-product"><img class="catalog-thumb" loading="lazy" alt="" src="${escapeAdmin(product.image || 'images/product-placeholder.svg')}"><span><strong>${escapeAdmin(product.name)}</strong><br> · ${escapeAdmin(product.brand || "Other")} · ${escapeAdmin(product.category)} · ${product.salePrice ? "<s>"+price(product.regularPrice)+"</s> " : ""}${price(product.price)} · ${Number(product.stock)} in stock</span><span class="admin-row-actions"><button type="button" data-edit-product="${product.id}">Edit</button>${featured || product.bestSeller ? `<button type="button" ${featured ? 'data-remove-best-seller' : 'data-hide-homepage'}="${product.id}" aria-pressed="true">إخفاء من الرئيسية</button>` : `<button type="button" data-add-best-seller="${product.id}" aria-pressed="false">عرض في الرئيسية</button>`}<button type="button" data-delete-product="${product.id}">Delete product</button></span></div>`;
    document.querySelector("#admin-products").innerHTML = products.map(product => row(product)).join("") || "<p>No matching products. Try another filter.</p>";
    document.querySelector("#admin-best-sellers").innerHTML = bestSellers.map(product => row(product, true)).join("") || (bestSellerBrand ? "<p>No Best Sellers for this brand yet.</p>" : "<p>No Best Sellers selected yet.</p>");
}

function resetProductForm(brand, category, bestSeller = false) {
    const form = document.querySelector("#product-form");
    newBestSeller = bestSeller;
    form.reset();
    sizeStockDraft = {};
    renderSizeStock(false);
    form.elements.id.value = "";
    form.elements.brand.value = brand;
    if (category) form.elements.category.value = category;
    form.elements.bestSeller.checked = bestSeller;
    productPhotos = [""];
    productVideos = [];
    renderPhotoUploads();
    document.querySelector("#upload-status").textContent = "";
    document.querySelector("#product-submit").textContent = bestSeller ? "Add new Best Seller" : "Add product";
    document.querySelector("#product-form-title").textContent = bestSeller ? "Add new Best Seller" : "Add product";
    const cancel = document.querySelector("[data-cancel-product]");
    cancel.hidden = !bestSeller;
    cancel.textContent = bestSeller ? "Cancel" : "Cancel edit";
}

async function loadProducts() {
    adminProducts = await adminApi("/api/products");
    renderSales();
    const brands = document.querySelector("#product-form").elements.brand;
    for (const product of adminProducts) {
        const brand = product.brand || "Other";
        if (![...brands.options].some(option => option.value === brand)) brands.add(new Option(brand, brand));
    }
    const bestSellerBrands = document.querySelector("#best-seller-brand");
    for (const option of brands.options) {
        if (option.value && ![...bestSellerBrands.options].some(item => item.value === option.value)) bestSellerBrands.add(new Option(option.textContent, option.value));
    }
    const filter = document.querySelector('#catalog-brand');
    const selected = filter.value;
    filter.replaceChildren(...Array.from(bestSellerBrands.options, o => new Option(o.text, o.value)));
    filter.value = selected;
    renderProducts();
}

async function loadOrders() {
    const orderList = document.querySelector("#admin-orders");
    if (!orderList) return;
    const orders = await adminApi("/api/admin/orders");
    receiptUrls.forEach(url => URL.revokeObjectURL(url));
    receiptUrls = [];
    orderList.innerHTML = orders.map((order) => `
        <article class="admin-order"><div class="admin-order-top"><strong>Order #${order.id}</strong><span class="order-status ${String(order.status).toLowerCase()}">${order.status}</span><button class="order-delete-button" type="button" data-delete-order="${order.id}" aria-label="Delete order #${order.id}" title="Delete order">🗑</button></div>
        <p>${escapeAdmin(order.name)} &middot; ${escapeAdmin(order.phone)}</p><p>${escapeAdmin(order.customer_email)}</p><p>${escapeAdmin(order.address)}${order.governorate ? `, ${escapeAdmin(order.governorate)}` : ""}</p><p>Subtotal: ${price(order.subtotal)} &middot; Shipping: ${price(order.shipping_fee)}</p><p class="admin-order-items">${order.items.map((item) => `${escapeAdmin(item.name)}${item.size ? ` (Size: ${escapeAdmin(item.size)})` : ""} ${item.color ? ` (Color: ${escapeAdmin(item.color)})` : ""} x${item.quantity}`).join(", ")}</p>
        <p><strong>Payment:</strong> ${order.payment} · ${order.payment_status}</p><p><strong>Upfront payment:</strong> ${price(order.deposit_amount)} · <strong>Remaining:</strong> ${price(order.remaining_amount)}</p>
        <div class="admin-order-bottom"><strong>${price(order.total)}</strong><span>${order.delivery_date ? `${order.delivery_date} ${order.delivery_time}` : "Delivery not scheduled"}</span></div>
        ${order.has_screenshot ? `<button type="button" class="receipt-link" data-view-receipt="${order.id}">View payment screenshot</button>` : "<p>No screenshot was provided for this legacy order.</p>"}
        ${String(order.payment_status).startsWith("Pending") ? `<div class="verification-controls"><label>Delivery date<input type="date" data-order-date="${order.id}"></label><label>Delivery time<input type="time" data-order-time="${order.id}"></label></div><div class="admin-order-actions"><button class="admin-refresh" type="button" data-decision="approve" data-order-id="${order.id}">Approve payment</button><button class="admin-refresh" type="button" data-decision="reject" data-order-id="${order.id}">Reject payment</button></div>` : ""}
        ${order.status === "Confirmed" ? `<div class="admin-order-actions"><button class="admin-refresh" type="button" data-notify-order="${order.id}">Notify on WhatsApp</button><button class="admin-refresh" type="button" data-deliver-order="${order.id}">Mark delivered</button></div>` : ""}
        </article>`).join("") || "<p>No orders yet.</p>";
}

document.addEventListener("click", async (event) => {
    if (event.target.closest("[data-add-photo]")) {
        if (!photoBusy && productPhotos.length < 20) { productPhotos.push(""); renderPhotoUploads(); }
        return;
    }
    if (event.target.closest("[data-add-video]")) {
        if (!photoBusy && productVideos.length < 10) { productVideos.push(""); renderPhotoUploads(); }
        return;
    }
    const removePhoto = event.target.closest("[data-remove-photo]");
    const mainPhoto = event.target.closest("[data-main-photo]");
    if (removePhoto || mainPhoto) {
        if (photoBusy) return;
        if (removePhoto) productPhotos.splice(Number(removePhoto.dataset.removePhoto), 1);
        else productPhotos.unshift(...productPhotos.splice(Number(mainPhoto.dataset.mainPhoto), 1));
        if (!productPhotos.length) productPhotos.push("");
        renderPhotoUploads(); return;
    }
    const receipt = event.target.closest("[data-view-receipt]");
    if (receipt) {
        receipt.disabled = true;
        try {
            const response = await fetch(`/api/admin/orders/${receipt.dataset.viewReceipt}/screenshot`, { headers: { Authorization: `Bearer ${adminToken}` } });
            if (!response.ok) throw new Error("Unable to load the payment screenshot.");
            const url = URL.createObjectURL(await response.blob());
            receiptUrls.push(url);
            const link = document.createElement("a");
            link.href = url; link.target = "_blank"; link.rel = "noopener noreferrer";
            const image = document.createElement("img");
            image.src = url; image.className = "payment-screenshot"; image.alt = "Payment screenshot";
            link.append(image);
            receipt.replaceWith(link);
        } catch (error) { receipt.disabled = false; alert(error.message); }
        return;
    }
    if (event.target.closest("[data-logout]")) {
        adminApi("/api/auth/logout", { method: "POST" }).catch(() => {}).finally(() => { sessionStorage.removeItem("bondok-auth-token"); localStorage.removeItem("bondok-auth-token"); window.location.href = "index.html"; });
        return;
    }
    if (event.target.closest("[data-refresh-orders]")) return loadOrders().catch((error) => alert(error.message));
    const decision = event.target.closest("[data-decision]");
    if (decision) {
        const id = decision.dataset.orderId;
        const deliveryDate = document.querySelector(`[data-order-date="${id}"]`)?.value || "";
        const deliveryTime = document.querySelector(`[data-order-time="${id}"]`)?.value || "";
        return adminApi(`/api/admin/orders/${id}/payment-decision`, { method: "POST", body: JSON.stringify({ decision: decision.dataset.decision, deliveryDate, deliveryTime }) }).then(loadOrders).catch((error) => alert(error.message));
    }
    const notify = event.target.closest("[data-notify-order]");
    if (notify) return adminApi(`/api/admin/orders/${notify.dataset.notifyOrder}/whatsapp-notification`, { method: "POST" }).then((result) => window.open(result.url, "_blank", "noopener")).catch((error) => alert(`The order remains confirmed. WhatsApp could not be opened: ${error.message}`));
    const deliver = event.target.closest("[data-deliver-order]");
    if (deliver) return adminApi(`/api/admin/orders/${deliver.dataset.deliverOrder}/fulfillment`, { method: "POST" }).then(loadOrders).catch((error) => alert(error.message));
    const deleteOrder = event.target.closest("[data-delete-order]");
    if (deleteOrder && confirm("Delete this order permanently?")) return adminApi(`/api/admin/orders/${deleteOrder.dataset.deleteOrder}`, { method: "DELETE" }).then(loadOrders).catch((error) => alert(error.message));
    const edit = event.target.closest("[data-edit-product]");
    if (edit) {
        if (photoBusy) return;
        const product = adminProducts.find((item) => item.id === Number(edit.dataset.editProduct));
        if (!product) return;
        const form = document.querySelector("#product-form");
        document.querySelector("#editor").open = true;
        newBestSeller = false;
        Object.entries(product).forEach(([key, value]) => {
            const field = form.elements[key];
            if (!field) return;
            if (field.tagName === "SELECT" && value && ![...field.options].some(option => option.value === value)) field.add(new Option(value, value));
            field.value = value;
        });
        form.elements.price.value = product.regularPrice ?? product.price;
        form.elements.brand.value = product.brand || "Other";
        form.elements.bestSeller.checked = product.bestSeller === true;
        form.elements.sizes.value = product.sizes.join(", ");
        form.elements.trackSizeStock.checked = !!product.sizeStock;
        sizeStockDraft = { ...(product.sizeStock || {}) };
        renderSizeStock(false);
        form.elements.colors.value = (product.colors || []).join(", ");
        productPhotos = [...(product.images?.length ? product.images : [product.image])];
        productVideos = [...(product.videos || [])];
        renderPhotoUploads();
        document.querySelector("#upload-status").textContent = "";
        document.querySelector("#product-submit").textContent = "Save changes";
        document.querySelector("#product-form-title").textContent = "Edit product";
        document.querySelector("[data-cancel-product]").hidden = false;
        document.querySelector("[data-cancel-product]").textContent = "Cancel edit";
        renderProducts();
        form.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    if (event.target.closest("[data-cancel-product]")) {
        if (photoBusy) return;
        resetProductForm("");
        document.querySelector("#editor").open = false;
        renderProducts();
        return;
    }
    if (event.target.closest("[data-new-best-seller]")) {
        const form = document.querySelector("#product-form");
        if (photoBusy) return;
        document.querySelector("#editor").open = true;
        resetProductForm(form.elements.brand.value || document.querySelector("#best-seller-brand").value, undefined, true);
        renderProducts();
        form.scrollIntoView({ behavior: "smooth", block: "start" });
        (form.elements.brand.value ? form.elements.name : form.elements.brand).focus({ preventScroll: true });
        return;
    }
    const featureAction = event.target.closest("[data-add-best-seller], [data-remove-best-seller], [data-hide-homepage]");
    if (featureAction) {
        if (photoBusy) return;
        const bestSeller = featureAction.hasAttribute("data-add-best-seller");
        const product = adminProducts.find(item => item.id === Number(featureAction.dataset.addBestSeller || featureAction.dataset.removeBestSeller || featureAction.dataset.hideHomepage));
        if (!product) return;
        featureAction.disabled = true;
        featureAction.setAttribute("aria-busy", "true");
        try {
            await adminApi(`/api/products/${product.id}`, { method: "PUT", body: JSON.stringify({ ...product, price: product.regularPrice ?? product.price, bestSeller }) });
            if (bestSeller) document.querySelector("#best-seller-brand").value = "";
            const form = document.querySelector("#product-form");
            if (Number(form.elements.id.value) === product.id) form.elements.bestSeller.checked = bestSeller;
            await loadProducts();
            const status = document.querySelector("#homepage-feature-status");
            if (status) status.textContent = bestSeller ? "Product is now shown in Best Sellers on the homepage." : "Product hidden from the homepage. It remains available in the store.";
        } catch (error) { alert(error.message); }
        finally { featureAction.disabled = false; featureAction.removeAttribute("aria-busy"); }
        return;
    }
    const removeVideo = event.target.closest("[data-remove-video]");
    if (removeVideo && !photoBusy) {
        productVideos.splice(Number(removeVideo.dataset.removeVideo), 1);
        renderPhotoUploads();
        return;
    }
    const remove = event.target.closest("[data-delete-product]");
    if (remove && !photoBusy && confirm("Delete this product from the store and Best Sellers?")) {
        remove.disabled = true;
        try {
            await adminApi(`/api/products/${remove.dataset.deleteProduct}`, { method: "DELETE" });
            const form = document.querySelector("#product-form");
            if (form.elements.id.value === remove.dataset.deleteProduct) resetProductForm(form.elements.brand.value);
            await loadProducts();
        } catch (error) { alert(error.message); }
        finally { remove.disabled = false; }
    }
});

document.querySelector("#product-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (photoBusy) return;
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    if (!data.brand) return;
    const path = data.id ? `/api/products/${data.id}` : "/api/products";
    data.bestSeller = form.elements.bestSeller.checked;
    data.sizeStock = form.elements.trackSizeStock.checked ? Object.fromEntries([...document.querySelectorAll("[data-size-quantity]")].map(input => [input.dataset.sizeQuantity, Number(input.value)])) : null;
    const selectedCategory = data.category;
    const selectedBrand = data.brand;
    const images = productPhotos.filter(Boolean), videos = productVideos.filter(Boolean);
    const status = document.querySelector("#upload-status");
    if (images.includes("images/product-placeholder.svg")) { status.textContent = "Replace the unavailable photo before saving."; return; }
    if (!images.length || !productPhotos[0]) { status.textContent = "Please upload the main photo (Upload 1)."; return; }
    photoBusy = true;
    const fields = [...form.querySelectorAll("input, select, textarea, button")];
    fields.forEach(field => field.disabled = true);
    try {
        await adminApi(path, { method: data.id ? "PUT" : "POST", body: JSON.stringify({ ...data, colors: data.colors.split(",").map(color => color.trim()).filter(Boolean), sizes: data.sizes.split(",").map(size => size.trim()).filter(Boolean), images, videos, image: images[0], price: Number(data.price), stock: Number(data.stock) }) });
        resetProductForm(selectedBrand, selectedCategory);
        document.querySelector("#editor").open = false;
        document.querySelector("#homepage-feature-status").textContent = "Product saved.";
        if (data.bestSeller) document.querySelector("#best-seller-brand").value = "";
        status.textContent = "Product saved.";
        await loadProducts();
    } catch (error) { status.textContent = error.message; }
    finally { photoBusy = false; fields.forEach(field => field.disabled = false); }
});

document.querySelector("#product-form")?.elements.brand.addEventListener("change", event => {
    if (!productPhotos.length) resetProductForm(event.target.value, undefined, newBestSeller);
    renderProducts();
});

document.querySelector("#best-seller-brand")?.addEventListener("change", renderProducts);

(async () => {
    try {
        const me = await adminApi("/api/auth/me");
        if (me.user.role !== "admin") throw new Error("Admin access is required.");
        document.querySelector("#admin-name").textContent = `Welcome, ${me.user.name}`;
        await Promise.all([document.querySelector("#product-form") ? loadProducts() : Promise.resolve(), document.querySelector("#admin-orders") ? loadOrders() : Promise.resolve()]);
    } catch {
        sessionStorage.removeItem("bondok-auth-token");
        window.location.href = "login.html";
    }
})();

function renderSizeStock(preserve = true) {
 const form = document.querySelector('#product-form'); if (!form) return;
 const container = document.querySelector('#size-stock-fields');
 if (preserve) container.querySelectorAll('[data-size-quantity]').forEach(input => sizeStockDraft[input.dataset.sizeQuantity] = input.value);
 container.replaceChildren(); container.hidden = !form.elements.trackSizeStock.checked;
 form.elements.stock.readOnly = form.elements.trackSizeStock.checked;
 if (container.hidden) return;
 const sizes = [...new Set(form.elements.sizes.value.split(',').map(s => s.trim()).filter(Boolean))];
 sizes.forEach(size => { const label = document.createElement('label'); label.textContent = size; const input = document.createElement('input'); input.type = 'number'; input.min = '0'; input.max = '1000000'; input.step = '1'; input.required = true; input.dataset.sizeQuantity = size; input.value = sizeStockDraft[size] ?? 0; label.append(input); container.append(label); });
 updateSizeTotal();
}
function updateSizeTotal() {
 const form = document.querySelector('#product-form');
 if(form?.elements.trackSizeStock.checked) form.elements.stock.value = [...document.querySelectorAll('[data-size-quantity]')].reduce((sum, input) => sum + Number(input.value || 0), 0);
}
document.querySelector('[name=trackSizeStock]')?.addEventListener('change', renderSizeStock);
document.querySelector('#product-form [name=sizes]')?.addEventListener('input', renderSizeStock);
document.querySelector('#size-stock-fields')?.addEventListener('input', updateSizeTotal);

for (const id of ['catalog-brand','catalog-stock','catalog-search']) {
    document.getElementById(id)?.addEventListener('input', renderProducts);
}
document.querySelector('#new-product')?.addEventListener('click', () => {
    if (photoBusy) return;
    const form = document.querySelector('#product-form');
    if (form.elements.id.value && !confirm('Discard edits and add a new product?')) return;
    resetProductForm(document.querySelector('#catalog-brand').value);
    document.querySelector('#editor').open = true;
    renderProducts();
    form.elements.brand.focus();
});
document.addEventListener('error', e => {
    if (e.target.matches?.('.catalog-thumb,.product-upload-slot img') && !e.target.src.endsWith('product-placeholder.svg')) e.target.src='images/product-placeholder.svg';
},true);

const saleSelect = document.querySelector('#sale-product');
const saleInput = document.querySelector('#sale-price');
function selectSale() {
    const p = adminProducts.find(item => item.id === Number(saleSelect.value));
    document.querySelector('#regular-price').textContent = p ? price(p.regularPrice ?? p.price) : '-';
    saleInput.value = p?.salePrice ?? '';
    saleInput.max = p ? (p.regularPrice ?? p.price)-1 : '';
}
function renderSales() {
    const selected = saleSelect.value;
    saleSelect.replaceChildren(new Option('Choose product',''), ...adminProducts.map(p => new Option(p.name+' #'+p.id,p.id)));
    saleSelect.value = selected;
    selectSale();
    const active = adminProducts.filter(p=>p.salePrice != null);
    document.querySelector('#sale-count').textContent = '('+active.length+')';
    document.querySelector('#sale-list').innerHTML = active.map(p =>
        '<div class="sale-row"><strong>'+escapeAdmin(p.name)+'</strong><span><s>'+price(p.regularPrice)+'</s> '+price(p.price)+'</span><button data-sale-edit="'+p.id+'">Edit sale</button><button data-sale-end="'+p.id+'">End sale</button></div>'
    ).join('') || 'No active sales.';
}
async function saveSale(id,salePrice) {
    const status = document.querySelector('#sale-status');
    status.textContent = 'Saving...';
    try {
        await adminApi('/api/admin/sales/'+id,{method:'PUT',body:JSON.stringify({salePrice})});
        await loadProducts();
        status.textContent = salePrice === null ? 'Sale ended. Regular price restored.' : 'Sale saved.';
    } catch (error) { status.textContent = error.message; }
}
saleSelect?.addEventListener('change',selectSale);
document.querySelector('#sale-form')?.addEventListener('submit',e=>{
    e.preventDefault();
    saveSale(saleSelect.value, Number(saleInput.value));
});
document.querySelector('#sale-list')?.addEventListener('click',e=>{
    const {saleEdit,saleEnd} = e.target.dataset;
    if(saleEdit){saleSelect.value=saleEdit;selectSale();saleInput.focus();}
    if(saleEnd)saveSale(saleEnd,null);
});
function showSales(){
    if(saleSelect && location.hash==='#sales') document.querySelector('#sales').open=true;
}
window.addEventListener('hashchange',showSales);
showSales();
