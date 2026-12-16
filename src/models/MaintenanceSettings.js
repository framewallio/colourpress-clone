import mongoose from "mongoose";

const schema = new mongoose.Schema({
  key: { type: String, default: "maintenance", unique: true },
  active: { type: Boolean, default: false },
  expectedBackAt: { type: Date, default: null },
  startedAt: { type: Date, default: null },
  updatedBy: { type: String, default: "" },
}, { timestamps: true });

export default mongoose.models.MaintenanceSettings || mongoose.model("MaintenanceSettings", schema);
