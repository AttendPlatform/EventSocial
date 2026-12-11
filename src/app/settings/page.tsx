"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Bell,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Monitor,
  Shield,
  User,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { ThemePreferenceControl } from "@/components/theme/theme-preference";

export default function SettingsPage() {
  const router = useRouter();
  const supabase = createClient();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<"account" | "notifications" | "security" | "appearance">("account");
  const [userId, setUserId] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [emailNotifs, setEmailNotifs] = useState(true);
  const [eventReminders, setEventReminders] = useState(true);
  const [campaignUpdates, setCampaignUpdates] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passMessage, setPassMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadSettings() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!active) return;
      if (!user) { router.push("/login"); return; }
      setUserId(user.id);
      setEmail(user.email || "");
      const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
      if (!active) return;
      if (profile) setFullName(profile.full_name || profile.name || "");
      setLoading(false);
    }
    void loadSettings();
    return () => { active = false; };
  }, [supabase, router]);

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) { setPassMessage("Passwords do not match."); return; }
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setSaving(false);
    if (error) setPassMessage(error.message);
    else { setPassMessage("Password updated successfully!"); setNewPassword(""); setConfirmPassword(""); }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) return;
    setSaving(true);
    const { error } = await supabase.from("profiles").upsert({ id: userId, full_name: fullName, updated_at: new Date().toISOString() });
    setSaving(false);
    if (error) alert("Error updating profile settings: " + error.message);
    else alert("Settings saved successfully.");
  };

  if (loading) return <div className="flex min-h-screen items-center justify-center bg-neutral-50 dark:bg-neutral-950"><Loader2 className="h-6 w-6 animate-spin text-violet-600" /></div>;

  const tabClass = (tab: "account" | "notifications" | "security" | "appearance") => `flex shrink-0 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition sm:px-4 sm:text-sm ${activeTab === tab ? "bg-violet-600 text-white shadow-sm" : "text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"}`;
  const fieldClass = "w-full rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-sm text-neutral-900 outline-none focus:border-violet-600 focus:ring-1 focus:ring-violet-600 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100";
  const cardClass = "space-y-6 rounded-3xl border border-neutral-200 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-neutral-900";

  return (
    <main className="min-h-screen bg-neutral-50 pb-16 text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      <header className="sticky top-0 z-40 border-b border-neutral-200 bg-white/90 backdrop-blur dark:border-neutral-800 dark:bg-neutral-950/90">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-5">
          <Link href="/profile" className="flex items-center gap-2 text-sm font-semibold text-neutral-600 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white"><ArrowLeft className="h-4 w-4" /> Back to Profile</Link>
          <h1 className="text-base font-bold text-neutral-900 dark:text-neutral-100">Settings</h1>
        </div>
      </header>

      <div className="mx-auto max-w-4xl space-y-6 px-4 pt-6 sm:px-5 sm:pt-8">
        <div className="grid gap-5 md:grid-cols-[190px_minmax(0,1fr)] md:gap-8">
          <nav aria-label="Settings sections" className="-mx-1 flex min-w-0 gap-1 overflow-x-auto px-1 pb-1 md:mx-0 md:flex-col md:overflow-visible md:px-0">
            <button type="button" aria-current={activeTab === "account" ? "page" : undefined} onClick={() => setActiveTab("account")} className={tabClass("account")}><User className="h-4 w-4" /> Account</button>
            <button type="button" aria-current={activeTab === "notifications" ? "page" : undefined} onClick={() => setActiveTab("notifications")} className={tabClass("notifications")}><Bell className="h-4 w-4" /> Notifications</button>
            <button type="button" aria-current={activeTab === "security" ? "page" : undefined} onClick={() => setActiveTab("security")} className={tabClass("security")}><Shield className="h-4 w-4" /> Security</button>
            <button type="button" aria-current={activeTab === "appearance" ? "page" : undefined} onClick={() => setActiveTab("appearance")} className={tabClass("appearance")}><Monitor className="h-4 w-4" /> Appearance</button>
          </nav>

          <div className="min-w-0">
            {activeTab === "account" && (
              <form onSubmit={handleSaveProfile} className={cardClass}>
                <div><h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">Account Preferences</h2><p className="text-xs text-neutral-500 dark:text-neutral-400">Manage your basic account identity details.</p></div>
                <div><label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">Email Address</label><div className="relative mt-1.5"><Mail className="absolute left-3 top-3 h-4 w-4 text-neutral-400" /><input type="email" disabled value={email} className="w-full cursor-not-allowed rounded-xl border border-neutral-200 bg-neutral-50 py-2.5 pl-10 pr-4 text-sm text-neutral-500 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-400" /></div></div>
                <div><label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">Display Name</label><input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} className={`mt-1.5 ${fieldClass}`} /></div>
                <button type="submit" disabled={saving} className="rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-violet-700 disabled:opacity-50">{saving ? "Saving..." : "Save Account Details"}</button>
              </form>
            )}

            {activeTab === "notifications" && (
              <div className={cardClass}>
                <div><h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">Notification Preferences</h2><p className="text-xs text-neutral-500 dark:text-neutral-400">Configure how and when EventSocial sends updates.</p></div>
                <div className="space-y-4">
                  <label className="flex cursor-pointer items-center justify-between"><div><p className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">Email Notifications</p><p className="text-xs text-neutral-500 dark:text-neutral-400">Receive announcements and system alerts.</p></div><input type="checkbox" checked={emailNotifs} onChange={(e) => setEmailNotifs(e.target.checked)} className="h-5 w-5 rounded border-neutral-300 text-violet-600 focus:ring-violet-500" /></label>
                  <hr className="border-neutral-100 dark:border-neutral-800" />
                  <label className="flex cursor-pointer items-center justify-between"><div><p className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">Event Reminders</p><p className="text-xs text-neutral-500 dark:text-neutral-400">Get notified about upcoming saved or registered events.</p></div><input type="checkbox" checked={eventReminders} onChange={(e) => setEventReminders(e.target.checked)} className="h-5 w-5 rounded border-neutral-300 text-violet-600 focus:ring-violet-500" /></label>
                  <hr className="border-neutral-100 dark:border-neutral-800" />
                  <label className="flex cursor-pointer items-center justify-between"><div><p className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">Campaign Activities</p><p className="text-xs text-neutral-500 dark:text-neutral-400">Alerts when attendees generate graphics for your campaigns.</p></div><input type="checkbox" checked={campaignUpdates} onChange={(e) => setCampaignUpdates(e.target.checked)} className="h-5 w-5 rounded border-neutral-300 text-violet-600 focus:ring-violet-500" /></label>
                </div>
              </div>
            )}

            {activeTab === "appearance" && <ThemePreferenceControl />}

            {activeTab === "security" && (
              <form onSubmit={handleUpdatePassword} className={cardClass}>
                <div><h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">Password & Security</h2><p className="text-xs text-neutral-500 dark:text-neutral-400">Update your password to keep your account safe.</p></div>
                {passMessage && <div className="rounded-xl bg-violet-50 p-3 text-xs font-semibold text-violet-800 dark:bg-violet-500/10 dark:text-violet-200">{passMessage}</div>}
                <div><label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">New Password</label><div className="relative mt-1.5"><KeyRound className="absolute left-3 top-3 h-4 w-4 text-neutral-400" /><input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="••••••••" className={`${fieldClass} pl-10`} /></div></div>
                <div><label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">Confirm New Password</label><div className="relative mt-1.5"><Lock className="absolute left-3 top-3 h-4 w-4 text-neutral-400" /><input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="••••••••" className={`${fieldClass} pl-10`} /></div></div>
                <button type="submit" disabled={saving || !newPassword} className="rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-violet-700 disabled:opacity-50">{saving ? "Updating..." : "Update Password"}</button>
              </form>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
