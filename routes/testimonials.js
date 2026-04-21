const express = require("express");
const { v4: uuidv4 } = require("uuid");
const db = require("../db");

const router = express.Router();

// GET /api/testimonials
router.get("/", async (req, res) => {
  try {
    const [rows] = await db.query(
      "SELECT id, name, location, quote, rating, sort_order, created_at FROM testimonials ORDER BY sort_order ASC, created_at ASC"
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/testimonials/:id
router.get("/:id", async (req, res) => {
  try {
    const [[row]] = await db.query(
      "SELECT id, name, location, quote, rating, sort_order, created_at FROM testimonials WHERE id = ?",
      [req.params.id]
    );
    if (!row) return res.status(404).json({ error: "Not found" });
    res.json(row);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/testimonials
router.post("/", async (req, res) => {
  try {
    const { id = uuidv4(), name, location, quote, rating = 5, sort_order = 0 } = req.body;
    await db.query(
      "INSERT INTO testimonials (id, name, location, quote, rating, sort_order) VALUES (?,?,?,?,?,?)",
      [id, name, location, quote, rating, sort_order]
    );
    const [[created]] = await db.query(
      "SELECT id, name, location, quote, rating, sort_order, created_at FROM testimonials WHERE id = ?",
      [id]
    );
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/testimonials/:id
router.put("/:id", async (req, res) => {
  try {
    const { name, location, quote, rating, sort_order } = req.body;
    await db.query(
      "UPDATE testimonials SET name=?, location=?, quote=?, rating=?, sort_order=?, updated_at=NOW() WHERE id=?",
      [name, location, quote, rating, sort_order, req.params.id]
    );
    const [[updated]] = await db.query(
      "SELECT id, name, location, quote, rating, sort_order, created_at FROM testimonials WHERE id = ?",
      [req.params.id]
    );
    if (!updated) return res.status(404).json({ error: "Not found" });
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/testimonials/:id
router.delete("/:id", async (req, res) => {
  try {
    await db.query("DELETE FROM testimonials WHERE id = ?", [req.params.id]);
    res.json({ deleted: req.params.id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;