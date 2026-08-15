const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const compression = require("compression");
const morgan = require("morgan");

const { PORT, NODE_ENV, CORS_ORIGIN } = require("./lib/env");
const { connectDb } = require("./lib/db");
const apiRouter = require("./api");
const notFound = require("./middlewares/not-found");
const errorHandler = require("./middlewares/error-handler");

const app = express();

app.set("trust proxy", 1);
app.use(helmet());
app.use(compression());
app.use(cors({ origin: CORS_ORIGIN, credentials: true }));
app.use(express.json());
app.use(morgan(NODE_ENV === "development" ? "dev" : "combined"));

app.use("/api/v1", apiRouter);
app.get("/health", (_req, res) => res.json({ status: "ok", service: "airlink-backend" }));

app.use(notFound);
app.use(errorHandler);

async function start() {
  await connectDb();
  app.listen(PORT, () => {
    console.log(`airlink-backend listening on :${PORT} (${NODE_ENV})`);
  });
}

start().catch((err) => {
  console.error("Failed to start airlink-backend:", err);
  process.exit(1);
});
