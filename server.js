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

// -------------------- PROMPTS --------------------
const prompts = {
  hindi: {
    welcome: "Namaste! Municipal waste helpline mein aapka swagat hai. Hindi ke liye 1 dabaiye. English ke liye 2 dabaiye.",
    q1: "Kya yeh kachra biodegradable hai, jaise khaana, sabziyaan, ya garden ke patte? Yes ke liye 1 dabaiye, No ke liye 2.",
    q2: "Kya yeh recyclable material hai jaise paper, plastic bottles, glass ya metals? Yes ke liye 1, No ke liye 2.",
    q3: "Kya isme hazardous items hain jaise battery, dawaai, chemicals, sanitary pads ya syringes? Yes ke liye 1, No ke liye 2.",
    q4: "Kya yeh construction waste hai jaise bricks, cement, tiles, lakdi ya ret? Yes ke liye 1, No ke liye 2.",
    q5: "Kya yeh electronic waste hai jaise purana mobile, computer, TV ya taar? Yes ke liye 1, No ke liye 2.",
    result: type => `Yeh ${type} bin mein daalna chahiye. Dhanyavaad! Goodbye.`
  },
  english: {
    welcome: "Welcome to the Municipal Waste Helpline. For Hindi press 1. For English press 2.",
    q1: "Is this waste biodegradable, like food, vegetables, or garden leaves? Press 1 for Yes, 2 for No.",
    q2: "Is it made of recyclable material like paper, cardboard, plastic bottles, glass, or metals? Press 1 for Yes, 2 for No.",
    q3: "Does it contain hazardous items like batteries, medicines, chemicals, sanitary pads, or syringes? Press 1 for Yes, 2 for No.",
    q4: "Is it construction waste like bricks, cement, tiles, wood, or sand? Press 1 for Yes, 2 for No.",
    q5: "Is it electronic waste like old phones, computers, TVs, or wires? Press 1 for Yes, 2 for No.",
    result: type => `This belongs in the ${type} bin. Thank you for using the helpline. Goodbye!`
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

  const voiceLang = lang === "hindi" ? "hi-IN" : "en-US";
  twiml.say({ language: voiceLang, voice: 'alice' }, prompts[lang].result(binMapping[wasteType]));
  res.type('text/xml').send(twiml.toString());
}

// --- root route for testing
app.get('/', (req, res) => {
  res.send('🚀 IVR Server is running!');
});

// --- /voice route
app.get('/voice', (req, res) => {
  res.send('✅ Twilio IVR POST endpoint. Use POST to /voice to start IVR.');
});

app.post('/voice', (req, res) => {
  const twiml = new VoiceResponse();
  const gather = twiml.gather({
    input: 'speech dtmf',
    numDigits: 1,
    action: '/language',
    method: 'POST',
    speechTimeout: 'auto',
    language: 'en-US'
  });

  gather.say({ language: 'en-US', voice: 'alice' }, prompts.english.welcome);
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

  let lang = "english"; // default
  if (digits === "1" || /हिंदी/i.test(speech)) lang = "hindi";
  if (digits === "2" || /english/i.test(speech)) lang = "english";

  const voiceLang = lang === "hindi" ? "hi-IN" : "en-US";

  const gather = twiml.gather({
    input: 'dtmf speech',
    numDigits: 1,
    action: `/q1?lang=${lang}`,
    method: 'POST',
    language: voiceLang
  });

  gather.say({ language: voiceLang, voice: 'alice' }, prompts[lang].q1);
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
  const lang = req.query.lang || 'english';
  const digits = req.body.Digits;

  if (digits === '1') return finalizeCall(res, lang, req.body.From, 'organic');

  const twiml = new VoiceResponse();
  const gather = twiml.gather({
    input: 'dtmf',
    numDigits: 1,
    action: `/q2?lang=${lang}`,
    method: 'POST'
  });

  const voiceLang = lang === "hindi" ? "hi-IN" : "en-US";
  gather.say({ language: voiceLang, voice: 'alice' }, prompts[lang].q2);
  res.type('text/xml').send(twiml.toString());
});

// --- Q2 handler
app.post('/q2', (req, res) => {
  const lang = req.query.lang || 'english';
  const digits = req.body.Digits;

  if (digits === '1') return finalizeCall(res, lang, req.body.From, 'recyclable');

  const twiml = new VoiceResponse();
  const gather = twiml.gather({
    input: 'dtmf',
    numDigits: 1,
    action: `/q3?lang=${lang}`,
    method: 'POST'
  });

  const voiceLang = lang === "hindi" ? "hi-IN" : "en-US";
  gather.say({ language: voiceLang, voice: 'alice' }, prompts[lang].q3);
  res.type('text/xml').send(twiml.toString());
});

// --- Q3 handler
app.post('/q3', (req, res) => {
  const lang = req.query.lang || 'english';
  const digits = req.body.Digits;

  if (digits === '1') return finalizeCall(res, lang, req.body.From, 'hazardous');

  const twiml = new VoiceResponse();
  const gather = twiml.gather({
    input: 'dtmf',
    numDigits: 1,
    action: `/q4?lang=${lang}`,
    method: 'POST'
  });

  const voiceLang = lang === "hindi" ? "hi-IN" : "en-US";
  gather.say({ language: voiceLang, voice: 'alice' }, prompts[lang].q4);
  res.type('text/xml').send(twiml.toString());
});

// --- Q4 handler
app.post('/q4', (req, res) => {
  const lang = req.query.lang || 'english';
  const digits = req.body.Digits;

  if (digits === '1') return finalizeCall(res, lang, req.body.From, 'construction');

  const twiml = new VoiceResponse();
  const gather = twiml.gather({
    input: 'dtmf',
    numDigits: 1,
    action: `/q5?lang=${lang}`,
    method: 'POST'
  });

  const voiceLang = lang === "hindi" ? "hi-IN" : "en-US";
  gather.say({ language: voiceLang, voice: 'alice' }, prompts[lang].q5);
  res.type('text/xml').send(twiml.toString());
});

// --- Q5 handler
app.post('/q5', (req, res) => {
  const lang = req.query.lang || 'english';
  const digits = req.body.Digits;

  if (digits === '1') return finalizeCall(res, lang, req.body.From, 'ewaste');
  return finalizeCall(res, lang, req.body.From, 'landfill');
});

// --- start server
app.listen(process.env.PORT || 3000, () => console.log('🚀 Server listening'));

// Catch-all 404 AFTER routes
app.use((req, res) => {
  res.type('text/xml').send(new VoiceResponse().say("Sorry, route not found").toString());
});
