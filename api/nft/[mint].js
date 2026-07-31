// MoltLab NFT Metadata API — zero npm dependencies, raw Supabase REST
// URI: https://moltlabtest.vercel.app/api/nft/[mint]

const SUPA_URL = 'https://ehhzchtgbhbomquytywy.supabase.co';
const SUPA_KEY = 'sb_publishable_g3O3bt7c4nZGbcmgttu7zA_92DDDLzK';

export default async function handler(req, res) {
  const { mint } = req.query;
  if (!mint) return res.status(400).json({ error: 'Missing mint address' });

  const fallbackMetadata = {
    name: `Moltling ${String(mint).slice(0, 8)}…`,
    symbol: 'MOLT',
    description: 'A Moltling from MoltLab on X1. Metadata is being synchronized.',
    image: '',
    external_url: `https://moltlab.vercel.app/?mint=${encodeURIComponent(String(mint))}`,
    attributes: [
      { trait_type: 'Status', value: 'Metadata pending sync' },
      { trait_type: 'Mint', value: String(mint) }
    ],
    properties: {
      files: [],
      category: 'image',
      creators: []
    },
    seller_fee_basis_points: 500,
    render_data: {
      pending: true,
      mint: String(mint)
    }
  };

  try {
    // Query Supabase REST API — no SDK needed
    const resp = await fetch(
      `${SUPA_URL}/rest/v1/moltlings?mint_address=eq.${encodeURIComponent(mint)}&limit=1`,
      { headers: { 'apikey': SUPA_KEY, 'Authorization': `Bearer ${SUPA_KEY}` } }
    );

    const rows = await resp.json();
    if (!Array.isArray(rows) || rows.length === 0) {
      res.setHeader('Cache-Control', 's-maxage=5, stale-while-revalidate=15');
      res.setHeader('Access-Control-Allow-Origin', '*');
      return res.status(200).json(fallbackMetadata);
    }
    const m = rows[0];
    const power = m.power || 0;

    // Vitality Score — overall care index shown on marketplace
    const hunger = m.hunger || 0;
    const vitality = Math.round((hunger*0.35 + (m.health||0)*0.30 + (m.energy||0)*0.20 + (m.happiness||0)*0.15));
    const vitalityLabel = vitality >= 90 ? 'Thriving' : vitality >= 75 ? 'Healthy' : vitality >= 55 ? 'Okay' : vitality >= 35 ? 'Struggling' : 'Critical';

    const attributes = [
      { trait_type: 'Class',        value: m.class_name || 'Unknown' },
      { trait_type: 'Level',        value: m.level       || 1        },
      { trait_type: 'Power',        value: power                     },
      { trait_type: 'Vitality',     value: vitality                  },
      { trait_type: 'Vitality Status', value: vitalityLabel          },
      { trait_type: 'Health',       value: m.health      || 100      },
      { trait_type: 'Hunger',       value: hunger                    },
      { trait_type: 'Energy',       value: m.energy      || 100      },
      { trait_type: 'Happiness',    value: m.happiness   || 100      },
      { trait_type: 'Battles Won',  value: m.wins        || 0        },
      { trait_type: 'Battles Lost', value: m.losses      || 0        },
      { trait_type: 'AGI Burned',   value: m.agi_burned  || 0        },
      { trait_type: 'Rarity',       value: power >= 500 ? 'Legendary'
                                         : power >= 300 ? 'Epic'
                                         : power >= 150 ? 'Rare'
                                         : power >= 75  ? 'Uncommon' : 'Common' },
    ];

    // Abilities
    const abilities = Array.isArray(m.abilities) ? m.abilities : [];
    abilities.forEach((ab, i) => {
      attributes.push({ trait_type: `Ability ${i + 1}`, value: ab.name || String(ab) });
    });

    // Visual traits
    const traits = m.traits || {};
    const traitMap = { bodyColor:'Body Color', eyeType:'Eyes', mouthType:'Mouth',
                       hornType:'Horns', tailType:'Tail', wingType:'Wings', patternType:'Pattern' };
    Object.entries(traitMap).forEach(([k, label]) => {
      if (traits[k] != null) attributes.push({ trait_type: label, value: String(traits[k]) });
    });

    const metadata = {
      name:        m.name || `Moltling #${m.id}`,
      symbol:      'MOLT',
      description: `A dynamic NFT Moltling from MoltLab on X1 blockchain. Class: ${m.class_name || 'Unknown'} · Lv.${m.level||1} · Power: ${power} · Vitality: ${vitality}% (${vitalityLabel}). Stats update in real-time — care for your Moltling or its Power and Vitality drop publicly. Listable on x1.world and MoltGrid.`,
      image:       m.image_url || '',
      external_url:'https://moltlab.vercel.app',
      attributes,
      properties: {
        files:    [{ uri: m.image_url || '', type: 'image/png' }],
        category: 'image',
        creators: [{ address: (m.owner_wallet || '').replace(/^(mainnet|testnet):/, ''), share: 100 }],
      },
      seller_fee_basis_points: 500,
    };

    // render_data — used by MoltGrid and other frontends to animate the live sprite
    metadata.render_data = {
      traits:         m.traits         || {},
      class:          m.class_name     || 'wanderer',
      level:          m.level          || 1,
      health:         m.health         || 100,
      hunger:         m.hunger         || 0,
      energy:         m.energy         || 100,
      happiness:      m.happiness      || 100,
      wins:           m.wins           || 0,
      losses:         m.losses         || 0,
      equipped_items: m.equipped_items || [],
    };

    res.setHeader('Cache-Control', 's-maxage=10, stale-while-revalidate=30');
    res.setHeader('Access-Control-Allow-Origin', '*');
    return res.status(200).json(metadata);

  } catch (err) {
    console.error('NFT metadata error:', err);
    res.setHeader('Cache-Control', 's-maxage=5, stale-while-revalidate=15');
    res.setHeader('Access-Control-Allow-Origin', '*');
    return res.status(200).json({
      ...fallbackMetadata,
      attributes: [...fallbackMetadata.attributes, { trait_type: 'Error', value: 'Metadata API degraded' }],
      error: err.message
    });
  }
}
