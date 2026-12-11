const express = require('express');
const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');
const {
  IMAGE_ROLES,
  IMAGE_RIGHTS_SOURCES,
  uid,
  now,
  clean,
  getConfig
} = require('../config');
const { storeManager } = require('../db/store');
const { requireAuth, requireStaff, requireAdmin } = require('../middleware/auth');
const { AppError, asyncRoute, detectImageType, safeUploadFilename } = require('../middleware/security');

function parseSimpleCsv(csvText) {
  const lines = String(csvText || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map(h => h.replace(/^"|"$/g, '').trim());
  return lines.slice(1).map(line => {
    const cols = line.split(',').map(c => c.replace(/^"|"$/g, '').trim());
    const obj = {};
    headers.forEach((h, i) => { obj[h] = cols[i] || ''; });
    return obj;
  });
}

function syncMediaBindings() {
  const store = storeManager.store;
  const mediaList = store.mediaLibrary || [];

  // Reset product media/images from Media Library when mediaLibrary manages them, preserving manually added https:// URLs
  for (const prod of store.products) {
    const prodMedia = mediaList.filter(m =>
      m.assignedSku &&
      m.assignedSku.toUpperCase() === String(prod.sku || '').toUpperCase() &&
      ['PRIMARY PRODUCT IMAGE', 'PRODUCT GALLERY', 'PRODUCT PACKAGING', 'NUTRITION LABEL', 'GIFT BOX IMAGE'].includes(m.role)
    );

    // Primary first, then gallery/gift-box, packaging, nutrition
    const roleOrder = {
      'PRIMARY PRODUCT IMAGE': 0,
      'GIFT BOX IMAGE': 1,
      'PRODUCT GALLERY': 2,
      'PRODUCT PACKAGING': 3,
      'NUTRITION LABEL': 4
    };
    prodMedia.sort((a, b) => (roleOrder[a.role] ?? 9) - (roleOrder[b.role] ?? 9));

    const externalImages = (prod.images || []).filter(u => u.startsWith('http://') || u.startsWith('https://'));
    const mediaUrls = prodMedia.map(m => m.url);
    const mergedUrls = [...new Set([...mediaUrls, ...externalImages])].slice(0, 8);

    prod.media = prodMedia.map(m => ({
      id: m.id,
      url: m.url,
      role: m.role,
      altText: m.altText || prod.name,
      sourceType: m.sourceType,
      rightsInfo: m.rightsInfo
    }));
    prod.images = mergedUrls;
    prod.imageStatus = mergedUrls.length > 0 ? 'READY' : 'IMAGE_REQUIRED';
  }

  // Sync Category Images
  for (const cat of (store.categories || [])) {
    const catMedia = mediaList.find(m => m.role === 'CATEGORY IMAGE' && m.assignedCategoryId === cat.id);
    if (catMedia) {
      cat.imageUrl = catMedia.url;
      cat.altText = catMedia.altText || cat.name;
    } else if (cat.imageUrl && cat.imageUrl.startsWith('/uploads/')) {
      cat.imageUrl = '';
      cat.altText = '';
    }
  }

  // Sync Storefront Banners
  const findBanner = role => {
    const m = mediaList.find(x => x.role === role);
    return m ? { id: m.id, url: m.url, altText: m.altText || role, sourceType: m.sourceType } : null;
  };
  store.banners = {
    homepage: findBanner('HOMEPAGE BANNER'),
    promotional: findBanner('PROMOTIONAL BANNER'),
    brandStory: findBanner('BRAND STORY IMAGE'),
    giftBox: findBanner('GIFT BOX IMAGE')
  };
}

async function saveImageDataUrl(dataUrl) {
  const cfg = getConfig();
  const match = String(dataUrl || '').match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    throw new AppError(400, 'Upload must be a valid JPEG, PNG, or WEBP image.');
  }
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > 2 * 1024 * 1024) {
    throw new AppError(400, 'Image exceeds the 2 MB size limit.');
  }
  const detected = detectImageType(buffer);
  if (!detected) {
    throw new AppError(400, 'Invalid image file signature. Only JPEG, PNG, and WEBP are permitted.');
  }
  await fsp.mkdir(cfg.uploadsDir, { recursive: true });
  const filename = safeUploadFilename(detected.ext);
  await fsp.writeFile(path.join(cfg.uploadsDir, filename), buffer);
  return { filename, url: `/uploads/${filename}`, mime: detected.mime, sizeBytes: buffer.length, buffer };
}

function createMediaRouter() {
  const router = express.Router();
  router.use(requireAuth, requireStaff);

  router.get('/', (req, res) => {
    const role = clean(req.query.role || '', 50);
    const sku = clean(req.query.sku || '', 40).toUpperCase();
    const search = clean(req.query.search || '', 100).toLowerCase();

    const items = (storeManager.store.mediaLibrary || []).filter(m => {
      if (role && m.role !== role) return false;
      if (sku && String(m.assignedSku || '').toUpperCase() !== sku) return false;
      if (search) {
        const hay = `${m.originalName} ${m.filename} ${m.altText} ${m.assignedSku} ${m.role}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    const missingImages = storeManager.store.products
      .filter(p => p.active && (!p.images || !p.images.length))
      .map(p => ({ id: p.id, sku: p.sku, name: p.name, categoryId: p.categoryId }));

    res.json({
      items,
      roles: IMAGE_ROLES,
      rightsSources: IMAGE_RIGHTS_SOURCES,
      banners: storeManager.store.banners || {},
      productsMissingImages: missingImages
    });
  });

  router.post('/upload', asyncRoute(async (req, res) => {
    const filesIn = Array.isArray(req.body.files)
      ? req.body.files
      : (req.body.dataUrl ? [req.body] : []);

    if (!filesIn.length || filesIn.length > 20) {
      throw new AppError(400, 'Supply 1 to 20 image files to upload.');
    }

    const created = [];
    for (const f of filesIn) {
      const saved = await saveImageDataUrl(f.dataUrl);
      const role = IMAGE_ROLES.includes(f.role) ? f.role : 'PRIMARY PRODUCT IMAGE';
      const sourceType = IMAGE_RIGHTS_SOURCES.includes(f.sourceType) ? f.sourceType : 'Original Dakshayini Photo';
      const assignedSku = clean(f.assignedSku || '', 40).toUpperCase();
      const assignedCategoryId = clean(f.assignedCategoryId || '', 60);

      const entry = {
        id: uid(),
        filename: saved.filename,
        originalName: clean(f.originalName || f.filename || saved.filename, 140),
        url: saved.url,
        mime: saved.mime,
        sizeBytes: saved.sizeBytes,
        role,
        altText: clean(f.altText || '', 180),
        sourceType,
        rightsInfo: clean(f.rightsInfo || 'Owner-verified authorised photograph', 240),
        assignedSku,
        assignedCategoryId,
        uploadedBy: req.user.email,
        createdAt: now(),
        updatedAt: now()
      };
      storeManager.store.mediaLibrary.unshift(entry);
      if (storeManager.pgRepo && saved.buffer) {
        await storeManager.pgRepo.saveMediaBinary(entry, saved.buffer);
      }
      created.push(entry);
    }

    syncMediaBindings();
    storeManager.recordAudit({
      actor: req.user,
      action: 'media.upload_batch',
      entityType: 'media',
      entityId: created[0].id,
      summary: `Uploaded ${created.length} authorised image(s) to Media Library`
    });
    await storeManager.save();
    res.status(201).json({ uploaded: created, count: created.length });
  }));

  router.patch('/:id', asyncRoute(async (req, res) => {
    const item = (storeManager.store.mediaLibrary || []).find(m => m.id === req.params.id);
    if (!item) throw new AppError(404, 'Media item not found.');

    if (req.body.dataUrl) {
      const cfg = getConfig();
      const oldPath = path.join(cfg.uploadsDir, item.filename);
      const saved = await saveImageDataUrl(req.body.dataUrl);
      item.filename = saved.filename;
      item.url = saved.url;
      item.mime = saved.mime;
      item.sizeBytes = saved.sizeBytes;
      if (storeManager.pgRepo && saved.buffer) {
        await storeManager.pgRepo.saveMediaBinary(item, saved.buffer);
      }
      if (fs.existsSync(oldPath)) {
        await fsp.unlink(oldPath).catch(() => {});
      }
    }

    if (req.body.role && IMAGE_ROLES.includes(req.body.role)) item.role = req.body.role;
    if (req.body.sourceType && IMAGE_RIGHTS_SOURCES.includes(req.body.sourceType)) item.sourceType = req.body.sourceType;
    if (req.body.altText !== undefined) item.altText = clean(req.body.altText, 180);
    if (req.body.rightsInfo !== undefined) item.rightsInfo = clean(req.body.rightsInfo, 240);
    if (req.body.assignedSku !== undefined) item.assignedSku = clean(req.body.assignedSku, 40).toUpperCase();
    if (req.body.assignedCategoryId !== undefined) item.assignedCategoryId = clean(req.body.assignedCategoryId, 60);
    item.updatedAt = now();

    syncMediaBindings();
    storeManager.recordAudit({
      actor: req.user,
      action: 'media.update',
      entityType: 'media',
      entityId: item.id,
      summary: `Updated media ${item.originalName} (${item.role} -> ${item.assignedSku || item.assignedCategoryId || 'unassigned'})`
    });
    await storeManager.save();
    res.json(item);
  }));

  router.delete('/:id', requireAdmin, asyncRoute(async (req, res) => {
    const idx = (storeManager.store.mediaLibrary || []).findIndex(m => m.id === req.params.id);
    if (idx === -1) throw new AppError(404, 'Media item not found.');
    const [removed] = storeManager.store.mediaLibrary.splice(idx, 1);

    const cfg = getConfig();
    const target = path.join(cfg.uploadsDir, removed.filename);
    if (fs.existsSync(target)) {
      await fsp.unlink(target).catch(() => {});
    }

    syncMediaBindings();
    storeManager.recordAudit({
      actor: req.user,
      action: 'media.delete',
      entityType: 'media',
      entityId: removed.id,
      summary: `Deleted media ${removed.originalName}`
    });
    await storeManager.save();
    res.json({ message: 'Media deleted.' });
  }));

  router.get('/template.csv', (req, res) => {
    const rows = [
      'filename,sku,role,altText,sourceType,rightsInfo',
      'california-almonds-front.webp,DKY-ALM-CAL,PRIMARY PRODUCT IMAGE,Dakshayini California Almonds 500g pack,Original Dakshayini Photo,Shot in-house by Dakshayini',
      'w320-cashews-pack.webp,DKY-CAS-320,PRODUCT PACKAGING,Dakshayini W320 Cashews pouch back label,Original Dakshayini Photo,Owner authorised'
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="media-sku-mapping-template.csv"');
    res.send(rows.join('\r\n'));
  });

  router.post('/assign-csv', asyncRoute(async (req, res) => {
    const rows = Array.isArray(req.body.rows) ? req.body.rows : parseSimpleCsv(req.body.csvText);
    if (!rows.length) throw new AppError(400, 'No CSV mapping rows found.');

    let updatedCount = 0;
    for (const row of rows) {
      const fname = clean(row.filename || '', 140).toLowerCase();
      const sku = clean(row.sku || '', 40).toUpperCase();
      if (!fname || !sku) continue;
      const mediaItem = (storeManager.store.mediaLibrary || []).find(
        m => m.originalName.toLowerCase() === fname || m.filename.toLowerCase() === fname
      );
      if (!mediaItem) continue;
      mediaItem.assignedSku = sku;
      if (row.role && IMAGE_ROLES.includes(row.role)) mediaItem.role = row.role;
      if (row.altText) mediaItem.altText = clean(row.altText, 180);
      if (row.sourceType && IMAGE_RIGHTS_SOURCES.includes(row.sourceType)) mediaItem.sourceType = row.sourceType;
      if (row.rightsInfo) mediaItem.rightsInfo = clean(row.rightsInfo, 240);
      mediaItem.updatedAt = now();
      updatedCount += 1;
    }

    syncMediaBindings();
    storeManager.recordAudit({
      actor: req.user,
      action: 'media.assign_csv',
      entityType: 'media',
      entityId: 'csv',
      summary: `Mapped ${updatedCount} uploaded media file(s) to SKUs via CSV`
    });
    await storeManager.save();
    res.json({ updatedCount, message: `Assigned ${updatedCount} image(s) to SKUs.` });
  }));

  return router;
}

module.exports = { createMediaRouter, syncMediaBindings };
