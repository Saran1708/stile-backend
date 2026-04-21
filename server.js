require("dotenv").config();
const express = require("express");
const cors = require("cors");
const path = require("path");
const projectsRouter = require("./routes/projects");
const testimonialsRouter = require("./routes/testimonials");
const authRouter = require("./routes/auth");


const app = express();
const PORT = process.env.PORT || 8080;

app.use(cors({ origin: "*", methods: ["GET", "POST", "PUT", "DELETE", "PATCH"] }));

// Only parse JSON/urlencoded for non-multipart requests.
// If express.json() runs on a multipart upload it consumes the stream
// before multer can read it — causing req.files to always be empty.
app.use((req, res, next) => {
  const ct = req.headers["content-type"] || "";
  if (ct.startsWith("multipart/form-data")) return next(); // let multer handle it
  express.json()(req, res, (err) => {
    if (err) return next(err);
    express.urlencoded({ extended: true })(req, res, next);
  });
});

// Serve uploaded images statically
app.use("/uploads", express.static(path.join(__dirname, process.env.UPLOADS_DIR || "./uploads")));

app.use("/api/projects", projectsRouter);
app.use("/api/testimonials", testimonialsRouter);
app.use("/api/auth", authRouter);

app.get("/health", (_, res) => res.json({ ok: true }));

app.listen(PORT, () => console.log(`Stile CMS running on http://localhost:${PORT}`));