import { getDb } from './db.ts';
import { hashPassword } from './auth.ts';
import { seedEnterpriseCms } from './cmsSeed.ts';
import { seedEngagementSystem } from './engagementSeed.ts';

interface ProductSeed {
  skuPrefix: string;
  name: string;
  slug: string;
  description: string;
  productType: string;
  categorySlug: string;
  subcategoryName: string;
  brandSlug: string;
  collectionSlugs: string[];
  basePrice: number;
  sellingPrice: number;
  fabric: string;
  pattern: string;
  fit: string;
  sleeve?: string;
  material?: string;
  movement?: string;
  strapMaterial?: string;
  dialColour?: string;
  fragranceType?: string;
  volumeSpec?: string;
  occasion: string;
  washCare: string;
  tags: string;
  svgType: string;
  imageUrl?: string;
  isTrending: boolean;
  isNewArrival: boolean;
  isBestSeller?: boolean;
  ratingAvg: number;
  ratingCount: number;
  sizes: string[];
  colours: string[];
}

export function seedDatabaseIfEmpty() {
  const db = getDb();
  const existingCount = (db.prepare('SELECT COUNT(*) as cnt FROM categories').get() as { cnt: number }).cnt;
  if (existingCount > 0) {
    seedEnterpriseCms();
    seedEngagementSystem();
    return;
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    // 1. Seed Men-Only Categories (exact 9 top-level items)
    const categorySeed: Array<[string, string, number, number, string, string]> = [
      ['NEW ARRIVALS', 'new-arrivals', 1, 1, '/src/assets/images/hero_menswear_streetwear_1796562230128.jpg', 'Latest seasonal menswear, footwear, and lifestyle drops'],
      ['CLOTHING', 'clothing', 2, 1, '/src/assets/images/cat_menswear_studio_1796490703099.jpg', 'Tailored shirts, tees, blazers, denim, trousers, and ethnic wear for men'],
      ['FOOTWEAR', 'footwear', 3, 1, '/src/assets/images/cat_footwear_studio_1796490703264.jpg', 'Minimalist sneakers, hand-burnished loafers, formal Oxfords, and boots'],
      ['ACCESSORIES', 'accessories', 4, 1, '/src/assets/images/cat_accessories_studio_1796490703894.jpg', 'Full-grain leather wallets, belts, acetate eyewear, backpacks, and ties'],
      ['WATCHES', 'watches', 5, 1, '/src/assets/images/cat_watches_studio_1796562231433.jpg', 'Precision analog chronographs, digital instruments, and connected smartwatches'],
      ['GROOMING', 'grooming', 6, 1, '/src/assets/images/cat_grooming_studio_1796562230990.jpg', 'Fine oud fragrances, botanical skincare, beard care, and travel grooming kits'],
      ['SPORTS & LIFESTYLE', 'sports-lifestyle', 7, 1, '/src/assets/images/cat_sportswear_studio_1796562231001.jpg', 'Technical gym apparel, performance activewear, and travel essentials'],
      ['COLLECTIONS', 'collections', 8, 1, '/src/assets/images/hero_menswear_formal_1796562232143.jpg', 'Curated seasonal, office, streetwear, wedding, and luxury capsules'],
      ['SALE', 'sale', 9, 1, '/src/assets/images/hero_autumn_editorial_1796490701991.jpg', 'Privileged seasonal reductions on selected menswear and lifestyle pieces'],
    ];

    const catIds: Record<string, number> = {};
    const insertCat = db.prepare(
      'INSERT INTO categories (name, slug, sort_order, is_nav, image_url, description, seo_title, active) VALUES (?, ?, ?, ?, ?, ?, ?, 1)'
    );
    for (const [name, slug, sort, isNav, img, desc] of categorySeed) {
      const r = insertCat.run(name, slug, sort, isNav, img, desc, `${name} | FEXO Men's Fashion`);
      catIds[slug] = Number(r.lastInsertRowid);
    }

    // 2. Seed Men's Subcategories
    const subcatMap: Record<string, string[]> = {
      clothing: [
        'T-shirts',
        'Polo T-shirts',
        'Casual Shirts',
        'Formal Shirts',
        'Jeans',
        'Trousers',
        'Chinos',
        'Shorts',
        'Jackets',
        'Hoodies',
        'Sweatshirts',
        'Blazers',
        'Suits',
        'Ethnic Wear',
        'Innerwear',
      ],
      footwear: [
        'Sneakers',
        'Casual Shoes',
        'Formal Shoes',
        'Loafers',
        'Sports Shoes',
        'Sandals',
        'Slides',
        'Boots',
      ],
      accessories: [
        'Wallets',
        'Belts',
        'Sunglasses',
        'Caps',
        'Backpacks',
        'Messenger Bags',
        'Travel Bags',
        'Jewellery',
        'Ties',
      ],
      watches: [
        'Analog Watches',
        'Digital Watches',
        'Smartwatches',
        'Watch Accessories',
      ],
      grooming: [
        'Perfumes',
        'Deodorants',
        'Skincare',
        'Beard Care',
        'Hair Care',
        'Grooming Kits',
      ],
      'sports-lifestyle': [
        'Gym Wear',
        'Sportswear',
        'Activewear',
        'Fitness Accessories',
        'Travel Essentials',
      ],
      collections: [
        'Casual Collection',
        'Office Collection',
        'Premium Collection',
        'Party Wear',
        'Wedding Collection',
        'Streetwear',
        'Summer Collection',
        'Winter Collection',
      ],
    };

    const subIds: Record<string, number> = {};
    const insertSub = db.prepare(
      'INSERT INTO subcategories (category_id, name, slug, sort_order) VALUES (?, ?, ?, ?)'
    );
    for (const [catSlug, subs] of Object.entries(subcatMap)) {
      subs.forEach((subName, idx) => {
        const subSlug = `${catSlug}-${subName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
        const r = insertSub.run(catIds[catSlug], subName, subSlug, idx + 1);
        subIds[`${catSlug}:${subName}`] = Number(r.lastInsertRowid);
      });
    }

    // 3. Seed Men's Labels & Brands
    const brandSeed: Array<[string, string, string, number]> = [
      ['FEXO', 'fexo', 'Architectural Menswear & Tailoring', 1],
      ['FEXO STUDIO', 'fexo-studio', 'Minimalist Shirts, Denim & Chinos', 1],
      ['FEXO NOIR', 'fexo-noir', 'Evening Tailoring, Blazers & Suits', 1],
      ['FEXO FOOTWEAR', 'fexo-footwear', 'Hand-Finished Leather & Court Sneakers', 1],
      ['FEXO HOROLOGY', 'fexo-horology', 'Automatic & Chronograph Watches', 1],
      ['FEXO GROOM', 'fexo-groom', 'Oud Fragrances, Skincare & Beard Craft', 1],
      ['FEXO ATHLETIC', 'fexo-athletic', 'Technical Activewear & Gym Gear', 1],
      ['FEXO HERITAGE', 'fexo-heritage', 'Bandhgalas & Handloom Silk Kurtas', 1],
    ];
    const brandIds: Record<string, number> = {};
    const insertBrand = db.prepare(
      'INSERT INTO brands (name, slug, tagline, featured, active) VALUES (?, ?, ?, ?, 1)'
    );
    for (const [name, slug, tagline, featured] of brandSeed) {
      const r = insertBrand.run(name, slug, tagline, featured);
      brandIds[slug] = Number(r.lastInsertRowid);
    }

    // 4. Seed 8 Signature Collections
    const collectionSeed: Array<[string, string, 'seasonal' | 'featured' | 'promotional', string, string, string]> = [
      ['Casual Collection', 'casual-collection', 'featured', 'Effortless everyday staples in organic linen, pima cotton, and relaxed denim.', '/src/assets/images/cat_menswear_studio_1796490703099.jpg', 'Shop Casual'],
      ['Office Collection', 'office-collection', 'featured', 'Crisp non-iron poplins, Italian wool trousers, and leather dress shoes.', '/src/assets/images/hero_menswear_formal_1796562232143.jpg', 'Shop Office'],
      ['Premium Collection', 'premium-collection', 'featured', 'Limited-run cashmere blends, Swiss-inspired watches, and calfskin craft.', '/src/assets/images/cat_watches_studio_1796562231433.jpg', 'Explore Premium'],
      ['Party Wear', 'party-wear', 'featured', 'Midnight velvet blazers, silk-blend shirts, and statement oud fragrances.', '/src/assets/images/cat_grooming_studio_1796562230990.jpg', 'Shop Party Wear'],
      ['Wedding Collection', 'wedding-collection', 'seasonal', 'Handloom ivory bandhgalas, silk kurtas, and hand-stitched mojari loafers.', '/src/assets/images/cat_mens_ethnic_studio_1796562233485.jpg', 'Shop Wedding'],
      ['Streetwear', 'streetwear', 'featured', 'Boxy technical overshirts, heavyweight hoodies, cargo trousers, and court sneakers.', '/src/assets/images/hero_menswear_streetwear_1796562230128.jpg', 'Explore Streetwear'],
      ['Summer Collection', 'summer-collection', 'seasonal', 'Breathable European flax linen, pique polos, sunglasses, and slides.', '/src/assets/images/cat_accessories_studio_1796490703894.jpg', 'Shop Summer'],
      ['Winter Collection', 'winter-collection', 'seasonal', 'Double-breasted wool trench coats, merino knits, and Goodyear-welted boots.', '/src/assets/images/hero_autumn_editorial_1796490701991.jpg', 'Shop Winter'],
    ];

    const colObjIds: Record<string, number> = {};
    const insCol = db.prepare(
      `INSERT INTO collections (name, slug, collection_type, description, banner_image, cta_label, target_url, sort_order, active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
    );
    collectionSeed.forEach(([name, slug, cType, desc, img, cta], idx) => {
      const r = insCol.run(name, slug, cType, desc, img, cta, `/collection/${slug}`, idx + 1);
      colObjIds[slug] = Number(r.lastInsertRowid);
    });

    // 5. Seed Sizes (Men's Apparel, Men's Bottoms, Men's Footwear UK 6-11, One Size)
    const sizeSeed: Array<[string, string, number]> = [
      ['S', 'apparel', 1],
      ['M', 'apparel', 2],
      ['L', 'apparel', 3],
      ['XL', 'apparel', 4],
      ['XXL', 'apparel', 5],
      ['28', 'bottom', 6],
      ['30', 'bottom', 7],
      ['32', 'bottom', 8],
      ['34', 'bottom', 9],
      ['36', 'bottom', 10],
      ['UK 6', 'footwear', 11],
      ['UK 7', 'footwear', 12],
      ['UK 8', 'footwear', 13],
      ['UK 9', 'footwear', 14],
      ['UK 10', 'footwear', 15],
      ['UK 11', 'footwear', 16],
      ['One Size', 'onesize', 17],
    ];
    const sizeIds: Record<string, number> = {};
    const insertSize = db.prepare('INSERT INTO product_sizes (label, category_type, sort_order) VALUES (?, ?, ?)');
    for (const [label, ctype, order] of sizeSeed) {
      const r = insertSize.run(label, ctype, order);
      sizeIds[label] = Number(r.lastInsertRowid);
    }

    // 6. Seed Colours
    const colourSeed: Array<[string, string]> = [
      ['Obsidian Black', '#111111'],
      ['Ivory', '#F5F2EC'],
      ['Sage Olive', '#5D6B58'],
      ['Stone Beige', '#C9BBA8'],
      ['Charcoal Slate', '#3F3F46'],
      ['Midnight Navy', '#1E293B'],
      ['Cognac Tan', '#8C583A'],
      ['Espresso Brown', '#4A3728'],
      ['Deep Burgundy', '#5C242B'],
      ['Brushed Steel', '#94A3B8'],
    ];
    const colourIds: Record<string, number> = {};
    const insertColour = db.prepare('INSERT INTO product_colours (name, hex_code) VALUES (?, ?)');
    for (const [name, hex] of colourSeed) {
      const r = insertColour.run(name, hex);
      colourIds[name] = Number(r.lastInsertRowid);
    }

    // 7. Seed 28 Men-Only Products Across All Categories & Subcategories
    const products: ProductSeed[] = [
      // --- CLOTHING (12 products) ---
      {
        skuPrefix: 'FX-TRN',
        name: 'Double-Breasted Wool Trench Coat',
        slug: 'double-breasted-wool-trench-coat',
        description: 'Architecturally cut over-knee overcoat in brushed Italian virgin wool blend with horn buttons, structured storm lapels, and Bemberg lining.',
        productType: 'Clothing',
        categorySlug: 'clothing',
        subcategoryName: 'Jackets',
        brandSlug: 'fexo',
        collectionSlugs: ['winter-collection', 'premium-collection', 'office-collection'],
        basePrice: 14999,
        sellingPrice: 10999,
        fabric: 'Virgin Wool Blend',
        pattern: 'Solid',
        fit: 'Tailored Fit',
        sleeve: 'Full Sleeve',
        occasion: 'Formal & Winter',
        washCare: 'Dry clean only',
        tags: 'coat,trench,overcoat,winter,wool',
        svgType: 'trench',
        imageUrl: '/src/assets/images/hero_autumn_editorial_1796490701991.jpg',
        isTrending: true,
        isNewArrival: true,
        isBestSeller: true,
        ratingAvg: 4.9,
        ratingCount: 164,
        sizes: ['S', 'M', 'L', 'XL'],
        colours: ['Charcoal Slate', 'Obsidian Black'],
      },
      {
        skuPrefix: 'FX-SUIT',
        name: 'Savile Charcoal Double-Breasted Suit',
        slug: 'savile-charcoal-double-breasted-suit',
        description: 'Full-canvas Super 120s merino wool double-breasted suit featuring peak lapels, functional surgeon cuffs, and flat-front tailored trousers.',
        productType: 'Clothing',
        categorySlug: 'clothing',
        subcategoryName: 'Suits',
        brandSlug: 'fexo-noir',
        collectionSlugs: ['office-collection', 'premium-collection', 'party-wear'],
        basePrice: 24999,
        sellingPrice: 17499,
        fabric: 'Super 120s Merino Wool',
        pattern: 'Solid',
        fit: 'Tailored Fit',
        sleeve: 'Full Sleeve',
        occasion: 'Formalwear & Black Tie',
        washCare: 'Specialist dry clean only',
        tags: 'suit,blazer,formal,charcoal,double-breasted',
        svgType: 'suit',
        imageUrl: '/src/assets/images/hero_menswear_formal_1796562232143.jpg',
        isTrending: true,
        isNewArrival: true,
        isBestSeller: true,
        ratingAvg: 4.9,
        ratingCount: 92,
        sizes: ['S', 'M', 'L', 'XL', 'XXL'],
        colours: ['Obsidian Black', 'Charcoal Slate', 'Midnight Navy'],
      },
      {
        skuPrefix: 'FX-OVR',
        name: 'Minimalist Linen Utility Overshirt',
        slug: 'minimalist-linen-utility-overshirt',
        description: 'Structured heavyweight European flax overshirt designed as an effortless transitional layer with concealed placket and dual chest pockets.',
        productType: 'Clothing',
        categorySlug: 'clothing',
        subcategoryName: 'Casual Shirts',
        brandSlug: 'fexo-studio',
        collectionSlugs: ['casual-collection', 'streetwear', 'summer-collection'],
        basePrice: 4499,
        sellingPrice: 2999,
        fabric: 'European Flax Linen',
        pattern: 'Solid',
        fit: 'Relaxed Fit',
        sleeve: 'Full Sleeve',
        occasion: 'Smart Casual',
        washCare: 'Machine wash cold, line dry in shade',
        tags: 'overshirt,shirt,linen,olive,streetwear',
        svgType: 'overshirt',
        imageUrl: '/src/assets/images/hero_menswear_streetwear_1796562230128.jpg',
        isTrending: true,
        isNewArrival: true,
        isBestSeller: true,
        ratingAvg: 4.8,
        ratingCount: 218,
        sizes: ['S', 'M', 'L', 'XL'],
        colours: ['Sage Olive', 'Stone Beige', 'Obsidian Black'],
      },
      {
        skuPrefix: 'FX-SHRT',
        name: 'Textured Belgian Linen Resort Shirt',
        slug: 'textured-belgian-linen-resort-shirt',
        description: 'Breathable slub-weave Belgian linen shirt with mother-of-pearl buttons and subtle tonal sheen for warm-weather tailoring.',
        productType: 'Clothing',
        categorySlug: 'clothing',
        subcategoryName: 'Casual Shirts',
        brandSlug: 'fexo-studio',
        collectionSlugs: ['summer-collection', 'casual-collection'],
        basePrice: 3799,
        sellingPrice: 2499,
        fabric: '100% Belgian Linen',
        pattern: 'Textured',
        fit: 'Regular Fit',
        sleeve: 'Full Sleeve',
        occasion: 'Resort & Weekend',
        washCare: 'Gentle cold wash',
        tags: 'linen shirt,resort,ivory,casual shirt',
        svgType: 'shirt',
        imageUrl: '/src/assets/images/cat_menswear_studio_1796490703099.jpg',
        isTrending: true,
        isNewArrival: false,
        isBestSeller: true,
        ratingAvg: 4.7,
        ratingCount: 155,
        sizes: ['S', 'M', 'L', 'XL'],
        colours: ['Ivory', 'Stone Beige', 'Sage Olive'],
      },
      {
        skuPrefix: 'FX-FSH',
        name: 'Crisp Giza Poplin Formal Shirt',
        slug: 'crisp-giza-poplin-formal-shirt',
        description: 'Two-ply 100s Giza cotton poplin dress shirt with structured semi-spread collar and wrinkle-resistant finish for long workdays.',
        productType: 'Clothing',
        categorySlug: 'clothing',
        subcategoryName: 'Formal Shirts',
        brandSlug: 'fexo',
        collectionSlugs: ['office-collection'],
        basePrice: 3499,
        sellingPrice: 2299,
        fabric: '100% Giza Cotton',
        pattern: 'Solid',
        fit: 'Slim Fit',
        sleeve: 'Full Sleeve',
        occasion: 'Office & Executive',
        washCare: 'Machine wash warm, steam press',
        tags: 'formal shirt,giza cotton,office,white shirt',
        svgType: 'shirt',
        isTrending: false,
        isNewArrival: true,
        isBestSeller: false,
        ratingAvg: 4.6,
        ratingCount: 134,
        sizes: ['S', 'M', 'L', 'XL', 'XXL'],
        colours: ['Ivory', 'Midnight Navy', 'Obsidian Black'],
      },
      {
        skuPrefix: 'FX-TEE',
        name: 'Heavyweight 280GSM Supima Crew Tee',
        slug: 'heavyweight-supima-crew-tee',
        description: 'Architectural boxy-drape crew neck t-shirt knitted from compact-spun 280 GSM Supima cotton with dense ribbed collar.',
        productType: 'Clothing',
        categorySlug: 'clothing',
        subcategoryName: 'T-shirts',
        brandSlug: 'fexo-studio',
        collectionSlugs: ['casual-collection', 'streetwear', 'summer-collection'],
        basePrice: 1799,
        sellingPrice: 1199,
        fabric: '100% Supima Cotton',
        pattern: 'Solid',
        fit: 'Relaxed Fit',
        sleeve: 'Half Sleeve',
        occasion: 'Everyday Essentials',
        washCare: 'Machine wash cold inside out',
        tags: 't-shirt,supima,heavyweight,crew neck,tee',
        svgType: 'tee',
        isTrending: true,
        isNewArrival: false,
        isBestSeller: true,
        ratingAvg: 4.8,
        ratingCount: 412,
        sizes: ['S', 'M', 'L', 'XL', 'XXL'],
        colours: ['Obsidian Black', 'Ivory', 'Sage Olive', 'Stone Beige'],
      },
      {
        skuPrefix: 'FX-POLO',
        name: 'Mercerized Knit Pique Polo T-Shirt',
        slug: 'mercerized-knit-pique-polo-tshirt',
        description: 'Refined fine-gauge pique knit polo featuring a flat-knit collar, two-button tonal placket, and clean side-slit hem.',
        productType: 'Clothing',
        categorySlug: 'clothing',
        subcategoryName: 'Polo T-shirts',
        brandSlug: 'fexo',
        collectionSlugs: ['casual-collection', 'summer-collection', 'office-collection'],
        basePrice: 2599,
        sellingPrice: 1699,
        fabric: 'Mercerized Pima Cotton',
        pattern: 'Solid',
        fit: 'Tailored Fit',
        sleeve: 'Half Sleeve',
        occasion: 'Smart Casual & Golf',
        washCare: 'Cold wash gentle cycle',
        tags: 'polo,pique,collar tee,smart casual',
        svgType: 'polo',
        isTrending: false,
        isNewArrival: true,
        isBestSeller: true,
        ratingAvg: 4.7,
        ratingCount: 188,
        sizes: ['S', 'M', 'L', 'XL'],
        colours: ['Midnight Navy', 'Obsidian Black', 'Ivory'],
      },
      {
        skuPrefix: 'FX-CHNO',
        name: 'Pleated Japanese Twill Relaxed Chinos',
        slug: 'pleated-japanese-twill-relaxed-chinos',
        description: 'Single-pleat tapered chinos milled from high-density brushed Japanese cotton twill with concealed coin pocket and horn waist closure.',
        productType: 'Clothing',
        categorySlug: 'clothing',
        subcategoryName: 'Chinos',
        brandSlug: 'fexo-studio',
        collectionSlugs: ['casual-collection', 'office-collection', 'streetwear'],
        basePrice: 3699,
        sellingPrice: 2499,
        fabric: 'Japanese Cotton Twill',
        pattern: 'Solid',
        fit: 'Tapered Fit',
        occasion: 'Smart Casual',
        washCare: 'Machine wash cold',
        tags: 'chinos,trousers,pants,twill,beige',
        svgType: 'chinos',
        isTrending: true,
        isNewArrival: true,
        isBestSeller: true,
        ratingAvg: 4.8,
        ratingCount: 196,
        sizes: ['28', '30', '32', '34', '36'],
        colours: ['Stone Beige', 'Charcoal Slate', 'Midnight Navy'],
      },
      {
        skuPrefix: 'FX-JNS',
        name: 'Selvedge Raw Stretch Tapered Jeans',
        slug: 'selvedge-raw-stretch-tapered-jeans',
        description: '13oz Japanese-inspired indigo & charcoal selvedge denim with 2% elastane recovery for clean silhouette and all-day mobility.',
        productType: 'Clothing',
        categorySlug: 'clothing',
        subcategoryName: 'Jeans',
        brandSlug: 'fexo-studio',
        collectionSlugs: ['casual-collection', 'streetwear'],
        basePrice: 4299,
        sellingPrice: 2799,
        fabric: '13oz Selvedge Denim',
        pattern: 'Washed',
        fit: 'Slim Tapered',
        occasion: 'Everyday Denim',
        washCare: 'Cold wash separately inside out',
        tags: 'jeans,denim,selvedge,tapered',
        svgType: 'jeans',
        isTrending: false,
        isNewArrival: false,
        isBestSeller: true,
        ratingAvg: 4.6,
        ratingCount: 244,
        sizes: ['28', '30', '32', '34', '36'],
        colours: ['Obsidian Black', 'Midnight Navy', 'Charcoal Slate'],
      },
      {
        skuPrefix: 'FX-HDIE',
        name: '450GSM Loopback French Terry Hoodie',
        slug: 'loopback-french-terry-hoodie',
        description: 'Drop-shoulder structural hoodie crafted in heavyweight 450 GSM unbrushed French terry with double-lined hood and kangaroo pocket.',
        productType: 'Clothing',
        categorySlug: 'clothing',
        subcategoryName: 'Hoodies',
        brandSlug: 'fexo-studio',
        collectionSlugs: ['streetwear', 'winter-collection', 'casual-collection'],
        basePrice: 3999,
        sellingPrice: 2599,
        fabric: '450 GSM Organic Cotton Terry',
        pattern: 'Solid',
        fit: 'Relaxed Fit',
        sleeve: 'Full Sleeve',
        occasion: 'Streetwear & Winter',
        washCare: 'Machine wash cold, flat dry',
        tags: 'hoodie,sweatshirt,terry,streetwear,winter',
        svgType: 'hoodie',
        isTrending: true,
        isNewArrival: true,
        isBestSeller: false,
        ratingAvg: 4.8,
        ratingCount: 171,
        sizes: ['S', 'M', 'L', 'XL'],
        colours: ['Charcoal Slate', 'Obsidian Black', 'Sage Olive'],
      },
      {
        skuPrefix: 'FX-BLZR',
        name: 'Unstructured Hopsack Wool Blazer',
        slug: 'unstructured-hopsack-wool-blazer',
        description: 'Breathable open-weave Italian hopsack wool blazer with natural shoulder construction, patch pockets, and double rear vents.',
        productType: 'Clothing',
        categorySlug: 'clothing',
        subcategoryName: 'Blazers',
        brandSlug: 'fexo-noir',
        collectionSlugs: ['office-collection', 'party-wear', 'premium-collection'],
        basePrice: 12999,
        sellingPrice: 8999,
        fabric: 'Italian Hopsack Wool',
        pattern: 'Textured',
        fit: 'Tailored Fit',
        sleeve: 'Full Sleeve',
        occasion: 'Executive & Evening',
        washCare: 'Dry clean only',
        tags: 'blazer,jacket,wool,hopsack,formal',
        svgType: 'blazer',
        isTrending: true,
        isNewArrival: false,
        isBestSeller: false,
        ratingAvg: 4.8,
        ratingCount: 79,
        sizes: ['S', 'M', 'L', 'XL'],
        colours: ['Midnight Navy', 'Obsidian Black', 'Charcoal Slate'],
      },
      {
        skuPrefix: 'FX-BNDG',
        name: 'Ivory Raw Silk Heritage Bandhgala Set',
        slug: 'ivory-raw-silk-heritage-bandhgala-set',
        description: 'Hand-finished raw Mulberry silk bandhgala jacket layered over matched silk kurta and tailored straight trousers for ceremonial occasions.',
        productType: 'Clothing',
        categorySlug: 'clothing',
        subcategoryName: 'Ethnic Wear',
        brandSlug: 'fexo-heritage',
        collectionSlugs: ['wedding-collection', 'premium-collection', 'party-wear'],
        basePrice: 16999,
        sellingPrice: 11899,
        fabric: 'Pure Raw Silk',
        pattern: 'Self-Jacquard',
        fit: 'Tailored Fit',
        sleeve: 'Full Sleeve',
        occasion: 'Wedding & Festive',
        washCare: 'Specialist dry clean only',
        tags: 'bandhgala,kurta,ethnic wear,wedding,silk',
        svgType: 'kurta',
        imageUrl: '/src/assets/images/cat_mens_ethnic_studio_1796562233485.jpg',
        isTrending: true,
        isNewArrival: true,
        isBestSeller: false,
        ratingAvg: 4.9,
        ratingCount: 68,
        sizes: ['S', 'M', 'L', 'XL', 'XXL'],
        colours: ['Ivory', 'Obsidian Black', 'Deep Burgundy'],
      },

      // --- FOOTWEAR (5 products) ---
      {
        skuPrefix: 'FX-SNK',
        name: 'Minimalist Calfskin Court Sneakers',
        slug: 'minimalist-calfskin-court-sneakers',
        description: 'Full-grain Italian calfskin low-top court sneakers featuring hand-stitched Margom cupsoles and breathable leather footbeds.',
        productType: 'Footwear',
        categorySlug: 'footwear',
        subcategoryName: 'Sneakers',
        brandSlug: 'fexo-footwear',
        collectionSlugs: ['casual-collection', 'streetwear', 'summer-collection'],
        basePrice: 6999,
        sellingPrice: 4899,
        fabric: 'Full-Grain Italian Leather',
        material: 'Full-Grain Calfskin',
        pattern: 'Solid',
        fit: 'True to Size',
        occasion: 'Everyday & Streetwear',
        washCare: 'Wipe with damp cloth & condition leather',
        tags: 'sneakers,leather shoes,white sneakers,court shoes',
        svgType: 'sneaker',
        imageUrl: '/src/assets/images/cat_footwear_studio_1796490703264.jpg',
        isTrending: true,
        isNewArrival: true,
        isBestSeller: true,
        ratingAvg: 4.9,
        ratingCount: 304,
        sizes: ['UK 6', 'UK 7', 'UK 8', 'UK 9', 'UK 10', 'UK 11'],
        colours: ['Ivory', 'Obsidian Black', 'Stone Beige'],
      },
      {
        skuPrefix: 'FX-LOAF',
        name: 'Hand-Burnished Penny Suede Loafers',
        slug: 'hand-burnished-penny-suede-loafers',
        description: 'Goodyear-welted Italian suede penny loafers with glove-soft calfskin lining and stacked leather-rubber hybrid outsole.',
        productType: 'Footwear',
        categorySlug: 'footwear',
        subcategoryName: 'Loafers',
        brandSlug: 'fexo-footwear',
        collectionSlugs: ['office-collection', 'premium-collection', 'wedding-collection'],
        basePrice: 8499,
        sellingPrice: 5999,
        fabric: 'Water-Repellent Suede',
        material: 'Italian Suede',
        pattern: 'Solid',
        fit: 'True to Size',
        occasion: 'Smart Casual & Office',
        washCare: 'Brush gently with suede crepe brush',
        tags: 'loafers,suede,formal shoes,slip-on',
        svgType: 'loafer',
        isTrending: true,
        isNewArrival: false,
        isBestSeller: true,
        ratingAvg: 4.8,
        ratingCount: 142,
        sizes: ['UK 7', 'UK 8', 'UK 9', 'UK 10', 'UK 11'],
        colours: ['Espresso Brown', 'Cognac Tan', 'Obsidian Black'],
      },
      {
        skuPrefix: 'FX-OXF',
        name: 'Wholecut Cap-Toe Leather Oxford Shoes',
        slug: 'wholecut-cap-toe-leather-oxford-shoes',
        description: 'Classic Blake-stitched Argentine box-calf Oxford dress shoes engineered for executive boardrooms and formal evening wear.',
        productType: 'Footwear',
        categorySlug: 'footwear',
        subcategoryName: 'Formal Shoes',
        brandSlug: 'fexo-footwear',
        collectionSlugs: ['office-collection', 'wedding-collection', 'party-wear'],
        basePrice: 8999,
        sellingPrice: 6499,
        fabric: 'Box-Calf Leather',
        material: 'Full-Grain Leather',
        pattern: 'Solid',
        fit: 'Structured Formal Last',
        occasion: 'Formal & Wedding',
        washCare: 'Polish with neutral wax & cedar shoe trees',
        tags: 'formal shoes,oxford,dress shoes,leather',
        svgType: 'loafer',
        isTrending: false,
        isNewArrival: true,
        isBestSeller: false,
        ratingAvg: 4.8,
        ratingCount: 98,
        sizes: ['UK 7', 'UK 8', 'UK 9', 'UK 10', 'UK 11'],
        colours: ['Obsidian Black', 'Espresso Brown'],
      },
      {
        skuPrefix: 'FX-CHLS',
        name: 'Goodyear Welted Suede Chelsea Boots',
        slug: 'goodyear-welted-suede-chelsea-boots',
        description: 'Sleek almond-toe Chelsea boots built with weatherproof Italian calf suede, elastic side gussets, and commando-grip traction sole.',
        productType: 'Footwear',
        categorySlug: 'footwear',
        subcategoryName: 'Boots',
        brandSlug: 'fexo-footwear',
        collectionSlugs: ['winter-collection', 'premium-collection', 'party-wear'],
        basePrice: 9999,
        sellingPrice: 6999,
        fabric: 'Weatherproof Calf Suede',
        material: 'Italian Suede',
        pattern: 'Solid',
        fit: 'True to Size',
        occasion: 'Winter & Evening',
        washCare: 'Protect with suede spray; store with shoe trees',
        tags: 'boots,chelsea boots,winter shoes,suede',
        svgType: 'boots',
        isTrending: true,
        isNewArrival: true,
        isBestSeller: false,
        ratingAvg: 4.9,
        ratingCount: 112,
        sizes: ['UK 7', 'UK 8', 'UK 9', 'UK 10', 'UK 11'],
        colours: ['Obsidian Black', 'Espresso Brown', 'Cognac Tan'],
      },
      {
        skuPrefix: 'FX-SLD',
        name: 'Molded Nubuck Contoured Recovery Slides',
        slug: 'molded-nubuck-contoured-recovery-slides',
        description: 'Ergonomic dual-density EVA recovery footbed topped with soft brushed nubuck strap for poolside and travel ease.',
        productType: 'Footwear',
        categorySlug: 'footwear',
        subcategoryName: 'Slides',
        brandSlug: 'fexo-athletic',
        collectionSlugs: ['summer-collection', 'casual-collection'],
        basePrice: 2499,
        sellingPrice: 1599,
        fabric: 'Nubuck & Dual EVA',
        material: 'Nubuck Leather',
        pattern: 'Solid',
        fit: 'Relaxed Fit',
        occasion: 'Resort & Recovery',
        washCare: 'Wipe clean with dry cloth',
        tags: 'slides,sandals,summer footwear,resort',
        svgType: 'loafer',
        isTrending: false,
        isNewArrival: false,
        isBestSeller: false,
        ratingAvg: 4.6,
        ratingCount: 89,
        sizes: ['UK 6', 'UK 7', 'UK 8', 'UK 9', 'UK 10'],
        colours: ['Obsidian Black', 'Stone Beige'],
      },

      // --- WATCHES (3 products) ---
      {
        skuPrefix: 'FX-CHRN',
        name: 'Monaco 40mm Automatic Chronograph Watch',
        slug: 'monaco-40mm-automatic-chronograph-watch',
        description: 'Brushed 316L surgical stainless steel case housing a precision chronograph caliber, sapphire crystal glass, and vegetable-tanned calfskin strap.',
        productType: 'Watches',
        categorySlug: 'watches',
        subcategoryName: 'Analog Watches',
        brandSlug: 'fexo-horology',
        collectionSlugs: ['premium-collection', 'office-collection', 'party-wear'],
        basePrice: 18999,
        sellingPrice: 13999,
        fabric: '316L Steel & Sapphire',
        material: '316L Stainless Steel',
        movement: 'Automatic Mechanical',
        strapMaterial: 'Italian Calf Leather',
        dialColour: 'Obsidian Black',
        pattern: 'Chronograph Dial',
        fit: '40mm Case · 5 ATM',
        occasion: 'Formal & Luxury Daily',
        washCare: 'Wipe with microfiber cloth; water resistant 50m',
        tags: 'watch,chronograph,automatic,analog watch,leather strap',
        svgType: 'watch',
        imageUrl: '/src/assets/images/cat_watches_studio_1796562231433.jpg',
        isTrending: true,
        isNewArrival: true,
        isBestSeller: true,
        ratingAvg: 4.9,
        ratingCount: 168,
        sizes: ['One Size'],
        colours: ['Obsidian Black', 'Espresso Brown', 'Brushed Steel'],
      },
      {
        skuPrefix: 'FX-SMRT',
        name: 'FEXO Pulse AMOLED Titanium Smartwatch',
        slug: 'fexo-pulse-amoled-titanium-smartwatch',
        description: 'Ultra-light grade-2 titanium bezel smartwatch with 1.43" sapphire AMOLED display, 14-day battery, heart-rate & GPS workout telemetry.',
        productType: 'Watches',
        categorySlug: 'watches',
        subcategoryName: 'Smartwatches',
        brandSlug: 'fexo-horology',
        collectionSlugs: ['premium-collection', 'streetwear'],
        basePrice: 14999,
        sellingPrice: 10499,
        fabric: 'Grade-2 Titanium & FKM',
        material: 'Grade-2 Titanium',
        movement: 'AMOLED Smartwatch OS',
        strapMaterial: 'Fluoroelastomer Sport',
        dialColour: 'Obsidian Black',
        pattern: 'Digital AMOLED',
        fit: '44mm Case · 5 ATM',
        occasion: 'Fitness & Everyday Tech',
        washCare: 'Rinse strap with fresh water post-workout',
        tags: 'smartwatch,fitness watch,titanium,digital watch',
        svgType: 'smartwatch',
        isTrending: true,
        isNewArrival: true,
        isBestSeller: false,
        ratingAvg: 4.8,
        ratingCount: 132,
        sizes: ['One Size'],
        colours: ['Obsidian Black', 'Charcoal Slate'],
      },
      {
        skuPrefix: 'FX-SLMV',
        name: 'Minimalist Sunray Milanese Mesh Watch',
        slug: 'minimalist-sunray-milanese-mesh-watch',
        description: 'Ultra-thin 6.8mm dress watch engineered with Japanese Miyota quartz movement, quick-release Milanese steel mesh strap, and sunray dial.',
        productType: 'Watches',
        categorySlug: 'watches',
        subcategoryName: 'Analog Watches',
        brandSlug: 'fexo-horology',
        collectionSlugs: ['office-collection', 'wedding-collection'],
        basePrice: 8999,
        sellingPrice: 5999,
        fabric: '316L Stainless Steel',
        material: 'Stainless Steel Mesh',
        movement: 'Japanese Quartz',
        strapMaterial: 'Milanese Steel Mesh',
        dialColour: 'Ivory Sunray',
        pattern: 'Minimalist Dial',
        fit: '38mm Ultra-Thin',
        occasion: 'Office & Evening',
        washCare: 'Store in watch roll; avoid strong magnets',
        tags: 'dress watch,analog watch,steel mesh,minimalist',
        svgType: 'watch',
        isTrending: false,
        isNewArrival: false,
        isBestSeller: true,
        ratingAvg: 4.7,
        ratingCount: 94,
        sizes: ['One Size'],
        colours: ['Brushed Steel', 'Obsidian Black'],
      },

      // --- ACCESSORIES (4 products) ---
      {
        skuPrefix: 'FX-SUNG',
        name: 'Handcrafted Acetate Polarized Sunglasses',
        slug: 'handcrafted-acetate-polarized-sunglasses',
        description: 'Italian Mazzucchelli cellulose acetate square frames fitted with CR-39 UV400 polarized lenses and five-barrel German hinges.',
        productType: 'Accessories',
        categorySlug: 'accessories',
        subcategoryName: 'Sunglasses',
        brandSlug: 'fexo',
        collectionSlugs: ['summer-collection', 'casual-collection', 'premium-collection'],
        basePrice: 4499,
        sellingPrice: 2999,
        fabric: 'Italian Acetate',
        material: 'Cellulose Acetate',
        pattern: 'Architectural Frame',
        fit: 'Medium Bridge (52-20)',
        occasion: 'Sun & Travel',
        washCare: 'Clean with microfiber pouch included',
        tags: 'sunglasses,eyewear,polarized,acetate',
        svgType: 'sunglasses',
        imageUrl: '/src/assets/images/cat_accessories_studio_1796490703894.jpg',
        isTrending: true,
        isNewArrival: true,
        isBestSeller: true,
        ratingAvg: 4.8,
        ratingCount: 186,
        sizes: ['One Size'],
        colours: ['Obsidian Black', 'Espresso Brown'],
      },
      {
        skuPrefix: 'FX-WLLT',
        name: 'RFID Full-Grain Calfskin Bifold Wallet',
        slug: 'rfid-full-grain-calfskin-bifold-wallet',
        description: 'Vegetable-tanned full-grain leather bifold with 8 card slots, twin note compartments, and embedded RFID blocking shield.',
        productType: 'Accessories',
        categorySlug: 'accessories',
        subcategoryName: 'Wallets',
        brandSlug: 'fexo',
        collectionSlugs: ['office-collection', 'casual-collection'],
        basePrice: 2799,
        sellingPrice: 1899,
        fabric: 'Full-Grain Calfskin',
        material: 'Full-Grain Leather',
        pattern: 'Pebbled Grain',
        fit: 'Slim Bifold',
        occasion: 'Daily & Gifting',
        washCare: 'Condition lightly every 6 months',
        tags: 'wallet,leather wallet,rfid,accessories',
        svgType: 'wallet',
        isTrending: false,
        isNewArrival: false,
        isBestSeller: true,
        ratingAvg: 4.8,
        ratingCount: 275,
        sizes: ['One Size'],
        colours: ['Espresso Brown', 'Obsidian Black', 'Cognac Tan'],
      },
      {
        skuPrefix: 'FX-BELT',
        name: 'Reversible Bridle Leather Dress Belt',
        slug: 'reversible-bridle-leather-dress-belt',
        description: 'Twist-buckle reversible full-grain bridle leather belt switching seamlessly between matte Obsidian Black and Espresso Brown.',
        productType: 'Accessories',
        categorySlug: 'accessories',
        subcategoryName: 'Belts',
        brandSlug: 'fexo-noir',
        collectionSlugs: ['office-collection', 'wedding-collection'],
        basePrice: 2999,
        sellingPrice: 1999,
        fabric: 'Bridle Leather',
        material: 'Full-Grain Bridle Leather',
        pattern: 'Solid Reversible',
        fit: '32mm Dress Width',
        occasion: 'Office & Formal',
        washCare: 'Wipe with soft dry cloth',
        tags: 'belt,leather belt,formal belt,reversible',
        svgType: 'belt',
        isTrending: false,
        isNewArrival: true,
        isBestSeller: false,
        ratingAvg: 4.7,
        ratingCount: 118,
        sizes: ['One Size'],
        colours: ['Obsidian Black', 'Espresso Brown'],
      },
      {
        skuPrefix: 'FX-BKPK',
        name: 'Ballistic Nylon Commuter Tech Backpack',
        slug: 'ballistic-nylon-commuter-tech-backpack',
        description: 'Water-resistant 1680D ballistic nylon architectural backpack with 16" suspended laptop sleeve, leather trim, and luggage pass-through.',
        productType: 'Accessories',
        categorySlug: 'accessories',
        subcategoryName: 'Backpacks',
        brandSlug: 'fexo-studio',
        collectionSlugs: ['office-collection', 'streetwear'],
        basePrice: 6499,
        sellingPrice: 4499,
        fabric: '1680D Ballistic Nylon',
        material: 'Ballistic Nylon & Leather',
        pattern: 'Matte Technical',
        fit: '22L Carry-On Spec',
        occasion: 'Work & Travel',
        washCare: 'Spot clean with mild soap',
        tags: 'backpack,laptop bag,travel bag,commuter',
        svgType: 'backpack',
        isTrending: true,
        isNewArrival: true,
        isBestSeller: false,
        ratingAvg: 4.9,
        ratingCount: 147,
        sizes: ['One Size'],
        colours: ['Obsidian Black', 'Charcoal Slate'],
      },

      // --- GROOMING (3 products) ---
      {
        skuPrefix: 'FX-OUD',
        name: 'Noir Oud & Smoked Vetiver Eau de Parfum',
        slug: 'noir-oud-smoked-vetiver-eau-de-parfum',
        description: 'High-concentration 22% parfum blend opening with Calabrian bergamot and black cardamom over aged Assam oud, Haitian vetiver, and cedarwood.',
        productType: 'Grooming',
        categorySlug: 'grooming',
        subcategoryName: 'Perfumes',
        brandSlug: 'fexo-groom',
        collectionSlugs: ['premium-collection', 'party-wear', 'wedding-collection'],
        basePrice: 4999,
        sellingPrice: 3499,
        fabric: '22% Fine Fragrance Oil',
        material: 'Smoked Amber Glass',
        fragranceType: 'Woody Oud & Vetiver',
        volumeSpec: '100ml Eau de Parfum',
        pattern: 'Long-Wear Extrait',
        fit: '100ml Full Flacon',
        occasion: 'Evening & Signature',
        washCare: 'Store cool away from direct sunlight',
        tags: 'perfume,fragrance,oud,cologne,eau de parfum',
        svgType: 'perfume',
        imageUrl: '/src/assets/images/cat_grooming_studio_1796562230990.jpg',
        isTrending: true,
        isNewArrival: true,
        isBestSeller: true,
        ratingAvg: 4.9,
        ratingCount: 263,
        sizes: ['One Size'],
        colours: ['Obsidian Black'],
      },
      {
        skuPrefix: 'FX-BRDK',
        name: 'Cedarwood Complete Beard & Skin Ritual Kit',
        slug: 'cedarwood-beard-skin-ritual-kit',
        description: 'Four-piece men’s grooming system: cold-pressed cedarwood beard oil, sandalwood beard wash, matte hyaluronic moisturizer, and boar-bristle brush.',
        productType: 'Grooming',
        categorySlug: 'grooming',
        subcategoryName: 'Grooming Kits',
        brandSlug: 'fexo-groom',
        collectionSlugs: ['casual-collection', 'premium-collection'],
        basePrice: 3299,
        sellingPrice: 2199,
        fabric: 'Cold-Pressed Botanicals',
        material: 'Apothecary Glass Set',
        fragranceType: 'Cedarwood & Sandalwood',
        volumeSpec: '4-Piece Complete Kit',
        pattern: 'Dermatologically Tested',
        fit: 'Full Size Ritual',
        occasion: 'Daily Grooming & Gifting',
        washCare: 'Apply morning & post-shower',
        tags: 'beard oil,skincare,grooming kit,men skincare',
        svgType: 'beard_kit',
        isTrending: false,
        isNewArrival: true,
        isBestSeller: true,
        ratingAvg: 4.8,
        ratingCount: 159,
        sizes: ['One Size'],
        colours: ['Charcoal Slate'],
      },
      {
        skuPrefix: 'FX-SKNC',
        name: 'Peptide Matte Daily Hydrator & Cleanser',
        slug: 'peptide-matte-daily-hydrator-cleanser',
        description: 'Oil-control niacinamide gel cleanser paired with broad-spectrum peptide matte moisturizer crafted specifically for men’s skin.',
        productType: 'Grooming',
        categorySlug: 'grooming',
        subcategoryName: 'Skincare',
        brandSlug: 'fexo-groom',
        collectionSlugs: ['summer-collection', 'casual-collection'],
        basePrice: 2199,
        sellingPrice: 1499,
        fabric: 'Niacinamide & Peptides',
        material: 'Airless Matte Pump',
        fragranceType: 'Unscented Clinical',
        volumeSpec: '150ml + 75ml Duo',
        pattern: 'Non-Comedogenic',
        fit: 'Daily Skincare Duo',
        occasion: 'Daily Routine',
        washCare: 'AM & PM skincare ritual',
        tags: 'skincare,moisturizer,face wash,grooming',
        svgType: 'serum',
        isTrending: false,
        isNewArrival: false,
        isBestSeller: false,
        ratingAvg: 4.7,
        ratingCount: 121,
        sizes: ['One Size'],
        colours: ['Charcoal Slate'],
      },

      // --- SPORTS & LIFESTYLE (2 products) ---
      {
        skuPrefix: 'FX-ATHL',
        name: 'AeroTech Stretch Training Track Set',
        slug: 'aerotech-stretch-training-track-set',
        description: '4-way stretch moisture-wicking zip track jacket and tapered zipped-hem training joggers engineered for gym sessions and travel transit.',
        productType: 'Sports & Lifestyle',
        categorySlug: 'sports-lifestyle',
        subcategoryName: 'Activewear',
        brandSlug: 'fexo-athletic',
        collectionSlugs: ['streetwear', 'casual-collection'],
        basePrice: 5499,
        sellingPrice: 3799,
        fabric: '4-Way Technical Poly-Elastane',
        pattern: 'Matte Technical',
        fit: 'Athletic Tapered',
        sleeve: 'Full Sleeve',
        occasion: 'Gym, Running & Travel',
        washCare: 'Machine wash cold; do not iron prints',
        tags: 'activewear,gym wear,sportswear,joggers,track jacket',
        svgType: 'gym_set',
        imageUrl: '/src/assets/images/cat_sportswear_studio_1796562231001.jpg',
        isTrending: true,
        isNewArrival: true,
        isBestSeller: true,
        ratingAvg: 4.8,
        ratingCount: 192,
        sizes: ['S', 'M', 'L', 'XL'],
        colours: ['Charcoal Slate', 'Obsidian Black', 'Midnight Navy'],
      },
      {
        skuPrefix: 'FX-DUFF',
        name: 'Modular Weekender Gym & Travel Duffle',
        slug: 'modular-weekender-gym-travel-duffle',
        description: 'Ventilated shoe compartment, waterproof toiletry pocket, and padded strap on a rugged waxed-canvas & leather cabin weekender.',
        productType: 'Sports & Lifestyle',
        categorySlug: 'sports-lifestyle',
        subcategoryName: 'Travel Essentials',
        brandSlug: 'fexo-athletic',
        collectionSlugs: ['casual-collection', 'summer-collection'],
        basePrice: 5999,
        sellingPrice: 3999,
        fabric: 'Waxed Canvas & Full-Grain Trim',
        material: 'Waterproof Canvas',
        pattern: 'Structured Holdall',
        fit: '38L Cabin Approved',
        occasion: 'Gym & Weekend Travel',
        washCare: 'Wipe clean with damp cloth',
        tags: 'duffle bag,travel bag,gym bag,weekender',
        svgType: 'tote',
        isTrending: false,
        isNewArrival: true,
        isBestSeller: false,
        ratingAvg: 4.8,
        ratingCount: 84,
        sizes: ['One Size'],
        colours: ['Obsidian Black', 'Sage Olive'],
      },
    ];

    const insertProd = db.prepare(
      `INSERT INTO products (
         sku_prefix, name, slug, short_description, description, product_type, category_id, subcategory_id, brand_id,
         collection_id, base_price, selling_price, discount_pct, fabric, pattern, fit,
         sleeve, material, movement, strap_material, dial_colour, fragrance_type, volume_spec,
         occasion, wash_care, tags, is_trending, is_new_arrival, is_featured, is_best_seller, is_recommended,
         status, rating_avg, rating_count, active
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 1, 'published', ?, ?, 1)`
    );
    const insertImg = db.prepare(
      `INSERT INTO product_images (product_id, url, svg_type, angle_label, alt_text, sort_order) VALUES (?, ?, ?, ?, ?, ?)`
    );
    const insertVar = db.prepare(
      `INSERT INTO product_variants (product_id, sku, size_id, colour_id, active) VALUES (?, ?, ?, ?, 1)`
    );
    const insertInv = db.prepare(
      `INSERT INTO inventory (variant_id, stock_on_hand, reserved_stock, low_stock_threshold) VALUES (?, ?, 0, 5)`
    );
    const insertColProd = db.prepare(
      `INSERT OR IGNORE INTO collection_products (collection_id, product_id, sort_order) VALUES (?, ?, ?)`
    );

    const productIds: Record<string, number> = {};
    const firstVariantBySlug: Record<string, { variantId: number; sku: string; size: string; colour: string; price: number; mrp: number; name: string; brand: string }> = {};

    products.forEach((p, idx) => {
      const catId = catIds[p.categorySlug];
      const subId = subIds[`${p.categorySlug}:${p.subcategoryName}`] ?? null;
      const brandId = brandIds[p.brandSlug];
      const primaryCollectionId = p.collectionSlugs[0] ? (colObjIds[p.collectionSlugs[0]] ?? null) : null;
      const discountPct = Math.round(((p.basePrice - p.sellingPrice) / p.basePrice) * 100);
      const shortDesc = p.description.slice(0, 120);

      const r = insertProd.run(
        p.skuPrefix,
        p.name,
        p.slug,
        shortDesc,
        p.description,
        p.productType,
        catId,
        subId,
        brandId,
        primaryCollectionId,
        p.basePrice,
        p.sellingPrice,
        discountPct,
        p.fabric,
        p.pattern,
        p.fit,
        p.sleeve || '',
        p.material || '',
        p.movement || '',
        p.strapMaterial || '',
        p.dialColour || '',
        p.fragranceType || '',
        p.volumeSpec || '',
        p.occasion,
        p.washCare,
        p.tags,
        p.isTrending ? 1 : 0,
        p.isNewArrival ? 1 : 0,
        p.isBestSeller ? 1 : 0,
        p.ratingAvg,
        p.ratingCount
      );
      const prodId = Number(r.lastInsertRowid);
      productIds[p.slug] = prodId;

      p.collectionSlugs.forEach((cs) => {
        if (colObjIds[cs]) {
          insertColProd.run(colObjIds[cs], prodId, idx + 1);
        }
      });

      // Multi-angle gallery
      insertImg.run(prodId, p.imageUrl || '', p.svgType, 'Front Studio View', p.name, 1);
      insertImg.run(prodId, '', p.svgType, 'Alternate Tailoring Angle', `${p.name} alternate view`, 2);
      insertImg.run(prodId, '', p.svgType, 'Material & Craft Detail', `${p.name} material detail`, 3);

      // Variants + deterministic stock
      p.colours.forEach((colName, cIdx) => {
        const colId = colourIds[colName];
        if (!colId) return;
        p.sizes.forEach((szLabel, sIdx) => {
          const szId = sizeIds[szLabel];
          if (!szId) return;
          const sku = `${p.skuPrefix}-${colName.slice(0, 3).toUpperCase()}-${szLabel.replace(/\s+/g, '')}`;
          const vr = insertVar.run(prodId, sku, szId, colId);
          const vId = Number(vr.lastInsertRowid);
          const stock = ((idx + cIdx + sIdx) % 4 === 0 ? 4 : 18) + (sIdx % 3) * 5;
          insertInv.run(vId, stock);
          if (!firstVariantBySlug[p.slug]) {
            const bName = brandSeed.find((b) => b[1] === p.brandSlug)?.[0] || 'FEXO';
            firstVariantBySlug[p.slug] = {
              variantId: vId,
              sku,
              size: szLabel,
              colour: colName,
              price: p.sellingPrice,
              mrp: p.basePrice,
              name: p.name,
              brand: bName,
            };
          }
        });
      });
    });

    // 8. Seed Male Shoppers & Verified Reviews
    const demoPass = hashPassword('FexoDemo@2026');
    const arjunRes = db
      .prepare('INSERT INTO users (email, password_hash, role, full_name, phone) VALUES (?, ?, ?, ?, ?)')
      .run('arjun.mehta@example.com', demoPass, 'customer', 'Arjun Mehta', '9820112233');
    const arjunId = Number(arjunRes.lastInsertRowid);
    db.prepare('INSERT INTO customer_profiles (user_id, gender, preferred_size, loyalty_tier) VALUES (?, ?, ?, ?)').run(
      arjunId,
      'Male',
      'L',
      'Platinum'
    );
    db.prepare(
      `INSERT INTO addresses (user_id, full_name, mobile, email, line1, line2, city, state, pincode, label, is_default)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    ).run(arjunId, 'Arjun Mehta', '9820112233', 'arjun.mehta@example.com', '14A Seaface Residences, Worli', 'Near Worli Sea Link', 'Mumbai', 'Maharashtra', '400018', 'Home');

    const rohanRes = db
      .prepare('INSERT INTO users (email, password_hash, role, full_name, phone) VALUES (?, ?, ?, ?, ?)')
      .run('rohan.kapoor@example.com', demoPass, 'customer', 'Rohan Kapoor', '9811223344');
    const rohanId = Number(rohanRes.lastInsertRowid);
    db.prepare('INSERT INTO customer_profiles (user_id, gender, preferred_size, loyalty_tier) VALUES (?, ?, ?, ?)').run(
      rohanId,
      'Male',
      'M',
      'Gold'
    );

    const revStmt = db.prepare(
      `INSERT INTO product_reviews (product_id, user_id, reviewer_name, rating, title, comment, verified_purchase)
       VALUES (?, ?, ?, ?, ?, ?, 1)`
    );
    const revEntries: Array<[string, number, string, number, string, string]> = [
      ['double-breasted-wool-trench-coat', arjunId, 'Arjun Mehta', 5, 'Architectural drape and warmth', 'The virgin wool finish looks substantial without feeling bulky over a suit jacket.'],
      ['savile-charcoal-double-breasted-suit', rohanId, 'Rohan Kapoor', 5, 'Sharp Savile proportions', 'Peak lapels sit flat and the charcoal weave holds crease cleanly through full-day travel.'],
      ['minimalist-calfskin-court-sneakers', arjunId, 'Arjun Mehta', 5, 'Supple calfskin from day one', 'Zero break-in discomfort; pairs effortlessly with both pleated chinos and relaxed denim.'],
      ['monaco-40mm-automatic-chronograph-watch', rohanId, 'Rohan Kapoor', 5, 'Clean mechanical dial', 'Sapphire crystal clarity and dark calfskin strap feel distinctly high-horology.'],
      ['noir-oud-smoked-vetiver-eau-de-parfum', arjunId, 'Arjun Mehta', 5, '10-hour smoky projection', 'Refined oud without overpowering sweetness — ideal for evening dinners and events.'],
      ['ivory-raw-silk-heritage-bandhgala-set', rohanId, 'Rohan Kapoor', 5, 'Immaculate wedding tailoring', 'Clean mandarin collar fit and crisp raw silk sheen stood out at our family reception.'],
    ];
    for (const [slug, uid, rName, rating, title, comment] of revEntries) {
      if (productIds[slug]) {
        revStmt.run(productIds[slug], uid, rName, rating, title, comment);
      }
    }

    // 9. Seed Historical Orders for Analytics & Member History
    const o1Var = firstVariantBySlug['savile-charcoal-double-breasted-suit'];
    const o2Var = firstVariantBySlug['monaco-40mm-automatic-chronograph-watch'];
    const o3Var = firstVariantBySlug['minimalist-calfskin-court-sneakers'];

    if (o1Var && o2Var && o3Var) {
      const o1Res = db
        .prepare(
          `INSERT INTO orders (order_number, user_id, guest_email, address_snapshot_json, subtotal, discount_total, coupon_code, coupon_discount, delivery_fee, tax_amount, total_amount, payment_method, payment_status, order_status, tracking_code, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'UPI', 'paid', 'delivered', ?, datetime('now', '-6 days'))`
        )
        .run(
          'FX-2026-8410',
          arjunId,
          'arjun.mehta@example.com',
          JSON.stringify({ fullName: 'Arjun Mehta', mobile: '9820112233', line1: '14A Seaface Residences, Worli', city: 'Mumbai', state: 'Maharashtra', pincode: '400018' }),
          o1Var.price,
          o1Var.mrp - o1Var.price,
          'FEXO10',
          1500,
          Math.round((o1Var.price - 1500) * 0.05),
          o1Var.price - 1500,
          'FXTRK8410IN'
        );
      db.prepare(
        `INSERT INTO order_items (order_id, product_id, variant_id, sku, product_name, brand_name, size_label, colour_name, unit_price, mrp_price, quantity, line_total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
      ).run(Number(o1Res.lastInsertRowid), productIds['savile-charcoal-double-breasted-suit'], o1Var.variantId, o1Var.sku, o1Var.name, o1Var.brand, o1Var.size, o1Var.colour, o1Var.price, o1Var.mrp, o1Var.price);

      const o2Res = db
        .prepare(
          `INSERT INTO orders (order_number, user_id, guest_email, address_snapshot_json, subtotal, discount_total, coupon_code, coupon_discount, delivery_fee, tax_amount, total_amount, payment_method, payment_status, order_status, tracking_code, created_at)
           VALUES (?, ?, ?, ?, ?, ?, '', 0, 0, ?, ?, 'Credit Card', 'paid', 'shipped', ?, datetime('now', '-2 days'))`
        )
        .run(
          'FX-2026-8419',
          rohanId,
          'rohan.kapoor@example.com',
          JSON.stringify({ fullName: 'Rohan Kapoor', mobile: '9811223344', line1: '22 Golf Links Enclave', city: 'New Delhi', state: 'Delhi', pincode: '110003' }),
          o2Var.price + o3Var.price,
          (o2Var.mrp - o2Var.price) + (o3Var.mrp - o3Var.price),
          Math.round((o2Var.price + o3Var.price) * 0.05),
          o2Var.price + o3Var.price,
          'FXTRK8419IN'
        );
      db.prepare(
        `INSERT INTO order_items (order_id, product_id, variant_id, sku, product_name, brand_name, size_label, colour_name, unit_price, mrp_price, quantity, line_total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
      ).run(Number(o2Res.lastInsertRowid), productIds['monaco-40mm-automatic-chronograph-watch'], o2Var.variantId, o2Var.sku, o2Var.name, o2Var.brand, o2Var.size, o2Var.colour, o2Var.price, o2Var.mrp, o2Var.price);
      db.prepare(
        `INSERT INTO order_items (order_id, product_id, variant_id, sku, product_name, brand_name, size_label, colour_name, unit_price, mrp_price, quantity, line_total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
      ).run(Number(o2Res.lastInsertRowid), productIds['minimalist-calfskin-court-sneakers'], o3Var.variantId, o3Var.sku, o3Var.name, o3Var.brand, o3Var.size, o3Var.colour, o3Var.price, o3Var.mrp, o3Var.price);
    }

    // 10. Seed Coupons
    const couponStmt = db.prepare(
      'INSERT INTO coupons (code, title, discount_type, discount_value, min_order_amount, max_discount, active) VALUES (?, ?, ?, ?, ?, ?, 1)'
    );
    couponStmt.run('FEXO10', '10% off Men’s New Season orders above ₹1,999', 'percent', 10, 1999, 1500);
    couponStmt.run('FEXOMEN500', 'Flat ₹500 off orders above ₹3,999', 'flat', 500, 3999, 500);
    couponStmt.run('FEXOFIRST', '15% Welcome Privilege for First Order', 'percent', 15, 2499, 2000);

    // 11. Seed Men's Hero & Promotional Banners
    const bannerStmt = db.prepare(
      'INSERT INTO banners (title, subtitle, cta_label, cta_href, image_url, slot_type, sort_order, active) VALUES (?, ?, ?, ?, ?, ?, ?, 1)'
    );
    bannerStmt.run(
      'FEXO – REDEFINING MODERN MEN’S STYLE · COMPLIMENTARY SHIPPING ABOVE ₹1,999 · USE FEXO10',
      'Exclusively curated men’s clothing, footwear, watches & grooming',
      'Shop New Arrivals',
      '/shop/new-arrivals',
      '',
      'announcement',
      1
    );
    bannerStmt.run(
      'DRESS BEYOND ORDINARY.',
      'Contemporary menswear, tailored silhouettes, footwear, and horology engineered for the modern wardrobe.',
      'SHOP MEN',
      '/shop/clothing',
      '/src/assets/images/hero_menswear_formal_1796562232143.jpg',
      'hero',
      1
    );
    bannerStmt.run(
      'ARCHITECTURAL WINTER TAILORING',
      'Double-breasted Italian virgin wool coats, structured blazers, and sharp pleated trousers.',
      'SHOP WINTER EDIT',
      '/collection/winter-collection',
      '/src/assets/images/hero_autumn_editorial_1796490701991.jpg',
      'hero',
      2
    );
    bannerStmt.run(
      'THE URBAN STREETWEAR CAPSULE',
      'Heavyweight linen overshirts, relaxed Japanese twill chinos, and Italian calfskin court sneakers.',
      'EXPLORE STREETWEAR',
      '/collection/streetwear',
      '/src/assets/images/hero_menswear_streetwear_1796562230128.jpg',
      'hero',
      3
    );
    bannerStmt.run(
      'CHRONOGRAPHS & GROOMING CRAFT',
      'Mechanical 316L steel watches paired with small-batch smoked oud fragrances and cedarwood rituals.',
      'EXPLORE WATCHES',
      '/shop/watches',
      '/src/assets/images/cat_watches_studio_1796562231433.jpg',
      'hero',
      4
    );

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  seedEnterpriseCms();
  seedEngagementSystem();
}
