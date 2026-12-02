import { useQuery } from "@tanstack/react-query";
import { useApiFetch, useAuthReady } from "./api-client";

export interface Profile {
  email: string;
  fullName: string | null;
  phone: string | null;
  role: string | null;
  memberSince: string;
  avatarUrl: string | null;
  hasPassword: boolean;
}

export const PROFILE_QUERY_KEY = ["me", "profile"] as const;

export function useProfileApi() {
  const fetchApi = useApiFetch();
  return {
    get: async () => (await fetchApi<{ data: Profile }>("/api/v1/me/profile")).data,
    update: (changes: { fullName?: string; phone?: string | null }) =>
      fetchApi<{ data: { fullName: string | null; phone: string | null } }>("/api/v1/me", {
        method: "PATCH",
        body: JSON.stringify(changes),
      }),
    setAvatar: (image: string) =>
      fetchApi<{ data: { avatarUrl: string } }>("/api/v1/me/avatar", { method: "PUT", body: JSON.stringify({ image }) }),
    removeAvatar: () => fetchApi<void>("/api/v1/me/avatar", { method: "DELETE" }),
  };
}

export function useProfile() {
  const api = useProfileApi();
  const authReady = useAuthReady();
  return useQuery({ queryKey: PROFILE_QUERY_KEY, queryFn: api.get, enabled: authReady, staleTime: 5 * 60_000 });
}

const AVATAR_PX = 256;

/** Centre-crops to a square and shrinks it, so any photo fits the upload limit. */
export async function fileToAvatar(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error("Use a PNG, JPEG or WebP image.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("We couldn't read that image. Try another file.");
  }
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = AVATAR_PX;
  canvas
    .getContext("2d")!
    .drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, AVATAR_PX, AVATAR_PX);
  bitmap.close();
  // Re-encoding also drops metadata such as the photo's location.
  return canvas.toDataURL("image/jpeg", 0.88);
}
