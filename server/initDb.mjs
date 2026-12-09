import crypto from 'node:crypto';

const CAT_TRANSLATIONS = {
  'rice-and-grains': ['அரிசி மற்றும் தானியங்கள்', 'चावल और अनाज'],
  'dals-and-pulses': ['பருப்பு வகைகள்', 'दाल और दलहन'],
  'cooking-oils': ['சமையல் எண்ணெய்கள்', 'खाना पकाने के तेल'],
  'spices-and-masalas': ['மசாலா மற்றும் பொடிகள்', 'मसाले और पाउडर'],
  'sugar-and-salt': ['சர்க்கரை மற்றும் உப்பு', 'चीनी और नमक'],
  'atta-and-flour': ['கோதுமை மற்றும் மாவு', 'आटा और बेसन'],
  'biscuits': ['பிஸ்கட்கள்', 'बिस्कुट'],
  'chocolates': ['சாக்லேட்கள்', 'चॉकलेट'],
  'snacks': ['தின்பண்டங்கள்', 'स्नैक्स और नमकीन'],
  'tea-and-coffee': ['டீ மற்றும் காபி', 'चाय और कॉफ़ी'],
  'milk-and-dairy': ['பால் மற்றும் பால் பொருட்கள்', 'दूध और डेयरी'],
  'soaps-and-personal-care': ['சோப்பு மற்றும் சுய பராமரிப்பு', 'साबुन और पर्सनल केयर'],
  'detergents-and-home-care': ['சலவை மற்றும் வீட்டு பராமரிப்பு', 'डिटर्जेंट और होम केयर'],
  'household-essentials': ['வீட்டு அத்தியாவசியங்கள்', 'घरेलू आवश्यक वस्तुएँ'],
  'beverages': ['பானங்கள்', 'पेय पदार्थ'],
};

const PROD_TRANSLATIONS = {
  'Sakthi Chilli Powder': ['Sakthi Chilli Powder (மிளகாய் தூள்)', 'Sakthi Chilli Powder (मिर्च पाउडर)', 'பல்வேறு எடைகளில் தூய சக்தி மிளகாய் தூள்.', 'विभिन्न वज़न में शुद्ध शक्ति मिर्च पाउडर।'],
  'Thanjavur Aged Ponni Boiled Rice': ['தஞ்சாவூர் பழைய பொன்னி புழுங்கல் அரிசி', 'तंजावुर पुरानी पोन्नी उबला चावल', 'தினசரி தென்னிந்திய உணவுக்கான உயர்தர தஞ்சாவூர் பொன்னி அரிசி.', 'दैनिक दक्षिण भारतीय भोजन के लिए प्रीमियम तंजावुर पोन्नी चावल।'],
  'Salem Soft Idli Rice': ['சேலம் மென்மையான இட்லி அரிசி', 'सलेम सॉफ्ट इडली चावल', 'மென்மையான இட்லி மற்றும் மொறுமொறுப்பான தோசைக்கான சிறப்பு அரிசி.', 'नरम इडली और कुरकुरे डोसे के लिए विशेष इडली चावल।'],
  'Kurnool Sona Masoori Steam Rice': ['கர்னூல் சோனா மசூரி ஸ்டீம் அரிசி', 'कुरनूल सोना मसूरी स्टीम राइस', 'குறைந்த மாவுச்சத்து கொண்ட இலகுவான தினசரி அரிசி.', 'कम स्टार्च वाला हल्का और सुगंधित दैनिक चावल।'],
  'Royal Reserve Aged Basmati Rice': ['ராயல் ரிசர்வ் பழைய பாஸ்மதி அரிசி', 'रॉयल रिज़र्व पुरानी बासमती चावल', 'பிரியாணி மற்றும் புலாவிற்கு 24 மாதங்கள் பழமையான நீள அரிசி.', 'बिरयानी और पुलाव के लिए 24 महीने पुराना लंबा बासमती चावल।'],
  'Unpolished Farm Toor Dal (Thuvaram Paruppu)': ['பாலிஷ் செய்யாத துவரம் பருப்பு', 'बिना पॉलिश की हुई तूर दाल', 'சுவையான சாம்பாருக்கு ஏற்ற கல் நீக்கப்பட்ட தங்கத் துவரம் பருப்பு.', 'स्वादिष्ट सांभर के लिए पत्थर-मुक्त सुनहरी तूर दाल।'],
  'Whole White Urad Dal (Ulundhu)': ['முழு வெள்ளை உளுத்தம் பருப்பு', 'साबुत सफेद उड़द दाल', 'பஞ்சு போன்ற இட்லி மற்றும் மெது வடை மாவுக்குச் சிறந்தது.', 'फूली हुई इडली और मेदू वड़ा बैटर के लिए उत्तम।'],
  'Cold-Pressed Virgin Sunflower Oil': ['மரச்செக்கு சூரியகாந்தி எண்ணெய்', 'कोल्ड-प्रेस्ड वर्जिन सूरजमुखी तेल', 'வைட்டமின் A & D நிறைந்த இதயத்திற்கு உகந்த சமையல் எண்ணெய்.', 'विटामिन A और D से भरपूर हल्का दैनिक खाना पकाने का तेल।'],
  'Chekku Cold-Pressed Gingelly (Sesame) Oil': ['செக்கு நல்லெண்ணெய் (எள் எண்ணெய்)', 'चेक्कु कोल्ड-प्रेस्ड तिल का तेल', 'பனை வெல்லம் சேர்த்து ஆட்டிய பாரம்பரிய மரச்செக்கு நல்லெண்ணெய்.', 'पारंपरिक लकड़ी की घानी से निकला शुद्ध तिल का तेल।'],
  'Erode Salem Turmeric Powder': ['ஈரோடு மஞ்சள் தூள்', 'इरोड सलेम हल्दी पाउडर', 'அதிக குர்குமின் கொண்ட தூய ஈரோடு மஞ்சள் தூள்.', 'उच्च करक्यूमिन युक्त शुद्ध इरोड हल्दी पाउडर।'],
  'Traditional Kongu Sambar Powder': ['பாரம்பரிய கொங்கு சாம்பார் பொடி', 'पारंपरिक कोंगु सांभर पाउडर', 'வறுத்த கொத்தமல்லி, மிளகாய், வெந்தயம் மற்றும் கறிவேப்பிலை கலவை.', 'भुना हुआ धनिया, लाल मिर्च, मेथी और करी पत्ते का सुगंधित मिश्रण।'],
  'Pure Sulphurless Crystal Sugar': ['சல்பர் இல்லாத சுத்தமான சர்க்கரை', 'शुद्ध सल्फर-मुक्त क्रिस्टल चीनी', 'சுத்தமான வெள்ளைக் கரும்பு சர்க்கரை.', 'हाइजीनिक रूप से पैक की गई शुद्ध सफेद गन्ने की चीनी।'],
  'Udangudi Karupatti (Palm Jaggery)': ['உடன்குடி கருப்பட்டி (பனை வெல்லம்)', 'उडनकुडी करुपट्टी (ताड़ का गुड़)', 'திருச்செந்தூர் பகுதியின் தாதுக்கள் நிறைந்த சுத்தமான பனை கருப்பட்டி.', 'खनिजों से भरपूर शुद्ध प्राकृतिक ताड़ का गुड़।'],
  'Stone-Ground Chakki Whole Wheat Atta': ['கல் அரைத்த முழு கோதுமை மாவு', 'चक्की से पिसा साबुत गेहूँ आटा', 'மென்மையான சப்பாத்திக்கு 100% ஷர்பதி கோதுமை மாவு.', 'नरम रोटियों के लिए 100% एमपी शरबती गेहूँ का आटा।'],
  'Artisan Kashmiri Butter Biscuits': ['காஷ்மீரி வெண்ணெய் பிஸ்கட்', 'आर्टिसन कश्मीरी बटर बिस्कुट', 'ஏலக்காய் சுவையுடன் மொறுமொறுப்பான வெண்ணெய் பிஸ்கட்கள்.', 'इलायची के स्वाद वाले कुरकुरे सुनहरे बटर कुकीज़।'],
  'Roasted Hazelnut Dark Chocolate': ['வறுத்த ஹேசல்நட் டார்க் சாக்லேட்', 'रोस्टेड हेज़लनट डार्क चॉकलेट', '70% டார்க் சாக்லேட் மற்றும் வறுத்த ஹேசல்நட்ஸ்.', 'भुने हुए हेज़लनट्स के साथ 70% डार्क चॉकलेट बार।'],
  'Roasted Pepper Cashews & Almonds': ['வறுத்த மிளகு முந்திரி & பாதாம்', 'भुने हुए काली मिर्च काजू और बादाम', 'கடல் உப்பு மற்றும் மிளகு சேர்த்து வறுத்த முந்திரி & பாதாம்.', 'समुद्री नमक और काली मिर्च के साथ हल्के भुने हुए काजू और बादाम।'],
  'Kumbakonam Degree Filter Coffee Blend': ['கும்பகோணம் டிகிரி பில்டர் காபி தூள்', 'कुंभकोणम डिग्री फ़िल्टर कॉफ़ी ब्लेंड', '80:20 அரபிகா மற்றும் சிக்கரி கலந்த அசல் டிகிரி காபி தூள்.', 'गाढ़ी झागदार दक्षिण भारतीय डिग्री कॉफ़ी के लिए 80:20 ब्लेंड।'],
  'Farm Fresh A2 Bilona Cow Ghee': ['பண்ணை A2 பசு நெய்', 'फार्म फ्रेश A2 बिलोना गाय का घी', 'மணமும் சுவையும் நிறைந்த பாரம்பரிய A2 பசு நெய்.', 'सुनहरे दानेदार बनावट वाला शुद्ध देसी A2 गाय का घी।'],
  'Mysore Sandal & Saffron Luxury Soap': ['மைசூர் சந்தனம் & குங்குமப்பூ சோப்பு', 'मैसूर चंदन और केसर लक्ज़री साबुन', 'சுத்தமான சந்தன எண்ணெய் கலந்த குளியல் சோப்பு.', 'शुद्ध चंदन के तेल से बना मॉइस्चराइज़िंग स्नान साबुन।'],
  'Argan & Black Seed Silk Shampoo': ['ஆர்கன் & கருஞ்சீரக ஷாம்பு', 'आर्गन और कलौंजी सिल्क शैम्पू', 'பளபளப்பான கூந்தலுக்கு சல்பேட் இல்லாத மூலிகை ஷாம்பு.', 'चमकदार बालों के लिए सल्फेट-मुक्त पोषक शैम्पू।'],
  'Ultra-Concentrate Liquid Detergent': ['செறிவூட்டப்பட்ட திரவ சலவை சோப்பு', 'अल्ट्रा-कंसंट्रेट लिक्विड डिटर्जेंट', 'துணிகளின் நிறம் மங்காமல் கறை நீக்கும் திரவ டிடர்ஜென்ட்.', 'कपड़ों के रंग सुरक्षित रखते हुए गहरे दाग हटाने वाला डिटर्जेंट।'],
  'Stainless Steel Spice & Storage Canister Set': ['எவர்சில்வர் மசாலா டப்பா தொகுப்பு', 'स्टेनलेस स्टील मसाला कंटेनर सेट', 'சமையலறைக்கான காற்றுப் புகாத ஸ்டெயின்லெஸ் ஸ்டீல் டப்பாக்கள்.', 'रसोई के लिए एयरटाइट स्टेनलेस स्टील स्टोरेज कंटेनर सेट।'],
  'Nilgiri Badam & Saffron Milk Mix': ['நீலகிரி பாதாம் & குங்குமப்பூ பால் பொடி', 'नीलगिरी बादाम और केसर मिल्क मिक्स', 'ஏலக்காய், பாதாம் மற்றும் குங்குமப்பூ கலந்த உடனடி பால் மிக்ஸ்.', 'इलायची और केसर से भरपूर इंस्टेंट बादाम मिल्क पाउडर।'],
};

async function addColIfMissing(db, table, col, def) {
  if (db.isPostgres) {
    const existing = await db.get(
      `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ? AND column_name = ?`,
      table,
      col
    );
    if (!existing) {
      await db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
    }
    return;
  }
  const cols = (await db.all(`PRAGMA table_info(${table})`)).map((c) => c.name);
  if (!cols.includes(col)) {
    await db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
  }
}

export async function initSchema(db) {
  const NOW_DEFAULT = db.isPostgres
    ? "TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')"
    : "(datetime('now'))";

  await db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );

    CREATE TABLE IF NOT EXISTS admin_users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE,
      email TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('super_admin', 'admin', 'editor')),
      password_hash TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );

    CREATE TABLE IF NOT EXISTS revoked_tokens (
      token_hash TEXT PRIMARY KEY,
      expires_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      name_ta TEXT,
      name_hi TEXT,
      slug TEXT NOT NULL UNIQUE,
      description TEXT,
      description_ta TEXT,
      description_hi TEXT,
      image_url TEXT,
      icon_name TEXT NOT NULL DEFAULT 'ShoppingBag',
      display_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT},
      updated_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );

    CREATE TABLE IF NOT EXISTS monthly_campaigns (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      subtitle TEXT,
      badge_text TEXT NOT NULL DEFAULT 'Monthly Mega Offers',
      banner_url TEXT,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT},
      updated_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      contact_person TEXT,
      phone TEXT,
      email TEXT,
      address TEXT,
      notes TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT},
      updated_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      name_ta TEXT,
      name_hi TEXT,
      brand TEXT NOT NULL,
      category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
      quantity_label TEXT NOT NULL,
      unit TEXT NOT NULL DEFAULT 'packet',
      stock_quantity INTEGER NOT NULL DEFAULT 50 CHECK (stock_quantity >= 0),
      low_stock_threshold INTEGER NOT NULL DEFAULT 10 CHECK (low_stock_threshold >= 0),
      sku TEXT,
      barcode TEXT,
      cost_price REAL,
      expiry_date TEXT,
      supplier_id TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
      description TEXT,
      description_ta TEXT,
      description_hi TEXT,
      image_url TEXT,
      original_price REAL NOT NULL CHECK (original_price > 0),
      offer_price REAL NOT NULL CHECK (offer_price > 0 AND offer_price <= original_price),
      discount_percentage INTEGER NOT NULL DEFAULT 0,
      offer_start_date TEXT NOT NULL,
      offer_expiry_date TEXT NOT NULL,
      deal_tag TEXT NOT NULL DEFAULT 'monthly_offer' CHECK (
        deal_tag IN ('todays_special', 'best_deal', 'limited_time', 'super_saver', 'monthly_offer')
      ),
      is_published INTEGER NOT NULL DEFAULT 1,
      is_featured INTEGER NOT NULL DEFAULT 0,
      has_variants INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT},
      updated_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );

    CREATE TABLE IF NOT EXISTS product_variants (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      variant_name TEXT NOT NULL,
      weight_value TEXT NOT NULL,
      weight_unit TEXT NOT NULL,
      mrp_price REAL NOT NULL CHECK (mrp_price > 0),
      offer_price REAL NOT NULL CHECK (offer_price > 0 AND offer_price <= mrp_price),
      cost_price REAL,
      discount_percentage INTEGER NOT NULL DEFAULT 0,
      stock_quantity INTEGER NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
      low_stock_threshold INTEGER NOT NULL DEFAULT 10 CHECK (low_stock_threshold >= 0),
      sku TEXT,
      barcode TEXT,
      expiry_date TEXT,
      image_url TEXT,
      offer_start_date TEXT,
      offer_expiry_date TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      display_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT},
      updated_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );

    CREATE TABLE IF NOT EXISTS store_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      store_name TEXT NOT NULL DEFAULT 'POONTHALIR SUPERMART',
      tagline TEXT NOT NULL DEFAULT 'More Savings. More Happiness. Every Month.',
      logo_url TEXT,
      phone TEXT NOT NULL DEFAULT '+91 9944118433',
      whatsapp_number TEXT NOT NULL DEFAULT '919944118433',
      email TEXT DEFAULT 'care@poonthalirsupermarket.com',
      address TEXT NOT NULL DEFAULT 'Near India 1 ATM, Thandicombu, Dindigul, Tamil Nadu',
      maps_url TEXT DEFAULT 'https://maps.google.com/?q=Near+India+1+ATM+Thandicombu+Dindigul',
      opening_hours TEXT NOT NULL DEFAULT 'Mon – Sun: 7:30 AM – 10:00 PM',
      legal_name TEXT,
      gstin TEXT,
      instagram_url TEXT DEFAULT 'https://instagram.com/poonthalirsupermarket',
      facebook_url TEXT DEFAULT 'https://facebook.com/poonthalirsupermarket',
      advance_booking_days INTEGER NOT NULL DEFAULT 7,
      pickup_instructions TEXT NOT NULL DEFAULT 'Collect your packed order directly from the POONTHALIR Store Pickup Express Counter. Pay via Cash, UPI, or Card when collecting your order.',
      timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
      minimum_order_value REAL NOT NULL DEFAULT 0,
      whatsapp_notifications_enabled INTEGER NOT NULL DEFAULT 1,
      whatsapp_template_en TEXT NOT NULL DEFAULT 'poonthalir_order_update_en',
      whatsapp_template_ta TEXT NOT NULL DEFAULT 'poonthalir_order_update_ta',
      whatsapp_template_hi TEXT NOT NULL DEFAULT 'poonthalir_order_update_hi',
      loyalty_enabled INTEGER NOT NULL DEFAULT 1,
      loyalty_points_per_100 INTEGER NOT NULL DEFAULT 5,
      loyalty_point_value_inr REAL NOT NULL DEFAULT 1,
      loyalty_max_redeem_percent INTEGER NOT NULL DEFAULT 25,
      loyalty_min_redeem_points INTEGER NOT NULL DEFAULT 20,
      referral_bonus_points INTEGER NOT NULL DEFAULT 50,
      birthday_coupon_discount REAL NOT NULL DEFAULT 10,
      updated_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );

    CREATE TABLE IF NOT EXISTS pickup_slots (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      max_capacity INTEGER NOT NULL DEFAULT 15 CHECK (max_capacity >= 1),
      is_active INTEGER NOT NULL DEFAULT 1,
      display_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT},
      updated_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );

    CREATE TABLE IF NOT EXISTS store_holidays (
      id TEXT PRIMARY KEY,
      holiday_date TEXT NOT NULL UNIQUE,
      reason TEXT NOT NULL DEFAULT 'Store Holiday',
      is_closed INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );

    CREATE TABLE IF NOT EXISTS promotions (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE,
      title TEXT NOT NULL,
      title_ta TEXT,
      title_hi TEXT,
      promo_type TEXT NOT NULL CHECK (
        promo_type IN (
          'coupon_percent','coupon_fixed','bogo','buy_2_get_1','combo_bundle',
          'min_cart_discount','category_offer','brand_offer','festival_campaign',
          'first_order','customer_specific'
        )
      ),
      discount_value REAL NOT NULL DEFAULT 0,
      max_discount REAL,
      min_cart_value REAL NOT NULL DEFAULT 0,
      category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
      brand_name TEXT,
      target_product_ids TEXT NOT NULL DEFAULT '[]',
      target_mobile TEXT,
      buy_qty INTEGER NOT NULL DEFAULT 1,
      get_qty INTEGER NOT NULL DEFAULT 1,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      usage_limit INTEGER,
      usage_count INTEGER NOT NULL DEFAULT 0,
      per_customer_limit INTEGER,
      auto_apply INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT},
      updated_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );

    CREATE TABLE IF NOT EXISTS customer_orders (
      id TEXT PRIMARY KEY,
      order_number TEXT NOT NULL UNIQUE,
      customer_name TEXT NOT NULL,
      customer_mobile TEXT NOT NULL,
      order_notes TEXT,
      pickup_date TEXT NOT NULL,
      pickup_slot_id TEXT REFERENCES pickup_slots(id) ON DELETE SET NULL,
      pickup_slot_label TEXT NOT NULL,
      subtotal REAL NOT NULL,
      total_amount REAL NOT NULL,
      promo_code TEXT,
      promotion_id TEXT REFERENCES promotions(id) ON DELETE SET NULL,
      promo_discount REAL NOT NULL DEFAULT 0,
      loyalty_points_used INTEGER NOT NULL DEFAULT 0,
      loyalty_discount REAL NOT NULL DEFAULT 0,
      loyalty_points_earned INTEGER NOT NULL DEFAULT 0,
      cancel_reason TEXT,
      cancellation_requested INTEGER NOT NULL DEFAULT 0,
      cancel_request_reason TEXT,
      refund_amount REAL NOT NULL DEFAULT 0,
      refund_notes TEXT,
      admin_notes TEXT,
      idempotency_key TEXT UNIQUE,
      payment_method TEXT NOT NULL DEFAULT 'pay_at_store',
      payment_status TEXT NOT NULL DEFAULT 'pending_payment' CHECK (payment_status IN ('pending_payment', 'paid_at_store', 'paid_upi', 'paid_cashfree', 'paid_payu', 'refunded')),
      order_status TEXT NOT NULL DEFAULT 'new_order' CHECK (
        order_status IN ('new_order', 'accepted', 'preparing', 'ready_for_pickup', 'collected', 'cancelled')
      ),
      customer_email TEXT,
      payment_gateway TEXT,
      payment_expires_at TEXT,
      stock_released INTEGER NOT NULL DEFAULT 0,
      preferred_language TEXT NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'ta', 'hi')),
      whatsapp_consent INTEGER NOT NULL DEFAULT 1,
      future_meta TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT},
      updated_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES customer_orders(id) ON DELETE CASCADE,
      product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
      variant_id TEXT REFERENCES product_variants(id) ON DELETE SET NULL,
      product_name TEXT NOT NULL,
      product_brand TEXT NOT NULL,
      unit_label TEXT NOT NULL,
      variant_name TEXT,
      variant_sku TEXT,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      unit_mrp REAL NOT NULL,
      unit_price REAL NOT NULL,
      line_total REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS promotion_redemptions (
      id TEXT PRIMARY KEY,
      promotion_id TEXT NOT NULL REFERENCES promotions(id) ON DELETE CASCADE,
      order_id TEXT NOT NULL REFERENCES customer_orders(id) ON DELETE CASCADE,
      customer_mobile TEXT NOT NULL,
      discount_amount REAL NOT NULL,
      created_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT},
      UNIQUE(promotion_id, order_id)
    );

    CREATE TABLE IF NOT EXISTS pickup_bookings (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL UNIQUE REFERENCES customer_orders(id) ON DELETE CASCADE,
      pickup_date TEXT NOT NULL,
      pickup_slot_id TEXT NOT NULL REFERENCES pickup_slots(id) ON DELETE RESTRICT,
      status TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('booked', 'cancelled')),
      created_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );

    CREATE TABLE IF NOT EXISTS purchase_entries (
      id TEXT PRIMARY KEY,
      supplier_id TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      variant_id TEXT REFERENCES product_variants(id) ON DELETE SET NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      unit_cost REAL NOT NULL CHECK (unit_cost >= 0),
      total_cost REAL NOT NULL CHECK (total_cost >= 0),
      invoice_no TEXT,
      expiry_date TEXT,
      notes TEXT,
      created_by_admin TEXT,
      created_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );

    CREATE TABLE IF NOT EXISTS stock_movements (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      variant_id TEXT REFERENCES product_variants(id) ON DELETE SET NULL,
      movement_type TEXT NOT NULL,
      quantity_delta INTEGER NOT NULL,
      stock_after INTEGER NOT NULL CHECK (stock_after >= 0),
      reason TEXT,
      reference_id TEXT,
      admin_email TEXT,
      created_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );

    CREATE TABLE IF NOT EXISTS product_activity_logs (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      action TEXT NOT NULL,
      summary TEXT NOT NULL,
      admin_email TEXT,
      created_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );

    CREATE TABLE IF NOT EXISTS loyalty_accounts (
      id TEXT PRIMARY KEY,
      customer_mobile TEXT NOT NULL UNIQUE,
      customer_name TEXT NOT NULL,
      points_balance INTEGER NOT NULL DEFAULT 0 CHECK (points_balance >= 0),
      lifetime_points INTEGER NOT NULL DEFAULT 0 CHECK (lifetime_points >= 0),
      tier TEXT NOT NULL DEFAULT 'bronze',
      birthday_mmdd TEXT,
      referral_code TEXT NOT NULL UNIQUE,
      referred_by_mobile TEXT,
      created_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT},
      updated_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );

    CREATE TABLE IF NOT EXISTS loyalty_transactions (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES loyalty_accounts(id) ON DELETE CASCADE,
      order_id TEXT REFERENCES customer_orders(id) ON DELETE SET NULL,
      tx_type TEXT NOT NULL,
      points_delta INTEGER NOT NULL,
      description TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );

    CREATE TABLE IF NOT EXISTS product_reviews (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      order_number TEXT NOT NULL,
      customer_mobile TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      review_text TEXT NOT NULL,
      is_verified_purchase INTEGER NOT NULL DEFAULT 1,
      is_approved INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT},
      UNIQUE(product_id, order_number, customer_mobile)
    );

    CREATE TABLE IF NOT EXISTS customer_feedback (
      id TEXT PRIMARY KEY,
      customer_name TEXT NOT NULL,
      customer_mobile TEXT NOT NULL,
      order_number TEXT,
      feedback_type TEXT NOT NULL DEFAULT 'feedback',
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      admin_reply TEXT,
      created_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT},
      updated_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );

    CREATE TABLE IF NOT EXISTS stock_alerts (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      variant_id TEXT REFERENCES product_variants(id) ON DELETE CASCADE,
      customer_mobile TEXT NOT NULL,
      preferred_language TEXT NOT NULL DEFAULT 'en',
      alert_type TEXT NOT NULL DEFAULT 'back_in_stock',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT},
      notified_at TEXT
    );

    CREATE TABLE IF NOT EXISTS order_status_history (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES customer_orders(id) ON DELETE CASCADE,
      from_status TEXT,
      to_status TEXT NOT NULL,
      note TEXT,
      changed_by TEXT NOT NULL DEFAULT 'system',
      created_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );

    CREATE TABLE IF NOT EXISTS whatsapp_notifications (
      id TEXT PRIMARY KEY,
      order_id TEXT REFERENCES customer_orders(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL CHECK (
        event_type IN (
          'order_created','accepted','preparing','ready_for_pickup',
          'cancelled','pickup_reminder','back_in_stock','special_offer'
        )
      ),
      language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'ta', 'hi')),
      recipient_mobile TEXT NOT NULL,
      template_name TEXT NOT NULL,
      message_preview TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'delivered', 'failed')),
      provider_message_id TEXT,
      error_message TEXT,
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT},
      updated_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );
  `);

  const columnsToEnsure = [
    ['admin_users', 'username', 'TEXT'],
    ['categories', 'name_ta', 'TEXT'],
    ['categories', 'name_hi', 'TEXT'],
    ['categories', 'description_ta', 'TEXT'],
    ['categories', 'description_hi', 'TEXT'],
    ['products', 'name_ta', 'TEXT'],
    ['products', 'name_hi', 'TEXT'],
    ['products', 'description_ta', 'TEXT'],
    ['products', 'description_hi', 'TEXT'],
    ['products', 'sku', 'TEXT'],
    ['products', 'barcode', 'TEXT'],
    ['products', 'cost_price', 'REAL'],
    ['products', 'expiry_date', 'TEXT'],
    ['products', 'supplier_id', 'TEXT'],
    ['product_variants', 'cost_price', 'REAL'],
    ['product_variants', 'expiry_date', 'TEXT'],
    ['product_variants', 'low_stock_threshold', 'INTEGER NOT NULL DEFAULT 10'],
    ['store_settings', 'minimum_order_value', 'REAL NOT NULL DEFAULT 0'],
    ['store_settings', 'whatsapp_notifications_enabled', 'INTEGER NOT NULL DEFAULT 1'],
    ['store_settings', 'whatsapp_template_en', "TEXT NOT NULL DEFAULT 'poonthalir_order_update_en'"],
    ['store_settings', 'whatsapp_template_ta', "TEXT NOT NULL DEFAULT 'poonthalir_order_update_ta'"],
    ['store_settings', 'whatsapp_template_hi', "TEXT NOT NULL DEFAULT 'poonthalir_order_update_hi'"],
    ['store_settings', 'loyalty_enabled', 'INTEGER NOT NULL DEFAULT 1'],
    ['store_settings', 'loyalty_points_per_100', 'INTEGER NOT NULL DEFAULT 5'],
    ['store_settings', 'loyalty_point_value_inr', 'REAL NOT NULL DEFAULT 1'],
    ['store_settings', 'loyalty_max_redeem_percent', 'INTEGER NOT NULL DEFAULT 25'],
    ['store_settings', 'loyalty_min_redeem_points', 'INTEGER NOT NULL DEFAULT 20'],
    ['store_settings', 'referral_bonus_points', 'INTEGER NOT NULL DEFAULT 50'],
    ['store_settings', 'birthday_coupon_discount', 'REAL NOT NULL DEFAULT 10'],
    ['customer_orders', 'preferred_language', "TEXT NOT NULL DEFAULT 'en'"],
    ['customer_orders', 'whatsapp_consent', 'INTEGER NOT NULL DEFAULT 1'],
    ['customer_orders', 'promo_code', 'TEXT'],
    ['customer_orders', 'promotion_id', 'TEXT'],
    ['customer_orders', 'promo_discount', 'REAL NOT NULL DEFAULT 0'],
    ['customer_orders', 'loyalty_points_used', 'INTEGER NOT NULL DEFAULT 0'],
    ['customer_orders', 'loyalty_discount', 'REAL NOT NULL DEFAULT 0'],
    ['customer_orders', 'loyalty_points_earned', 'INTEGER NOT NULL DEFAULT 0'],
    ['customer_orders', 'cancel_reason', 'TEXT'],
    ['customer_orders', 'cancellation_requested', 'INTEGER NOT NULL DEFAULT 0'],
    ['customer_orders', 'cancel_request_reason', 'TEXT'],
    ['customer_orders', 'refund_amount', 'REAL NOT NULL DEFAULT 0'],
    ['customer_orders', 'refund_notes', 'TEXT'],
    ['customer_orders', 'admin_notes', 'TEXT'],
    ['customer_orders', 'idempotency_key', 'TEXT'],
  ];

  for (const [table, col, def] of columnsToEnsure) {
    await addColIfMissing(db, table, col, def);
  }

  if (!db.isPostgres) {
    const wnInfo = await db.all('PRAGMA table_info(whatsapp_notifications)');
    const orderIdCol = wnInfo.find((c) => c.name === 'order_id');
    if (orderIdCol && orderIdCol.notnull === 1) {
      await db.exec(`
        CREATE TABLE whatsapp_notifications_new (
          id TEXT PRIMARY KEY,
          order_id TEXT REFERENCES customer_orders(id) ON DELETE CASCADE,
          event_type TEXT NOT NULL CHECK (
            event_type IN (
              'order_created','accepted','preparing','ready_for_pickup',
              'cancelled','pickup_reminder','back_in_stock','special_offer'
            )
          ),
          language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'ta', 'hi')),
          recipient_mobile TEXT NOT NULL,
          template_name TEXT NOT NULL,
          message_preview TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'delivered', 'failed')),
          provider_message_id TEXT,
          error_message TEXT,
          attempts INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO whatsapp_notifications_new SELECT * FROM whatsapp_notifications;
        DROP TABLE whatsapp_notifications;
        ALTER TABLE whatsapp_notifications_new RENAME TO whatsapp_notifications;
      `);
    }
  }

  await db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_users_username ON admin_users(username);
    CREATE INDEX IF NOT EXISTS idx_stock_movements_prod ON stock_movements(product_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_reviews_prod ON product_reviews(product_id, is_approved);
    CREATE INDEX IF NOT EXISTS idx_orders_mobile ON customer_orders(customer_mobile, created_at DESC);
  `);

  const BA_BOOL = db.isPostgres ? 'BOOLEAN NOT NULL DEFAULT FALSE' : 'INTEGER NOT NULL DEFAULT 0';
  const BA_TS = db.isPostgres ? 'TIMESTAMPTZ NOT NULL DEFAULT NOW()' : "TEXT NOT NULL DEFAULT (datetime('now'))";
  const BA_TS_NULL = db.isPostgres ? 'TIMESTAMPTZ' : 'TEXT';

  await db.exec(`
    CREATE TABLE IF NOT EXISTS "user" (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      "emailVerified" ${BA_BOOL},
      image TEXT,
      role TEXT NOT NULL DEFAULT 'customer',
      mobile TEXT,
      "createdAt" ${BA_TS},
      "updatedAt" ${BA_TS}
    );

    CREATE TABLE IF NOT EXISTS "session" (
      id TEXT PRIMARY KEY,
      "expiresAt" ${BA_TS},
      token TEXT NOT NULL UNIQUE,
      "createdAt" ${BA_TS},
      "updatedAt" ${BA_TS},
      "ipAddress" TEXT,
      "userAgent" TEXT,
      "userId" TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS "account" (
      id TEXT PRIMARY KEY,
      "accountId" TEXT NOT NULL,
      "providerId" TEXT NOT NULL,
      "userId" TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
      "accessToken" TEXT,
      "refreshToken" TEXT,
      "idToken" TEXT,
      "accessTokenExpiresAt" ${BA_TS_NULL},
      "refreshTokenExpiresAt" ${BA_TS_NULL},
      scope TEXT,
      password TEXT,
      "createdAt" ${BA_TS},
      "updatedAt" ${BA_TS}
    );

    CREATE TABLE IF NOT EXISTS "verification" (
      id TEXT PRIMARY KEY,
      identifier TEXT NOT NULL,
      value TEXT NOT NULL,
      "expiresAt" ${BA_TS},
      "createdAt" ${BA_TS_NULL},
      "updatedAt" ${BA_TS_NULL}
    );
  `);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS upi_payment_accounts (
      id TEXT PRIMARY KEY,
      upi_id TEXT NOT NULL,
      display_name TEXT NOT NULL,
      account_type TEXT NOT NULL DEFAULT 'personal' CHECK (account_type IN ('personal', 'business')),
      is_active INTEGER NOT NULL DEFAULT 1,
      created_by_admin TEXT,
      created_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT},
      deactivated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS upi_payment_attempts (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES customer_orders(id) ON DELETE CASCADE,
      order_number TEXT NOT NULL,
      receiving_upi_id TEXT NOT NULL,
      receiving_display_name TEXT NOT NULL,
      account_type TEXT NOT NULL DEFAULT 'personal' CHECK (account_type IN ('personal', 'business')),
      amount REAL NOT NULL CHECK (amount > 0),
      upi_uri TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PAYMENT_PENDING' CHECK (
        status IN ('PAYMENT_PENDING', 'UTR_SUBMITTED', 'EXPIRED', 'CANCELLED', 'PAID')
      ),
      utr_reference TEXT,
      utr_submitted_at TEXT,
      expires_at TEXT NOT NULL,
      verified_amount REAL,
      verified_by_admin_id TEXT,
      verified_by_admin_email TEXT,
      verified_at TEXT,
      created_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT},
      updated_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_upi_attempts_one_paid_per_order
      ON upi_payment_attempts(order_id) WHERE status = 'PAID';
    CREATE UNIQUE INDEX IF NOT EXISTS idx_upi_attempts_one_active_per_order
      ON upi_payment_attempts(order_id) WHERE status IN ('PAYMENT_PENDING', 'UTR_SUBMITTED');
    CREATE UNIQUE INDEX IF NOT EXISTS idx_upi_attempts_unique_paid_utr
      ON upi_payment_attempts(lower(utr_reference)) WHERE status = 'PAID' AND utr_reference IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_upi_attempts_order ON upi_payment_attempts(order_id, created_at DESC);
  `);

  // Safe migration of customer_orders.payment_status CHECK constraint to include 'paid_upi'
  if (db.isPostgres) {
    const chk = await db.get(
      `SELECT c.conname, pg_get_constraintdef(c.oid) AS def
       FROM pg_constraint c
       JOIN pg_class t ON t.oid = c.conrelid
       JOIN pg_namespace n ON n.oid = t.relnamespace
       WHERE n.nspname = 'public' AND t.relname = 'customer_orders'
         AND c.contype = 'c' AND pg_get_constraintdef(c.oid) LIKE '%payment_status%'`
    );
    if (chk && (!chk.def.includes('paid_upi') || !chk.def.includes('paid_cashfree') || !chk.def.includes('paid_payu'))) {
      const safeName = String(chk.conname).replace(/"/g, '');
      await db.exec(`ALTER TABLE customer_orders DROP CONSTRAINT "${safeName}"`);
      await db.exec(
        `ALTER TABLE customer_orders ADD CONSTRAINT customer_orders_payment_status_check CHECK (payment_status IN ('pending_payment', 'paid_at_store', 'paid_upi', 'paid_cashfree', 'paid_payu', 'refunded'))`
      );
    }
  } else {
    const coMaster = await db.get("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'customer_orders'");
    if (
      coMaster?.sql &&
      (!coMaster.sql.includes("'paid_upi'") || !coMaster.sql.includes("'paid_cashfree'") || !coMaster.sql.includes("'paid_payu'"))
    ) {
      const existingCols = (await db.all('PRAGMA table_info(customer_orders)')).map((c) => c.name);
      const targetCols = [
        'id',
        'order_number',
        'customer_name',
        'customer_mobile',
        'order_notes',
        'pickup_date',
        'pickup_slot_id',
        'pickup_slot_label',
        'subtotal',
        'total_amount',
        'promo_code',
        'promotion_id',
        'promo_discount',
        'loyalty_points_used',
        'loyalty_discount',
        'loyalty_points_earned',
        'cancel_reason',
        'cancellation_requested',
        'cancel_request_reason',
        'refund_amount',
        'refund_notes',
        'admin_notes',
        'idempotency_key',
        'payment_method',
        'payment_status',
        'order_status',
        'customer_email',
        'payment_gateway',
        'payment_expires_at',
        'stock_released',
        'preferred_language',
        'whatsapp_consent',
        'future_meta',
        'created_at',
        'updated_at',
      ];
      const copyCols = targetCols.filter((c) => existingCols.includes(c)).join(', ');
      const existingIndexes = await db.all(
        "SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'customer_orders' AND sql IS NOT NULL"
      );
      const existingTriggers = await db.all(
        "SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'customer_orders' AND sql IS NOT NULL"
      );

      // Safeguard 1: Execute PRAGMA foreign_keys = OFF outside the transaction
      await db.exec('PRAGMA foreign_keys = OFF;');
      try {
        await db.transaction(async (tx) => {
          await tx.exec(`
            CREATE TABLE customer_orders_new (
              id TEXT PRIMARY KEY,
              order_number TEXT NOT NULL UNIQUE,
              customer_name TEXT NOT NULL,
              customer_mobile TEXT NOT NULL,
              order_notes TEXT,
              pickup_date TEXT NOT NULL,
              pickup_slot_id TEXT REFERENCES pickup_slots(id) ON DELETE SET NULL,
              pickup_slot_label TEXT NOT NULL,
              subtotal REAL NOT NULL,
              total_amount REAL NOT NULL,
              promo_code TEXT,
              promotion_id TEXT REFERENCES promotions(id) ON DELETE SET NULL,
              promo_discount REAL NOT NULL DEFAULT 0,
              loyalty_points_used INTEGER NOT NULL DEFAULT 0,
              loyalty_discount REAL NOT NULL DEFAULT 0,
              loyalty_points_earned INTEGER NOT NULL DEFAULT 0,
              cancel_reason TEXT,
              cancellation_requested INTEGER NOT NULL DEFAULT 0,
              cancel_request_reason TEXT,
              refund_amount REAL NOT NULL DEFAULT 0,
              refund_notes TEXT,
              admin_notes TEXT,
              idempotency_key TEXT UNIQUE,
              payment_method TEXT NOT NULL DEFAULT 'pay_at_store',
              payment_status TEXT NOT NULL DEFAULT 'pending_payment' CHECK (payment_status IN ('pending_payment', 'paid_at_store', 'paid_upi', 'paid_cashfree', 'paid_payu', 'refunded')),
              order_status TEXT NOT NULL DEFAULT 'new_order' CHECK (
                order_status IN ('new_order', 'accepted', 'preparing', 'ready_for_pickup', 'collected', 'cancelled')
              ),
              customer_email TEXT,
              payment_gateway TEXT,
              payment_expires_at TEXT,
              stock_released INTEGER NOT NULL DEFAULT 0,
              preferred_language TEXT NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'ta', 'hi')),
              whatsapp_consent INTEGER NOT NULL DEFAULT 1,
              future_meta TEXT NOT NULL DEFAULT '{}',
              created_at TEXT NOT NULL DEFAULT (datetime('now')),
              updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            INSERT INTO customer_orders_new (${copyCols}) SELECT ${copyCols} FROM customer_orders;
            DROP TABLE customer_orders;
            ALTER TABLE customer_orders_new RENAME TO customer_orders;
          `);
          for (const idx of existingIndexes) {
            await tx.exec(`${idx.sql};`);
          }
          for (const trg of existingTriggers) {
            await tx.exec(`${trg.sql};`);
          }
        });
      } finally {
        await db.exec('PRAGMA foreign_keys = ON;');
      }
      const fkIssues = await db.all('PRAGMA foreign_key_check');
      if (fkIssues.length > 0) {
        throw new Error(`SQLite foreign_key_check failed after customer_orders migration: ${JSON.stringify(fkIssues)}`);
      }
    }
  }

  await db.exec(`
    CREATE TABLE IF NOT EXISTS cashfree_payments (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES customer_orders(id) ON DELETE CASCADE,
      order_number TEXT NOT NULL,
      cf_order_id TEXT,
      merchant_order_id TEXT NOT NULL UNIQUE,
      payment_session_id TEXT NOT NULL,
      amount REAL NOT NULL CHECK (amount > 0),
      currency TEXT NOT NULL DEFAULT 'INR',
      status TEXT NOT NULL DEFAULT 'CREATED' CHECK (
        status IN ('CREATED', 'PENDING', 'PAID', 'FAILED', 'CANCELLED', 'EXPIRED')
      ),
      cf_payment_id TEXT,
      bank_reference TEXT,
      payment_group TEXT,
      payment_message TEXT,
      verified_via TEXT CHECK (verified_via IN ('api', 'webhook', 'both')),
      raw_order_response TEXT,
      raw_payment_response TEXT,
      expires_at TEXT,
      paid_at TEXT,
      created_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT},
      updated_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_cashfree_one_paid_per_order
      ON cashfree_payments(order_id) WHERE status = 'PAID';
    CREATE UNIQUE INDEX IF NOT EXISTS idx_cashfree_unique_cf_payment_id
      ON cashfree_payments(cf_payment_id) WHERE status = 'PAID' AND cf_payment_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_cashfree_order ON cashfree_payments(order_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS cashfree_webhook_events (
      event_key TEXT PRIMARY KEY,
      event_type TEXT,
      merchant_order_id TEXT,
      cf_payment_id TEXT,
      processed_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );
  `);

  await addColIfMissing(db, 'cashfree_payments', 'expires_at', 'TEXT');

  // 006: Complete WhatsApp Business Notification System
  await db.exec(`
    CREATE TABLE IF NOT EXISTS whatsapp_senders (
      id TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      phone_number TEXT NOT NULL,
      phone_number_id TEXT NOT NULL UNIQUE,
      waba_id TEXT NOT NULL,
      waba_name TEXT,
      token_env_key TEXT NOT NULL DEFAULT 'WHATSAPP_ACCESS_TOKEN',
      api_version TEXT NOT NULL DEFAULT 'v21.0',
      verification_status TEXT NOT NULL DEFAULT 'pending_meta_verification' CHECK (
        verification_status IN ('verified', 'pending_meta_verification', 'invalid')
      ),
      connection_status TEXT NOT NULL DEFAULT 'not_configured' CHECK (
        connection_status IN ('connected', 'not_configured', 'configuration_error', 'token_expired', 'sender_unavailable')
      ),
      is_enabled INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 0,
      is_default INTEGER NOT NULL DEFAULT 0,
      last_verified_at TEXT,
      last_error TEXT,
      created_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT},
      updated_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );

    CREATE TABLE IF NOT EXISTS whatsapp_notification_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      default_language TEXT NOT NULL DEFAULT 'en' CHECK (default_language IN ('en', 'ta', 'hi')),
      fallback_language TEXT NOT NULL DEFAULT 'en' CHECK (fallback_language IN ('en', 'ta', 'hi')),
      order_created_enabled INTEGER NOT NULL DEFAULT 1,
      payment_confirmation_enabled INTEGER NOT NULL DEFAULT 1,
      payment_failed_enabled INTEGER NOT NULL DEFAULT 1,
      order_processing_enabled INTEGER NOT NULL DEFAULT 1,
      ready_for_pickup_enabled INTEGER NOT NULL DEFAULT 1,
      out_for_delivery_enabled INTEGER NOT NULL DEFAULT 1,
      order_completed_enabled INTEGER NOT NULL DEFAULT 1,
      cancelled_enabled INTEGER NOT NULL DEFAULT 1,
      refund_enabled INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );

    CREATE TABLE IF NOT EXISTS whatsapp_templates (
      id TEXT PRIMARY KEY,
      event_type TEXT NOT NULL,
      language TEXT NOT NULL CHECK (language IN ('en', 'ta', 'hi')),
      meta_template_name TEXT NOT NULL,
      meta_status TEXT NOT NULL DEFAULT 'pending' CHECK (meta_status IN ('approved', 'pending', 'rejected')),
      body_template TEXT NOT NULL,
      variables_json TEXT NOT NULL DEFAULT '[]',
      is_enabled INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT},
      UNIQUE (event_type, language)
    );

    CREATE TABLE IF NOT EXISTS whatsapp_webhook_events (
      event_key TEXT PRIMARY KEY,
      event_type TEXT,
      provider_message_id TEXT,
      status TEXT,
      processed_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );

    CREATE TABLE IF NOT EXISTS whatsapp_audit_logs (
      id TEXT PRIMARY KEY,
      admin_id TEXT,
      admin_email TEXT,
      action TEXT NOT NULL,
      target_id TEXT,
      details TEXT,
      created_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );
  `);

  const wnCols = [
    ['whatsapp_notifications', 'sender_id', 'TEXT'],
    ['whatsapp_notifications', 'sender_phone', 'TEXT'],
    ['whatsapp_notifications', 'error_code', 'TEXT'],
    ['whatsapp_notifications', 'is_permanent_error', 'INTEGER NOT NULL DEFAULT 0'],
    ['whatsapp_notifications', 'next_retry_at', 'TEXT'],
    ['whatsapp_notifications', 'max_attempts', 'INTEGER NOT NULL DEFAULT 4'],
    ['whatsapp_notifications', 'sent_at', 'TEXT'],
    ['whatsapp_notifications', 'delivered_at', 'TEXT'],
    ['whatsapp_notifications', 'read_at', 'TEXT'],
  ];
  for (const [table, col, def] of wnCols) {
    await addColIfMissing(db, table, col, def);
  }

  // Expand whatsapp_notifications event_type & status CHECK constraints safely
  if (db.isPostgres) {
    const evChk = await db.get(
      `SELECT c.conname, pg_get_constraintdef(c.oid) AS def
       FROM pg_constraint c
       JOIN pg_class t ON t.oid = c.conrelid
       JOIN pg_namespace n ON n.oid = t.relnamespace
       WHERE n.nspname = 'public' AND t.relname = 'whatsapp_notifications'
         AND c.contype = 'c' AND pg_get_constraintdef(c.oid) LIKE '%event_type%'`
    );
    if (evChk && !evChk.def.includes('payment_confirmation')) {
      const safeName = String(evChk.conname).replace(/"/g, '');
      await db.exec(`ALTER TABLE whatsapp_notifications DROP CONSTRAINT "${safeName}"`);
      await db.exec(
        `ALTER TABLE whatsapp_notifications ADD CONSTRAINT whatsapp_notifications_event_type_check CHECK (event_type IN ('order_created','accepted','preparing','ready_for_pickup','out_for_delivery','order_completed','cancelled','pickup_reminder','back_in_stock','special_offer','payment_confirmation','payment_failed','refund'))`
      );
    }
    const stChk = await db.get(
      `SELECT c.conname, pg_get_constraintdef(c.oid) AS def
       FROM pg_constraint c
       JOIN pg_class t ON t.oid = c.conrelid
       JOIN pg_namespace n ON n.oid = t.relnamespace
       WHERE n.nspname = 'public' AND t.relname = 'whatsapp_notifications'
         AND c.contype = 'c' AND pg_get_constraintdef(c.oid) LIKE '%status%'`
    );
    if (stChk && !stChk.def.includes('processing')) {
      const safeName = String(stChk.conname).replace(/"/g, '');
      await db.exec(`ALTER TABLE whatsapp_notifications DROP CONSTRAINT "${safeName}"`);
      await db.exec(
        `ALTER TABLE whatsapp_notifications ADD CONSTRAINT whatsapp_notifications_status_check CHECK (status IN ('pending','processing','sent','delivered','read','failed'))`
      );
    }
  } else {
    const wnMaster = await db.get("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'whatsapp_notifications'");
    if (wnMaster?.sql && (!wnMaster.sql.includes("'payment_confirmation'") || !wnMaster.sql.includes("'processing'"))) {
      const existingIndexes = await db.all(
        "SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'whatsapp_notifications' AND sql IS NOT NULL"
      );
      await db.exec('PRAGMA foreign_keys = OFF;');
      try {
        await db.transaction(async (tx) => {
          await tx.exec(`
            CREATE TABLE whatsapp_notifications_v2 (
              id TEXT PRIMARY KEY,
              order_id TEXT REFERENCES customer_orders(id) ON DELETE CASCADE,
              event_type TEXT NOT NULL CHECK (
                event_type IN (
                  'order_created','accepted','preparing','ready_for_pickup',
                  'out_for_delivery','order_completed','cancelled','pickup_reminder',
                  'back_in_stock','special_offer','payment_confirmation','payment_failed','refund'
                )
              ),
              language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'ta', 'hi')),
              recipient_mobile TEXT NOT NULL,
              template_name TEXT NOT NULL,
              message_preview TEXT NOT NULL,
              status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'sent', 'delivered', 'read', 'failed')),
              provider_message_id TEXT,
              error_message TEXT,
              attempts INTEGER NOT NULL DEFAULT 0,
              created_at TEXT NOT NULL DEFAULT (datetime('now')),
              updated_at TEXT NOT NULL DEFAULT (datetime('now')),
              sender_id TEXT,
              sender_phone TEXT,
              error_code TEXT,
              is_permanent_error INTEGER NOT NULL DEFAULT 0,
              next_retry_at TEXT,
              max_attempts INTEGER NOT NULL DEFAULT 4,
              sent_at TEXT,
              delivered_at TEXT,
              read_at TEXT
            );
            INSERT INTO whatsapp_notifications_v2 (
              id, order_id, event_type, language, recipient_mobile, template_name,
              message_preview, status, provider_message_id, error_message, attempts,
              created_at, updated_at, sender_id, sender_phone, error_code,
              is_permanent_error, next_retry_at, max_attempts, sent_at, delivered_at, read_at
            )
            SELECT
              id, order_id, event_type, language, recipient_mobile, template_name,
              message_preview, status, provider_message_id, error_message, attempts,
              created_at, updated_at, sender_id, sender_phone, error_code,
              is_permanent_error, next_retry_at, max_attempts, sent_at, delivered_at, read_at
            FROM whatsapp_notifications;
            DROP TABLE whatsapp_notifications;
            ALTER TABLE whatsapp_notifications_v2 RENAME TO whatsapp_notifications;
          `);
          for (const idx of existingIndexes) {
            await tx.exec(`${idx.sql};`);
          }
        });
      } finally {
        await db.exec('PRAGMA foreign_keys = ON;');
      }
      const fkIssues = await db.all('PRAGMA foreign_key_check');
      if (fkIssues.length > 0) {
        throw new Error(`SQLite foreign_key_check failed after whatsapp_notifications migration: ${JSON.stringify(fkIssues)}`);
      }
    }
  }

  await db.exec(`
    CREATE INDEX IF NOT EXISTS idx_wn_queue ON whatsapp_notifications(status, next_retry_at, created_at);
    CREATE INDEX IF NOT EXISTS idx_wn_provider_msg ON whatsapp_notifications(provider_message_id);
    CREATE INDEX IF NOT EXISTS idx_wn_order_event ON whatsapp_notifications(order_id, event_type);
  `);

  await db.run('INSERT INTO whatsapp_notification_settings (id) VALUES (1) ON CONFLICT DO NOTHING');

  const defaultTemplates = [
    [
      'order_created',
      'en',
      'poonthalir_order_confirmation_en',
      'Hello {{customer_name}},\n\nThank you for shopping with POONTHALIR!\nYour order {{order_number}} has been successfully received.\nOrder Amount: ₹{{amount}}\nPayment Status: {{payment_status}}\nPickup: {{pickup_time}}\n\nWe will notify you when your order is ready.',
      ['customer_name', 'order_number', 'amount', 'payment_status', 'pickup_time'],
    ],
    [
      'order_created',
      'ta',
      'poonthalir_order_confirmation_ta',
      'வணக்கம் {{customer_name}},\n\nPOONTHALIR SUPERMART-இல் ஆர்டர் செய்தமைக்கு நன்றி!\nஉங்கள் ஆர்டர் {{order_number}} வெற்றிகரமாக பெறப்பட்டது.\nதொகை: ₹{{amount}}\nகட்டண நிலை: {{payment_status}}\nநேரம்: {{pickup_time}}',
      ['customer_name', 'order_number', 'amount', 'payment_status', 'pickup_time'],
    ],
    [
      'order_created',
      'hi',
      'poonthalir_order_confirmation_hi',
      'नमस्ते {{customer_name}},\n\nPOONTHALIR से खरीदारी के लिए धन्यवाद!\nआपका ऑर्डर {{order_number}} सफलतापूर्वक प्राप्त हो गया है।\nराशि: ₹{{amount}}\nभुगतान स्थिति: {{payment_status}}\nसमय: {{pickup_time}}',
      ['customer_name', 'order_number', 'amount', 'payment_status', 'pickup_time'],
    ],
    [
      'payment_confirmation',
      'en',
      'poonthalir_payment_success_en',
      'Hello {{customer_name}},\n\nPayment received for POONTHALIR order {{order_number}}.\nAmount Paid: ₹{{amount}}\nPayment Status: {{payment_status}}\n\nThank you for shopping with POONTHALIR!',
      ['customer_name', 'order_number', 'amount', 'payment_status'],
    ],
    [
      'payment_confirmation',
      'ta',
      'poonthalir_payment_success_ta',
      'வணக்கம் {{customer_name}},\n\nPOONTHALIR ஆர்டர் {{order_number}}-க்கான கட்டணம் பெறப்பட்டது.\nசெலுத்திய தொகை: ₹{{amount}}\nகட்டண நிலை: {{payment_status}}',
      ['customer_name', 'order_number', 'amount', 'payment_status'],
    ],
    [
      'payment_confirmation',
      'hi',
      'poonthalir_payment_success_hi',
      'नमस्ते {{customer_name}},\n\nPOONTHALIR ऑर्डर {{order_number}} के लिए भुगतान प्राप्त हो गया है।\nभुगतान राशि: ₹{{amount}}\nभुगतान स्थिति: {{payment_status}}',
      ['customer_name', 'order_number', 'amount', 'payment_status'],
    ],
    [
      'payment_failed',
      'en',
      'poonthalir_payment_failed_en',
      'Hello {{customer_name}},\n\nPayment for POONTHALIR order {{order_number}} (₹{{amount}}) could not be completed.\nPlease retry your online payment from Order Tracking.',
      ['customer_name', 'order_number', 'amount'],
    ],
    [
      'payment_failed',
      'ta',
      'poonthalir_payment_failed_ta',
      'வணக்கம் {{customer_name}},\n\nPOONTHALIR ஆர்டர் {{order_number}} (₹{{amount}}) கட்டணம் முழுமையடையவில்லை.\nமீண்டும் முயற்சிக்கவும்.',
      ['customer_name', 'order_number', 'amount'],
    ],
    [
      'payment_failed',
      'hi',
      'poonthalir_payment_failed_hi',
      'नमस्ते {{customer_name}},\n\nPOONTHALIR ऑर्डर {{order_number}} (₹{{amount}}) का भुगतान पूरा नहीं हो सका।\nकृपया पुनः प्रयास करें।',
      ['customer_name', 'order_number', 'amount'],
    ],
    [
      'preparing',
      'en',
      'poonthalir_order_processing_en',
      'Hello {{customer_name}},\n\nYour POONTHALIR order {{order_number}} is now being packed and prepared.',
      ['customer_name', 'order_number'],
    ],
    [
      'preparing',
      'ta',
      'poonthalir_order_processing_ta',
      'வணக்கம் {{customer_name}},\n\nஉங்கள் POONTHALIR ஆர்டர் {{order_number}} இப்போது தயார் செய்யப்படுகிறது.',
      ['customer_name', 'order_number'],
    ],
    [
      'preparing',
      'hi',
      'poonthalir_order_processing_hi',
      'नमस्ते {{customer_name}},\n\nआपका POONTHALIR ऑर्डर {{order_number}} अभी पैक और तैयार किया जा रहा है।',
      ['customer_name', 'order_number'],
    ],
    [
      'ready_for_pickup',
      'en',
      'poonthalir_pickup_ready_en',
      'Hello {{customer_name}},\n\nYour POONTHALIR order {{order_number}} is ready for pickup.\nPickup Time: {{pickup_time}}\nPlease visit our store. Thank you!',
      ['customer_name', 'order_number', 'pickup_time'],
    ],
    [
      'ready_for_pickup',
      'ta',
      'poonthalir_pickup_ready_ta',
      'வணக்கம் {{customer_name}},\n\nஉங்கள் POONTHALIR ஆர்டர் {{order_number}} கடையில் பெறத் தயாராக உள்ளது.\nநேரம்: {{pickup_time}}\nநன்றி!',
      ['customer_name', 'order_number', 'pickup_time'],
    ],
    [
      'ready_for_pickup',
      'hi',
      'poonthalir_pickup_ready_hi',
      'नमस्ते {{customer_name}},\n\nआपका POONTHALIR ऑर्डर {{order_number}} पिकअप के लिए तैयार है।\nसमय: {{pickup_time}}\nकृपया स्टोर पर आएं। धन्यवाद!',
      ['customer_name', 'order_number', 'pickup_time'],
    ],
    [
      'out_for_delivery',
      'en',
      'poonthalir_delivery_en',
      'Hello {{customer_name}},\n\nYour POONTHALIR order {{order_number}} is out for delivery.\nThank you for shopping with us!',
      ['customer_name', 'order_number'],
    ],
    [
      'out_for_delivery',
      'ta',
      'poonthalir_delivery_ta',
      'வணக்கம் {{customer_name}},\n\nஉங்கள் POONTHALIR ஆர்டர் {{order_number}} டெலிவரிக்கு புறப்பட்டுள்ளது.\nநன்றி!',
      ['customer_name', 'order_number'],
    ],
    [
      'out_for_delivery',
      'hi',
      'poonthalir_delivery_hi',
      'नमस्ते {{customer_name}},\n\nआपका POONTHALIR ऑर्डर {{order_number}} डिलीवरी के लिए निकल चुका है।\nधन्यवाद!',
      ['customer_name', 'order_number'],
    ],
    [
      'order_completed',
      'en',
      'poonthalir_order_completed_en',
      'Hello {{customer_name}},\n\nYour POONTHALIR order {{order_number}} has been completed. Thank you for shopping with POONTHALIR!',
      ['customer_name', 'order_number'],
    ],
    [
      'order_completed',
      'ta',
      'poonthalir_order_completed_ta',
      'வணக்கம் {{customer_name}},\n\nஉங்கள் POONTHALIR ஆர்டர் {{order_number}} நிறைவடைந்தது. மீண்டும் வருக!',
      ['customer_name', 'order_number'],
    ],
    [
      'order_completed',
      'hi',
      'poonthalir_order_completed_hi',
      'नमस्ते {{customer_name}},\n\nआपका POONTHALIR ऑर्डर {{order_number}} पूरा हो गया है। POONTHALIR से खरीदारी के लिए धन्यवाद!',
      ['customer_name', 'order_number'],
    ],
    [
      'cancelled',
      'en',
      'poonthalir_order_cancelled_en',
      'Hello {{customer_name}},\n\nYour POONTHALIR order {{order_number}} has been cancelled. If you paid online, refund details will follow.',
      ['customer_name', 'order_number'],
    ],
    [
      'cancelled',
      'ta',
      'poonthalir_order_cancelled_ta',
      'வணக்கம் {{customer_name}},\n\nஉங்கள் POONTHALIR ஆர்டர் {{order_number}} ரத்து செய்யப்பட்டது.',
      ['customer_name', 'order_number'],
    ],
    [
      'cancelled',
      'hi',
      'poonthalir_order_cancelled_hi',
      'नमस्ते {{customer_name}},\n\nआपका POONTHALIR ऑर्डर {{order_number}} रद्द कर दिया गया है।',
      ['customer_name', 'order_number'],
    ],
    [
      'refund',
      'en',
      'poonthalir_refund_en',
      'Hello {{customer_name}},\n\nA refund of ₹{{amount}} for POONTHALIR order {{order_number}} has been recorded.',
      ['customer_name', 'order_number', 'amount'],
    ],
    [
      'refund',
      'ta',
      'poonthalir_refund_ta',
      'வணக்கம் {{customer_name}},\n\nPOONTHALIR ஆர்டர் {{order_number}}-க்கான ₹{{amount}} தொகை திருப்பி அளிக்கப்பட்டது.',
      ['customer_name', 'order_number', 'amount'],
    ],
    [
      'refund',
      'hi',
      'poonthalir_refund_hi',
      'नमस्ते {{customer_name}},\n\nPOONTHALIR ऑर्डर {{order_number}} के लिए ₹{{amount}} का रिफंड दर्ज किया गया है।',
      ['customer_name', 'order_number', 'amount'],
    ],
  ];

  for (const [ev, lang, metaName, bodyTpl, vars] of defaultTemplates) {
    await db.run(
      `INSERT INTO whatsapp_templates (id, event_type, language, meta_template_name, meta_status, body_template, variables_json, is_enabled)
       VALUES (?, ?, ?, ?, 'pending', ?, ?, 1) ON CONFLICT DO NOTHING`,
      `tpl_${ev}_${lang}`,
      ev,
      lang,
      metaName,
      bodyTpl,
      JSON.stringify(vars)
    );
  }

  // Migration 007: Smart Product Pricing, Offer Period & Enable/Disable Flag
  await addColIfMissing(db, 'products', 'offer_enabled', 'INTEGER NOT NULL DEFAULT 1');
  await addColIfMissing(db, 'product_variants', 'offer_enabled', 'INTEGER NOT NULL DEFAULT 1');

  // Migration 008: Legal Business Identity & GSTIN Fields
  await addColIfMissing(db, 'store_settings', 'legal_name', 'TEXT');
  await addColIfMissing(db, 'store_settings', 'gstin', 'TEXT');

  // Migration 009: PayU Hosted Checkout & Inventory Expiry Safeguards
  await addColIfMissing(db, 'customer_orders', 'customer_email', 'TEXT');
  await addColIfMissing(db, 'customer_orders', 'payment_gateway', 'TEXT');
  await addColIfMissing(db, 'customer_orders', 'payment_expires_at', 'TEXT');
  await addColIfMissing(db, 'customer_orders', 'stock_released', 'INTEGER NOT NULL DEFAULT 0');

  await db.exec(`
    CREATE TABLE IF NOT EXISTS payu_payments (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES customer_orders(id) ON DELETE CASCADE,
      order_number TEXT NOT NULL,
      gateway TEXT NOT NULL DEFAULT 'payu',
      txnid TEXT NOT NULL UNIQUE CHECK (length(txnid) <= 25),
      mihpayid TEXT,
      amount REAL NOT NULL CHECK (amount > 0),
      net_amount_debit REAL,
      additional_charges REAL,
      currency TEXT NOT NULL DEFAULT 'INR',
      status TEXT NOT NULL DEFAULT 'CREATED' CHECK (
        status IN ('CREATED', 'PENDING', 'PAID', 'FAILED', 'CANCELLED', 'EXPIRED')
      ),
      unmapped_status TEXT,
      payment_mode TEXT,
      bank_code TEXT,
      bank_ref_num TEXT,
      error_code TEXT,
      payment_message TEXT,
      verified_via TEXT CHECK (verified_via IN ('callback', 'api', 'webhook', 'both')),
      refund_request_id TEXT,
      refund_token TEXT,
      refund_status TEXT,
      raw_init_payload TEXT,
      raw_response_payload TEXT,
      expires_at TEXT,
      paid_at TEXT,
      created_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT},
      updated_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_payu_one_paid_per_order
      ON payu_payments(order_id) WHERE status = 'PAID';
    CREATE UNIQUE INDEX IF NOT EXISTS idx_payu_unique_mihpayid
      ON payu_payments(mihpayid) WHERE status = 'PAID' AND mihpayid IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_payu_order ON payu_payments(order_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS payu_webhook_events (
      event_key TEXT PRIMARY KEY,
      event_type TEXT,
      txnid TEXT,
      mihpayid TEXT,
      status TEXT,
      processed_at TEXT NOT NULL DEFAULT ${NOW_DEFAULT}
    );
  `);

  await db.run('INSERT INTO schema_migrations (id) VALUES (?) ON CONFLICT DO NOTHING', '001_initial_schema');
  await db.run('INSERT INTO schema_migrations (id) VALUES (?) ON CONFLICT DO NOTHING', '002_better_auth_tables');
  await db.run('INSERT INTO schema_migrations (id) VALUES (?) ON CONFLICT DO NOTHING', '003_upi_qr_payments');
  await db.run('INSERT INTO schema_migrations (id) VALUES (?) ON CONFLICT DO NOTHING', '004_cashfree_sandbox_payments');
  await db.run('INSERT INTO schema_migrations (id) VALUES (?) ON CONFLICT DO NOTHING', '005_cashfree_payment_status');
  await db.run('INSERT INTO schema_migrations (id) VALUES (?) ON CONFLICT DO NOTHING', '006_whatsapp_business_system');
  await db.run('INSERT INTO schema_migrations (id) VALUES (?) ON CONFLICT DO NOTHING', '007_smart_pricing_offers');
  await db.run('INSERT INTO schema_migrations (id) VALUES (?) ON CONFLICT DO NOTHING', '008_business_identity_settings');
  await db.run('INSERT INTO schema_migrations (id) VALUES (?) ON CONFLICT DO NOTHING', '009_payu_hosted_checkout');
}

export async function seedInitialData(db, { getIstNow, addDaysToIso, hashPassword }) {
  const { date: todayIst } = getIstNow();
  const adminUsername = (process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase();
  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@poonthalir.local').trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || '';
  const isProd = process.env.NODE_ENV === 'production';
  const weakPasswords = new Set(['admin@2026', 'admin123', 'password', '123456', 'poonthalir@2026']);
  const isWeakAdminPass = Boolean(adminPassword) && (weakPasswords.has(adminPassword.toLowerCase()) || adminPassword.length < 10);

  if (isProd && isWeakAdminPass) {
    console.warn('[Security Warning] Temporary or weak ADMIN_PASSWORD detected in production environment. Rotate ADMIN_PASSWORD.');
  }

  const adminCount = (await db.get('SELECT COUNT(*) AS count FROM admin_users')).count;
  if (adminCount === 0) {
    if (adminPassword && !(isProd && isWeakAdminPass)) {
      await db.run(
        'INSERT INTO admin_users (id, username, email, full_name, role, password_hash, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)',
        crypto.randomUUID(),
        adminUsername,
        adminEmail,
        'Poonthalir Store Manager',
        'super_admin',
        hashPassword(adminPassword)
      );
    } else if (isProd && isWeakAdminPass) {
      console.error('[Auth] Refusing to provision initial admin with a temporary/weak password in production.');
    } else {
      console.warn('[Auth] No admin_users exist and ADMIN_PASSWORD is not set in environment.');
    }
  } else {
    // Preserve existing admin accounts; only backfill missing username if null
    const existingByUsername = await db.get('SELECT id FROM admin_users WHERE lower(username) = ?', adminUsername);
    if (!existingByUsername) {
      const firstAdmin = await db.get('SELECT id, username FROM admin_users ORDER BY created_at ASC LIMIT 1');
      if (firstAdmin && !firstAdmin.username) {
        await db.run('UPDATE admin_users SET username = ? WHERE id = ?', adminUsername, firstAdmin.id);
      }
    }
    if (adminPassword && process.env.ADMIN_PROVISION_SYNC === '1' && !(isProd && isWeakAdminPass)) {
      const target = await db.get('SELECT id FROM admin_users WHERE lower(username) = ? OR lower(email) = ?', adminUsername, adminEmail);
      if (target) {
        await db.run('UPDATE admin_users SET password_hash = ?, is_active = 1 WHERE id = ?', hashPassword(adminPassword), target.id);
      }
    }
  }

  const settingsCount = (await db.get('SELECT COUNT(*) AS count FROM store_settings')).count;
  if (settingsCount === 0) {
    await db.run(
      `INSERT INTO store_settings (
        id, store_name, tagline, logo_url, phone, whatsapp_number, email, address, maps_url,
        opening_hours, instagram_url, facebook_url, advance_booking_days, pickup_instructions, timezone,
        minimum_order_value, whatsapp_notifications_enabled, whatsapp_template_en, whatsapp_template_ta, whatsapp_template_hi
      ) VALUES (1, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, 7, ?, 'Asia/Kolkata', 0, 1, 'poonthalir_order_update_en', 'poonthalir_order_update_ta', 'poonthalir_order_update_hi')`,
      'POONTHALIR SUPERMART',
      'More Savings. More Happiness. Every Month.',
      '+91 9944118433',
      '919944118433',
      'care@poonthalirsupermarket.com',
      'Near India 1 ATM, Thandicombu, Dindigul, Tamil Nadu',
      'https://maps.google.com/?q=Near+India+1+ATM+Thandicombu+Dindigul',
      'Mon – Sun: 7:30 AM – 10:00 PM',
      'https://instagram.com/poonthalirsupermarket',
      'https://facebook.com/poonthalirsupermarket',
      'Collect your packed order from our Store Pickup Express Counter using your Order ID during your selected pickup slot.'
    );
  } else {
    await db.run(
      `UPDATE store_settings SET store_name = 'POONTHALIR SUPERMART' WHERE UPPER(store_name) = 'POONTHALIR SUPERMARKET'`
    );
  }

  const supplierCount = (await db.get('SELECT COUNT(*) AS count FROM suppliers')).count;
  let defaultSupplierId = null;
  if (supplierCount === 0) {
    defaultSupplierId = crypto.randomUUID();
    await db.run(
      `INSERT INTO suppliers (id, name, contact_person, phone, email, address, notes, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
      defaultSupplierId,
      'Kongu Agro & Spice Distributors',
      'Senthil Nathan',
      '9842201122',
      'supply@konguagro.in',
      'Pollachi Main Road, Coimbatore',
      'Primary rice, pulses, and cold-pressed oil wholesale partner.'
    );
  } else {
    defaultSupplierId = (await db.get('SELECT id FROM suppliers LIMIT 1'))?.id || null;
  }

  const slotCount = (await db.get('SELECT COUNT(*) AS count FROM pickup_slots')).count;
  if (slotCount === 0) {
    const slots = [
      ['8:00 AM – 10:00 AM (Morning Express)', '08:00', '10:00', 15, 1],
      ['10:00 AM – 12:00 PM (Mid-Morning)', '10:00', '12:00', 20, 2],
      ['12:00 PM – 2:00 PM (Afternoon)', '12:00', '14:00', 15, 3],
      ['4:00 PM – 6:00 PM (Evening)', '16:00', '18:00', 25, 4],
      ['6:00 PM – 8:00 PM (Prime Evening)', '18:00', '20:00', 30, 5],
      ['8:00 PM – 9:30 PM (Late Pickup)', '20:00', '21:30', 15, 6],
    ];
    for (const s of slots) {
      await db.run(
        'INSERT INTO pickup_slots (id, label, start_time, end_time, max_capacity, is_active, display_order) VALUES (?, ?, ?, ?, ?, 1, ?)',
        crypto.randomUUID(),
        ...s
      );
    }
  }

  const catCount = (await db.get('SELECT COUNT(*) AS count FROM categories')).count;
  if (catCount === 0) {
    const tnCategories = [
      ['Rice and Grains', 'rice-and-grains', 'Ponni, Idli Rice, Sona Masoori, and Aged Basmati staples.', '/images/products/rice.jpg', 'Wheat', 1],
      ['Dals and Pulses', 'dals-and-pulses', 'Farm-fresh Toor Dal, Urad Dal, Moong Dal, and Chana.', '/images/products/flour.jpg', 'ShoppingBasket', 2],
      ['Cooking Oils', 'cooking-oils', 'Cold-pressed Gingelly Oil, Groundnut Oil, and Sunflower Oil.', '/images/products/oil.jpg', 'Flame', 3],
      ['Spices and Masalas', 'spices-and-masalas', 'Salem Turmeric, Guntur Chilli, and aromatic Sambar Powder.', '/images/products/snacks.jpg', 'Sparkles', 4],
      ['Sugar and Salt', 'sugar-and-salt', 'Crystal Cane Sugar, Organic Palm Jaggery, and Rock Salt.', '/images/products/sugar.jpg', 'ShoppingBasket', 5],
      ['Atta and Flour', 'atta-and-flour', 'Stone-ground Whole Wheat Chakki Atta and Ragi Flour.', '/images/products/flour.jpg', 'Wheat', 6],
      ['Biscuits', 'biscuits', 'Crisp butter cookies, digestive biscuits, and cream packs.', '/images/products/biscuits.jpg', 'Coffee', 7],
      ['Chocolates', 'chocolates', 'Artisan dark chocolates, hazelnut bars, and gift packs.', '/images/products/biscuits.jpg', 'Sparkles', 8],
      ['Snacks', 'snacks', 'Roasted cashews, spiced mixtures, and crisp savoury bites.', '/images/products/snacks.jpg', 'Coffee', 9],
      ['Tea and Coffee', 'tea-and-coffee', 'Traditional Tamil Nadu Degree Filter Coffee and Nilgiri Tea.', '/images/products/biscuits.jpg', 'Coffee', 10],
      ['Milk and Dairy', 'milk-and-dairy', 'Fresh milk, A2 Cow Ghee, curd, and paneer.', '/images/products/dairy.jpg', 'Milk', 11],
      ['Soaps and Personal Care', 'soaps-and-personal-care', 'Mysore sandal soaps, botanical shampoos, and grooming.', '/images/products/soap.jpg', 'Sparkles', 12],
      ['Detergents and Home Care', 'detergents-and-home-care', 'Concentrated liquid detergents and fabric care.', '/images/products/detergent.jpg', 'Home', 13],
      ['Household Essentials', 'household-essentials', 'Kitchen storage, cleaning tools, and daily utility supplies.', '/images/products/detergent.jpg', 'Home', 14],
      ['Beverages', 'beverages', 'Badam mix, rose milk syrup, fruit juices, and health drinks.', '/images/products/dairy.jpg', 'Coffee', 15],
    ];
    for (const c of tnCategories) {
      const [name, slug, desc, img, icon, ord] = c;
      const [ta, hi] = CAT_TRANSLATIONS[slug] || [null, null];
      await db.run(
        `INSERT INTO categories (id, name, name_ta, name_hi, slug, description, image_url, icon_name, display_order, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        crypto.randomUUID(),
        name,
        ta,
        hi,
        slug,
        desc,
        img,
        icon,
        ord
      );
    }
  } else {
    for (const [slug, [ta, hi]] of Object.entries(CAT_TRANSLATIONS)) {
      await db.run(
        'UPDATE categories SET name_ta = COALESCE(name_ta, ?), name_hi = COALESCE(name_hi, ?) WHERE slug = ?',
        ta,
        hi,
        slug
      );
    }
  }

  const existingProdCount = (await db.get('SELECT COUNT(*) AS count FROM products')).count;
  if (process.env.SEED_SAMPLE_PRODUCTS === '1' && existingProdCount < 15) {
    await db.run('DELETE FROM products');
    const cats = await db.all('SELECT id, slug FROM categories');
    const catBySlug = Object.fromEntries(cats.map((c) => [c.slug, c.id]));
    const startStr = addDaysToIso(todayIst, -5);
    const endMonth = addDaysToIso(todayIst, 25);
    const endSoon = addDaysToIso(todayIst, 5);

    const tnProducts = [
      ['Thanjavur Aged Ponni Boiled Rice', 'Poonthalir Select', 'rice-and-grains', '5 KG – 25 KG', 'KG', 90, 'Silky, non-sticky Thanjavur Ponni rice ideal for daily South Indian meals.', '/images/products/rice.jpg', 780, 625, startStr, endMonth, 'super_saver', 1],
      ['Salem Soft Idli Rice', 'Cauvery Mills', 'rice-and-grains', '5 KG', 'KG', 55, 'Specially parboiled short-grain rice for pillowy idlis and crispy dosas.', '/images/products/rice.jpg', 340, 265, startStr, endMonth, 'best_deal', 1],
      ['Kurnool Sona Masoori Steam Rice', 'Golden Harvest', 'rice-and-grains', '10 KG', 'KG', 30, 'Lightweight aromatic daily rice with low starch.', '/images/products/rice.jpg', 690, 560, startStr, endMonth, 'monthly_offer', 0],
      ['Royal Reserve Aged Basmati Rice', 'Poonthalir Select', 'rice-and-grains', '5 KG', 'KG', 28, 'Extra-long slender grains aged 24 months for biryani and pulao.', '/images/products/rice.jpg', 799, 549, startStr, endMonth, 'super_saver', 1],
      ['Unpolished Farm Toor Dal (Thuvaram Paruppu)', 'Kongu Farms', 'dals-and-pulses', '250 G – 1 KG', 'KG', 120, 'Stone-cleaned golden toor dal for rich, frothy sambar.', '/images/products/flour.jpg', 195, 152, startStr, endMonth, 'best_deal', 1],
      ['Whole White Urad Dal (Ulundhu)', 'Kongu Farms', 'dals-and-pulses', '1 KG', 'KG', 48, 'High-yield urad dal for fluffy idli and medu vada batter.', '/images/products/flour.jpg', 180, 144, startStr, endMonth, 'monthly_offer', 0],
      ['Cold-Pressed Virgin Sunflower Oil', 'GoldHarvest', 'cooking-oils', '1 L', 'L', 70, 'Light, heart-friendly daily cooking oil fortified with Vitamins A & D.', '/images/products/oil.jpg', 185, 149, startStr, endMonth, 'best_deal', 1],
      ['Chekku Cold-Pressed Gingelly (Sesame) Oil', 'Idhayam Heritage', 'cooking-oils', '250 ML – 1 L', 'L', 85, 'Traditional wooden-pressed gingelly oil with palm jaggery richness.', '/images/products/oil.jpg', 420, 349, startStr, endSoon, 'todays_special', 1],
      ['Sakthi Chilli Powder', 'Sakthi Masala', 'spices-and-masalas', '250 G – 1 KG', 'G', 100, 'Authentic sun-dried Guntur chilli powder packed in multiple household weights.', '/images/products/snacks.jpg', 100, 95, startStr, endMonth, 'best_deal', 1],
      ['Erode Salem Turmeric Powder', 'SpiceVault TN', 'spices-and-masalas', '200 G', 'G', 80, 'High-curcumin pure Erode turmeric milled at cool temperatures.', '/images/products/snacks.jpg', 85, 62, startStr, endMonth, 'monthly_offer', 0],
      ['Traditional Kongu Sambar Powder', 'Annapoorna Spices', 'spices-and-masalas', '250 G', 'G', 50, 'Slow-roasted coriander, red chilli, fenugreek, and curry leaf blend.', '/images/products/snacks.jpg', 145, 109, startStr, endSoon, 'todays_special', 1],
      ['Pure Sulphurless Crystal Sugar', 'Madhuram Gold', 'sugar-and-salt', '2 KG', 'KG', 90, 'Sparkling clean white cane sugar hygienically sealed.', '/images/products/sugar.jpg', 140, 98, startStr, endMonth, 'monthly_offer', 0],
      ['Udangudi Karupatti (Palm Jaggery)', 'Nellai Organics', 'sugar-and-salt', '500 G', 'G', 8, 'Pure mineral-rich palm jaggery blocks from Tiruchendur.', '/images/products/sugar.jpg', 240, 189, startStr, endSoon, 'limited_time', 1],
      ['Stone-Ground Chakki Whole Wheat Atta', 'Annapoorna Mills', 'atta-and-flour', '5 KG', 'KG', 40, '100% MP Sharbati wheat milled slow for soft chapatis.', '/images/products/flour.jpg', 360, 259, startStr, endMonth, 'super_saver', 1],
      ['Artisan Kashmiri Butter Biscuits', 'Imperial Bakehouse', 'biscuits', '400 G Tin', 'PACKET', 32, 'Crisp golden butter cookies with subtle cardamom notes.', '/images/products/biscuits.jpg', 280, 185, startStr, endSoon, 'todays_special', 1],
      ['Roasted Hazelnut Dark Chocolate', 'Velvet Cocoa', 'chocolates', '150 G Bar', 'PIECE', 45, '70% single-origin dark chocolate with roasted Piedmont hazelnuts.', '/images/products/biscuits.jpg', 260, 195, startStr, endSoon, 'limited_time', 0],
      ['Roasted Pepper Cashews & Almonds', 'Malabar Crown', 'snacks', '500 G', 'G', 22, 'Whole W180 cashews and California almonds lightly roasted.', '/images/products/snacks.jpg', 720, 499, startStr, endSoon, 'limited_time', 1],
      ['Kumbakonam Degree Filter Coffee Blend', 'Kaveri Roasters', 'tea-and-coffee', '100 G – 500 G', 'G', 110, '80:20 Arabica-Peaberry & Chicory roast for thick frothy degree coffee.', '/images/products/biscuits.jpg', 350, 279, startStr, endMonth, 'best_deal', 1],
      ['Farm Fresh A2 Bilona Cow Ghee', 'Nilgiri Heritage', 'milk-and-dairy', '250 ML – 1 L', 'ML', 65, 'Slow-churned cultured A2 cow ghee with golden granular aroma.', '/images/products/dairy.jpg', 540, 429, startStr, endSoon, 'todays_special', 1],
      ['Mysore Sandal & Saffron Luxury Soap', 'Kaveri Botanicals', 'soaps-and-personal-care', '1 BOX (4 Bars)', 'BOX', 50, 'Triple-milled moisturising bathing bars with pure sandalwood oil.', '/images/products/soap.jpg', 340, 219, startStr, endMonth, 'best_deal', 0],
      ['Argan & Black Seed Silk Shampoo', 'Aurelia Naturals', 'soaps-and-personal-care', '650 ML', 'ML', 26, 'Sulphate-free nourishing formula for smooth, luminous hair.', '/images/products/shampoo.jpg', 650, 425, startStr, endSoon, 'limited_time', 1],
      ['Ultra-Concentrate Liquid Detergent', 'SparklePro', 'detergents-and-home-care', '2 L', 'L', 38, 'Deep-enzyme stain removal gentle on colours and hand wash.', '/images/products/detergent.jpg', 490, 329, startStr, endMonth, 'super_saver', 0],
      ['Stainless Steel Spice & Storage Canister Set', 'Poonthalir Home', 'household-essentials', '1 BOX (3 Pcs)', 'BOX', 18, 'Airtight food-grade steel containers for kitchen pantry.', '/images/products/detergent.jpg', 899, 649, startStr, endMonth, 'limited_time', 0],
      ['Nilgiri Badam & Saffron Milk Mix', 'Nilgiri Heritage', 'beverages', '500 G', 'G', 40, 'Instant almond & saffron milk powder enriched with cardamom.', '/images/products/dairy.jpg', 320, 249, startStr, endMonth, 'monthly_offer', 0],
    ];

    for (let idx = 0; idx < tnProducts.length; idx += 1) {
      const p = tnProducts[idx];
      const [name, brand, catSlug, qty, unit, stock, desc, img, orig, offer, sDate, eDate, tag, feat] = p;
      const discount = Math.round(((orig - offer) / orig) * 100);
      const [nameTa, nameHi, descTa, descHi] = PROD_TRANSLATIONS[name] || [null, null, null, null];
      const sku = `PTL-${String(idx + 101)}`;
      const barcode = `89040010${String(idx + 101)}`;
      const costPrice = Number((offer * 0.82).toFixed(2));
      const expDate = ['biscuits', 'chocolates', 'milk-and-dairy', 'beverages'].includes(catSlug)
        ? addDaysToIso(todayIst, idx % 2 === 0 ? 18 : 90)
        : addDaysToIso(todayIst, 180);

      await db.run(
        `INSERT INTO products (
          id, name, name_ta, name_hi, brand, category_id, quantity_label, unit, stock_quantity, low_stock_threshold,
          sku, barcode, cost_price, expiry_date, supplier_id,
          description, description_ta, description_hi, image_url, original_price, offer_price, discount_percentage,
          offer_start_date, offer_expiry_date, deal_tag, is_published, is_featured, has_variants
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 10, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0)`,
        crypto.randomUUID(), name, nameTa, nameHi, brand, catBySlug[catSlug] || null, qty, unit, stock,
        sku, barcode, costPrice, expDate, defaultSupplierId,
        desc, descTa, descHi, img, orig, offer, discount, sDate, eDate, tag, feat
      );
    }
  }

  const promoCount = (await db.get('SELECT COUNT(*) AS count FROM promotions')).count;
  if (promoCount === 0) {
    const startP = addDaysToIso(todayIst, -3);
    const endP = addDaysToIso(todayIst, 45);
    const dalsCat = await db.get("SELECT id FROM categories WHERE slug = 'dals-and-pulses'");

    await db.run(
      `INSERT INTO promotions (
        id, code, title, title_ta, title_hi, promo_type, discount_value, max_discount, min_cart_value,
        category_id, brand_name, target_product_ids, target_mobile, buy_qty, get_qty,
        start_date, end_date, usage_limit, per_customer_limit, auto_apply, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, 1)`,
      crypto.randomUUID(), 'WELCOME10', 'First Order Welcome 10% OFF',
      'முதல் ஆர்டர் 10% தள்ளுபடி', 'पहले ऑर्डर पर 10% की छूट',
      'first_order', 10, 150, 250, null, null, '[]', 1, 1, startP, endP, 500, 1, 0
    );
    await db.run(
      `INSERT INTO promotions (
        id, code, title, title_ta, title_hi, promo_type, discount_value, max_discount, min_cart_value,
        category_id, brand_name, target_product_ids, target_mobile, buy_qty, get_qty,
        start_date, end_date, usage_limit, per_customer_limit, auto_apply, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, 1)`,
      crypto.randomUUID(), 'PTLSAVE50', 'Flat ₹50 OFF on Orders Above ₹600',
      '₹600-க்கு மேல் ₹50 தள்ளுபடி', '₹600 से अधिक पर ₹50 की सीधी छूट',
      'coupon_fixed', 50, 50, 600, null, null, '[]', 1, 1, startP, endP, 300, 3, 0
    );
    await db.run(
      `INSERT INTO promotions (
        id, code, title, title_ta, title_hi, promo_type, discount_value, max_discount, min_cart_value,
        category_id, brand_name, target_product_ids, target_mobile, buy_qty, get_qty,
        start_date, end_date, usage_limit, per_customer_limit, auto_apply, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, 1)`,
      crypto.randomUUID(), 'KONGUDAL5', '5% Extra OFF on Dals & Pulses',
      'பருப்பு வகைகளுக்கு கூடுதல் 5% தள்ளுபடி', 'दाल और दलहन पर अतिरिक्त 5% छूट',
      'category_offer', 5, 100, 0, dalsCat?.id || null, null, '[]', 1, 1, startP, endP, 250, 5, 0
    );
  }

  const campaignCount = (await db.get('SELECT COUNT(*) AS count FROM monthly_campaigns')).count;
  if (campaignCount === 0) {
    await db.run(
      `INSERT INTO monthly_campaigns (id, title, subtitle, badge_text, banner_url, start_date, end_date, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
      crypto.randomUUID(),
      'Tamil Nadu Mega Monthly Harvest Sale',
      'Select your preferred pack weight & order online for store pickup. Pay at store.',
      'Monthly Mega Edition',
      '/images/hero-banner.jpg',
      addDaysToIso(todayIst, -5),
      addDaysToIso(todayIst, 25)
    );
  }
}

