// يولّد زوج مفاتيح Ed25519: الخاص للسيرفر (سر)، والعام يندمج بالبرنامج
// node scripts/keygen.js <مجلد الإخراج>
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const out = process.argv[2] || path.join(__dirname, '..', 'keys');
fs.mkdirSync(out, { recursive: true });
const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
const priv = privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64');
const pub = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
fs.writeFileSync(path.join(out, 'signing-key.txt'), priv);
fs.writeFileSync(path.join(out, 'public-key.txt'), pub);
console.log('public:', pub);
