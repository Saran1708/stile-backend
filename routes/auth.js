const express = require("express");
const db = require("../db");

const router = express.Router();

// POST /api/auth/login
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password)
      return res.status(400).json({ error: "Email and password required" });

    const [[user]] = await db.query(
      "SELECT * FROM admin_users WHERE email = ? AND password = ?",
      [email.trim().toLowerCase(), password]
    );

    if (!user)
      return res.status(401).json({ error: "Invalid credentials" });

    res.json({ ok: true, email: user.email });
  } catch (err) {
    console.error("❌ Login error:", err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;