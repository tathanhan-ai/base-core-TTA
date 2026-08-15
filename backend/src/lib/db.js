const mongoose = require("mongoose");
const { MONGO_URI } = require("./env");

let connected = false;

async function connectDb() {
  if (connected) return mongoose.connection;
  await mongoose.connect(MONGO_URI);
  connected = true;
  return mongoose.connection;
}

function dbState() {
  return mongoose.connection.readyState === 1 ? "connected" : "disconnected";
}

module.exports = { connectDb, dbState };
