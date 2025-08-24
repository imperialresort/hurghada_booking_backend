// server.js
// Backend server for processing bookings via Stripe. This server accepts
// booking details from the front‑end, calculates the total amount for the
// stay and creates a Stripe Checkout session. Once the session is created
// the front‑end redirects the guest to Stripe’s hosted checkout page.

require('dotenv').config();

const express = require('express');
const cors = require('cors');
const Stripe = require('stripe');

// Initialise Stripe with your secret key from the environment. Do not
// hard‑code secret keys in code committed to version control.
const stripe = Stripe(process.env.STRIPE_SECRET_KEY);

const app = express();

// Middlewares
app.use(cors());
app.use(express.json());

/**
 * Calculate the number of nights between two ISO date strings. The end date
 * is not included in the count (i.e. check‑out on the day after check‑in
 * yields a single night).
 *
 * @param {string} checkin – ISO date string (YYYY‑MM‑DD)
 * @param {string} checkout – ISO date string (YYYY‑MM‑DD)
 * @returns {number} Number of nights
 */
function calculateNights(checkin, checkout) {
  const start = new Date(checkin);
  const end = new Date(checkout);
  const diffMs = end.getTime() - start.getTime();
  // Convert milliseconds to days
  return Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
}

/**
 * Placeholder for retrieving dynamic nightly pricing. If you have access to
 * PriceLabs or another revenue management service that exposes an API,
 * you can fetch the rate for each night here. For simplicity this
 * implementation returns a fixed base rate. Update this function to
 * integrate PriceLabs by using axios or fetch with your API key.
 *
 * @param {Date} date – Date of the night
 * @returns {Promise<number>} Price for the night
 */
async function getNightlyRate(date) {
  // TODO: Integrate with PriceLabs API to retrieve dynamic rates
  // Example pseudocode:
  // const response = await fetch(`https://api.pricelabs.co/v1/rates?date=${date.toISOString()}&listing_id=...`, {
  //   headers: { 'Authorization': `Bearer ${process.env.PRICELABS_API_KEY}` }
  // });
  // const data = await response.json();
  // return data.rate;

  // Until the API is integrated return a default rate
  return 100; // Price per night in your currency units
}

/**
 * Compute the total booking amount for the given stay. The amount is
 * calculated by summing the nightly rate for each night. If you choose not
 * to integrate dynamic pricing, replace the loop with a fixed rate.
 *
 * @param {string} checkin – ISO date string (YYYY‑MM‑DD)
 * @param {string} checkout – ISO date string (YYYY‑MM‑DD)
 * @returns {Promise<number>} Total amount in currency units
 */
async function calculateOrderAmount(checkin, checkout) {
  const nights = calculateNights(checkin, checkout);
  let total = 0;
  let currentDate = new Date(checkin);
  for (let i = 0; i < nights; i++) {
    // Retrieve nightly rate; for dynamic pricing, call the API
    const rate = await getNightlyRate(currentDate);
    total += rate;
    // Move to next night
    currentDate.setDate(currentDate.getDate() + 1);
  }
  return total;
}

app.post('/create-checkout-session', async (req, res) => {
  const { checkin, checkout, guests } = req.body;
  if (!checkin || !checkout) {
    return res.status(400).json({ error: 'Check‑in and check‑out dates are required.' });
  }
  try {
    const amount = await calculateOrderAmount(checkin, checkout);
    // Create a product name that includes the stay dates for clarity
    const productName = `Stay from ${checkin} to ${checkout} for ${guests || 1} guest(s)`;
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: [
        {
          price_data: {
            currency: 'usd',
            product_data: {
              name: productName,
            },
            // Convert to the smallest currency unit (cents)
            unit_amount: Math.round(amount * 100),
          },
          quantity: 1,
        },
      ],
      mode: 'payment',
      // Success and cancel URLs direct the user back to your site
      success_url: `${process.env.DOMAIN}/success.html`,
      cancel_url: `${process.env.DOMAIN}/cancel.html`,
    });
    res.json({ id: session.id });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Start the server on the specified port or default to 4242
const port = process.env.PORT || 4242;
app.listen(port, () => {
  console.log(`Stripe backend running on port ${port}`);
});