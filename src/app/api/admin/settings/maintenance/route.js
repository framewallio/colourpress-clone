import { NextResponse } from "next/server";
import { requireActiveAdmin, isSameOrigin } from "@/lib/admin-request";
import { boundedText, requireBrowserOrigin } from "@/lib/checkout-security";
import connectDB from "@/lib/mongodb";
import MaintenanceSettings from "@/models/MaintenanceSettings";
import { cleanMaintenanceSettings, DEFAULT_MAINTENANCE_SETTINGS, MAINTENANCE_REDIS_KEY } from "@/lib/maintenance";
import { setRedisJson } from "@/lib/redis-cache";

const json = (body, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(request) {
  if (!await requireActiveAdmin(request)) return json({ message: "Please sign in again." }, 401);
  try {
    await connectDB();
    const saved = await MaintenanceSettings.findOne({ key: "maintenance" }).lean();
    return json({ settings: { ...DEFAULT_MAINTENANCE_SETTINGS, active: Boolean(saved?.active), expectedBackAt: saved?.expectedBackAt ? new Date(saved.expectedBackAt).toISOString() : null, startedAt: saved?.startedAt ? new Date(saved.startedAt).toISOString() : null } });
  } catch { return json({ message: "Maintenance settings are unavailable." }, 503); }
}

export async function PUT(request) {
  try { requireBrowserOrigin(request); } catch { return json({ message: "Request not allowed." }, 403); }
  const actor = await requireActiveAdmin(request);
  if (!actor || !isSameOrigin(request)) return json({ message: "Please sign in again." }, 401);
  try {
    const settings = cleanMaintenanceSettings(JSON.parse(await boundedText(request, 4000)));
    await connectDB();
    const current = await MaintenanceSettings.findOne({ key: "maintenance" }).lean();
    const startedAt = settings.active ? (current?.active && current.startedAt ? current.startedAt : new Date()) : null;
    const saved = await MaintenanceSettings.findOneAndUpdate(
      { key: "maintenance" },
      { $set: { ...settings, startedAt, updatedBy: String(actor.admin._id) }, $setOnInsert: { key: "maintenance" } },
      { upsert: true, returnDocument: "after", runValidators: true }
    ).lean();
    const responseSettings = { active: saved.active, expectedBackAt: saved.expectedBackAt ? new Date(saved.expectedBackAt).toISOString() : null, startedAt: saved.startedAt ? new Date(saved.startedAt).toISOString() : null };
    await setRedisJson(MAINTENANCE_REDIS_KEY, responseSettings, 2592000);
    return json({ settings: responseSettings, message: saved.active ? "Maintenance mode is now active." : "Maintenance mode is now off." });
  } catch (error) { return json({ message: error instanceof SyntaxError ? "Invalid request." : error.message || "Could not save maintenance settings." }, 400); }
}
