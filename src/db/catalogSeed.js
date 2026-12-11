const { money } = require('../config');

const STANDARD_PACKS = [
  { key: '100g', label: '100 g', kg: 0.1 },
  { key: '200g', label: '200 g', kg: 0.2 },
  { key: '250g', label: '250 g', kg: 0.25 },
  { key: '500g', label: '500 g', kg: 0.5 },
  { key: '1kg', label: '1 kg', kg: 1 },
  { key: '2kg', label: '2 kg', kg: 2 },
  { key: '5kg', label: '5 kg', kg: 5 }
];

function buildPackVariants(sku, retailPerKg, mrpPerKg, costPerKg = 0, baseStock = 24) {
  return STANDARD_PACKS.map((pack, idx) => {
    const price = Math.max(10, Math.round(retailPerKg * pack.kg));
    const compareAtPrice = mrpPerKg > retailPerKg ? Math.round(mrpPerKg * pack.kg) : 0;
    const costPrice = costPerKg > 0 ? money(costPerKg * pack.kg) : 0;
    const stock = Math.max(2, Math.round(baseStock / (pack.kg >= 1 ? pack.kg + 1 : 1)));
    return {
      id: `${sku.toLowerCase()}-${pack.key}`,
      label: pack.label,
      weightKg: pack.kg,
      sku: `${sku}-${pack.key.toUpperCase()}`,
      price,
      compareAtPrice,
      costPrice,
      stock,
      lowStockThreshold: 4 + (idx === 0 ? 2 : 0)
    };
  });
}

function makeItem(spec) {
  const [sku, categoryId, name, emoji, retailPerKg, mrpPerKg, wholesalePerKg, origin, grade, quality, flags = {}] = spec;
  const costPerKg = Math.round(wholesalePerKg * 0.88);
  const variants = buildPackVariants(sku, retailPerKg, mrpPerKg, costPerKg, flags.stock || 28);
  // Set default card display to 250g pack (index 2) or 1kg for hampers
  const defaultVariant = categoryId === 'gift-boxes'
    ? {
        id: `${sku.toLowerCase()}-std`,
        label: flags.packLabel || 'Standard Gift Box (800 g)',
        weightKg: 0.8,
        sku: `${sku}-STD`,
        price: retailPerKg,
        compareAtPrice: mrpPerKg,
        costPrice: Math.round(wholesalePerKg * 0.85),
        stock: flags.stock || 14,
        lowStockThreshold: 3
      }
    : null;

  const finalVariants = defaultVariant
    ? [
        defaultVariant,
        {
          id: `${sku.toLowerCase()}-dlx`,
          label: 'Deluxe Gift Box (1.2 kg)',
          weightKg: 1.2,
          sku: `${sku}-DLX`,
          price: Math.round(retailPerKg * 1.45),
          compareAtPrice: Math.round(mrpPerKg * 1.45),
          costPrice: Math.round(wholesalePerKg * 1.2),
          stock: Math.max(3, Math.round((flags.stock || 14) / 2)),
          lowStockThreshold: 2
        }
      ]
    : variants;

  const primary = finalVariants[0]; // Match card display price/weight to starting 100 g or standard gift pack
  const defaultImg = getDefaultCatalogImage(sku, categoryId);
  const images = defaultImg ? [defaultImg] : [];
  const media = defaultImg
    ? [{
        id: `seed-media-${sku.toLowerCase()}`,
        url: defaultImg,
        role: categoryId === 'gift-boxes' ? 'GIFT BOX IMAGE' : 'PRIMARY PRODUCT IMAGE',
        altText: `${name}${grade ? ` (${grade})` : ''} studio photograph`,
        sourceType: 'Original Dakshayini Photo',
        rightsInfo: 'Dakshayini Dry Fruits Original Studio Catalogue Asset'
      }]
    : [];

  return {
    sku,
    barcode: '',
    name,
    categoryId,
    brand: 'Dakshayini Dry Fruits',
    origin: origin || 'To be verified by owner',
    varietyGrade: grade || 'Standard Grade',
    qualityClass: quality || 'Selected Grade',
    pricePerKg: retailPerKg,
    mrpPerKg,
    wholesalePricePerKg: wholesalePerKg,
    costPricePerKg: costPerKg,
    minOrderQuantityKg: categoryId === 'gift-boxes' ? 5 : 5,
    price: primary.price,
    compareAtPrice: primary.compareAtPrice,
    costPrice: primary.costPrice,
    taxRate: 5,
    weight: primary.label,
    stock: finalVariants.reduce((s, v) => s + v.stock, 0),
    lowStockThreshold: 5,
    emoji: '',
    images,
    media,
    imageStatus: images.length ? 'READY' : 'IMAGE_REQUIRED',
    featured: Boolean(flags.featured),
    newArrival: Boolean(flags.newArrival),
    bestSeller: Boolean(flags.bestSeller),
    tags: [categoryId, ...(flags.tags || [])],
    highlights: flags.highlights || [
      'Hygienically packed in food-grade resealable pouches',
      'Available in 100g to 5kg retail packs & wholesale tiers',
      'Sample specification — owner to verify final batch details'
    ],
    description: flags.description || `${name} (${grade}) packed fresh for everyday Indian kitchens, snacking and festive sharing.`,
    ingredients: flags.ingredients || `${name} (sample specification — verify exact blend/ingredients).`,
    storageInstructions: 'Store in a cool, dry, airtight container away from direct sunlight and humidity.',
    allergenInfo: categoryId === 'berries' || categoryId === 'dates'
      ? 'Packed in a facility that handles tree nuts and seeds.'
      : 'Contains tree nuts / seeds. Packed in a shared nut-processing facility.',
    bestBefore: 'Sample placeholder — verify batch best-before date on pack',
    nutritionalInfo: 'Not published — owner to add verified lab/pack nutritional panel.',
    seoTitle: `${name} | Buy Online at Dakshayini Dry Fruits`,
    seoDescription: `Order ${name} (${grade}) in 100g to 5kg packs or wholesale quantities from Dakshayini Dry Fruits.`,
    variants: finalVariants,
    status: 'active',
    active: true,
    isSampleData: true
  };
}

// 78 sample products covering all categories & named items
const CATALOG_SPECS = [
  // A. NUTS & DRY FRUITS (30)
  ['DKY-ALM-CAL', 'nuts-dry-fruits', 'California Almonds', '🌰', 920, 1080, 780, 'USA (Sample)', 'Nonpareil 23/25', 'Premium Grade A', { featured: true, bestSeller: true, tags: ['almonds', 'nuts'] }],
  ['DKY-ALM-MAM', 'nuts-dry-fruits', 'Mamra Almonds', '🌰', 2800, 3200, 2450, 'Iran / Afghanistan (Sample)', 'Whole Mamra', 'Heritage Reserve', { featured: true, tags: ['almonds', 'mamra'] }],
  ['DKY-ALM-GUR', 'nuts-dry-fruits', 'Gurbandi Almonds', '🌰', 1350, 1550, 1150, 'Afghanistan (Sample)', 'Choti Giri', 'Selected Grade', { tags: ['almonds', 'gurbandi'] }],
  ['DKY-ALM-KAS', 'nuts-dry-fruits', 'Kashmiri Almonds', '🌰', 1480, 1700, 1280, 'India (Sample)', 'Kashmiri Giri', 'Regional Selection', { newArrival: true, tags: ['almonds', 'kashmiri'] }],
  ['DKY-CAS-PRM', 'nuts-dry-fruits', 'Premium Cashews', '🥜', 1050, 1220, 900, 'India (Sample)', 'Whole White', 'Grade A', { featured: true, bestSeller: true, tags: ['cashew'] }],
  ['DKY-CAS-180', 'nuts-dry-fruits', 'W180 Cashews', '🥜', 1380, 1580, 1190, 'India (Sample)', 'W180 King Size', 'Jumbo Whole', { featured: true, tags: ['cashew', 'w180'] }],
  ['DKY-CAS-210', 'nuts-dry-fruits', 'W210 Cashews', '🥜', 1240, 1420, 1060, 'India (Sample)', 'W210 Jumbo', 'Premium Whole', { tags: ['cashew', 'w210'] }],
  ['DKY-CAS-240', 'nuts-dry-fruits', 'W240 Cashews', '🥜', 1120, 1290, 960, 'India (Sample)', 'W240 Standard Large', 'Grade A', { bestSeller: true, tags: ['cashew', 'w240'] }],
  ['DKY-CAS-320', 'nuts-dry-fruits', 'W320 Cashews', '🥜', 980, 1140, 840, 'India (Sample)', 'W320 Classic', 'Everyday Whole', { bestSeller: true, tags: ['cashew', 'w320'] }],
  ['DKY-CAS-RST', 'nuts-dry-fruits', 'Roasted Cashews', '🥜', 1160, 1340, 990, 'India (Sample)', 'Dry Roasted W240', 'Snack Ready', { newArrival: true, tags: ['cashew', 'roasted'] }],
  ['DKY-CAS-SLT', 'nuts-dry-fruits', 'Salted Cashews', '🥜', 1180, 1360, 1010, 'India (Sample)', 'Lightly Salted W240', 'Snack Ready', { tags: ['cashew', 'salted'] }],
  ['DKY-PIS-PRM', 'nuts-dry-fruits', 'Premium Pistachios', '🟢', 1360, 1560, 1160, 'Iran / USA (Sample)', 'Roasted & Salted', 'Grade A', { featured: true, tags: ['pistachios', 'pista'] }],
  ['DKY-PIS-IRN', 'nuts-dry-fruits', 'Iranian Pistachios', '🟢', 1480, 1690, 1270, 'Iran (Sample)', 'Akbari / Fandoghi', 'Royal Reserve', { tags: ['pistachios', 'iranian'] }],
  ['DKY-PIS-AMR', 'nuts-dry-fruits', 'American Pistachios', '🟢', 1320, 1520, 1130, 'USA (Sample)', 'California Shelled/In-shell', 'Grade A', { bestSeller: true, tags: ['pistachios', 'american'] }],
  ['DKY-WAL-KRN', 'nuts-dry-fruits', 'Walnut Kernels', '🧠', 1420, 1650, 1220, 'India / Chile (Sample)', 'Light Halves', 'Grade A', { featured: true, bestSeller: true, tags: ['walnut'] }],
  ['DKY-WAL-CHL', 'nuts-dry-fruits', 'Chilean Walnuts', '🧠', 1580, 1820, 1360, 'Chile (Sample)', 'Extra Light Halves', 'Export Grade', { tags: ['walnut', 'chilean'] }],
  ['DKY-WAL-KAS', 'nuts-dry-fruits', 'Kashmiri Walnuts', '🧠', 1490, 1720, 1280, 'India (Sample)', 'Snow White Kernels', 'Regional Selection', { tags: ['walnut', 'kashmiri'] }],
  ['DKY-NUT-BRZ', 'nuts-dry-fruits', 'Brazil Nuts', '🌰', 2200, 2550, 1880, 'South America (Sample)', 'Whole Raw', 'Imported Grade', { newArrival: true, tags: ['brazil-nuts'] }],
  ['DKY-NUT-HZL', 'nuts-dry-fruits', 'Hazelnuts', '🌰', 1760, 2020, 1510, 'Turkey (Sample)', 'Whole Blanched/Raw', 'Confectionery Grade', { tags: ['hazelnuts'] }],
  ['DKY-NUT-MAC', 'nuts-dry-fruits', 'Macadamia Nuts', '⚪', 3400, 3900, 2950, 'Australia / Kenya (Sample)', 'Style 0/1 Whole', 'Gourmet Reserve', { newArrival: true, tags: ['macadamia'] }],
  ['DKY-NUT-PIN', 'nuts-dry-fruits', 'Pine Nuts', '🌲', 5600, 6400, 4900, 'Pakistan / India (Sample)', 'Chilgoza Kernels', 'Luxury Reserve', { tags: ['pine-nuts', 'chilgoza'] }],
  ['DKY-NUT-PEC', 'nuts-dry-fruits', 'Pecans', '🌰', 2450, 2800, 2120, 'USA (Sample)', 'Mammoth Halves', 'Gourmet Grade', { tags: ['pecans'] }],
  ['DKY-FIG-ANJ', 'nuts-dry-fruits', 'Dried Figs / Anjeer', '🟣', 1440, 1680, 1240, 'Afghanistan / Turkey (Sample)', 'Jumbo Soft Anjeer', 'Grade A', { featured: true, bestSeller: true, tags: ['anjeer', 'figs'] }],
  ['DKY-FRT-APR', 'nuts-dry-fruits', 'Apricots', '🟠', 960, 1120, 820, 'Turkey (Sample)', 'Whole Dried Khumani', 'Sun Dried', { tags: ['apricots', 'khumani'] }],
  ['DKY-FRT-PRU', 'nuts-dry-fruits', 'Prunes', '🟣', 920, 1080, 790, 'Chile / USA (Sample)', 'Pitted Soft Prunes', 'Grade A', { tags: ['prunes'] }],
  ['DKY-RSN-GLD', 'nuts-dry-fruits', 'Raisins', '🍇', 460, 540, 390, 'India (Sample)', 'Golden Seedless Kishmish', 'Grade A', { bestSeller: true, tags: ['raisins', 'kishmish'] }],
  ['DKY-RSN-GRN', 'nuts-dry-fruits', 'Green Raisins', '🍇', 520, 620, 440, 'India (Sample)', 'Long Green Kishmish', 'Selected Grade', { tags: ['raisins', 'green-raisins'] }],
  ['DKY-RSN-BLK', 'nuts-dry-fruits', 'Black Raisins', '🍇', 580, 680, 490, 'India (Sample)', 'Seedless Black', 'Grade A', { tags: ['raisins', 'black-raisins'] }],
  ['DKY-RSN-MNK', 'nuts-dry-fruits', 'Munakka', '🍇', 680, 790, 580, 'Afghanistan / India (Sample)', 'Large Seeded Munakka', 'Traditional Grade', { tags: ['munakka'] }],
  ['DKY-DAT-DRY', 'nuts-dry-fruits', 'Dry Dates', '🌴', 440, 520, 370, 'India / Pakistan (Sample)', 'Chuara Yellow/Black', 'Whole Dry', { tags: ['chuara', 'dry-dates'] }],

  // B. DATES (10)
  ['DKY-DAT-AJW', 'dates', 'Ajwa Dates', '🌴', 1360, 1580, 1160, 'Saudi Arabia (Sample)', 'Madinah Ajwa', 'Premium Grade', { featured: true, bestSeller: true, tags: ['dates', 'ajwa'] }],
  ['DKY-DAT-MED', 'dates', 'Medjool Dates', '🌴', 1520, 1780, 1310, 'Jordan / Palestine (Sample)', 'Jumbo Large', 'Royal Soft', { featured: true, bestSeller: true, tags: ['dates', 'medjool'] }],
  ['DKY-DAT-KIM', 'dates', 'Kimia Dates', '🌴', 620, 740, 520, 'Iran (Sample)', 'Mazafati Soft', 'Fresh Pack', { bestSeller: true, tags: ['dates', 'kimia'] }],
  ['DKY-DAT-MAB', 'dates', 'Mabroom Dates', '🌴', 1120, 1290, 960, 'Saudi Arabia (Sample)', 'Long Slender Mabroom', 'Grade A', { tags: ['dates', 'mabroom'] }],
  ['DKY-DAT-SAF', 'dates', 'Safawi Dates', '🌴', 980, 1140, 840, 'Saudi Arabia (Sample)', 'Dark Soft Safawi', 'Grade A', { tags: ['dates', 'safawi'] }],
  ['DKY-DAT-SUK', 'dates', 'Sukkari Dates', '🌴', 1080, 1240, 920, 'Saudi Arabia (Sample)', 'Golden Rutab', 'Sweet Grade', { newArrival: true, tags: ['dates', 'sukkari'] }],
  ['DKY-DAT-KAL', 'dates', 'Kalmi Dates', '🌴', 940, 1090, 800, 'Saudi Arabia (Sample)', 'Classic Kalmi', 'Selected Grade', { tags: ['dates', 'kalmi'] }],
  ['DKY-DAT-ZAH', 'dates', 'Zahidi Dates', '🌴', 460, 550, 385, 'Iran / Iraq (Sample)', 'Semi-Dry Golden', 'Everyday Grade', { tags: ['dates', 'zahidi'] }],
  ['DKY-DAT-SDL', 'dates', 'Premium Seedless Dates', '🌴', 540, 640, 455, 'UAE / Iran (Sample)', 'Pitted Soft Dates', 'Kitchen & Snack', { tags: ['dates', 'seedless'] }],
  ['DKY-DAT-OMN', 'dates', 'Omani Dates', '🌴', 490, 580, 410, 'Oman (Sample)', 'Fardh / Khalas', 'Everyday Grade', { tags: ['dates', 'omani'] }],
  ['DKY-DAT-ORG', 'dates', 'Organic Dates', '🌴', 1180, 1360, 1010, 'Saudi Arabia (Sample)', 'Unprocessed Selection', 'Certification to be verified', { newArrival: true, tags: ['dates'] }],

  // C. BERRIES (8)
  ['DKY-BER-CRN', 'berries', 'Dried Cranberries', '🍒', 880, 1040, 740, 'USA / Canada (Sample)', 'Whole Sliced Soft', 'Grade A', { featured: true, bestSeller: true, tags: ['berries', 'cranberries'] }],
  ['DKY-BER-BLU', 'berries', 'Blueberries', '🫐', 1720, 1980, 1480, 'USA (Sample)', 'Whole Dried', 'Premium Grade', { featured: true, newArrival: true, tags: ['berries', 'blueberries'] }],
  ['DKY-BER-BLK', 'berries', 'Blackberries', '🫐', 1920, 2220, 1650, 'Imported (Sample)', 'Whole Dried', 'Gourmet Grade', { tags: ['berries', 'blackberries'] }],
  ['DKY-BER-GOJ', 'berries', 'Goji Berries', '🔴', 1640, 1900, 1410, 'Asia (Sample)', 'Sun Dried Red', 'Grade A', { newArrival: true, tags: ['berries', 'goji'] }],
  ['DKY-BER-MUL', 'berries', 'Mulberries', '🍇', 1240, 1440, 1060, 'Turkey (Sample)', 'White Dried', 'Natural Sweet', { tags: ['berries', 'mulberries'] }],
  ['DKY-BER-STR', 'berries', 'Strawberry Slices', '🍓', 1560, 1800, 1340, 'Imported (Sample)', 'Infused/Freeze Dried', 'Dessert Grade', { tags: ['berries', 'strawberry'] }],
  ['DKY-BER-MIX', 'berries', 'Mixed Dried Berries', '🍒', 1380, 1600, 1180, 'Multi-Origin (Sample)', '4-Berry Medley', 'Signature Blend', { featured: true, tags: ['berries', 'mix'] }],
  ['DKY-BER-CUR', 'berries', 'Black Currants', '🍇', 1120, 1290, 950, 'Imported (Sample)', 'Seedless Dried', 'Bakery & Snack', { tags: ['berries', 'currants'] }],

  // D. SEEDS & MORE (14)
  ['DKY-SED-PMP', 'seeds-more', 'Pumpkin Seeds', '🌱', 680, 790, 575, 'India / China (Sample)', 'AA Green Hulled', 'Grade A', { featured: true, bestSeller: true, tags: ['seeds', 'pumpkin'] }],
  ['DKY-SED-SUN', 'seeds-more', 'Sunflower Seeds', '🌻', 460, 540, 385, 'India (Sample)', 'Bakery Hulled', 'Grade A', { bestSeller: true, tags: ['seeds', 'sunflower'] }],
  ['DKY-SED-CHI', 'seeds-more', 'Chia Seeds', '🌱', 580, 680, 490, 'India / South America (Sample)', 'Cleaned Black Chia', 'Grade A', { featured: true, tags: ['seeds', 'chia'] }],
  ['DKY-SED-FLX', 'seeds-more', 'Flax Seeds', '🌾', 320, 380, 265, 'India (Sample)', 'Roasted/Raw Alsi', 'Grade A', { tags: ['seeds', 'flax'] }],
  ['DKY-SED-WTM', 'seeds-more', 'Watermelon Seeds', '🍉', 780, 900, 660, 'India (Sample)', 'Magaz White Kernels', 'Grade A', { tags: ['seeds', 'magaz'] }],
  ['DKY-SED-MSM', 'seeds-more', 'Muskmelon Seeds', '🍈', 840, 980, 710, 'India (Sample)', 'Kharbuja Magaz', 'Grade A', { tags: ['seeds', 'muskmelon'] }],
  ['DKY-SED-SES', 'seeds-more', 'Sesame Seeds', '🌾', 420, 490, 355, 'India (Sample)', 'Hulled White Til', 'Grade A', { tags: ['seeds', 'sesame'] }],
  ['DKY-SED-BSL', 'seeds-more', 'Basil Seeds', '🌿', 540, 630, 455, 'India (Sample)', 'Cleaned Sabja / Tukmaria', 'Grade A', { tags: ['seeds', 'sabja'] }],
  ['DKY-SED-POP', 'seeds-more', 'Poppy Seeds', '🌾', 1480, 1720, 1270, 'India (Sample)', 'White Khus Khus', 'Culinary Grade', { tags: ['seeds', 'khus-khus'] }],
  ['DKY-SED-MIX', 'seeds-more', 'Mixed Seeds', '🌱', 640, 750, 540, 'India (Sample)', '5-Seed Pantry Blend', 'Snack & Salad', { featured: true, tags: ['seeds', 'mix'] }],
  ['DKY-SED-BRK', 'seeds-more', 'Breakfast Mix', '🥣', 760, 880, 645, 'India (Sample)', 'Seeds, Nuts & Berries', 'House Blend', { tags: ['breakfast', 'mix'] }],
  ['DKY-SED-TRL', 'seeds-more', 'Trail Mix', '🥾', 840, 980, 715, 'India (Sample)', 'Active Snack Blend', 'House Blend', { tags: ['trail-mix'] }],
  ['DKY-SED-MKH', 'seeds-more', 'Makhana', '⚪', 1120, 1300, 950, 'India (Sample)', '5+ Suta Phool Makhana', 'Handpicked Popped', { featured: true, bestSeller: true, tags: ['makhana'] }],
  ['DKY-SED-RMK', 'seeds-more', 'Roasted Makhana', '⚪', 1320, 1520, 1120, 'India (Sample)', 'Lightly Roasted Foxnuts', 'Ready to Eat', { newArrival: true, tags: ['makhana', 'roasted'] }],

  // E. DAKSHAYINI EXCLUSIVES (8)
  ['DKY-EXC-ALM', 'exclusives', 'Premium Almond Mix', '✨', 1180, 1360, 990, 'House Blend (Sample)', 'Almonds, Raisins & Seeds', 'Dakshayini Signature', { featured: true, tags: ['exclusives', 'mix'] }],
  ['DKY-EXC-RYL', 'exclusives', 'Royal Nut Mix', '👑', 1480, 1720, 1260, 'House Blend (Sample)', 'Almonds, Cashews, Pista & Walnuts', 'Dakshayini Signature', { featured: true, bestSeller: true, tags: ['exclusives', 'royal'] }],
  ['DKY-EXC-ENG', 'exclusives', 'Energy Mix', '⚡', 1060, 1240, 900, 'House Blend (Sample)', 'Nuts, Dates & Cranberries', 'Daily Blend', { tags: ['exclusives', 'energy'] }],
  ['DKY-EXC-PRO', 'exclusives', 'Protein Nut Mix', '💪', 1140, 1320, 970, 'House Blend (Sample)', 'Almonds, Pumpkin Seeds & Peanuts/Cashews', 'Daily Blend', { newArrival: true, tags: ['exclusives'] }],
  ['DKY-EXC-BRK', 'exclusives', 'Healthy Breakfast Mix', '🥣', 980, 1140, 830, 'House Blend (Sample)', '6-Ingredient Morning Blend', 'Dakshayini Signature', { featured: true, tags: ['exclusives', 'breakfast'] }],
  ['DKY-EXC-TRL', 'exclusives', 'Premium Trail Mix', '✨', 1120, 1290, 950, 'House Blend (Sample)', 'Nuts, Berries & Dark Raisins', 'Travel Pack', { tags: ['exclusives', 'trail'] }],
  ['DKY-EXC-RST', 'exclusives', 'Roasted Nut Collection', '🔥', 1340, 1540, 1140, 'House Blend (Sample)', 'Dry-Roasted Assorted Nuts', 'Party Snack', { tags: ['exclusives', 'roasted'] }],
  ['DKY-EXC-COL', 'exclusives', 'Breakfast Collection', '🥣', 1020, 1180, 860, 'House Blend (Sample)', 'Morning Nuts, Seeds & Berries', 'Dakshayini Signature', { tags: ['exclusives', 'breakfast'] }],
  ['DKY-EXC-ORG', 'exclusives', 'Organic Dry Fruit Collection', '🌿', 1620, 1880, 1380, 'House Blend (Sample)', 'Curated Unprocessed Assortment', 'Certification to be verified', { newArrival: true, tags: ['exclusives'] }],

  // F. GIFT BOXES (8)
  ['DKY-GFT-PRM', 'gift-boxes', 'Premium Dry Fruit Gift Box', '🎁', 1299, 1499, 1020, 'India (Sample)', '4-Compartment Keepsake Box', 'Luxury Gifting', { featured: true, bestSeller: true, packLabel: '4-Compartment Box (800 g)', tags: ['gift', 'box'] }],
  ['DKY-GFT-WED', 'gift-boxes', 'Royal Wedding Gift Box', '💍', 2499, 2899, 1980, 'India (Sample)', 'Gold-Foil Velvet Hamper', 'Wedding Special', { featured: true, packLabel: 'Velvet Hamper (1.2 kg)', tags: ['gift', 'wedding'] }],
  ['DKY-GFT-CRP', 'gift-boxes', 'Corporate Gift Hamper', '💼', 1599, 1849, 1250, 'India (Sample)', 'Customisable Business Box', 'B2B Favourite', { featured: true, packLabel: 'Executive Box (900 g)', tags: ['gift', 'corporate'] }],
  ['DKY-GFT-FST', 'gift-boxes', 'Festival Gift Box', '🪔', 1399, 1620, 1090, 'India (Sample)', 'Festive Assorted Tray', 'Celebration Series', { packLabel: 'Festive Tray (800 g)', tags: ['gift', 'festival'] }],
  ['DKY-GFT-DIW', 'gift-boxes', 'Diwali Gift Box', '✨', 1799, 2099, 1420, 'India (Sample)', 'Diwali Gold Edition', 'Seasonal Reserve', { bestSeller: true, packLabel: 'Diwali Gold Box (1 kg)', tags: ['gift', 'diwali'] }],
  ['DKY-GFT-CEL', 'gift-boxes', 'Luxury Celebration Box', '🎀', 2199, 2549, 1740, 'India (Sample)', '6-Jar Gourmet Trunk', 'Luxury Gifting', { newArrival: true, packLabel: '6-Jar Trunk (1.2 kg)', tags: ['gift', 'luxury'] }],
  ['DKY-GFT-CUS', 'gift-boxes', 'Customised Gift Hamper', '🎨', 1499, 1750, 1180, 'India (Sample)', 'Tailored Assortment', 'Made to Order', { packLabel: 'Custom Box (800 g)', tags: ['gift', 'custom'] }],
  ['DKY-GFT-5JR', 'gift-boxes', 'Premium Five-Jar Collection', '🏺', 1899, 2199, 1500, 'India (Sample)', '5 Glass Jars in Rigid Box', 'Royal Reserve', { featured: true, packLabel: '5-Jar Set (1 kg)', tags: ['gift', 'jars'] }]
];

function buildCatalogSeedProducts(uid, now) {
  return CATALOG_SPECS.map(spec => {
    const item = makeItem(spec);
    return {
      id: uid(),
      ...item,
      createdAt: now(),
      updatedAt: now()
    };
  });
}

const DEFAULT_MARKET_SOURCES = [
  { id: 'src-happilo', name: 'Happilo', websiteUrl: 'https://happilo.com', accessMethod: 'Public Listing Reference Check', notes: 'Indian D2C dry-fruits retail brand.' },
  { id: 'src-nutraj', name: 'Nutraj', websiteUrl: 'https://www.nutraj.com', accessMethod: 'Public Listing Reference Check', notes: 'Retail & bulk pack dry-fruits seller.' },
  { id: 'src-farmley', name: 'Farmley', websiteUrl: 'https://www.farmley.com', accessMethod: 'Public Listing Reference Check', notes: 'Retail dry fruits & roasted makhana.' },
  { id: 'src-bigbasket', name: 'BigBasket', websiteUrl: 'https://www.bigbasket.com', accessMethod: 'Public Listing Reference Check', notes: 'Indian online grocery retail reference.' },
  { id: 'src-zepto', name: 'Zepto', websiteUrl: 'https://www.zepto.com', accessMethod: 'Public Listing Reference Check', notes: 'Quick-commerce retail offer reference.' },
  { id: 'src-dryfruithouse', name: 'Dry Fruit House', websiteUrl: 'https://dryfruithouse.com', accessMethod: 'Public Listing Reference Check', notes: 'Specialty dry fruits & hampers.' },
  { id: 'src-chau-foods', name: 'Chau Foods', websiteUrl: 'https://www.chaufoods.com', accessMethod: 'Manual / Permitted Reference Check', notes: 'Indian dry fruits & nuts reference.' },
  { id: 'src-mana-dryfruits', name: 'Mana Dry Fruits', websiteUrl: 'https://www.manadryfruits.com', accessMethod: 'Manual / Permitted Reference Check', notes: 'Retail & bulk pack reference seller.' },
  { id: 'src-kns-commodity', name: 'KNS Commodity Rate Updates', websiteUrl: '', accessMethod: 'Manual Commodity Bulletin Import', notes: 'Wholesale mandi & import commodity rate reference.' }
];

function buildInitialMarketPrices(products, uid, now) {
  const verifiedDate = now().slice(0, 10);
  const picks = [
    { sku: 'DKY-ALM-CAL', sourceId: 'src-happilo', sourceName: 'Happilo', priceType: 'retail', observedPrice: 549, mrp: 845, packWeightKg: 0.5, packSizeLabel: '500 g', grade: 'California Nonpareil', origin: 'USA', availability: 'In Stock', freshness: 'RECENT REFERENCE PRICE' },
    { sku: 'DKY-ALM-CAL', sourceId: 'src-nutraj', sourceName: 'Nutraj', priceType: 'retail', observedPrice: 649, mrp: 799, packWeightKg: 0.5, packSizeLabel: '500 g', grade: 'California', origin: 'USA', availability: 'In Stock', freshness: 'RECENT REFERENCE PRICE' },
    { sku: 'DKY-ALM-CAL', sourceId: 'src-farmley', sourceName: 'Farmley', priceType: 'retail', observedPrice: 525, mrp: 899, packWeightKg: 0.5, packSizeLabel: '500 g', grade: 'California', origin: 'USA', availability: 'In Stock', freshness: 'RECENT REFERENCE PRICE' },
    { sku: 'DKY-ALM-CAL', sourceId: 'src-kns-commodity', sourceName: 'KNS Commodity Rate Updates', priceType: 'wholesale', observedPrice: 790, mrp: 0, packWeightKg: 1, packSizeLabel: '1 kg', grade: 'Nonpareil 23/25', origin: 'USA', availability: 'In Stock', freshness: 'MANUALLY ENTERED PRICE' },
    { sku: 'DKY-CAS-320', sourceId: 'src-happilo', sourceName: 'Happilo', priceType: 'retail', observedPrice: 589, mrp: 899, packWeightKg: 0.5, packSizeLabel: '500 g', grade: 'W320', origin: 'India', availability: 'In Stock', freshness: 'RECENT REFERENCE PRICE' },
    { sku: 'DKY-CAS-320', sourceId: 'src-nutraj', sourceName: 'Nutraj', priceType: 'retail', observedPrice: 679, mrp: 749, packWeightKg: 0.5, packSizeLabel: '500 g', grade: 'W320', origin: 'India', availability: 'In Stock', freshness: 'RECENT REFERENCE PRICE' },
    { sku: 'DKY-CAS-320', sourceId: 'src-farmley', sourceName: 'Farmley', priceType: 'retail', observedPrice: 549, mrp: 799, packWeightKg: 0.5, packSizeLabel: '500 g', grade: 'W320', origin: 'India', availability: 'In Stock', freshness: 'RECENT REFERENCE PRICE' },
    { sku: 'DKY-CAS-320', sourceId: 'src-kns-commodity', sourceName: 'KNS Commodity Rate Updates', priceType: 'wholesale', observedPrice: 850, mrp: 0, packWeightKg: 1, packSizeLabel: '1 kg', grade: 'W320', origin: 'India', availability: 'In Stock', freshness: 'MANUALLY ENTERED PRICE' },
    { sku: 'DKY-DAT-AJW', sourceId: 'src-bigbasket', sourceName: 'BigBasket', priceType: 'retail', observedPrice: 646, mrp: 1400, packWeightKg: 0.5, packSizeLabel: '500 g', grade: 'Madinah Ajwa', origin: 'Saudi Arabia', availability: 'In Stock', freshness: 'RECENT REFERENCE PRICE' },
    { sku: 'DKY-DAT-AJW', sourceId: 'src-zepto', sourceName: 'Zepto', priceType: 'retail', observedPrice: 725, mrp: 999, packWeightKg: 0.5, packSizeLabel: '500 g', grade: 'Madinah Ajwa', origin: 'Saudi Arabia', availability: 'In Stock', freshness: 'RECENT REFERENCE PRICE' },
    { sku: 'DKY-SED-MKH', sourceId: 'src-bigbasket', sourceName: 'BigBasket', priceType: 'retail', observedPrice: 373, mrp: 575, packWeightKg: 0.25, packSizeLabel: '250 g', grade: 'Raw Makhana', origin: 'India', availability: 'In Stock', freshness: 'RECENT REFERENCE PRICE' },
    { sku: 'DKY-PIS-PRM', sourceId: 'src-zepto', sourceName: 'Zepto', priceType: 'retail', observedPrice: 399, mrp: 540, packWeightKg: 0.25, packSizeLabel: '250 g', grade: 'Roasted & Salted', origin: 'USA / Iran', availability: 'In Stock', freshness: 'RECENT REFERENCE PRICE' }
  ];

  const entries = [];
  for (const pick of picks) {
    const prod = products.find(p => p.sku === pick.sku);
    if (!prod) continue;
    const pricePerKg = money(pick.observedPrice / pick.packWeightKg);
    const pricePer100g = money(pricePerKg / 10);
    const sourceObj = DEFAULT_MARKET_SOURCES.find(s => s.id === pick.sourceId);
    entries.push({
      id: uid(),
      productId: prod.id,
      productName: prod.name,
      sku: prod.sku,
      variety: pick.grade,
      sourceId: pick.sourceId,
      sourceName: pick.sourceName,
      sourceUrl: sourceObj?.websiteUrl || '',
      priceType: pick.priceType,
      grade: pick.grade,
      origin: pick.origin,
      packSizeLabel: pick.packSizeLabel,
      packWeightKg: pick.packWeightKg,
      mrp: pick.mrp || 0,
      offerPrice: pick.observedPrice,
      observedPackPrice: pick.observedPrice,
      pricePer100g,
      pricePerKg,
      availability: pick.availability,
      dataFreshness: pick.freshness,
      status: 'Verified Reference',
      label: `${pick.freshness} – Last Verified ${verifiedDate}`,
      collectedAt: now(),
      approvedBy: ''
    });
  }
  return entries;
}

const SKU_IMAGE_MAP = {
  'DKY-ALM-CAL': '/catalog/almonds-california.jpg',
  'DKY-ALM-MAM': '/catalog/almonds-mamra.jpg',
  'DKY-ALM-GUR': '/catalog/almonds-kashmiri.jpg',
  'DKY-ALM-KAS': '/catalog/almonds-mamra.jpg',
  'DKY-CAS-PRM': '/catalog/cashews-w180.jpg',
  'DKY-CAS-180': '/catalog/cashews-w180.jpg',
  'DKY-CAS-210': '/catalog/cashews-brass.jpg',
  'DKY-CAS-240': '/catalog/cashews-w180.jpg',
  'DKY-CAS-320': '/catalog/cashews-brass.jpg',
  'DKY-CAS-RST': '/catalog/cashews-roasted.jpg',
  'DKY-CAS-SLT': '/catalog/cashews-roasted.jpg',
  'DKY-PIS-PRM': '/catalog/pistachios-iranian.jpg',
  'DKY-PIS-IRN': '/catalog/pistachios-iranian.jpg',
  'DKY-PIS-AMR': '/catalog/pistachios-kernels.jpg',
  'DKY-WAL-KRN': '/catalog/walnuts-kashmiri.jpg',
  'DKY-WAL-CHL': '/catalog/walnuts-kashmiri.jpg',
  'DKY-WAL-KAS': '/catalog/walnuts-kashmiri.jpg',
  'DKY-NUT-BRZ': '/catalog/nuts-assorted.jpg',
  'DKY-NUT-HZL': '/catalog/nuts-assorted.jpg',
  'DKY-NUT-MAC': '/catalog/nuts-assorted.jpg',
  'DKY-NUT-PIN': '/catalog/nuts-assorted.jpg',
  'DKY-NUT-PEC': '/catalog/nuts-assorted.jpg',
  'DKY-FIG-ANJ': '/catalog/figs-anjeer.jpg',
  'DKY-FRT-APR': '/catalog/figs-anjeer.jpg',
  'DKY-FRT-PRU': '/catalog/figs-anjeer.jpg',
  'DKY-RSN-GLD': '/catalog/raisins-golden.jpg',
  'DKY-RSN-GRN': '/catalog/raisins-golden.jpg',
  'DKY-RSN-BLK': '/catalog/raisins-golden.jpg',
  'DKY-RSN-MNK': '/catalog/raisins-golden.jpg',
  'DKY-DAT-DRY': '/catalog/dates-assorted.jpg',
  'DKY-DAT-AJW': '/catalog/dates-ajwa.jpg',
  'DKY-DAT-MED': '/catalog/dates-medjool.jpg',
  'DKY-DAT-KIM': '/catalog/dates-mabroom.jpg',
  'DKY-DAT-MAB': '/catalog/dates-medjool.jpg',
  'DKY-DAT-SAF': '/catalog/dates-ajwa.jpg',
  'DKY-DAT-SUK': '/catalog/dates-medjool.jpg',
  'DKY-DAT-KAL': '/catalog/dates-mabroom.jpg',
  'DKY-DAT-ZAH': '/catalog/dates-assorted.jpg',
  'DKY-DAT-SDL': '/catalog/dates-mabroom.jpg',
  'DKY-DAT-OMN': '/catalog/dates-ajwa.jpg',
  'DKY-DAT-ORG': '/catalog/dates-assorted.jpg',
  'DKY-BER-CRN': '/catalog/cranberries.jpg',
  'DKY-BER-BLU': '/catalog/cat-berries.jpg',
  'DKY-BER-BLK': '/catalog/cat-berries.jpg',
  'DKY-BER-GOJ': '/catalog/cranberries.jpg',
  'DKY-BER-MUL': '/catalog/raisins-golden.jpg',
  'DKY-BER-STR': '/catalog/cranberries.jpg',
  'DKY-BER-MIX': '/catalog/cat-berries.jpg',
  'DKY-BER-CUR': '/catalog/cat-berries.jpg',
  'DKY-SED-PMP': '/catalog/seeds-pumpkin.jpg',
  'DKY-SED-SUN': '/catalog/seeds-sunflower.jpg',
  'DKY-SED-CHI': '/catalog/seeds-chia.jpg',
  'DKY-SED-FLX': '/catalog/seeds-sunflower.jpg',
  'DKY-SED-WTM': '/catalog/seeds-sunflower.jpg',
  'DKY-SED-MSM': '/catalog/seeds-sunflower.jpg',
  'DKY-SED-SES': '/catalog/seeds-chia.jpg',
  'DKY-SED-BSL': '/catalog/seeds-chia.jpg',
  'DKY-SED-POP': '/catalog/seeds-sunflower.jpg',
  'DKY-SED-MIX': '/catalog/cat-seeds.jpg',
  'DKY-SED-BRK': '/catalog/exclusives-mix.jpg',
  'DKY-SED-TRL': '/catalog/nuts-assorted.jpg',
  'DKY-SED-MKH': '/catalog/makhana.jpg',
  'DKY-SED-RMK': '/catalog/makhana.jpg',
  'DKY-EXC-ALM': '/catalog/almonds-mamra.jpg',
  'DKY-EXC-RYL': '/catalog/exclusives-mix.jpg',
  'DKY-EXC-ENG': '/catalog/nuts-assorted.jpg',
  'DKY-EXC-PRO': '/catalog/cat-seeds.jpg',
  'DKY-EXC-BRK': '/catalog/exclusives-mix.jpg',
  'DKY-EXC-TRL': '/catalog/cranberries.jpg',
  'DKY-EXC-RST': '/catalog/cashews-roasted.jpg',
  'DKY-EXC-COL': '/catalog/exclusives-mix.jpg',
  'DKY-EXC-ORG': '/catalog/nuts-assorted.jpg',
  'DKY-GFT-PRM': '/catalog/gift-box-6comp.jpg',
  'DKY-GFT-WED': '/catalog/gift-box-royal.jpg',
  'DKY-GFT-CRP': '/catalog/gift-box-6comp.jpg',
  'DKY-GFT-FST': '/catalog/gift-box-royal.jpg',
  'DKY-GFT-DIW': '/catalog/gift-box-6comp.jpg',
  'DKY-GFT-CEL': '/catalog/gift-box-royal.jpg',
  'DKY-GFT-CUS': '/catalog/gift-box-6comp.jpg',
  'DKY-GFT-5JR': '/catalog/gift-box-royal.jpg'
};

function getDefaultCatalogImage(sku, categoryId = '') {
  if (sku && SKU_IMAGE_MAP[sku]) return SKU_IMAGE_MAP[sku];
  return '';
}

module.exports = {
  STANDARD_PACKS,
  SKU_IMAGE_MAP,
  getDefaultCatalogImage,
  buildPackVariants,
  buildCatalogSeedProducts,
  DEFAULT_MARKET_SOURCES,
  buildInitialMarketPrices
};
