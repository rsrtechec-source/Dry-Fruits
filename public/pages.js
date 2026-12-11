/* Routed Customer Pages & Wholesale B2B Portal for Dakshayini Dry Fruits */
(function initPagesRouter() {
  function setSeo(title, description, jsonLd = null) {
    document.title = `${title} | Dakshayini Dry Fruits`;
    const meta = $('#metaDescription');
    if (meta && description) meta.setAttribute('content', description);
    let ld = $('#dkyJsonLd');
    if (jsonLd) {
      if (!ld) {
        ld = document.createElement('script');
        ld.id = 'dkyJsonLd';
        ld.type = 'application/ld+json';
        document.head.appendChild(ld);
      }
      ld.textContent = JSON.stringify(jsonLd);
    } else if (ld) {
      ld.remove();
    }
  }

  function pageShell(title, subtitle, crumbs, bodyHtml) {
    const crumbHtml = crumbs.map((c, idx) =>
      idx < crumbs.length - 1 ? `<a href="${esc(c.href)}">${esc(c.label)}</a> <span>/</span>` : `<span>${esc(c.label)}</span>`
    ).join(' ');
    return `
      <div class="page-header">
        <div class="wrap">
          <nav class="breadcrumb" aria-label="Breadcrumb">${crumbHtml}</nav>
          <h1>${esc(title)}</h1>
          ${subtitle ? `<p>${esc(subtitle)}</p>` : ''}
        </div>
      </div>
      <div class="wrap">${bodyHtml}</div>
    `;
  }

  function bindProductGridEvents(container) {
    container.addEventListener('click', e => {
      const wishBtn = e.target.closest('[data-wish]');
      if (wishBtn) {
        e.stopPropagation();
        toggleWishlist(wishBtn.dataset.wish);
        return;
      }
      const addBtn = e.target.closest('[data-add]');
      if (addBtn) {
        const list = container._products || state.products;
        const p = list.find(x => x.id === addBtn.dataset.add);
        if (p) addItemToCart(p);
        return;
      }
      const viewEl = e.target.closest('[data-view]');
      if (viewEl) location.hash = `#/product/${viewEl.dataset.view}`;
    });
  }

  async function renderCatalogPage({ categoryId = '', search = '', title = 'Shop All Products', subtitle = '' }) {
    const view = $('#pageView');
    setSeo(title, subtitle || 'Browse dry fruits, nuts, dates, berries, seeds and gift boxes.');
    let sort = '';
    let quick = '';
    let page = 1;

    const load = async () => {
      const params = new URLSearchParams();
      if (categoryId) params.set('category', categoryId);
      if (search) params.set('search', search);
      if (sort) params.set('sort', sort);
      if (quick === 'featured') params.set('featured', 'true');
      if (quick === 'newArrival') params.set('newArrival', 'true');
      if (quick === 'bestSeller') params.set('bestSeller', 'true');
      if (quick === 'inStock') params.set('inStock', 'true');
      params.set('page', String(page));
      params.set('limit', '16');

      const res = await api(`/api/products?${params.toString()}`);
      const items = Array.isArray(res) ? res : (res.items || []);
      const total = Array.isArray(res) ? res.length : (res.total || 0);
      const totalPages = Array.isArray(res) ? 1 : (res.totalPages || 1);

      const grid = $('#routeProductGrid');
      grid._products = items;
      grid.innerHTML = items.length
        ? items.map(productCardHtml).join('')
        : '<div class="empty-state">No products matched this view. Try clearing your filter or search query.</div>';
      $('#routeResultCount').textContent = `${total} product(s)`;
      $('#routePagination').innerHTML = totalPages > 1
        ? `<button class="btn btn-outline btn-sm" id="rPrev" ${page <= 1 ? 'disabled' : ''}>← Prev</button>
           <span style="font-size:12px">Page ${page} of ${totalPages}</span>
           <button class="btn btn-outline btn-sm" id="rNext" ${page >= totalPages ? 'disabled' : ''}>Next →</button>`
        : '';
      $('#rPrev')?.addEventListener('click', () => { page -= 1; load(); });
      $('#rNext')?.addEventListener('click', () => { page += 1; load(); });
    };

    const crumbs = [{ label: 'Home', href: '#/' }, { label: title, href: location.hash }];
    view.innerHTML = pageShell(title, subtitle, crumbs, `
      <div class="filter-toolbar" style="margin-top:0">
        <div class="filter-row">
          <a class="filter-chip ${!categoryId ? 'active' : ''}" href="#/shop">All</a>
          ${state.categories.map(c => `<a class="filter-chip ${categoryId === c.id ? 'active' : ''}" href="#/category/${esc(c.id)}">${esc(c.name)}</a>`).join('')}
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <span id="routeResultCount" style="font-size:12px;color:var(--muted)"></span>
          <select id="rSort" class="sort-select">
            <option value="">Featured</option>
            <option value="popularity">Popularity</option>
            <option value="price-asc">Price: Low to High</option>
            <option value="price-desc">Price: High to Low</option>
            <option value="newest">Newest</option>
            <option value="name">Name A–Z</option>
          </select>
        </div>
      </div>
      <div class="quick-filters" style="margin-bottom:18px">
        <button class="filter-pill" data-rq="featured" type="button">Featured</button>
        <button class="filter-pill" data-rq="newArrival" type="button">New Arrivals</button>
        <button class="filter-pill" data-rq="bestSeller" type="button">Best Sellers</button>
        <button class="filter-pill" data-rq="inStock" type="button">In Stock</button>
      </div>
      <div id="routeProductGrid" class="product-grid"><div class="skeleton-card"></div><div class="skeleton-card"></div><div class="skeleton-card"></div><div class="skeleton-card"></div></div>
      <div id="routePagination" class="catalog-pagination"></div>
    `);

    bindProductGridEvents($('#routeProductGrid'));
    $('#rSort').addEventListener('change', e => { sort = e.target.value; page = 1; load(); });
    $$('[data-rq]').forEach(btn => btn.addEventListener('click', () => {
      quick = quick === btn.dataset.rq ? '' : btn.dataset.rq;
      page = 1;
      $$('[data-rq]').forEach(b => b.classList.toggle('active', b.dataset.rq === quick));
      load();
    }));

    await load();
  }

  async function renderProductPage(productId) {
    const view = $('#pageView');
    view.innerHTML = '<div class="wrap"><div class="loading-state">Loading product…</div></div>';
    try {
      const p = await api(`/api/products/${encodeURIComponent(productId)}`);
      const c = categoryById(p.categoryId);
      const variants = p.variants?.length ? p.variants : [{ id: `${p.id}-v1`, label: p.weight || 'Standard', sku: p.sku, price: p.price, compareAtPrice: p.compareAtPrice, stock: p.stock }];
      let selected = variants[0];
      const images = Array.isArray(p.images) ? p.images : [];

      setSeo(p.seoTitle || p.name, p.seoDescription || p.description, {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: p.name,
        sku: p.sku,
        description: p.description,
        brand: { '@type': 'Brand', name: p.brand || 'Dakshayini Dry Fruits' },
        offers: {
          '@type': 'Offer',
          priceCurrency: 'INR',
          price: selected.price,
          availability: selected.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock'
        }
      });

      const mediaGallery = Array.isArray(p.media) && p.media.length
        ? p.media
        : images.map((url, idx) => ({ url, role: idx === 0 ? 'PRIMARY PRODUCT IMAGE' : 'PRODUCT GALLERY', altText: p.name }));

      const draw = () => {
        const unavailable = Number(selected.stock) <= 0;
        const wished = state.wishlist.includes(p.id);
        const disc = selected.compareAtPrice > selected.price
          ? Math.round(((selected.compareAtPrice - selected.price) / selected.compareAtPrice) * 100)
          : 0;

        view.innerHTML = pageShell(p.name, `${c.name} · SKU ${selected.sku || p.sku}`, [
          { label: 'Home', href: '#/' },
          { label: c.name, href: `#/category/${c.id}` },
          { label: p.name, href: `#/product/${p.id}` }
        ], `
          <div class="page-card">
            <div class="pd-grid">
              <div class="pd-gallery">
                <div class="pd-main-img" id="pgMainImg" style="background:${productBg(p.categoryId)}">
                  ${mediaGallery.length
                    ? `<img src="${esc(mediaGallery[0].url)}" alt="${esc(mediaGallery[0].altText || p.name)}">`
                    : `<div class="img-required-box"><span class="img-req-badge">IMAGE REQUIRED</span><small>${esc(p.sku)} · Upload authorised product photo in Admin Media Library</small></div>`}
                </div>
                ${mediaGallery.length > 1 ? `
                  <div class="pd-thumbs">
                    ${mediaGallery.map((m, i) => `
                      <button type="button" class="pd-thumb ${i === 0 ? 'active' : ''}" data-pimg="${esc(m.url)}" title="${esc(m.role)}">
                        <img src="${esc(m.url)}" alt="${esc(m.altText || p.name)}">
                      </button>
                    `).join('')}
                  </div>
                ` : ''}
              </div>
              <div>
                <span class="eyebrow dark-eyebrow">${esc(p.brand || 'Dakshayini Dry Fruits')}</span>
                <h2 style="font-family:'Playfair Display',serif;font-size:30px;margin:6px 0">${esc(p.name)}</h2>
                <div style="font-size:12px;color:var(--muted)">
                  SKU: <strong>${esc(selected.sku || p.sku)}</strong>
                  ${p.varietyGrade ? ` · Grade: <strong>${esc(p.varietyGrade)}</strong>` : ''}
                  ${p.origin ? ` · Origin: <strong>${esc(p.origin)}</strong>` : ''}
                </div>
                <div style="margin:14px 0;font-size:26px;font-weight:800;color:var(--maroon)">
                  ${currency(selected.price)}
                  ${selected.compareAtPrice > selected.price ? `<del style="font-size:14px;color:#999;margin-left:8px">MRP ${currency(selected.compareAtPrice)}</del> <span class="status-pill ok">${disc}% OFF</span>` : ''}
                  ${p.pricePerKg ? `<div style="font-size:12px;font-weight:600;color:var(--muted);margin-top:3px">Approved rate: ${currency(p.pricePerKg)} / kg · Wholesale from ${currency(p.wholesalePricePerKg || p.pricePerKg)} / kg (MOQ ${p.minOrderQuantityKg || 5} kg)</div>` : ''}
                </div>
                <p style="font-size:14px">${esc(p.description)}</p>
                ${p.highlights?.length ? `<ul style="font-size:12px;color:var(--ink);padding-left:18px;margin:10px 0">${p.highlights.map(h => `<li>${esc(h)}</li>`).join('')}</ul>` : ''}
                <div style="margin-top:14px">
                  <strong style="font-size:11px;text-transform:uppercase">Select pack weight (100g – 5kg)</strong>
                  <div class="variant-pills">
                    ${variants.map(v => `<button type="button" class="variant-pill ${v.id === selected.id ? 'active' : ''}" data-pvid="${esc(v.id)}">${esc(v.label)} · ${currency(v.price)}</button>`).join('')}
                  </div>
                </div>
                <div style="font-size:12px;font-weight:700;margin-bottom:12px;color:${unavailable ? 'var(--danger)' : 'var(--green)'}">
                  ${unavailable ? 'Out of stock' : `${selected.stock} pack(s) available`}
                </div>
                <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
                  <input id="pgQty" type="number" min="1" max="${Math.max(1, selected.stock)}" value="1" style="width:76px;padding:10px;border:1px solid var(--line);border-radius:3px" ${unavailable ? 'disabled' : ''}>
                  <button type="button" class="btn btn-maroon" id="pgAddBtn" ${unavailable ? 'disabled' : ''}>${unavailable ? 'Out of stock' : 'Add to bag →'}</button>
                  <button type="button" class="btn btn-outline" id="pgWishBtn">${wished ? '♥ Saved in Wishlist' : '♡ Save to Wishlist'}</button>
                  <a class="btn btn-dark" href="#/bulk">Custom / Bulk Qty</a>
                </div>
                <div class="pd-specs">
                  ${p.qualityClass ? `<div><strong>Classification:</strong> ${esc(p.qualityClass)}</div>` : ''}
                  ${p.ingredients ? `<div><strong>Ingredients:</strong> ${esc(p.ingredients)}</div>` : ''}
                  ${p.storageInstructions ? `<div><strong>Storage:</strong> ${esc(p.storageInstructions)}</div>` : ''}
                  ${p.allergenInfo ? `<div><strong>Allergens:</strong> ${esc(p.allergenInfo)}</div>` : ''}
                  ${p.bestBefore ? `<div><strong>Best before:</strong> ${esc(p.bestBefore)}</div>` : ''}
                  ${p.nutritionalInfo ? `<div><strong>Nutrition:</strong> ${esc(p.nutritionalInfo)}</div>` : ''}
                </div>
              </div>
            </div>
          </div>
          <div class="page-card">
            <h3 style="font-family:'Playfair Display',serif;margin-top:0">Verified &amp; Moderated Customer Reviews (${p.reviewCount || 0})</h3>
            ${p.reviews?.length ? p.reviews.map(r => `
              <div class="review-item">
                <strong>${esc(r.authorName)}</strong> · ${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}
                ${r.verifiedPurchase ? '<span class="status-pill ok">Verified purchase</span>' : ''}
                <p style="margin:4px 0 0">${esc(r.comment)}</p>
              </div>
            `).join('') : '<p style="font-size:13px;color:var(--muted)">No approved reviews yet.</p>'}
            ${state.user ? `
              <form id="pgReviewForm" style="margin-top:14px;background:var(--cream);padding:14px;border-radius:4px">
                <strong style="font-size:12px">Write a review</strong>
                <div class="form-row" style="margin-top:8px">
                  <label>Rating<select name="rating"><option value="5">5 ★</option><option value="4">4 ★</option><option value="3">3 ★</option><option value="2">2 ★</option><option value="1">1 ★</option></select></label>
                  <label>Review<input name="comment" required minlength="5" placeholder="Share your feedback"></label>
                </div>
                <button class="btn btn-dark btn-sm" type="submit">Submit review</button>
                <div id="pgRevMsg" class="form-feedback"></div>
              </form>
            ` : '<p style="font-size:12px;margin-top:10px"><a href="#/login" class="text-link">Sign in</a> to submit a review.</p>'}
          </div>
        `);

        $$('[data-pvid]').forEach(btn => btn.addEventListener('click', () => {
          selected = variants.find(v => v.id === btn.dataset.pvid) || variants[0];
          draw();
        }));
        $$('[data-pimg]').forEach(btn => btn.addEventListener('click', () => {
          $('#pgMainImg').innerHTML = `<img src="${esc(btn.dataset.pimg)}" alt="${esc(p.name)}">`;
        }));
        $('#pgAddBtn')?.addEventListener('click', () => addItemToCart(p, selected, Math.max(1, Number($('#pgQty').value || 1))));
        $('#pgWishBtn')?.addEventListener('click', async () => { await toggleWishlist(p.id); draw(); });
        $('#pgReviewForm')?.addEventListener('submit', async e => {
          e.preventDefault();
          const body = Object.fromEntries(new FormData(e.currentTarget).entries());
          try {
            const res = await api(`/api/products/${encodeURIComponent(p.id)}/reviews`, { method: 'POST', body: JSON.stringify({ rating: Number(body.rating), comment: body.comment }) });
            $('#pgRevMsg').textContent = res.message;
            e.currentTarget.reset();
          } catch (err) { $('#pgRevMsg').textContent = err.message; }
        });
      };

      draw();
    } catch (error) {
      view.innerHTML = pageShell('Product Not Found', '', [{ label: 'Home', href: '#/' }, { label: 'Shop', href: '#/shop' }], `<div class="page-card"><p>${esc(error.message)}</p><a class="btn btn-maroon" href="#/shop">Browse catalogue →</a></div>`);
    }
  }

  async function renderCartPage() {
    const view = $('#pageView');
    setSeo('Shopping Cart', 'Review your dry fruits bag, apply coupons and proceed to checkout.');
    await validateAndRenderCart();
    const v = state.cartValidation && !state.cartValidation.error ? state.cartValidation : null;

    const body = !state.cart.length
      ? '<div class="page-card" style="text-align:center;padding:48px"><h3>Your shopping cart is empty</h3><p>Explore our 80 curated dry fruits, dates, berries, seeds and gift boxes.</p><a class="btn btn-maroon" href="#/shop">Shop all products →</a></div>'
      : `<div class="page-grid-2">
          <div class="page-card">
            <h3>Cart items (${state.cart.length})</h3>
            ${state.cart.map(item => `
              <div class="cart-line">
                <div class="cart-line-art">${item.image ? `<img src="${esc(item.image)}" alt="${esc(item.name)}">` : '<span class="img-req-mini">NO PHOTO</span>'}</div>
                <div>
                  <strong><a href="#/product/${esc(item.productId)}">${esc(item.name)}</a></strong>
                  <small>${esc(item.weight)} · ${currency(item.price)} each</small>
                  <div class="qty-control">
                    <button type="button" data-pc-dec="${esc(item.productId)}|${esc(item.variantId || '')}">−</button>
                    <span>${item.quantity}</span>
                    <button type="button" data-pc-inc="${esc(item.productId)}|${esc(item.variantId || '')}">+</button>
                    <button type="button" data-pc-rm="${esc(item.productId)}|${esc(item.variantId || '')}" style="margin-left:8px">Remove</button>
                  </div>
                </div>
                <strong class="cart-line-price">${currency(item.price * item.quantity)}</strong>
              </div>
            `).join('')}
          </div>
          <div class="page-card">
            <h3>Order summary</h3>
            <div class="coupon-row">
              <input id="pageCouponInput" placeholder="Coupon code" value="${esc(state.couponCode)}">
              <button type="button" class="btn btn-dark btn-sm" id="pageApplyCoupon">Apply</button>
            </div>
            ${state.cartValidation?.couponMessage ? `<div style="font-size:12px;color:${v?.couponApplied ? 'var(--green)' : 'var(--danger)'};margin-bottom:8px">${esc(state.cartValidation.couponMessage)}</div>` : ''}
            <div class="summary-row"><span>Subtotal</span><strong>${currency(v ? v.subtotal : 0)}</strong></div>
            ${v?.discountTotal ? `<div class="summary-row" style="color:var(--green)"><span>Discount</span><strong>−${currency(v.discountTotal)}</strong></div>` : ''}
            ${v?.taxTotal ? `<div class="summary-row"><span>Tax</span><strong>${currency(v.taxTotal)}</strong></div>` : ''}
            <div class="summary-row"><span>Shipping</span><strong>${v?.shipping ? currency(v.shipping) : 'FREE'}</strong></div>
            <div class="summary-row summary-total"><span>Total</span><strong>${currency(v ? v.total : 0)}</strong></div>
            <a href="#/checkout" class="btn btn-maroon full-btn" style="margin-top:14px">Proceed to Checkout →</a>
          </div>
        </div>`;

    view.innerHTML = pageShell('Shopping Cart', 'Server-validated pricing and real-time stock checks.', [
      { label: 'Home', href: '#/' }, { label: 'Shopping Cart', href: '#/cart' }
    ], body);

    const match = key => {
      const [pid, vid] = String(key).split('|');
      return i => i.productId === pid && (i.variantId || '') === (vid || '');
    };
    $$('[data-pc-dec]').forEach(b => b.addEventListener('click', () => {
      const it = state.cart.find(match(b.dataset.pcDec));
      if (it) it.quantity -= 1;
      state.cart = state.cart.filter(x => x.quantity > 0);
      saveCart(); renderCartPage();
    }));
    $$('[data-pc-inc]').forEach(b => b.addEventListener('click', () => {
      const it = state.cart.find(match(b.dataset.pcInc));
      if (it && it.quantity < Number(it.stock || 50)) it.quantity += 1;
      saveCart(); renderCartPage();
    }));
    $$('[data-pc-rm]').forEach(b => b.addEventListener('click', () => {
      const m = match(b.dataset.pcRm);
      state.cart = state.cart.filter(x => !m(x));
      saveCart(); renderCartPage();
    }));
    $('#pageApplyCoupon')?.addEventListener('click', () => {
      state.couponCode = ($('#pageCouponInput').value || '').trim().toUpperCase();
      renderCartPage();
    });
  }

  async function renderWishlistPage() {
    const view = $('#pageView');
    setSeo('Wishlist', 'Your saved dry fruits and gift boxes.');
    let items = [];
    if (state.user) {
      items = await api('/api/account/wishlist').catch(() => []);
    } else if (state.wishlist.length) {
      const all = await api('/api/products?limit=100').then(r => r.items || r).catch(() => []);
      items = all.filter(p => state.wishlist.includes(p.id));
    }

    view.innerHTML = pageShell('Your Wishlist', 'Saved items for quick reordering and gifting.', [
      { label: 'Home', href: '#/' }, { label: 'Wishlist', href: '#/wishlist' }
    ], items.length
      ? `<div id="wlGrid" class="product-grid">${items.map(productCardHtml).join('')}</div>`
      : '<div class="page-card" style="text-align:center;padding:44px"><h3>Your wishlist is empty</h3><p>Tap the heart icon on any product to save it here.</p><a class="btn btn-maroon" href="#/shop">Explore products →</a></div>');

    if ($('#wlGrid')) {
      $('#wlGrid')._products = items;
      bindProductGridEvents($('#wlGrid'));
    }
  }

  function renderOrderTrackingPage(prefillOrder = '') {
    const view = $('#pageView');
    setSeo('Order Tracking', 'Track your Dakshayini Dry Fruits retail or wholesale order.');
    view.innerHTML = pageShell('Track Your Order', 'Enter your order number and email or mobile number.', [
      { label: 'Home', href: '#/' }, { label: 'Order Tracking', href: '#/track-order' }
    ], `
      <div class="page-card" style="max-width:620px;margin:auto">
        <form id="trackForm" class="admin-form">
          <label>Order number<input name="orderNumber" required value="${esc(prefillOrder)}" placeholder="e.g. DKY-261210-1234"></label>
          <label>Email or 10-digit mobile<input name="contact" required placeholder="you@example.com or 9876543210"></label>
          <div class="wide"><button class="btn btn-maroon" type="submit">Track order →</button></div>
        </form>
        <div id="trackResult" style="margin-top:20px"></div>
      </div>
    `);

    $('#trackForm').addEventListener('submit', async e => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      try {
        const res = await api(`/api/orders/track?orderNumber=${encodeURIComponent(f.get('orderNumber'))}&contact=${encodeURIComponent(f.get('contact'))}`);
        $('#trackResult').innerHTML = `
          <div style="background:var(--cream);padding:16px;border-radius:4px">
            <strong>${esc(res.orderNumber)}</strong> · <span class="status-pill ok">${esc(res.status)}</span>
            <div style="font-size:12px;margin-top:6px">Total: ${currency(res.total)} (${res.itemCount} item(s)) · Payment: ${esc(res.paymentMethod)} (${esc(res.paymentStatus)})</div>
            ${res.trackingNumber ? `<div style="font-size:12px;margin-top:4px"><strong>Courier:</strong> ${esc(res.carrier || 'Courier')} · <strong>AWB:</strong> ${esc(res.trackingNumber)}</div>` : ''}
          </div>
          <div class="timeline">
            ${(res.statusHistory || []).map(h => `
              <div class="timeline-step">
                <div><strong>${esc(h.status)}</strong>${h.note ? `<div style="font-size:11px;color:var(--muted)">${esc(h.note)}</div>` : ''}</div>
                <small style="color:var(--muted)">${new Date(h.at).toLocaleString('en-IN')}</small>
              </div>
            `).join('')}
          </div>
        `;
      } catch (err) {
        $('#trackResult').innerHTML = `<div class="modal-error">${esc(err.message)}</div>`;
      }
    });
  }

  async function renderBulkPortalPage() {
    const view = $('#pageView');
    setSeo('Bulk & Wholesale Ordering Portal', 'Register as a wholesale buyer, inspect tiered ₹/kg pricing and submit custom quotations.');
    const catalog = await api('/api/b2b/catalog').catch(() => []);
    const myQuotes = state.user ? await api('/api/b2b/quotations/my').catch(() => []) : [];
    const selectedLines = [];

    const renderPage = () => {
      view.innerHTML = pageShell('Wholesale & Bulk Ordering Portal', 'Tiered ₹/kg wholesale pricing, GST billing and custom corporate or distributor quotations.', [
        { label: 'Home', href: '#/' }, { label: 'Bulk & Wholesale', href: '#/bulk' }
      ], `
        <div class="b2b-grid">
          <div>
            <div class="page-card">
              <h3>Wholesale Rate Card &amp; Quotation Builder</h3>
              <p style="font-size:12px;color:var(--muted)">Volume tier discounts on wholesale rates: <strong>10kg+ (3% off)</strong> · <strong>25kg+ (6% off)</strong> · <strong>50kg+ (10% off)</strong>.</p>
              <div style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap">
                <select id="b2bProdSelect" class="sort-select" style="flex:1">
                  ${catalog.map(p => `<option value="${esc(p.id)}">${esc(p.name)} — ₹${p.wholesalePricePerKg}/kg (MOQ ${p.minOrderQuantityKg} kg)</option>`).join('')}
                </select>
                <input id="b2bQtyKg" type="number" min="5" value="10" style="width:90px;padding:8px;border:1px solid var(--line);border-radius:3px" title="Quantity in kg">
                <button type="button" class="btn btn-dark btn-sm" id="b2bAddLine">+ Add</button>
              </div>
              <div id="b2bLinesBox">
                ${selectedLines.length ? `
                  <table class="admin-table" style="min-width:0">
                    <thead><tr><th>Product</th><th>Qty (kg)</th><th>Rate/kg</th><th>Est.</th><th></th></tr></thead>
                    <tbody>
                      ${selectedLines.map((l, idx) => `<tr><td>${esc(l.name)}</td><td>${l.quantityKg} kg</td><td>${currency(l.rate)}</td><td>${currency(l.rate * l.quantityKg)}</td><td><button type="button" data-b2b-rm="${idx}">×</button></td></tr>`).join('')}
                    </tbody>
                  </table>
                ` : '<div class="admin-empty">Add products above to build a wholesale quotation request.</div>'}
              </div>
              <form id="b2bQuoteForm" class="admin-form" style="margin-top:14px">
                <label>Company / Organisation<input name="companyName" required value="${esc(state.user?.businessProfile?.companyName || '')}"></label>
                <label>GSTIN (optional, 15 chars)<input name="gstin" maxlength="15" value="${esc(state.user?.businessProfile?.gstin || '')}"></label>
                <label>Contact name<input name="contactName" required value="${esc(state.user?.name || '')}"></label>
                <label>10-digit Mobile<input name="phone" required value="${esc(state.user?.phone || '')}"></label>
                <label class="wide">Email<input name="email" type="email" required value="${esc(state.user?.email || '')}"></label>
                <label class="wide">Packaging / delivery requirements<textarea name="notes" rows="2"></textarea></label>
                <div class="wide"><button type="submit" class="btn btn-maroon">Submit Quotation Request →</button><div id="b2bQuoteMsg" class="form-feedback"></div></div>
              </form>
            </div>

            ${state.user ? `
              <div class="page-card">
                <h3>Your Wholesale Quotations (${myQuotes.length})</h3>
                ${myQuotes.length ? myQuotes.map(q => `
                  <div class="order-card">
                    <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px">
                      <strong>${esc(q.quotationNumber)} · ${esc(q.companyName)}</strong>
                      <span class="status-pill">${esc(q.status)}</span>
                    </div>
                    <div style="font-size:12px;margin:6px 0">${q.items.map(i => `${esc(i.name)} (${i.quantityKg} kg @ ₹${i.quotedRatePerKg}/kg)`).join(', ')}</div>
                    <div style="font-size:13px;font-weight:700">Estimated Total: ${currency(q.totalEstimated)}</div>
                    <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">
                      <button type="button" class="btn btn-outline btn-sm print-quote-btn" data-qid="${esc(q.id)}">View / Print Quotation</button>
                      ${['Quoted', 'Approved'].includes(q.status) && !q.orderId ? `<button type="button" class="btn btn-maroon btn-sm confirm-quote-btn" data-qid="${esc(q.id)}">Confirm Bulk Order →</button>` : ''}
                      ${q.orderId ? '<span class="status-pill ok">Converted to Bulk Order</span>' : ''}
                    </div>
                  </div>
                `).join('') : '<div class="admin-empty">No quotations requested yet.</div>'}
              </div>
            ` : ''}
          </div>

          <div class="page-card">
            ${state.user?.role === 'wholesale' ? `
              <span class="eyebrow dark-eyebrow">WHOLESALE ACCOUNT</span>
              <h3>${esc(state.user.businessProfile?.companyName || state.user.name)}</h3>
              <p style="font-size:13px">GSTIN: ${esc(state.user.businessProfile?.gstin || 'Not provided')}<br>Verification: <span class="status-pill ${state.user.businessProfile?.approved ? 'ok' : ''}">${state.user.businessProfile?.approved ? 'Verified Wholesale Buyer' : 'Pending Store Verification'}</span></p>
            ` : `
              <span class="eyebrow dark-eyebrow">B2B BUYER REGISTRATION</span>
              <h3>Register as a Wholesale Buyer</h3>
              <p style="font-size:12px;color:var(--muted)">For retailers, sweet shops, hotels, corporate buyers and distributors.</p>
              <form id="b2bRegForm">
                <label>Company / Store name<input name="companyName" required></label>
                <label>Business type<select name="businessType"><option>Retailer / Store</option><option>Corporate Gifting</option><option>HORECA / Sweet Shop</option><option>Distributor</option></select></label>
                <label>GSTIN (optional)<input name="gstin" maxlength="15" placeholder="15-character GSTIN"></label>
                <label>Contact person<input name="name" required></label>
                <label>10-digit Mobile<input name="phone" required></label>
                <label>Business email<input name="email" type="email" required></label>
                <label>Password (min 8 chars)<input name="password" type="password" required minlength="8"></label>
                <div id="b2bRegMsg" class="modal-error"></div>
                <button type="submit" class="btn btn-gold full-btn" style="margin-top:8px">Register Wholesale Account →</button>
              </form>
            `}
          </div>
        </div>
      `);

      $('#b2bAddLine')?.addEventListener('click', () => {
        const prod = catalog.find(p => p.id === $('#b2bProdSelect').value);
        const qty = Number($('#b2bQtyKg').value || 0);
        if (!prod) return;
        if (qty < prod.minOrderQuantityKg) {
          showToast(`Minimum order for ${prod.name} is ${prod.minOrderQuantityKg} kg.`);
          return;
        }
        selectedLines.push({ productId: prod.id, name: prod.name, quantityKg: qty, rate: prod.wholesalePricePerKg });
        renderPage();
      });
      $$('[data-b2b-rm]').forEach(btn => btn.addEventListener('click', () => {
        selectedLines.splice(Number(btn.dataset.b2bRm), 1);
        renderPage();
      }));

      $('#b2bQuoteForm')?.addEventListener('submit', async e => {
        e.preventDefault();
        if (!selectedLines.length) { $('#b2bQuoteMsg').textContent = 'Add at least one product to the quotation.'; return; }
        const body = Object.fromEntries(new FormData(e.currentTarget).entries());
        body.items = selectedLines.map(l => ({ productId: l.productId, quantityKg: l.quantityKg }));
        try {
          const res = await api('/api/b2b/quotations', { method: 'POST', body: JSON.stringify(body) });
          showToast(`${res.quotation.quotationNumber} submitted!`);
          selectedLines.length = 0;
          if (state.user) renderBulkPortalPage();
          else $('#b2bQuoteMsg').textContent = `Quotation ${res.quotation.quotationNumber} submitted (Est. ${currency(res.quotation.totalEstimated)}).`;
        } catch (err) {
          $('#b2bQuoteMsg').textContent = err.message;
        }
      });

      $('#b2bRegForm')?.addEventListener('submit', async e => {
        e.preventDefault();
        const body = Object.fromEntries(new FormData(e.currentTarget).entries());
        try {
          const data = await api('/api/b2b/register', { method: 'POST', body: JSON.stringify(body) });
          state.token = data.token;
          state.user = data.user;
          localStorage.setItem('dky_token', state.token);
          updateAccountIndicator();
          showToast('Wholesale account registered!');
          renderBulkPortalPage();
        } catch (err) {
          $('#b2bRegMsg').textContent = err.message;
        }
      });

      $$('.print-quote-btn').forEach(btn => btn.addEventListener('click', () => {
        const q = myQuotes.find(x => x.id === btn.dataset.qid);
        if (!q) return;
        showModal(`
          <div class="packing-slip">
            <h2 id="modalHeading" style="margin-top:0">Wholesale Quotation ${esc(q.quotationNumber)}</h2>
            <p><strong>Buyer:</strong> ${esc(q.companyName)} ${q.gstin ? `(GSTIN: ${esc(q.gstin)})` : ''}<br><strong>Status:</strong> ${esc(q.status)}</p>
            <table class="admin-table" style="min-width:0">
              <thead><tr><th>Product</th><th>Qty</th><th>Rate/kg</th><th>Total</th></tr></thead>
              <tbody>${q.items.map(i => `<tr><td>${esc(i.name)}</td><td>${i.quantityKg} kg</td><td>${currency(i.quotedRatePerKg)}</td><td>${currency(i.lineTotal)}</td></tr>`).join('')}</tbody>
            </table>
            <div style="text-align:right;margin-top:12px"><strong>Estimated Total: ${currency(q.totalEstimated)}</strong></div>
          </div>
          <button type="button" class="btn btn-dark no-print" style="margin-top:12px" onclick="window.print()">Print / Save PDF</button>
        `, true);
      }));

      $$('.confirm-quote-btn').forEach(btn => btn.addEventListener('click', () => {
        const q = myQuotes.find(x => x.id === btn.dataset.qid);
        if (!q) return;
        showModal(`
          <h2 id="modalHeading">Confirm Bulk Order (${esc(q.quotationNumber)})</h2>
          <p>Total: <strong>${currency(q.totalEstimated)}</strong></p>
          <form id="confirmB2BForm">
            <label>Delivery address line 1<input name="line1" required></label>
            <div class="form-row"><label>City<input name="city" required></label><label>State<input name="state" required></label></div>
            <label>PIN code<input name="postalCode" required maxlength="6"></label>
            <div id="confirmB2BErr" class="modal-error"></div>
            <button type="submit" class="btn btn-maroon full-btn">Confirm Bulk Order →</button>
          </form>
        `);
        $('#confirmB2BForm').addEventListener('submit', async e => {
          e.preventDefault();
          const addr = Object.fromEntries(new FormData(e.currentTarget).entries());
          try {
            const res = await api(`/api/b2b/quotations/${q.id}/confirm`, { method: 'POST', body: JSON.stringify({ shippingAddress: addr }) });
            closeModal();
            showToast(`Bulk order ${res.order.orderNumber} confirmed!`);
            renderBulkPortalPage();
          } catch (err) { $('#confirmB2BErr').textContent = err.message; }
        });
      }));
    };

    renderPage();
  }

  function renderInfoPage(type) {
    const view = $('#pageView');
    const cfg = state.config || {};
    const policies = cfg.policies || {};

    if (type === 'about') {
      setSeo('About Us', 'Learn about Dakshayini Dry Fruits.');
      view.innerHTML = pageShell('About Dakshayini Dry Fruits', 'Crafted for Indian kitchens, festive celebrations and wholesale partners.', [
        { label: 'Home', href: '#/' }, { label: 'About Us', href: '#/about' }
      ], `
        <div class="page-card">
          <h3>Our Story</h3>
          <p>${esc(cfg.storyText || '')}</p>
          ${!cfg.storyVerified ? '<p class="setup-notice">Owner note: Verify sourcing details, FSSAI credentials and store history in Store Settings before launch.</p>' : ''}
          <div style="margin-top:16px"><a class="btn btn-maroon" href="#/shop">Browse our catalogue →</a></div>
        </div>
      `);
      return;
    }

    if (type === 'faq') {
      setSeo('Frequently Asked Questions', 'Answers on orders, pack sizes and wholesale enquiries.');
      const faqs = cfg.faqs || [];
      view.innerHTML = pageShell('Frequently Asked Questions', 'Common questions from our customers and wholesale buyers.', [
        { label: 'Home', href: '#/' }, { label: 'FAQ', href: '#/faq' }
      ], `<div class="page-card"><div class="faq-list" style="margin-top:0">${faqs.map(f => `<details class="faq-item" open><summary>${esc(f.question)}</summary><p>${esc(f.answer)}</p></details>`).join('')}</div></div>`);
      return;
    }

    if (type === 'contact') {
      setSeo('Contact Us', 'Reach Dakshayini Dry Fruits for order and gifting support.');
      view.innerHTML = pageShell('Contact Us', 'Questions about orders, hampers or wholesale supply? Write to us.', [
        { label: 'Home', href: '#/' }, { label: 'Contact Us', href: '#/contact' }
      ], `
        <div class="page-grid-2">
          <div class="page-card">
            <h3>Store Details</h3>
            ${cfg.isPlaceholderContact ? '<div class="setup-notice" style="margin-bottom:12px">Contact details are awaiting owner verification in Store Settings.</div>' : ''}
            <p><strong>Phone:</strong> ${cfg.isPlaceholderContact ? 'To be configured' : esc(cfg.phone)}<br>
               <strong>Email:</strong> ${cfg.isPlaceholderContact ? 'To be configured' : esc(cfg.email)}<br>
               <strong>Address:</strong> ${cfg.isPlaceholderContact ? 'To be configured' : esc(cfg.address)}<br>
               <strong>Hours:</strong> ${esc(cfg.businessHours || 'To be configured')}</p>
          </div>
          <div class="page-card">
            <h3>Send a Message</h3>
            <form id="pageContactForm" class="contact-form">
              <label>Name<input name="name" required></label>
              <label>Email<input name="email" type="email" required></label>
              <label>Phone<input name="phone"></label>
              <label>Subject<input name="subject"></label>
              <label>Message<textarea name="message" required minlength="5" rows="4"></textarea></label>
              <button class="btn btn-maroon" type="submit">Send message →</button>
              <div id="pageContactFb" class="form-feedback"></div>
            </form>
          </div>
        </div>
      `);
      $('#pageContactForm').addEventListener('submit', e => { e.preventDefault(); submitSimpleForm(e.currentTarget, '/api/contact', '#pageContactFb'); });
      return;
    }

    const policyMap = {
      'privacy-policy': ['Privacy Policy', policies.privacy],
      'return-policy': ['Return & Refund Policy', policies.returns],
      'shipping-policy': ['Shipping Policy', policies.shipping],
      'terms': ['Terms & Conditions', policies.terms]
    };
    const [title, text] = policyMap[type] || ['Store Policy', 'Information pending verification.'];
    setSeo(title, title);
    view.innerHTML = pageShell(title, 'Store policy and customer guidelines.', [
      { label: 'Home', href: '#/' }, { label: title, href: `#/${type}` }
    ], `<div class="page-card"><p style="white-space:pre-line">${esc(text || 'To be configured by store owner.')}</p></div>`);
  }

  async function renderRoutePage(hash) {
    const cleanHash = hash.replace(/^#\/?/, '');
    const [routePath, queryStr] = cleanHash.split('?');
    const parts = routePath.split('/').filter(Boolean);
    const qs = new URLSearchParams(queryStr || '');

    if (parts[0] === 'shop') {
      await renderCatalogPage({ title: 'Shop All Dry Fruits & Hampers', subtitle: 'Explore our complete collection across 6 categories and 7 pack sizes.' });
    } else if (parts[0] === 'category' && parts[1]) {
      const cat = categoryById(parts[1]);
      await renderCatalogPage({ categoryId: parts[1], title: cat.name, subtitle: cat.description || '' });
    } else if (parts[0] === 'search') {
      const q = qs.get('q') || state.search || '';
      await renderCatalogPage({ search: q, title: q ? `Search: "${q}"` : 'Search Catalogue', subtitle: 'Filter by category, stock or price.' });
    } else if (parts[0] === 'product' && parts[1]) {
      await renderProductPage(parts[1]);
    } else if (parts[0] === 'cart') {
      await renderCartPage();
    } else if (parts[0] === 'checkout') {
      await renderCartPage();
      openCheckout();
    } else if (parts[0] === 'wishlist') {
      await renderWishlistPage();
    } else if (parts[0] === 'track-order') {
      renderOrderTrackingPage(qs.get('order') || '');
    } else if (parts[0] === 'bulk') {
      await renderBulkPortalPage();
    } else if (parts[0] === 'login') {
      renderInfoPage('about');
      showAuth('login');
    } else if (parts[0] === 'register') {
      renderInfoPage('about');
      showAuth('register');
    } else if (parts[0] === 'account') {
      renderInfoPage('about');
      showAccount('profile');
    } else if (parts[0] === 'orders') {
      renderInfoPage('about');
      showAccount('orders');
    } else if (['about', 'contact', 'faq', 'privacy-policy', 'return-policy', 'shipping-policy', 'terms'].includes(parts[0])) {
      renderInfoPage(parts[0]);
    } else {
      await renderCatalogPage({ title: 'Shop All Products', subtitle: '' });
    }
  }

  window.renderRoutePage = renderRoutePage;
})();
