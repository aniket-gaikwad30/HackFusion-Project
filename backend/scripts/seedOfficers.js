import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import Department from "../models/Department.js";
import User from "../models/User.js";
import { parseCsvText } from "../services/policyEngine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });

async function seedOfficersForAllDepartments() {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log("Connected to MongoDB.");

  // 1. Ensure all departments from department_directoryV2.txt exist in MongoDB
  const dirPath = path.resolve(__dirname, "../data/policies/department_directoryV2.txt");
  const rows = parseCsvText(fs.readFileSync(dirPath, "utf-8"));

  let deptUpserted = 0;
  for (const row of rows) {
    if (!row.department_id || !row.department_name) continue;
    await Department.findOneAndUpdate(
      { code: row.department_id.trim().toUpperCase() },
      {
        $setOnInsert: {
          name: row.department_name.trim(),
          code: row.department_id.trim().toUpperCase(),
          description: row.service_scope || "",
          isActive: true,
        },
      },
      { upsert: true, returnDocument: "after" }
    );
    deptUpserted++;
  }

  // 2. Fetch every active department in MongoDB
  const departments = await Department.find({ isActive: true }).sort({ code: 1 }).lean();
  const hashedPassword = await bcrypt.hash("Officer@123", 10);

  let createdCount = 0;
  let existingCount = 0;

  for (const dept of departments) {
    const existingOfficer = await User.findOne({
      role: "OFFICER",
      department: dept._id,
      isActive: true,
    }).lean();

    if (existingOfficer) {
      existingCount++;
      continue;
    }

    const codeSlug = String(dept.code || dept._id)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
    const email = `officer.${codeSlug}@nanded.gov.in`;

    await User.findOneAndUpdate(
      { email },
      {
        $setOnInsert: {
          name: `${dept.name} - Duty Officer`,
          email,
          password: hashedPassword,
          role: "OFFICER",
          department: dept._id,
          isActive: true,
        },
      },
      { upsert: true, returnDocument: "after" }
    );
    createdCount++;
  }

  const totalOfficers = await User.countDocuments({ role: "OFFICER", isActive: true });
  console.log(
    JSON.stringify(
      {
        directoryRowsProcessed: deptUpserted,
        totalActiveDepartments: departments.length,
        officersCreated: createdCount,
        departmentsAlreadyCovered: existingCount,
        totalActiveOfficers: totalOfficers,
      },
      null,
      2
    )
  );

  await mongoose.disconnect();
}

seedOfficersForAllDepartments().catch((err) => {
  console.error("Failed to seed officers:", err);
  process.exit(1);
});
