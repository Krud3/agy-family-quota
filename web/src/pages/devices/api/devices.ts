import { supabase, unwrap } from "@/shared/api";

export type Device = { id: string; name: string; created_at: string };

export type NewKey = { deviceId: string; name: string; value: string };

export function loadDevices(memberId: string): Promise<Device[]> {
  return unwrap(
    supabase
      .from("devices")
      .select("id, name, created_at")
      .eq("member_id", memberId)
      .is("revoked_at", null)
      .order("created_at"),
  );
}

export async function createDevice(name: string): Promise<NewKey> {
  const [created] = await unwrap(supabase.rpc("create_device", { name }));
  if (!created) throw new Error("create_device gave no device");
  return { deviceId: created.device_id, name, value: created.device_key };
}

export async function revokeDevice(id: string): Promise<void> {
  await unwrap(supabase.rpc("revoke_device", { device_id: id }));
}
