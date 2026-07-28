import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "..", ".env") });

import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import User from "../models/user.js";
import Wallet from "../models/wallet.js";

const email = "sahil@test.com";
const password = "#wisa486";

const run = async () => {
  await mongoose.connect(process.env.MONGO_URI, { dbName: "ludoDB" });
  console.log("MongoDB connected");

  const hashed = await bcrypt.hash(password, 10);

  let admin = await User.findOne({ email });

  if (admin) {
    admin.role = "admin";
    admin.status = "active";
    admin.password = hashed;
    if (!admin.phone) admin.phone = "8888888888";
    if (!admin.referralCode) admin.referralCode = "BA-" + Math.floor(100000 + Math.random() * 900000);
    await admin.save();
    console.log("Admin updated:", admin.email);
  } else {
    admin = await User.create({
      name: "Main Admin",
      email,
      phone: "8888888888",
      password: hashed,
      role: "admin",
      status: "active",
      referralCode: "BA-" + Math.floor(100000 + Math.random() * 900000),
    });

    await Wallet.create({
      userId: admin._id,
      balance: 0,
      bonus: 0,
      winnings: 0,
      referralBalance: 0,
      locked: 0,
    });
    console.log("Admin created:", admin.email);
  }

  await mongoose.disconnect();
  console.log("Done");
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
