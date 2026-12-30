import mongoose from "mongoose";

const preventiveInspectionSchema = new mongoose.Schema(
  {
    hotspotKey: {
      type: String,
      required: true,
      unique: true,
    },
    category: {
      type: String,
      required: true,
    },
    categoryId: {
      type: String,
      default: "",
    },
    location: {
      type: String,
      required: true,
    },
    taluka: {
      type: String,
      default: "Nanded",
    },
    citedCaseIds: {
      type: [String],
      default: [],
    },
    incidentDates: {
      type: [Date],
      default: [],
    },
    possibleRootCause: {
      type: String,
      required: true,
    },
    uncertaintyNote: {
      type: String,
      required: true,
    },
    proposedAction: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      enum: ["PROPOSED", "APPROVED", "DISMISSED", "COMPLETED"],
      default: "PROPOSED",
    },
    reviewedBy: {
      type: String,
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    reviewNote: {
      type: String,
      default: "",
    },
  },
  { timestamps: true }
);

const PreventiveInspection = mongoose.model(
  "PreventiveInspection",
  preventiveInspectionSchema
);

export default PreventiveInspection;
