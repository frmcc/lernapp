// prov · one-time: create the credit-pack products and prices in Stripe (STRIPE_SECRET_KEY)
const Stripe = require('stripe');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const stripeKey = process.env.STRIPE_SECRET_KEY;

if (!stripeKey || stripeKey.startsWith('sk_test_...')) {
  console.error("❌ ERROR: You must put your real STRIPE_SECRET_KEY in the .env file first!");
  process.exit(1);
}

// The webhook must reach the deployed app, never a local one.
const appUrl = (process.env.PUBLIC_ORIGIN || process.env.NEXTAUTH_URL || '').replace(/\/+$/, '');
if (!appUrl.startsWith('https://')) {
  console.error('❌ ERROR: PUBLIC_ORIGIN is not set — run it as: PUBLIC_ORIGIN=https://<your app> node scripts/setup-stripe.js');
  process.exit(1);
}

const stripe = new Stripe(stripeKey, { apiVersion: '2026-05-27.dahlia' });

const tiers = [
  { name: '500 Credits', amount: 499, currency: 'usd' },
  { name: '1,100 Credits', amount: 999, currency: 'usd' },
  { name: '2,400 Credits', amount: 1999, currency: 'usd' },
  { name: '6,500 Credits', amount: 4999, currency: 'usd' },
];

async function setup() {
  console.log("🚀 Setting up Stripe Products and Prices...\n");

  const results = [];

  for (let i = 0; i < tiers.length; i++) {
    const tier = tiers[i];
    console.log(`Creating product: ${tier.name}...`);
    
    // Create the Product
    const product = await stripe.products.create({
      name: tier.name,
      description: 'AI Credits for SRS Master',
    });

    // Create the Price
    const price = await stripe.prices.create({
      product: product.id,
      unit_amount: tier.amount,
      currency: tier.currency,
      currency_options: {
        eur: {
          unit_amount: tier.amount, // Set the exact same amount in EUR (e.g. 499 cents = €4.99)
        }
      }
    });

    results.push(`STRIPE_PRICE_ID_TIER${i + 1}="${price.id}"`);
    console.log(`✅ Created ${tier.name} (Price ID: ${price.id})`);
  }

  const webhook = await stripe.webhookEndpoints.create({
    url: `${appUrl}/api/webhook/stripe`,
    enabled_events: ['checkout.session.completed'],
  });

  results.push(`STRIPE_WEBHOOK_SECRET="${webhook.secret}"`);
  console.log(`✅ Created Webhook Endpoint (Secret: ${webhook.secret})`);

  console.log("\n🎉 Done! Copy the following lines into your .env file:\n");
  console.log(results.join('\n'));
  console.log("\n");
}

setup().catch(console.error);
