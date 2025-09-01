 // जरूरी पैकेजेज को बुला रहे हैं
const express = require('express');
const cors = require('cors');
const axios = require('axios');
const Razorpay = require('razorpay');
const crypto = require('crypto');

// सर्वर ऐप बना रहे हैं
const app = express();
const router = express.Router(); 

router.use(cors());
router.use(express.json());
router.use(express.urlencoded({ extended: true }));

// --- यहाँ अपने सीक्रेट्स डालें (ये Netlify में सेट होंगे) ---
const RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID;
const RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET;
const GOOGLE_SCRIPT_COUPON_URL = process.env.GOOGLE_SCRIPT_COUPON_URL;
const GOOGLE_SCRIPT_SUBMIT_URL = process.env.GOOGLE_SCRIPT_SUBMIT_URL;

// 🕵️‍♂️ कैमरा #1: चेक करते हैं कि इंजन स्टार्ट होने पर उसे URLs मिले या नहीं।
console.log("इंजन स्टार्ट हुआ। गूगल स्क्रिप्ट का कूपन URL है:", GOOGLE_SCRIPT_COUPON_URL);
console.log("Razorpay Key ID है:", RAZORPAY_KEY_ID ? "हाँ, मिली है" : "नहीं, नहीं मिली!");


const instance = new Razorpay({
  key_id: RAZORPAY_KEY_ID,
  key_secret: RAZORPAY_KEY_SECRET,
});

// 1. कूपन चेक करने के लिए सुरक्षित रास्ता
router.post('/validate-coupon', async (req, res) => {
  const { couponCode } = req.body;
  
  // 🕵️‍♂️ कैमरा #2: चेक करते हैं कि कूपन फंक्शन चला और उसे ब्लॉगर से क्या मिला।
  console.log(`कूपन फंक्शन चला। ब्लॉगर से मिला कूपन कोड: '${couponCode}'`);
  console.log("इस गूगल URL पर रिक्वेस्ट भेजने की कोशिश कर रहे हैं:", GOOGLE_SCRIPT_COUPON_URL);

  try {
    const response = await axios.get(`${GOOGLE_SCRIPT_COUPON_URL}?action=coupon&coupon=${couponCode}`);
    
    // 🕵️‍♂️ कैमरा #3: अगर गूगल से जवाब आया, तो देखते हैं क्या आया।
    console.log("गूगल से सफलतापूर्वक जवाब मिला।");
    
    res.json(response.data);
  } catch (error) {
    // 🕵️‍♂️ कैमरा #4: अगर गूगल को रिक्वेस्ट भेजने में कोई एरर आया, तो देखते हैं क्या एरर है।
    console.error('Coupon validation error:', error.message);
    res.status(500).json({ error: 'Failed to validate coupon' });
  }
});

// 2. Razorpay का ऑर्डर बनाने के लिए सुरक्षित रास्ता
router.post('/create-order', async (req, res) => {
  // (इसमें अभी कोई बदलाव नहीं किया गया है)
  const { amount, currency = 'INR' } = req.body;
  if (!amount) {
    return res.status(400).json({ error: 'Amount is required' });
  }
  try {
    const options = {
      amount: amount,
      currency: currency,
      receipt: `receipt_order_${new Date().getTime()}`
    };
    const order = await instance.orders.create(options);
    res.json(order);
  } catch (error) {
    console.error('Razorpay order creation error:', error);
    res.status(500).json({ error: 'Failed to create Razorpay order' });
  }
});

// 3. पेमेंट को वेरिफाई करने और डेटा Google Sheet में भेजने का रास्ता
router.post('/verify-payment', async (req, res) => {
  // (इसमें भी कोई बदलाव नहीं किया गया है)
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature, formData } = req.body;
  const shasum = crypto.createHmac('sha256', RAZORPAY_KEY_SECRET);
  shasum.update(`${razorpay_order_id}|${razorpay_payment_id}`);
  const digest = shasum.digest('hex');
  if (digest !== razorpay_signature) {
    console.error('Transaction not legit!');
    return res.status(400).json({ status: 'failure', message: 'Invalid payment signature.' });
  }
  try {
    const dataToSubmit = { ...formData, paymentId: razorpay_payment_id, paymentStatus: 'Success', submittedFrom: 'BGMI Tournament Secure Form', uniqueId: "WIN" + Math.floor(Math.random() * 1000000), timestamp: new Date().toISOString(), };
    const query = new URLSearchParams(dataToSubmit).toString();
    const finalUrl = `${GOOGLE_SCRIPT_SUBMIT_URL}?${query}`;
    const sheetResponse = await axios.get(finalUrl);
    res.json({ status: 'success', message: 'Payment verified and data saved!' });
  } catch (error) {
    console.error('Error saving to Google Sheet:', error.message);
    res.status(500).json({ status: 'failure', message: 'Payment successful but failed to save data.' });
  }
});

app.use('/.netlify/functions/handler', router);
const serverless = require('serverless-http');
module.exports.handler = serverless(app);
