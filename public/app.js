const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const state = {
  config: null,
  categories: [],
  products: [],
  totalProducts: 0,
  page: 1,
  limit: 12,
  totalPages: 1,
  activeCategory: '',
  quickFilter: '',
  sort: '',
  search: '',
  cart: readCart(),
  cartValidation: null,
  wishlist: readWishlist(),
  couponCode: '',
  token: localStorage.getItem('dky_token') || '',
  user: null,
  adminSection: 'dashboard',
  editingProduct: null,
  checkoutAfterLogin: false,
  checkoutIdempotencyKey: ''
};

function readWishlist() {
  try {
    const raw = JSON.parse(localStorage.getItem('dky_wishlist') || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function saveWishlist() {
  localStorage.setItem('dky_wishlist', JSON.stringify(state.wishlist));
  updateWishlistBadge();
}

function updateWishlistBadge() {
  const el = $('#wishlistBadge');
  if (!el) return;
  const n = state.wishlist.length;
  el.textContent = n;
  el.classList.toggle('hidden', n === 0);
}

async function toggleWishlist(productId) {
  const exists = state.wishlist.includes(productId);
  if (exists) {
    state.wishlist = state.wishlist.filter(id => id !== productId);
  } else {
    state.wishlist.unshift(productId);
  }
  saveWishlist();
  if (state.user) {
    try {
      await api(`/api/account/wishlist/${encodeURIComponent(productId)}`, {
        method: exists ? 'DELETE' : 'POST'
      });
    } catch {}
  }
  showToast(exists ? 'Removed from wishlist.' : 'Saved to wishlist.');
  $$(`[data-wish="${productId}"]`).forEach(btn => btn.classList.toggle('active', !exists));
}

async function syncServerCart() {
  if (!state.user) return;
  try {
    await api('/api/account/cart', {
      method: 'PUT',
      body: JSON.stringify({
        items: state.cart.map(i => ({ productId: i.productId, variantId: i.variantId, quantity: i.quantity }))
      })
    });
  } catch {}
}

async function hydrateUserAccountData() {
  if (!state.user) return;
  try {
    const [wl, sc] = await Promise.all([
      api('/api/account/wishlist').catch(() => null),
      api('/api/account/cart').catch(() => null)
    ]);
    if (Array.isArray(wl)) {
      const merged = [...new Set([...wl.map(x => x.id), ...state.wishlist])];
      state.wishlist = merged;
      saveWishlist();
    }
    if (sc && Array.isArray(sc.items) && sc.items.length && !state.cart.length) {
      state.cart = sc.items.map(i => ({ ...i, name: i.name || 'Item', price: i.price || 0 }));
      saveCart();
      validateAndRenderCart();
    } else if (state.cart.length) {
      syncServerCart();
    }
  } catch {}
}

const currency = value =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(value || 0));

const esc = value =>
  String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function getCookie(name) {
  const match = document.cookie.split(';').map(s => s.trim()).find(s => s.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : '';
}

function readCart() {
  try {
    const raw = JSON.parse(localStorage.getItem('dky_cart') || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function saveCart() {
  localStorage.setItem('dky_cart', JSON.stringify(state.cart));
  updateCartCount();
  syncServerCart();
}

function updateCartCount() {
  const count = state.cart.reduce((n, item) => n + Number(item.quantity || 0), 0);
  $('#cartCount').textContent = count;
  const bar = $('#stickyCartBar');
  if (bar) {
    bar.classList.toggle('hidden', count === 0 || location.hash === '#admin' || location.hash === '#/admin');
    const txt = $('#stickyCartText');
    if (txt) txt.textContent = `${count} item(s) in cart`;
  }
}

function showToast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => el.classList.remove('show'), 3200);
}

const API_BASE_URL = String(
  window.__DAKSHAYINI_CONFIG__?.apiBaseUrl ||
  document.querySelector('meta[name="dakshayini-api-url"]')?.content ||
  ''
).trim().replace(/\/+$/, '');

function resolveApiUrl(url) {
  const s = String(url || '');
  if (!API_BASE_URL) return s;
  if (s.startsWith('/api/') || s.startsWith('/uploads/')) return `${API_BASE_URL}${s}`;
  return s;
}

async function api(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  const csrf = getCookie('dky_csrf');
  if (csrf) headers['X-CSRF-Token'] = csrf;

  const response = await fetch(resolveApiUrl(url), { credentials: 'same-origin', ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}

function categoryById(id) {
  return state.categories.find(c => c.id === id) || { name: 'Dakshayini selection', icon: '🥜' };
}

function productBg(categoryId) {
  return ({
    'nuts-dry-fruits': '#f0e1c8',
    dates: '#ead5bf',
    exclusives: '#eee3c8',
    berries: '#f1d9d9',
    'seeds-more': '#e0e8d8',
    'gift-boxes': '#eadbe0'
  })[categoryId] || '#efe6d7';
}

function renderAccountMenu() {
  const menu = $('#accountMenu');
  if (!menu) return;
  const isStaff = state.user && ['owner', 'admin', 'staff'].includes(state.user.role);
  if (state.user) {
    menu.innerHTML = `
      <div class="account-menu-head">
        <strong>${esc(state.user.name || 'Customer')}</strong>
        <small>${esc(state.user.email || '')}</small>
      </div>
      <button type="button" class="account-menu-item" role="menuitem" data-acct-action="account">My Account <span>→</span></button>
      <button type="button" class="account-menu-item" role="menuitem" data-acct-action="orders">My Orders <span>→</span></button>
      <a class="account-menu-item" role="menuitem" href="#/wishlist" data-acct-link>My Wishlist <span>♡</span></a>
      ${isStaff ? '<a class="account-menu-item" role="menuitem" href="#admin" data-acct-link>Admin Dashboard <span>↗</span></a>' : ''}
      <hr class="account-menu-divider">
      <button type="button" class="account-menu-item danger" role="menuitem" data-acct-action="logout">Logout <span>↗</span></button>
    `;
  } else {
    menu.innerHTML = `
      <div class="account-menu-head">
        <strong>Customer Account</strong>
        <small>Sign in for orders &amp; saved addresses</small>
      </div>
      <button type="button" class="account-menu-item" role="menuitem" data-acct-action="login">Login <span>→</span></button>
      <button type="button" class="account-menu-item" role="menuitem" data-acct-action="register">Register <span>→</span></button>
      <hr class="account-menu-divider">
      <button type="button" class="account-menu-item" role="menuitem" data-acct-action="account">My Account <span>→</span></button>
      <button type="button" class="account-menu-item" role="menuitem" data-acct-action="orders">My Orders <span>→</span></button>
      <a class="account-menu-item" role="menuitem" href="#/wishlist" data-acct-link>My Wishlist <span>♡</span></a>
    `;
  }
}

function closeAccountMenu() {
  const menu = $('#accountMenu');
  const btn = $('#accountBtn');
  if (menu) menu.classList.add('hidden');
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

function toggleAccountMenu() {
  const menu = $('#accountMenu');
  const btn = $('#accountBtn');
  if (!menu || !btn) return;
  renderAccountMenu();
  const isOpen = menu.classList.toggle('hidden') === false;
  btn.setAttribute('aria-expanded', String(isOpen));
  if (isOpen) {
    const firstItem = menu.querySelector('[role="menuitem"]');
    if (firstItem) firstItem.focus();
  }
}

function updateAccountIndicator() {
  const badge = $('#accountBadge');
  const btn = $('#accountBtn');
  if (badge) {
    if (state.user) {
      badge.classList.remove('hidden');
      if (btn) btn.title = `Signed in as ${state.user.name}`;
    } else {
      badge.classList.add('hidden');
      if (btn) btn.title = 'Account menu';
    }
  }
  renderAccountMenu();
}

function renderCategories() {
  $('#categoryGrid').innerHTML = state.categories.map(c => {
    const code = c.code || c.name.slice(0, 3).toUpperCase();
    const art = c.imageUrl
      ? `<img src="${esc(c.imageUrl)}" alt="${esc(c.altText || c.name)}" loading="lazy">`
      : `<span class="cat-monogram">${esc(code)}</span>`;
    return `
      <button class="category-card" type="button" data-category="${esc(c.id)}" style="--cat-bg:${productBg(c.id)}">
        <div class="category-art">${art}</div>
        <div class="category-info">
          <strong>${esc(c.name)}</strong>
          <small>${esc(c.description || '')}</small>
          <em>EXPLORE COLLECTION ↗</em>
        </div>
      </button>
    `;
  }).join('');

  $('#filterRow').innerHTML =
    `<button class="filter-chip ${state.activeCategory === '' ? 'active' : ''}" type="button" data-category="">All products</button>` +
    state.categories.map(c =>
      `<button class="filter-chip ${state.activeCategory === c.id ? 'active' : ''}" type="button" data-category="${esc(c.id)}">${esc(c.name)}</button>`
    ).join('');
}

function renderFilterBanner() {
  const banner = $('#activeFilterBanner');
  const parts = [];
  if (state.activeCategory) parts.push(`Category: ${categoryById(state.activeCategory).name}`);
  if (state.search) parts.push(`Search: "${state.search}"`);
  if (state.quickFilter === 'featured') parts.push('Featured');
  if (state.quickFilter === 'newArrival') parts.push('New Arrivals');
  if (state.quickFilter === 'bestSeller') parts.push('Best Sellers');
  if (state.quickFilter === 'inStock') parts.push('In Stock Only');

  if (!parts.length) {
    banner.classList.add('hidden');
    banner.innerHTML = '';
    return;
  }
  banner.classList.remove('hidden');
  banner.innerHTML = `<span>Showing ${state.totalProducts} item(s) · <strong>${esc(parts.join(' · '))}</strong></span><button type="button" class="text-link" id="resetAllFilters">Reset filters ×</button>`;
}

function productCardHtml(p) {
  const c = categoryById(p.categoryId);
  const stockNum = Number(p.stock || 0);
  const lowThreshold = Number(p.lowStockThreshold ?? 5);
  const unavailable = stockNum <= 0;
  const wished = state.wishlist.includes(p.id);
  const tag = p.newArrival ? 'NEW ARRIVAL' : (p.bestSeller ? 'BEST SELLER' : (p.featured ? 'CUSTOMER FAVOURITE' : 'DAKSHAYINI PICK'));
  const stockBadge = unavailable
    ? '<span class="stock-badge out">OUT OF STOCK</span>'
    : (stockNum <= lowThreshold ? `<span class="stock-badge low">ONLY ${stockNum} LEFT</span>` : '<span class="stock-badge">IN STOCK</span>');
  const thumbHtml = p.images && p.images.length
    ? `<img src="${esc(p.images[0])}" alt="${esc(p.media?.[0]?.altText || p.name)}" loading="lazy">`
    : `<div class="img-required-box"><span class="img-req-badge">IMAGE REQUIRED</span><small>${esc(p.sku || c.name)}</small></div>`;
  const variantNote = p.variants && p.variants.length > 1 ? `${p.variants.length} packs · ${p.weight}` : (p.weight || '');
  const perKgLabel = p.pricePerKg && p.categoryId !== 'gift-boxes' ? ` · ₹${p.pricePerKg}/kg` : '';
  const discPct = p.compareAtPrice > p.price ? Math.round(((p.compareAtPrice - p.price) / p.compareAtPrice) * 100) : 0;

  return `
    <article class="product-card ${unavailable ? 'out-stock' : ''}" style="--product-bg:${productBg(p.categoryId)}">
      <div class="product-art" data-view="${esc(p.id)}" tabindex="0" role="button" aria-label="View details for ${esc(p.name)}">
        <span class="product-tag">${tag}</span>
        ${stockBadge}
        ${thumbHtml}
        <button class="wishlist-heart ${wished ? 'active' : ''}" type="button" data-wish="${esc(p.id)}" aria-label="Toggle wishlist">♡</button>
      </div>
      <div class="product-body">
        <span class="product-category">${esc(c.name)}${perKgLabel}</span>
        <h3 class="product-title"><a href="#/product/${esc(p.id)}">${esc(p.name)}</a></h3>
        <p class="product-description">${esc(p.description || '')}</p>
        <div class="product-meta">
          <div>
            <span class="product-price">${currency(p.price)}${p.compareAtPrice > p.price ? `<del>${currency(p.compareAtPrice)}</del>` : ''}</span>
            ${discPct > 0 ? `<small style="color:var(--green);font-weight:800;margin-left:4px">${discPct}% OFF</small>` : ''}
          </div>
          <span class="product-weight">${esc(variantNote)}</span>
        </div>
        <div class="product-actions">
          <button class="add-btn" type="button" data-add="${esc(p.id)}" ${unavailable ? 'disabled' : ''}>
            ${unavailable ? 'OUT OF STOCK' : 'ADD TO BAG +'}
          </button>
          <a class="view-btn" href="#/product/${esc(p.id)}">Details</a>
        </div>
      </div>
    </article>
  `;
}

function renderProducts() {
  const grid = $('#productGrid');
  const products = state.products;
  renderFilterBanner();

  if (!products.length) {
    grid.innerHTML = '<div class="empty-state">No products matched your filter. Try clearing search or choosing another category.</div>';
    $('#catalogPagination').innerHTML = '';
    return;
  }

  grid.innerHTML = products.map(productCardHtml).join('');
  renderPagination();
}

function renderPagination() {
  const el = $('#catalogPagination');
  if (state.totalPages <= 1) {
    el.innerHTML = '';
    return;
  }
  el.innerHTML = `
    <button class="btn btn-outline btn-sm" type="button" id="prevPageBtn" ${state.page <= 1 ? 'disabled' : ''}>← Previous</button>
    <span style="font-size:12px;color:var(--muted)">Page ${state.page} of ${state.totalPages}</span>
    <button class="btn btn-outline btn-sm" type="button" id="nextPageBtn" ${state.page >= state.totalPages ? 'disabled' : ''}>Next →</button>
  `;
}

async function loadProducts() {
  const params = new URLSearchParams();
  if (state.activeCategory) params.set('category', state.activeCategory);
  if (state.search) params.set('search', state.search);
  if (state.sort) params.set('sort', state.sort);
  if (state.quickFilter === 'featured') params.set('featured', 'true');
  if (state.quickFilter === 'newArrival') params.set('newArrival', 'true');
  if (state.quickFilter === 'bestSeller') params.set('bestSeller', 'true');
  if (state.quickFilter === 'inStock') params.set('inStock', 'true');
  params.set('page', String(state.page));
  params.set('limit', String(state.limit));

  $('#productGrid').innerHTML = '<div class="loading-state">Finding your selections…</div>';
  try {
    const res = await api(`/api/products?${params.toString()}`);
    if (Array.isArray(res)) {
      state.products = res;
      state.totalProducts = res.length;
      state.totalPages = 1;
    } else {
      state.products = res.items || [];
      state.totalProducts = res.total || 0;
      state.totalPages = res.totalPages || 1;
    }
    renderProducts();
  } catch (error) {
    $('#productGrid').innerHTML = `<div class="empty-state">${esc(error.message)}</div>`;
  }
}

async function loadConfig() {
  const config = await api('/api/config');
  state.config = config;
  state.categories = config.categories || [];

  if (config.isPlaceholderContact) {
    $('#topPhone').textContent = 'Store setup in progress';
    $('#topEmail').textContent = 'Use contact form below';
    $('#contactPhone').textContent = 'To be configured by store owner';
    $('#contactEmail').textContent = 'To be configured by store owner';
    $('#contactAddress').textContent = 'To be configured by store owner';
    $('#footerEmail').textContent = 'Use contact form for enquiries';
    $('#contactSetupNotice').classList.remove('hidden');
  } else {
    $('#topPhone').textContent = config.phone;
    $('#topEmail').textContent = config.email;
    $('#contactPhone').textContent = config.phone;
    $('#contactEmail').textContent = config.email;
    $('#contactAddress').textContent = config.address;
    $('#footerEmail').textContent = config.email;
    $('#contactSetupNotice').classList.add('hidden');
  }

  $('#contactHours').textContent = config.businessHours || 'To be configured by store owner';
  if (config.heroEyebrow) $('#heroEyebrow').textContent = config.heroEyebrow;
  if (config.heroTitle) $('#heroTitle').innerHTML = esc(config.heroTitle);
  if (config.heroSubtitle) $('#heroSubtitle').textContent = config.heroSubtitle;
  if (config.storyText) $('#storyText').textContent = config.storyText;
  if (!config.storyVerified) $('#storyUnverifiedNote').classList.remove('hidden');
  else $('#storyUnverifiedNote').classList.add('hidden');

  if (config.estimatedDeliveryText && !config.estimatedDeliveryText.includes('will be shown once configured')) {
    $('#benefitDispatch').textContent = config.estimatedDeliveryText;
  }

  const waDigits = (config.whatsappNumber || '').replace(/\D/g, '');
  if (waDigits && !/^910+$/.test(waDigits)) {
    const link = `https://wa.me/${waDigits}`;
    $('#whatsappLink').href = link;
    $('#whatsappLink').classList.remove('hidden');
    $('#footerWhatsApp').href = link;
    $('#footerWhatsApp').classList.remove('hidden');
  } else {
    $('#whatsappLink').classList.add('hidden');
    $('#footerWhatsApp').classList.add('hidden');
  }

  if (config.socialLinks?.instagram) {
    $('#footerInstagram').href = config.socialLinks.instagram;
    $('#footerInstagram').classList.remove('hidden');
  } else {
    $('#footerInstagram').classList.add('hidden');
  }
  if (config.socialLinks?.facebook) {
    $('#footerFacebook').href = config.socialLinks.facebook;
    $('#footerFacebook').classList.remove('hidden');
  } else {
    $('#footerFacebook').classList.add('hidden');
  }

  const faqs = Array.isArray(config.faqs) ? config.faqs : [];
  $('#faqList').innerHTML = faqs.length
    ? faqs.map(f => `<details class="faq-item"><summary>${esc(f.question)}</summary><p>${esc(f.answer)}</p></details>`).join('')
    : '<p class="admin-empty">FAQs will be published soon.</p>';

  const locations = Array.isArray(config.locations) ? config.locations : [];
  if (locations.length) {
    $('#locationsBlock').classList.remove('hidden');
    $('#locationsList').innerHTML = locations.map(l => `
      <div class="location-card">
        <strong>${esc(l.name)}</strong>
        <div>${esc(l.address)}</div>
        ${l.phone ? `<div>☎ ${esc(l.phone)}</div>` : ''}
        ${l.hours ? `<div style="color:var(--muted)">${esc(l.hours)}</div>` : ''}
      </div>
    `).join('');
  } else {
    $('#locationsBlock').classList.add('hidden');
  }

  if (config.banners?.homepage?.url && $('#heroMediaFrame')) {
    $('#heroMediaFrame').innerHTML = `<img class="hero-banner-img" src="${esc(config.banners.homepage.url)}" alt="${esc(config.banners.homepage.altText || 'Dakshayini Dry Fruits')}">`;
  }
  if (config.banners?.promotional?.url && $('#promoBannerSlot')) {
    $('#promoBannerSlot').innerHTML = `<img src="${esc(config.banners.promotional.url)}" alt="${esc(config.banners.promotional.altText || 'Store promotion')}">`;
    $('#promoBannerSlot').classList.remove('hidden');
  } else if ($('#promoBannerSlot')) {
    $('#promoBannerSlot').classList.add('hidden');
  }
  if (config.banners?.giftBox?.url && $('#giftMediaFrame')) {
    $('#giftMediaFrame').innerHTML = `<img src="${esc(config.banners.giftBox.url)}" alt="${esc(config.banners.giftBox.altText || 'Dakshayini Gift Boxes')}">`;
  }
  if (config.banners?.brandStory?.url && $('#storyMediaFrame')) {
    $('#storyMediaFrame').innerHTML = `<img src="${esc(config.banners.brandStory.url)}" alt="${esc(config.banners.brandStory.altText || 'Dakshayini Brand Story')}">`;
    $('#storyMediaFrame').classList.remove('hidden');
  }

  renderCategories();
}

function setCategory(id) {
  state.activeCategory = id;
  state.page = 1;
  renderCategories();
  loadProducts();
  $('#products').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function addItemToCart(product, variant = null, quantity = 1) {
  const chosenVariant = variant || (product.variants && product.variants[0]) || {
    id: `${product.id}-v1`,
    label: product.weight || 'Standard',
    price: product.price,
    stock: product.stock
  };
  if (Number(chosenVariant.stock) <= 0) {
    showToast('This pack option is currently out of stock.');
    return;
  }
  const line = state.cart.find(item => item.productId === product.id && item.variantId === chosenVariant.id);
  if (line) {
    if (line.quantity + quantity > chosenVariant.stock) {
      showToast(`Only ${chosenVariant.stock} unit(s) available.`);
      return;
    }
    line.quantity += quantity;
  } else {
    state.cart.push({
      productId: product.id,
      variantId: chosenVariant.id,
      name: product.name,
      price: chosenVariant.price,
      weight: chosenVariant.label,
      emoji: product.emoji,
      image: product.images && product.images[0] ? product.images[0] : '',
      stock: chosenVariant.stock,
      quantity
    });
  }
  saveCart();
  validateAndRenderCart();
  showToast(`${product.name} (${chosenVariant.label}) added to your bag.`);
}

async function openProductDetail(productId) {
  showModal('<div class="loading-state">Loading product details…</div>', true);
  try {
    const p = await api(`/api/products/${encodeURIComponent(productId)}`);
    const c = categoryById(p.categoryId);
    const variants = Array.isArray(p.variants) && p.variants.length
      ? p.variants
      : [{ id: `${p.id}-v1`, label: p.weight || 'Standard', sku: p.sku, price: p.price, compareAtPrice: p.compareAtPrice, stock: p.stock }];
    let selectedVariant = variants[0];
    const images = Array.isArray(p.images) ? p.images : [];

    const renderModal = () => {
      const unavailable = Number(selectedVariant.stock) <= 0;
      const thumbsHtml = images.length > 1
        ? `<div class="pd-thumbs">${images.map((src, i) => `<button type="button" class="pd-thumb ${i === 0 ? 'active' : ''}" data-img="${esc(src)}"><img src="${esc(src)}" alt=""></button>`).join('')}</div>`
        : '';

      const reviewsHtml = p.reviews && p.reviews.length
        ? p.reviews.map(r => `
            <div class="review-item">
              <strong>${esc(r.authorName)}</strong> · ${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}
              ${r.verifiedPurchase ? '<span class="status-pill ok">Verified purchase</span>' : ''}
              <p style="margin:4px 0 0">${esc(r.comment)}</p>
            </div>
          `).join('')
        : '<p style="font-size:12px;color:var(--muted)">No approved customer reviews yet.</p>';

      showModal(`
        <div class="pd-grid">
          <div class="pd-gallery">
            <div class="pd-main-img" id="pdMainImg" style="background:${productBg(p.categoryId)}">
              ${images.length ? `<img src="${esc(images[0])}" alt="${esc(p.name)}">` : `<span>${esc(p.emoji || c.icon)}</span>`}
            </div>
            ${thumbsHtml}
          </div>
          <div>
            <span class="eyebrow dark-eyebrow">${esc(c.name)}</span>
            <h2 id="modalHeading">${esc(p.name)}</h2>
            <div style="font-size:12px;color:var(--muted)">SKU: <span id="pdSku">${esc(selectedVariant.sku || p.sku || '—')}</span>
              ${p.averageRating ? ` · ★ ${p.averageRating} (${p.reviewCount})` : ''}
            </div>
            <div style="margin:12px 0;font-size:22px;font-weight:800;color:var(--maroon)">
              <span id="pdPrice">${currency(selectedVariant.price)}</span>
              <del id="pdCompare" style="font-size:13px;color:#999;margin-left:6px">${selectedVariant.compareAtPrice > selectedVariant.price ? currency(selectedVariant.compareAtPrice) : ''}</del>
            </div>
            <p>${esc(p.description || '')}</p>
            <div>
              <strong style="font-size:11px;letter-spacing:.6px;text-transform:uppercase">Pack size</strong>
              <div class="variant-pills" id="pdVariants">
                ${variants.map(v => `<button type="button" class="variant-pill ${v.id === selectedVariant.id ? 'active' : ''}" data-vid="${esc(v.id)}">${esc(v.label)} · ${currency(v.price)}</button>`).join('')}
              </div>
            </div>
            <div style="font-size:12px;margin-bottom:10px;color:${unavailable ? 'var(--danger)' : 'var(--green)'};font-weight:700" id="pdStock">
              ${unavailable ? 'Currently out of stock' : `${selectedVariant.stock} unit(s) available`}
            </div>
            <div style="display:flex;gap:10px;align-items:center">
              <input id="pdQty" type="number" min="1" max="${Math.max(1, selectedVariant.stock)}" value="1" style="width:76px;margin:0" ${unavailable ? 'disabled' : ''}>
              <button type="button" class="btn btn-maroon" id="pdAddBtn" style="flex:1;margin:0" ${unavailable ? 'disabled' : ''}>
                ${unavailable ? 'Out of stock' : 'Add to bag →'}
              </button>
            </div>
            <div class="pd-specs">
              ${p.ingredients ? `<div><strong>Ingredients:</strong> ${esc(p.ingredients)}</div>` : ''}
              ${p.storageInstructions ? `<div><strong>Storage:</strong> ${esc(p.storageInstructions)}</div>` : ''}
              ${p.allergenInfo ? `<div><strong>Allergen info:</strong> ${esc(p.allergenInfo)}</div>` : ''}
              <div><strong>Shipping &amp; returns:</strong> ${esc(state.config?.dispatchRuleText || 'See shipping and returns policies in footer.')}</div>
            </div>
          </div>
        </div>
        <div class="pd-reviews">
          <h3 style="font-family:'Playfair Display',serif;margin:0 0 8px">Customer reviews</h3>
          ${reviewsHtml}
          ${state.user ? `
            <form id="reviewForm" style="margin-top:14px;background:#faf7f2;padding:12px;border-radius:4px">
              <strong style="font-size:12px">Leave a review</strong>
              <div class="form-row" style="margin-top:8px">
                <label>Rating<select name="rating"><option value="5">5 - Excellent</option><option value="4">4 - Good</option><option value="3">3 - Average</option><option value="2">2 - Fair</option><option value="1">1 - Poor</option></select></label>
                <label>Comment<input name="comment" required minlength="5" placeholder="Share your experience"></label>
              </div>
              <button type="submit" class="btn btn-dark btn-sm">Submit review</button>
              <div id="reviewFeedback" class="form-feedback"></div>
            </form>
          ` : '<p style="font-size:11px;color:var(--muted);margin-top:10px">Sign in to submit a product review.</p>'}
        </div>
      `, true);

      $$('#pdVariants .variant-pill').forEach(btn => {
        btn.addEventListener('click', () => {
          selectedVariant = variants.find(v => v.id === btn.dataset.vid) || variants[0];
          renderModal();
        });
      });

      $$('.pd-thumb').forEach(btn => {
        btn.addEventListener('click', () => {
          $$('.pd-thumb').forEach(t => t.classList.remove('active'));
          btn.classList.add('active');
          $('#pdMainImg').innerHTML = `<img src="${esc(btn.dataset.img)}" alt="${esc(p.name)}">`;
        });
      });

      $('#pdAddBtn')?.addEventListener('click', () => {
        const qty = Math.max(1, Math.floor(Number($('#pdQty').value || 1)));
        addItemToCart(p, selectedVariant, qty);
      });

      $('#reviewForm')?.addEventListener('submit', async e => {
        e.preventDefault();
        const body = Object.fromEntries(new FormData(e.currentTarget).entries());
        try {
          const res = await api(`/api/products/${encodeURIComponent(p.id)}/reviews`, {
            method: 'POST',
            body: JSON.stringify({ rating: Number(body.rating), comment: body.comment })
          });
          $('#reviewFeedback').textContent = res.message;
          e.currentTarget.reset();
        } catch (err) {
          $('#reviewFeedback').textContent = err.message;
        }
      });
    };

    renderModal();
  } catch (error) {
    showModal(`<p class="modal-error">${esc(error.message)}</p>`);
  }
}

function openCart() {
  $('#cartDrawer').classList.add('open');
  $('#drawerShade').classList.add('open');
  validateAndRenderCart();
}

function closeCart() {
  $('#cartDrawer').classList.remove('open');
  $('#drawerShade').classList.remove('open');
}

async function validateAndRenderCart() {
  if (!state.cart.length) {
    state.cartValidation = null;
    renderCart();
    return;
  }
  try {
    const res = await api('/api/cart/validate', {
      method: 'POST',
      body: JSON.stringify({
        items: state.cart.map(x => ({ productId: x.productId, variantId: x.variantId, quantity: x.quantity })),
        couponCode: state.couponCode
      })
    });
    state.cartValidation = res;
    // Sync client cart prices/stock from authoritative server response
    state.cart = res.items.map(item => ({
      productId: item.productId,
      variantId: item.variantId,
      name: item.name,
      price: item.unitPrice,
      weight: item.weight,
      emoji: item.emoji,
      image: item.image,
      stock: item.availableStock,
      quantity: item.quantity
    }));
    saveCart();
  } catch (err) {
    state.cartValidation = { error: err.message };
  }
  renderCart();
}

function renderCart() {
  const box = $('#cartItems');
  const summaryEl = $('#cartSummary');
  if (!state.cart.length) {
    box.innerHTML = '<div class="cart-empty">Your cart is waiting for something delicious.<br><br><a class="text-link" href="#/shop" id="continueShopping">Continue shopping →</a></div>';
    summaryEl.innerHTML = '';
    return;
  }

  box.innerHTML = state.cart.map(item => `
    <div class="cart-line">
      <div class="cart-line-art">
        ${item.image ? `<img src="${esc(item.image)}" alt="${esc(item.name)}">` : '<span class="img-req-mini">NO PHOTO</span>'}
      </div>
      <div>
        <strong>${esc(item.name)}</strong>
        <small>${esc(item.weight || '')} · ${currency(item.price)} each</small>
        <div class="qty-control">
          <button type="button" data-cart-dec="${esc(item.productId)}|${esc(item.variantId || '')}" aria-label="Decrease quantity">−</button>
          <span>${item.quantity}</span>
          <button type="button" data-cart-inc="${esc(item.productId)}|${esc(item.variantId || '')}" aria-label="Increase quantity">+</button>
          <button type="button" data-cart-remove="${esc(item.productId)}|${esc(item.variantId || '')}" title="Remove item" style="margin-left:5px">×</button>
        </div>
      </div>
      <span class="cart-line-price">${currency(item.price * item.quantity)}</span>
    </div>
  `).join('');

  const v = state.cartValidation && !state.cartValidation.error ? state.cartValidation : null;
  const subtotal = v ? v.subtotal : state.cart.reduce((s, i) => s + i.price * i.quantity, 0);
  const discount = v ? v.discountTotal : 0;
  const tax = v ? v.taxTotal : 0;
  const threshold = Number(state.config?.freeShippingThreshold ?? 999);
  const fee = Number(state.config?.shippingFee ?? 60);
  const shipping = v ? v.shipping : ((subtotal - discount) >= threshold ? 0 : fee);
  const total = v ? v.total : (subtotal - discount + tax + shipping);

  summaryEl.innerHTML = `
    ${state.cartValidation?.error ? `<div class="modal-error" style="margin-bottom:8px">${esc(state.cartValidation.error)}</div>` : ''}
    <div class="coupon-row">
      <input id="couponInput" type="text" placeholder="Coupon code" value="${esc(state.couponCode)}">
      <button type="button" class="btn btn-dark btn-sm" id="applyCouponBtn">Apply</button>
    </div>
    ${state.cartValidation?.couponMessage ? `<div style="font-size:11px;color:${v?.couponApplied ? 'var(--green)' : 'var(--danger)'};margin-bottom:8px">${esc(state.cartValidation.couponMessage)}</div>` : ''}
    <div class="summary-row"><span>Subtotal</span><strong>${currency(subtotal)}</strong></div>
    ${discount > 0 ? `<div class="summary-row" style="color:var(--green)"><span>Discount (${esc(v?.couponApplied?.code || '')})</span><strong>−${currency(discount)}</strong></div>` : ''}
    ${tax > 0 ? `<div class="summary-row"><span>Tax</span><strong>${currency(tax)}</strong></div>` : ''}
    <div class="summary-row"><span>Estimated delivery</span><strong>${shipping ? currency(shipping) : 'FREE'}</strong></div>
    <div class="summary-row summary-total"><span>Total</span><strong>${currency(total)}</strong></div>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:6px">
      <span style="font-size:11px;color:var(--muted)">
        ${shipping ? `Add ${currency(Math.max(0, threshold - (subtotal - discount)))} more for free shipping.` : 'Free shipping unlocked!'}
      </span>
      <button type="button" class="text-link" id="clearCartBtn" style="font-size:11px">Clear cart</button>
    </div>
    <button class="btn btn-maroon" type="button" id="checkoutBtn">Proceed to checkout →</button>
  `;
}

function showModal(html, wide = false) {
  const card = $('#modalCard');
  card.classList.toggle('wide', Boolean(wide));
  $('#modalContent').innerHTML = html;
  $('#modalOverlay').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function closeModal() {
  $('#modalOverlay').classList.add('hidden');
  document.body.style.overflow = '';
}

function showAuth(mode = 'login', admin = false) {
  const title = admin ? 'Administrator sign in' : (mode === 'register' ? 'Create your account' : (mode === 'forgot' ? 'Reset password' : 'Welcome back'));
  if (mode === 'forgot') {
    showModal(`
      <span class="eyebrow dark-eyebrow">ACCOUNT RECOVERY</span>
      <h2 id="modalHeading">${title}</h2>
      <p>Request a password reset token or enter the token you received.</p>
      <form id="forgotForm">
        <label>Email address<input name="email" type="email" required placeholder="you@example.com"></label>
        <div id="forgotFeedback" class="form-feedback"></div>
        <button class="btn btn-maroon full-btn" type="submit">Request reset →</button>
      </form>
      <hr style="border:0;border-top:1px solid var(--line);margin:18px 0">
      <form id="resetForm">
        <label>Email address<input name="email" type="email" required placeholder="you@example.com"></label>
        <label>Reset token<input name="token" required placeholder="Paste reset token"></label>
        <label>New password<input name="newPassword" type="password" required minlength="8" placeholder="At least 8 characters"></label>
        <div id="resetError" class="modal-error"></div>
        <button class="btn btn-dark full-btn" type="submit">Set new password →</button>
      </form>
      <p class="modal-switch"><button type="button" id="backToLogin">← Back to sign in</button></p>
    `);
    $('#backToLogin').addEventListener('click', () => showAuth('login'));
    $('#forgotForm').addEventListener('submit', async e => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(e.currentTarget).entries());
      try {
        const res = await api('/api/auth/forgot-password', { method: 'POST', body: JSON.stringify(body) });
        $('#forgotFeedback').textContent = res.message;
      } catch (err) {
        $('#forgotFeedback').textContent = err.message;
      }
    });
    $('#resetForm').addEventListener('submit', async e => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(e.currentTarget).entries());
      try {
        const res = await api('/api/auth/reset-password', { method: 'POST', body: JSON.stringify(body) });
        showToast(res.message);
        showAuth('login');
      } catch (err) {
        $('#resetError').textContent = err.message;
      }
    });
    return;
  }

  showModal(`
    <span class="eyebrow dark-eyebrow">${admin ? 'STORE WORKSPACE' : 'DAKSHAYINI DRY FRUITS'}</span>
    <h2 id="modalHeading">${title}</h2>
    <p>${admin ? 'Sign in with a store administrator or staff account.' : 'Sign in to manage your orders, addresses and checkout faster.'}</p>
    <form id="authForm">
      <input type="hidden" name="mode" value="${mode}">
      ${mode === 'register' && !admin ? '<label>Your name<input name="name" required minlength="2" placeholder="Full name"></label>' : ''}
      ${admin || mode === 'login'
        ? '<label>Username or Email<input name="email" type="text" required autocomplete="username" placeholder="Username or email"></label>'
        : '<label>Email address<input name="email" type="email" required autocomplete="username" placeholder="you@example.com"></label>'}
      ${mode === 'register' && !admin ? '<label>Phone number<input name="phone" placeholder="10-digit mobile"></label>' : ''}
      <label>Password<input name="password" type="password" required minlength="${mode === 'register' ? 8 : 1}" autocomplete="${mode === 'register' ? 'new-password' : 'current-password'}" placeholder="${mode === 'register' ? 'At least 8 characters' : 'Your password'}"></label>
      <div id="authError" class="modal-error"></div>
      <button class="btn btn-maroon full-btn" type="submit">${mode === 'register' ? 'Create account' : 'Sign in'} →</button>
    </form>
    ${!admin ? `
      <p class="modal-switch">
        ${mode === 'register' ? 'Already have an account?' : 'New to Dakshayini?'}
        <button type="button" id="switchAuth">${mode === 'register' ? 'Sign in' : 'Create account'}</button>
        ${mode === 'login' ? ' · <button type="button" id="forgotBtn">Forgot password?</button>' : ''}
      </p>
    ` : ''}
  `);
  $('#authForm').addEventListener('submit', handleAuthSubmit);
  $('#switchAuth')?.addEventListener('click', () => showAuth(mode === 'register' ? 'login' : 'register'));
  $('#forgotBtn')?.addEventListener('click', () => showAuth('forgot'));
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const mode = form.get('mode');
  const body = Object.fromEntries(form.entries());
  delete body.mode;
  try {
    const data = await api(`/api/auth/${mode}`, { method: 'POST', body: JSON.stringify(body) });
    state.token = data.token;
    state.user = data.user;
    localStorage.setItem('dky_token', state.token);
    updateAccountIndicator();
    closeModal();
    showToast(`Welcome${state.user.name ? `, ${state.user.name}` : ''}!`);
    if (['owner', 'admin', 'staff'].includes(state.user.role) && (location.hash === '#admin' || location.hash === '#/admin')) renderAdmin();
    else if (state.checkoutAfterLogin) { state.checkoutAfterLogin = false; openCheckout(); }
    else if (location.hash.startsWith('#/')) handleHashRoute();
    hydrateUserAccountData();
  } catch (error) {
    $('#authError').textContent = error.message;
  }
}

async function loadCurrentUser() {
  if (!state.token && !getCookie('dky_csrf')) return null;
  try {
    const data = await api('/api/auth/me');
    state.user = data.user;
    updateAccountIndicator();
    return state.user;
  } catch {
    state.token = '';
    state.user = null;
    localStorage.removeItem('dky_token');
    document.cookie = 'dky_csrf=; Max-Age=0; path=/';
    updateAccountIndicator();
    return null;
  }
}

async function logoutUser() {
  try { await api('/api/auth/logout', { method: 'POST' }); } catch {}
  state.token = '';
  state.user = null;
  localStorage.removeItem('dky_token');
  updateAccountIndicator();
}

function showAccount(activeTab = 'orders') {
  if (!state.user) { showAuth('login'); return; }
  showModal(`
    <span class="eyebrow dark-eyebrow">YOUR DAKSHAYINI ACCOUNT</span>
    <h2 id="modalHeading">Hello, ${esc(state.user.name)}</h2>
    <p>${esc(state.user.email)} ${['owner', 'admin', 'staff'].includes(state.user.role) ? '· <a href="#admin" class="text-link">Open Store Dashboard ↗</a>' : ''}</p>
    <div class="tab-bar">
      <button type="button" class="tab-btn ${activeTab === 'orders' ? 'active' : ''}" data-acc-tab="orders">Orders</button>
      <button type="button" class="tab-btn ${activeTab === 'addresses' ? 'active' : ''}" data-acc-tab="addresses">Saved addresses</button>
      <button type="button" class="tab-btn ${activeTab === 'profile' ? 'active' : ''}" data-acc-tab="profile">Profile &amp; password</button>
    </div>
    <div id="accountTabBody"><div class="admin-empty">Loading…</div></div>
    <div style="display:flex;justify-content:space-between;margin-top:16px;gap:10px">
      <button id="logoutBtn" type="button" class="btn btn-outline">Sign out</button>
      <button id="closeAccBtn" type="button" class="btn btn-dark">Close</button>
    </div>
  `, true);

  $$('[data-acc-tab]').forEach(btn => btn.addEventListener('click', () => showAccount(btn.dataset.accTab)));
  $('#closeAccBtn').addEventListener('click', closeModal);
  $('#logoutBtn').addEventListener('click', async () => {
    await logoutUser();
    closeModal();
    showToast('You have been signed out.');
  });

  if (activeTab === 'orders') loadMyOrders();
  else if (activeTab === 'addresses') loadMyAddresses();
  else renderProfileTab();
}

async function loadMyOrders() {
  const body = $('#accountTabBody');
  try {
    const orders = await api('/api/orders/my');
    if (!orders.length) {
      body.innerHTML = '<div class="admin-empty">No orders yet. Your first order could be something delicious.</div>';
      return;
    }
    body.innerHTML = orders.map(o => `
      <div class="order-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
          <div>
            <strong>${esc(o.orderNumber)}</strong> · ${currency(o.total)}
            <div style="color:var(--muted);font-size:11px">${new Date(o.createdAt).toLocaleString('en-IN')}</div>
          </div>
          <div>
            <span class="status-pill">${esc(o.status)}</span>
            <span class="status-pill">${esc(o.paymentMethod)}: ${esc(o.paymentStatus)}</span>
          </div>
        </div>
        <div style="margin-top:8px;font-size:11px;color:var(--muted)">
          ${o.items.map(i => `${esc(i.name)} (${esc(i.weight)}) × ${i.quantity}`).join(', ')}
        </div>
        ${o.trackingNumber ? `<div style="margin-top:6px;font-size:11px"><strong>Tracking:</strong> ${esc(o.carrier || 'Courier')} · ${esc(o.trackingNumber)}</div>` : ''}
        <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">
          ${['Placed', 'Confirmed'].includes(o.status) ? `<button type="button" class="btn btn-outline btn-sm cancel-my-order" data-id="${esc(o.id)}">Cancel order</button>` : ''}
        </div>
      </div>
    `).join('');

    $$('.cancel-my-order').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!confirm('Cancel this order and restore items to store inventory?')) return;
        try {
          await api(`/api/orders/${btn.dataset.id}/cancel`, { method: 'POST', body: JSON.stringify({ reason: 'Cancelled by customer' }) });
          showToast('Order cancelled.');
          loadMyOrders();
          loadProducts();
        } catch (err) {
          showToast(err.message);
        }
      });
    });
  } catch (error) {
    body.innerHTML = `<div class="modal-error">${esc(error.message)}</div>`;
  }
}

async function loadMyAddresses() {
  const body = $('#accountTabBody');
  try {
    const list = await api('/api/account/addresses');
    body.innerHTML = `
      <div>
        ${list.length ? list.map(a => `
          <div class="address-card">
            <div>
              <strong>${esc(a.label)} ${a.isDefault ? '<span class="status-pill ok">Default</span>' : ''}</strong>
              <div>${esc(a.fullName)} · ${esc(a.phone)}</div>
              <div>${esc(a.line1)}${a.line2 ? `, ${esc(a.line2)}` : ''}, ${esc(a.city)}, ${esc(a.state)} - ${esc(a.postalCode)}</div>
            </div>
            <button type="button" class="btn btn-outline btn-sm del-addr" data-id="${esc(a.id)}">Delete</button>
          </div>
        `).join('') : '<div class="admin-empty">No saved addresses yet.</div>'}
      </div>
      <form id="addAddressForm" style="border-top:1px solid var(--line);padding-top:12px;margin-top:12px">
        <strong style="font-size:13px">Add a delivery address</strong>
        <div class="form-row">
          <label>Label<input name="label" value="Home" required></label>
          <label>Full name<input name="fullName" value="${esc(state.user.name)}" required></label>
        </div>
        <div class="form-row">
          <label>Mobile (10 digits)<input name="phone" value="${esc(state.user.phone || '')}" required></label>
          <label>PIN code<input name="postalCode" maxlength="6" required></label>
        </div>
        <label>Address line 1<input name="line1" required></label>
        <label>Address line 2<input name="line2"></label>
        <div class="form-row">
          <label>City<input name="city" required></label>
          <label>State<input name="state" required></label>
        </div>
        <div id="addrError" class="modal-error"></div>
        <button type="submit" class="btn btn-maroon btn-sm">Save address →</button>
      </form>
    `;
    $$('.del-addr').forEach(btn => btn.addEventListener('click', async () => {
      await api(`/api/account/addresses/${btn.dataset.id}`, { method: 'DELETE' });
      loadMyAddresses();
      loadCurrentUser();
    }));
    $('#addAddressForm').addEventListener('submit', async e => {
      e.preventDefault();
      const payload = Object.fromEntries(new FormData(e.currentTarget).entries());
      try {
        await api('/api/account/addresses', { method: 'POST', body: JSON.stringify(payload) });
        showToast('Address saved.');
        loadMyAddresses();
        loadCurrentUser();
      } catch (err) {
        $('#addrError').textContent = err.message;
      }
    });
  } catch (err) {
    body.innerHTML = `<div class="modal-error">${esc(err.message)}</div>`;
  }
}

function renderProfileTab() {
  $('#accountTabBody').innerHTML = `
    <form id="profileForm">
      <div class="form-row">
        <label>Full name<input name="name" required value="${esc(state.user.name)}"></label>
        <label>Mobile number<input name="phone" value="${esc(state.user.phone || '')}" placeholder="10-digit mobile"></label>
      </div>
      <div id="profileMsg" class="form-feedback"></div>
      <button type="submit" class="btn btn-maroon btn-sm">Save profile</button>
    </form>
    <hr style="border:0;border-top:1px solid var(--line);margin:16px 0">
    <form id="changePassForm">
      <strong style="font-size:13px">Change password</strong>
      <div class="form-row">
        <label>Current password<input name="currentPassword" type="password" required></label>
        <label>New password<input name="newPassword" type="password" required minlength="8"></label>
      </div>
      <div id="passMsg" class="form-feedback"></div>
      <button type="submit" class="btn btn-dark btn-sm">Update password</button>
    </form>
  `;
  $('#profileForm').addEventListener('submit', async e => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.currentTarget).entries());
    try {
      const res = await api('/api/account/profile', { method: 'PATCH', body: JSON.stringify(payload) });
      state.user = res.user;
      $('#profileMsg').textContent = res.message;
    } catch (err) {
      $('#profileMsg').textContent = err.message;
    }
  });
  $('#changePassForm').addEventListener('submit', async e => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.currentTarget).entries());
    try {
      const res = await api('/api/auth/change-password', { method: 'POST', body: JSON.stringify(payload) });
      if (res.token) {
        state.token = res.token;
        localStorage.setItem('dky_token', res.token);
      }
      $('#passMsg').textContent = res.message;
      e.currentTarget.reset();
    } catch (err) {
      $('#passMsg').textContent = err.message;
    }
  });
}

async function openCheckout() {
  closeCart();
  if (!state.cart.length) { showToast('Your bag is empty.'); return; }
  if (!state.user) { state.checkoutAfterLogin = true; showAuth('login'); return; }

  await validateAndRenderCart();
  const v = state.cartValidation && !state.cartValidation.error ? state.cartValidation : null;
  if (!v) {
    showToast(state.cartValidation?.error || 'Please review your shopping bag.');
    openCart();
    return;
  }

  state.checkoutIdempotencyKey = (crypto && crypto.randomUUID) ? crypto.randomUUID() : `idem-${Date.now()}-${Math.random()}`;
  const cfg = state.config || {};
  const addresses = Array.isArray(state.user.addresses) ? state.user.addresses : [];
  const defaultAddr = addresses.find(a => a.isDefault) || addresses[0] || null;

  const paymentOptions = [];
  if (cfg.codEnabled !== false) paymentOptions.push('<option value="COD">Cash on Delivery</option>');
  if (cfg.manualUpiEnabled && cfg.upiId) paymentOptions.push(`<option value="UPI">Manual UPI (${esc(cfg.upiId)} — pending verification)</option>`);
  if (cfg.razorpayEnabled) paymentOptions.push('<option value="RAZORPAY">Online Payment (UPI / Card / Netbanking via Razorpay)</option>');
  if (!paymentOptions.length) paymentOptions.push('<option value="COD">Cash on Delivery</option>');

  showModal(`
    <span class="eyebrow dark-eyebrow">ALMOST THERE</span>
    <h2 id="modalHeading">Delivery &amp; checkout</h2>
    <p>Signed in as ${esc(state.user.email)}. ${esc(cfg.dispatchRuleText || '')}</p>
    ${addresses.length ? `
      <label>Use saved address
        <select id="savedAddressPicker">
          <option value="">— Enter a new address —</option>
          ${addresses.map(a => `<option value="${esc(a.id)}" ${defaultAddr?.id === a.id ? 'selected' : ''}>${esc(a.label)}: ${esc(a.line1)}, ${esc(a.city)} (${esc(a.postalCode)})</option>`).join('')}
        </select>
      </label>
    ` : ''}
    <form id="checkoutForm">
      <div class="form-row">
        <label>Full name<input name="fullName" required value="${esc(defaultAddr?.fullName || state.user.name)}"></label>
        <label>Mobile number<input name="phone" required value="${esc(defaultAddr?.phone || state.user.phone || '')}" placeholder="10-digit mobile"></label>
      </div>
      <label>Address line 1<input name="line1" required value="${esc(defaultAddr?.line1 || '')}" placeholder="House / flat, street"></label>
      <label>Address line 2<input name="line2" value="${esc(defaultAddr?.line2 || '')}" placeholder="Area / locality (optional)"></label>
      <div class="form-row">
        <label>City<input name="city" required value="${esc(defaultAddr?.city || '')}"></label>
        <label>State<input name="state" required value="${esc(defaultAddr?.state || '')}"></label>
      </div>
      <div class="form-row">
        <label>PIN code<input name="postalCode" id="checkoutPin" required inputmode="numeric" maxlength="6" value="${esc(defaultAddr?.postalCode || '')}"></label>
        <label>Landmark<input name="landmark" value="${esc(defaultAddr?.landmark || '')}" placeholder="Optional"></label>
      </div>
      <div id="pinCheckMsg" style="font-size:11px;margin:-4px 0 8px;color:var(--muted)"></div>
      <label>Payment method<select name="paymentMethod">${paymentOptions.join('')}</select></label>
      <label>Order note<textarea name="notes" rows="2" placeholder="Delivery instructions (optional)"></textarea></label>
      <div style="background:#faf7f2;padding:12px;border-radius:4px;margin:10px 0">
        <div class="summary-row"><span>Items (${v.items.length})</span><strong>${currency(v.subtotal)}</strong></div>
        ${v.discountTotal > 0 ? `<div class="summary-row" style="color:var(--green)"><span>Coupon (${esc(v.couponApplied?.code || '')})</span><strong>−${currency(v.discountTotal)}</strong></div>` : ''}
        ${v.taxTotal > 0 ? `<div class="summary-row"><span>Tax</span><strong>${currency(v.taxTotal)}</strong></div>` : ''}
        <div class="summary-row"><span>Shipping</span><strong>${v.shipping ? currency(v.shipping) : 'FREE'}</strong></div>
        <div class="summary-row summary-total"><span>Total payable</span><strong>${currency(v.total)}</strong></div>
      </div>
      <div id="checkoutError" class="modal-error"></div>
      <button class="btn btn-maroon full-btn" id="placeOrderBtn" type="submit">Place order · ${currency(v.total)} →</button>
    </form>
  `, true);

  const checkPin = async () => {
    const pin = $('#checkoutPin').value.trim();
    if (pin.length !== 6) { $('#pinCheckMsg').textContent = ''; return; }
    try {
      const r = await api(`/api/serviceability?postalCode=${encodeURIComponent(pin)}`);
      $('#pinCheckMsg').style.color = r.serviceable ? 'var(--green)' : 'var(--danger)';
      $('#pinCheckMsg').textContent = r.message;
    } catch {}
  };
  $('#checkoutPin').addEventListener('input', checkPin);
  if (defaultAddr?.postalCode) checkPin();

  $('#savedAddressPicker')?.addEventListener('change', e => {
    const chosen = addresses.find(a => a.id === e.target.value);
    if (!chosen) return;
    const f = $('#checkoutForm');
    f.fullName.value = chosen.fullName;
    f.phone.value = chosen.phone;
    f.line1.value = chosen.line1;
    f.line2.value = chosen.line2 || '';
    f.city.value = chosen.city;
    f.state.value = chosen.state;
    f.postalCode.value = chosen.postalCode;
    f.landmark.value = chosen.landmark || '';
    checkPin();
  });

  $('#checkoutForm').addEventListener('submit', handleCheckout);
}

function loadRazorpaySdk() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = resolve;
    s.onerror = () => reject(new Error('Could not load Razorpay checkout script.'));
    document.head.appendChild(s);
  });
}

async function handleCheckout(event) {
  event.preventDefault();
  const btn = $('#placeOrderBtn');
  btn.disabled = true;
  $('#checkoutError').textContent = '';
  const data = Object.fromEntries(new FormData(event.currentTarget).entries());

  try {
    const result = await api('/api/orders', {
      method: 'POST',
      headers: { 'Idempotency-Key': state.checkoutIdempotencyKey },
      body: JSON.stringify({
        items: state.cart.map(x => ({ productId: x.productId, variantId: x.variantId, quantity: x.quantity })),
        shippingAddress: data,
        paymentMethod: data.paymentMethod,
        couponCode: state.couponCode,
        notes: data.notes,
        idempotencyKey: state.checkoutIdempotencyKey
      })
    });

    const order = result.order;

    if (data.paymentMethod === 'RAZORPAY') {
      await loadRazorpaySdk();
      const rp = await api('/api/payments/razorpay/order', {
        method: 'POST',
        body: JSON.stringify({ orderId: order.id })
      });
      const rzp = new window.Razorpay({
        key: rp.keyId,
        amount: rp.amount,
        currency: rp.currency,
        name: state.config?.storeName || 'Dakshayini Dry Fruits',
        description: `Order ${order.orderNumber}`,
        order_id: rp.razorpayOrderId,
        prefill: { name: data.fullName, email: state.user.email, contact: data.phone },
        handler: async response => {
          try {
            const verified = await api('/api/payments/razorpay/verify', {
              method: 'POST',
              body: JSON.stringify({ orderId: order.id, ...response })
            });
            completeOrderUi(verified.order);
          } catch (err) {
            showToast(err.message);
          }
        }
      });
      rzp.open();
      btn.disabled = false;
      return;
    }

    completeOrderUi(order);
  } catch (error) {
    $('#checkoutError').textContent = error.message;
    btn.disabled = false;
  }
}

function completeOrderUi(order) {
  state.cart = [];
  state.couponCode = '';
  state.cartValidation = null;
  saveCart();
  closeModal();
  renderCart();
  const upiCopy = order.paymentMethod === 'UPI' && state.config?.upiId
    ? `<p>Please pay <strong>${currency(order.total)}</strong> manually to UPI ID <strong>${esc(state.config.upiId)}</strong> with reference <strong>${esc(order.orderNumber)}</strong>. Payment remains pending until verified by our team.</p>`
    : (order.paymentMethod === 'RAZORPAY'
      ? `<p>Payment status: <strong>${esc(order.paymentStatus)}</strong>.</p>`
      : '<p>Payment method: Cash on Delivery.</p>');

  showModal(`
    <div style="text-align:center;padding:12px 0">
      <div style="font-size:48px;color:var(--green)">✓</div>
      <span class="eyebrow dark-eyebrow">ORDER RECEIVED</span>
      <h2 id="modalHeading">Thank you for your order!</h2>
      <p>Your order has been recorded.</p>
      <div style="background:#f6efe4;padding:16px;border-radius:4px;margin:16px 0">
        <strong style="font-size:18px;color:var(--maroon)">${esc(order.orderNumber)}</strong>
        <p style="margin:6px 0 0">Total: ${currency(order.total)} · Status: ${esc(order.status)} · Payment: ${esc(order.paymentStatus)}</p>
      </div>
      ${upiCopy}
      <button class="btn btn-maroon" type="button" id="doneOrder">Continue shopping</button>
    </div>
  `);
  $('#doneOrder').addEventListener('click', () => { closeModal(); loadProducts(); });
}

function showPolicy(type) {
  const p = state.config?.policies || {};
  const map = {
    'policy-shipping': ['Shipping Policy', p.shipping || 'Shipping policy to be configured by store owner.'],
    'policy-returns': ['Returns & Refunds', p.returns || 'Returns policy to be configured by store owner.'],
    'policy-cancellation': ['Cancellation Policy', p.cancellation || 'Cancellation policy to be configured by store owner.'],
    'policy-privacy': ['Privacy Policy', p.privacy || 'Privacy policy to be configured by store owner.'],
    'policy-terms': ['Terms & Conditions', p.terms || 'Terms & conditions to be configured by store owner.']
  };
  const copy = map[type] || ['Store Policy', 'Information pending store verification.'];
  showModal(`
    <span class="eyebrow dark-eyebrow">STORE INFORMATION</span>
    <h2 id="modalHeading">${esc(copy[0])}</h2>
    <p style="white-space:pre-line">${esc(copy[1])}</p>
    <button class="btn btn-maroon" type="button" id="policyClose">Close</button>
  `);
  $('#policyClose').addEventListener('click', closeModal);
}

async function submitSimpleForm(form, endpoint, feedbackSelector) {
  const feedback = $(feedbackSelector);
  feedback.textContent = 'Sending…';
  const body = Object.fromEntries(new FormData(form).entries());
  try {
    const response = await api(endpoint, { method: 'POST', body: JSON.stringify(body) });
    feedback.textContent = response.message;
    form.reset();
  } catch (error) {
    feedback.textContent = error.message;
  }
}

// Storefront event wiring
$('#categoryGrid')?.addEventListener('click', e => {
  const button = e.target.closest('[data-category]');
  if (button) location.hash = `#/category/${button.dataset.category}`;
});
$$('[data-footer-cat]').forEach(a => a.addEventListener('click', e => {
  e.preventDefault();
  location.hash = `#/category/${a.dataset.footerCat}`;
}));
$('#exploreGiftsBtn')?.addEventListener('click', () => { location.hash = '#/category/gift-boxes'; });

$('#filterRow').addEventListener('click', e => {
  const button = e.target.closest('[data-category]');
  if (button) {
    state.activeCategory = button.dataset.category;
    state.page = 1;
    renderCategories();
    loadProducts();
  }
});

$('#quickFilters').addEventListener('click', e => {
  const btn = e.target.closest('[data-quick]');
  if (!btn) return;
  const key = btn.dataset.quick;
  state.quickFilter = state.quickFilter === key ? '' : key;
  state.page = 1;
  $$('#quickFilters .filter-pill').forEach(p => p.classList.toggle('active', p.dataset.quick === state.quickFilter));
  loadProducts();
});

$('#sortSelect').addEventListener('change', e => {
  state.sort = e.target.value;
  state.page = 1;
  loadProducts();
});

$('#activeFilterBanner').addEventListener('click', e => {
  if (!e.target.closest('#resetAllFilters')) return;
  state.activeCategory = '';
  state.quickFilter = '';
  state.search = '';
  state.sort = '';
  state.page = 1;
  $('#searchInput').value = '';
  $('#searchClear').classList.add('hidden');
  $('#sortSelect').value = '';
  $$('#quickFilters .filter-pill').forEach(p => p.classList.remove('active'));
  renderCategories();
  loadProducts();
});

$('#catalogPagination').addEventListener('click', e => {
  if (e.target.closest('#prevPageBtn') && state.page > 1) {
    state.page -= 1;
    loadProducts();
    $('#products').scrollIntoView({ behavior: 'smooth' });
  } else if (e.target.closest('#nextPageBtn') && state.page < state.totalPages) {
    state.page += 1;
    loadProducts();
    $('#products').scrollIntoView({ behavior: 'smooth' });
  }
});

$('#productGrid').addEventListener('click', e => {
  const wishBtn = e.target.closest('[data-wish]');
  if (wishBtn) {
    e.stopPropagation();
    toggleWishlist(wishBtn.dataset.wish);
    return;
  }
  const addBtn = e.target.closest('[data-add]');
  if (addBtn) {
    const product = state.products.find(p => p.id === addBtn.dataset.add);
    if (product) addItemToCart(product);
    return;
  }
  const viewEl = e.target.closest('[data-view]');
  if (viewEl) location.hash = `#/product/${viewEl.dataset.view}`;
});

$('#stickyCheckoutBtn')?.addEventListener('click', openCheckout);

$('#cartBtn').addEventListener('click', openCart);
$('#cartClose').addEventListener('click', closeCart);
$('#drawerShade').addEventListener('click', closeCart);

$('#cartItems').addEventListener('click', e => {
  if (e.target.closest('#continueShopping')) { closeCart(); return; }
  const dec = e.target.closest('[data-cart-dec]');
  const inc = e.target.closest('[data-cart-inc]');
  const remove = e.target.closest('[data-cart-remove]');
  const parseKey = raw => {
    const [pid, vid] = String(raw).split('|');
    return item => item.productId === pid && (item.variantId || '') === (vid || '');
  };
  if (dec) {
    const item = state.cart.find(parseKey(dec.dataset.cartDec));
    if (item) item.quantity -= 1;
    state.cart = state.cart.filter(x => x.quantity > 0);
  } else if (inc) {
    const item = state.cart.find(parseKey(inc.dataset.cartInc));
    if (item && item.quantity < Number(item.stock || 50)) item.quantity += 1;
    else { showToast('Available stock limit reached.'); return; }
  } else if (remove) {
    const matcher = parseKey(remove.dataset.cartRemove);
    state.cart = state.cart.filter(x => !matcher(x));
  } else {
    return;
  }
  saveCart();
  validateAndRenderCart();
});

$('#cartSummary').addEventListener('click', e => {
  if (e.target.closest('#checkoutBtn')) openCheckout();
  if (e.target.closest('#clearCartBtn')) {
    state.cart = [];
    state.couponCode = '';
    state.cartValidation = null;
    saveCart();
    renderCart();
    showToast('Shopping cart cleared.');
  }
  if (e.target.closest('#applyCouponBtn')) {
    state.couponCode = ($('#couponInput').value || '').trim().toUpperCase();
    validateAndRenderCart();
  }
});

$('#modalClose').addEventListener('click', closeModal);
$('#modalOverlay').addEventListener('click', e => { if (e.target.id === 'modalOverlay') closeModal(); });
$('#accountBtn').addEventListener('click', e => {
  e.stopPropagation();
  toggleAccountMenu();
});
$('#accountMenu').addEventListener('click', async e => {
  const link = e.target.closest('[data-acct-link]');
  if (link) {
    closeAccountMenu();
    return;
  }
  const btn = e.target.closest('[data-acct-action]');
  if (!btn) return;
  const action = btn.dataset.acctAction;
  closeAccountMenu();
  if (action === 'login') showAuth('login');
  else if (action === 'register') showAuth('register');
  else if (action === 'account') showAccount('profile');
  else if (action === 'orders') showAccount('orders');
  else if (action === 'logout') {
    await logoutUser();
    showToast('You have been signed out.');
    if (location.hash === '#admin' || location.hash === '#/admin') handleHashRoute();
  }
});
$('#accountMenu').addEventListener('keydown', e => {
  const items = $$('[role="menuitem"]', $('#accountMenu'));
  if (!items.length) return;
  const idx = items.indexOf(document.activeElement);
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    items[(idx + 1) % items.length].focus();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    items[(idx - 1 + items.length) % items.length].focus();
  } else if (e.key === 'Escape') {
    closeAccountMenu();
    $('#accountBtn').focus();
  }
});
document.addEventListener('click', e => {
  if (!e.target.closest('#accountMenuWrap')) closeAccountMenu();
});
$('#adminLoginBtn').addEventListener('click', () => { location.hash = '#admin'; });

$('#searchToggle').addEventListener('click', () => {
  const bar = $('#searchBar');
  const open = bar.classList.toggle('hidden') === false;
  $('#searchToggle').setAttribute('aria-expanded', String(open));
  if (open) $('#searchInput').focus();
});

$('#searchGo').addEventListener('click', () => {
  state.search = $('#searchInput').value.trim();
  state.page = 1;
  $('#searchClear').classList.toggle('hidden', !state.search);
  location.hash = `#/search?q=${encodeURIComponent(state.search)}`;
});

$('#searchClear').addEventListener('click', () => {
  state.search = '';
  state.page = 1;
  $('#searchInput').value = '';
  $('#searchClear').classList.add('hidden');
  loadProducts();
});

$('#searchInput').addEventListener('keydown', e => { if (e.key === 'Enter') $('#searchGo').click(); });
$('#bulkForm').addEventListener('submit', e => { e.preventDefault(); submitSimpleForm(e.currentTarget, '/api/bulk-enquiries', '#bulkFeedback'); });
$('#contactForm').addEventListener('submit', e => { e.preventDefault(); submitSimpleForm(e.currentTarget, '/api/contact', '#contactFeedback'); });
$('#newsletterForm').addEventListener('submit', e => { e.preventDefault(); submitSimpleForm(e.currentTarget, '/api/newsletter', '#newsletterFeedback'); });

$('#mobileMenu').addEventListener('click', () => {
  const isOpen = $('#mainNav').classList.toggle('open');
  $('#mobileMenu').setAttribute('aria-expanded', String(isOpen));
});
$('#mainNav').addEventListener('click', e => {
  if (e.target.closest('a')) {
    $('#mainNav').classList.remove('open');
    $('#mobileMenu').setAttribute('aria-expanded', 'false');
  }
});

$$('a[href^="#policy-"]').forEach(a => a.addEventListener('click', e => {
  e.preventDefault();
  showPolicy(a.getAttribute('href').slice(1));
}));

function handleHashRoute() {
  closeAccountMenu();
  const hash = location.hash || '#/';
  if (hash === '#admin' || hash === '#/admin') {
    $('#pageView').classList.add('hidden');
    if (typeof window.renderAdmin === 'function') window.renderAdmin();
    return;
  }
  if (hash.startsWith('#/') && hash !== '#/' && typeof window.renderRoutePage === 'function') {
    $('#storefront').classList.add('hidden');
    $('#adminApp').classList.add('hidden');
    $('#pageView').classList.remove('hidden');
    window.renderRoutePage(hash);
    window.scrollTo({ top: 0, behavior: 'instant' });
    return;
  }
  $('#adminApp').classList.add('hidden');
  $('#pageView').classList.add('hidden');
  $('#storefront').classList.remove('hidden');
  document.title = 'Dakshayini Dry Fruits | Premium Indian Dry Fruits, Dates & Gift Hampers';
}

window.addEventListener('hashchange', handleHashRoute);

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    closeModal();
    closeCart();
    closeAccountMenu();
  }
});

$('#yearNow').textContent = new Date().getFullYear();
updateAccountIndicator();
updateCartCount();
updateWishlistBadge();
renderCart();

(async function boot() {
  try {
    await loadConfig();
    await loadProducts();
    await loadCurrentUser();
    await hydrateUserAccountData();
  } catch (error) {
    showToast(`Could not connect to the store API: ${error.message}`);
  }
  handleHashRoute();
})();
