require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const mongoose = require('mongoose');
const twilio = require('twilio');
const cors = require('cors');

const CallLog = require('./models/CallLog'); // <-- your schema

// Twilio
const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN } = process.env;
const client = require('twilio')(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN);
const VoiceResponse = twilio.twiml.VoiceResponse;

const app = express();
app.use(express.urlencoded({ extended: false }));
app.use(express.json());

// --- Middleware
app.use(bodyParser.urlencoded({ extended: false }));
app.use(bodyParser.json());
app.use(cors());

// --- connect DB
mongoose.connect(process.env.MONGODB_URI)
  .then(() => console.log('✅ MongoDB connected'))
  .catch(err => console.error('❌ MongoDB error:', err));

// --- prompts for multi-language
const prompts = {
  'en-US': {
    welcome: 'Welcome to the municipal waste helpline. For Hindi press 1 or say Hindi. For English press 2 or say English.',
    q1: 'Is this waste biodegradable, like food, vegetables, or garden leaves? Press 1 for Yes, 2 for No.',
    q2: 'Is it made of recyclable material like paper, cardboard, plastic bottles, glass, or metals? Press 1 for Yes, 2 for No.',
    q3: 'Does it contain hazardous items like batteries, medicines, chemicals, sanitary pads, or syringes? Press 1 for Yes, 2 for No.',
    q4: 'Is it construction waste like bricks, cement, tiles, wood, or sand? Press 1 for Yes, 2 for No.',
    q5: 'Is it electronic waste like old phones, computers, TVs, or wires? Press 1 for Yes, 2 for No.',
    result: type => `This belongs in the ${type} bin. Thank you for using the helpline. Goodbye!`
  },
  'hi-IN': {
    welcome: 'म्युनिसिपल वेस्ट हेल्पलाइन में आपका स्वागत है। हिंदी के लिए 1 दबाएँ या हिंदी कहें। अंग्रेज़ी के लिए 2 दबाएँ या English कहें।',
    q1: 'क्या यह कचरा जैविक है जैसे खाना, सब्ज़ियाँ या पत्ते? हाँ के लिए 1 दबाएँ, नहीं के लिए 2 दबाएँ।',
    q2: 'क्या यह रिसायक्लेबल है जैसे कागज़, प्लास्टिक बोतलें, शीशा या धातु? हाँ के लिए 1, नहीं के लिए 2 दबाएँ।',
    q3: 'क्या इसमें खतरनाक सामान है जैसे बैटरी, दवाइयाँ, कैमिकल, सेनेटरी पैड या सिरिंज? हाँ के लिए 1, नहीं के लिए 2 दबाएँ।',
    q4: 'क्या यह निर्माण का कचरा है जैसे ईंट, सीमेंट, टाइल्स, लकड़ी या रेत? हाँ के लिए 1, नहीं के लिए 2 दबाएँ।',
    q5: 'क्या यह ई-वेस्ट है जैसे पुराना मोबाइल, कंप्यूटर, टीवी या तार? हाँ के लिए 1, नहीं के लिए 2 दबाएँ।',
    result: type => `यह ${type} डिब्बे में डालना चाहिए। धन्यवाद! अलविदा।`
  }
};

// --- bin mapping
const binMapping = {
  organic: 'Green Bin (Organic Waste)',
  recyclable: 'Blue Bin (Recyclables)',
  hazardous: 'Red Bin (Hazardous Waste)',
  construction: 'C&D Collection Point (Construction Waste)',
  ewaste: 'Grey Bin or E-Waste Collection Center',
  landfill: 'Black Bin (Non-recyclable Landfill)'
};

// --- helper to finalize and log result
async function finalizeCall(res, lang, from, wasteType) {
  const twiml = new VoiceResponse();
  try {
    await CallLog.create({ from, language: lang, wasteType });
    console.log(`📞 Call logged: ${from} -> ${wasteType}`);
  } catch (err) {
    console.error('❌ DB Save Error:', err);
  }

  twiml.say({ language: lang, voice: 'alice' }, prompts[lang].result(binMapping[wasteType]));
  res.type('text/xml').send(twiml.toString());
}


app.use((req, res) => {
  res.status(404).send("Route not found");
});


// --- root route for testing
app.get('/', (req, res) => {
  res.send('🚀 IVR Server is running!');
});

// --- /voice route
app.get('/voice', (req, res) => {
  res.send('✅ Twilio IVR POST endpoint. Use POST to /voice to start IVR.');
});

app.post('/voice', (req, res) => {
  console.log('📞 Incoming call from Twilio:', req.body);
  const twiml = new VoiceResponse();
  const gather = twiml.gather({
    input: 'speech dtmf',
    numDigits: 1,
    action: '/language',
    method: 'POST',
    speechTimeout: 'auto',
    speechModel: 'default',
    language: 'en-US',  // for TTS (Alice voice)
    speechModelLanguage: 'hi-IN' // 👈 NEW: allow Hindi recognition
  });

  gather.say({ language: 'en-US', voice: 'alice' }, prompts['en-US'].welcome);
  res.type('text/xml').send(twiml.toString());
});

// --- language selection
app.get('/language', (req, res) => {
  res.send('✅ Language POST endpoint. Use POST to /language.');
});

app.post('/language', (req, res) => {
  const twiml = new VoiceResponse();
  const digits = req.body.Digits;
  const speech = (req.body.SpeechResult || '').trim();

  console.log("🎙 Speech Result:", speech);

  let lang = 'en-US';
  if (digits === '1' || /हिंदी/i.test(speech)) lang = 'hi-IN';
  if (digits === '2' || /english/i.test(speech)) lang = 'en-US';

  const gather = twiml.gather({
    input: 'dtmf speech',
    numDigits: 1,
    action: `/q1?lang=${lang}`,
    method: 'POST',
    speechTimeout: 'auto',
    speechModelLanguage: lang   // 👈 adjust speech recognition to match chosen language
  });

  gather.say({ language: lang, voice: 'alice' }, prompts[lang].q1);
  res.type('text/xml').send(twiml.toString());
});


// --- Q1–Q5 routes with GET for testing
['q1','q2','q3','q4','q5'].forEach(q => {
  app.get(`/${q}`, (req,res)=>{
    res.send(`✅ ${q.toUpperCase()} POST endpoint. Use POST to /${q}`);
  });
});

// --- Q1 handler
app.post('/q1', (req, res) => {
  const lang = req.query.lang || 'en-US';
  const digits = req.body.Digits;

  if (digits === '1') return finalizeCall(res, lang, req.body.From, 'organic');

  const twiml = new VoiceResponse();
  const gather = twiml.gather({
    input: 'dtmf',
    numDigits: 1,
    action: `/q2?lang=${lang}`,
    method: 'POST'
  });
  gather.say({ language: lang, voice: 'alice' }, prompts[lang].q2);
  res.type('text/xml').send(twiml.toString());
});

// --- Q2 handler
app.post('/q2', (req, res) => {
  const lang = req.query.lang || 'en-US';
  const digits = req.body.Digits;

  if (digits === '1') return finalizeCall(res, lang, req.body.From, 'recyclable');

  const twiml = new VoiceResponse();
  const gather = twiml.gather({
    input: 'dtmf',
    numDigits: 1,
    action: `/q3?lang=${lang}`,
    method: 'POST'
  });
  gather.say({ language: lang, voice: 'alice' }, prompts[lang].q3);
  res.type('text/xml').send(twiml.toString());
});

// --- Q3 handler
app.post('/q3', (req, res) => {
  const lang = req.query.lang || 'en-US';
  const digits = req.body.Digits;

  if (digits === '1') return finalizeCall(res, lang, req.body.From, 'hazardous');

  const twiml = new VoiceResponse();
  const gather = twiml.gather({
    input: 'dtmf',
    numDigits: 1,
    action: `/q4?lang=${lang}`,
    method: 'POST'
  });
  gather.say({ language: lang, voice: 'alice' }, prompts[lang].q4);
  res.type('text/xml').send(twiml.toString());
});

// --- Q4 handler
app.post('/q4', (req, res) => {
  const lang = req.query.lang || 'en-US';
  const digits = req.body.Digits;

  if (digits === '1') return finalizeCall(res, lang, req.body.From, 'construction');

  const twiml = new VoiceResponse();
  const gather = twiml.gather({
    input: 'dtmf',
    numDigits: 1,
    action: `/q5?lang=${lang}`,
    method: 'POST'
  });
  gather.say({ language: lang, voice: 'alice' }, prompts[lang].q5);
  res.type('text/xml').send(twiml.toString());
});

// --- Q5 handler
app.post('/q5', (req, res) => {
  const lang = req.query.lang || 'en-US';
  const digits = req.body.Digits;

  if (digits === '1') return finalizeCall(res, lang, req.body.From, 'ewaste');
  return finalizeCall(res, lang, req.body.From, 'landfill');
});

// --- start server
app.listen(process.env.PORT ||3000, () => console.log('🚀 Server listening'));
 