import type { Express } from "express";
import { createServer, type Server } from "http";
import { WebSocket, WebSocketServer } from "ws";
import { storage } from "./storage";
import { api } from "@shared/routes";
import { z } from "zod";
import passport from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import { loadCounters, saveCounters } from "./counters";
import { loadEmails, saveEmails, addOrUpdateEmail, type SavedEmail } from "./emails";
import { createAuthToken, createStaffAuthToken, hashPassword, readAuthToken, readStaffAuthToken, verifyPassword, type StaffRole } from "./auth";
import { getAuditEntries, recordAudit, type AuditEntry } from "./audit";
import { updateStaffPassword, verifyHostPassword, verifyTeacherPassword } from "./staff-passwords";
import { createAntiCheat, parseGuardReport } from "./anti-cheat";
import { LEAVE_LABELS } from "@shared/anti-cheat";
import { isAnswerCorrect, MAX_COMPLETE_ANSWER_LENGTH, type QuestionMode } from "@shared/answers";
import {
  ANDROID_MAX,
  ANDROID_MIN,
  ANDROID_MIN_MAJOR,
  APK_FILE_NAME,
  detectPlatform,
  findApk,
  formatSize,
  getAppStats,
  hasDownloaded,
  recordAppUse,
  recordDownload,
} from "./app-downloads";

// Google OAuth Config
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || "";
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || "";
const CALLBACK_URL = (() => {
  if (process.env.GOOGLE_CALLBACK_URL) return process.env.GOOGLE_CALLBACK_URL;
  if (process.env.REPLIT_DOMAINS) return `https://${process.env.REPLIT_DOMAINS}/auth/google/callback`;
  if (process.env.NODE_ENV === "production") return "https://ahmedlivequiz.up.railway.app/auth/google/callback";
  return "http://localhost:5000/auth/google/callback";
})();

console.log("[Google OAuth] Callback URL:", CALLBACK_URL);

// Configure Passport
if (GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET) {
  passport.use(new GoogleStrategy({
    clientID: GOOGLE_CLIENT_ID,
    clientSecret: GOOGLE_CLIENT_SECRET,
    callbackURL: CALLBACK_URL
  }, async (accessToken, refreshToken, profile, done) => {
    try {
      // Create or find student by Google email
      const email = profile.emails?.[0]?.value || "";
      let student = email ? await storage.getStudentByEmail?.(email) : undefined;
      const studentName = profile.displayName || profile.name?.givenName || email;
      const googlePhoto = profile.photos?.[0]?.value || null;

      if (!student) {
        // Create new student
        student = await storage.createStudent({
          name: studentName,
          ...(email ? { email } : {}),
        });
      }

       if (student.archivedAt) {
         student = await storage.restoreStudent(student.id);
         recordAudit({
           actor: "student",
           action: "student_restore",
           target: `student:${student.id}`,
           details: "إعادة تفعيل الحساب عند تسجيل الدخول عبر Google",
         });
       }

      // Save Google profile photo to storage
      if (googlePhoto) {
        await storage.setStudentPhoto(student.id, googlePhoto);
      }

      // Attach googlePhoto to user object so the callback can use it
      (student as any).googlePhoto = googlePhoto;

      // Persist email to file so it survives server restarts
      if (email) {
        savedEmails = addOrUpdateEmail(email, studentName, savedEmails);
        saveEmails(savedEmails);
      }

       recordAudit({
         actor: "student",
         action: "student_google_login",
         target: `student:${student.id}`,
         details: `دخول الطالب ${student.name} عبر Google`,
       });
      
      return done(null, student);
    } catch (err) {
      return done(err);
    }
  }));

  passport.serializeUser((user: any, done) => {
    done(null, user.id);
  });

  passport.deserializeUser(async (id: number, done) => {
    try {
      const student = await storage.getStudent(id);
      done(null, student);
    } catch (err) {
      done(err);
    }
  });
}

// Global Quiz State
let quizState = {
  isAcceptingAnswers: true,
  correctAnswer: null as string | null,
  customChoices: null as string[] | null,
  questionId: 1,
  answerStartTime: 0,
  showAccuracy: true,
  // "choose": students pick an option; "complete": students type the answer.
  questionMode: "choose" as QuestionMode,
};

// What a WebSocket client may see. The correct answer goes to staff only:
// it used to be broadcast to every student before they answered, and in
// "complete" mode that would hand them the exact text to type.
function stateFor(isStaff: boolean, guard: { active: boolean; enabled: boolean }) {
  const { answerStartTime, ...state } = quizState;
  return {
    ...state,
    guardActive: guard.active,
    guardEnabled: guard.enabled,
    hasAnswer: !!state.correctAnswer,
    correctAnswer: isStaff ? state.correctAnswer : null,
  };
}

// Session Counters — loaded from disk so they survive server restarts
let sessionCounters = loadCounters();
let savedEmails: SavedEmail[] = loadEmails();

const STUDENT_AUTH_COOKIE = "student_auth";
const STAFF_AUTH_COOKIE = "staff_auth";
const STUDENT_COOKIE_MAX_AGE = 30 * 24 * 60 * 60;
const STAFF_COOKIE_MAX_AGE = 30 * 24 * 60 * 60;

function publicStudent(student: any) {
  if (!student) return student;
  const { passwordHash, ...safeStudent } = student;
  return safeStudent;
}

function getCookie(req: any, name: string): string | undefined {
  const header = req.headers?.cookie;
  if (!header) return undefined;
  const item = header.split(";").map((part: string) => part.trim()).find((part: string) => part.startsWith(`${name}=`));
  return item ? decodeURIComponent(item.slice(name.length + 1)) : undefined;
}

function getStudentIdFromRequest(req: any): number | undefined {
  const sessionId = Number(req.session?.studentId);
  if (Number.isInteger(sessionId) && sessionId > 0) return sessionId;
  return readAuthToken(getCookie(req, STUDENT_AUTH_COOKIE));
}

function rememberStudent(req: any, res: any, studentId: number) {
  req.session.studentId = studentId;
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `${STUDENT_AUTH_COOKIE}=${encodeURIComponent(createAuthToken(studentId))}; Max-Age=${STUDENT_COOKIE_MAX_AGE}; Path=/; HttpOnly; SameSite=Lax${secure}`,
  );
}

function forgetStudent(res: any) {
  res.setHeader("Set-Cookie", `${STUDENT_AUTH_COOKIE}=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax`);
}

function rememberStaff(res: any, role: StaffRole) {
  res.cookie(STAFF_AUTH_COOKIE, createStaffAuthToken(role), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: STAFF_COOKIE_MAX_AGE * 1000,
    path: "/",
  });
}

function forgetStaff(res: any) {
  res.clearCookie(STAFF_AUTH_COOKIE, { httpOnly: true, sameSite: "lax", path: "/" });
}

function requireTeacher(req: any, res: any, next: any) {
  const staffRole = readStaffAuthToken(getCookie(req, STAFF_AUTH_COOKIE));
  if (req.session?.teacherAuthenticated === true || staffRole === "teacher") return next();
  return res.status(401).json({ message: "يجب تسجيل دخول المراقب" });
}

function requireMonitor(req: any, res: any, next: any) {
  const staffRole = readStaffAuthToken(getCookie(req, STAFF_AUTH_COOKIE));
  if (req.session?.teacherAuthenticated === true || req.session?.hostAuthenticated === true || staffRole === "teacher" || staffRole === "host") return next();
  return res.status(401).json({ message: "يجب تسجيل دخول المضيف أو المدرس" });
}

function requireHost(req: any, res: any, next: any) {
  const staffRole = readStaffAuthToken(getCookie(req, STAFF_AUTH_COOKIE));
  if (req.session?.hostAuthenticated === true || staffRole === "host") return next();
  return res.status(403).json({ message: "هذا الإجراء متاح للمضيف فقط" });
}

function getRequestActor(req: any): AuditEntry["actor"] {
  const staffRole = readStaffAuthToken(getCookie(req, STAFF_AUTH_COOKIE));
  if (req.session?.hostAuthenticated === true || staffRole === "host") return "host";
  if (req.session?.teacherAuthenticated === true || staffRole === "teacher") return "teacher";
  if (getStudentIdFromRequest(req)) return "student";
  return "anonymous";
}

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  const wss = new WebSocketServer({ 
    server: httpServer, 
    path: "/ws",
    perMessageDeflate: false,
    clientTracking: true
  });

  // Heartbeat: detect and terminate dead connections every 30 seconds
  const heartbeatInterval = setInterval(() => {
    wss.clients.forEach((ws: any) => {
      if (ws.isAlive === false) {
        ws.terminate();
        return;
      }
      ws.isAlive = false;
      ws.ping();
    });
  }, 30000);

  wss.on("close", () => clearInterval(heartbeatInterval));

  // Broadcast helper
  const broadcast = (message: any) => {
    const data = JSON.stringify(message);
    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        try {
          client.send(data);
        } catch (e) {
          console.error("Broadcast error:", e);
        }
      }
    });
  };

  // Broadcast helper for state - strips internal fields before sending
  const countersPayload = () => ({ ...sessionCounters, app: getAppStats() });

  // Students leaving the quiz page. Alerts carry names, so only staff get them.
  const antiCheat = createAntiCheat({
    getStudentName: async (id) => {
      const student = await storage.getStudent(id);
      return student && !student.archivedAt ? student.name : null;
    },
    onNewAlert: (alert) => {
      recordAudit({
        actor: "student",
        action: "student_left_page",
        target: `student:${alert.studentId}`,
        details: `${alert.name}: ${LEAVE_LABELS[alert.reason]}`,
      });
    },
    onAlertsChanged: () => {
      const data = JSON.stringify({ type: "CHEAT_UPDATE", payload: antiCheat.list() });
      wss.clients.forEach((client: any) => {
        if (client.isStaff && client.readyState === WebSocket.OPEN) client.send(data);
      });
    },
    onIdleStop: () => void broadcastState(),
  });
  const guardState = () => ({ active: antiCheat.isActive(), enabled: antiCheat.isEnabled() });

  const broadcastState = async () => {
    // Staff and students get different views of the state (see stateFor).
    const staffData = JSON.stringify({ type: "STATE_UPDATE", payload: stateFor(true, guardState()) });
    const studentData = JSON.stringify({ type: "STATE_UPDATE", payload: stateFor(false, guardState()) });
    wss.clients.forEach((client: any) => {
      if (client.readyState !== WebSocket.OPEN) return;
      try {
        client.send(client.isStaff ? staffData : studentData);
      } catch (e) {
        console.error("Broadcast error:", e);
      }
    });
    const students = await storage.getStudents();
    broadcast({ type: "STUDENTS_UPDATE", payload: students.map(publicStudent) });
    const leaderboardStudents = await storage.getAllStudents();
    broadcast({ type: "LEADERBOARD_UPDATE", payload: leaderboardStudents.map(publicStudent) });
    broadcast({ type: "COUNTERS_UPDATE", payload: countersPayload() });
  };

  wss.on("connection", (ws: any, req: any) => {
    // Mark connection as alive and listen for pong responses
    ws.isAlive = true;
    ws.on("pong", () => { ws.isAlive = true; });
    // Teacher/host browsers carry the signed staff cookie on the upgrade request.
    ws.isStaff = !!readStaffAuthToken(getCookie(req, STAFF_AUTH_COOKIE));

    // Send initial state on connection (without internal fields)
    ws.send(JSON.stringify({ type: "STATE_UPDATE", payload: stateFor(ws.isStaff, guardState()) }));
    if (ws.isStaff) ws.send(JSON.stringify({ type: "CHEAT_UPDATE", payload: antiCheat.list() }));
    ws.send(JSON.stringify({ type: "COUNTERS_UPDATE", payload: countersPayload() }));
    storage.getStudents().then((students) => {
      ws.send(JSON.stringify({ type: "STUDENTS_UPDATE", payload: students.map(publicStudent) }));
    });
    storage.getAllStudents().then((students) => {
      ws.send(JSON.stringify({ type: "LEADERBOARD_UPDATE", payload: students.map(publicStudent) }));
    });
  });

  // Teacher APIs
  app.post("/api/host/login", (req, res) => {
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (verifyHostPassword(password)) {
      (req.session as any).hostAuthenticated = true;
      rememberStaff(res, "host");
      return req.session.save((error) => {
        if (error) {
          console.error("[Host Auth] Failed to save session:", error);
          return res.status(500).json({ message: "تعذر حفظ جلسة المضيف" });
        }
        recordAudit({ actor: "host", action: "host_login", details: "دخول ناجح إلى لوحة المضيف" });
        return res.json({ success: true });
      });
    }
    return res.status(401).json({ message: "كلمة مرور المضيف غير صحيحة" });
  });

  app.get("/api/host/session", (req, res) => {
    const staffRole = readStaffAuthToken(getCookie(req, STAFF_AUTH_COOKIE));
    if ((req.session as any).hostAuthenticated === true || staffRole === "host") return res.json({ authenticated: true });
    return res.status(401).json({ message: "يجب تسجيل دخول المضيف" });
  });

  app.get("/api/host/audit-log", requireHost, (req, res) => {
    const requestedLimit = Number.parseInt(String(req.query.limit ?? "200"), 10);
    res.json(getAuditEntries(Number.isFinite(requestedLimit) ? requestedLimit : 200));
  });

  app.post("/api/host/passwords", requireHost, (req, res) => {
    const role = req.body?.role;
    const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword.trim() : "";

    if (role !== "teacher" && role !== "host") {
      return res.status(400).json({ message: "نوع الحساب غير صحيح" });
    }
    if (newPassword.length < 4 || newPassword.length > 100) {
      return res.status(400).json({ message: "كلمة المرور يجب أن تكون من 4 إلى 100 حرف" });
    }

    updateStaffPassword(role, newPassword);
    recordAudit({
      actor: "host",
      action: role === "teacher" ? "change_teacher_password" : "change_host_password",
      details: role === "teacher" ? "تم تغيير كلمة مرور المعلم" : "تم تغيير كلمة مرور المضيف",
    });
    return res.json({ success: true });
  });

  app.post("/api/host/logout", (req, res) => {
    (req.session as any).hostAuthenticated = false;
    forgetStaff(res);
    res.json({ success: true });
  });

  app.post(api.teacher.login.path, (req, res) => {
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (verifyTeacherPassword(password)) {
      (req.session as any).teacherAuthenticated = true;
      rememberStaff(res, "teacher");
      req.session.save((error) => {
        if (error) {
          console.error("[Teacher Auth] Failed to save session:", error);
          return res.status(500).json({ message: "تعذر حفظ جلسة المدرس" });
        }
        recordAudit({ actor: "teacher", action: "teacher_login", details: "دخول ناجح إلى لوحة المدرس" });
        return res.json({ success: true });
      });
    } else {
      res.status(401).json({ message: "Invalid password" });
    }
  });

  app.get("/api/teacher/session", requireTeacher, (_req, res) => {
    res.json({ authenticated: true });
  });

  app.post("/api/teacher/logout", requireTeacher, (req, res) => {
    (req.session as any).teacherAuthenticated = false;
    forgetStaff(res);
    res.json({ success: true });
  });

  app.post(api.teacher.setAnswer.path, requireTeacher, async (req, res) => {
    const { customChoices } = req.body;
    let answer = req.body?.answer;
    // The teacher's confirm in "complete" mode sends the mode with the answer,
    // so one tap both switches the students to typing and sets the key.
    const mode: QuestionMode = req.body?.mode === "complete" ? "complete" : req.body?.mode === "choose" ? "choose" : quizState.questionMode;
    if (mode === "complete") {
      answer = typeof answer === "string" ? answer.trim().slice(0, MAX_COMPLETE_ANSWER_LENGTH) : "";
      if (!answer) return res.status(400).json({ message: "اكتب الإجابة الصحيحة الأول" });
    }
    quizState.questionMode = mode;
    quizState.correctAnswer = answer;
    quizState.customChoices = mode === "complete" ? null : customChoices || null;
    quizState.answerStartTime = Date.now();
    antiCheat.classActivity();

    // Grade existing answers
    const students = await storage.getStudents();
    for (const student of students) {
      if (student.lastAnswer) {
        const isCorrect = isAnswerCorrect(student.lastAnswer, answer, mode);
        const newScore = isCorrect ? student.score + 10 : student.score; 
        
        // Update DB
        if (isCorrect !== student.isCorrect) {
             await storage.updateStudentAnswer(student.id, student.lastAnswer, isCorrect);
             if (isCorrect) {
                  await storage.updateStudentScore(
                    student.id,
                    newScore,
                    student.sessionScore + (newScore - student.score),
                  );
             }
        }
      }
    }
    
    recordAudit({
      actor: getRequestActor(req),
      action: "set_answer",
      details: "تحديد إجابة السؤال وتصحيح الإجابات السابقة",
    });
    broadcastState();
    res.json({ success: true });
  });

  // Switch between "choose" (A/B/C/D) and "complete" (typed answer). Answers of
  // the other kind don't make sense any more, so this starts a fresh question
  // (scores are kept; it is not counted as "next question" for the host).
  app.post("/api/teacher/mode", requireTeacher, async (req, res) => {
    const mode: QuestionMode = req.body?.mode === "complete" ? "complete" : "choose";
    if (mode !== quizState.questionMode) {
      await storage.clearAnswersOnly();
      quizState.questionMode = mode;
      quizState.questionId++;
      quizState.correctAnswer = null;
      quizState.customChoices = null;
      quizState.answerStartTime = 0;
      recordAudit({
        actor: getRequestActor(req),
        action: "set_question_mode",
        details: mode === "complete" ? "نوع السؤال: Complete (كتابة)" : "نوع السؤال: اختيارات",
      });
      broadcastState();
    }
    res.json({ success: true, questionMode: quizState.questionMode });
  });

  app.post(api.teacher.toggleAccepting.path, requireTeacher, (req, res) => {
    const { accepting } = req.body;
    quizState.isAcceptingAnswers = accepting;
    recordAudit({
      actor: getRequestActor(req),
      action: "toggle_accepting_answers",
      details: `استقبال الإجابات: ${accepting ? "مفعل" : "متوقف"}`,
    });
    broadcastState();
    res.json({ success: true });
  });

  app.post("/api/teacher/reset", requireTeacher, async (req, res) => {
    // Reset student answers but keep scores
    const endSession = req.body?.endSession === true;
    await storage.clearAnswersOnly(); // This clears only lastAnswer and isCorrect
    sessionCounters.nextQuestionCount++;
    saveCounters(sessionCounters);
    quizState.questionId++;
    quizState.correctAnswer = null;
    quizState.customChoices = null;
    quizState.isAcceptingAnswers = true;
    quizState.answerStartTime = 0;
    if (endSession) {
      await storage.resetSessionScores();
      antiCheat.endClass();
    } else {
      antiCheat.classActivity();
    }
    recordAudit({ actor: getRequestActor(req), action: "reset_quiz", details: "بدء سؤال جديد مع الاحتفاظ بالنقاط" });
    broadcastState();
    res.json({ success: true });
  });

  app.post("/api/teacher/reset-points", requireTeacher, async (req, res) => {
    await storage.resetAllStudents();
    quizState.correctAnswer = null;
    quizState.customChoices = null;
    quizState.isAcceptingAnswers = true;
    quizState.answerStartTime = 0;
    quizState.questionId++;
    recordAudit({ actor: getRequestActor(req), action: "reset_points", details: "تصفير نقاط الطلاب النشطين" });
    broadcastState();
    res.json({ success: true });
  });

  app.post("/api/teacher/toggle-accuracy", requireTeacher, (req, res) => {
    const { show } = req.body;
    quizState.showAccuracy = typeof show === "boolean" ? show : !quizState.showAccuracy;
    recordAudit({ actor: getRequestActor(req), action: "toggle_accuracy", details: `عرض الدقة: ${quizState.showAccuracy ? "مفعل" : "متوقف"}` });
    broadcastState();
    res.json({ success: true, showAccuracy: quizState.showAccuracy });
  });

  app.post("/api/teacher/anti-cheat", requireTeacher, (req, res) => {
    const enabled = req.body?.enabled === true;
    antiCheat.setEnabled(enabled);
    // Switching it on by hand starts watching now, without waiting for a question.
    if (enabled) antiCheat.classActivity();
    recordAudit({
      actor: getRequestActor(req),
      action: "toggle_anti_cheat",
      details: `الحماية من الغش: ${enabled ? "مفعلة" : "متوقفة"}`,
    });
    broadcastState();
    res.json({ success: true });
  });

  app.delete("/api/teacher/cheat-alerts", requireTeacher, (_req, res) => {
    antiCheat.clear();
    res.json({ success: true });
  });

  // Sent by the student's page when they leave it and when they come back.
  // The name comes from the signed-in account, never from the request.
  app.post("/api/student/guard", async (req, res) => {
    const studentId = getStudentIdFromRequest(req);
    const student = studentId ? await storage.getStudent(studentId) : undefined;
    if (!student || student.archivedAt) return res.status(401).json({ message: "يجب تسجيل الدخول" });
    const report = parseGuardReport(req.body);
    if (!report) return res.status(400).json({ message: "بيانات غير صحيحة" });
    // Left over from another account on the same device: not this student's.
    if (report.studentId === student.id) {
      if (report.event === "leave") antiCheat.leave(student, report);
      else antiCheat.back(student, report);
    }
    res.json({ success: true });
  });

  // Hiding a student from the current session is reversible archiving.
  // It must never reset the student's saved score or account data.
  app.delete("/api/students/:id", requireMonitor, async (req, res) => {
    const id = parseInt(req.params.id);
    const student = await storage.getStudent(id);
    await storage.deleteStudent(id);
    if (student) {
      recordAudit({
        actor: getRequestActor(req),
        action: "archive_student",
        target: `student:${id}`,
        details: `أرشفة الحساب ${student.name}`,
      });
    }
    
    // Notify the specific student to logout/kick
    const kickMessage = JSON.stringify({ type: "KICK_STUDENT", payload: { studentId: id } });
    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(kickMessage);
      }
    });

    broadcastState();
    res.json({ success: true });
  });

  app.delete("/api/students", requireMonitor, async (req, res) => {
    // Archive students for this session only; scores and accounts remain saved.
    const activeStudents = await storage.getStudents();
    await storage.deleteAllStudents();
    sessionCounters.deleteAllCount++;
    saveCounters(sessionCounters);
    recordAudit({
      actor: getRequestActor(req),
      action: "archive_all_students",
      details: `أرشفة ${activeStudents.length} حسابًا مع الاحتفاظ بالنقاط والبيانات`,
    });
    
    // Notify all students to logout/kick
    const kickAllMessage = JSON.stringify({ type: "KICK_ALL", payload: {} });
    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(kickAllMessage);
      }
    });

    broadcastState();
    res.json({ success: true });
  });

  app.post("/api/students/:id/photo", async (req, res) => {
    const id = parseInt(req.params.id);
    const { photo } = req.body;
    if (!photo || typeof photo !== "string") {
      return res.status(400).json({ message: "Photo required" });
    }
    await storage.setStudentPhoto(id, photo);
    recordAudit({
      actor: getRequestActor(req),
      action: "add_student_photo",
      target: `student:${id}`,
      details: "إضافة أو تحديث صورة الطالب",
    });
    broadcast({ type: "PHOTO_ADDED", payload: { studentId: id, photo } });
    res.json({ success: true });
  });

  app.get("/api/photos", async (req, res) => {
    const photos = await storage.getAllPhotos();
    res.json(photos);
  });

  // Student accounts. The signed cookie lets a student stay signed in on
  // each device independently, while the account and points live on disk.
  app.post("/api/student/register", async (req, res) => {
    const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const grade = req.body?.grade;

    if (!/^[A-Za-z0-9_.-]{3,30}$/.test(username)) {
      return res.status(400).json({ message: "اسم المستخدم يجب أن يكون بالإنجليزية من 3 إلى 30 حرفاً" });
    }
    if (password.length < 6) {
      return res.status(400).json({ message: "كلمة المرور يجب ألا تقل عن 6 أحرف" });
    }
    if (!name || name.length > 80) {
      return res.status(400).json({ message: "يرجى إدخال اسم الطالب" });
    }
    if (grade !== "second_secondary" && grade !== "third_secondary") {
      return res.status(400).json({ message: "اختر الصف الدراسي" });
    }
    if (await storage.getStudentByUsername?.(username)) {
      return res.status(409).json({ message: "اسم المستخدم مستخدم بالفعل" });
    }

    const student = await storage.createStudent({
      name,
      username,
      grade,
      passwordHash: hashPassword(password),
    } as any);
    rememberStudent(req, res, student.id);
    sessionCounters.joinCount++;
    saveCounters(sessionCounters);
    recordAudit({
      actor: "student",
      action: "student_register",
      target: `student:${student.id}`,
      details: `إنشاء حساب الطالب ${student.name}`,
    });
    broadcastState();
    return res.status(201).json(publicStudent(student));
  });

  app.post("/api/student/login", async (req, res) => {
    const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const student = await storage.getStudentByUsername?.(username);

    if (!student || !student.passwordHash || !verifyPassword(password, student.passwordHash)) {
      return res.status(401).json({ message: "اسم المستخدم أو كلمة المرور غير صحيحة" });
    }
    let activeStudent = student;
    if (student.archivedAt) {
      activeStudent = await storage.restoreStudent(student.id);
      recordAudit({
        actor: "student",
        action: "student_restore",
        target: `student:${student.id}`,
        details: "إعادة تفعيل الحساب عند تسجيل الدخول",
      });
    }
    rememberStudent(req, res, activeStudent.id);
    recordAudit({
      actor: "student",
      action: "student_login",
      target: `student:${activeStudent.id}`,
      details: `دخول الطالب ${activeStudent.name}`,
    });
    return res.json(publicStudent(activeStudent));
  });

  app.get("/api/student/me", async (req, res) => {
    const studentId = getStudentIdFromRequest(req);
    if (!studentId) return res.status(401).json({ message: "يجب تسجيل الدخول" });
    const student = await storage.getStudent(studentId);
    if (!student || student.archivedAt) {
      forgetStudent(res);
      return res.status(401).json({ message: "الحساب غير موجود" });
    }
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    // Count students actually using the Android app (polled every 2s, but
    // recordAppUse only writes when something changes).
    if (detectPlatform(req.headers["user-agent"]).inApp && recordAppUse(studentId)) {
      broadcast({ type: "COUNTERS_UPDATE", payload: countersPayload() });
    }
    return res.json(publicStudent(student));
  });

  // ---- Android app ---------------------------------------------------------
  // The platform is decided here on the server from the User-Agent: the
  // download card is offered only to Android browsers (never iOS, never
  // inside the app itself, never to a student who already downloaded it).
  app.get("/api/app/info", (req, res) => {
    const { platform, inApp, androidVersion } = detectPlatform(req.headers["user-agent"]);
    const apk = findApk();
    const studentId = getStudentIdFromRequest(req);
    // Unknown version (null) is given the benefit of the doubt.
    const supported = androidVersion === null || androidVersion >= ANDROID_MIN_MAJOR;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Vary", "User-Agent, Cookie");
    res.json({
      platform,
      inApp,
      supported,
      show: platform === "android" && !inApp && supported && !!apk && !hasDownloaded(studentId),
      size: apk ? formatSize(apk.size) : null,
      android: { min: ANDROID_MIN, max: ANDROID_MAX },
      downloadUrl: "/download/android",
    });
  });

  app.get("/download/android", (req, res) => {
    const apk = findApk();
    if (!apk) return res.status(404).send("التطبيق غير متاح حالياً");
    const studentId = getStudentIdFromRequest(req);
    recordDownload(studentId);
    recordAudit({
      actor: studentId ? "student" : "anonymous",
      action: "app_download",
      target: studentId ? `student:${studentId}` : undefined,
      details: "تحميل تطبيق الأندرويد",
    });
    broadcast({ type: "COUNTERS_UPDATE", payload: countersPayload() });
    res.setHeader("Content-Type", "application/vnd.android.package-archive");
    res.setHeader("Content-Length", String(apk.size));
    res.setHeader("Content-Disposition", `attachment; filename="${APK_FILE_NAME}"`);
    res.setHeader("Cache-Control", "no-store");
    res.sendFile(apk.path);
  });

  app.post("/api/student/logout", (req, res) => {
    if (req.session) {
      delete (req.session as any).studentId;
    }
    forgetStudent(res);
    res.json({ success: true });
  });

  app.post("/api/students/:id/points", requireMonitor, async (req, res) => {
    const id = parseInt(req.params.id);
    const { points } = req.body;
    const student = await storage.getStudent(id);
    if (!student || student.archivedAt) return res.status(404).json({ message: "Student not found" });
    
    const pointsChange = parseInt(points) || 0;
    const newScore = student.score + pointsChange;
    const newSessionScore = student.sessionScore + pointsChange;
    await storage.updateStudentScore(id, newScore, newSessionScore);
    recordAudit({
      actor: getRequestActor(req),
      action: "add_points",
      target: `student:${id}`,
      details: `تغيير النقاط بمقدار ${pointsChange} إلى ${newScore}`,
    });
    broadcastState();
    res.json({ success: true, newScore });
  });

  // Monitor-only database management. Passwords are never returned: only the
  // password hash is stored, and a monitor can set a new password instead.
  app.get("/api/teacher/students", requireMonitor, async (_req, res) => {
    const allStudents = await storage.getAllStudents();
    res.json(allStudents.map(publicStudent));
  });

  app.post("/api/teacher/students/:id/points", requireMonitor, async (req, res) => {
    const id = Number.parseInt(req.params.id, 10);
    const points = Number.parseInt(String(req.body?.points ?? ""), 10);
    if (!Number.isInteger(id) || !Number.isInteger(points) || points === 0 || Math.abs(points) > 10000) {
      return res.status(400).json({ message: "أدخل عدد نقاط صحيح بين -10000 و10000" });
    }
    const student = await storage.getStudent(id);
    if (!student || student.archivedAt) return res.status(404).json({ message: "الطالب غير موجود أو مؤرشف" });
    const updated = await storage.updateStudentScore(
      id,
      student.score + points,
      student.sessionScore + points,
    );
    recordAudit({
      actor: getRequestActor(req),
      action: "add_points",
      target: `student:${id}`,
      details: `تغيير نقاط ${student.name} بمقدار ${points} إلى ${updated.score}`,
    });
    broadcastState();
    res.json({ success: true, student: publicStudent(updated) });
  });

  app.post("/api/teacher/students/:id/password", requireMonitor, async (req, res) => {
    const id = Number.parseInt(req.params.id, 10);
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (password.length < 6 || password.length > 100) {
      return res.status(400).json({ message: "كلمة المرور يجب أن تكون من 6 إلى 100 حرف" });
    }
    const student = await storage.getStudent(id);
    if (!student || student.archivedAt) return res.status(404).json({ message: "الطالب غير موجود أو مؤرشف" });
    const updated = await storage.updateStudentPassword(id, hashPassword(password));
    recordAudit({
      actor: getRequestActor(req),
      action: "change_student_password",
      target: `student:${id}`,
      details: `تغيير كلمة مرور ${student.name} دون تسجيل كلمة المرور`,
    });
    res.json({ success: true, student: publicStudent(updated) });
  });

  app.delete("/api/teacher/reset-database", requireHost, async (_req, res) => {
    const existingStudents = await storage.getAllStudents();
    await storage.deleteAllStudentsPermanently();
    savedEmails = [];
    saveEmails(savedEmails);
    sessionCounters.joinCount = 0;
    sessionCounters.deleteAllCount = 0;
    sessionCounters.nextQuestionCount = 0;
    saveCounters(sessionCounters);
    quizState.correctAnswer = null;
    quizState.customChoices = null;
    quizState.isAcceptingAnswers = true;
    quizState.answerStartTime = 0;
    antiCheat.endClass();
    antiCheat.clear();

    const kickAllMessage = JSON.stringify({ type: "KICK_ALL", payload: {} });
    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) client.send(kickAllMessage);
    });
    broadcastState();
    recordAudit({
      actor: "host",
      action: "permanent_database_reset",
      details: `حذف نهائي يدوي لـ ${existingStudents.length} حسابًا`,
    });
    res.json({ success: true });
  });

  // Student APIs
  app.post(api.students.join.path, async (req, res) => {
    try {
      const { name } = req.body;
      const students = await storage.getStudents();
      const existing = students.find(s => s.name.toLowerCase() === name.toLowerCase());
      
      if (existing) {
        rememberStudent(req, res, existing.id);
      recordAudit({
        actor: "student",
        action: "student_join",
        target: `student:${existing.id}`,
        details: `انضمام الطالب ${existing.name} إلى الحصة`,
      });
        return res.status(200).json(existing);
      }

      const student = await storage.createStudent(req.body);
      sessionCounters.joinCount++;
      saveCounters(sessionCounters);
      broadcastState();
      rememberStudent(req, res, student.id);
    recordAudit({
      actor: "student",
      action: "student_join",
      target: `student:${student.id}`,
      details: `تسجيل الطالب ${student.name} في الحصة`,
    });
      res.status(201).json(publicStudent(student));
    } catch (e) {
      res.status(400).json({ message: "Could not join" });
    }
  });

  app.post(api.students.submit.path, async (req, res) => {
    if (!quizState.isAcceptingAnswers) {
      return res.status(400).json({ message: "Not accepting answers" });
    }

    const correctMessages = [
      "برافو عليك 👏 دماغك دي محتاجة تتأمن عليها!",
      "إجابة صح 100%… واضح إنك مذاكر مش هزار 😎",
      "عاش يا نجم 🌟 كمل كده!",
      "الله ينور عليك 👌 إجابة مظبوطة!",
      "أنت كده بتجمع درجات مش بتهزر 💪",
      "إيه العظمة دي! صح يا بطل 🏆",
      "دماغ شغالة فل الفل 🔥",
      "حلو الكلام… الإجابة زي الفل!",
      "واضح إنك مركز ومصحي بدري 😄",
      "إجابة تقيلة 👌 ربنا يزيدك",
      "إنت كده داخل المنافسة بقوة 💥",
      "مظبوط يا معلم 👨‍🏫",
      "كده انت فهمان مش حافظ بس 👌",
      "الإجابة صح… وده مش صدفة 😉",
      "عاش التفكير 👏",
      "مستوى عالي النهارده 😎",
      "إيه التركيز ده!",
      "كده أنا أفرح بيك بقى 😄",
      "صح صح صح ✔️",
      "لو كل الإجابات كده… هتخلص المنهج بدري 😁",
      "الله عليك يا وحش 😎",
      "أيوه كده… ده الكلام الكبير!",
      "ده أنت طلعت تقيل أوي 💪",
      "إيه الثبات الانفعالي ده 👏",
      "عاش… كده اللعب على المكشوف!",
      "ده أنت جاي تلعب كبير بقى 🎬",
      "يا سلام على العظمة!",
      "كده انت بتقول أنا هنا أهو 😏",
      "ده شغل عالي أوي",
      "حلو أوي… أنا بحب الثقة دي",
      "ده أنت فاجئتني بصراحة 😄",
      "ياااه… ده انت فاهم اللعبة صح",
      "إحنا كده هنكسب البطولة 🏆",
      "تقفل ملف وتفتح التاني 👌",
      "أنت بتقول للمنهج أنا قدك",
      "ده أنت نجم الشباك النهارده 🌟",
      "كده أنت بتكتب التاريخ",
      "كبير يا كبير",
      "ده لعب عيال بالنسبة لك 😎",
      "أقف احتراما للعب التقيل 👏"
    ];

    const wrongMessages = [
      "لا يا بطل… حاول تاني بس المرة دي شغل دماغك شوية 😅",
      "قريب… بس مش للدرجة دي 😄",
      "الإجابة دي عايزة إعادة نظر 👀",
      "لأ خالص 😂 بس حلو إنك حاولت",
      "شكلك كنت سرحان ثانية كده",
      "لأ… دي محتاجة مراجعة سريعة",
      "إحنا مش بعيدين… بس لسه مجتش",
      "المحاولة جميلة بس الإجابة لأ 😅",
      "ركز بس وهتوصل",
      "لا يا عم مش كده خالص 😄",
      "دي إجابة من كوكب تاني 👽",
      "لأ… بس عندك فرصة تعوض",
      "حاول تفكر فيها تاني بهدوء",
      "الإجابة دي شكلها اتلخبطت منك",
      "كنت ماشي صح… وبعدين لفّيت فجأة 😂",
      "لأ… بس واضح إنك بتجرب",
      "ركز معايا كده شوية",
      "الإجابة دي محتاجة إنعاش",
      "لأ… بس المرة الجاية هتيجي صح",
      "متزعلش… الغلط بيعلّم 😉",
      "إيه يا عم الكلام ده 😅",
      "لا يا نجم… مش كده خالص",
      "أنت كنت داخل بثقة زيادة شوية 😂",
      "إيه التخبيص ده؟",
      "لأ لأ… كده الموضوع خرج عن السيطرة",
      "هو إحنا بنهزر ولا إيه 😄",
      "شكلك سمعت السؤال غلط",
      "دي إجابة محتاجة لجنة تقصي حقائق",
      "مين ضحك عليك وقالك كده؟ 😂",
      "أنت قلبت السيناريو خالص",
      "إيه الجرأة دي بس!",
      "لأ… دي طلعت حركة فيلم هندي",
      "كده إحنا محتاجين نرجع للمذاكرة",
      "أنت روحت بعيد أوي",
      "ده مش التويست اللي كنا مستنينه",
      "لأ يا معلم… رجعنا لنقطة الصفر",
      "كنت ماشي صح… وبوظتها في الآخر 😅",
      "ده مش مشهد النهاية اللي عايزينه",
      "لأ… دي محتاجة إعادة تصوير",
      "استنى بس… نعيد اللقطة تاني 🎬"
    ];

    const { isRetry } = req.body;
    // Option letter in "choose" mode, free text (trimmed, length-capped) in "complete".
    const answer = typeof req.body?.answer === "string" ? req.body.answer.trim().slice(0, MAX_COMPLETE_ANSWER_LENGTH) : "";
    if (!answer) return res.status(400).json({ message: "اكتب إجابتك الأول" });
    const studentIdStr = req.params.id;
    if (!studentIdStr) return res.status(400).json({ message: "Student ID required" });
    const studentId = parseInt(studentIdStr as string);
    
    const student = await storage.getStudent(studentId);
    if (!student || student.archivedAt) return res.status(404).json({ message: "Student not found" });

    // Calculate final response time based on teacher setting the answer
    const serverEndTime = Date.now();
    const serverDuration = quizState.answerStartTime > 0 
      ? ((serverEndTime - quizState.answerStartTime) / 1000).toFixed(3) 
      : "0.000";
    
    if (!quizState.correctAnswer) {
      // Notify teacher about early attempt
      broadcast({ 
        type: "TEACHER_ALERT", 
        payload: { message: `الطالب ${student.name} حاول الإجابة قبل تحديد الإجابة الصحيحة!` } 
      });
      return res.status(400).json({ message: "WAITING FOR MR AHMED TO SET THE RIGHT ANSWER" });
    }
    
    let isCorrect = isAnswerCorrect(answer, quizState.correctAnswer, quizState.questionMode);
    
    // Check if student already has a correct answer for this question (unless retrying)
    if (!isRetry && student.isCorrect && student.lastAnswer) {
      return res.status(400).json({ message: "لقد أجبت بشكل صحيح بالفعل على هذا السؤال!" });
    }

    // Check if student already submitted an answer (unless retrying)
    if (!isRetry && student.lastAnswer) {
      return res.status(400).json({ message: "لقد قمت بإرسال إجابة بالفعل!" });
    }
    
    let pointsChange = 0;
    let doublePoints = false;

    if (isCorrect) {
        if (isRetry) {
            pointsChange = 3;
        } else {
            const students = await storage.getStudents();
            const correctAnswersCount = students.filter(s => s.isCorrect && s.lastAnswer).length;
            pointsChange = Math.max(1, 10 - correctAnswersCount);
        }
    } else {
        if (isRetry) {
            pointsChange = -5;
        } else {
            pointsChange = 0;
        }
    }
    
    let newScore = student.score + pointsChange;
    let newSessionScore = student.sessionScore + pointsChange;
    let newConsecutive = isCorrect ? student.consecutiveCorrect + 1 : 0;

    // Every 4th consecutive correct answer = double points, then streak resets to 0
    if (isCorrect && newConsecutive === 4) {
        pointsChange = pointsChange * 2;
        newScore = student.score + pointsChange;
        newSessionScore = student.sessionScore + pointsChange;
        doublePoints = true;
        newConsecutive = 0; // reset after double so next cycle starts fresh
    }

    await storage.updateStudentScore(studentId, newScore, newSessionScore);
    await storage.updateStudentAnswerWithStreak(studentId, answer, isCorrect, serverDuration, isRetry, newConsecutive);
    
    broadcastState();
    
    const messages = isCorrect ? correctMessages : (wrongMessages as string[]);
    const randomMessage = messages[Math.floor(Math.random() * messages.length)];

    res.json({ 
      success: true, 
      correct: isCorrect,
      message: randomMessage,
      doublePoints,
      newScore,
      newSessionScore,
    });
  });

  app.get(api.students.list.path, async (req, res) => {
    const students = await storage.getStudents();
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    res.json(students.map(publicStudent));
  });

  app.get("/api/students/leaderboard", async (_req, res) => {
    const students = await storage.getAllStudents();
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    res.json(students.map(publicStudent));
  });

  // All-time saved emails (persisted across server restarts)
  app.get("/api/emails", (_req, res) => {
    res.json(savedEmails);
  });

  // Google OAuth Routes
  app.get("/auth/google", 
    passport.authenticate("google", { scope: ["profile", "email"] })
  );

  app.get("/auth/google/callback",
    passport.authenticate("google", { failureRedirect: "/student/join" }),
    (req, res) => {
      const student = (req.user as any);
      if (student) {
        // Broadcast photo to teacher dashboard
        if (student.googlePhoto) {
          broadcast({ type: "PHOTO_ADDED", payload: { studentId: student.id, photo: student.googlePhoto } });
        }
        const photoUrl = student.googlePhoto ? `&photo=${encodeURIComponent(student.googlePhoto)}` : "";
        res.redirect(`/student/join?id=${student.id}&name=${encodeURIComponent(student.name)}${photoUrl}`);
      } else {
        res.redirect("/student/join");
      }
    }
  );

  app.get("/auth/logout", (req, res) => {
    req.logout((err) => {
      if (err) {
        res.status(500).json({ message: "Logout failed" });
      } else {
        res.redirect("/");
      }
    });
  });

  // Registered students and their points are intentionally kept between
  // server restarts. The teacher can still explicitly delete accounts.

  // Health check for deployment
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });

  return httpServer;
}
