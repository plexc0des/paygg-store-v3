// Seeds a few starter products the first time the encrypted
// database is empty, so the storefront and dashboard aren't blank.
const Product = require("../models/Product");

async function ensureSeedData() {
  try {
    const count = await Product.countDocuments();
    if (count > 0) return;

    const starterProducts = [
      {
        name: "Valorant Points",
        slug: "valorant-points",
        description: "Top up Valorant Points instantly to unlock agents, skins and battle passes.",
        image: "/images/valorant-points.jpg",
        category: "Game Cards",
        badges: ["Instant Delivery", "Best Seller"],
        options: [
          { label: "1000 VP", price: 9.99, currency: "USD" },
          { label: "2050 VP", price: 19.99, currency: "USD" },
          { label: "3650 VP", price: 34.99, currency: "USD" },
        ],
        featured: true,
        active: true,
        sortOrder: 0,
      },
      {
        name: "Steam Wallet Code",
        slug: "steam-wallet-code",
        description: "Redeemable Steam Wallet codes for games, DLC and in-game purchases.",
        image: "/images/steam-wallet.jpg",
        category: "Gift Cards",
        badges: ["Instant Delivery"],
        options: [
          { label: "$10", price: 10.5, currency: "USD" },
          { label: "$25", price: 25.5, currency: "USD" },
          { label: "$50", price: 50.5, currency: "USD" },
        ],
        featured: false,
        active: true,
        sortOrder: 1,
      },
      {
        name: "Discord Nitro",
        slug: "discord-nitro",
        description: "1-month Discord Nitro subscription — boosted uploads, HD streaming and more.",
        image: "/images/discord-nitro.jpg",
        category: "Subscriptions",
        badges: ["Popular"],
        options: [
          { label: "1 Month", price: 9.99, currency: "USD" },
          { label: "12 Months", price: 89.99, currency: "USD" },
        ],
        featured: false,
        active: true,
        sortOrder: 2,
      },
    ];

    for (const p of starterProducts) {
      await Product.create(p);
    }
    console.log(`🌱 Seeded ${starterProducts.length} starter products into the encrypted database`);
  } catch (err) {
    console.error("[seed] failed:", err.message);
  }
}

module.exports = { ensureSeedData };
