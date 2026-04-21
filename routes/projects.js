const express = require("express");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const { v4: uuidv4 } = require("uuid");
const db = require("../db");

const router = express.Router();

// ── Multer setup ──────────────────────────────────────────────
const uploadsDir = path.resolve(process.env.UPLOADS_DIR || "./uploads");
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, uploadsDir),
  filename: (_, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${uuidv4()}${ext}`);
  },
});

// Cover image: accepts a single file under the field "cover_file"
const uploadCover = multer({ storage, limits: { fileSize: 20 * 1024 * 1024 } })
  .fields([{ name: "cover_file", maxCount: 1 }]);

// Gallery images: use .any() to avoid LIMIT_UNEXPECTED_FILE when browser sends
// multiple files — we validate by mimetype manually below.
const uploadGallery = multer({ storage, limits: { fileSize: 20 * 1024 * 1024 } })
  .any();

const imageUrl = (req, filename) =>
  filename ? `${req.protocol}://${req.get("host")}/uploads/${filename}` : "";

// ── IMAGES routes first — must be before /:id to avoid greedy param matching ──

// GET /api/projects/:id/images
router.get("/:id/images", async (req, res) => {
  try {
    const [images] = await db.query(
      "SELECT * FROM project_images WHERE project_id = ? ORDER BY sort_order ASC",
      [req.params.id]
    );
    const host = `${req.protocol}://${req.get("host")}`;
    res.json(images.map((img) => ({ ...img, url: `${host}/uploads/${img.image_path}` })));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/projects/:id/images  — upload multiple gallery images
router.post("/:id/images", (req, res, next) => {
  uploadGallery(req, res, (err) => {
    if (err) {
      console.error("❌ Gallery multer error:", err.code, err.field, err.message);
      return res.status(400).json({ error: err.message });
    }
    console.log("✅ Multer passed. files:", JSON.stringify((req.files || []).map(f => ({ field: f.fieldname, name: f.originalname, mime: f.mimetype }))));
    console.log("✅ body keys:", Object.keys(req.body));
    next();
  });
}, async (req, res) => {
  try {
    // Filter only image-type files (.any() accepts all fields, we validate here)
    const files = (req.files || []).filter(f => f.mimetype.startsWith("image/"));
    console.log("📸 Image files after mime filter:", files.length);

    if (files.length === 0)
      return res.status(400).json({ error: "No image files uploaded" });

    const [[{ maxOrder }]] = await db.query(
      "SELECT COALESCE(MAX(sort_order), 0) AS maxOrder FROM project_images WHERE project_id = ?",
      [req.params.id]
    );

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      await db.query(
        "INSERT INTO project_images (project_id, image_path, alt_text, sort_order) VALUES (?, ?, ?, ?)",
        [req.params.id, file.filename, file.originalname, maxOrder + i + 1]
      );
    }

    const [images] = await db.query(
      "SELECT * FROM project_images WHERE project_id = ? ORDER BY sort_order ASC",
      [req.params.id]
    );
    const host = `${req.protocol}://${req.get("host")}`;
    res.status(201).json(images.map((img) => ({ ...img, url: `${host}/uploads/${img.image_path}` })));
  } catch (err) {
    console.error("❌ Gallery insert error:", err);
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/projects/:id/images/:imageId
router.delete("/:id/images/:imageId", async (req, res) => {
  try {
    const [[img]] = await db.query(
      "SELECT * FROM project_images WHERE id = ? AND project_id = ?",
      [req.params.imageId, req.params.id]
    );
    if (!img) return res.status(404).json({ error: "Image not found" });

    await db.query("DELETE FROM project_images WHERE id = ?", [img.id]);

    const fp = path.join(uploadsDir, img.image_path);
    if (fs.existsSync(fp)) fs.unlinkSync(fp);

    res.json({ deleted: img.id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/projects/:id/images/:imageId
router.patch("/:id/images/:imageId", async (req, res) => {
  try {
    const { alt_text, sort_order } = req.body;
    await db.query(
      `UPDATE project_images
       SET alt_text = COALESCE(?, alt_text), sort_order = COALESCE(?, sort_order)
       WHERE id = ? AND project_id = ?`,
      [alt_text ?? null, sort_order ?? null, req.params.imageId, req.params.id]
    );
    const [[img]] = await db.query(
      "SELECT * FROM project_images WHERE id = ?",
      [req.params.imageId]
    );
    const host = `${req.protocol}://${req.get("host")}`;
    res.json({ ...img, url: `${host}/uploads/${img.image_path}` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── PROJECTS ──────────────────────────────────────────────────

// GET /api/projects
router.get("/", async (req, res) => {
  try {
    const [projects] = await db.query(
      "SELECT * FROM projects ORDER BY sort_order ASC, created_at ASC"
    );
    res.json(projects);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/projects/:id
router.get("/:id", async (req, res) => {
  try {
    const [[project]] = await db.query("SELECT * FROM projects WHERE id = ?", [req.params.id]);
    if (!project) return res.status(404).json({ error: "Not found" });

    const [images] = await db.query(
      "SELECT * FROM project_images WHERE project_id = ? ORDER BY sort_order ASC",
      [project.id]
    );

    const host = `${req.protocol}://${req.get("host")}`;
    project.images = images.map((img) => ({
      ...img,
      url: `${host}/uploads/${img.image_path}`,
    }));

    res.json(project);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/projects  — create
router.post("/", (req, res, next) => {
  uploadCover(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message });
    next();
  });
}, async (req, res) => {
  try {
    const {
      id = uuidv4(), slug, name,
      location = "", year = "", category = "",
      description = "", long_description = "",
      cover_image = "", sort_order = 0,
    } = req.body;

    const coverFiles = req.files?.cover_file;
    const uploadedCover = coverFiles?.[0];
    const coverPath = uploadedCover ? imageUrl(req, uploadedCover.filename) : cover_image;

    await db.query(
      `INSERT INTO projects
         (id, slug, name, location, year, category,
          description, long_description, cover_image, sort_order)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [id, slug, name, location, year, category,
       description, long_description, coverPath, sort_order]
    );

    const [[created]] = await db.query("SELECT * FROM projects WHERE id = ?", [id]);
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/projects/:id  — update
router.put("/:id", (req, res, next) => {
  uploadCover(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message });
    next();
  });
}, async (req, res) => {
  try {
    const {
      slug, name, location = "", year = "", category = "",
      description = "", long_description = "",
      cover_image = "", sort_order = 0,
    } = req.body;

    const coverFiles = req.files?.cover_file;
    const uploadedCover = coverFiles?.[0];
    const coverPath = uploadedCover ? imageUrl(req, uploadedCover.filename) : cover_image;

    await db.query(
      `UPDATE projects SET
         slug=?, name=?, location=?, year=?, category=?,
         description=?, long_description=?,
         cover_image=?, sort_order=?, updated_at=NOW()
       WHERE id=?`,
      [slug, name, location, year, category,
       description, long_description,
       coverPath, sort_order, req.params.id]
    );

    const [[updated]] = await db.query("SELECT * FROM projects WHERE id = ?", [req.params.id]);
    if (!updated) return res.status(404).json({ error: "Not found" });
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/projects/:id
router.delete("/:id", async (req, res) => {
  try {
    const [images] = await db.query(
      "SELECT image_path FROM project_images WHERE project_id = ?",
      [req.params.id]
    );
    const [[project]] = await db.query(
      "SELECT cover_image FROM projects WHERE id = ?",
      [req.params.id]
    );

    await db.query("DELETE FROM projects WHERE id = ?", [req.params.id]);

    images.forEach(({ image_path }) => {
      const fp = path.join(uploadsDir, image_path);
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
    });

    if (project?.cover_image) {
      const filename = path.basename(project.cover_image);
      const fp = path.join(uploadsDir, filename);
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
    }

    res.json({ deleted: req.params.id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;