import fs from "fs";
import path from "path";
import { DATA_DIR } from "./data-dir";
import { hashPassword, verifyPassword } from "./auth";

const PASSWORDS_FILE = path.join(DATA_DIR, "staff-passwords.json");

const DEFAULT_TEACHER_PASSWORD = "246802";
const DEFAULT_HOST_PASSWORD = "123789";

interface StoredStaffPasswords {
  teacherPasswordHash: string;
  hostPasswordHash: string;
}

function ensureDir() {
  const dir = path.dirname(PASSWORDS_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function loadPasswords(): StoredStaffPasswords {
  try {
    ensureDir();
    if (fs.existsSync(PASSWORDS_FILE)) {
      const raw = fs.readFileSync(PASSWORDS_FILE, "utf-8");
      const parsed = JSON.parse(raw) as Partial<StoredStaffPasswords>;
      return {
        teacherPasswordHash:
          typeof parsed.teacherPasswordHash === "string" && parsed.teacherPasswordHash.includes(":")
            ? parsed.teacherPasswordHash
            : hashPassword(DEFAULT_TEACHER_PASSWORD),
        hostPasswordHash:
          typeof parsed.hostPasswordHash === "string" && parsed.hostPasswordHash.includes(":")
            ? parsed.hostPasswordHash
            : hashPassword(DEFAULT_HOST_PASSWORD),
      };
    }
  } catch (err) {
    console.error("Failed to load staff passwords:", err);
  }

  return {
    teacherPasswordHash: hashPassword(DEFAULT_TEACHER_PASSWORD),
    hostPasswordHash: hashPassword(DEFAULT_HOST_PASSWORD),
  };
}

let cachedPasswords: StoredStaffPasswords = loadPasswords();

function savePasswords(passwords: StoredStaffPasswords) {
  ensureDir();
  fs.writeFileSync(PASSWORDS_FILE, JSON.stringify(passwords, null, 2), "utf-8");
}

export function verifyTeacherPassword(password: string): boolean {
  if (!password) return false;
  return verifyPassword(password, cachedPasswords.teacherPasswordHash);
}

export function verifyHostPassword(password: string): boolean {
  if (!password) return false;
  return verifyPassword(password, cachedPasswords.hostPasswordHash);
}

export function updateStaffPassword(role: "teacher" | "host", newPassword: string) {
  const nextHash = hashPassword(newPassword);
  cachedPasswords =
    role === "teacher"
      ? { ...cachedPasswords, teacherPasswordHash: nextHash }
      : { ...cachedPasswords, hostPasswordHash: nextHash };
  savePasswords(cachedPasswords);
}
