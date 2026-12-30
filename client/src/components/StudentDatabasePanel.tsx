import { useEffect, useState } from "react";
import { ClipboardList, Database, KeyRound, Plus, Search, Trash2, UserRound } from "lucide-react";
import { Student } from "@shared/schema";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

type AuditEntry = {
  id: number;
  timestamp: string;
  actor: "host" | "teacher" | "student" | "system" | "anonymous";
  action: string;
  target?: string;
  details?: string;
};

const actorLabels: Record<AuditEntry["actor"], string> = {
  host: "المضيف",
  teacher: "المدرس",
  student: "الطالب",
  system: "النظام",
  anonymous: "غير معروف",
};

const actionLabels: Record<string, string> = {
  host_login: "دخول المضيف",
  teacher_login: "دخول المدرس",
  student_login: "دخول طالب",
  student_left_page: "محاولة غش (خروج من الصفحة)",
  toggle_anti_cheat: "تشغيل/إيقاف الحماية من الغش",
  student_google_login: "دخول طالب عبر Google",
  student_register: "تسجيل حساب",
  student_join: "انضمام للحصة",
  student_restore: "إعادة تفعيل حساب",
  archive_student: "أرشفة طالب",
  archive_all_students: "أرشفة كل الطلاب",
  add_points: "تعديل النقاط",
  change_student_password: "تغيير كلمة المرور",
  reset_points: "تصفير النقاط",
  permanent_database_reset: "حذف نهائي لقاعدة البيانات",
  add_student_photo: "تحديث صورة طالب",
  toggle_accuracy: "تغيير عرض الدقة",
  set_answer: "تحديد إجابة السؤال",
  toggle_accepting_answers: "تغيير استقبال الإجابات",
  reset_quiz: "بدء سؤال جديد",
  set_question_mode: "تغيير نوع السؤال",
  app_download: "تحميل التطبيق",
};

export default function StudentDatabasePanel({ onStudentsChanged, section = "all" }: { onStudentsChanged?: () => void; section?: "all" | "students" | "audit" }) {
  const { toast } = useToast();
  const [students, setStudents] = useState<Student[]>([]);
  const [search, setSearch] = useState("");
  const [passwordStudent, setPasswordStudent] = useState<Student | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [loading, setLoading] = useState(true);
  const [resetting, setResetting] = useState(false);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);

  const refresh = async () => {
    const [studentsResponse, auditResponse] = await Promise.all([
      fetch("/api/teacher/students", { credentials: "include" }),
      fetch("/api/host/audit-log?limit=200", { credentials: "include" }),
    ]);
    if (!studentsResponse.ok) throw new Error("تعذر تحميل قاعدة بيانات الطلاب");
    if (!auditResponse.ok) throw new Error("تعذر تحميل سجل العمليات");
    const [studentsData, auditData] = await Promise.all([studentsResponse.json(), auditResponse.json()]);
    setStudents(Array.isArray(studentsData) ? studentsData : []);
    setAuditEntries(Array.isArray(auditData) ? auditData : []);
  };

  useEffect(() => {
    refresh()
      .catch((error) => toast({ title: "خطأ في قاعدة البيانات", description: error.message, variant: "destructive" }))
      .finally(() => setLoading(false));
  }, []);

  const addPoint = async (student: Student) => {
    try {
      await apiRequest("POST", `/api/teacher/students/${student.id}/points`, { points: 1 });
      await refresh();
      onStudentsChanged?.();
      toast({ title: "تمت إضافة نقطة", description: `تم تحديث نقاط ${student.name}` });
    } catch {
      toast({ title: "خطأ", description: "تعذر إضافة النقطة", variant: "destructive" });
    }
  };

  const archiveStudent = async (student: Student) => {
    if (!window.confirm(`هل تريد أرشفة الطالب ${student.name}؟`)) return;
    try {
      await apiRequest("DELETE", `/api/students/${student.id}`);
      await refresh();
      onStudentsChanged?.();
      toast({ title: "تمت الأرشفة", description: "تم إخفاء الحساب من قائمة الطلاب النشطين" });
    } catch {
      toast({ title: "خطأ", description: "تعذر أرشفة الطالب", variant: "destructive" });
    }
  };

  const savePassword = async () => {
    if (!passwordStudent) return;
    try {
      await apiRequest("POST", `/api/teacher/students/${passwordStudent.id}/password`, { password: newPassword });
      setPasswordStudent(null);
      setNewPassword("");
      toast({ title: "تم تغيير كلمة المرور", description: `تم تحديث حساب ${passwordStudent.name}` });
    } catch (error) {
      toast({ title: "خطأ", description: error instanceof Error ? error.message : "تعذر تغيير كلمة المرور", variant: "destructive" });
    }
  };

  const resetDatabase = async () => {
    if (window.prompt("هذا حذف نهائي. اكتب حذف الكل للتأكيد") !== "حذف الكل") return;
    setResetting(true);
    try {
      await apiRequest("DELETE", "/api/teacher/reset-database");
      setStudents([]);
      onStudentsChanged?.();
      toast({ title: "تم تنظيف قاعدة البيانات", description: "تم حذف حسابات الطلاب وبياناتهم نهائيًا" });
    } catch {
      toast({ title: "خطأ", description: "تعذر تنظيف قاعدة البيانات", variant: "destructive" });
    } finally {
      setResetting(false);
    }
  };

  const query = search.trim().toLowerCase();
  const filtered = students.filter((student) =>
    [student.name, student.username ?? "", student.email ?? ""].some((value) => value.toLowerCase().includes(query)),
  );
  const activeCount = students.filter((student) => !student.archivedAt).length;
  const gradeLabel = (grade?: string | null) =>
    grade === "third_secondary" ? "الثالث الثانوي" : grade === "second_secondary" ? "الثاني الثانوي" : "—";
  const formatTime = (ts: string) =>
    new Intl.DateTimeFormat("ar-EG", { dateStyle: "short", timeStyle: "short" }).format(new Date(ts));

  const showStudents = section === "all" || section === "students";
  const showAudit = section === "all" || section === "audit";

  return (
    <>
      {showStudents && (
      <section className="lg:col-span-12 glass-panel p-4 sm:p-6" dir="rtl">
        <div className="flex items-start sm:items-center justify-between gap-3 mb-4 sm:mb-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 shrink-0 rounded-xl bg-[#ff9f0a]/15 text-[#ffb340] flex items-center justify-center"><Database className="w-5 h-5" /></div>
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl font-bold text-white">قاعدة بيانات الطلاب</h2>
              <p className="text-xs sm:text-sm text-secondary-apple">بحث، إضافة نقاط، وإدارة الحسابات</p>
            </div>
          </div>
          <button
            type="button"
            onClick={resetDatabase}
            disabled={resetting}
            className="btn-glass h-10 px-3 shrink-0 text-sm !text-[#ff6961] hover:!bg-[#ff453a]/15"
            aria-label="تنظيف قاعدة البيانات"
          >
            <Trash2 className="w-4 h-4" />
            <span className="hidden sm:inline">{resetting ? "جاري التنظيف..." : "تنظيف قاعدة البيانات"}</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 sm:gap-3 mb-4 sm:mb-5">
          <div className="rounded-2xl glass-subtle p-3 sm:p-4"><div className="text-[11px] sm:text-xs text-secondary-apple">كل الحسابات</div><div className="text-xl sm:text-2xl font-black text-white tabular-nums">{students.length}</div></div>
          <div className="rounded-2xl bg-[#30d158]/10 border border-[#30d158]/25 p-3 sm:p-4"><div className="text-[11px] sm:text-xs text-[#30d158]">النشطة</div><div className="text-xl sm:text-2xl font-black text-white tabular-nums">{activeCount}</div></div>
          <div className="rounded-2xl glass-subtle p-3 sm:p-4"><div className="text-[11px] sm:text-xs text-secondary-apple">المؤرشفة</div><div className="text-xl sm:text-2xl font-black text-white tabular-nums">{students.length - activeCount}</div></div>
        </div>

        <div className="relative mb-4 sm:mb-5">
          <Search className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-white/35 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="ابحث بالاسم أو اسم المستخدم أو البريد..."
            className="field !h-12 pr-12"
          />
        </div>

        {/* Phones: one card per student */}
        <div className="md:hidden space-y-2">
          {filtered.map((student) => (
            <div key={student.id} className="rounded-2xl glass-subtle p-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 shrink-0 rounded-full bg-gradient-to-b from-white/20 to-white/5 border border-white/15 flex items-center justify-center font-black text-white">
                  {student.name?.charAt(0)?.toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-white truncate">{student.name}</p>
                  <p className="text-xs text-secondary-apple truncate">
                    <span dir="ltr">{student.username || "—"}</span> · {gradeLabel(student.grade)}
                  </p>
                </div>
                <div className="text-left shrink-0">
                  <div className="font-black text-white text-lg tabular-nums leading-none">{student.score}</div>
                  <span className={cn("text-[10px] font-bold", student.archivedAt ? "text-white/40" : "text-[#30d158]")}>
                    {student.archivedAt ? "مؤرشف" : "نشط"}
                  </span>
                </div>
              </div>
              {!student.archivedAt && (
                <div className="grid grid-cols-[1fr_1fr_auto] gap-2 mt-3">
                  <button type="button" onClick={() => addPoint(student)} className="btn-glass h-10 text-sm !text-[#0a84ff]">
                    <Plus className="w-4 h-4" /> نقطة
                  </button>
                  <button type="button" onClick={() => { setPasswordStudent(student); setNewPassword(""); }} className="btn-glass h-10 text-sm">
                    <KeyRound className="w-4 h-4" /> كلمة مرور
                  </button>
                  <button type="button" onClick={() => archiveStudent(student)} className="btn-glass h-10 w-10 !text-[#ff6961]" aria-label={`أرشفة ${student.name}`}>
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          ))}
          {!loading && filtered.length === 0 && <p className="py-8 text-center text-sm text-tertiary-apple">لا يوجد طلاب مطابقون للبحث</p>}
        </div>

        {/* Tablets / desktop: table */}
        <div className="hidden md:block overflow-x-auto rounded-2xl border border-white/10">
          <table className="w-full text-right">
            <thead className="bg-white/5"><tr className="border-b border-white/10 text-xs text-tertiary-apple">
              <th className="p-4">الطالب</th><th className="p-4">اسم المستخدم</th><th className="p-4">الصف</th><th className="p-4 text-center">النقاط</th><th className="p-4">الحالة</th><th className="p-4 text-center">الإجراءات</th>
            </tr></thead>
            <tbody>
              {filtered.map((student) => (
                <tr key={student.id} className="border-b border-white/5 last:border-0 hover:bg-white/5">
                  <td className="p-4"><div className="flex items-center gap-2 text-white font-bold"><UserRound className="w-4 h-4 text-[#0a84ff]" />{student.name}</div></td>
                  <td className="p-4 text-sm text-secondary-apple" dir="ltr">{student.username || "—"}</td>
                  <td className="p-4 text-sm text-secondary-apple">{gradeLabel(student.grade)}</td>
                  <td className="p-4 text-center font-black text-white tabular-nums">{student.score}</td>
                  <td className="p-4"><span className={cn("rounded-full px-3 py-1 text-xs font-bold", student.archivedAt ? "bg-white/10 text-white/50" : "bg-[#30d158]/15 text-[#30d158]")}>{student.archivedAt ? "مؤرشف" : "نشط"}</span></td>
                  <td className="p-4">{student.archivedAt ? <span className="text-xs text-tertiary-apple">لا توجد إجراءات</span> : <div className="flex items-center justify-center gap-2">
                    <button type="button" onClick={() => addPoint(student)} className="btn-glass h-9 px-3 text-sm !text-[#0a84ff]"><Plus className="w-4 h-4" /> نقطة</button>
                    <button type="button" onClick={() => { setPasswordStudent(student); setNewPassword(""); }} className="btn-glass h-9 px-3 text-sm"><KeyRound className="w-4 h-4" /> كلمة مرور</button>
                    <button type="button" onClick={() => archiveStudent(student)} className="btn-glass h-9 w-9 !text-[#ff6961]" aria-label={`أرشفة ${student.name}`}><Trash2 className="w-4 h-4" /></button>
                  </div>}</td>
                </tr>
              ))}
              {!loading && filtered.length === 0 && <tr><td colSpan={6} className="p-10 text-center text-tertiary-apple">لا يوجد طلاب مطابقون للبحث</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-xs text-tertiary-apple">كلمات المرور لا تظهر؛ يمكن للمضيف تعيين كلمة مرور جديدة فقط.</p>
      </section>
      )}

      {showAudit && (
      <section className="lg:col-span-12 glass-panel p-4 sm:p-6" dir="rtl">
        <div className="flex items-center gap-3 mb-4 sm:mb-5">
          <div className="w-10 h-10 shrink-0 rounded-xl bg-[#64d2ff]/15 text-[#64d2ff] flex items-center justify-center"><ClipboardList className="w-5 h-5" /></div>
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-white">سجل العمليات</h2>
            <p className="text-xs sm:text-sm text-secondary-apple">آخر العمليات الإدارية وتسجيلات الدخول</p>
          </div>
        </div>

        {/* Phones: compact timeline rows */}
        <div className="md:hidden sheet-group">
          {auditEntries.map((entry) => (
            <div key={entry.id} className="sheet-row !min-h-0 !py-3 !items-start !gap-3 !font-normal !text-sm">
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-white truncate">{actionLabels[entry.action] ?? entry.action}</span>
                  <span className="text-[11px] text-tertiary-apple shrink-0 tabular-nums">{formatTime(entry.timestamp)}</span>
                </div>
                <p className="text-xs text-secondary-apple mt-0.5">
                  <span className="text-[#64d2ff]">{actorLabels[entry.actor] ?? entry.actor}</span>
                  {entry.details ? <> · {entry.details}</> : null}
                </p>
              </div>
            </div>
          ))}
          {auditEntries.length === 0 && <p className="p-8 text-center text-sm text-tertiary-apple">لا توجد عمليات مسجلة بعد</p>}
        </div>

        <div className="hidden md:block overflow-x-auto rounded-2xl border border-white/10">
          <table className="w-full text-right">
            <thead className="bg-white/5">
              <tr className="border-b border-white/10 text-xs text-tertiary-apple">
                <th className="p-4">الوقت</th><th className="p-4">الفاعل</th><th className="p-4">العملية</th><th className="p-4">التفاصيل</th>
              </tr>
            </thead>
            <tbody>
              {auditEntries.map((entry) => (
                <tr key={entry.id} className="border-b border-white/5 last:border-0 hover:bg-white/5">
                  <td className="p-4 text-xs text-tertiary-apple whitespace-nowrap tabular-nums">{formatTime(entry.timestamp)}</td>
                  <td className="p-4 text-sm font-bold text-[#64d2ff]">{actorLabels[entry.actor] ?? entry.actor}</td>
                  <td className="p-4 text-sm text-white">{actionLabels[entry.action] ?? entry.action}</td>
                  <td className="p-4 text-sm text-secondary-apple">{entry.details || "—"}</td>
                </tr>
              ))}
              {auditEntries.length === 0 && <tr><td colSpan={4} className="p-10 text-center text-tertiary-apple">لا توجد عمليات مسجلة بعد</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      )}

      <Dialog open={passwordStudent !== null} onOpenChange={(open) => !open && setPasswordStudent(null)}>
        <DialogContent className="bg-[#1c1c1e] border-white/10 text-white w-[92vw] max-w-sm rounded-3xl" dir="rtl">
          <DialogHeader><DialogTitle className="text-xl font-bold text-center text-white">تغيير كلمة مرور الطالب</DialogTitle><DialogDescription className="text-center text-secondary-apple">{passwordStudent?.name} · {passwordStudent?.username || "بدون اسم مستخدم"}</DialogDescription></DialogHeader>
          <input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} placeholder="كلمة المرور الجديدة (6 أحرف على الأقل)" className="field my-4" autoFocus />
          <DialogFooter className="flex-row gap-2">
            <button onClick={() => setPasswordStudent(null)} className="btn-glass flex-1 h-12">إلغاء</button>
            <button onClick={savePassword} disabled={newPassword.length < 6} className="btn-primary flex-1 !min-h-[3rem] h-12 !text-base">حفظ</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
