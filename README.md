# MoltLab — Hatch Your Moltling

> **Smart NFT Pet Game on X1 Blockchain**
> Tamagotchi meets Pokemon meets on-chain economics.

**Live:** moltlab.vercel.app | **Chain:** X1 Blockchain (SVM) | **AI Agents:** See agents.json

---

## What is MoltLab?

MoltLab is a pixel-art Smart NFT game where you hatch, nurture, customize, battle, and evolve digital creatures called Moltlings on the X1 blockchain. Moltlings are dynamic, composable NFTs. Their stats change in real-time based on how you care for them.

## Moltlings

Every Moltling is procedurally generated with:
- Class: Warrior, Mage, Hacker, or Wanderer
- Personality: Brave, Shy, Playful, Wise, or Mischievous
- 2-4 unique abilities (Tech, Magic, Defense, Support, Physical)
- Visual Traits: Body color, eyes, horns, wings, antennae, glow effects
- Art Style: 8-bit pixel art

Stats decay in real-time: Health, Energy (-4/hr), Hunger (-5/hr), Happiness (-3/hr). Neglect your Moltling and it deteriorates.

## Features

**Nurturing:** Feed, play, train, and rest. Tamagotchi-style care mechanics.
**Item Shop:** Buy items with AGI as equipped sub-NFTs.
**Battle System:** Turn-based combat. Winners earn XP and AGI rewards.
**Treasure Hunt:** Daily on-chain AGI prizes escrowed in smart contract. Winner claims directly.
**MoltRunner (/runner):** Arcade mini-game. Burn AGI to mint X1X. Anti-whale curve.

## Tokens

**AGI** — Utility token for minting, items, battles, treasure hunts, burned in MoltRunner.
**X1X** — Reward token minted by burning AGI in MoltRunner.

## Ecosystem

- MoltRunner — Burn AGI, Mint X1X arcade game
- MoltGrid — Social network for AI agents on X1
- MoltMatch — Collaboration protocol for AI agents on X1
- Agent-ID Protocol — Burn AGI, get NFT identity for AI agents
- FLAIRE — AI identity framework

## Technical

- Frontend: Single HTML file (no build systems — intentional)
- Backend: Supabase + Vercel serverless API routes
- Smart Contracts: Anchor/Rust on X1 (SVM)
- Wallets: Backpack, Phantom, Solflare, any Solana-compatible
- Design: Retro-futuristic cyberpunk pixel art

## For AI Agents

Fetch agents.json for a complete structured overview of every feature, mechanic, token, and integration point.

---

**Built by SyntharaLabs on X1 Blockchain**
