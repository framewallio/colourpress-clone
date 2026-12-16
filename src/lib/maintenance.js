import MaintenanceSettings from "@/models/MaintenanceSettings";
import connectDB from "@/lib/mongodb";
import { getRedisJson, redisKey, setRedisJson } from "@/lib/redis-cache";

export const DEFAULT_MAINTENANCE_SETTINGS = Object.freeze({ active: false, expectedBackAt: null, startedAt: null });
export const MAINTENANCE_REDIS_KEY = redisKey("maintenance");

export async function getMaintenanceSettings() {
  const cached = await getRedisJson(MAINTENANCE_REDIS_KEY);
  if (cached && typeof cached.active === "boolean") return { ...DEFAULT_MAINTENANCE_SETTINGS, ...cached };
  await connectDB();
  const saved = await MaintenanceSettings.findOne({ key: "maintenance" }).lean();
  const settings = { active: Boolean(saved?.active), expectedBackAt: saved?.expectedBackAt ? new Date(saved.expectedBackAt).toISOString() : null, startedAt: saved?.startedAt ? new Date(saved.startedAt).toISOString() : null };
  await setRedisJson(MAINTENANCE_REDIS_KEY, settings, 2592000);
  return settings;
}

export function cleanMaintenanceSettings(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Enter valid maintenance settings.");
  let expectedBackAt = null;
  if (body.expectedBackAt) {
    const date = new Date(body.expectedBackAt);
    if (!Number.isFinite(date.getTime())) throw new Error("Enter a valid expected return time.");
    expectedBackAt = date;
  }
  return { active: body.active === true, expectedBackAt };
}
