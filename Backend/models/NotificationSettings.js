const mongoose = require('mongoose');

const notificationSettingsSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    // type → { inApp, email, sms }; missing types use lib/notificationTypes defaults
    prefs: { type: mongoose.Schema.Types.Mixed, default: {} },
    phone: { type: String, default: null }, // E.164, for SMS
  },
  { timestamps: true, minimize: false }
);

module.exports = mongoose.model('NotificationSettings', notificationSettingsSchema);
