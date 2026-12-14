"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  AtSign,
  Camera,
  Globe,
  Loader2,
  MapPin,
  Save,
  User,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { toast } from "@/hooks/use-toast";
import { compressImageForUpload } from "@/lib/utils/image-compress";
import {
  getOfficialFullName,
  getPublicDisplayName,
} from "@/lib/utils/profile-names";

function createUploadId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function getFileExtension(file: File): string {
  const match = /\.([a-zA-Z0-9]+)$/.exec(file.name);
  if (match?.[1]) return match[1].toLowerCase();
  if (file.type === "image/webp") return "webp";
  if (file.type === "image/png") return "png";
  if (file.type === "image/gif") return "gif";
  return "jpg";
}

export default function EditProfilePage() {
  const router = useRouter();
  const supabase = createClient();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [saving, setSaving] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);

  const [fullName, setFullName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");
  const [location, setLocation] = useState("");
  const [website, setWebsite] = useState("");
  const [twitter, setTwitter] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [coverUrl, setCoverUrl] = useState("");

  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);

  useEffect(() => {
    let active = true;

    async function fetchProfile() {
      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (!active) return;
        if (authError) throw authError;
        if (!user) {
          router.push("/login");
          return;
        }

        setUserId(user.id);

        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select(
            "full_name, display_name, name, username, bio, location, city, state, country, website, twitter, avatar_url, cover_url"
          )
          .eq("id", user.id)
          .maybeSingle();

        if (!active) return;
        if (profileError) throw profileError;

        const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
        const metaAvatar =
          typeof meta.avatar_url === "string"
            ? meta.avatar_url
            : typeof meta.picture === "string"
              ? meta.picture
              : "";

        const resolvedFullName = getOfficialFullName(profile, user);
        const resolvedDisplayName = getPublicDisplayName(profile, user, "");
        const resolvedLocation =
          profile?.location?.trim() ||
          [profile?.city, profile?.state, profile?.country]
            .filter((part): part is string => Boolean(part && part.trim()))
            .join(", ");

        setFullName(resolvedFullName);
        setDisplayName(resolvedDisplayName || resolvedFullName);
        setUsername(profile?.username || "");
        setBio(profile?.bio || "");
        setLocation(resolvedLocation);
        setWebsite(profile?.website || "");
        setTwitter(profile?.twitter || "");
        setAvatarUrl(profile?.avatar_url || metaAvatar || "");
        setCoverUrl(profile?.cover_url || "");
        setLoadError(null);
      } catch (err: unknown) {
        if (!active) return;
        const message =
          err instanceof Error ? err.message : "Could not load your profile details.";
        setLoadError(message);
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void fetchProfile();

    return () => {
      active = false;
    };
  }, [supabase, router, reloadNonce]);

  const handleImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    bucket: "avatars" | "event-covers",
    setter: (url: string) => void,
    setUploading: (state: boolean) => void
  ) => {
    try {
      setUploading(true);
      if (!e.target.files || e.target.files.length === 0 || !userId) return;

      const rawFile = e.target.files[0];
      const file = await compressImageForUpload(rawFile, {
        maxDimension: bucket === "avatars" ? 512 : 1600,
        quality: 0.82,
      });
      const fileExt = getFileExtension(file);
      const filePath = `${userId}/${createUploadId()}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from(bucket)
        .upload(filePath, file, {
          cacheControl: "31536000",
          contentType: file.type,
        });

      if (uploadError) throw uploadError;

      const {
        data: { publicUrl },
      } = supabase.storage.from(bucket).getPublicUrl(filePath);

      setter(publicUrl);
      toast.success("Image uploaded successfully!");
    } catch (err: unknown) {
      toast.error(err, "Error uploading image");
    } finally {
      e.target.value = "";
      setUploading(false);
    }
  };

  const handleSave = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    if (!userId || saving || uploadingAvatar || uploadingCover) return;

    const trimmedFullName = fullName.trim();
    const trimmedDisplayName = displayName.trim() || trimmedFullName;
    const normalizedUsername = username.trim().replace(/^@+/, "");

    if (!trimmedFullName) {
      toast.error("Please enter your full name.");
      return;
    }

    setSaving(true);

    const updates = {
      id: userId,
      full_name: trimmedFullName,
      display_name: trimmedDisplayName || null,
      username: normalizedUsername || null,
      bio: bio.trim() || null,
      location: location.trim() || null,
      website: website.trim() || null,
      twitter: twitter.trim().replace(/^@+/, "") || null,
      avatar_url: avatarUrl || null,
      cover_url: coverUrl || null,
      updated_at: new Date().toISOString(),
    };

    const { error } = await supabase.from("profiles").upsert(updates);

    if (!error) {
      await supabase.auth
        .updateUser({
          data: {
            full_name: trimmedFullName,
            display_name: trimmedDisplayName || trimmedFullName,
            avatar_url: avatarUrl || null,
          },
        })
        .catch(() => {});
    }

    setSaving(false);

    if (error) {
      toast.error(error, "Failed to update profile");
    } else {
      window.dispatchEvent(
        new CustomEvent("eventsocial:profile-updated", {
          detail: {
            avatarUrl: avatarUrl || null,
            displayName: trimmedDisplayName || null,
            fullName: trimmedFullName,
          },
        })
      );
      toast.success("Profile updated successfully!");
      router.push("/profile");
      router.refresh();
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-neutral-50 dark:bg-neutral-950">
        <Loader2 className="h-6 w-6 animate-spin text-violet-600" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-50 pb-16 dark:bg-neutral-950">
      <div className="sticky top-16 z-40 border-b border-neutral-200 bg-white/90 backdrop-blur dark:border-neutral-800 dark:bg-neutral-950/90">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-5">
          <Link
            href="/profile"
            className="flex items-center gap-2 text-sm font-semibold text-neutral-600 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Profile
          </Link>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || uploadingAvatar || uploadingCover || Boolean(loadError)}
            className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-violet-700 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save Changes
          </button>
        </div>
      </div>

      <div className="mx-auto max-w-4xl px-5 pt-8">
        {loadError && (
          <div
            role="alert"
            className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300"
          >
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {loadError}
            </span>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setLoadError(null);
                setReloadNonce((n) => n + 1);
              }}
              className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-red-700"
            >
              Retry
            </button>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-8">
          <div className="overflow-hidden rounded-3xl border border-neutral-200 bg-white shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
            <div className="relative h-40 bg-neutral-100 sm:h-52 dark:bg-neutral-800">
              {coverUrl ? (
                <img src={coverUrl} alt="Cover" className="h-full w-full object-cover" />
              ) : (
                <div className="h-full w-full bg-gradient-to-r from-violet-100 via-violet-50 to-white dark:from-violet-950/60 dark:via-neutral-900 dark:to-neutral-900" />
              )}
              <label className="absolute bottom-3 right-3 flex cursor-pointer items-center gap-2 rounded-xl bg-black/60 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur transition hover:bg-black/80">
                {uploadingCover ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
                Change Cover
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleImageUpload(e, "event-covers", setCoverUrl, setUploadingCover)}
                  className="hidden"
                />
              </label>
            </div>

            <div className="relative px-6 pb-6">
              <div className="relative -mt-12 inline-block">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt="Avatar"
                    className="h-24 w-24 rounded-2xl border-4 border-white bg-neutral-100 object-cover shadow-md dark:border-neutral-900 dark:bg-neutral-800"
                  />
                ) : (
                  <div className="flex h-24 w-24 items-center justify-center rounded-2xl border-4 border-white bg-violet-100 text-2xl font-bold text-violet-700 shadow-md dark:border-neutral-900 dark:bg-violet-950/60 dark:text-violet-300">
                    <User className="h-8 w-8 text-violet-600 dark:text-violet-300" />
                  </div>
                )}
                <label className="absolute bottom-1 right-1 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-violet-600 text-white shadow transition hover:bg-violet-700">
                  {uploadingAvatar ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleImageUpload(e, "avatars", setAvatarUrl, setUploadingAvatar)}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          </div>

          <div className="space-y-5 rounded-3xl border border-neutral-200 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
            <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">Personal Details</h2>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="edit-full-name" className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Full Name <span className="text-red-500">*</span>
                </label>
                <input
                  id="edit-full-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Jane Doe"
                  className="mt-1.5 w-full rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-sm text-neutral-900 outline-none focus:border-violet-600 focus:ring-1 focus:ring-violet-600 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                />
                <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                  Used for ticket purchases, organizer submissions, and official records.
                </p>
              </div>

              <div>
                <label htmlFor="edit-display-name" className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Display Name
                </label>
                <input
                  id="edit-display-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Jane"
                  className="mt-1.5 w-full rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-sm text-neutral-900 outline-none focus:border-violet-600 focus:ring-1 focus:ring-violet-600 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                />
                <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                  Shown publicly across your profile, events, and campaigns.
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="edit-username" className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Username
                </label>
                <div className="relative mt-1.5">
                  <AtSign className="absolute left-3 top-3 h-4 w-4 text-neutral-400" />
                  <input
                    id="edit-username"
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="janedoe"
                    className="w-full rounded-xl border border-neutral-200 bg-white py-2.5 pl-10 pr-4 text-sm text-neutral-900 outline-none focus:border-violet-600 focus:ring-1 focus:ring-violet-600 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="edit-twitter" className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  X (Twitter) Handle
                </label>
                <div className="relative mt-1.5">
                  <AtSign className="absolute left-3 top-3 h-4 w-4 text-neutral-400" />
                  <input
                    id="edit-twitter"
                    type="text"
                    value={twitter}
                    onChange={(e) => setTwitter(e.target.value)}
                    placeholder="janedoe"
                    className="w-full rounded-xl border border-neutral-200 bg-white py-2.5 pl-10 pr-4 text-sm text-neutral-900 outline-none focus:border-violet-600 focus:ring-1 focus:ring-violet-600 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                  />
                </div>
              </div>
            </div>

            <div>
              <label htmlFor="edit-bio" className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                Bio
              </label>
              <textarea
                id="edit-bio"
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Tell attendees and creators about yourself..."
                className="mt-1.5 w-full rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-sm text-neutral-900 outline-none focus:border-violet-600 focus:ring-1 focus:ring-violet-600 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="edit-location" className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Location
                </label>
                <div className="relative mt-1.5">
                  <MapPin className="absolute left-3 top-3 h-4 w-4 text-neutral-400" />
                  <input
                    id="edit-location"
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Lagos, Nigeria"
                    className="w-full rounded-xl border border-neutral-200 bg-white py-2.5 pl-10 pr-4 text-sm text-neutral-900 outline-none focus:border-violet-600 focus:ring-1 focus:ring-violet-600 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="edit-website" className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Website
                </label>
                <div className="relative mt-1.5">
                  <Globe className="absolute left-3 top-3 h-4 w-4 text-neutral-400" />
                  <input
                    id="edit-website"
                    type="url"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    placeholder="https://yourwebsite.com"
                    className="w-full rounded-xl border border-neutral-200 bg-white py-2.5 pl-10 pr-4 text-sm text-neutral-900 outline-none focus:border-violet-600 focus:ring-1 focus:ring-violet-600 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                  />
                </div>
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}