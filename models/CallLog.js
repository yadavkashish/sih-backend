const mongoose = require('mongoose');

const callLogSchema = new mongoose.Schema({
  from: { type: String, required: true },       // caller's phone number
  language: { type: String, enum: ['en-US', 'hi-IN'], default: 'en-US' },
  wasteType: {
    type: String,
    enum: ['organic', 'recyclable', 'hazardous', 'construction', 'ewaste', 'landfill'],
    required: true
  },
  timestamp: { type: Date, default: Date.now }
});

module.exports = mongoose.model('CallLog', callLogSchema);
