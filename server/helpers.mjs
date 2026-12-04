import crypto from 'node:crypto';

export function computeOfferPricing({
  mrp,
  offerPrice,
  offerStartDate,
  offerExpiryDate,
  offerEnabled = true,
  todayIst,
}) {
  const mrpNum = Number(mrp || 0);
  const hasRawOffer =
    offerPrice !== null &&
    offerPrice !== undefined &&
    offerPrice !== '' &&
    Number.isFinite(Number(offerPrice));
  const offerNum = hasRawOffer ? Number(offerPrice) : null;
  const enabled = offerEnabled === undefined || offerEnabled === null ? true : Boolean(offerEnabled);
  const start = String(offerStartDate || '').trim();
  const expiry = String(offerExpiryDate || '').trim();

  if (!Number.isFinite(mrpNum) || mrpNum <= 0) {
    return {
      mrp: 0,
      offer_price: 0,
      selling_price: 0,
      is_offer_active: false,
      offer_status: 'none',
      discount_percentage: 0,
      offer_enabled: false,
    };
  }

  if (offerNum === null || !(offerNum > 0) || !(offerNum < mrpNum)) {
    return {
      mrp: mrpNum,
      offer_price: mrpNum,
      selling_price: mrpNum,
      is_offer_active: false,
      offer_status: 'none',
      discount_percentage: 0,
      offer_enabled: false,
    };
  }

  if (!enabled) {
    return {
      mrp: mrpNum,
      offer_price: offerNum,
      selling_price: mrpNum,
      is_offer_active: false,
      offer_status: 'disabled',
      discount_percentage: 0,
      offer_enabled: false,
    };
  }

  if (start && todayIst && todayIst < start) {
    return {
      mrp: mrpNum,
      offer_price: offerNum,
      selling_price: mrpNum,
      is_offer_active: false,
      offer_status: 'upcoming',
      discount_percentage: 0,
      offer_enabled: true,
    };
  }

  if (expiry && todayIst && todayIst > expiry) {
    return {
      mrp: mrpNum,
      offer_price: offerNum,
      selling_price: mrpNum,
      is_offer_active: false,
      offer_status: 'expired',
      discount_percentage: 0,
      offer_enabled: true,
    };
  }

  return {
    mrp: mrpNum,
    offer_price: offerNum,
    selling_price: offerNum,
    is_offer_active: true,
    offer_status: 'active',
    discount_percentage: Math.max(1, Math.round(((mrpNum - offerNum) / mrpNum) * 100)),
    offer_enabled: true,
  };
}

export function validateOfferInput({
  mrp,
  offerPrice,
  offerStartDate,
  offerExpiryDate,
  offerEnabled,
  label = 'Product',
}) {
  const mrpNum = Number(mrp);
  if (!Number.isFinite(mrpNum) || mrpNum <= 0) {
    return { ok: false, error: `${label}: MRP must be greater than zero.` };
  }

  const rawOffer = offerPrice === undefined || offerPrice === null ? '' : String(offerPrice).trim();
  const start = String(offerStartDate || '').trim();
  const expiry = String(offerExpiryDate || '').trim();
  const enabledExplicitlyFalse = offerEnabled === false || offerEnabled === 0;

  if (rawOffer === '' || (enabledExplicitlyFalse && Number(rawOffer) === mrpNum)) {
    return {
      ok: true,
      mrp: Number(mrpNum.toFixed(2)),
      offer_price: Number(mrpNum.toFixed(2)),
      discount_percentage: 0,
      offer_start_date: '',
      offer_expiry_date: '',
      offer_enabled: false,
    };
  }

  const offerNum = Number(rawOffer);
  if (!Number.isFinite(offerNum) || offerNum <= 0) {
    return { ok: false, error: `${label}: Offer price must be greater than zero.` };
  }
  if (offerNum >= mrpNum) {
    return { ok: false, error: `${label}: Offer price must be lower than MRP (₹${mrpNum}).` };
  }
  if (start && !/^\d{4}-\d{2}-\d{2}$/.test(start)) {
    return { ok: false, error: `${label}: Invalid offer start date format.` };
  }
  if (expiry && !/^\d{4}-\d{2}-\d{2}$/.test(expiry)) {
    return { ok: false, error: `${label}: Invalid offer expiry date format.` };
  }
  if (start && expiry && expiry <= start) {
    return { ok: false, error: `${label}: Offer expiry date must be later than start date.` };
  }

  return {
    ok: true,
    mrp: Number(mrpNum.toFixed(2)),
    offer_price: Number(offerNum.toFixed(2)),
    discount_percentage: Math.max(1, Math.round(((mrpNum - offerNum) / mrpNum) * 100)),
    offer_start_date: start,
    offer_expiry_date: expiry,
    offer_enabled: offerEnabled === undefined || offerEnabled === null ? true : Boolean(offerEnabled),
  };
}

export function tierForLifetimePoints(lifetimePoints) {
  if (lifetimePoints >= 3500) return 'platinum';
  if (lifetimePoints >= 1500) return 'gold';
  if (lifetimePoints >= 500) return 'silver';
  return 'bronze';
}

export function tierDiscountPercent(tier) {
  if (tier === 'platinum') return 6;
  if (tier === 'gold') return 4;
  if (tier === 'silver') return 2;
  return 0;
}

export function generateReferralCode(mobile) {
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `PTL${String(mobile).slice(-4)}${suffix}`;
}

export function computeSinglePromoDiscount(promo, resolvedItems, discountBaseSubtotal, cartSubtotalForMinCheck = discountBaseSubtotal) {
  const targetIds = Array.isArray(promo.target_product_ids) ? promo.target_product_ids : [];
  const cap = promo.max_discount ? Number(promo.max_discount) : Infinity;
  const minCart = Number(promo.min_cart_value || 0);
  if (minCart > 0 && cartSubtotalForMinCheck < minCart) return 0;

  let raw = 0;
  switch (promo.promo_type) {
    case 'coupon_percent':
    case 'festival_campaign':
    case 'first_order':
    case 'customer_specific': {
      raw = (discountBaseSubtotal * Number(promo.discount_value || 0)) / 100;
      break;
    }
    case 'coupon_fixed':
    case 'min_cart_discount': {
      raw = Number(promo.discount_value || 0);
      break;
    }
    case 'category_offer': {
      const eligibleSum = resolvedItems
        .filter((e) => e.product.category_id && e.product.category_id === promo.category_id)
        .reduce((s, e) => s + e.lineTotal, 0);
      raw = (eligibleSum * Number(promo.discount_value || 0)) / 100;
      break;
    }
    case 'brand_offer': {
      const targetBrand = String(promo.brand_name || '').trim().toLowerCase();
      const eligibleSum = resolvedItems
        .filter((e) => e.product.brand.trim().toLowerCase() === targetBrand)
        .reduce((s, e) => s + e.lineTotal, 0);
      raw = (eligibleSum * Number(promo.discount_value || 0)) / 100;
      break;
    }
    case 'bogo':
    case 'buy_2_get_1': {
      const buyQty = promo.promo_type === 'buy_2_get_1' ? Math.max(2, Number(promo.buy_qty || 2)) : Math.max(1, Number(promo.buy_qty || 1));
      const getQty = Math.max(1, Number(promo.get_qty || 1));
      const groupSize = buyQty + getQty;
      for (const entry of resolvedItems) {
        const productEligible = targetIds.length === 0 || targetIds.includes(entry.product.id);
        const categoryEligible = !promo.category_id || entry.product.category_id === promo.category_id;
        if (!productEligible || !categoryEligible) continue;
        const unitPrice =
          entry.unitPrice !== undefined
            ? Number(entry.unitPrice)
            : entry.variant
              ? Number(entry.variant.selling_price ?? entry.variant.offer_price)
              : Number(entry.product.selling_price ?? entry.product.offer_price);
        const freeUnits = Math.floor(entry.qty / groupSize) * getQty;
        raw += freeUnits * unitPrice;
      }
      break;
    }
    case 'combo_bundle': {
      if (targetIds.length === 0) break;
      const inCartIds = new Set(resolvedItems.map((e) => e.product.id));
      const hasAll = targetIds.every((id) => inCartIds.has(id));
      if (hasAll) {
        const bundleSubtotal = resolvedItems
          .filter((e) => targetIds.includes(e.product.id))
          .reduce((s, e) => s + e.lineTotal, 0);
        raw = Math.min(bundleSubtotal, Number(promo.discount_value || 0));
      }
      break;
    }
    default:
      raw = 0;
  }

  return Math.max(0, Number(Math.min(raw, cap, discountBaseSubtotal).toFixed(2)));
}

export function normalizePromo(row) {
  let targetIds = [];
  try {
    targetIds = JSON.parse(row.target_product_ids || '[]');
    if (!Array.isArray(targetIds)) targetIds = [];
  } catch {
    targetIds = [];
  }
  return {
    ...row,
    target_product_ids: targetIds,
    discount_value: Number(row.discount_value || 0),
    max_discount: row.max_discount !== null && row.max_discount !== undefined ? Number(row.max_discount) : null,
    min_cart_value: Number(row.min_cart_value || 0),
    buy_qty: Number(row.buy_qty || 1),
    get_qty: Number(row.get_qty || 1),
    usage_limit: row.usage_limit !== null && row.usage_limit !== undefined ? Number(row.usage_limit) : null,
    usage_count: Number(row.usage_count || 0),
    per_customer_limit: row.per_customer_limit !== null && row.per_customer_limit !== undefined ? Number(row.per_customer_limit) : null,
    auto_apply: Boolean(row.auto_apply),
    is_active: Boolean(row.is_active),
  };
}

export async function evaluateCartPricing({
  db,
  todayIst,
  resolvedItems,
  subtotal,
  couponCode,
  cleanMobile,
  requestedRedeemPoints,
}) {
  const settings = await db.get('SELECT * FROM store_settings WHERE id = 1');
  const activePromos = (
    await db.all(
      `SELECT * FROM promotions
       WHERE is_active = 1 AND start_date <= ? AND end_date >= ?
       ORDER BY created_at DESC`,
      todayIst,
      todayIst
    )
  ).map(normalizePromo);

  let priorOrderCount = 0;
  if (cleanMobile) {
    priorOrderCount = (
      await db.get(
        `SELECT COUNT(*) AS cnt FROM customer_orders
         WHERE customer_mobile = ? AND order_status <> 'cancelled'`,
        cleanMobile
      )
    ).cnt;
  }

  const checkPromoEligibility = async (promo) => {
    if (promo.usage_limit !== null && promo.usage_count >= promo.usage_limit) {
      return 'Usage limit reached for this promotion.';
    }
    if (promo.promo_type === 'first_order' && cleanMobile && priorOrderCount > 0) {
      return 'This promotion is valid on first order only.';
    }
    if (promo.promo_type === 'customer_specific') {
      if (!cleanMobile || promo.target_mobile !== cleanMobile) {
        return 'This coupon is reserved for a specific customer mobile number.';
      }
    }
    if (promo.per_customer_limit !== null && cleanMobile) {
      const custUses = (
        await db.get(
          `SELECT COUNT(*) AS cnt FROM promotion_redemptions
           WHERE promotion_id = ? AND customer_mobile = ?`,
          promo.id,
          cleanMobile
        )
      ).cnt;
      if (custUses >= promo.per_customer_limit) {
        return 'You have already reached the usage limit for this coupon.';
      }
    }
    if (promo.min_cart_value > 0 && subtotal < promo.min_cart_value) {
      return `Minimum cart value of ₹${promo.min_cart_value} required.`;
    }
    return null;
  };

  // Best auto-applied promotion (prevents stacking abuse across multiple auto promos)
  let bestAutoPromo = null;
  let bestAutoDiscount = 0;
  for (const p of activePromos) {
    if (!p.auto_apply) continue;
    if (p.promo_type === 'first_order' && !cleanMobile) continue;
    if ((await checkPromoEligibility(p)) !== null) continue;
    const disc = computeSinglePromoDiscount(p, resolvedItems, subtotal);
    if (disc > bestAutoDiscount) {
      bestAutoDiscount = disc;
      bestAutoPromo = p;
    }
  }

  // Optional coupon code promotion
  let couponPromo = null;
  let couponDiscount = 0;
  let couponError = null;
  const trimmedCode = String(couponCode || '').trim().toUpperCase();
  if (trimmedCode) {
    const found = activePromos.find((p) => (p.code || '').toUpperCase() === trimmedCode);
    if (!found) {
      couponError = 'Invalid or expired coupon code.';
    } else {
      const eligErr = await checkPromoEligibility(found);
      if (eligErr) {
        couponError = eligErr;
      } else {
        const remainingAfterAuto = Math.max(0, Number((subtotal - bestAutoDiscount).toFixed(2)));
        couponDiscount = computeSinglePromoDiscount(found, resolvedItems, remainingAfterAuto, subtotal);
        if (couponDiscount <= 0) {
          couponError = 'Cart items do not qualify for this coupon.';
        } else {
          couponPromo = found;
        }
      }
    }
  }

  const appliedPromotions = [];
  if (bestAutoPromo && bestAutoDiscount > 0) {
    appliedPromotions.push({
      id: bestAutoPromo.id,
      code: bestAutoPromo.code,
      title: bestAutoPromo.title,
      promo_type: bestAutoPromo.promo_type,
      discount_amount: bestAutoDiscount,
    });
  }
  if (couponPromo && couponDiscount > 0) {
    appliedPromotions.push({
      id: couponPromo.id,
      code: couponPromo.code,
      title: couponPromo.title,
      promo_type: couponPromo.promo_type,
      discount_amount: couponDiscount,
    });
  }

  const totalPromoDiscount = Number((bestAutoDiscount + couponDiscount).toFixed(2));
  const afterPromo = Math.max(0, Number((subtotal - totalPromoDiscount).toFixed(2)));

  // Loyalty evaluation
  const loyaltyEnabled = Boolean(settings?.loyalty_enabled);
  const pointValueInr = Number(settings?.loyalty_point_value_inr || 1);
  const maxRedeemPct = Number(settings?.loyalty_max_redeem_percent || 25);
  const minRedeemPts = Number(settings?.loyalty_min_redeem_points || 20);
  const ptsPer100 = Number(settings?.loyalty_points_per_100 || 5);

  let account = null;
  if (loyaltyEnabled && cleanMobile && /^[6-9]\d{9}$/.test(cleanMobile)) {
    account = await db.get('SELECT * FROM loyalty_accounts WHERE customer_mobile = ?', cleanMobile);
  }

  const tier = account ? account.tier : 'bronze';
  const tierPct = tierDiscountPercent(tier);
  const tierDiscountAmount =
    account && tierPct > 0 ? Number(((afterPromo * tierPct) / 100).toFixed(2)) : 0;
  const afterTier = Math.max(0, Number((afterPromo - tierDiscountAmount).toFixed(2)));

  let maxRedeemablePoints = 0;
  let pointsRedeemed = 0;
  let pointsDiscount = 0;

  if (loyaltyEnabled && account && account.points_balance >= minRedeemPts && afterTier > 0) {
    const maxInr = (afterTier * maxRedeemPct) / 100;
    const capByPercent = Math.floor(maxInr / Math.max(0.01, pointValueInr));
    maxRedeemablePoints = Math.min(account.points_balance, capByPercent);
    const reqPts = Math.max(0, Math.floor(Number(requestedRedeemPoints || 0)));
    if (reqPts >= minRedeemPts) {
      pointsRedeemed = Math.min(reqPts, maxRedeemablePoints);
      pointsDiscount = Number(Math.min(afterTier, pointsRedeemed * pointValueInr).toFixed(2));
    }
  }

  const loyaltyDiscount = Number((tierDiscountAmount + pointsDiscount).toFixed(2));
  const finalTotal = Math.max(0, Number((afterPromo - loyaltyDiscount).toFixed(2)));
  const estimatedPointsEarned = loyaltyEnabled ? Math.floor(finalTotal / 100) * ptsPer100 : 0;

  return {
    subtotal,
    total_discount: Number((totalPromoDiscount + loyaltyDiscount).toFixed(2)),
    auto_discount: bestAutoDiscount,
    coupon_discount: couponDiscount,
    promo_discount: totalPromoDiscount,
    applied_promotions: appliedPromotions,
    primary_promotion: couponPromo || bestAutoPromo || null,
    coupon_error: couponError,
    loyalty: {
      enabled: loyaltyEnabled,
      account_exists: Boolean(account),
      points_balance: account ? Number(account.points_balance) : 0,
      tier,
      tier_discount_percent: tierPct,
      tier_discount_amount: tierDiscountAmount,
      max_redeemable_points: maxRedeemablePoints,
      point_value_inr: pointValueInr,
      points_redeemed: pointsRedeemed,
      loyalty_discount: loyaltyDiscount,
      estimated_points_earned: estimatedPointsEarned,
    },
    final_total: finalTotal,
  };
}
