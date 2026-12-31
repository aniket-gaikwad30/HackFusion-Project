import mongoose from "mongoose";

const preventiveInspectionSchema = new mongoose.Schema(
  {
    hotspotKey: {
      type: String,
      required: true,
      unique: true,
    },
    hotspotId: {
      type: String,
      default: "",
      index: true,
    },
    category: {
      type: String,
      required: true,
    },
    categoryId: {
      type: String,
      default: "",
    },
    departmentName: {
      type: String,
      default: "District Coordination Cell",
    },
    location: {
      type: String,
      required: true,
    },
    taluka: {
      type: String,
      default: "Nanded",
    },
    coordinates: {
      lat: { type: Number, default: null },
      lng: { type: Number, default: null },
    },
    distinctIncidentCount: {
      type: Number,
      default: 0,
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
    possibleRootCauses: {
      type: [String],
      default: [],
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
      enum: ["PROPOSED", "APPROVED", "SCHEDULED", "REJECTED", "DISMISSED", "COMPLETED"],
      default: "PROPOSED",
    },
    scheduledFor: {
      type: Date,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    priority: {
      type: String,
      enum: ["LOW", "MEDIUM", "HIGH"],
      default: "MEDIUM",
    },
    priorityScore: {
      type: Number,
      default: 0,
    },
    priorityReasons: {
      type: [String],
      default: [],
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
