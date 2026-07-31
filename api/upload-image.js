// MoltLab Image Upload API
// Server-side endpoint for uploading moltling PNG images to Supabase Storage.
// Storage INSERT policy removed for anon — only service_role can upload.

const SUPA_URL = 'https://ehhzchtgbhbomquytywy.supabase.co';
const MAX_SIZE = 50 * 1024; // 50KB max for a pixel art PNG

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!SERVICE_KEY) return res.status(500).json({ error: 'Service key not configured' });

  const { mintAddress, imageBase64 } = req.body || {};

  // Validate mint address format (base58, 32-48 chars)
  if (!mintAddress || !/^[1-9A-HJ-NP-Za-km-z]{32,48}$/.test(mintAddress)) {
    return res.status(400).json({ error: 'Invalid mintAddress' });
  }

  // Validate image data
  if (!imageBase64 || typeof imageBase64 !== 'string') {
    return res.status(400).json({ error: 'Missing imageBase64' });
  }

  // Strip data URI prefix if present
  const base64Data = imageBase64.replace(/^data:image\/png;base64,/, '');
  const buffer = Buffer.from(base64Data, 'base64');

  if (buffer.length > MAX_SIZE) {
    return res.status(400).json({ error: `Image too large (${buffer.length} bytes, max ${MAX_SIZE})` });
  }

  // Check PNG magic bytes
  if (buffer[0] !== 0x89 || buffer[1] !== 0x50 || buffer[2] !== 0x4E || buffer[3] !== 0x47) {
    return res.status(400).json({ error: 'Not a valid PNG' });
  }

  const fileName = `${mintAddress}.png`;

  try {
    // Upload to Supabase Storage with service_role key (upsert)
    const resp = await fetch(`${SUPA_URL}/storage/v1/object/moltlings/${fileName}`, {
      method: 'POST',
      headers: {
        'apikey': SERVICE_KEY,
        'Authorization': `Bearer ${SERVICE_KEY}`,
        'Content-Type': 'image/png',
        'x-upsert': 'true',
      },
      body: buffer,
    });

    if (!resp.ok) {
      const errText = await resp.text();
      console.error('[upload-image] Storage upload failed:', resp.status, errText);
      return res.status(500).json({ error: 'Storage upload failed' });
    }

    // Return the public URL
    const publicUrl = `${SUPA_URL}/storage/v1/object/public/moltlings/${fileName}`;
    return res.status(200).json({ success: true, url: publicUrl });
  } catch (e) {
    console.error('[upload-image] Error:', e.message);
    return res.status(500).json({ error: e.message });
  }
};
