import mongoose from "mongoose";

const policyStateSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      default: "ACTIVE_POLICY",
      unique: true,
    },
    activeVersion: {
      type: String,
      default: "V1",
    },
    categories: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    fields: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    departments: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    localRules: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    appliedUpdates: {
      type: [
        {
          version: String,
          checksum: String,
          appliedAt: { type: Date, default: Date.now },
          appliedBy: { type: String, default: "SYSTEM" },
          migratedCasesCount: { type: Number, default: 0 },
          summary: { type: String, default: "" },
        },
      ],
      default: [],
    },
    rejectedUpdates: {
      type: [
        {
          version: String,
          validationErrors: [String],
          rejectedAt: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
    simulatedClockOffsetMs: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

const PolicyState = mongoose.model("PolicyState", policyStateSchema);

export default PolicyState;
