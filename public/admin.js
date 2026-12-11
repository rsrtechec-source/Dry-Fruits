/* Admin & Staff Workspace for Dakshayini Dry Fruits */
(function initAdminModule() {
  const STAFF_ROLES = ['owner', 'admin', 'staff'];
  let adminPeriod = 'all';
  let orderFilter = { search: '', status: '', paymentStatus: '' };
  let showArchivedProducts = false;

  function isAdminOrOwner() {
    return state.user && ['owner', 'admin'].includes(state.user.role);
  }

  async function renderAdmin() {
    $('#storefront').classList.add('hidden');
    $('#adminApp').classList.remove('hidden');

    const user = await loadCurrentUser();
    if (!user || !STAFF_ROLES.includes(user.role)) {
      $('#adminApp').innerHTML = `
        <div class="admin-login">
          <span class="eyebrow dark-eyebrow">DAKSHAYINI STORE WORKSPACE</span>
          <h2>Store staff sign in</h2>
          <p>Manage products, inventory, orders, enquiries and store configuration.</p>
          <form id="adminLoginForm">
            <label>Username or Email<input name="email" type="text" required autocomplete="username" placeholder="dakshayini_admin or owner@dakshayinidryfruits.in"></label>
            <label>Password<input name="password" type="password" required autocomplete="current-password" placeholder="Administrator password"></label>
            <div id="adminLoginError" class="modal-error"></div>
            <button class="btn btn-maroon full-btn" type="submit">Sign in to dashboard →</button>
          </form>
          <p style="margin-top:16px"><a class="text-link" href="#home">← Back to storefront</a></p>
        </div>
      `;
      $('#adminLoginForm').addEventListener('submit', async e => {
        e.preventDefault();
        const body = Object.fromEntries(new FormData(e.currentTarget).entries());
        try {
          const data = await api('/api/auth/login', { method: 'POST', body: JSON.stringify(body) });
          state.token = data.token;
          state.user = data.user;
          localStorage.setItem('dky_token', state.token);
          updateAccountIndicator();
          if (!STAFF_ROLES.includes(state.user.role)) {
            throw new Error('This account does not have store staff or administrator access.');
          }
          state.adminSection = 'dashboard';
          renderAdmin();
        } catch (error) {
          $('#adminLoginError').textContent = error.message;
        }
      });
      return;
    }

    const navItems = [
      { id: 'dashboard', label: '▦  Overview' },
      { id: 'products', label: '▤  Products (Catalogue)' },
      { id: 'categories', label: '◫  Categories' },
      { id: 'media', label: '◩  Media Library' },
      { id: 'giftboxes', label: '◈  Gift Boxes' },
      { id: 'inventory', label: '▥  Inventory' },
      { id: 'orders', label: '▣  Orders' },
      { id: 'market', label: '₹  Market Price Intel' },
      { id: 'b2b', label: '◧  Bulk & Wholesale' },
      { id: 'coupons', label: '✦  Coupons' },
      { id: 'customers', label: '♙  Customers' },
      { id: 'enquiries', label: '✉  Enquiries & Reviews' },
      { id: 'reports', label: '⎙  Reports & Profit' },
      ...(isAdminOrOwner() ? [
        { id: 'staff', label: '⚑  Staff & Audit' },
        { id: 'settings', label: '⚙  Store settings' }
      ] : [])
    ];

    $('#adminApp').innerHTML = `
      <div class="admin-shell">
        <div class="admin-top">
          <div>
            <span class="eyebrow dark-eyebrow">DAKSHAYINI DRY FRUITS · ${esc(user.role.toUpperCase())}</span>
            <h1>Store dashboard</h1>
            <p>Signed in as ${esc(user.name)} (${esc(user.email)})</p>
          </div>
          <div class="admin-actions">
            <a class="btn btn-dark" href="#home">View storefront ↗</a>
            <button class="btn btn-maroon" type="button" id="adminLogout">Sign out</button>
          </div>
        </div>
        <div class="admin-layout">
          <aside class="admin-side">
            ${navItems.map(item => `
              <button type="button" data-admin-section="${item.id}" class="${state.adminSection === item.id ? 'active' : ''}">${item.label}</button>
            `).join('')}
          </aside>
          <div class="admin-content" id="adminContent"><div class="admin-panel">Loading workspace…</div></div>
        </div>
      </div>
    `;

    $('#adminLogout').addEventListener('click', async () => {
      await logoutUser();
      state.adminSection = 'dashboard';
      renderAdmin();
    });
    $$('.admin-side button').forEach(button => {
      button.addEventListener('click', () => {
        state.adminSection = button.dataset.adminSection;
        renderAdmin();
      });
    });

    await renderAdminSection();
  }

  async function renderAdminSection() {
    const panel = $('#adminContent');
    if (!panel) return;
    panel.innerHTML = '<div class="admin-panel">Loading…</div>';

    try {
      if (state.adminSection === 'dashboard') await renderOverview(panel);
      else if (state.adminSection === 'products') await renderProductsAdmin(panel);
      else if (state.adminSection === 'categories') await renderCategoriesAdmin(panel);
      else if (state.adminSection === 'media') await renderMediaAdmin(panel);
      else if (state.adminSection === 'giftboxes') await renderGiftBoxesAdmin(panel);
      else if (state.adminSection === 'inventory') await renderInventoryAdmin(panel);
      else if (state.adminSection === 'orders') await renderOrdersAdmin(panel);
      else if (state.adminSection === 'market') await renderMarketAdmin(panel);
      else if (state.adminSection === 'b2b') await renderB2BAdmin(panel);
      else if (state.adminSection === 'coupons') await renderCouponsAdmin(panel);
      else if (state.adminSection === 'customers') await renderCustomersAdmin(panel);
      else if (state.adminSection === 'enquiries') await renderEnquiriesAdmin(panel);
      else if (state.adminSection === 'reports') renderReportsAdmin(panel);
      else if (state.adminSection === 'staff') await renderStaffAdmin(panel);
      else if (state.adminSection === 'settings') await renderSettingsAdmin(panel);
    } catch (error) {
      panel.innerHTML = `<div class="admin-panel"><p class="modal-error">${esc(error.message)}</p></div>`;
      if (error.message.toLowerCase().includes('permission') || error.message.toLowerCase().includes('sign in')) {
        state.token = '';
        localStorage.removeItem('dky_token');
        renderAdmin();
      }
    }
  }

  async function renderOverview(panel) {
    const d = await api(`/api/admin/overview?period=${encodeURIComponent(adminPeriod)}`);
    const m = d.metrics;
    const gaps = d.toBeConfigured || [];
    panel.innerHTML = `
      ${gaps.length ? `
        <div class="admin-banner">
          <strong>Launch checklist — Items still to be configured by owner:</strong>
          <ul>${gaps.map(g => `<li>${esc(g.label)}</li>`).join('')}</ul>
        </div>
      ` : ''}
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;gap:10px;flex-wrap:wrap">
        <strong style="font-size:13px">Sales &amp; store summary</strong>
        <select id="periodFilter" class="sort-select">
          <option value="all" ${adminPeriod === 'all' ? 'selected' : ''}>All time</option>
          <option value="day" ${adminPeriod === 'day' ? 'selected' : ''}>Last 24 hours</option>
          <option value="week" ${adminPeriod === 'week' ? 'selected' : ''}>Last 7 days</option>
          <option value="month" ${adminPeriod === 'month' ? 'selected' : ''}>Last 30 days</option>
        </select>
      </div>
      <div class="admin-metrics">
        <div class="metric-card"><small>Total gross sales*</small><strong>${currency(m.grossSales)}</strong></div>
        <div class="metric-card"><small>Today's sales</small><strong>${currency(m.todaySales || 0)}</strong></div>
        <div class="metric-card"><small>Monthly sales</small><strong>${currency(m.monthlySales || 0)}</strong></div>
        <div class="metric-card"><small>Average order value</small><strong>${currency(m.averageOrderValue)}</strong></div>
      </div>
      <div class="admin-metrics">
        <div class="metric-card"><small>Total orders</small><strong>${m.orders}</strong></div>
        <div class="metric-card"><small>Pending orders</small><strong>${m.pendingOrders}</strong></div>
        <div class="metric-card"><small>Completed orders</small><strong>${m.completedOrders || 0}</strong></div>
        <div class="metric-card"><small>Customers &amp; B2B</small><strong>${m.customers}</strong></div>
      </div>
      <div class="admin-metrics">
        <div class="metric-card"><small>Active products</small><strong>${m.products}</strong></div>
        <div class="metric-card"><small>Low-stock products</small><strong>${m.lowStockCount ?? d.lowStock.length}</strong></div>
        <div class="metric-card"><small>Out-of-stock products</small><strong>${m.outOfStockCount || 0}</strong></div>
        <div class="metric-card"><small>Bulk enquiries &amp; quotes</small><strong>${m.newEnquiries} / ${m.quotationsCount || 0}</strong></div>
      </div>
      <div class="admin-panel">
        <h3>Category-wise sales &amp; recorded-cost margin</h3>
        ${(() => {
          const cats = d.categorySales || [];
          const maxRev = Math.max(1, ...cats.map(c => c.revenue));
          return cats.map(c => `
            <div class="bar-row">
              <span>${esc(c.name)}</span>
              <div class="bar-track"><div class="bar-fill" style="width:${Math.round((c.revenue / maxRev) * 100)}%"></div></div>
              <strong style="text-align:right">${currency(c.revenue)}</strong>
            </div>
          `).join('');
        })()}
        <div style="font-size:12px;color:var(--muted);margin-top:10px">
          Estimated margin on costed items: <strong>${currency(m.estimatedMarginOnCostedItems || 0)}</strong>
          (across ${currency(m.costedRevenueCoverage || 0)} of sales with recorded unit costs).
        </div>
      </div>
      <div class="admin-panel">
        <h3>Recent transactions</h3>
        ${ordersTable(d.recentOrders, false)}
      </div>
      <div class="admin-panel">
        <h3>Low-stock &amp; out-of-stock alerts</h3>
        ${d.lowStock.length
          ? `<p>${d.lowStock.map(p => `<span class="status-pill warn">${esc(p.name)} (${p.stock} left · min ${p.lowStockThreshold ?? 5})</span>`).join(' ')}</p>`
          : '<div class="admin-empty">No active products are at or below their low-stock threshold.</div>'}
        <small style="color:var(--muted)">*Gross sales excludes Cancelled and Refunded orders. It is gross revenue, not accounting profit.</small>
      </div>
    `;
    $('#periodFilter').addEventListener('change', e => {
      adminPeriod = e.target.value;
      renderOverview(panel);
    });
  }

  async function renderProductsAdmin(panel) {
    const products = await api('/api/admin/products');
    const ep = state.editingProduct;
    const variants = ep?.variants?.length
      ? ep.variants
      : [{ label: ep?.weight || '250 g', sku: ep?.sku || '', price: ep?.price || '', compareAtPrice: ep?.compareAtPrice || '', stock: ep?.stock ?? 0 }];
    const images = Array.isArray(ep?.images) ? ep.images : [];

    const filteredProducts = products.filter(p => showArchivedProducts ? !p.active || p.status === 'archived' : p.active && p.status !== 'archived');

    panel.innerHTML = `
      <div class="admin-panel">
        <h3>${ep ? `Edit product: ${esc(ep.name)}` : 'Add a product'}</h3>
        <form id="productForm" class="admin-form">
          <label>Product name<input name="name" required value="${esc(ep?.name || '')}"></label>
          <label>Category
            <select name="categoryId" required>
              ${state.categories.map(c => `<option value="${esc(c.id)}" ${ep?.categoryId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>
          </label>
          <label>SKU<input name="sku" value="${esc(ep?.sku || '')}" placeholder="Auto-generated if blank"></label>
          <label>Barcode / QR (optional)<input name="barcode" value="${esc(ep?.barcode || '')}"></label>
          <label>Status
            <select name="status">
              <option value="active" ${(ep?.status || 'active') === 'active' ? 'selected' : ''}>Active (visible)</option>
              <option value="draft" ${ep?.status === 'draft' ? 'selected' : ''}>Draft (hidden)</option>
            </select>
          </label>
          <label>Retail ₹ / kg<input name="pricePerKg" id="prodPricePerKg" type="number" min="1" step="0.01" value="${esc(ep?.pricePerKg ?? 1000)}"></label>
          <label>Wholesale ₹ / kg<input name="wholesalePricePerKg" type="number" min="0" step="0.01" value="${esc(ep?.wholesalePricePerKg ?? 850)}"></label>
          <label>Country of origin<input name="origin" value="${esc(ep?.origin || '')}" placeholder="e.g. India / USA"></label>
          <label>Variety / grade<input name="varietyGrade" value="${esc(ep?.varietyGrade || '')}" placeholder="e.g. W320 / Nonpareil"></label>
          <label>Quality classification<input name="qualityClass" value="${esc(ep?.qualityClass || '')}" placeholder="e.g. Grade A"></label>
          <label>Wholesale MOQ (kg)<input name="minOrderQuantityKg" type="number" min="1" value="${esc(ep?.minOrderQuantityKg ?? 5)}"></label>
          <label>GST / Tax rate (%)<input name="taxRate" type="number" min="0" max="28" step="0.1" value="${esc(ep?.taxRate ?? 5)}"></label>
          <label>Cost price (₹, admin only)<input name="costPrice" type="number" min="0" step="0.01" value="${esc(ep?.costPrice ?? 0)}"></label>
          <label>Low-stock threshold<input name="lowStockThreshold" type="number" min="0" step="1" value="${esc(ep?.lowStockThreshold ?? 5)}"></label>
          <label>Best before / shelf life<input name="bestBefore" value="${esc(ep?.bestBefore || '')}" placeholder="Only enter verified pack shelf-life"></label>
          <label>Tags (comma-separated)<input name="tags" value="${esc((ep?.tags || []).join(', '))}" placeholder="almonds, festive, snack"></label>
          <div class="wide" style="display:flex;gap:18px;flex-wrap:wrap">
            <label class="inline-check"><input type="checkbox" name="featured" ${ep?.featured ? 'checked' : ''}> Featured</label>
            <label class="inline-check"><input type="checkbox" name="newArrival" ${ep?.newArrival ? 'checked' : ''}> New arrival</label>
            <label class="inline-check"><input type="checkbox" name="bestSeller" ${ep?.bestSeller ? 'checked' : ''}> Best seller</label>
          </div>
          <div class="wide">
            <strong style="font-size:12px">Pack sizes / Variants</strong>
            <div id="variantsEditor" style="margin-top:8px">
              ${variants.map((v, idx) => variantRowHtml(v, idx)).join('')}
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button type="button" class="btn btn-outline btn-sm" id="addVariantBtn">+ Add pack variant</button>
              <button type="button" class="btn btn-dark btn-sm" id="autoCalcPacksBtn">Auto-generate 100g–5kg packs from ₹/kg</button>
            </div>
          </div>
          <div class="wide">
            <strong style="font-size:12px">Product images (JPEG / PNG / WEBP, max 2 MB)</strong>
            <div style="display:flex;gap:10px;align-items:center;margin-top:6px;flex-wrap:wrap">
              <input type="file" id="productImageFile" accept="image/jpeg,image/png,image/webp" style="width:auto">
              <button type="button" class="btn btn-dark btn-sm" id="uploadImageBtn">Upload image</button>
            </div>
            <input type="hidden" name="imagesJson" id="imagesJson" value="${esc(JSON.stringify(images))}">
            <div id="imagePreviewList" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"></div>
          </div>
          <label class="wide">Short description<textarea name="description" rows="2">${esc(ep?.description || '')}</textarea></label>
          <label>Ingredients<input name="ingredients" value="${esc(ep?.ingredients || '')}"></label>
          <label>Storage instructions<input name="storageInstructions" value="${esc(ep?.storageInstructions || '')}"></label>
          <label class="wide">Allergen declarations<input name="allergenInfo" value="${esc(ep?.allergenInfo || '')}"></label>
          <label>SEO title<input name="seoTitle" value="${esc(ep?.seoTitle || '')}"></label>
          <label>SEO description<input name="seoDescription" value="${esc(ep?.seoDescription || '')}"></label>
          <div class="wide" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
            <button class="btn btn-maroon" type="submit">${ep ? 'Save changes' : 'Add product'} →</button>
            ${ep ? '<button class="btn btn-dark" type="button" id="cancelProductEdit">Cancel</button>' : ''}
            <span id="productFormError" class="modal-error"></span>
          </div>
        </form>
      </div>

      <div class="admin-panel">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;flex-wrap:wrap;gap:10px">
          <h3 style="margin:0">${showArchivedProducts ? 'Archived products' : 'Active & draft catalogue'}</h3>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-outline btn-sm" id="dlProdTplBtn">Product CSV Template ↓</button>
            <button type="button" class="btn btn-outline btn-sm" id="toggleArchivedBtn">
              ${showArchivedProducts ? 'Show active catalogue' : 'View archived products'}
            </button>
          </div>
        </div>
        ${productTable(filteredProducts, showArchivedProducts)}
      </div>
    `;

    renderImagePreviews();

    $('#addVariantBtn').addEventListener('click', () => {
      const idx = $$('#variantsEditor .variant-row').length;
      $('#variantsEditor').insertAdjacentHTML('beforeend', variantRowHtml({ label: '', sku: '', price: '', compareAtPrice: '', stock: 0 }, idx));
    });

    $('#autoCalcPacksBtn').addEventListener('click', () => {
      const perKg = Number($('#prodPricePerKg').value || 0);
      if (perKg <= 0) { showToast('Enter a positive Retail ₹ / kg first.'); return; }
      const skuBase = ($('#productForm').sku.value || 'DKY-ITEM').trim().toUpperCase();
      const packs = [
        { label: '100 g', kg: 0.1 }, { label: '200 g', kg: 0.2 }, { label: '250 g', kg: 0.25 },
        { label: '500 g', kg: 0.5 }, { label: '1 kg', kg: 1 }, { label: '2 kg', kg: 2 }, { label: '5 kg', kg: 5 }
      ];
      $('#variantsEditor').innerHTML = packs.map((pk, idx) => variantRowHtml({
        label: pk.label,
        weightKg: pk.kg,
        sku: `${skuBase}-${pk.label.replace(/\s+/g, '').toUpperCase()}`,
        price: Math.max(10, Math.round(perKg * pk.kg)),
        compareAtPrice: Math.round(perKg * 1.15 * pk.kg),
        stock: 20
      }, idx)).join('');
      showToast('7 standard pack variants calculated from ₹/kg.');
    });

    $('#variantsEditor').addEventListener('click', e => {
      if (e.target.closest('.remove-variant')) {
        if ($$('#variantsEditor .variant-row').length <= 1) {
          showToast('At least one pack variant is required.');
          return;
        }
        e.target.closest('.variant-row').remove();
      }
    });

    $('#uploadImageBtn').addEventListener('click', async () => {
      const file = $('#productImageFile').files?.[0];
      if (!file) { showToast('Choose a JPEG, PNG or WEBP file first.'); return; }
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const res = await api('/api/admin/uploads', {
            method: 'POST',
            body: JSON.stringify({ filename: file.name, dataUrl: reader.result })
          });
          const list = JSON.parse($('#imagesJson').value || '[]');
          list.push(res.url);
          $('#imagesJson').value = JSON.stringify(list);
          renderImagePreviews();
          $('#productImageFile').value = '';
          showToast('Image uploaded.');
        } catch (err) {
          showToast(err.message);
        }
      };
      reader.readAsDataURL(file);
    });

    $('#imagePreviewList').addEventListener('click', e => {
      const btn = e.target.closest('[data-rm-img]');
      if (!btn) return;
      const list = JSON.parse($('#imagesJson').value || '[]');
      list.splice(Number(btn.dataset.rmImg), 1);
      $('#imagesJson').value = JSON.stringify(list);
      renderImagePreviews();
    });

    $('#productForm').addEventListener('submit', submitProduct);
    $('#cancelProductEdit')?.addEventListener('click', () => { state.editingProduct = null; renderAdminSection(); });
    $('#dlProdTplBtn')?.addEventListener('click', () => downloadAuthedFile('/api/admin/products/template.csv', 'products-import-template.csv'));
    $('#toggleArchivedBtn').addEventListener('click', () => { showArchivedProducts = !showArchivedProducts; renderAdminSection(); });

    $$('.edit-product').forEach(btn => btn.addEventListener('click', () => {
      state.editingProduct = products.find(p => p.id === btn.dataset.id);
      renderAdminSection();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }));
    $$('.archive-product').forEach(btn => btn.addEventListener('click', async () => {
      if (!confirm('Archive this product? It will be hidden from the storefront.')) return;
      try {
        await api(`/api/admin/products/${btn.dataset.id}`, { method: 'DELETE' });
        state.editingProduct = null;
        showToast('Product archived.');
        loadProducts();
        renderAdminSection();
      } catch (e) { showToast(e.message); }
    }));
    $$('.restore-product').forEach(btn => btn.addEventListener('click', async () => {
      try {
        await api(`/api/admin/products/${btn.dataset.id}/restore`, { method: 'POST' });
        showToast('Product restored.');
        loadProducts();
        renderAdminSection();
      } catch (e) { showToast(e.message); }
    }));
  }

  function variantRowHtml(v, idx) {
    return `
      <div class="variant-row">
        <label>Pack label<input class="v-label" required value="${esc(v.label || '')}" placeholder="250 g"></label>
        <label>Variant SKU<input class="v-sku" value="${esc(v.sku || '')}" placeholder="SKU"></label>
        <label>Price (₹)<input class="v-price" type="number" min="1" step="0.01" required value="${esc(v.price ?? '')}"></label>
        <label>Regular (₹)<input class="v-compare" type="number" min="0" step="0.01" value="${esc(v.compareAtPrice ?? '')}"></label>
        <label>Stock<input class="v-stock" type="number" min="0" step="1" required value="${esc(v.stock ?? 0)}"></label>
        <button type="button" class="btn btn-outline btn-sm remove-variant" data-idx="${idx}">×</button>
        <input type="hidden" class="v-id" value="${esc(v.id || '')}">
      </div>
    `;
  }

  function renderImagePreviews() {
    const list = JSON.parse($('#imagesJson')?.value || '[]');
    const box = $('#imagePreviewList');
    if (!box) return;
    box.innerHTML = list.map((url, idx) => `
      <div style="position:relative;width:64px;height:64px;border:1px solid var(--line);border-radius:4px;overflow:hidden">
        <img src="${esc(url)}" alt="" style="width:100%;height:100%;object-fit:cover">
        <button type="button" data-rm-img="${idx}" style="position:absolute;top:0;right:0;background:#0009;color:#fff;border:0;font-size:11px;padding:1px 5px">×</button>
      </div>
    `).join('');
  }

  async function submitProduct(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const raw = Object.fromEntries(new FormData(form).entries());
    const variants = $$('#variantsEditor .variant-row').map(row => ({
      id: row.querySelector('.v-id').value || undefined,
      label: row.querySelector('.v-label').value.trim(),
      sku: row.querySelector('.v-sku').value.trim(),
      price: Number(row.querySelector('.v-price').value),
      compareAtPrice: Number(row.querySelector('.v-compare').value || 0),
      stock: Number(row.querySelector('.v-stock').value)
    }));

    const payload = {
      name: raw.name,
      categoryId: raw.categoryId,
      sku: raw.sku,
      barcode: raw.barcode,
      status: raw.status,
      origin: raw.origin,
      varietyGrade: raw.varietyGrade,
      qualityClass: raw.qualityClass,
      pricePerKg: Number(raw.pricePerKg || variants[0].price),
      wholesalePricePerKg: Number(raw.wholesalePricePerKg || 0),
      minOrderQuantityKg: Number(raw.minOrderQuantityKg || 5),
      taxRate: Number(raw.taxRate || 0),
      costPrice: Number(raw.costPrice || 0),
      lowStockThreshold: Number(raw.lowStockThreshold || 5),
      bestBefore: raw.bestBefore,
      tags: raw.tags,
      featured: form.featured.checked,
      newArrival: form.newArrival.checked,
      bestSeller: form.bestSeller.checked,
      price: variants[0].price,
      compareAtPrice: variants[0].compareAtPrice,
      weight: variants[0].label,
      stock: variants.reduce((s, v) => s + v.stock, 0),
      variants,
      images: JSON.parse(raw.imagesJson || '[]'),
      description: raw.description,
      ingredients: raw.ingredients,
      storageInstructions: raw.storageInstructions,
      allergenInfo: raw.allergenInfo,
      seoTitle: raw.seoTitle,
      seoDescription: raw.seoDescription,
      isSampleData: false
    };

    try {
      if (state.editingProduct) {
        await api(`/api/admin/products/${state.editingProduct.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
      } else {
        await api('/api/admin/products', { method: 'POST', body: JSON.stringify(payload) });
      }
      state.editingProduct = null;
      showToast('Product saved successfully.');
      await loadProducts();
      renderAdminSection();
    } catch (error) {
      $('#productFormError').textContent = error.message;
    }
  }

  async function renderInventoryAdmin(panel) {
    const [products, movements] = await Promise.all([
      api('/api/admin/products'),
      api('/api/admin/inventory/movements')
    ]);
    const activeProducts = products.filter(p => p.active);

    panel.innerHTML = `
      <div class="admin-panel">
        <h3>Stock adjustment / write-off</h3>
        <form id="stockAdjustForm" class="admin-form">
          <label>Product
            <select name="productId" id="adjProduct" required>
              ${activeProducts.map(p => `<option value="${esc(p.id)}">${esc(p.name)} (total: ${p.stock})</option>`).join('')}
            </select>
          </label>
          <label>Pack variant
            <select name="variantId" id="adjVariant"></select>
          </label>
          <label>Reason
            <select name="reason" required>
              <option value="Restock">Restock (+)</option>
              <option value="Correction">Inventory correction (+/-)</option>
              <option value="Damaged">Damaged write-off (−)</option>
              <option value="Expired">Expired write-off (−)</option>
              <option value="Return">Customer return (+)</option>
            </select>
          </label>
          <label>Quantity change (e.g. +10 or -2)<input name="delta" type="number" required step="1" placeholder="e.g. 10 or -2"></label>
          <label class="wide">Adjustment note<input name="note" placeholder="Batch number, supplier ref or reason details"></label>
          <div class="wide">
            <button type="submit" class="btn btn-maroon">Apply stock adjustment →</button>
            <span id="adjError" class="modal-error"></span>
          </div>
        </form>
      </div>
      <div class="admin-panel">
        <h3>Stock movement history</h3>
        ${movements.length ? `
          <table class="admin-table">
            <thead><tr><th>When</th><th>Product</th><th>Reason</th><th>Change</th><th>Stock</th><th>By</th></tr></thead>
            <tbody>
              ${movements.slice(0, 60).map(m => `
                <tr>
                  <td>${new Date(m.createdAt).toLocaleString('en-IN')}</td>
                  <td>${esc(m.productName)}<br><small>${esc(m.variantLabel || '')}</small></td>
                  <td>${esc(m.reason)}<br><small>${esc(m.note || '')}</small></td>
                  <td><strong style="color:${m.delta >= 0 ? 'var(--green)' : 'var(--danger)'}">${m.delta >= 0 ? '+' : ''}${m.delta}</strong></td>
                  <td>${m.previousStock} → <strong>${m.newStock}</strong></td>
                  <td><small>${esc(m.actorEmail)}</small></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        ` : '<div class="admin-empty">No inventory movements recorded yet.</div>'}
      </div>
    `;

    const populateVariants = () => {
      const prod = activeProducts.find(p => p.id === $('#adjProduct').value);
      const variants = prod?.variants || [];
      $('#adjVariant').innerHTML = variants.map(v => `<option value="${esc(v.id)}">${esc(v.label)} (${v.stock} in stock)</option>`).join('');
    };
    $('#adjProduct').addEventListener('change', populateVariants);
    populateVariants();

    $('#stockAdjustForm').addEventListener('submit', async e => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(e.currentTarget).entries());
      body.delta = Number(body.delta);
      try {
        await api('/api/admin/inventory/adjust', { method: 'POST', body: JSON.stringify(body) });
        showToast('Inventory updated.');
        loadProducts();
        renderAdminSection();
      } catch (err) {
        $('#adjError').textContent = err.message;
      }
    });
  }

  async function renderOrdersAdmin(panel) {
    const qs = new URLSearchParams();
    if (orderFilter.search) qs.set('search', orderFilter.search);
    if (orderFilter.status) qs.set('status', orderFilter.status);
    if (orderFilter.paymentStatus) qs.set('paymentStatus', orderFilter.paymentStatus);
    const orders = await api(`/api/admin/orders?${qs.toString()}`);

    panel.innerHTML = `
      <div class="admin-panel">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:14px">
          <h3 style="margin:0">Order management (${orders.length})</h3>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <input id="ordSearch" type="search" placeholder="Order #, name, phone" value="${esc(orderFilter.search)}" style="padding:7px 10px;border:1px solid var(--line);border-radius:3px;font-size:12px">
            <select id="ordStatusFilter" class="sort-select">
              <option value="">All fulfilment</option>
              ${['Placed', 'Confirmed', 'Processing', 'Packed', 'Shipped', 'Delivered', 'Cancelled', 'Refunded'].map(s => `<option ${orderFilter.status === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
            <select id="ordPayFilter" class="sort-select">
              <option value="">All payments</option>
              ${['Pending', 'Pending Verification', 'Paid', 'Failed', 'Refunded'].map(s => `<option ${orderFilter.paymentStatus === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </div>
        </div>
        ${ordersTable(orders, true)}
      </div>
    `;

    $('#ordSearch').addEventListener('change', e => { orderFilter.search = e.target.value.trim(); renderOrdersAdmin(panel); });
    $('#ordStatusFilter').addEventListener('change', e => { orderFilter.status = e.target.value; renderOrdersAdmin(panel); });
    $('#ordPayFilter').addEventListener('change', e => { orderFilter.paymentStatus = e.target.value; renderOrdersAdmin(panel); });

    $$('.order-status').forEach(sel => sel.addEventListener('change', () => updateOrder(sel.dataset.id, { status: sel.value })));
    $$('.payment-status').forEach(sel => sel.addEventListener('change', () => updateOrder(sel.dataset.id, { paymentStatus: sel.value })));
    $$('.view-order-btn').forEach(btn => btn.addEventListener('click', () => openAdminOrderModal(orders.find(o => o.id === btn.dataset.id))));
  }

  function openAdminOrderModal(order) {
    if (!order) return;
    const cfg = state.config || {};
    const addr = order.shippingAddress || {};
    showModal(`
      <div class="no-print">
        <span class="eyebrow dark-eyebrow">ORDER DETAIL</span>
        <h2 id="modalHeading">${esc(order.orderNumber)}</h2>
        <p>${new Date(order.createdAt).toLocaleString('en-IN')} · ${esc(order.paymentMethod)} (${esc(order.paymentStatus)})</p>
        <form id="orderDetailForm" class="admin-form" style="margin-bottom:16px">
          <label>Courier / carrier<input name="carrier" value="${esc(order.carrier || '')}" placeholder="e.g. Delhivery, BlueDart"></label>
          <label>Tracking number<input name="trackingNumber" value="${esc(order.trackingNumber || '')}"></label>
          <label class="wide">Internal staff notes<textarea name="internalNotes" rows="2">${esc(order.internalNotes || '')}</textarea></label>
          <div class="wide" style="display:flex;gap:10px;flex-wrap:wrap">
            <button type="submit" class="btn btn-maroon btn-sm">Save tracking &amp; notes</button>
            <button type="button" class="btn btn-dark btn-sm" id="printSlipBtn">Print packing slip</button>
            ${order.status === 'Refunded' && !order.stockRestored ? '<button type="button" class="btn btn-outline btn-sm" id="restoreRefundStockBtn">Restore stock</button>' : ''}
          </div>
        </form>
      </div>
      <div class="packing-slip">
        <div style="display:flex;justify-content:space-between;border-bottom:1px solid #ddd;padding-bottom:8px;margin-bottom:10px">
          <div>
            <strong>${esc(cfg.storeName || 'Dakshayini Dry Fruits')}</strong><br>
            <small>${esc(cfg.address || 'Seller address pending configuration')}</small>
            ${cfg.gstNumber ? `<br><small>GSTIN: ${esc(cfg.gstNumber)}</small>` : '<br><small>Tax details not configured (Packing Slip only)</small>'}
          </div>
          <div style="text-align:right">
            <strong>PACKING SLIP</strong><br>
            Order: ${esc(order.orderNumber)}<br>
            Date: ${new Date(order.createdAt).toLocaleDateString('en-IN')}
          </div>
        </div>
        <div style="margin-bottom:10px">
          <strong>Ship to:</strong> ${esc(addr.fullName)} (${esc(addr.phone)})<br>
          ${esc(addr.line1)}${addr.line2 ? `, ${esc(addr.line2)}` : ''}, ${esc(addr.city)}, ${esc(addr.state)} - ${esc(addr.postalCode)}
          ${order.notes ? `<br><em>Note: ${esc(order.notes)}</em>` : ''}
        </div>
        <table class="admin-table" style="min-width:0">
          <thead><tr><th>Item</th><th>SKU</th><th>Qty</th><th>Rate</th><th>Total</th></tr></thead>
          <tbody>
            ${order.items.map(i => `<tr><td>${esc(i.name)} (${esc(i.weight)})</td><td>${esc(i.sku || '—')}</td><td>${i.quantity}</td><td>${currency(i.unitPrice)}</td><td>${currency(i.lineTotal)}</td></tr>`).join('')}
          </tbody>
        </table>
        <div style="text-align:right;margin-top:10px">
          <div>Subtotal: ${currency(order.subtotal)}</div>
          ${order.discountTotal ? `<div>Discount: −${currency(order.discountTotal)}</div>` : ''}
          ${order.taxTotal ? `<div>Tax: ${currency(order.taxTotal)}</div>` : ''}
          <div>Shipping: ${currency(order.shipping)}</div>
          <strong>Total: ${currency(order.total)}</strong>
        </div>
      </div>
    `, true);

    $('#printSlipBtn').addEventListener('click', () => window.print());
    $('#orderDetailForm').addEventListener('submit', async e => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(e.currentTarget).entries());
      await updateOrder(order.id, body);
      closeModal();
    });
    $('#restoreRefundStockBtn')?.addEventListener('click', async () => {
      await updateOrder(order.id, { status: 'Refunded', restoreStock: true });
      closeModal();
    });
  }

  async function renderCouponsAdmin(panel) {
    const coupons = await api('/api/admin/coupons');
    panel.innerHTML = `
      <div class="admin-panel">
        <h3>Create coupon code</h3>
        <form id="couponForm" class="admin-form">
          <label>Code<input name="code" required placeholder="FESTIVE10" style="text-transform:uppercase"></label>
          <label>Discount type<select name="type"><option value="percent">Percentage (%)</option><option value="flat">Flat amount (₹)</option></select></label>
          <label>Value<input name="value" type="number" min="1" step="0.01" required></label>
          <label>Min order amount (₹)<input name="minOrderAmount" type="number" min="0" value="0"></label>
          <label>Max discount cap (₹, 0 = none)<input name="maxDiscount" type="number" min="0" value="0"></label>
          <label>Usage limit (0 = unlimited)<input name="usageLimit" type="number" min="0" value="0"></label>
          <div class="wide">
            <button type="submit" class="btn btn-maroon">Create coupon →</button>
            <span id="couponError" class="modal-error"></span>
          </div>
        </form>
      </div>
      <div class="admin-panel">
        <h3>Active &amp; past coupons</h3>
        ${coupons.length ? `
          <table class="admin-table">
            <thead><tr><th>Code</th><th>Discount</th><th>Min order</th><th>Used</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              ${coupons.map(c => `
                <tr>
                  <td><strong>${esc(c.code)}</strong></td>
                  <td>${c.type === 'percent' ? `${c.value}%` : currency(c.value)}</td>
                  <td>${currency(c.minOrderAmount)}</td>
                  <td>${c.usedCount || 0}${c.usageLimit ? ` / ${c.usageLimit}` : ''}</td>
                  <td><span class="status-pill ${c.active ? 'ok' : ''}">${c.active ? 'Active' : 'Disabled'}</span></td>
                  <td>
                    <button type="button" class="toggle-coupon" data-id="${esc(c.id)}" data-active="${c.active}">${c.active ? 'Disable' : 'Enable'}</button>
                    ${isAdminOrOwner() ? `<button type="button" class="del-coupon" data-id="${esc(c.id)}">Delete</button>` : ''}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        ` : '<div class="admin-empty">No coupons created yet.</div>'}
      </div>
    `;

    $('#couponForm').addEventListener('submit', async e => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(e.currentTarget).entries());
      try {
        await api('/api/admin/coupons', { method: 'POST', body: JSON.stringify(body) });
        showToast('Coupon created.');
        renderAdminSection();
      } catch (err) {
        $('#couponError').textContent = err.message;
      }
    });
    $$('.toggle-coupon').forEach(btn => btn.addEventListener('click', async () => {
      await api(`/api/admin/coupons/${btn.dataset.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: btn.dataset.active !== 'true' })
      });
      renderAdminSection();
    }));
    $$('.del-coupon').forEach(btn => btn.addEventListener('click', async () => {
      if (!confirm('Delete this coupon permanently?')) return;
      await api(`/api/admin/coupons/${btn.dataset.id}`, { method: 'DELETE' });
      renderAdminSection();
    }));
  }

  async function renderCustomersAdmin(panel) {
    const customers = await api('/api/admin/customers');
    panel.innerHTML = `
      <div class="admin-panel">
        <h3>Customer accounts (${customers.length})</h3>
        ${customers.length ? `
          <table class="admin-table">
            <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Orders</th><th>Spent</th><th>Actions</th></tr></thead>
            <tbody>
              ${customers.map(c => `
                <tr>
                  <td>${esc(c.name)}</td>
                  <td>${esc(c.email)}</td>
                  <td>${esc(c.phone || '—')}</td>
                  <td>${c.orderCount || 0}</td>
                  <td>${currency(c.totalSpent || 0)}</td>
                  <td><button type="button" class="view-cust" data-id="${esc(c.id)}">Profile &amp; notes</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        ` : '<div class="admin-empty">No customer accounts yet.</div>'}
      </div>
    `;
    $$('.view-cust').forEach(btn => btn.addEventListener('click', async () => {
      const res = await api(`/api/admin/customers/${btn.dataset.id}`);
      const c = res.customer;
      showModal(`
        <span class="eyebrow dark-eyebrow">CUSTOMER PROFILE</span>
        <h2 id="modalHeading">${esc(c.name)}</h2>
        <p>${esc(c.email)} · ${esc(c.phone || 'No phone')}</p>
        <form id="custNoteForm">
          <label>Support notes (internal only)<textarea name="supportNotes" rows="3">${esc(c.supportNotes || '')}</textarea></label>
          <button type="submit" class="btn btn-maroon btn-sm">Save notes</button>
        </form>
        <div style="margin-top:16px">
          <strong>Order history (${res.orders.length})</strong>
          ${res.orders.length ? res.orders.map(o => `<div style="padding:8px 0;border-bottom:1px solid var(--line);font-size:12px">${esc(o.orderNumber)} · ${currency(o.total)} · ${esc(o.status)}</div>`).join('') : '<p>No orders yet.</p>'}
        </div>
      `);
      $('#custNoteForm').addEventListener('submit', async e => {
        e.preventDefault();
        const notes = new FormData(e.currentTarget).get('supportNotes');
        await api(`/api/admin/customers/${c.id}/notes`, { method: 'PATCH', body: JSON.stringify({ supportNotes: notes }) });
        showToast('Support notes saved.');
      });
    }));
  }

  async function renderEnquiriesAdmin(panel) {
    const [data, reviews, subscribers] = await Promise.all([
      api('/api/admin/enquiries'),
      api('/api/admin/reviews'),
      api('/api/admin/newsletter')
    ]);
    panel.innerHTML = `
      <div class="admin-panel">
        <h3>Bulk order enquiries</h3>
        ${enquiryTable(data.enquiries, true)}
      </div>
      <div class="admin-panel">
        <h3>Contact messages</h3>
        ${enquiryTable(data.messages, false)}
      </div>
      <div class="admin-panel">
        <h3>Product review moderation</h3>
        ${reviews.length ? `
          <table class="admin-table">
            <thead><tr><th>Product</th><th>Customer</th><th>Rating</th><th>Comment</th><th>Status</th></tr></thead>
            <tbody>
              ${reviews.map(r => `
                <tr>
                  <td>${esc(r.productName)}</td>
                  <td>${esc(r.authorName)} ${r.verifiedPurchase ? '<span class="status-pill ok">Verified</span>' : ''}</td>
                  <td>${r.rating}/5</td>
                  <td>${esc(r.comment)}</td>
                  <td>
                    <select class="review-status" data-id="${esc(r.id)}">
                      ${['Pending', 'Approved', 'Rejected'].map(s => `<option ${r.status === s ? 'selected' : ''}>${s}</option>`).join('')}
                    </select>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        ` : '<div class="admin-empty">No customer reviews submitted yet.</div>'}
      </div>
      <div class="admin-panel">
        <h3>Newsletter subscribers (${subscribers.length})</h3>
        ${subscribers.length ? `<p style="font-size:12px">${subscribers.map(s => esc(s.email)).join(', ')}</p>` : '<div class="admin-empty">No subscribers yet.</div>'}
      </div>
    `;
    $$('.enquiry-status').forEach(sel => sel.addEventListener('change', async () => {
      await api(`/api/admin/enquiries/${sel.dataset.id}`, { method: 'PATCH', body: JSON.stringify({ status: sel.value }) });
      showToast('Enquiry status updated.');
    }));
    $$('.review-status').forEach(sel => sel.addEventListener('change', async () => {
      await api(`/api/admin/reviews/${sel.dataset.id}`, { method: 'PATCH', body: JSON.stringify({ status: sel.value }) });
      showToast('Review moderation updated.');
    }));
  }

  function renderReportsAdmin(panel) {
    panel.innerHTML = `
      <div class="admin-panel">
        <h3>Sales &amp; inventory exports</h3>
        <p style="font-size:13px;color:var(--muted)">Export CSV spreadsheets for accounting and stock checks. Gross order totals do not represent accounting profit.</p>
        <div class="admin-form" style="max-width:520px;margin-top:14px">
          <label>From date<input type="date" id="repFrom"></label>
          <label>To date<input type="date" id="repTo"></label>
        </div>
        <div style="display:flex;gap:12px;margin-top:16px;flex-wrap:wrap">
          <button type="button" class="btn btn-maroon" id="dlOrdersCsv">Download Orders CSV ↓</button>
          <button type="button" class="btn btn-dark" id="dlInvCsv">Download Inventory CSV ↓</button>
        </div>
      </div>
    `;
    const downloadCsv = async (url, filename) => {
      const headers = {};
      if (state.token) headers.Authorization = `Bearer ${state.token}`;
      const res = await fetch(url, { credentials: 'same-origin', headers });
      if (!res.ok) { showToast('Export failed.'); return; }
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      a.click();
      URL.revokeObjectURL(a.href);
    };
    $('#dlOrdersCsv').addEventListener('click', () => {
      const qs = new URLSearchParams();
      if ($('#repFrom').value) qs.set('from', $('#repFrom').value);
      if ($('#repTo').value) qs.set('to', $('#repTo').value);
      downloadCsv(`/api/admin/reports/orders.csv?${qs.toString()}`, 'dakshayini-orders-report.csv');
    });
    $('#dlInvCsv').addEventListener('click', () => downloadCsv('/api/admin/reports/inventory.csv', 'dakshayini-inventory-report.csv'));
  }

  async function renderStaffAdmin(panel) {
    const [staff, logs] = await Promise.all([
      api('/api/admin/staff'),
      api('/api/admin/audit-logs')
    ]);
    panel.innerHTML = `
      <div class="admin-panel">
        <h3>Add staff or administrator</h3>
        <form id="staffForm" class="admin-form">
          <label>Name<input name="name" required></label>
          <label>Email<input name="email" type="email" required></label>
          <label>Role<select name="role"><option value="staff">Staff (orders, inventory, enquiries)</option><option value="admin">Admin (full store access)</option></select></label>
          <label>Temporary password (min 10 chars)<input name="password" type="password" required minlength="10"></label>
          <div class="wide"><button type="submit" class="btn btn-maroon">Create account →</button><span id="staffError" class="modal-error"></span></div>
        </form>
      </div>
      <div class="admin-panel">
        <h3>Staff &amp; administrator accounts</h3>
        <table class="admin-table">
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            ${staff.map(u => `
              <tr>
                <td>${esc(u.name)}</td>
                <td>${esc(u.email)}</td>
                <td>${esc(u.role)}</td>
                <td><span class="status-pill ${u.active ? 'ok' : 'warn'}">${u.active ? 'Active' : 'Disabled'}</span></td>
                <td>${u.id !== state.user.id ? `<button type="button" class="toggle-staff" data-id="${esc(u.id)}" data-active="${u.active}">${u.active ? 'Deactivate' : 'Activate'}</button>` : '<em>Current session</em>'}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
      <div class="admin-panel">
        <h3>Recent audit log</h3>
        ${logs.length ? `
          <table class="admin-table">
            <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Summary</th></tr></thead>
            <tbody>
              ${logs.slice(0, 50).map(l => `<tr><td>${new Date(l.createdAt).toLocaleString('en-IN')}</td><td>${esc(l.actorEmail)}</td><td><code>${esc(l.action)}</code></td><td>${esc(l.summary)}</td></tr>`).join('')}
            </tbody>
          </table>
        ` : '<div class="admin-empty">No audit records yet.</div>'}
      </div>
    `;
    $('#staffForm').addEventListener('submit', async e => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(e.currentTarget).entries());
      try {
        await api('/api/admin/staff', { method: 'POST', body: JSON.stringify(body) });
        showToast('Staff member added.');
        renderAdminSection();
      } catch (err) {
        $('#staffError').textContent = err.message;
      }
    });
    $$('.toggle-staff').forEach(btn => btn.addEventListener('click', async () => {
      await api(`/api/admin/staff/${btn.dataset.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: btn.dataset.active !== 'true' })
      });
      renderAdminSection();
    }));
  }

  async function renderSettingsAdmin(panel) {
    const s = await api('/api/admin/settings');
    panel.innerHTML = `
      <div class="admin-panel">
        <h3>Store configuration &amp; policies</h3>
        <p style="font-size:12px;color:var(--muted)">Only mark verification flags checked once the business owner has confirmed real details.</p>
        <form id="settingsForm" class="admin-form">
          <label>Store name<input name="storeName" required value="${esc(s.storeName)}"></label>
          <label>Seller legal name (for invoices)<input name="sellerLegalName" value="${esc(s.sellerLegalName || '')}"></label>
          <label>Phone<input name="phone" value="${esc(s.phone)}"></label>
          <label>Email<input name="email" type="email" value="${esc(s.email)}"></label>
          <label>WhatsApp number (with country code)<input name="whatsappNumber" value="${esc(s.whatsappNumber || '')}"></label>
          <label>Business hours<input name="businessHours" value="${esc(s.businessHours || '')}"></label>
          <label class="wide">Store address<textarea name="address" rows="2">${esc(s.address)}</textarea></label>
          <label>UPI ID (for manual UPI)<input name="upiId" value="${esc(s.upiId || '')}" placeholder="name@bank"></label>
          <label>GSTIN (optional)<input name="gstNumber" value="${esc(s.gstNumber || '')}"></label>
          <label>Free shipping threshold (₹)<input name="freeShippingThreshold" type="number" min="0" value="${esc(s.freeShippingThreshold)}"></label>
          <label>Shipping fee (₹)<input name="shippingFee" type="number" min="0" value="${esc(s.shippingFee)}"></label>
          <label>COD max order limit (₹)<input name="codMaxAmount" type="number" min="0" value="${esc(s.codMaxAmount ?? 10000)}"></label>
          <label>Default GST / Tax % (when enabled)<input name="defaultTaxRate" type="number" min="0" max="28" step="0.1" value="${esc(s.defaultTaxRate ?? 0)}"></label>
          <label class="wide">Serviceable PIN codes (comma-separated, e.g. 560001, 560* — leave blank for all 6-digit PINs)<input name="serviceablePincodes" value="${esc((s.serviceablePincodes || []).join(', '))}"></label>
          <label>Dispatch rule text<input name="dispatchRuleText" value="${esc(s.dispatchRuleText || '')}"></label>
          <label>Estimated delivery copy<input name="estimatedDeliveryText" value="${esc(s.estimatedDeliveryText || '')}"></label>
          <div class="wide" style="display:flex;gap:18px;flex-wrap:wrap">
            <label class="inline-check"><input type="checkbox" name="codEnabled" ${s.codEnabled !== false ? 'checked' : ''}> Enable Cash on Delivery</label>
            <label class="inline-check"><input type="checkbox" name="manualUpiEnabled" ${s.manualUpiEnabled ? 'checked' : ''}> Enable Manual UPI</label>
            <label class="inline-check"><input type="checkbox" name="taxEnabled" ${s.taxEnabled ? 'checked' : ''}> Enable Tax Calculation</label>
          </div>
          <label class="wide">Hero headline<input name="heroTitle" value="${esc(s.heroTitle || '')}"></label>
          <label class="wide">Hero subtitle<textarea name="heroSubtitle" rows="2">${esc(s.heroSubtitle || '')}</textarea></label>
          <label class="wide">Our Story text<textarea name="storyText" rows="3">${esc(s.storyText || '')}</textarea></label>
          <label class="wide">Shipping policy<textarea name="policyShipping" rows="2">${esc(s.policies?.shipping || '')}</textarea></label>
          <label class="wide">Returns &amp; refunds policy<textarea name="policyReturns" rows="2">${esc(s.policies?.returns || '')}</textarea></label>
          <label class="wide">Cancellation policy<textarea name="policyCancellation" rows="2">${esc(s.policies?.cancellation || '')}</textarea></label>
          <label class="wide">Privacy policy<textarea name="policyPrivacy" rows="2">${esc(s.policies?.privacy || '')}</textarea></label>
          <label class="wide">Terms &amp; conditions<textarea name="policyTerms" rows="2">${esc(s.policies?.terms || '')}</textarea></label>
          <div class="wide" style="display:flex;gap:16px;flex-wrap:wrap;background:#faf7f2;padding:12px;border-radius:4px">
            <label class="inline-check"><input type="checkbox" name="contactVerified" ${s.verifiedFlags?.contactVerified ? 'checked' : ''}> Contact details verified</label>
            <label class="inline-check"><input type="checkbox" name="addressVerified" ${s.verifiedFlags?.addressVerified ? 'checked' : ''}> Address verified</label>
            <label class="inline-check"><input type="checkbox" name="catalogueVerified" ${s.verifiedFlags?.catalogueVerified ? 'checked' : ''}> Catalogue verified</label>
            <label class="inline-check"><input type="checkbox" name="policiesVerified" ${s.verifiedFlags?.policiesVerified ? 'checked' : ''}> Legal policies approved</label>
            <label class="inline-check"><input type="checkbox" name="storyVerified" ${s.storyVerified ? 'checked' : ''}> Brand story approved</label>
          </div>
          <div class="wide">
            <button class="btn btn-maroon" type="submit">Save store settings →</button>
            <span id="settingsFeedback" class="form-feedback"></span>
          </div>
        </form>
      </div>
    `;

    $('#settingsForm').addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.currentTarget;
      const body = {
        storeName: f.storeName.value,
        sellerLegalName: f.sellerLegalName.value,
        phone: f.phone.value,
        email: f.email.value,
        whatsappNumber: f.whatsappNumber.value,
        businessHours: f.businessHours.value,
        address: f.address.value,
        upiId: f.upiId.value,
        gstNumber: f.gstNumber.value,
        freeShippingThreshold: Number(f.freeShippingThreshold.value),
        shippingFee: Number(f.shippingFee.value),
        codMaxAmount: Number(f.codMaxAmount.value),
        defaultTaxRate: Number(f.defaultTaxRate.value),
        serviceablePincodes: f.serviceablePincodes.value,
        dispatchRuleText: f.dispatchRuleText.value,
        estimatedDeliveryText: f.estimatedDeliveryText.value,
        codEnabled: f.codEnabled.checked,
        manualUpiEnabled: f.manualUpiEnabled.checked,
        taxEnabled: f.taxEnabled.checked,
        heroTitle: f.heroTitle.value,
        heroSubtitle: f.heroSubtitle.value,
        storyText: f.storyText.value,
        storyVerified: f.storyVerified.checked,
        policies: {
          shipping: f.policyShipping.value,
          returns: f.policyReturns.value,
          cancellation: f.policyCancellation.value,
          privacy: f.policyPrivacy.value,
          terms: f.policyTerms.value
        },
        verifiedFlags: {
          contactVerified: f.contactVerified.checked,
          addressVerified: f.addressVerified.checked,
          catalogueVerified: f.catalogueVerified.checked,
          policiesVerified: f.policiesVerified.checked
        }
      };
      try {
        await api('/api/admin/settings', { method: 'PATCH', body: JSON.stringify(body) });
        $('#settingsFeedback').textContent = 'Settings saved and storefront updated.';
        loadConfig();
      } catch (error) {
        $('#settingsFeedback').textContent = error.message;
      }
    });
  }

  function ordersTable(orders, editable) {
    if (!orders.length) return '<div class="admin-empty">No orders found.</div>';
    return `
      <table class="admin-table">
        <thead><tr><th>Order</th><th>Customer</th><th>Date</th><th>Total</th><th>Payment</th><th>Status</th>${editable ? '<th>Details</th>' : ''}</tr></thead>
        <tbody>
          ${orders.map(o => `
            <tr>
              <td><strong>${esc(o.orderNumber)}</strong><br><small>${o.items.length} item(s) · ${esc(o.paymentMethod)}</small></td>
              <td>${esc(o.customer?.name || '—')}<br><small>${esc(o.customer?.phone || '')}</small></td>
              <td>${new Date(o.createdAt).toLocaleDateString('en-IN')}</td>
              <td><strong>${currency(o.total)}</strong></td>
              <td>${editable
                ? `<select class="payment-status" data-id="${esc(o.id)}">${['Pending', 'Pending Verification', 'Paid', 'Failed', 'Refunded'].map(s => `<option ${o.paymentStatus === s ? 'selected' : ''}>${s}</option>`).join('')}</select>`
                : esc(o.paymentStatus)}</td>
              <td>${editable
                ? `<select class="order-status" data-id="${esc(o.id)}">${['Placed', 'Confirmed', 'Processing', 'Packed', 'Shipped', 'Delivered', 'Cancelled', 'Refunded'].map(s => `<option ${o.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select>`
                : `<span class="status-pill">${esc(o.status)}</span>`}</td>
              ${editable ? `<td><button type="button" class="view-order-btn" data-id="${esc(o.id)}">Manage / Slip</button></td>` : ''}
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  function productTable(products, archived) {
    if (!products.length) return `<div class="admin-empty">No ${archived ? 'archived' : 'active'} products found.</div>`;
    return `
      <table class="admin-table">
        <thead><tr><th>Product</th><th>SKU</th><th>Category</th><th>Price</th><th>Stock</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>
          ${products.map(p => `
            <tr>
              <td><strong>${esc(p.name)}</strong> ${p.isSampleData ? '<span class="status-pill">Sample</span>' : ''} ${(!p.images || !p.images.length) ? '<span class="status-pill warn">IMAGE REQUIRED</span>' : '<span class="status-pill ok">Photo Ready</span>'}</td>
              <td><small>${esc(p.sku || '—')}</small></td>
              <td>${esc(categoryById(p.categoryId).name)}</td>
              <td>${currency(p.price)}</td>
              <td><span class="status-pill ${p.stock <= (p.lowStockThreshold ?? 5) ? 'warn' : 'ok'}">${p.stock}</span></td>
              <td>${esc(p.status || 'active')}</td>
              <td>
                ${archived
                  ? `<button type="button" class="restore-product" data-id="${esc(p.id)}">Restore</button>`
                  : `<button type="button" class="edit-product" data-id="${esc(p.id)}">Edit</button> <button type="button" class="archive-product" data-id="${esc(p.id)}">Archive</button>`}
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  function enquiryTable(records, bulk) {
    if (!records.length) return '<div class="admin-empty">No records yet.</div>';
    return `
      <table class="admin-table">
        <thead><tr><th>Name / business</th><th>Contact</th><th>Details</th><th>Received</th><th>Status</th></tr></thead>
        <tbody>
          ${records.map(r => `
            <tr>
              <td>${esc(r.name)}<br><small>${esc(r.businessName || '')}</small></td>
              <td>${esc(r.email)}<br>${esc(r.phone || '')}</td>
              <td>${esc(bulk ? `${r.requirement || ''} ${r.quantity || ''} — ${r.message || ''}` : `${r.subject || ''} — ${r.message || ''}`)}</td>
              <td>${new Date(r.createdAt).toLocaleDateString('en-IN')}</td>
              <td>
                <select class="enquiry-status" data-id="${esc(r.id)}">
                  ${['New', 'Contacted', 'Quoted', 'Converted', 'Closed'].map(s => `<option ${r.status === s ? 'selected' : ''}>${s}</option>`).join('')}
                </select>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  async function updateOrder(id, changes) {
    try {
      await api(`/api/admin/orders/${id}`, { method: 'PATCH', body: JSON.stringify(changes) });
      showToast('Order updated.');
      renderAdminSection();
    } catch (e) {
      showToast(e.message);
    }
  }

  async function renderMarketAdmin(panel) {
    const data = await api('/api/admin/market-prices');
    const comp = data.comparison || [];
    const sources = data.sources || [];
    const history = data.history || [];

    const maxHist = Math.max(1, ...history.slice(0, 12).map(h => Math.max(h.oldPricePerKg, h.newPricePerKg)));

    panel.innerHTML = `
      <div class="admin-banner">
        <strong>Market Price Intelligence:</strong> ${esc(data.feedNotice)}
      </div>
      <div class="admin-panel">
        <h3>Add verified market reference observation</h3>
        <form id="marketEntryForm" class="admin-form">
          <label>Product
            <select name="productId" required>
              ${comp.map(p => `<option value="${esc(p.productId)}">${esc(p.name)} (${esc(p.sku)} · Current ₹${p.currentRetailPerKg}/kg)</option>`).join('')}
            </select>
          </label>
          <label>Market source
            <select name="sourceId">
              ${sources.map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}
            </select>
          </label>
          <label>Price type
            <select name="priceType"><option value="retail">Retail</option><option value="wholesale">Wholesale</option></select>
          </label>
          <label>Data freshness tag
            <select name="dataFreshness">
              ${(data.freshnessTypes || ['MANUALLY ENTERED PRICE', 'RECENT REFERENCE PRICE', 'STALE REFERENCE PRICE', 'LIVE SOURCE DATA']).map(f => `<option value="${esc(f)}">${esc(f)}</option>`).join('')}
            </select>
          </label>
          <label>Observed pack weight (kg)<input name="packWeightKg" type="number" step="0.01" min="0.05" value="0.5" required></label>
          <label>Observed offer/retail price (₹)<input name="observedPackPrice" type="number" step="0.01" min="1" required placeholder="e.g. 549"></label>
          <label>MRP (₹, optional)<input name="mrp" type="number" step="0.01" min="0" placeholder="e.g. 845"></label>
          <label>Grade / Origin<input name="grade" placeholder="Optional grade"></label>
          <div class="wide">
            <button type="submit" class="btn btn-maroon">Log verified reference price →</button>
            <span id="marketEntryMsg" class="form-feedback"></span>
          </div>
        </form>
      </div>

      <div class="admin-panel">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px">
          <h3 style="margin:0">Bulk CSV Market Price Import</h3>
          <button type="button" class="btn btn-outline btn-sm" id="dlMarketTemplateBtn">Download CSV Template ↓</button>
        </div>
        <textarea id="marketCsvText" rows="3" style="width:100%;padding:8px;border:1px solid var(--line);font-size:12px" placeholder="Paste CSV rows matching template headers (sku,sourceName,sourceUrl,priceType,variety,grade,origin,packSizeLabel,packWeightKg,mrp,observedPackPrice,availability,dataFreshness)"></textarea>
        <button type="button" class="btn btn-dark btn-sm" id="importMarketCsvBtn" style="margin-top:8px">Import Market CSV →</button>
        <span id="marketCsvFb" class="form-feedback"></span>
      </div>

      <div class="admin-panel">
        <h3>Product-wise market comparison (Min / Median / Avg / Max) &amp; admin price approval</h3>
        <table class="admin-table">
          <thead>
            <tr>
              <th>Product</th><th>Dakshayini ₹/kg</th><th>Retail Market (Min / Med / Avg / Max)</th><th>Wholesale Market</th><th>Freshness &amp; Last Verified</th><th>Approve New ₹/kg</th>
            </tr>
          </thead>
          <tbody>
            ${comp.slice(0, 50).map(row => `
              <tr>
                <td><strong>${esc(row.name)}</strong><br><small>${esc(row.sku)}</small></td>
                <td>Retail: <strong>₹${row.currentRetailPerKg}</strong><br><small>Wholesale: ₹${row.currentWholesalePerKg}</small></td>
                <td>${row.retailStats ? `₹${row.retailStats.min} / <strong>₹${row.retailStats.median}</strong> / ₹${row.retailStats.avg} / ₹${row.retailStats.max}` : '—'}</td>
                <td>${row.wholesaleStats ? `₹${row.wholesaleStats.min} / <strong>₹${row.wholesaleStats.median}</strong> / ₹${row.wholesaleStats.avg} / ₹${row.wholesaleStats.max}` : '—'}</td>
                <td><small>${esc(row.referenceLabel)}</small></td>
                <td>
                  ${isAdminOrOwner() ? `
                    <div style="display:flex;gap:4px;align-items:center">
                      <input type="number" min="1" step="1" class="approve-kg-input" data-pid="${esc(row.productId)}" value="${row.retailStats ? Math.round(row.retailStats.median) : row.currentRetailPerKg}" style="width:76px">
                      <button type="button" class="approve-kg-btn" data-pid="${esc(row.productId)}">Approve</button>
                    </div>
                  ` : '<small>Admin only</small>'}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>

      <div class="admin-panel">
        <h3>Approved Price Change Trend &amp; History</h3>
        ${history.length ? `
          <div class="chart-box">
            ${history.slice(0, 10).map(h => `
              <div class="bar-row">
                <span>${esc(h.productName)}</span>
                <div class="bar-track"><div class="bar-fill" style="width:${Math.round((h.newPricePerKg / maxHist) * 100)}%"></div></div>
                <strong>₹${h.oldPricePerKg} → ₹${h.newPricePerKg}</strong>
              </div>
            `).join('')}
          </div>
        ` : '<div class="admin-empty">No approved price adjustments recorded yet.</div>'}
      </div>
    `;

    $('#marketEntryForm').addEventListener('submit', async e => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(e.currentTarget).entries());
      body.packWeightKg = Number(body.packWeightKg);
      body.observedPackPrice = Number(body.observedPackPrice);
      body.mrp = Number(body.mrp || 0);
      try {
        await api('/api/admin/market-prices/entries', { method: 'POST', body: JSON.stringify(body) });
        showToast('Market reference logged.');
        renderMarketAdmin(panel);
      } catch (err) {
        $('#marketEntryMsg').textContent = err.message;
      }
    });

    $('#dlMarketTemplateBtn').addEventListener('click', () => downloadAuthedFile('/api/admin/market-prices/template.csv', 'market-prices-import-template.csv'));
    $('#importMarketCsvBtn').addEventListener('click', async () => {
      try {
        const res = await api('/api/admin/market-prices/import', { method: 'POST', body: JSON.stringify({ csvText: $('#marketCsvText').value }) });
        showToast(res.message);
        renderMarketAdmin(panel);
      } catch (err) { $('#marketCsvFb').textContent = err.message; }
    });

    $$('.approve-kg-btn').forEach(btn => btn.addEventListener('click', async () => {
      const pid = btn.dataset.pid;
      const input = panel.querySelector(`.approve-kg-input[data-pid="${pid}"]`);
      const newPricePerKg = Number(input?.value || 0);
      if (!confirm(`Approve ₹${newPricePerKg}/kg and recalculate all 100g–5kg pack variants?`)) return;
      try {
        await api('/api/admin/market-prices/approve-price', {
          method: 'POST',
          body: JSON.stringify({ productId: pid, newPricePerKg, reason: 'Approved in Market Price Dashboard' })
        });
        showToast('Selling price updated across all pack sizes.');
        loadProducts();
        renderMarketAdmin(panel);
      } catch (err) {
        showToast(err.message);
      }
    }));
  }

  async function renderB2BAdmin(panel) {
    const [quotations, wholesaleUsers, notifications] = await Promise.all([
      api('/api/b2b/admin/quotations'),
      api('/api/admin/customers?role=wholesale'),
      api('/api/admin/notifications')
    ]);

    panel.innerHTML = `
      <div class="admin-panel">
        <h3>Wholesale buyer accounts (${wholesaleUsers.length})</h3>
        ${wholesaleUsers.length ? `
          <table class="admin-table">
            <thead><tr><th>Company</th><th>Contact</th><th>GSTIN</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              ${wholesaleUsers.map(u => `
                <tr>
                  <td><strong>${esc(u.businessProfile?.companyName || u.name)}</strong><br><small>${esc(u.businessProfile?.businessType || '')}</small></td>
                  <td>${esc(u.name)}<br><small>${esc(u.email)} · ${esc(u.phone)}</small></td>
                  <td>${esc(u.businessProfile?.gstin || '—')}</td>
                  <td><span class="status-pill ${u.businessProfile?.approved ? 'ok' : ''}">${u.businessProfile?.approved ? 'Verified' : 'Pending'}</span></td>
                  <td><button type="button" class="toggle-b2b-user" data-id="${esc(u.id)}" data-app="${Boolean(u.businessProfile?.approved)}">${u.businessProfile?.approved ? 'Revoke' : 'Approve'}</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        ` : '<div class="admin-empty">No wholesale buyer accounts registered yet.</div>'}
      </div>

      <div class="admin-panel">
        <h3>Wholesale quotations (${quotations.length})</h3>
        ${quotations.length ? `
          <table class="admin-table">
            <thead><tr><th>Quotation #</th><th>Company</th><th>Items</th><th>Estimated</th><th>Status</th></tr></thead>
            <tbody>
              ${quotations.map(q => `
                <tr>
                  <td><strong>${esc(q.quotationNumber)}</strong><br><small>${new Date(q.createdAt).toLocaleDateString('en-IN')}</small></td>
                  <td>${esc(q.companyName)}<br><small>${esc(q.contactName)} · ${esc(q.phone)}</small></td>
                  <td><small>${q.items.map(i => `${esc(i.name)} (${i.quantityKg}kg)`).join(', ')}</small></td>
                  <td><strong>${currency(q.totalEstimated)}</strong></td>
                  <td>
                    <select class="b2b-quote-status" data-id="${esc(q.id)}">
                      ${['Requested', 'Quoted', 'Approved', 'Converted', 'Rejected'].map(s => `<option ${q.status === s ? 'selected' : ''}>${s}</option>`).join('')}
                    </select>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        ` : '<div class="admin-empty">No wholesale quotations submitted yet.</div>'}
      </div>

      <div class="admin-panel">
        <h3>Order notification log (${notifications.length})</h3>
        ${notifications.length ? `
          <table class="admin-table">
            <thead><tr><th>Time</th><th>Channel</th><th>Recipient</th><th>Subject</th><th>Status</th></tr></thead>
            <tbody>
              ${notifications.slice(0, 20).map(n => `<tr><td>${new Date(n.createdAt).toLocaleString('en-IN')}</td><td>${esc(n.channel)}</td><td>${esc(n.recipient)}</td><td>${esc(n.subject)}</td><td><span class="status-pill">${esc(n.status)}</span></td></tr>`).join('')}
            </tbody>
          </table>
        ` : '<div class="admin-empty">No notification events logged yet.</div>'}
      </div>
    `;

    $$('.toggle-b2b-user').forEach(btn => btn.addEventListener('click', async () => {
      await api(`/api/b2b/admin/wholesale-users/${btn.dataset.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ approved: btn.dataset.app !== 'true' })
      });
      showToast('Wholesale buyer status updated.');
      renderB2BAdmin(panel);
    }));

    $$('.b2b-quote-status').forEach(sel => sel.addEventListener('change', async () => {
      await api(`/api/b2b/admin/quotations/${sel.dataset.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: sel.value })
      });
      showToast('Quotation status updated.');
      renderB2BAdmin(panel);
    }));
  }

  async function downloadAuthedFile(url, filename) {
    const headers = {};
    if (state.token) headers.Authorization = `Bearer ${state.token}`;
    const res = await fetch(url, { credentials: 'same-origin', headers });
    if (!res.ok) { showToast('Download failed.'); return; }
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function optimiseFileToWebp(file, maxDim = 1400) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read file.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => resolve({ originalName: file.name, dataUrl: reader.result });
        img.onload = () => {
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          const webp = canvas.toDataURL('image/webp', 0.86);
          resolve({ originalName: file.name.replace(/\.[^.]+$/, '.webp'), dataUrl: webp.startsWith('data:image/webp') ? webp : reader.result });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function renderMediaAdmin(panel) {
    const [mediaData, products] = await Promise.all([
      api('/api/admin/media'),
      api('/api/admin/products')
    ]);
    const items = mediaData.items || [];
    const roles = mediaData.roles || [];
    const rightsSources = mediaData.rightsSources || [];
    const missing = mediaData.productsMissingImages || [];

    panel.innerHTML = `
      <div class="admin-banner">
        <strong>Authorised Product &amp; Brand Media Policy:</strong> Upload only Dakshayini original, supplier-authorised, or licensed photographs.
        <strong>${missing.length}</strong> active product(s) currently have <code>IMAGE REQUIRED</code> status.
      </div>

      <div class="admin-panel">
        <h3>Upload &amp; Optimise Images (Drag &amp; Drop · Auto WebP)</h3>
        <div class="admin-form" style="margin-bottom:12px">
          <label>Default Image Role
            <select id="mlRole">${roles.map(r => `<option value="${esc(r)}">${esc(r)}</option>`).join('')}</select>
          </label>
          <label>Source &amp; Rights Classification
            <select id="mlSource">${rightsSources.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('')}</select>
          </label>
          <label>Assign to Product SKU (optional)
            <select id="mlSku">
              <option value="">— Unassigned / General —</option>
              ${products.filter(p => p.active).map(p => `<option value="${esc(p.sku)}">${esc(p.sku)} · ${esc(p.name)}</option>`).join('')}
            </select>
          </label>
          <label>Assign to Category (for CATEGORY IMAGE)
            <select id="mlCat">
              <option value="">— None —</option>
              ${state.categories.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}
            </select>
          </label>
          <label>Alt text (accessibility &amp; SEO)<input id="mlAlt" placeholder="e.g. Dakshayini California Almonds 500g pouch"></label>
          <label>Rights / Licence note<input id="mlRights" value="Original Dakshayini studio photo"></label>
        </div>
        <div id="mediaDropzone" class="media-dropzone" tabindex="0">
          <strong>Drag &amp; drop multiple JPEG / PNG / WEBP photos here, or click to browse</strong>
          <p style="font-size:12px;color:var(--muted);margin:6px 0 0">Automatically converts &amp; optimises images to WebP (max 1400px, 2 MB limit per file).</p>
          <input id="mlFileInput" type="file" multiple accept="image/jpeg,image/png,image/webp" class="hidden">
        </div>
        <div id="mlUploadFb" class="form-feedback"></div>
      </div>

      <div class="admin-panel">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px">
          <h3 style="margin:0">CSV SKU-to-Image Mapping</h3>
          <button type="button" class="btn btn-outline btn-sm" id="dlMediaCsvBtn">Download Mapping CSV Template ↓</button>
        </div>
        <textarea id="mediaCsvInput" rows="3" style="width:100%;padding:8px;border:1px solid var(--line);font-size:12px" placeholder="filename,sku,role,altText,sourceType,rightsInfo"></textarea>
        <button type="button" class="btn btn-dark btn-sm" id="applyMediaCsvBtn" style="margin-top:8px">Assign Uploaded Filenames to SKUs →</button>
        <span id="mediaCsvFb" class="form-feedback"></span>
      </div>

      <div class="admin-panel">
        <h3>Media Library (${items.length} file(s))</h3>
        ${items.length ? `
          <div class="media-grid">
            ${items.map(m => `
              <div class="media-card">
                <div class="media-thumb"><img src="${esc(m.url)}" alt="${esc(m.altText || m.originalName)}"></div>
                <div class="media-body">
                  <strong>${esc(m.originalName)}</strong>
                  <span class="status-pill">${esc(m.role)}</span>
                  <div style="color:var(--muted)">SKU: <strong>${esc(m.assignedSku || '—')}</strong>${m.assignedCategoryId ? ` · Cat: ${esc(m.assignedCategoryId)}` : ''}</div>
                  <div style="color:var(--muted)">${esc(m.sourceType)} · ${Math.round((m.sizeBytes || 0) / 1024)} KB</div>
                  <div style="display:flex;gap:6px;margin-top:4px;flex-wrap:wrap">
                    <button type="button" class="btn btn-outline btn-sm edit-media-btn" data-mid="${esc(m.id)}">Crop / Edit</button>
                    ${isAdminOrOwner() ? `<button type="button" class="btn btn-danger btn-sm del-media-btn" data-mid="${esc(m.id)}">Delete</button>` : ''}
                  </div>
                </div>
              </div>
            `).join('')}
          </div>
        ` : '<div class="admin-empty">No authorised photographs uploaded yet.</div>'}
      </div>

      <div class="admin-panel">
        <h3>Products Marked IMAGE REQUIRED (${missing.length})</h3>
        <p style="font-size:12px;color:var(--muted)">${missing.slice(0, 35).map(p => `<code>${esc(p.sku)}</code> (${esc(p.name)})`).join(' · ')}${missing.length > 35 ? ` … and ${missing.length - 35} more` : ''}</p>
      </div>
    `;

    const dz = $('#mediaDropzone');
    const fi = $('#mlFileInput');
    dz.addEventListener('click', () => fi.click());
    dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('dragover'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
    dz.addEventListener('drop', e => {
      e.preventDefault();
      dz.classList.remove('dragover');
      handleBatchUpload(e.dataTransfer.files);
    });
    fi.addEventListener('change', () => handleBatchUpload(fi.files));

    async function handleBatchUpload(fileList) {
      const files = [...(fileList || [])].slice(0, 20);
      if (!files.length) return;
      $('#mlUploadFb').textContent = `Optimising ${files.length} image(s) to WebP and uploading…`;
      try {
        const prepared = await Promise.all(files.map(f => optimiseFileToWebp(f)));
        const payload = {
          files: prepared.map(p => ({
            originalName: p.originalName,
            dataUrl: p.dataUrl,
            role: $('#mlRole').value,
            sourceType: $('#mlSource').value,
            rightsInfo: $('#mlRights').value,
            altText: $('#mlAlt').value,
            assignedSku: $('#mlSku').value,
            assignedCategoryId: $('#mlCat').value
          }))
        };
        const res = await api('/api/admin/media/upload', { method: 'POST', body: JSON.stringify(payload) });
        showToast(`Uploaded ${res.count} image(s)!`);
        await loadConfig();
        await loadProducts();
        renderMediaAdmin(panel);
      } catch (err) {
        $('#mlUploadFb').textContent = err.message;
      }
    }

    $('#dlMediaCsvBtn').addEventListener('click', () => downloadAuthedFile('/api/admin/media/template.csv', 'media-sku-mapping-template.csv'));
    $('#applyMediaCsvBtn').addEventListener('click', async () => {
      try {
        const res = await api('/api/admin/media/assign-csv', { method: 'POST', body: JSON.stringify({ csvText: $('#mediaCsvInput').value }) });
        showToast(res.message);
        await loadConfig();
        await loadProducts();
        renderMediaAdmin(panel);
      } catch (err) { $('#mediaCsvFb').textContent = err.message; }
    });

    $$('.edit-media-btn').forEach(btn => btn.addEventListener('click', () => {
      const item = items.find(x => x.id === btn.dataset.mid);
      if (item) openMediaEditorModal(item, roles, rightsSources, products, panel);
    }));

    $$('.del-media-btn').forEach(btn => btn.addEventListener('click', async () => {
      if (!confirm('Delete this image permanently from Media Library?')) return;
      await api(`/api/admin/media/${btn.dataset.mid}`, { method: 'DELETE' });
      showToast('Media deleted.');
      await loadConfig();
      await loadProducts();
      renderMediaAdmin(panel);
    }));
  }

  function openMediaEditorModal(item, roles, rightsSources, products, panel) {
    let rotation = 0;
    let cropMode = 'full';
    let brightness = 100;
    let editedDataUrl = '';

    showModal(`
      <span class="eyebrow dark-eyebrow">IMAGE EDITOR &amp; ASSIGNMENT</span>
      <h2 id="modalHeading">${esc(item.originalName)}</h2>
      <div class="crop-canvas-wrap"><canvas id="cropCanvas" style="max-width:100%;max-height:280px"></canvas></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
        <button type="button" class="btn btn-outline btn-sm" id="rotBtn">Rotate 90°</button>
        <button type="button" class="btn btn-outline btn-sm" id="cropSqBtn">Crop 1:1 Square</button>
        <button type="button" class="btn btn-outline btn-sm" id="cropFullBtn">Reset Full</button>
        <label style="margin:0;display:flex;align-items:center;gap:6px">Brightness <input id="brightRange" type="range" min="70" max="130" value="100" style="width:90px;margin:0"></label>
      </div>
      <form id="mediaEditForm" class="admin-form">
        <label>Role<select name="role">${roles.map(r => `<option ${item.role === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></label>
        <label>Source &amp; Rights<select name="sourceType">${rightsSources.map(s => `<option ${item.sourceType === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>
        <label>Assign to SKU<select name="assignedSku"><option value="">— Unassigned —</option>${products.filter(p => p.active).map(p => `<option value="${esc(p.sku)}" ${item.assignedSku === p.sku ? 'selected' : ''}>${esc(p.sku)} · ${esc(p.name)}</option>`).join('')}</select></label>
        <label>Assign to Category<select name="assignedCategoryId"><option value="">— None —</option>${state.categories.map(c => `<option value="${esc(c.id)}" ${item.assignedCategoryId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
        <label class="wide">Alt text<input name="altText" value="${esc(item.altText || '')}"></label>
        <label class="wide">Rights note<input name="rightsInfo" value="${esc(item.rightsInfo || '')}"></label>
        <label class="wide">Replace image file (optional)<input type="file" id="replaceFile" accept="image/jpeg,image/png,image/webp"></label>
        <div class="wide"><button type="submit" class="btn btn-maroon">Save Image Changes →</button></div>
      </form>
    `, true);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    const redraw = () => {
      const canvas = $('#cropCanvas');
      if (!canvas || !img.width) return;
      const ctx = canvas.getContext('2d');
      const side = Math.min(img.width, img.height);
      const sx = cropMode === 'square' ? (img.width - side) / 2 : 0;
      const sy = cropMode === 'square' ? (img.height - side) / 2 : 0;
      const sw = cropMode === 'square' ? side : img.width;
      const sh = cropMode === 'square' ? side : img.height;
      const rotSwap = rotation % 180 !== 0;
      canvas.width = rotSwap ? sh : sw;
      canvas.height = rotSwap ? sw : sh;
      ctx.save();
      ctx.filter = `brightness(${brightness}%)`;
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.drawImage(img, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);
      ctx.restore();
      editedDataUrl = canvas.toDataURL('image/webp', 0.86);
    };
    img.onload = redraw;
    img.src = item.url;

    $('#rotBtn').addEventListener('click', () => { rotation = (rotation + 90) % 360; redraw(); });
    $('#cropSqBtn').addEventListener('click', () => { cropMode = 'square'; redraw(); });
    $('#cropFullBtn').addEventListener('click', () => { cropMode = 'full'; rotation = 0; brightness = 100; $('#brightRange').value = 100; redraw(); });
    $('#brightRange').addEventListener('input', e => { brightness = Number(e.target.value); redraw(); });
    $('#replaceFile').addEventListener('change', async e => {
      const f = e.target.files?.[0];
      if (!f) return;
      const opt = await optimiseFileToWebp(f);
      img.src = opt.dataUrl;
    });

    $('#mediaEditForm').addEventListener('submit', async e => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(e.currentTarget).entries());
      if (rotation !== 0 || cropMode !== 'full' || brightness !== 100 || $('#replaceFile').files?.length) {
        body.dataUrl = editedDataUrl;
      }
      await api(`/api/admin/media/${item.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      closeModal();
      showToast('Media updated.');
      await loadConfig();
      await loadProducts();
      renderMediaAdmin(panel);
    });
  }

  async function renderCategoriesAdmin(panel) {
    const categories = await api('/api/admin/categories');
    panel.innerHTML = `
      <div class="admin-panel">
        <h3>Create Category</h3>
        <form id="catForm" class="admin-form">
          <label>Category name<input name="name" required placeholder="e.g. Roasted Snacks"></label>
          <label>Monogram code (3 chars)<input name="code" maxlength="6" placeholder="RSN"></label>
          <label class="wide">Description<input name="description" placeholder="Short category summary"></label>
          <div class="wide"><button type="submit" class="btn btn-maroon">Add category →</button><span id="catErr" class="modal-error"></span></div>
        </form>
      </div>
      <div class="admin-panel">
        <h3>Store Categories (${categories.length})</h3>
        <table class="admin-table">
          <thead><tr><th>Code</th><th>Name</th><th>Slug ID</th><th>Image</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            ${categories.map(c => `
              <tr>
                <td><strong>${esc(c.code || c.icon)}</strong></td>
                <td>${esc(c.name)}<br><small>${esc(c.description || '')}</small></td>
                <td><code>${esc(c.id)}</code></td>
                <td>${c.imageUrl ? `<img src="${esc(c.imageUrl)}" alt="" style="width:42px;height:42px;object-fit:cover;border-radius:3px">` : '<span class="status-pill warn">IMAGE REQUIRED</span>'}</td>
                <td><span class="status-pill ${c.active !== false ? 'ok' : ''}">${c.active !== false ? 'Active' : 'Hidden'}</span></td>
                <td>
                  ${isAdminOrOwner() ? `<button type="button" class="toggle-cat-btn" data-id="${esc(c.id)}" data-active="${c.active !== false}">${c.active !== false ? 'Hide' : 'Show'}</button>` : '—'}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
    $('#catForm').addEventListener('submit', async e => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(e.currentTarget).entries());
      try {
        await api('/api/admin/categories', { method: 'POST', body: JSON.stringify(body) });
        showToast('Category added.');
        await loadConfig();
        renderCategoriesAdmin(panel);
      } catch (err) { $('#catErr').textContent = err.message; }
    });
    $$('.toggle-cat-btn').forEach(btn => btn.addEventListener('click', async () => {
      await api(`/api/admin/categories/${btn.dataset.id}`, { method: 'PATCH', body: JSON.stringify({ active: btn.dataset.active !== 'true' }) });
      await loadConfig();
      renderCategoriesAdmin(panel);
    }));
  }

  async function renderGiftBoxesAdmin(panel) {
    const products = await api('/api/admin/products');
    const giftBoxes = products.filter(p => p.categoryId === 'gift-boxes' && p.active);
    panel.innerHTML = `
      <div class="admin-panel">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px">
          <h3 style="margin:0">Gift Boxes &amp; Hampers (${giftBoxes.length})</h3>
          <button type="button" class="btn btn-maroon btn-sm" id="newGiftBoxBtn">+ Add Gift Box</button>
        </div>
        <p style="font-size:12px;color:var(--muted)">Manage festive hampers, wedding boxes, and corporate gift assortments. Assign photos in Media Library using role <code>GIFT BOX IMAGE</code>.</p>
        ${productTable(giftBoxes, false)}
      </div>
    `;
    $('#newGiftBoxBtn').addEventListener('click', () => {
      state.editingProduct = { categoryId: 'gift-boxes', name: '', pricePerKg: 1499, wholesalePricePerKg: 1180 };
      state.adminSection = 'products';
      renderAdmin();
    });
    $$('.edit-product').forEach(btn => btn.addEventListener('click', () => {
      state.editingProduct = products.find(p => p.id === btn.dataset.id);
      state.adminSection = 'products';
      renderAdmin();
    }));
  }

  window.renderAdmin = renderAdmin;
})();
