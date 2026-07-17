require("dotenv").config();

const mongoose = require("mongoose");
const User = require("../models/User");

const required = (name) => {
  const value = String(process.env[name] || "").trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
};

const run = async () => {
  const email = required("SUPER_ADMIN_EMAIL").toLowerCase();
  const password = required("SUPER_ADMIN_PASSWORD");
  const name = required("SUPER_ADMIN_NAME");
  const projectIds = String(process.env.SUPER_ADMIN_PROJECT_IDS || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);

  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("SUPER_ADMIN_EMAIL is invalid");
  if (password.length < 12) throw new Error("SUPER_ADMIN_PASSWORD must contain at least 12 characters");
  if (projectIds.some((id) => !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id))) {
    throw new Error("SUPER_ADMIN_PROJECT_IDS must contain lowercase slugs");
  }

  await mongoose.connect(required("MONGO_URI"));
  let user = await User.findOne({ email }).select("+tokenVersion");
  let created = false;
  if (!user) {
    user = await User.create({ email, password, name, role: "super_admin", projectIds });
    created = true;
  } else {
    user.name = name;
    user.role = "super_admin";
    user.status = "active";
    user.projectIds = projectIds;
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();
  }

  console.log(JSON.stringify({ created, userId: user.id, email: user.email, projectIds }));
};

run()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());

