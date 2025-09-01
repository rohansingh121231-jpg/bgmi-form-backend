 // जरूरी पैकेजेज को बुला रहे हैं
const express = require('express');
const cors = require('cors');
const axios = require('axios');
const Razorpay = require('razorpay');
const crypto = require('crypto');
const serverless = require('serverless-http');

// सर्वर ऐप बना रहे हैं
const app = express();

// Middleware का इस्तेमाल
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// --- सीक्रेट्स की जानकारी ---
const RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID;
const RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET;
const GOOGLE_SCRIPT_COUPON_URL = process.env.GOOGLE_SCRIPT_COUPON_URL;
const GOOGLE_SCRIPT_SUBMIT_URL = process.env.GOOGLE_SCRIPT_SUBMIT_URL;

// 🕵️‍♂️ कैमरा #1: चेक करते हैं कि इंजन स्टार्ट होने पर उसे URLs मिले या नहीं।
console.log("इंजन का नया वर्जन स्टार्ट हुआ। गूगल स्क्रिप्ट का कूपन URL है:", GOOGLE_SCRIPT_COUPON_URL);
console.log("Razorpay Key ID है:", RAZORPAY_KEY_ID ? "हाँ, मिली है" : "नहीं, नहीं मिली!");

// Razorpay का इंस्टैंस
const instance = new Razorpay({
  key_id: RAZORPAY_KEY_ID,
  key_secret: RAZORPAY_KEY_SECRET,
});

// --- रास्तों (Routes) की सीधी वायरिंग ---

// 1. कूपन चेक करने का रास्ता
app.post('/api/validate-coupon', async (req, res) => {
  const { couponCode } = req.body;
  
  // 🕵️‍♂️ कैमरा #2: चेक करते हैं कि कूपन फंक्शन चला और उसे ब्लॉगर से क्या मिला।
  console.log(`कूपन फंक्शन चला। ब्लॉगर से मिला कूपन कोड: '${couponCode}'`);
  
  try {
    const response = await axios.get(`${GOOGLE_SCRIPT_COUPON_URL}?action=coupon&coupon=${couponCode}`);
    
    // 🕵️‍♂️ कैमरा #3: अगर गूगल से जवाब आया, तो देखते हैं क्या आया।
    console.log("गूगल से सफलतापूर्वक जवाब मिला:", response.data);
    
    res.json(response.data);
  } catch (error) {
    // 🕵️‍♂️ कैमरा #4: अगर गूगल को रिक्वेस्ट भेजने में कोई एरर आया, तो देखते हैं क्या एरर है।
    console.error('कूपन चेक करने में गूगल से एरर आया:', error.message);
    res.status(500).json({ error: 'Failed to validate coupon' });
  }
});

// 2. Razorpay का ऑर्डर बनाने का रास्ता
app.post('/api/create-order', async (req, res) => {
  console.log("पेमेंट ऑर्डर बनाने का फंक्शन चला।");
  const { amount, currency = 'INR' } = req.body;
  try {
    const options = { amount, currency, receipt: `receipt_${new Date().getTime()}` };
    const order = await instance.orders.create(options);
    console.log("Razorpay ऑर्डर सफलतापूर्वक बन गया।");
    res.json(order);
  } catch (error) {
    console.error('Razorpay ऑर्डर बनाने में एरर आया:', error.message);
    res.status(500).json({ error: 'Failed to create Razorpay order' });
  }
});

// 3. पेमेंट वेरिफाई करने का रास्ता
app.post('/api/verify-payment', async (req, res) => {
  console.log("पेमेंट वेरिफाई करने का फंक्शन चला।");
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature, formData } = req.body;
  const shasum = crypto.createHmac('sha256', RAZORPAY_KEY_SECRET);
  shasum.update(`${razorpay_order_id}|${razorpay_payment_id}`);
  const digest = shasum.digest('hex');
  if (digest !== razorpay_signature) {
    return res.status(400).json({ status: 'failure', message: 'Invalid payment signature.' });
  }
  try {
    const dataToSubmit = { ...formData, paymentId: razorpay_payment_id, paymentStatus: 'Success', submittedFrom: 'BGMI Secure Form', uniqueId: "WIN" + Math.floor(Math.random() * 1000000), timestamp: new Date().toISOString() };
    const query = new URLSearchParams(dataToSubmit).toString();
    const finalUrl = `${GOOGLE_SCRIPT_SUBMIT_URL}?${query}`;
    await axios.get(finalUrl);
    console.log("डेटा गूगल शीट में सफलतापूर्वक भेजा गया।");
    res.json({ status: 'success', message: 'Payment verified and data saved!' });
  } catch (error) {
    console.error('गूगल शीट में डेटा भेजने में एरर आया:', error.message);
    res.status(500).json({ status: 'failure', message: 'Payment successful but failed to save data.' });
  }
});

// Netlify के लिए फाइनल सेटअप
module.exports.handler = serverless(app);
