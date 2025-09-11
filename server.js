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

// --- Middleware
app.use(bodyParser.urlencoded({ extended: false }));
app.use(bodyParser.json());
app.use(cors());

// --- Connect DB
mongoose
  .connect(process.env.MONGO_URI)
  .then(() => console.log('✅ MongoDB connected'))
  .catch((err) => console.error('❌ Mongo error:', err));

// ======================
// API Routes
// ======================
app.use('/api/users', require('./routes/userRoutes'));
app.use('/api/complaints', require('./routes/complaintRoutes'));

// ======================
// IVR Routes (Twilio)
// ======================
app.post('/voice', async (req, res) => {
  const twiml = new VoiceResponse();

  twiml.say('Welcome to Smart City helpline.');
  const gather = twiml.gather({
    numDigits: 1,
    action: '/q1',
    method: 'POST',
  });

  gather.say(
    'For water issues press 1. For electricity press 2. For waste management press 3.'
  );

  res.type('text/xml');
  res.send(twiml.toString());
});

app.post('/q1', async (req, res) => {
  const digit = req.body.Digits;
  const twiml = new VoiceResponse();

  if (digit === '1') {
    twiml.say('You selected water issues.');
  } else if (digit === '2') {
    twiml.say('You selected electricity issues.');
  } else if (digit === '3') {
    twiml.say('You selected waste management.');
  } else {
    twiml.say('Invalid input, please try again.');
    twiml.redirect('/voice');
  }

  res.type('text/xml');
  res.send(twiml.toString());
});

// ======================
// Health Check
// ======================
app.get('/', (req, res) => {
  res.send('🚀 IVR Server is running!');
});

// ======================
// Catch-all fallback (must be LAST)
// ======================
app.use((req, res) => {
  res.send('🛠 Server is alive! Path: ' + req.originalUrl);
});

// ======================
// Start Server
// ======================
const PORT = process.env.PORT || 5000;
app.listen(PORT, () =>
  console.log(`🚀 Server running on http://localhost:${PORT}`)
);
