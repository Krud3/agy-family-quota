import type { PostgrestSingleResponse } from "@supabase/supabase-js";

const REFUSAL_CODES = ["22023", "42501"];

export class Refused extends Error {
  override name = "Refused";
}

export async function unwrap<T>(
  request: PromiseLike<PostgrestSingleResponse<T>>,
): Promise<T> {
  const { data, error } = await request;
  if (!error) return data;
  const Failure = REFUSAL_CODES.includes(error.code) ? Refused : Error;
  throw new Failure(error.message, { cause: error });
}
