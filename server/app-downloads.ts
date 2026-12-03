import fs from "fs";
import path from "path";
import { DATA_DIR } from "./data-dir";

// Android app (APK) distribution + adoption stats.
//
// The APK is looked up first on the data volume (so a newer build can be
// dropped onto /appdata without a redeploy), then in the repo's downloads/.
// Stats are kept in the data dir so they survive restarts/deploys.

export const APK_FILE_NAME = "MrAhmedQuiz.apk";
// The shipped APK declares minSdkVersion 26 = Android 8.0 (Capacitor 9's own
// floor), so 8.0 is the real minimum; older phones can't install it and are
// not offered the download. Update both if the APK is rebuilt differently.
export const ANDROID_MIN = "8.0";
export const ANDROID_MIN_MAJOR = 8;
export const ANDROID_MAX = "16";

export function findApk(): { path: string; size: number } | null {
  for (const candidate of [path.join(DATA_DIR, APK_FILE_NAME), path.join(process.cwd(), "downloads", APK_FILE_NAME)]) {
    try {
      const stat = fs.statSync(candidate);
      if (stat.isFile() && stat.size > 0) return { path: candidate, size: stat.size };
    } catch {
      // try the next location
    }
  }
  return null;
}

export type Platform = "android" | "ios" | "other";

/**
 * Platform from the User-Agent (server-side, as requested). iPadOS reports a
 * desktop Mac UA, so it lands in "other" — which is fine: only "android"
 * ever gets offered the APK.
 */
export function detectPlatform(userAgent: string | undefined): {
  platform: Platform;
  inApp: boolean;
  androidVersion: number | null;
} {
  const ua = userAgent || "";
  const platform: Platform = /android/i.test(ua) ? "android" : /iphone|ipad|ipod/i.test(ua) ? "ios" : "other";
  // Our app is a Capacitor WebView: Android WebViews carry "; wv)" in the UA.
  // "MrAhmedQuizApp" is appended by builds that set appendUserAgent.
  const inApp = /MrAhmedQuizApp/i.test(ua) || (platform === "android" && /;\s*wv\)/i.test(ua));
  // "Android 13" / "Android 8.1.0". Chrome's reduced UA reports "Android 10"
  // for every newer version, which is still >= 8 so it doesn't hide anyone.
  const m = ua.match(/Android\s+(\d+)(?:\.(\d+))?/i);
  const androidVersion = m ? Number(m[1]) + (m[2] ? Number(`0.${m[2]}`) : 0) : null;
  return { platform, inApp, androidVersion };
}

type Stats = {
  totalDownloads: number;
  /** studentId -> first download time (ISO) */
  downloadedBy: Record<string, string>;
  /** studentId -> last time seen using the app (ISO) */
  appUsers: Record<string, string>;
};

const FILE = path.join(DATA_DIR, "app-stats.json");

function load(): Stats {
  try {
    const raw = JSON.parse(fs.readFileSync(FILE, "utf-8"));
    return {
      totalDownloads: Number(raw.totalDownloads) || 0,
      downloadedBy: raw.downloadedBy && typeof raw.downloadedBy === "object" ? raw.downloadedBy : {},
      appUsers: raw.appUsers && typeof raw.appUsers === "object" ? raw.appUsers : {},
    };
  } catch {
    return { totalDownloads: 0, downloadedBy: {}, appUsers: {} };
  }
}

const stats = load();
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function save() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.mkdirSync(path.dirname(FILE), { recursive: true });
      fs.writeFileSync(FILE, JSON.stringify(stats, null, 2), "utf-8");
    } catch (e) {
      console.error("Failed to save app stats:", e);
    }
  }, 500);
}

export function recordDownload(studentId?: number) {
  stats.totalDownloads++;
  if (studentId && !stats.downloadedBy[studentId]) stats.downloadedBy[studentId] = new Date().toISOString();
  save();
}

/** Returns true when this is the first time we see this student in the app. */
export function recordAppUse(studentId: number): boolean {
  const first = !stats.appUsers[studentId];
  const now = new Date().toISOString();
  // Write at most about once an hour per student.
  const last = stats.appUsers[studentId];
  if (first || Date.now() - Date.parse(last) > 60 * 60 * 1000) {
    stats.appUsers[studentId] = now;
    save();
  }
  return first;
}

export function hasDownloaded(studentId?: number) {
  return !!studentId && !!stats.downloadedBy[studentId];
}

export function getAppStats() {
  const downloaded = new Set(Object.keys(stats.downloadedBy));
  const users = new Set(Object.keys(stats.appUsers));
  const either = new Set([...downloaded, ...users]);
  return {
    /** students who downloaded from the site OR were seen inside the app */
    students: either.size,
    downloadedStudents: downloaded.size,
    appUsers: users.size,
    totalDownloads: stats.totalDownloads,
  };
}

export function formatSize(bytes: number) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
