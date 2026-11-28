// Supabase Edge Function: Server-side WhatsApp Business Cloud API Dispatcher
// Supports transactional order updates, pickup_reminder, back_in_stock, and special_offer notifications.
// Secrets required on server:
//   supabase secrets set WHATSAPP_ACCESS_TOKEN=... WHATSAPP_PHONE_NUMBER_ID=...

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const waToken = Deno.env.get('WHATSAPP_ACCESS_TOKEN');
  const waPhoneId = Deno.env.get('WHATSAPP_PHONE_NUMBER_ID');

  const supabase = createClient(supabaseUrl, serviceKey);
  const body = await req.json();
  const { order_id, event_type, recipient_mobile, language, custom_message } = body;

  const { data: settings } = await supabase.from('store_settings').select('*').eq('id', 1).single();

  // Standalone notifications (back_in_stock, special_offer)
  if (!order_id && recipient_mobile && custom_message) {
    const lang = ['en', 'ta', 'hi'].includes(language) ? language : 'en';
    const cleanMobile = String(recipient_mobile).replace(/[^0-9]/g, '').slice(-10);
    const toNumber = `91${cleanMobile}`;
    const templateName =
      lang === 'ta'
        ? settings?.whatsapp_template_ta || 'poonthalir_order_update_ta'
        : lang === 'hi'
        ? settings?.whatsapp_template_hi || 'poonthalir_order_update_hi'
        : settings?.whatsapp_template_en || 'poonthalir_order_update_en';

    if (!waToken || !waPhoneId) {
      await supabase.from('whatsapp_notifications').insert({
        order_id: null,
        event_type: event_type || 'special_offer',
        language: lang,
        recipient_mobile: toNumber,
        template_name: templateName,
        message_preview: custom_message,
        status: 'failed',
        error_message:
          'WhatsApp Cloud API credentials (WHATSAPP_ACCESS_TOKEN / WHATSAPP_PHONE_NUMBER_ID) not configured.',
        attempts: 1,
      });
      return new Response(
        JSON.stringify({ status: 'failed', error: 'WhatsApp credentials not configured on server.' }),
        { status: 200 }
      );
    }

    const res = await fetch(`https://graph.facebook.com/v21.0/${waPhoneId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${waToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: toNumber,
        type: 'text',
        text: { body: custom_message },
      }),
    });
    const resJson = await res.json().catch(() => ({}));
    await supabase.from('whatsapp_notifications').insert({
      order_id: null,
      event_type: event_type || 'special_offer',
      language: lang,
      recipient_mobile: toNumber,
      template_name: templateName,
      message_preview: custom_message,
      status: res.ok ? 'sent' : 'failed',
      provider_message_id: resJson?.messages?.[0]?.id || null,
      error_message: res.ok ? null : resJson?.error?.message || 'WhatsApp API error',
      attempts: 1,
    });
    return new Response(JSON.stringify({ status: res.ok ? 'sent' : 'failed', resJson }), { status: 200 });
  }

  // Order-scoped notifications
  const { data: order } = await supabase
    .from('customer_orders')
    .select('*, items:order_items(*)')
    .eq('id', order_id)
    .single();

  if (!order) {
    return new Response(JSON.stringify({ error: 'Order not found' }), { status: 404 });
  }

  if (!order.whatsapp_consent) {
    return new Response(JSON.stringify({ skipped: true, reason: 'Customer opted out' }), { status: 200 });
  }

  const lang = order.preferred_language || 'en';
  const templateName =
    lang === 'ta'
      ? settings?.whatsapp_template_ta || 'poonthalir_order_update_ta'
      : lang === 'hi'
      ? settings?.whatsapp_template_hi || 'poonthalir_order_update_hi'
      : settings?.whatsapp_template_en || 'poonthalir_order_update_en';

  const itemsText = (order.items || [])
    .map((i: Record<string, unknown>) => `${i.product_name} (${i.variant_name || i.unit_label}) x${i.quantity}`)
    .join(', ');

  const preview = `POONTHALIR SUPERMARKET | ${order.order_number} | ${event_type} | ${order.customer_name} | ${itemsText} | ₹${order.total_amount} | ${order.pickup_date} ${order.pickup_slot_label} | Pay at Store`;

  if (!waToken || !waPhoneId) {
    await supabase.from('whatsapp_notifications').upsert(
      {
        order_id: order.id,
        event_type,
        language: lang,
        recipient_mobile: `91${order.customer_mobile}`,
        template_name: templateName,
        message_preview: preview,
        status: 'failed',
        error_message: 'WhatsApp Cloud API credentials (WHATSAPP_ACCESS_TOKEN / WHATSAPP_PHONE_NUMBER_ID) not configured.',
        attempts: 1,
      },
      { onConflict: 'order_id,event_type' }
    );

    return new Response(
      JSON.stringify({
        status: 'failed',
        error: 'WhatsApp API credentials are not configured on the server.',
      }),
      { status: 200 }
    );
  }

  const graphRes = await fetch(`https://graph.facebook.com/v21.0/${waPhoneId}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${waToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: `91${order.customer_mobile}`,
      type: 'template',
      template: {
        name: templateName,
        language: { code: lang === 'ta' ? 'ta' : lang === 'hi' ? 'hi' : 'en' },
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: order.customer_name },
              { type: 'text', text: order.order_number },
              { type: 'text', text: itemsText },
              { type: 'text', text: `₹${order.total_amount}` },
              { type: 'text', text: `${order.pickup_date} (${order.pickup_slot_label})` },
              { type: 'text', text: event_type === 'pickup_reminder' ? 'Pickup Reminder' : order.order_status },
            ],
          },
        ],
      },
    }),
  });

  const graphBody = await graphRes.json().catch(() => ({}));
  const sent = graphRes.ok;

  await supabase.from('whatsapp_notifications').upsert(
    {
      order_id: order.id,
      event_type,
      language: lang,
      recipient_mobile: `91${order.customer_mobile}`,
      template_name: templateName,
      message_preview: preview,
      status: sent ? 'sent' : 'failed',
      provider_message_id: graphBody?.messages?.[0]?.id || null,
      error_message: sent ? null : graphBody?.error?.message || 'WhatsApp API delivery error',
      attempts: 1,
    },
    { onConflict: 'order_id,event_type' }
  );

  return new Response(JSON.stringify({ status: sent ? 'sent' : 'failed', graphBody }), { status: 200 });
});
