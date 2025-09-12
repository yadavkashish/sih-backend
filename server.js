require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const mongoose = require('mongoose');
const twilio = require('twilio');
const cors = require('cors');

const CallLog = require('./models/CallLog'); // <-- schema

// Twilio setup
const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN } = process.env;
const client = require('twilio')(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN);
const VoiceResponse = twilio.twiml.VoiceResponse;

const app = express();
app.use(express.urlencoded({ extended: false }));
app.use(express.json());
app.use(bodyParser.urlencoded({ extended: false }));
app.use(bodyParser.json());
app.use(cors());

// --- Connect DB
mongoose.connect(process.env.MONGODB_URI)
  .then(() => console.log('✅ MongoDB connected'))
  .catch(err => console.error('❌ MongoDB error:', err));

// -------------------- PROMPTS --------------------
const prompts = {
  hindi: {
    welcome: "Namaste! Municipal waste helpline mein aapka swagat hai. Hindi ke liye 1 dabaiye. English ke liye 2 dabaiye.",
    menu: "Kya aapko maloom karna hai ki kachra kis bin mein daalna hai? Toh 1 dabaiye. Ya aap seekhna chahte hain waste management techniques? Toh 2 dabaiye.",
    learn: "Aap kya seekhna chahte hain? Manure banane ke liye 1 dabaiye. Kachre ki alag-alag tarike se alag karne ke liye 2. Plastic recycling ke liye 3. Hazardous waste handle karne ke liye 4. Aur paani ke waste management ke liye 5.",
    q1: "Kya yeh kachra biodegradable hai, jaise khaana, sabziyaan, ya garden ke patte? Yes ke liye 1 dabaiye, No ke liye 2.",
    q2: "Kya yeh recyclable material hai jaise paper, plastic bottles, glass ya metals? Yes ke liye 1, No ke liye 2.",
    q3: "Kya isme hazardous items hain jaise battery, dawaai, chemicals, sanitary pads ya syringes? Yes ke liye 1, No ke liye 2.",
    q4: "Kya yeh construction waste hai jaise bricks, cement, tiles, lakdi ya ret? Yes ke liye 1, No ke liye 2.",
    q5: "Kya yeh electronic waste hai jaise purana mobile, computer, TV ya taar? Yes ke liye 1, No ke liye 2.",
    result: type => `Yeh ${type} bin mein daalna chahiye. Dhanyavaad! Goodbye.`,
    techniques: {
      manure: "Manure banane ke liye, ghar ka geela kachra jaise sabziyon ke chilke, aur sukhha kachra jaise patte, ek pit mein jama kariye. Unhe 40 se 60 din tak rakhiye aur kabhi kabhi hilate rahiye. Yeh mitti ke liye upyogi khaad ban jaata hai.",
      segregation: "Waste segregation ke liye geela kachra hamesha hara bin mein daaliye, sukha kachra neela bin mein, aur hazardous waste laal bin mein. Isse recycling aasaan ho jaati hai.",
      recycling: "Plastic recycling ke liye alag se plastic bottles, packets aur containers ikattha kijiye. Inhe recycling center bhejna chahiye taki naye products ban sake.",
      hazardous: "Hazardous waste jaise battery, dawaai, chemical, sanitary items ko kabhi bhi aam kachre mein na daaliye. Inhe red bin ya alag collection center mein jama kariye.",
      water: "Paani ke waste management ke liye grey water ko plants ko dene mein use kar sakte hain, aur rainwater harvesting se paani ko dobara upyog mein laaya ja sakta hai."
    }
  },
  english: {
    welcome: "Welcome to the Municipal Waste Helpline. For Hindi press 1. For English press 2.",
    menu: "Do you want to know which bin the waste belongs to? Press 1. Or do you want to learn waste management techniques? Press 2.",
    learn: "What would you like to learn? Press 1 for how manure is produced. Press 2 for segregation methods. Press 3 for plastic recycling. Press 4 for hazardous waste handling. Press 5 for water waste management.",
    q1: "Is this waste biodegradable, like food, vegetables, or garden leaves? Press 1 for Yes, 2 for No.",
    q2: "Is it made of recyclable material like paper, cardboard, plastic bottles, glass, or metals? Press 1 for Yes, 2 for No.",
    q3: "Does it contain hazardous items like batteries, medicines, chemicals, sanitary pads, or syringes? Press 1 for Yes, 2 for No.",
    q4: "Is it construction waste like bricks, cement, tiles, wood, or sand? Press 1 for Yes, 2 for No.",
    q5: "Is it electronic waste like old phones, computers, TVs, or wires? Press 1 for Yes, 2 for No.",
    result: type => `This belongs in the ${type} bin. Thank you for using the helpline. Goodbye!`,
    techniques: {
      manure: "To make manure, collect wet waste like vegetable peels and dry waste like leaves in a pit. Keep them for 40 to 60 days and turn them occasionally. This becomes useful compost for soil.",
      segregation: "For waste segregation, always put wet waste in the green bin, dry waste in the blue bin, and hazardous waste in the red bin. This makes recycling easier.",
      recycling: "For plastic recycling, collect plastic bottles, packets, and containers separately. These should be sent to a recycling center to make new products.",
      hazardous: "Hazardous waste like batteries, medicines, chemicals, or sanitary items should never be thrown in normal bins. Always put them in the red bin or a special collection center.",
      water: "For water waste management, grey water can be reused for plants, and rainwater harvesting helps store water for future use."
    }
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

// --- helper to finalize and log bin results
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

// --- Root
app.get('/', (req, res) => res.send('🚀 IVR Server running!'));

// --- Voice start
app.post('/voice', (req, res) => {
  const twiml = new VoiceResponse();
  const gather = twiml.gather({
    input: 'dtmf',
    numDigits: 1,
    action: '/language',
    method: 'POST'
  });
  gather.say({ language: 'en-US', voice: 'alice' }, prompts.english.welcome);
  res.type('text/xml').send(twiml.toString());
});

// --- Language selection
app.post('/language', (req, res) => {
  const twiml = new VoiceResponse();
  const digits = req.body.Digits;
  let lang = "english";
  if (digits === "1") lang = "hindi";
  if (digits === "2") lang = "english";

  const voiceLang = lang === "hindi" ? "hi-IN" : "en-US";
  const gather = twiml.gather({
    input: 'dtmf',
    numDigits: 1,
    action: `/menu?lang=${lang}`,
    method: 'POST'
  });
  gather.say({ language: voiceLang, voice: 'alice' }, prompts[lang].menu);
  res.type('text/xml').send(twiml.toString());
});

// --- Main Menu
app.post('/menu', (req, res) => {
  const lang = req.query.lang || "english";
  const digits = req.body.Digits;
  const twiml = new VoiceResponse();
  const voiceLang = lang === "hindi" ? "hi-IN" : "en-US";

  if (digits === "1") {
    // Bin Flow
    const gather = twiml.gather({
      input: 'dtmf',
      numDigits: 1,
      action: `/q1?lang=${lang}`,
      method: 'POST'
    });
    gather.say({ language: voiceLang, voice: 'alice' }, prompts[lang].q1);
  } else if (digits === "2") {
    // Learning Flow
    const gather = twiml.gather({
      input: 'dtmf',
      numDigits: 1,
      action: `/learn?lang=${lang}`,
      method: 'POST'
    });
    gather.say({ language: voiceLang, voice: 'alice' }, prompts[lang].learn);
  } else {
    twiml.say({ language: voiceLang, voice: 'alice' }, "Invalid option. Goodbye.");
  }
  res.type('text/xml').send(twiml.toString());
});

// --- Learn Menu
app.post('/learn', (req, res) => {
  const lang = req.query.lang || "english";
  const digits = req.body.Digits;
  const twiml = new VoiceResponse();
  const voiceLang = lang === "hindi" ? "hi-IN" : "en-US";

  let message = "";
  if (digits === "1") message = prompts[lang].techniques.manure;
  else if (digits === "2") message = prompts[lang].techniques.segregation;
  else if (digits === "3") message = prompts[lang].techniques.recycling;
  else if (digits === "4") message = prompts[lang].techniques.hazardous;
  else if (digits === "5") message = prompts[lang].techniques.water;
  else message = "Invalid option. Goodbye.";

  twiml.say({ language: voiceLang, voice: 'alice' }, message);
  twiml.say({ language: voiceLang, voice: 'alice' }, "Thank you for calling. Goodbye.");
  res.type('text/xml').send(twiml.toString());
});

// --- Q1–Q5 bin handlers
app.post('/q1', (req, res) => {
  const lang = req.query.lang || 'english';
  if (req.body.Digits === '1') return finalizeCall(res, lang, req.body.From, 'organic');
  const twiml = new VoiceResponse();
  const gather = twiml.gather({ input: 'dtmf', numDigits: 1, action: `/q2?lang=${lang}`, method: 'POST' });
  gather.say({ language: lang === "hindi" ? "hi-IN" : "en-US", voice: 'alice' }, prompts[lang].q2);
  res.type('text/xml').send(twiml.toString());
});

app.post('/q2', (req, res) => {
  const lang = req.query.lang || 'english';
  if (req.body.Digits === '1') return finalizeCall(res, lang, req.body.From, 'recyclable');
  const twiml = new VoiceResponse();
  const gather = twiml.gather({ input: 'dtmf', numDigits: 1, action: `/q3?lang=${lang}`, method: 'POST' });
  gather.say({ language: lang === "hindi" ? "hi-IN" : "en-US", voice: 'alice' }, prompts[lang].q3);
  res.type('text/xml').send(twiml.toString());
});

app.post('/q3', (req, res) => {
  const lang = req.query.lang || 'english';
  if (req.body.Digits === '1') return finalizeCall(res, lang, req.body.From, 'hazardous');
  const twiml = new VoiceResponse();
  const gather = twiml.gather({ input: 'dtmf', numDigits: 1, action: `/q4?lang=${lang}`, method: 'POST' });
  gather.say({ language: lang === "hindi" ? "hi-IN" : "en-US", voice: 'alice' }, prompts[lang].q4);
  res.type('text/xml').send(twiml.toString());
});

app.post('/q4', (req, res) => {
  const lang = req.query.lang || 'english';
  if (req.body.Digits === '1') return finalizeCall(res, lang, req.body.From, 'construction');
  const twiml = new VoiceResponse();
  const gather = twiml.gather({ input: 'dtmf', numDigits: 1, action: `/q5?lang=${lang}`, method: 'POST' });
  gather.say({ language: lang === "hindi" ? "hi-IN" : "en-US", voice: 'alice' }, prompts[lang].q5);
  res.type('text/xml').send(twiml.toString());
});

app.post('/q5', (req, res) => {
  const lang = req.query.lang || 'english';
  if (req.body.Digits === '1') return finalizeCall(res, lang, req.body.From, 'ewaste');
  return finalizeCall(res, lang, req.body.From, 'landfill');
});

// --- Start server
app.listen(process.env.PORT || 3000, () => console.log('🚀 Server listening'));
// Catch-all 404 AFTER routes
app.use((req, res) => {
  res.type('text/xml').send(new VoiceResponse().say("Sorry, route not found").toString());
});
